// Тесты чистых функций убежища, трофеев и мутаторов
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const SV = await import('../src/js/features/data/salvage-data.js');
const SH = await import('../src/js/features/data/safehouse-data.js');
const MU = await import('../src/js/features/data/mutators-data.js');
const { ZOMBIES } = await import('../src/js/features/data/catalog.js');

/** Детерминированный генератор для бросков. */
const seq = (...xs) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

test('трофеи: таблица покрывает всех заражённых', () => {
  for (const z of ZOMBIES) assert.ok(SV.LOOT_TABLE[z.id], `нет добычи для ${z.id}`);
  for (const [id, t] of Object.entries(SV.LOOT_TABLE)) {
    assert.ok(t.chance > 0 && t.chance <= 1, id);
    for (const r of t.roll || []) {
      assert.ok(SV.MATERIAL_MAP[r[0]], `${id}: материал ${r[0]}`);
      assert.ok(r[2] <= r[3], `${id}: мин ≤ макс`);
    }
  }
});

test('rollLoot: промах, попадание, гарантированный набор босса', () => {
  assert.equal(SV.rollLoot('walker', seq(0.99)), null);
  // 0.0 — попали в шанс, 0.0 — первый материал (scrap 1..2), 0.0 — минимум
  assert.deepEqual(SV.rollLoot('walker', seq(0, 0, 0)), { scrap: 1 });
  assert.deepEqual(SV.rollLoot('walker', seq(0, 0, 0.99)), { scrap: 2 });
  const boss = SV.rollLoot('boss', seq(0.99));
  assert.equal(boss.scrap, 12);
  assert.equal(SV.rollLoot('boss', seq(0.5), 2).bio, 20);
  // неизвестный тип — как ходок
  assert.deepEqual(SV.rollLoot('???', seq(0, 0, 0)), { scrap: 1 });
});

test('rollLoot: множитель повышает шанс (но не выше 100%)', () => {
  // у ходока шанс 18%: бросок 0.3 — промах при ×1 и попадание при ×2
  assert.equal(SV.rollLoot('walker', seq(0.3)), null);
  assert.ok(SV.rollLoot('walker', seq(0.3, 0, 0), 2));
});

test('rollLoot: шанс выпадения (dropChance) влияет только на шанс, не на набор босса', () => {
  const ch = SV.LOOT_TABLE.walker.chance;
  // бросок чуть выше базового шанса: без бонуса — промах, с радиовышкой (+10%) — попадание
  const r = Math.min(0.99, ch * 1.05);
  assert.equal(SV.rollLoot('walker', seq(r, 0, 0)), null);
  assert.deepEqual(SV.rollLoot('walker', seq(r, 0, 0), 1, 1.1), { scrap: 1 });
  // «Пустые карманы» (×0.3) режут шанс
  assert.equal(SV.rollLoot('walker', seq(ch * 0.5, 0, 0), 1, 0.3), null);
  // гарантированный набор босса не меняется
  assert.deepEqual(SV.rollLoot('boss', seq(0.5), 1, 0.3), SV.rollLoot('boss', seq(0.5)));
  assert.equal(SV.rollLoot('walker', seq(0, 0, 0), 1, -5), null);
});

test('наборы материалов: сложение с пределом, проверка, списание, скидка', () => {
  const a = SV.emptyBag();
  SV.addBag(a, { scrap: 5, bio: 3 });
  SV.addBag(a, { scrap: 10 }, 1, 12);
  assert.deepEqual(a, { scrap: 12, chem: 0, tech: 0, bio: 3 });
  SV.addBag(a, { bio: 5 }, 0.5);
  assert.equal(a.bio, 5);
  assert.equal(SV.hasBag(a, { scrap: 12, bio: 5 }), true);
  assert.equal(SV.hasBag(a, { tech: 1 }), false);
  SV.takeBag(a, { scrap: 2, bio: 10 });
  assert.equal(a.scrap, 10);
  assert.equal(a.bio, 0);
  assert.equal(SV.bagTotal(a), 10);
  assert.deepEqual(SV.discountBag({ scrap: 10, chem: 1 }, 0.25), { scrap: 8, chem: 1 });
});

test('рецепты: у каждого есть стоимость, у бустеров — эффект', () => {
  const ids = new Set();
  for (const r of SV.RECIPES) {
    assert.ok(!ids.has(r.id), `дубль ${r.id}`);
    ids.add(r.id);
    assert.ok(SV.bagTotal(r.cost) > 0, r.id);
    if (r.kind === 'booster') assert.ok(SV.effectText(r.effect).length > 0, r.id);
    else assert.ok(r.give && Object.keys(r.give).length, r.id);
  }
  assert.equal(SV.effectText({ xpGain: 1.25 }), 'опыт +25%');
  assert.equal(SV.effectText({ damageTaken: 0.9 }), 'получаемый урон -10%');
});

test('убежище: стоимость растёт с уровнем, эффекты описаны', () => {
  for (const f of SH.FACILITIES) {
    let prev = 0;
    for (let l = 1; l <= SH.MAX_FACILITY_LEVEL; l++) {
      const c = f.cost(l);
      assert.ok(c.credits > prev, `${f.id}: цена ${l}`);
      prev = c.credits;
      assert.ok(f.effectText(l).length > 0);
      assert.ok(Array.isArray(f.effects(l)));
    }
    assert.equal(f.flavor.length, SH.MAX_FACILITY_LEVEL, `${f.id}: описания уровней`);
  }
});

test('canBuild: штаб ограничивает уровни, проверяются кредиты и материалы', () => {
  const rich = { scrap: 9999, chem: 9999, tech: 9999, bio: 9999 };
  assert.equal(SH.canBuild('armory', {}, 1e6, rich).ok, true); // 1-й уровень доступен всегда
  assert.equal(SH.canBuild('armory', { armory: 1 }, 1e6, rich).reason, 'Нужен Штаб 2 уровня');
  assert.equal(SH.canBuild('armory', { armory: 1, hq: 2 }, 1e6, rich).ok, true);
  assert.equal(SH.canBuild('hq', { hq: 5 }, 1e6, rich).reason, 'Максимальный уровень');
  assert.equal(SH.canBuild('hq', {}, 0, rich).reason, 'Не хватает кредитов');
  assert.equal(SH.canBuild('hq', {}, 1e6, {}).reason, 'Не хватает материалов');
  assert.equal(SH.canBuild('nope', {}, 1e6, rich).ok, false);
  assert.equal(SH.levelCap('hq', 0), 5);
  assert.equal(SH.levelCap('gym', 0), 1);
  assert.equal(SH.levelCap('gym', 3), 3);
});

test('производство: склад и теплица, предел накопления 12 ч', () => {
  const lv = { storage: 2, garden: 1 };
  const per = SH.productionPerHour(lv);
  assert.equal(per.credits, 50);
  assert.equal(per.scrap, 4);
  assert.equal(per.chem, 2);
  assert.equal(per.bio, 2);
  assert.deepEqual(SH.accrued(lv, 30 * 60000), { credits: 25, scrap: 2, chem: 1, tech: 0, bio: 1 });
  const day = SH.accrued(lv, 24 * 3600000);
  assert.equal(day.credits, 50 * SH.PRODUCTION_CAP_H);
  assert.equal(SH.accrued(lv, -1000).credits, 0);
  assert.equal(SH.baseScore(lv), 3);
  assert.equal(SH.BASE_MAX_SCORE, SH.FACILITIES.length * 5);
});

test('мутаторы: данные корректны, конфликты симметричны', () => {
  const ids = new Set();
  for (const m of MU.MUTATORS) {
    assert.ok(!ids.has(m.id), m.id);
    ids.add(m.id);
    assert.ok(
      MU.MUTATOR_GROUPS.some((g) => g.id === m.group),
      m.id,
    );
    assert.ok(m.mods || m.rule, `${m.id}: нет эффекта`);
  }
  for (const [a, b] of MU.EXCLUSIVE) {
    assert.ok(MU.MUTATOR_MAP[a] && MU.MUTATOR_MAP[b]);
    assert.equal(MU.conflictOf(a, [b]), b);
    assert.equal(MU.conflictOf(b, [a]), a);
  }
  assert.equal(MU.conflictOf('horde', ['tank']), null);
});

test('мутаторы: бонус суммируется и ограничивается', () => {
  assert.equal(MU.totalBonus([]), 0);
  assert.equal(MU.totalBonus(['tank', 'horde']), 0.55);
  assert.equal(MU.totalBonus(MU.MUTATORS.filter((m) => m.group === 'hard').map((m) => m.id)), MU.MAX_BONUS);
  assert.equal(MU.totalBonus(['tourist', 'rich', 'slowmo']), MU.MIN_BONUS);
  assert.equal(MU.bonusText(0.35), '+35%');
  assert.equal(MU.bonusText(-0.4), '−40%');
  assert.equal(MU.bonusText(0), '±0%');
  assert.equal(MU.mutatorCredits(10, 0.5), 300);
  assert.equal(MU.mutatorCredits(2, 1), 0);
  assert.equal(MU.mutatorCredits(10, -0.2), 0);
  assert.equal(MU.isMutatorUnlocked(MU.MUTATOR_MAP.nightmare, 14), false);
  assert.equal(MU.isMutatorUnlocked(MU.MUTATOR_MAP.nightmare, 15), true);
});
