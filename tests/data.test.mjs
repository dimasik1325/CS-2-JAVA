// Тесты чистых функций данных: события волн, операции, сезон, мастерство,
// контракты, ежедневные награды, рекорды, радио и проекция радара.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const EV = await import('../src/js/features/data/events-data.js');
const OP = await import('../src/js/features/data/operations-data.js');
const SE = await import('../src/js/features/data/season-data.js');
const MA = await import('../src/js/features/data/mastery-data.js');
const BO = await import('../src/js/features/data/bounties-data.js');
const RA = await import('../src/js/features/data/radio-data.js');
const { daysBetween, nextLoginState, weekMult, LOGIN_CYCLE } = await import('../src/js/features/login.js');
const { insertRecord, compareRecords, filterRecords } = await import('../src/js/features/records.js');
const { radarProject } = await import('../src/js/features/minimap.js');
const { goalOf, progressLabel } = await import('../src/js/features/operations.js');
const { Rng } = await import('../src/js/features/core/rng.js');

// ------------------------------------------------------------ события волн
test('eventChance: нет событий на первых волнах и сразу после события', () => {
  assert.equal(EV.eventChance(1), 0);
  assert.equal(EV.eventChance(EV.EVENT_MIN_WAVE - 1), 0);
  assert.equal(EV.eventChance(10, 1), 0);
  assert.ok(EV.eventChance(EV.EVENT_MIN_WAVE) > 0);
});

test('eventChance: растёт с волной и ограничена максимумом', () => {
  assert.ok(EV.eventChance(10) > EV.eventChance(4));
  assert.equal(EV.eventChance(500), EV.EVENT_CHANCE_MAX);
});

test('события: уникальные id, корректные веса и минимальные волны', () => {
  const ids = new Set();
  for (const e of EV.WAVE_EVENTS) {
    assert.ok(!ids.has(e.id), `повтор ${e.id}`);
    ids.add(e.id);
    assert.ok(e.name && e.desc, `${e.id}: нет текста`);
    assert.ok((e.weight ?? 1) > 0);
    assert.ok(e.minWave >= 1);
    assert.ok(Array.isArray(EV.eventModsText(e)));
  }
});

test('eventsFor: эксклюзивные события исключаются на волне босса', () => {
  const normal = EV.eventsFor(30, false);
  const boss = EV.eventsFor(30, true);
  assert.ok(boss.length <= normal.length);
  assert.ok(boss.every((e) => !e.exclusive));
});

test('охота за головами: урон по телу снижен, по голове — нет', () => {
  const hh = EV.EVENT_MAP.headhunt;
  assert.ok(hh?.fn?.damageDealt);
  assert.equal(hh.fn.damageDealt({ opts: { part: 'head' } }), 1);
  assert.equal(hh.fn.damageDealt({ opts: { explosive: true } }), 1);
  assert.ok(hh.fn.damageDealt({ opts: { part: 'body' } }) < 1);
});

// ---------------------------------------------------------------- операции
test('операции: 16 штук, у каждой глава, задачи и звёзды', () => {
  assert.equal(OP.OPERATIONS.length, 16);
  assert.equal(OP.CHAPTERS.length, 4);
  for (const op of OP.OPERATIONS) {
    assert.ok(OP.CHAPTER_MAP[op.chapter], `${op.id}: глава`);
    assert.ok(op.objectives.length >= 1);
    assert.ok(op.stars.length >= 1);
    for (const s of op.stars) assert.ok(OP.starText(s).length > 0, `${op.id}: текст звезды`);
    for (const o of op.objectives) assert.ok(goalOf(o) >= 1);
  }
  // финал основной кампании (op12) и эпилога (op16)
  assert.deepEqual(
    OP.OPERATIONS.filter((o) => o.final).map((o) => o.id),
    ['op12', 'op16'],
  );
});

test('isOpUnlocked: первая открыта, следующая — после выполнения предыдущей', () => {
  const [a, b] = OP.OPERATIONS;
  assert.equal(OP.isOpUnlocked(a, {}), true);
  assert.equal(OP.isOpUnlocked(b, {}), false);
  assert.equal(OP.isOpUnlocked(b, { [a.id]: { done: true } }), true);
});

test('starsFor: 0 без выполнения, 1 + выполненные условия', () => {
  const op = { stars: [{ type: 'time', sec: 300 }, { type: 'damage', max: 100 }, { type: 'noMedkit' }] };
  assert.equal(OP.starsFor(op, { done: false }), 0);
  assert.equal(OP.starsFor(op, { done: true, time: 999, damage: 999, medkits: 2 }), 1);
  assert.equal(OP.starsFor(op, { done: true, time: 200, damage: 50, medkits: 0 }), 4);
});

test('starMet diff: ранги сложностей', () => {
  const s = { type: 'diff', min: 'hard' };
  assert.equal(OP.starMet(s, { diff: 'normal' }), false);
  assert.equal(OP.starMet(s, { diff: 'hard' }), true);
  assert.equal(OP.starMet(s, { diff: 'nightmare' }), true);
});

test('opReward: полная награда впервые, 25% при повторе, бонус за новые звёзды', () => {
  const op = { reward: { xp: 1000, credits: 400 } };
  assert.deepEqual(OP.opReward(op, 1, 0, true), { xp: 1200, credits: 500 });
  assert.deepEqual(OP.opReward(op, 1, 1, false), { xp: 250, credits: 100 });
  assert.deepEqual(OP.opReward(op, 3, 1, false), { xp: 650, credits: 300 });
});

test('killMatches: фильтры по типу, категории, голове, ближнему бою и взрыву', () => {
  const e = { type: 'runner', weapon: { cat: 'pistol' }, head: true, melee: false, explosive: false };
  assert.ok(OP.killMatches({}, e));
  assert.ok(OP.killMatches({ zombie: 'runner', cat: 'pistol', head: true }, e));
  assert.ok(!OP.killMatches({ zombie: 'brute' }, e));
  assert.ok(!OP.killMatches({ melee: true }, e));
  assert.ok(!OP.killMatches({ explosive: true }, e));
});

test('progressLabel: формат для задач на время и на счёт', () => {
  assert.equal(progressLabel({ def: { type: 'defend' }, progress: 12.7, goal: 60 }), '12 / 60 с');
  assert.equal(progressLabel({ def: { type: 'kill' }, progress: 3, goal: 25 }), '3 / 25');
  assert.equal(progressLabel({ def: { type: 'boss' }, done: true }), 'готово');
});

// -------------------------------------------------------------------- сезон
test('сезон: 50 наград, все с текстом и иконкой', () => {
  assert.equal(SE.SEASON_REWARDS.length, SE.SEASON_TIERS);
  for (const r of SE.SEASON_REWARDS) {
    assert.ok(SE.rewardLabel(r).length > 0);
    assert.ok(SE.rewardIcon(r));
    if (r.type === 'title') assert.ok(SE.TITLE_MAP[r.id], `нет подписи ${r.id}`);
    if (r.type === 'banner') assert.ok(SE.BANNER_MAP[r.id], `нет баннера ${r.id}`);
  }
});

test('seasonTier: уровни, прогресс и бонусы после максимума', () => {
  assert.deepEqual(SE.seasonTier(0), { tier: 0, into: 0, need: SE.SEASON_TIER_XP, frac: 0, bonus: 0 });
  assert.equal(SE.seasonTier(SE.SEASON_TIER_XP * 3 + 5).tier, 3);
  assert.equal(SE.seasonTier(SE.SEASON_TIER_XP * 3 + 5).into, 5);
  const max = SE.seasonTier(SE.SEASON_TIER_XP * SE.SEASON_TIERS + SE.SEASON_BONUS_XP * 2);
  assert.equal(max.tier, SE.SEASON_TIERS);
  assert.equal(max.frac, 1);
  assert.equal(max.bonus, 2);
});

test('сезон: даты корректны', () => {
  assert.ok(Date.parse(SE.SEASON.end) > Date.parse(SE.SEASON.start));
  assert.equal(SE.seasonDaysLeft(Date.parse(SE.SEASON.end) + 1), 0);
  assert.equal(SE.seasonActive(Date.parse(SE.SEASON.start) + 1000), true);
});

// --------------------------------------------------------------- мастерство
test('masteryLevel / masteryProgress', () => {
  assert.equal(MA.masteryLevel(0, 'rifle'), 0);
  assert.equal(MA.masteryLevel(MA.MASTERY_KILLS[0], 'rifle'), 1);
  assert.equal(MA.masteryLevel(1e9, 'rifle'), MA.MASTERY_MAX);
  assert.equal(MA.masteryLevel(MA.MASTERY_KILLS_MELEE[1], 'melee'), 2);
  const p = MA.masteryProgress(MA.MASTERY_KILLS[0] + 10, 'smg');
  assert.equal(p.level, 1);
  assert.equal(p.into, 10);
  assert.equal(MA.masteryProgress(1e9, 'smg').frac, 1);
});

test('камуфляжи: по одному на уровень мастерства + особые', () => {
  for (let l = 1; l <= MA.MASTERY_MAX; l++)
    assert.ok(
      MA.CAMOS.some((c) => c.req.level === l),
      `уровень ${l}`,
    );
  for (const k of ['gold', 'diamond', 'dark']) assert.ok(MA.CAMOS.some((c) => c.req[k]));
  for (const c of MA.CAMOS) assert.ok(MA.camoReqText(c, 'rifle').length > 0);
});

// ---------------------------------------------------------------- контракты
test('goalFor / niceGoal: цели растут со сложностью и «круглые»', () => {
  const tpl = BO.TEMPLATE_MAP.kill_head;
  const e = BO.goalFor(tpl, 'easy');
  const h = BO.goalFor(tpl, 'hard');
  assert.ok(h > e);
  assert.equal(BO.niceGoal(47), 45);
  assert.equal(BO.niceGoal(123), 120);
  assert.equal(BO.goalFor(BO.TEMPLATE_MAP.boss, 'hard'), 2);
});

test('makeBounty: уважает ограничения уровней и исключения', () => {
  const rng = new Rng(42);
  for (let i = 0; i < 200; i++) {
    const b = BO.makeBounty(rng, 'easy', ['kill_head']);
    const t = BO.TEMPLATE_MAP[b.tpl];
    assert.ok(!t.tiers || t.tiers.includes('easy'), `${b.tpl} не для простого уровня`);
    assert.notEqual(b.tpl, 'kill_head');
    assert.ok(BO.bountyText(b).length > 0);
    assert.ok(b.goal >= 1);
  }
});

test('bountyKillMatches: фильтр дистанции и типа', () => {
  const far = { tpl: 'kill_far', param: null };
  assert.ok(BO.bountyKillMatches(far, { distance: 40 }));
  assert.ok(!BO.bountyKillMatches(far, { distance: 10 }));
  const tp = { tpl: 'kill_type', param: 'brute' };
  assert.ok(BO.bountyKillMatches(tp, { type: 'brute' }));
  assert.ok(!BO.bountyKillMatches(tp, { type: 'runner' }));
  assert.ok(!BO.bountyKillMatches({ tpl: 'boss' }, { boss: true }));
});

// ----------------------------------------------------- ежедневные награды
test('daysBetween', () => {
  assert.equal(daysBetween('2026-11-28', '2026-11-29'), 1);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('', '2027-01-01'), Infinity);
});

test('nextLoginState: серия, прощённый пропуск, сброс', () => {
  const st = { last: '2026-11-28', streak: 3, day: 3, total: 10 };
  assert.deepEqual(nextLoginState(st, '2026-11-28'), { streak: 3, day: 3, total: 10, fresh: false });
  assert.deepEqual(nextLoginState(st, '2026-11-29'), { streak: 4, day: 4, total: 11, fresh: true });
  assert.deepEqual(nextLoginState(st, '2026-11-30'), { streak: 4, day: 4, total: 11, fresh: true });
  assert.deepEqual(nextLoginState(st, '2026-12-05'), { streak: 1, day: 1, total: 11, fresh: true });
  assert.equal(nextLoginState({ ...st, day: 7 }, '2026-11-29').day, 1);
  assert.equal(nextLoginState({ last: '', streak: 0, day: 0, total: 0 }, '2026-11-29').day, 1);
});

test('weekMult и цикл наград', () => {
  assert.equal(weekMult(1), 1);
  assert.equal(weekMult(8), 1.1);
  assert.equal(weekMult(1000), 1.5);
  assert.equal(LOGIN_CYCLE.length, 7);
});

// ------------------------------------------------------------------ рекорды
test('insertRecord: сортировка по очкам, волне и времени, ограничение длины', () => {
  const list = [];
  for (let i = 0; i < 12; i++) insertRecord(list, { score: i * 10, wave: 1, time: 100 }, 10);
  assert.equal(list.length, 10);
  assert.equal(list[0].score, 110);
  assert.equal(insertRecord(list, { score: 1, wave: 1, time: 1 }, 10), 0);
  assert.equal(insertRecord(list, { score: 999, wave: 1, time: 1 }, 10), 1);
  assert.ok(compareRecords({ score: 5, wave: 2, time: 9 }, { score: 5, wave: 1, time: 1 }) < 0);
  assert.ok(compareRecords({ score: 5, wave: 2, time: 1 }, { score: 5, wave: 2, time: 9 }) < 0);
});

test('filterRecords', () => {
  const l = [
    { mode: 'survival', diff: 'hard', map: 'a' },
    { mode: 'horde', diff: 'hard', map: 'b' },
  ];
  assert.equal(filterRecords(l, { mode: 'survival' }).length, 1);
  assert.equal(filterRecords(l, { diff: 'hard' }).length, 2);
  assert.equal(filterRecords(l, { map: 'b' }).length, 1);
});

// --------------------------------------------------------------------- радио
test('радио: подстановка переменных и условия реплик', () => {
  assert.equal(RA.fillLine('Волна {wave}, {x}', { wave: 7 }), 'Волна 7, {x}');
  assert.equal(RA.lineAllowed({ when: { minWave: 8 } }, { wave: 3 }), false);
  assert.equal(RA.lineAllowed({ when: { minWave: 8 } }, { wave: 9 }), true);
  assert.equal(RA.lineAllowed({ when: { maxRuns: 5 } }, { runs: 6 }), false);
  for (const [k, lines] of Object.entries(RA.RADIO_LINES))
    for (const l of lines) assert.ok(RA.SPEAKERS[l.s], `${k}: неизвестный позывной ${l.s}`);
  assert.ok(RA.totalLines() > 80);
});

// -------------------------------------------------------------------- радар
test('radarProject: масштаб, поворот и прижатие к краю', () => {
  const v = { player: { x: 0, z: 0 }, c: 1, s: 0, R: 78, range: 75 };
  const p = radarProject(75 / 2, 0, v);
  assert.ok(Math.abs(p.x - 39) < 1e-9);
  assert.equal(p.edge, false);
  const far = radarProject(1000, 0, v);
  assert.equal(far.edge, true);
  assert.ok(Math.abs(Math.hypot(far.x, far.y) - (78 - 6)) < 1e-9);
  const rot = radarProject(10, 0, { ...v, c: 0, s: 1 });
  assert.ok(Math.abs(rot.x) < 1e-9 && rot.y > 0);
});

test('расписание сезонов: смена по датам и автопродолжение', async () => {
  const SD = await import('../src/js/features/data/season-data.js');
  const at = (d) => SD.seasonAt(Date.parse(d + 'T12:00:00Z'));
  assert.equal(at('2026-10-01').id, 's1-2026'); // до старта — первый сезон
  assert.equal(at('2026-12-31').id, 's1-2026');
  assert.equal(at('2027-02-01').id, 's2-2027');
  assert.equal(at('2027-07-31').id, 's3-2027');
  assert.equal(at('2027-10-15').id, 's4-2027');
  const s5 = at('2027-12-01');
  assert.equal(s5.num, 5);
  assert.equal(s5.theme, 'winter');
  assert.equal(s5.start, '2027-11-01');
  assert.equal(s5.end, '2028-02-01');
  assert.equal(at('2028-03-01').theme, 'spring');
  assert.equal(SD.addMonths('2027-11-01', 3), '2028-02-01');
  // последовательность без разрывов
  for (let n = 1; n < 12; n++) assert.equal(SD.seasonByNum(n).end, SD.seasonByNum(n + 1).start);
});

test('дорожка наград: уникальные награды темы, все ссылки существуют', async () => {
  const SD = await import('../src/js/features/data/season-data.js');
  for (const s of SD.SEASONS) {
    const r = SD.rewardsFor(s);
    assert.equal(r.length, SD.SEASON_TIERS);
    for (const x of r) {
      if (x.type === 'title') assert.ok(SD.TITLE_MAP[x.id], `${s.id}: подпись ${x.id}`);
      if (x.type === 'banner') assert.ok(SD.BANNER_MAP[x.id], `${s.id}: баннер ${x.id}`);
    }
  }
  assert.deepEqual(SD.rewardsFor(SD.SEASONS[1])[49], { type: 'banner', id: 'thaw' });
  assert.deepEqual(SD.rewardsFor(SD.SEASONS[0])[49], { type: 'banner', id: 'deadseason' });
});

test('refreshSeason: живой объект сезона и награды обновляются на месте', async () => {
  const SD = await import('../src/js/features/data/season-data.js');
  const rewards = SD.SEASON_REWARDS;
  const before = SD.SEASON.id;
  assert.equal(SD.refreshSeason(Date.parse('2027-03-01T00:00:00Z')), true);
  assert.equal(SD.SEASON.id, 's2-2027');
  assert.equal(SD.SEASON_REWARDS, rewards);
  assert.equal(rewards[49].id, 'thaw');
  assert.equal(SD.refreshSeason(Date.parse('2027-03-02T00:00:00Z')), false);
  SD.refreshSeason(Date.now());
  assert.equal(SD.SEASON.id, before);
});

test('манифест моделей: окна перезарядки корректны, АК-47 играет родной клип перезарядки', async () => {
  const fs = await import('node:fs');
  const cfg = JSON.parse(fs.readFileSync(new URL('../models/sketchfab.json', import.meta.url), 'utf8'));
  for (const [name, e] of Object.entries(cfg.weapons)) {
    if (e.reloadRange) {
      assert.equal(e.reloadRange.length, 2, name);
      assert.ok(e.reloadRange[0] >= 0 && e.reloadRange[1] - e.reloadRange[0] > 0.3, name);
    }
    if (e.hide) assert.doesNotThrow(() => new RegExp(e.hide), name);
  }
  const ak = cfg.weapons.weapon_ak47;
  assert.equal(ak.uid, 'b95778a564094fc3a49d1d6a3b6a30ab');
  assert.match(ak.reloadClip, /reload/i);
  assert.equal(ak.animTries, 1, 'при отказе модели не подменять её случайным результатом поиска');
});
