// =============================================================================
// Список достижений
// -----------------------------------------------------------------------------
// Типы условий:
//   career — значение статистики карьеры (profile.career[path]) ≥ goal;
//   run    — условие внутри одного забега, проверяется функцией check(run, e);
//   meta   — условие по профилю (уровень, престиж, число достижений…).
// Ранги: bronze / silver / gold / platinum — определяют награду.
// =============================================================================

import { WEAPONS } from '../../weapons.js';
import { ZOMBIES, CATEGORY_NAMES, CATEGORY_ICONS, DIFFICULTY_NAMES } from './catalog.js';

export const TIER_REWARD = {
  bronze: { xp: 150, credits: 50, label: 'Бронза' },
  silver: { xp: 400, credits: 150, label: 'Серебро' },
  gold: { xp: 1000, credits: 400, label: 'Золото' },
  platinum: { xp: 3000, credits: 1200, label: 'Платина' },
};

const A = [];
const add = (a) => {
  A.push({ category: 'combat', hidden: false, ...a });
};

const tierByIndex = (i, n) =>
  i >= n - 1 ? 'platinum' : i >= n - 2 ? 'gold' : i >= Math.floor(n / 2) ? 'silver' : 'bronze';

// -----------------------------------------------------------------------------
// Ступенчатые карьерные достижения
// -----------------------------------------------------------------------------

const ladder = (base, path, goals, names, desc, iconName, category = 'combat') => {
  goals.forEach((goal, i) => {
    add({
      id: `${base}_${goal}`,
      name: names[i],
      desc: desc(goal),
      icon: iconName,
      tier: tierByIndex(i, goals.length),
      kind: 'career',
      path,
      goal,
      category,
    });
  });
};

ladder(
  'kills',
  'kills',
  [10, 100, 500, 1000, 2500, 5000, 10000, 25000],
  [
    'Первая кровь',
    'Чистильщик',
    'Санитар улиц',
    'Тысяча душ',
    'Мясорубка',
    'Легенда карантина',
    'Апокалипсис отменяется',
    'Последний заслон',
  ],
  (g) => `Уничтожить ${g.toLocaleString('ru-RU')} зомби за всё время`,
  'skull',
);

ladder(
  'headshots',
  'headshots',
  [25, 250, 1000, 2500, 7500],
  ['Меткий глаз', 'Снайпер-любитель', 'Охотник за головами', 'Хирург', 'Ни одного промаха'],
  (g) => `Сделать ${g.toLocaleString('ru-RU')} выстрелов в голову`,
  'target',
);

ladder(
  'waves',
  'wavesCleared',
  [10, 50, 150, 400, 1000],
  ['Выживший', 'Стойкий', 'Ветеран обороны', 'Несгибаемый', 'Вечный дозор'],
  (g) => `Пройти ${g} волн суммарно`,
  'shield',
  'survival',
);

ladder(
  'bestwave',
  'bestWave',
  [5, 10, 15, 20, 30, 40, 50],
  [
    'Первая ночь',
    'Десятая волна',
    'Пятнадцать рубежей',
    'Двадцать волн ада',
    'Тридцать — не предел',
    'Сорок теней',
    'Полсотни',
  ],
  (g) => `Дожить до ${g}-й волны в одном забеге`,
  'trophy',
  'survival',
);

ladder(
  'boss',
  'bossKills',
  [1, 10, 30, 75],
  ['Убийца титанов', 'Гроза мутантов', 'Истребитель гигантов', 'Колосс повержен'],
  (g) => `Победить ${g} Мутантов-Титанов`,
  'crown',
);

ladder(
  'overlord',
  'overlordKills',
  [1, 5, 15],
  ['Глаз выколот', 'Свергнувший Повелителя', 'Царь горы'],
  (g) => `Победить ${g} Циклопов-Повелителей`,
  'crown',
);

ladder(
  'money',
  'money',
  [10000, 100000, 500000, 2000000],
  ['Мародёр', 'Барыга', 'Военный подрядчик', 'Олигарх руин'],
  (g) => `Заработать $${g.toLocaleString('ru-RU')} за всё время`,
  'coins',
  'economy',
);

ladder(
  'time',
  'timePlayed',
  [3600, 18000, 72000, 180000],
  ['Час на посту', 'Пять часов в аду', 'Двадцать часов', 'Пятьдесят часов'],
  (g) => `Провести в бою ${Math.round(g / 3600)} ч`,
  'clock',
  'survival',
);

ladder(
  'runs',
  'runs',
  [5, 25, 100, 300],
  ['Снова в строй', 'Бесконечная ночь', 'Сотый рассвет', 'День сурка'],
  (g) => `Начать ${g} забегов`,
  'rotate-ccw',
  'survival',
);

ladder(
  'grenades',
  'grenades',
  [10, 100, 500],
  ['Гранатомётчик', 'Подрывник', 'Мастер взрыва'],
  (g) => `Бросить ${g} гранат`,
  'bomb',
);

ladder(
  'medkits',
  'medkits',
  [10, 100, 300],
  ['Полевой медик', 'Санитар', 'Ангел-хранитель'],
  (g) => `Использовать ${g} аптечек`,
  'plus',
  'survival',
);

ladder(
  'barrels',
  'barrels',
  [5, 50, 200],
  ['Огоньку?', 'Пиротехник', 'Повелитель бочек'],
  (g) => `Взорвать ${g} топливных бочек`,
  'flame',
);

ladder(
  'melee',
  'meleeKills',
  [25, 250, 1000, 3000],
  ['Рукопашник', 'Мясник', 'Мастер клинка', 'Тень с ножом'],
  (g) => `Убить ${g} зомби оружием ближнего боя`,
  'sword',
);

ladder(
  'explosive',
  'explosiveKills',
  [50, 500, 2000],
  ['Бабах', 'Сапёр', 'Ковровая бомбардировка'],
  (g) => `Убить ${g} зомби взрывами`,
  'bomb',
);

ladder(
  'fire',
  'fireKills',
  [50, 500, 2000],
  ['Поджигатель', 'Инквизитор', 'Пламя возмездия'],
  (g) => `Сжечь ${g} зомби`,
  'flame',
);

ladder(
  'streak',
  'longestStreak',
  [10, 25, 50, 100],
  ['Серия', 'Неудержимый', 'Машина смерти', 'Бог войны'],
  (g) => `Набрать серию из ${g} убийств без получения урона`,
  'zap',
);

ladder(
  'airdrop',
  'airdrops',
  [1, 25, 100],
  ['Посылка с неба', 'Получатель грузов', 'Любимчик штаба'],
  (g) => `Подобрать ${g} грузов с воздуха`,
  'radio',
  'survival',
);

ladder(
  'mines',
  'minesPlaced',
  [10, 100],
  ['Минёр', 'Минное поле'],
  (g) => `Установить ${g} мин`,
  'circle-dot',
);

ladder(
  'turret',
  'turretKills',
  [50, 500],
  ['Помощник', 'Автоматизированная оборона'],
  (g) => `Убить ${g} зомби турелями`,
  'crosshair',
);

ladder(
  'pickups',
  'pickups',
  [50, 500, 2500],
  ['Собиратель', 'Запасливый', 'Хомяк апокалипсиса'],
  (g) => `Подобрать ${g} предметов`,
  'backpack',
  'survival',
);

// -----------------------------------------------------------------------------
// По видам зомби
// -----------------------------------------------------------------------------

for (const z of ZOMBIES) {
  if (z.boss) continue;
  add({
    id: `zkill_${z.id}`,
    name: `Охота: ${z.name}`,
    desc: `Уничтожить 150 ${z.plural}`,
    icon: 'skull',
    tier: z.danger >= 4 ? 'silver' : 'bronze',
    kind: 'career',
    path: `byZombie.${z.id}`,
    goal: 150,
    category: 'bestiary',
  });
  add({
    id: `zkill_${z.id}_m`,
    name: `Гроза: ${z.name}`,
    desc: `Уничтожить 1000 ${z.plural}`,
    icon: 'skull',
    tier: z.danger >= 4 ? 'gold' : 'silver',
    kind: 'career',
    path: `byZombie.${z.id}`,
    goal: 1000,
    category: 'bestiary',
  });
}

// -----------------------------------------------------------------------------
// По категориям и отдельным стволам
// -----------------------------------------------------------------------------

for (const [cat, name] of Object.entries(CATEGORY_NAMES)) {
  add({
    id: `cat_${cat}`,
    name: `Специалист: ${name.toLowerCase()}`,
    desc: `Убить 500 зомби оружием категории «${name}»`,
    icon: CATEGORY_ICONS[cat],
    tier: 'silver',
    kind: 'career',
    path: `byCategory.${cat}`,
    goal: 500,
    category: 'arsenal',
  });
  add({
    id: `cat_${cat}_m`,
    name: `Мастер: ${name.toLowerCase()}`,
    desc: `Убить 3000 зомби оружием категории «${name}»`,
    icon: CATEGORY_ICONS[cat],
    tier: 'gold',
    kind: 'career',
    path: `byCategory.${cat}`,
    goal: 3000,
    category: 'arsenal',
  });
}

for (const w of WEAPONS) {
  if (w.id === 'snowball') continue;
  add({
    id: `wpn_${w.id}`,
    name: `Освоен: ${w.name}`,
    desc: `Убить 200 зомби из «${w.name}»`,
    icon: CATEGORY_ICONS[w.cat] || 'crosshair',
    tier: w.price >= 9000 ? 'silver' : 'bronze',
    kind: 'career',
    path: `byWeapon.${w.id}.kills`,
    goal: 200,
    category: 'arsenal',
  });
}

add({
  id: 'snowball_fight',
  name: 'Снежная битва',
  desc: 'Убить 25 зомби снежками',
  icon: 'circle-dot',
  tier: 'silver',
  kind: 'career',
  path: 'byWeapon.snowball.kills',
  goal: 25,
  category: 'arsenal',
  hidden: true,
});

// -----------------------------------------------------------------------------
// Достижения одного забега
// -----------------------------------------------------------------------------

const run = (a) => add({ kind: 'run', category: 'feats', ...a });

run({
  id: 'flawless_5',
  name: 'Неприкасаемый',
  desc: 'Пройти 5 волн подряд, не получив урона',
  icon: 'shield',
  tier: 'gold',
  on: 'waveEnd',
  check: (r) => r.flawlessChain >= 5,
});
run({
  id: 'flawless_wave10',
  name: 'Чистая работа',
  desc: 'Пройти 10-ю волну, не получив в ней урона',
  icon: 'shield',
  tier: 'silver',
  on: 'waveEnd',
  check: (r, e) => e.n >= 10 && r.waveDamage < 0.5,
});
run({
  id: 'wave_kills_60',
  name: 'Жнец',
  desc: 'Убить 60 зомби за одну волну',
  icon: 'skull',
  tier: 'silver',
  on: 'kill',
  check: (r) => r.waveKills >= 60,
});
run({
  id: 'run_kills_500',
  name: 'Пятисотый',
  desc: 'Убить 500 зомби за один забег',
  icon: 'skull',
  tier: 'gold',
  on: 'kill',
  check: (r) => r.kills >= 500,
});
run({
  id: 'run_kills_1500',
  name: 'Армия одного',
  desc: 'Убить 1500 зомби за один забег',
  icon: 'swords',
  tier: 'platinum',
  on: 'kill',
  check: (r) => r.kills >= 1500,
});
run({
  id: 'headhunter_run',
  name: 'Охотник за черепами',
  desc: 'Убить 100 зомби в голову за один забег',
  icon: 'target',
  tier: 'silver',
  on: 'kill',
  check: (r) => r.headshots >= 100,
});
run({
  id: 'pistol_only_10',
  name: 'Ковбой',
  desc: 'Дойти до 10-й волны, убивая только из пистолетов',
  icon: 'crosshair',
  tier: 'gold',
  on: 'waveEnd',
  check: (r, e) => e.n >= 10 && r.kills > 0 && r.catsUsed.size === 1 && r.catsUsed.has('pistol'),
});
run({
  id: 'melee_only_8',
  name: 'Только сталь',
  desc: 'Дойти до 8-й волны, убивая только оружием ближнего боя',
  icon: 'sword',
  tier: 'gold',
  on: 'waveEnd',
  check: (r, e) => e.n >= 8 && r.kills > 0 && r.catsUsed.size === 1 && r.catsUsed.has('melee'),
});
run({
  id: 'no_medkit_15',
  name: 'Без аптечки',
  desc: 'Дойти до 15-й волны, не использовав ни одной аптечки',
  icon: 'heart',
  tier: 'gold',
  on: 'waveEnd',
  check: (r, e) => e.n >= 15 && r.medkits === 0,
});
run({
  id: 'boss_fast',
  name: 'Блицкриг',
  desc: 'Победить Мутанта-Титана менее чем за 20 секунд после появления',
  icon: 'zap',
  tier: 'gold',
  on: 'kill',
  check: (r, e) => e.boss && !e.overlord && r.bossAlive > 0 && r.bossAlive < 20,
});
run({
  id: 'boss_melee',
  name: 'Давид и Голиаф',
  desc: 'Добить босса оружием ближнего боя',
  icon: 'sword',
  tier: 'gold',
  on: 'kill',
  check: (r, e) => e.boss && e.melee,
  hidden: true,
});
run({
  id: 'multi_5',
  name: 'Пять за раз',
  desc: 'Убить 5 зомби одним взрывом',
  icon: 'bomb',
  tier: 'silver',
  on: 'kill',
  check: (r) => r.burstMax >= 5,
});
run({
  id: 'multi_10',
  name: 'Цепная реакция',
  desc: 'Убить 10 зомби за полсекунды',
  icon: 'bomb',
  tier: 'gold',
  on: 'kill',
  check: (r) => r.burstMax >= 10,
});
run({
  id: 'low_hp_wave',
  name: 'На волоске',
  desc: 'Пройти волну, имея меньше 10 HP',
  icon: 'heart',
  tier: 'silver',
  on: 'waveEnd',
  check: (r) => r.hp > 0 && r.hp < 10,
});
run({
  id: 'rich_run',
  name: 'Золотая лихорадка',
  desc: 'Заработать $100 000 за один забег',
  icon: 'coins',
  tier: 'gold',
  on: 'money',
  check: (r) => r.money >= 100000,
  category: 'economy',
});
run({
  id: 'arsenal_8',
  name: 'Арсенал',
  desc: 'Убить зомби из 8 разных видов оружия за забег',
  icon: 'layers',
  tier: 'silver',
  on: 'kill',
  check: (r) => r.weaponsUsed.size >= 8,
});
run({
  id: 'long_shot',
  name: 'Дальнобой',
  desc: 'Убить зомби с расстояния более 70 метров',
  icon: 'ruler',
  tier: 'silver',
  on: 'kill',
  check: (r, e) => (e.distance || 0) > 70,
});
run({
  id: 'accuracy_70',
  name: 'Стрелок',
  desc: 'Закончить 10-ю волну с точностью выше 70% (от 200 выстрелов)',
  icon: 'crosshair',
  tier: 'gold',
  on: 'waveEnd',
  check: (r, e) => e.n >= 10 && r.shots >= 200 && r.hits / r.shots > 0.7,
});
run({
  id: 'speedrun_10',
  name: 'Спринтер',
  desc: 'Дойти до 10-й волны быстрее чем за 12 минут',
  icon: 'clock',
  tier: 'gold',
  on: 'waveEnd',
  check: (r, e) => e.n >= 10 && r.time < 720,
});
run({
  id: 'survive_hour',
  name: 'Час выживания',
  desc: 'Продержаться 60 минут в одном забеге',
  icon: 'clock',
  tier: 'platinum',
  on: 'tick',
  check: (r) => r.time >= 3600,
});
run({
  id: 'streak_wave',
  name: 'Волна одним дыханием',
  desc: 'Пройти волну 10+, не прерывая серию убийств',
  icon: 'zap',
  tier: 'gold',
  on: 'waveEnd',
  check: (r, e) => e.n >= 10 && r.waveStreakIntact,
});
run({
  id: 'nightmare_5',
  name: 'Кошмар наяву',
  desc: 'Пройти 5 волн на сложности «Кошмар»',
  icon: 'skull',
  tier: 'silver',
  on: 'waveEnd',
  check: (r, e) => r.diffKey === 'nightmare' && e.n >= 5,
});

for (const [d, dn] of Object.entries(DIFFICULTY_NAMES)) {
  for (const w of [10, 20, 30]) {
    run({
      id: `diff_${d}_${w}`,
      name: `${dn}: ${w} волн`,
      desc: `Дойти до ${w}-й волны на сложности «${dn}»`,
      icon: 'trophy',
      tier:
        d === 'nightmare'
          ? w >= 20
            ? 'platinum'
            : 'gold'
          : d === 'hard'
            ? w >= 30
              ? 'gold'
              : 'silver'
            : w >= 30
              ? 'silver'
              : 'bronze',
      on: 'waveEnd',
      check: (r, e) => r.diffKey === d && e.n >= w,
      category: 'survival',
    });
  }
}

// -----------------------------------------------------------------------------
// Режимы
// -----------------------------------------------------------------------------

const modeAch = [
  ['hardcore', 10, 'Хардкор: 10 волн', 'Дойти до 10-й волны в режиме «Хардкор»', 'gold'],
  ['gungame', 0, 'Оружейная гонка', 'Пройти все ступени «Гонки вооружений»', 'gold'],
  ['timeattack', 0, 'Против часов', 'Продержаться до конца режима «На время»', 'silver'],
  ['headhunter', 10, 'Охота за головами', 'Дойти до 10-й волны в режиме «Охотник за головами»', 'gold'],
  ['hordenight', 5, 'Ночь орды', 'Пережить 5 волн «Ночи орды»', 'gold'],
  ['pistols', 10, 'Дуэлянт', 'Дойти до 10-й волны в режиме «Только пистолеты»', 'silver'],
  ['lowgrav', 10, 'Лунная походка', 'Дойти до 10-й волны в режиме «Низкая гравитация»', 'bronze'],
  ['ironman', 15, 'Железный человек', 'Дойти до 15-й волны в режиме «Железный человек»', 'platinum'],
];
for (const [mode, wave, name, desc, tier] of modeAch) {
  run({
    id: `mode_${mode}`,
    name,
    desc,
    icon: 'gauge',
    tier,
    on: wave ? 'waveEnd' : 'modeComplete',
    check: (r, e) => r.mode === mode && (wave ? e.n >= wave : !!e.completed),
    category: 'modes',
  });
}

// -----------------------------------------------------------------------------
// Мета (профиль)
// -----------------------------------------------------------------------------

const meta = (a) => add({ kind: 'meta', category: 'profile', ...a });
for (const lv of [10, 25, 40, 60]) {
  meta({
    id: `level_${lv}`,
    name: `Уровень ${lv}`,
    desc: `Достичь ${lv}-го уровня`,
    icon: 'medal',
    tier: lv >= 60 ? 'platinum' : lv >= 40 ? 'gold' : lv >= 25 ? 'silver' : 'bronze',
    check: (p, lvl) => lvl >= lv,
  });
}
for (const pr of [1, 5, 10]) {
  meta({
    id: `prestige_${pr}`,
    name: `Престиж ${pr}`,
    desc: `Получить ${pr}-й престиж`,
    icon: 'crown',
    tier: pr >= 10 ? 'platinum' : pr >= 5 ? 'gold' : 'silver',
    check: (p) => p.prestige >= pr,
  });
}
meta({
  id: 'perks_10',
  name: 'Специализация',
  desc: 'Вложить 10 очков в навыки',
  icon: 'layers',
  tier: 'bronze',
  check: (p) => Object.values(p.perks || {}).reduce((a, b) => a + b, 0) >= 10,
});
meta({
  id: 'perks_40',
  name: 'Универсальный солдат',
  desc: 'Вложить 40 очков в навыки',
  icon: 'layers',
  tier: 'gold',
  check: (p) => Object.values(p.perks || {}).reduce((a, b) => a + b, 0) >= 40,
});
meta({
  id: 'codex_10',
  name: 'Летописец',
  desc: 'Найти 10 записей кодекса',
  icon: 'eye',
  tier: 'silver',
  check: (p) => Object.keys(p.codex || {}).length >= 10,
  category: 'lore',
});
meta({
  id: 'codex_all',
  name: 'Вся правда о карантине',
  desc: 'Найти все записи кодекса',
  icon: 'eye',
  tier: 'platinum',
  check: (p, lvl, ctx) => ctx && Object.keys(p.codex || {}).length >= (ctx.codexTotal || 999),
  category: 'lore',
});
meta({
  id: 'attach_10',
  name: 'Оружейник',
  desc: 'Купить 10 обвесов',
  icon: 'settings',
  tier: 'silver',
  check: (p) => Object.keys(p.attachments?.owned || {}).length >= 10,
  category: 'arsenal',
});
meta({
  id: 'ach_50',
  name: 'Коллекционер',
  desc: 'Получить 50 достижений',
  icon: 'star',
  tier: 'gold',
  check: (p) => Object.keys(p.achievements || {}).length >= 50,
});
meta({
  id: 'ach_100',
  name: 'Перфекционист',
  desc: 'Получить 100 достижений',
  icon: 'star',
  tier: 'platinum',
  check: (p) => Object.keys(p.achievements || {}).length >= 100,
});
meta({
  id: 'daily_10',
  name: 'Дисциплина',
  desc: 'Выполнить 10 ежедневных испытаний',
  icon: 'check',
  tier: 'silver',
  check: (p) => (p.career.dailyDone || 0) >= 10,
});
meta({
  id: 'weekly_5',
  name: 'Боевая неделя',
  desc: 'Выполнить 5 еженедельных испытаний',
  icon: 'check',
  tier: 'gold',
  check: (p) => (p.career.weeklyDone || 0) >= 5,
});

export const ACHIEVEMENTS = A;
export const ACH_MAP = Object.fromEntries(A.map((a) => [a.id, a]));

export const ACH_CATEGORIES = {
  combat: { name: 'Бой', icon: 'swords' },
  survival: { name: 'Выживание', icon: 'shield' },
  feats: { name: 'Подвиги', icon: 'zap' },
  bestiary: { name: 'Бестиарий', icon: 'skull' },
  arsenal: { name: 'Арсенал', icon: 'crosshair' },
  economy: { name: 'Экономика', icon: 'coins' },
  modes: { name: 'Режимы', icon: 'gauge' },
  profile: { name: 'Профиль', icon: 'user' },
  lore: { name: 'Кодекс', icon: 'eye' },
};
