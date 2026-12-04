// =============================================================================
// Генератор справочника по игровому контенту: docs/REFERENCE.md
// -----------------------------------------------------------------------------
// Собирает таблицы прямо из файлов данных (src/js/features/data/*), поэтому
// справочник всегда соответствует коду. Запуск:
//   node --no-warnings --import ./tests/three-loader.mjs tools/gen-docs.mjs
//   npm run docs
// Флаг --check: не писать файл, а завершиться с кодом 1, если он устарел
// (удобно для CI).
// =============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../tests/setup.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const D = (f) => import(path.join(ROOT, 'src/js/features/data', f));

const catalog = await D('catalog.js');
const achData = await D('achievements-data.js');
const perksData = await D('perks-data.js');
const modesData = await D('modes-data.js');
const opsData = await D('operations-data.js');
const eventsData = await D('events-data.js');
const seasonData = await D('season-data.js');
const masteryData = await D('mastery-data.js');
const bountiesData = await D('bounties-data.js');
const salvageData = await D('salvage-data.js');
const safehouseData = await D('safehouse-data.js');
const mutatorsData = await D('mutators-data.js');
const codexData = await D('codex-data.js');
const intelData = await D('codex-intel.js');
const radioData = await D('radio-data.js');
const attachData = await D('attachments-data.js');
const expData = await D('expeditions-data.js');
const sortiesData = await D('sorties-data.js');
const fieldData = await D('codex-field.js');
const challengesMod = await import(path.join(ROOT, 'src/js/features/challenges.js'));

// ----------------------------------------------------------------- helpers
const out = [];
const h = (lvl, t) => out.push('', `${'#'.repeat(lvl)} ${t}`, '');
const p = (t) => out.push(t);
const cell = (v) =>
  String(v ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ');
function table(head, rows) {
  out.push(`| ${head.map(cell).join(' | ')} |`);
  out.push(`|${head.map(() => '---').join('|')}|`);
  for (const r of rows) out.push(`| ${r.map(cell).join(' | ')} |`);
  out.push('');
}
const pct = (v) => {
  const x = Math.round((v - 1) * 100);
  return `${x > 0 ? '+' : ''}${x}%`;
};
const bag = (b) =>
  Object.entries(b || {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${salvageData.MATERIAL_MAP[k]?.short || k} ${v}`)
    .join(', ');

const DIFF = { easy: 'Лёгкая', normal: 'Нормальная', hard: 'Сложная', nightmare: 'Кошмар' };
const TIER = { bronze: 'бронза', silver: 'серебро', gold: 'золото', platinum: 'платина' };

// ----------------------------------------------------------------- шапка
p('# Справочник по контенту Zombies Shooter');
p('');
p('> Файл сгенерирован автоматически скриптом `tools/gen-docs.mjs` из данных игры.');
p('> Не редактируйте его вручную — правьте файлы в `src/js/features/data/` и запустите `npm run docs`.');
p('');
const counts = [
  ['Заражённые', catalog.ZOMBIES.length],
  ['Карты', Object.keys(catalog.MAP_NAMES).length],
  ['Режимы', modesData.MODES.length],
  ['Операции', opsData.OPERATIONS.length],
  ['События волн', eventsData.WAVE_EVENTS.length],
  ['Достижения', achData.ACHIEVEMENTS.length],
  ['Навыки', perksData.PERKS.length],
  ['Обвесы', attachData.ATTACHMENTS?.length ?? Object.keys(attachData).length],
  ['Камуфляжи', masteryData.CAMOS.length],
  ['Объекты убежища', safehouseData.FACILITIES.length],
  ['Рецепты мастерской', salvageData.RECIPES.length],
  ['Мутаторы', mutatorsData.MUTATORS.length],
  ['Выжившие для экспедиций', expData.SURVIVORS.length],
  ['Районы экспедиций', expData.LOCATIONS.length],
  ['Подписи профиля', seasonData.TITLES.length],
  ['Баннеры профиля', seasonData.BANNERS.length],
  ['Записки кодекса', codexData.NOTES.length],
  ['Позывные радиоэфира', Object.keys(intelData.PERSON_LORE).length],
  ['Реплики радиоэфира', radioData.totalLines()],
];
h(2, 'Содержание');
table(
  ['Раздел', 'Количество'],
  counts.map(([a, b]) => [a, b]),
);

// ----------------------------------------------------------------- заражённые
h(2, 'Заражённые');
table(
  ['id', 'Название', 'Угроза', 'Добыча (шанс)', 'Материалы'],
  catalog.ZOMBIES.map((z) => {
    const l = salvageData.LOOT_TABLE[z.id] || {};
    const mats = l.guaranteed
      ? bag(l.guaranteed)
      : (l.roll || []).map((r) => `${salvageData.MATERIAL_MAP[r[0]].short} ${r[2]}–${r[3]}`).join(', ');
    return [
      z.id,
      z.name,
      codexData.ZOMBIE_LORE[z.id]?.threat || '—',
      `${Math.round((l.chance || 0) * 100)}%`,
      mats,
    ];
  }),
);

// ----------------------------------------------------------------- режимы
h(2, 'Режимы');
table(
  ['id', 'Название', 'Открывается', 'Опыт', 'Описание'],
  modesData.MODES.map((m) => [
    m.id,
    m.name,
    m.unlock ? `ур. ${m.unlock}` : 'сразу',
    m.xpMult ? `×${m.xpMult}` : '×1',
    m.desc || '',
  ]),
);

// ----------------------------------------------------------------- операции
h(2, 'Кампания');
for (const ch of opsData.CHAPTERS) {
  h(3, ch.name);
  p(ch.desc);
  p('');
  table(
    ['№', 'Операция', 'Старт', 'Задачи', 'Звёзды', 'Награда'],
    opsData.OPERATIONS.filter((o) => o.chapter === ch.id).map((o) => [
      o.num,
      `${o.name}${o.final ? ' (финал)' : ''}`,
      `волна ${o.startWave || 1} · ${DIFF[o.recommended] || o.recommended}`,
      o.objectives.map((x) => x.text).join('; '),
      o.stars.map((s) => opsData.starText(s)).join('; '),
      `${o.reward.xp} XP · ${o.reward.credits} кр.`,
    ]),
  );
}

// ----------------------------------------------------------------- события
h(2, 'События волн');
table(
  ['id', 'Название', 'С волны', 'Эффект'],
  eventsData.WAVE_EVENTS.map((e) => [e.id, e.name, e.minWave || 1, eventsData.eventModsText(e)]),
);

// ----------------------------------------------------------------- убежище
h(2, 'Убежище');
p(
  `Уровень любого объекта ограничен уровнем Штаба. Производство копится до ${safehouseData.PRODUCTION_CAP_H} ч.`,
);
p('');
for (const f of safehouseData.FACILITIES) {
  h(3, f.name);
  p(f.desc);
  p('');
  const rows = [];
  for (let l = 1; l <= safehouseData.MAX_FACILITY_LEVEL; l++) {
    const c = f.cost(l);
    const { credits, ...mats } = c;
    rows.push([l, f.effectText(l), `${credits} кр. · ${bag(mats)}`]);
  }
  table(['Ур.', 'Эффект', 'Стоимость'], rows);
}

// ----------------------------------------------------------------- мастерская
h(2, 'Мастерская');
h(3, 'Материалы');
table(
  ['id', 'Название', 'Продажа', 'Покупка', 'Описание'],
  salvageData.MATERIALS.map((m) => [
    m.id,
    m.name,
    `${salvageData.TRADE.sell[m.id]} кр.`,
    `${salvageData.TRADE.buy[m.id]} кр.`,
    m.desc,
  ]),
);
h(3, 'Рецепты');
table(
  ['Предмет', 'Тип', 'Мастерская', 'Стоимость', 'Эффект'],
  salvageData.RECIPES.map((r) => [
    r.name,
    r.kind === 'booster' ? 'бустер' : 'снаряжение',
    r.workshop ? `${r.workshop} ур.` : '—',
    bag(r.cost),
    r.kind === 'booster' ? salvageData.effectText(r.effect) : r.desc,
  ]),
);

// ----------------------------------------------------------------- мутаторы
h(2, 'Мутаторы');
p(
  `Суммарный бонус ограничен диапазоном ${mutatorsData.bonusText(mutatorsData.MIN_BONUS)} … ${mutatorsData.bonusText(mutatorsData.MAX_BONUS)}.`,
);
p('');
for (const g of mutatorsData.MUTATOR_GROUPS) {
  h(3, g.name);
  table(
    ['Мутатор', 'С уровня', 'Бонус', 'Эффект'],
    mutatorsData.MUTATORS.filter((m) => m.group === g.id).map((m) => [
      m.name,
      m.unlock,
      mutatorsData.bonusText(m.bonus),
      m.desc,
    ]),
  );
}
p(
  `Несовместимые пары: ${mutatorsData.EXCLUSIVE.map(([a, b]) => `«${mutatorsData.MUTATOR_MAP[a].name}» — «${mutatorsData.MUTATOR_MAP[b].name}»`).join(', ')}.`,
);

// ----------------------------------------------------------------- сезоны
h(2, 'Экспедиции');
p(
  `Открываются радиовышкой. Отряд: 1 + уровень вышки (до ${expData.MAX_ROSTER}), одновременных групп: 1 + уровень Штаба / 2. ` +
    `В группе до ${expData.MAX_CREW} выживших. При провале — ${Math.round(expData.FAIL_LOOT * 100)}% добычи и риск ранения на ${expData.INJURY_HOURS} ч.`,
);
h(3, 'Роли');
table(
  ['Роль', 'Описание', 'Бонус на 1 / 10 ур.'],
  Object.values(expData.ROLES).map((r) => [
    r.name,
    r.desc,
    `${r.bonusText(1)} / ${r.bonusText(expData.MAX_SURVIVOR_LEVEL)}`,
  ]),
);
h(3, 'Выжившие');
table(
  ['id', 'Имя', 'Роль', 'Найм, кр.'],
  expData.SURVIVORS.map((s) => [s.id, s.name, expData.ROLES[s.role].name, s.cost]),
);
h(3, 'Районы');
table(
  ['id', 'Район', 'Штаб', 'Время', 'Опасность', 'Шанс (1 боец)', 'Добыча', 'Кредиты', 'Находка'],
  expData.LOCATIONS.map((l) => {
    const pv = expData.previewMission(l, [{ role: 'fighter', lv: 1 }]);
    return [
      l.id,
      l.name,
      l.minHq,
      expData.hoursText(l.hours),
      expData.DANGER_NAMES[l.danger],
      expData.chanceText(pv.chance),
      `${l.amount[0]}–${l.amount[1]}`,
      `${l.credits[0]}–${l.credits[1]}`,
      l.rare ? `${salvageData.RECIPE_MAP[l.rare.booster]?.name} · ${Math.round(l.rare.chance * 100)}%` : '—',
    ];
  }),
);

h(2, 'Вылазки');
p(
  'Условия выводятся из ключа дня/недели — у всех игроков одинаковые. Мутаторы — только из группы «испытания».',
);
table(
  ['Вид', 'Мутаторов', 'Цель (волна)', 'Сложность', 'Базовая награда'],
  Object.values(sortiesData.SORTIE_KINDS).map((k) => [
    k.name,
    k.mutators,
    `${k.goal[0]}–${k.goal[1]}`,
    k.diffs.map(([d]) => DIFF[d] || d).join(', '),
    `${k.reward.credits} кр. · ${k.reward.xp} XP · ${k.reward.mats} мат.`,
  ]),
);

h(2, 'Ежедневные и еженедельные испытания');
p(
  'Шаблоны ежедневных и еженедельных испытаний (недельные — с множителем цели ×4). «Мета» засчитываются и вне забега.',
);
p('');
table(
  ['id', 'Пример (день)', 'Вес', 'Событие', 'Мета'],
  challengesMod.TEMPLATES.map((t) => {
    const { params, goal } = t.gen(
      { int: (a, b) => Math.round((a + b) / 2), pick: (x) => x[0], float: () => 0.5 },
      1,
    );
    return [t.id, t.text(params, Math.max(1, goal)), t.w, `\`${t.on}\``, t.meta ? 'да' : ''];
  }),
);

h(2, 'Сезоны');
table(
  ['id', 'Название', 'Начало', 'Конец', 'Уникальные награды'],
  seasonData.SEASONS.map((s) => [
    s.id,
    s.name,
    s.start,
    s.end,
    Object.entries(seasonData.SEASON_THEMES[s.theme].unique)
      .map(([t, r]) => `ур. ${t}: ${seasonData.rewardLabel(r)}`)
      .join('; '),
  ]),
);
p(`После ${seasonData.SEASONS.length}-го сезона расписание продолжается автоматически по кругу тем.`);
h(3, 'Дорожка наград (базовая)');
table(
  ['Ур.', 'Награда'],
  seasonData.BASE_REWARDS.map((r, i) => [i + 1, seasonData.rewardLabel(r)]),
);

// ----------------------------------------------------------------- камуфляжи
h(2, 'Камуфляжи мастерства');
table(
  ['id', 'Название', 'Условие'],
  masteryData.CAMOS.map((c) => [c.id, c.name, masteryData.camoReqText ? masteryData.camoReqText(c) : '']),
);

// ----------------------------------------------------------------- контракты
h(2, 'Контракты');
table(
  ['Уровень', 'Кредиты', 'Опыт'],
  Object.entries(bountiesData.TIERS).map(([id, t]) => [t.name || id, t.credits ?? '', t.xp ?? '']),
);

// ----------------------------------------------------------------- навыки
h(2, 'Навыки');
for (const b of perksData.BRANCHES) {
  h(3, b.name);
  table(
    ['Навык', 'Ряд', 'Макс.', 'Эффект (макс. уровень)'],
    perksData.PERKS.filter((x) => x.branch === b.id).map((x) => [
      x.name,
      x.row,
      x.max,
      typeof x.desc === 'function' ? x.desc(x.max, x) : x.desc,
    ]),
  );
}

// ----------------------------------------------------------------- достижения
h(2, 'Достижения');
for (const [cat, info] of Object.entries(achData.ACH_CATEGORIES)) {
  const list = achData.ACHIEVEMENTS.filter((a) => a.category === cat);
  if (!list.length) continue;
  h(3, `${info.name} (${list.length})`);
  table(
    ['Название', 'Уровень', 'Условие'],
    list.map((a) => [a.hidden ? `${a.name} (скрытое)` : a.name, TIER[a.tier] || a.tier || '', a.desc]),
  );
}

// ----------------------------------------------------------------- кодекс
h(2, 'Кодекс');
p(
  `Разделы: ${codexData.CODEX_SECTIONS.map((s) => s.name).join(', ')}. Записки (${codexData.NOTES.length}): ${codexData.NOTES.map((n) => `«${n.title}»`).join(', ')}.`,
);
p('');
table(
  ['Позывной', 'Роль'],
  Object.values(intelData.PERSON_LORE).map((x) => [x.name, x.role]),
);

out.push('');
h(3, 'Полевые отчёты экспедиций');
table(
  ['Район', 'Отчёт', 'Где найден'],
  Object.entries(fieldData.FIELD_REPORTS).map(([id, r]) => [
    expData.LOCATION_MAP[id]?.name || id,
    r.title,
    r.found,
  ]),
);

const text = out.join('\n').replace(/\n{3,}/g, '\n\n');
const file = path.join(ROOT, 'docs/REFERENCE.md');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (cur !== text) {
    console.error('docs/REFERENCE.md устарел — запустите npm run docs');
    process.exit(1);
  }
  console.log('docs/REFERENCE.md актуален');
} else {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log(`docs/REFERENCE.md: ${text.split('\n').length} строк`);
}
