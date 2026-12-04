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
import { survivorLevel } from './expeditions-data.js';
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

// ------------------------------- обновление 1.4 -------------------------------
const opsDone = (p) => Object.values(p.operations || {}).filter((o) => o.done).length;
const opStars = (p) => Object.values(p.operations || {}).reduce((s, o) => s + (o.stars || 0), 0);
const seasonTierOf = (p) => Math.min(50, Math.floor((p.season?.xp || 0) / 3000));
const masteryGold = (p) => Object.values(p.mastery || {}).filter((m) => m.gold).length;
const ops = (a) => meta({ category: 'campaign', ...a });
ops({
  id: 'op_first',
  name: 'Боевое крещение',
  desc: 'Выполнить первую операцию',
  icon: 'map-pin',
  tier: 'bronze',
  check: (p) => opsDone(p) >= 1,
});
ops({
  id: 'op_ch1',
  name: 'Карантин удержан',
  desc: 'Выполнить 4 операции',
  icon: 'map-pin',
  tier: 'silver',
  check: (p) => opsDone(p) >= 4,
});
ops({
  id: 'op_ch2',
  name: 'Свет во тьме',
  desc: 'Выполнить 8 операций',
  icon: 'map-pin',
  tier: 'gold',
  check: (p) => opsDone(p) >= 8,
});
ops({
  id: 'op_final',
  name: 'Рассвет',
  desc: 'Пройти финальную операцию кампании',
  icon: 'crown',
  tier: 'platinum',
  check: (p) => !!p.operations?.op12?.done,
});
ops({
  id: 'op_epilogue',
  name: 'Наконец-то тихо',
  desc: 'Пройти главу IV «Возвращение»',
  icon: 'radio',
  tier: 'platinum',
  check: (p) => !!p.operations?.op16?.done,
});
ops({
  id: 'op_stars_15',
  name: 'Звёздный час',
  desc: 'Собрать 15 звёзд в операциях',
  icon: 'star',
  tier: 'silver',
  check: (p) => opStars(p) >= 15,
});
ops({
  id: 'op_stars_30',
  name: 'Созвездие',
  desc: 'Собрать 30 звёзд в операциях',
  icon: 'star',
  tier: 'gold',
  check: (p) => opStars(p) >= 30,
});
ops({
  id: 'op_caches',
  name: 'Кладоискатель',
  desc: 'Найти 25 тайников в операциях',
  icon: 'backpack',
  tier: 'silver',
  check: (p) => (p.career.cachesFound || 0) >= 25,
});
ops({
  id: 'op_zones',
  name: 'Ни шагу назад',
  desc: 'Удержать 10 зон в операциях',
  icon: 'shield',
  tier: 'silver',
  check: (p) => (p.career.zonesDefended || 0) >= 10,
});
ops({
  id: 'event_10',
  name: 'Аномалия',
  desc: 'Пережить 10 волн с особым событием',
  icon: 'biohazard',
  tier: 'bronze',
  check: (p) => (p.career.eventsSurvived || 0) >= 10,
});
ops({
  id: 'event_50',
  name: 'Ко всему готов',
  desc: 'Пережить 50 волн с особым событием',
  icon: 'biohazard',
  tier: 'gold',
  check: (p) => (p.career.eventsSurvived || 0) >= 50,
});
ops({
  id: 'event_all',
  name: 'Коллекционер аномалий',
  desc: 'Пережить каждое событие волны хотя бы раз',
  icon: 'biohazard',
  tier: 'platinum',
  check: (p, l, ctx) => Object.keys(p.career.byEvent || {}).length >= (ctx?.eventTotal || 999),
});
const sea = (a) => meta({ category: 'season', ...a });
sea({
  id: 'season_10',
  name: 'Сезонный боец',
  desc: 'Достичь 10 уровня сезонного пропуска',
  icon: 'star',
  tier: 'bronze',
  check: (p) => seasonTierOf(p) >= 10,
});
sea({
  id: 'season_25',
  name: 'Сезонный ветеран',
  desc: 'Достичь 25 уровня сезонного пропуска',
  icon: 'star',
  tier: 'silver',
  check: (p) => seasonTierOf(p) >= 25,
});
sea({
  id: 'season_50',
  name: 'Хозяин сезона',
  desc: 'Достичь 50 уровня сезонного пропуска',
  icon: 'crown',
  tier: 'platinum',
  check: (p) => seasonTierOf(p) >= 50,
});
sea({
  id: 'bounty_5',
  name: 'Наёмник',
  desc: 'Сдать 5 контрактов',
  icon: 'target',
  tier: 'bronze',
  check: (p) => (p.bounties?.done || 0) >= 5,
});
sea({
  id: 'bounty_25',
  name: 'Охотник за головами',
  desc: 'Сдать 25 контрактов',
  icon: 'target',
  tier: 'silver',
  check: (p) => (p.bounties?.done || 0) >= 25,
});
sea({
  id: 'bounty_100',
  name: 'Легенда гильдии',
  desc: 'Сдать 100 контрактов',
  icon: 'target',
  tier: 'gold',
  check: (p) => (p.bounties?.done || 0) >= 100,
});
sea({
  id: 'login_7',
  name: 'Неделя в строю',
  desc: 'Заходить в игру 7 дней подряд',
  icon: 'clock',
  tier: 'bronze',
  check: (p) => (p.login?.streak || 0) >= 7,
});
sea({
  id: 'login_30',
  name: 'Верность присяге',
  desc: 'Заходить в игру 30 дней подряд',
  icon: 'clock',
  tier: 'gold',
  check: (p) => (p.login?.streak || 0) >= 30,
});
sea({
  id: 'mastery_gold',
  name: 'Золотой стандарт',
  desc: 'Открыть камуфляж «Золото» на любом оружии',
  icon: 'crown',
  tier: 'silver',
  check: (p) => masteryGold(p) >= 1,
});
sea({
  id: 'mastery_gold10',
  name: 'Золотой арсенал',
  desc: 'Открыть «Золото» на 10 видах оружия',
  icon: 'crown',
  tier: 'gold',
  check: (p) => masteryGold(p) >= 10,
});
sea({
  id: 'mastery_dark',
  name: 'Тёмная материя',
  desc: 'Открыть камуфляж «Тёмная материя»',
  icon: 'crown',
  tier: 'platinum',
  check: () => !!(typeof window !== 'undefined' && window.ZS?.mastery?.hasDark?.()),
});
sea({
  id: 'cosmetic_title',
  name: 'Как меня зовут',
  desc: 'Выбрать подпись профиля',
  icon: 'user',
  tier: 'bronze',
  check: (p) => !!p.cosmetics?.title,
});
sea({
  id: 'photo_1',
  name: 'Фронтовой фотограф',
  desc: 'Сделать снимок в фоторежиме',
  icon: 'camera',
  tier: 'bronze',
  check: (p) => (p.career.photos || 0) >= 1,
});
sea({
  id: 'photo_25',
  name: 'Военкор',
  desc: 'Сделать 25 снимков в фоторежиме',
  icon: 'camera',
  tier: 'silver',
  check: (p) => (p.career.photos || 0) >= 25,
});
sea({
  id: 'radio_100',
  name: 'На одной волне',
  desc: 'Услышать 100 реплик в радиоэфире',
  icon: 'radio',
  tier: 'silver',
  check: (p) => (p.career.radioHeard || 0) >= 100,
});

// ------------------------------- убежище, трофеи, мутаторы -------------------------------
const baseLv = (p) => Object.values(p.base?.levels || {}).reduce((s, v) => s + (v || 0), 0);
const bse = (a) => meta({ category: 'base', ...a });
bse({
  id: 'base_first',
  name: 'Своя крыша',
  desc: 'Построить первый объект убежища',
  icon: 'house',
  tier: 'bronze',
  check: (p) => baseLv(p) >= 1,
});
bse({
  id: 'base_10',
  name: 'Обустройство',
  desc: 'Набрать 10 уровней убежища',
  icon: 'house',
  tier: 'silver',
  check: (p) => baseLv(p) >= 10,
});
bse({
  id: 'base_25',
  name: 'Крепость',
  desc: 'Набрать 25 уровней убежища',
  icon: 'house',
  tier: 'gold',
  check: (p) => baseLv(p) >= 25,
});
bse({
  id: 'base_max',
  name: 'Цитадель',
  desc: 'Улучшить все объекты убежища до 5 уровня',
  icon: 'crown',
  tier: 'platinum',
  check: (p) => baseLv(p) >= 45,
});
bse({
  id: 'hq_5',
  name: 'Командный пункт',
  desc: 'Улучшить Штаб до 5 уровня',
  icon: 'house',
  tier: 'gold',
  check: (p) => (p.base?.levels?.hq || 0) >= 5,
});
bse({
  id: 'salvage_250',
  name: 'Старьёвщик',
  desc: 'Добыть 250 единиц трофеев',
  icon: 'backpack',
  tier: 'bronze',
  check: (p) => (p.career.salvaged || 0) >= 250,
});
bse({
  id: 'salvage_2500',
  name: 'Король свалки',
  desc: 'Добыть 2500 единиц трофеев',
  icon: 'backpack',
  tier: 'gold',
  check: (p) => (p.career.salvaged || 0) >= 2500,
});
bse({
  id: 'craft_10',
  name: 'Золотые руки',
  desc: 'Изготовить 10 предметов в мастерской',
  icon: 'settings',
  tier: 'bronze',
  check: (p) => (p.career.crafted || 0) >= 10,
});
bse({
  id: 'craft_100',
  name: 'Конвейер',
  desc: 'Изготовить 100 предметов в мастерской',
  icon: 'settings',
  tier: 'gold',
  check: (p) => (p.career.crafted || 0) >= 100,
});
bse({
  id: 'mut_run',
  name: 'Экспериментатор',
  desc: 'Завершить забег с мутаторами',
  icon: 'skull',
  tier: 'bronze',
  check: (p) => (p.career.mutatorRuns || 0) >= 1,
});
bse({
  id: 'mut_25',
  name: 'Любитель острых ощущений',
  desc: 'Завершить 25 забегов с мутаторами',
  icon: 'skull',
  tier: 'silver',
  check: (p) => (p.career.mutatorRuns || 0) >= 25,
});
bse({
  id: 'mut_extreme',
  name: 'Безумец',
  desc: 'Дойти до 10 волны с бонусом мутаторов от +100%',
  icon: 'skull',
  tier: 'platinum',
  check: (p) => (p.mutators?.extreme || 0) >= 10,
});

// --- экспедиции ---
bse({
  id: 'exp_hire',
  name: 'Не один',
  desc: 'Нанять первого выжившего',
  icon: 'users',
  tier: 'bronze',
  check: (p) => Object.keys(p.expeditions?.roster || {}).length >= 1,
});
bse({
  id: 'exp_squad',
  name: 'Своя команда',
  desc: 'Собрать отряд из 6 выживших',
  icon: 'users',
  tier: 'gold',
  check: (p) => Object.keys(p.expeditions?.roster || {}).length >= 6,
});
bse({
  id: 'exp_1',
  name: 'За горизонт',
  desc: 'Успешно завершить экспедицию',
  icon: 'map-pin',
  tier: 'bronze',
  check: (p) => (p.expeditions?.done || 0) >= 1,
});
bse({
  id: 'exp_25',
  name: 'Карта сектора',
  desc: 'Успешно завершить 25 экспедиций',
  icon: 'map',
  tier: 'silver',
  check: (p) => (p.expeditions?.done || 0) >= 25,
});
bse({
  id: 'exp_100',
  name: 'Хозяин города',
  desc: 'Успешно завершить 100 экспедиций',
  icon: 'map',
  tier: 'gold',
  check: (p) => (p.expeditions?.done || 0) >= 100,
});
bse({
  id: 'exp_rare',
  name: 'Счастливая находка',
  desc: 'Найти бустер в экспедиции',
  icon: 'star',
  tier: 'silver',
  check: (p) => (p.expeditions?.rare || 0) >= 1,
});
bse({
  id: 'exp_deadly',
  name: 'Туда и обратно',
  desc: 'Успешно вернуться из смертельно опасного района',
  icon: 'biohazard',
  tier: 'gold',
  check: (p) => (p.expeditions?.deadly || 0) >= 1,
});
bse({
  id: 'exp_vet',
  name: 'Старая гвардия',
  desc: 'Поднять выжившего до 10 уровня',
  icon: 'medal',
  tier: 'platinum',
  check: (p) => Object.values(p.expeditions?.roster || {}).some((r) => survivorLevel(r.xp).lv >= 10),
});

// --- вылазки дня и недели ---
const srt = (a) => meta({ category: 'campaign', ...a });
srt({
  id: 'sortie_1',
  name: 'Первая вылазка',
  desc: 'Выполнить вылазку дня или нашествие недели',
  icon: 'clock',
  tier: 'bronze',
  check: (p) => (p.sorties?.done || 0) >= 1,
});
srt({
  id: 'sortie_10',
  name: 'Дежурный',
  desc: 'Выполнить 10 вылазок',
  icon: 'clock',
  tier: 'silver',
  check: (p) => (p.sorties?.done || 0) >= 10,
});
srt({
  id: 'sortie_50',
  name: 'Ветеран вылазок',
  desc: 'Выполнить 50 вылазок',
  icon: 'clock',
  tier: 'gold',
  check: (p) => (p.sorties?.done || 0) >= 50,
});
srt({
  id: 'sortie_week',
  name: 'Нашествие отбито',
  desc: 'Выполнить нашествие недели',
  icon: 'skull',
  tier: 'silver',
  check: (p) => (p.sorties?.weeklyDone || 0) >= 1,
});
srt({
  id: 'sortie_week5',
  name: 'Неделя за неделей',
  desc: 'Выполнить 5 нашествий недели',
  icon: 'skull',
  tier: 'gold',
  check: (p) => (p.sorties?.weeklyDone || 0) >= 5,
});
srt({
  id: 'sortie_streak',
  name: 'Без выходных',
  desc: 'Выполнять вылазку дня 7 дней подряд',
  icon: 'flame',
  tier: 'platinum',
  check: (p) => (p.sorties?.bestStreak || 0) >= 7,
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
  campaign: { name: 'Операции', icon: 'map-pin' },
  season: { name: 'Сезон', icon: 'star' },
  base: { name: 'Убежище', icon: 'house' },
};
