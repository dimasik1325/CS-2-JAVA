// Экспедиции: чистые функции данных (прогноз, исход, ограничения, уровни).
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const EX = await import('../src/js/features/data/expeditions-data.js');
const { RECIPE_MAP, MATERIAL_MAP } = await import('../src/js/features/data/salvage-data.js');
const { FACILITIES, MAX_FACILITY_LEVEL } = await import('../src/js/features/data/safehouse-data.js');

test('данные: выжившие и районы корректны', () => {
  assert.equal(new Set(EX.SURVIVORS.map((s) => s.id)).size, EX.SURVIVORS.length);
  for (const s of EX.SURVIVORS) {
    assert.ok(EX.ROLES[s.role], `${s.id}: роль ${s.role}`);
    assert.ok(s.cost > 0 && s.bio && s.name, s.id);
  }
  // каждая роль представлена хотя бы двумя выжившими
  for (const r of Object.keys(EX.ROLES))
    assert.ok(EX.SURVIVORS.filter((s) => s.role === r).length >= 2, `мало выживших с ролью ${r}`);
  assert.ok(EX.SURVIVORS.length >= EX.MAX_ROSTER);
  let prevHq = 0;
  for (const l of EX.LOCATIONS) {
    assert.ok(l.danger >= 1 && l.danger <= 5, l.id);
    assert.ok(l.hours > 0 && l.hours <= 12, l.id);
    assert.ok(l.amount[0] <= l.amount[1] && l.credits[0] <= l.credits[1], l.id);
    assert.ok(l.minHq >= prevHq && l.minHq <= MAX_FACILITY_LEVEL, `${l.id}: районы упорядочены по Штабу`);
    prevHq = l.minHq;
    for (const k of Object.keys(l.mats)) assert.ok(MATERIAL_MAP[k], `${l.id}: материал ${k}`);
    if (l.rare) {
      assert.ok(RECIPE_MAP[l.rare.booster]?.kind === 'booster', `${l.id}: бустер ${l.rare.booster}`);
      assert.ok(l.rare.chance > 0 && l.rare.chance < 1, l.id);
    }
    assert.ok(EX.DANGER_NAMES[l.danger], l.id);
  }
  assert.ok(FACILITIES.some((f) => f.id === 'tower') && FACILITIES.some((f) => f.id === 'hq'));
});

test('отряд и группы зависят от радиовышки и Штаба', () => {
  assert.equal(EX.rosterCap(0), 0);
  assert.equal(EX.rosterCap(1), 2);
  assert.equal(EX.rosterCap(5), EX.MAX_ROSTER);
  assert.equal(EX.missionSlots(0), 1);
  assert.equal(EX.missionSlots(3), 2);
  assert.equal(EX.missionSlots(5), 3);
});

test('уровни выживших: опыт растёт, максимум 10', () => {
  assert.deepEqual(EX.survivorLevel(0), { lv: 1, xp: 0, need: EX.survivorXpNeed(1) });
  let total = 0;
  for (let l = 1; l < EX.MAX_SURVIVOR_LEVEL; l++) {
    assert.ok(EX.survivorXpNeed(l + 1) > EX.survivorXpNeed(l));
    total += EX.survivorXpNeed(l);
  }
  assert.equal(EX.survivorLevel(total).lv, 10);
  assert.equal(EX.survivorLevel(total - 1).lv, 9);
  assert.equal(EX.survivorLevel(total * 10).need, 0);
  assert.ok(EX.missionXp(EX.LOCATIONS.at(-1), true) > EX.missionXp(EX.LOCATIONS[0], true));
  assert.equal(EX.missionXp(EX.LOCATIONS[0], false), Math.round(EX.missionXp(EX.LOCATIONS[0], true) / 2));
});

test('прогноз: роли дают свои бонусы, всё в границах', () => {
  const loc = EX.LOCATION_MAP.market;
  const base = EX.previewMission(loc, [{ role: 'scavenger', lv: 1 }]);
  const scout = EX.previewMission(loc, [{ role: 'scout', lv: 5 }]);
  const fighter = EX.previewMission(loc, [{ role: 'fighter', lv: 5 }]);
  const medic = EX.previewMission(loc, [{ role: 'medic', lv: 5 }]);
  const eng = EX.previewMission(loc, [{ role: 'engineer', lv: 5 }]);
  assert.ok(scout.hours < loc.hours);
  assert.ok(fighter.chance > scout.chance);
  assert.ok(medic.injury < scout.injury);
  assert.ok(eng.credits[1] > scout.credits[1]);
  assert.ok(base.lootMul > scout.lootMul);
  // пустой отряд — базовые значения района
  const none = EX.previewMission(loc, []);
  assert.deepEqual(none.amount, loc.amount);
  assert.equal(none.hours, loc.hours);
  // большой отряд лучше одиночки
  const trio = EX.previewMission(loc, [
    { role: 'scout', lv: 1 },
    { role: 'scout', lv: 1 },
    { role: 'scout', lv: 1 },
  ]);
  assert.ok(trio.chance > EX.previewMission(loc, [{ role: 'scout', lv: 1 }]).chance);
  for (const l of EX.LOCATIONS)
    for (const crew of [
      [{ role: 'scout', lv: 1 }],
      [
        { role: 'fighter', lv: 10 },
        { role: 'medic', lv: 10 },
        { role: 'scout', lv: 10 },
      ],
    ]) {
      const p = EX.previewMission(l, crew);
      assert.ok(p.chance >= 0.2 && p.chance <= 0.97, `${l.id}: шанс ${p.chance}`);
      assert.ok(p.injury >= 0.03 && p.injury <= 0.8, `${l.id}: ранение ${p.injury}`);
      assert.ok(p.hours >= l.hours * 0.55 && p.hours <= l.hours, `${l.id}: время ${p.hours}`);
    }
  // опасные районы рискованнее
  const lone = [{ role: 'scavenger', lv: 1 }];
  assert.ok(
    EX.previewMission(EX.LOCATION_MAP.lab, lone).chance <
      EX.previewMission(EX.LOCATION_MAP.garages, lone).chance,
  );
});

test('исход: детерминирован сидом, провал даёт меньше и может ранить', () => {
  const loc = EX.LOCATION_MAP.plant;
  const crew = [
    { id: 'a', role: 'scavenger', lv: 1 },
    { id: 'b', role: 'scout', lv: 1 },
  ];
  assert.deepEqual(EX.resolveMission(loc, crew, 'x1'), EX.resolveMission(loc, crew, 'x1'));
  let ok = 0;
  let fail = 0;
  let injured = 0;
  let rare = 0;
  let okLoot = 0;
  let failLoot = 0;
  for (let i = 0; i < 400; i++) {
    const r = EX.resolveMission(loc, crew, 'seed' + i);
    const sum = Object.values(r.mats).reduce((a, b) => a + b, 0);
    assert.ok(r.credits >= 0 && sum >= 0);
    if (r.success) {
      ok++;
      okLoot += sum;
      assert.deepEqual(r.injured, []);
      if (r.rare) rare++;
    } else {
      fail++;
      failLoot += sum;
      assert.equal(r.rare, null);
      injured += r.injured.length;
      for (const id of r.injured) assert.ok(['a', 'b'].includes(id));
    }
  }
  const pv = EX.previewMission(loc, crew);
  assert.ok(Math.abs(ok / 400 - pv.chance) < 0.08, `успехов ${ok}/400 при шансе ${pv.chance}`);
  assert.ok(fail > 0 && injured > 0 && rare > 0);
  assert.ok(failLoot / fail < (okLoot / ok) * 0.5);
});

test('canSend: Штаб, размер отряда, занятость, свободные группы', () => {
  const loc = EX.LOCATION_MAP.lab;
  assert.equal(EX.canSend(null, ['a']).ok, false);
  assert.match(EX.canSend(loc, ['a'], { hq: 2 }).reason, /Штаб 5/);
  assert.equal(EX.canSend(EX.LOCATION_MAP.garages, []).ok, false);
  assert.equal(EX.canSend(EX.LOCATION_MAP.garages, ['a', 'b', 'c', 'd']).ok, false);
  assert.equal(EX.canSend(EX.LOCATION_MAP.garages, ['a', 'a']).ok, false);
  assert.equal(EX.canSend(EX.LOCATION_MAP.garages, ['a'], { slotsUsed: 1, slots: 1 }).ok, false);
  assert.match(EX.canSend(EX.LOCATION_MAP.garages, ['lena'], { busy: (id) => id === 'lena' }).reason, /Лена/);
  assert.equal(EX.canSend(loc, ['a', 'b', 'c'], { hq: 5, slots: 3, slotsUsed: 2 }).ok, true);
});

test('тексты: шанс и длительность', () => {
  assert.equal(EX.chanceText(0.875), '88%');
  assert.equal(EX.hoursText(0.5), '30 мин');
  assert.equal(EX.hoursText(2), '2 ч');
  assert.equal(EX.hoursText(2.25), '2 ч 15 мин');
});

test('у каждого района есть полевой отчёт для кодекса', async () => {
  const { FIELD_REPORTS, FIELD_HINT } = await import('../src/js/features/data/codex-field.js');
  assert.deepEqual(Object.keys(FIELD_REPORTS).sort(), EX.LOCATIONS.map((l) => l.id).sort());
  for (const [id, r] of Object.entries(FIELD_REPORTS)) {
    assert.ok(r.title && r.found, id);
    assert.ok(Array.isArray(r.text) && r.text.length >= 2, `${id}: текст`);
    for (const t of r.text) assert.ok(t.length > 80, `${id}: слишком короткий абзац`);
  }
  assert.ok(FIELD_HINT);
});

test('истории журнала: подставляют имя и район, учитывают исход', () => {
  const ok = { success: true, rare: null, injured: [] };
  const s1 = EX.storyFor(ok, ['Яна'], 'Школа №17', 'a');
  assert.equal(s1, EX.storyFor(ok, ['Яна'], 'Школа №17', 'a'));
  assert.ok(!/\{who\}|\{loc\}/.test(s1));
  assert.ok(s1.includes('Яна') || s1.includes('Школа №17'));
  const pools = { injury: EX.STORIES.injury, rare: EX.STORIES.rare, fail: EX.STORIES.fail };
  const strip = (t) => t.replaceAll('{who}', 'Х').replaceAll('{loc}', 'Р');
  const inPool = (txt, pool) => pool.some((p) => strip(p) === txt);
  for (let i = 0; i < 20; i++) {
    assert.ok(inPool(EX.storyFor({ success: false, injured: ['x'] }, ['Х'], 'Р', i), pools.injury));
    assert.ok(inPool(EX.storyFor({ success: true, rare: 'b_xp', injured: [] }, ['Х'], 'Р', i), pools.rare));
    assert.ok(inPool(EX.storyFor({ success: false, injured: [] }, ['Х'], 'Р', i), pools.fail));
  }
  for (const pool of Object.values(EX.STORIES)) for (const t of pool) assert.ok(t.includes('{who}'), t);
  assert.ok(EX.storyFor(ok, [], 'Р', 'z').length > 10);
});
