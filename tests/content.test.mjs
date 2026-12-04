// Сквозные проверки контента: иконки из данных есть в спрайте index.html,
// вылазки детерминированы и корректны на год вперёд.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const SPRITE = new Set([...html.matchAll(/<symbol id="i-([^"]+)"/g)].map((m) => m[1]));

const SO = await import('../src/js/features/data/sorties-data.js');
const MU = await import('../src/js/features/data/mutators-data.js');
const { dayKey, weekKey } = await import('../src/js/features/core/rng.js');

/** Все значения полей icon в объекте данных (рекурсивно, без циклов). */
function collectIcons(v, out = new Set(), seen = new Set(), depth = 0) {
  if (!v || typeof v !== 'object' || seen.has(v) || depth > 6) return out;
  seen.add(v);
  if (typeof v.icon === 'string') out.add(v.icon);
  for (const x of Array.isArray(v) ? v : Object.values(v)) collectIcons(x, out, seen, depth + 1);
  return out;
}

test('спрайт иконок не пуст', () => {
  assert.ok(SPRITE.size >= 50, `иконок в спрайте: ${SPRITE.size}`);
});

test('каждая иконка из модулей данных есть в спрайте', async () => {
  const dir = new URL('../src/js/features/data/', import.meta.url);
  const missing = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const mod = await import(new URL(f, dir).href);
    for (const ic of collectIcons(Object.values(mod))) {
      // эмодзи и пути к файлам — не символы спрайта
      if (!/^[a-z0-9-]+$/.test(ic)) continue;
      if (!SPRITE.has(ic)) missing.push(`${f}: ${ic}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('вылазки: детерминированы по ключу и различаются по дням', () => {
  const a = SO.makeSortie('daily', '2026-11-29');
  const b = SO.makeSortie('daily', '2026-11-29');
  assert.deepEqual(a, b);
  const names = new Set();
  const sets = new Set();
  for (let i = 0; i < 30; i++) {
    const d = new Date(Date.UTC(2026, 10, 1 + i, 12));
    const s = SO.makeSortie('daily', d.toISOString().slice(0, 10));
    names.add(s.name);
    sets.add(s.mutators.join());
  }
  assert.ok(names.size >= 10, `разных названий: ${names.size}`);
  assert.ok(sets.size >= 15, `разных наборов: ${sets.size}`);
  assert.equal(SO.makeSortie('nope', 'x'), null);
});

test('вылазки: условия корректны на год вперёд', () => {
  for (let i = 0; i < 366; i++) {
    const d = new Date(2026, 11, 1 + i, 12);
    for (const kind of ['daily', 'weekly']) {
      const K = SO.SORTIE_KINDS[kind];
      const s = SO.makeSortie(kind, kind === 'daily' ? dayKey(d) : weekKey(d));
      assert.equal(s.mutators.length, K.mutators, `${s.id}: число мутаторов`);
      assert.equal(new Set(s.mutators).size, s.mutators.length, `${s.id}: повтор`);
      for (const id of s.mutators) {
        assert.ok(MU.MUTATOR_MAP[id], `${s.id}: ${id}`);
        assert.equal(MU.MUTATOR_MAP[id].group, 'hard', `${s.id}: ${id} не из испытаний`);
        assert.equal(
          MU.conflictOf(
            id,
            s.mutators.filter((x) => x !== id),
          ),
          null,
          `${s.id}: конфликт ${id}`,
        );
      }
      if (kind === 'daily') assert.ok(!s.mutators.includes('nightmare'), s.id);
      assert.ok(s.goal >= K.goal[0] && s.goal <= K.goal[1], `${s.id}: цель ${s.goal}`);
      assert.ok(
        K.diffs.some(([x]) => x === s.diff),
        `${s.id}: сложность ${s.diff}`,
      );
      assert.ok(s.reward.credits >= K.reward.credits, `${s.id}: награда`);
      const mats = SO.sortieMats(s);
      assert.equal(
        Object.values(mats).reduce((a, b) => a + b, 0),
        s.reward.mats,
        `${s.id}: материалы`,
      );
    }
  }
});

test('вылазки: недельная тяжелее дневной', () => {
  const d = SO.makeSortie('daily', '2027-01-10');
  const w = SO.makeSortie('weekly', '2027-W02');
  assert.ok(w.goal > d.goal);
  assert.ok(w.reward.credits > d.reward.credits);
  assert.ok(w.mutators.length > d.mutators.length);
});

test('серия вылазок дня считается по подряд идущим дням', () => {
  const h = { '2026-11-27': { done: true }, '2026-11-28': { done: true }, '2026-11-29': { done: true } };
  assert.equal(SO.dailyStreak(h, '2026-11-29', SO.prevDay), 3);
  // сегодня ещё не выполнено — серия до вчера сохраняется
  assert.equal(SO.dailyStreak(h, '2026-11-30', SO.prevDay), 3);
  assert.equal(SO.dailyStreak(h, '2026-12-01', SO.prevDay), 0);
  assert.equal(SO.prevDay('2027-03-01'), '2027-02-28');
  assert.equal(SO.prevDay('2028-03-01'), '2028-02-29');
});

test('испытания: мета-шаблоны генерируются и считают события', async () => {
  const CH = await import('../src/js/features/challenges.js');
  for (const id of ['salvage', 'craft', 'mutator_runs', 'sortie']) {
    const t = CH.TPL_MAP[id];
    assert.ok(t?.meta, `${id}: нет мета-шаблона`);
    const { goal } = t.gen({ int: (a) => a, pick: (x) => x[0], float: () => 0 }, 1);
    assert.ok(goal >= 1, id);
    assert.ok(!/undefined|NaN/.test(t.text({}, goal)), id);
  }
  assert.equal(CH.TPL_MAP.sortie.gen(null, 4).goal, 3);
  const ch = { tpl: 'salvage', goal: 10, progress: 0, done: false, params: {} };
  assert.equal(CH.applyEvent(ch, 'salvage', { bag: { scrap: 4, chem: 3 } }, {}), true);
  assert.equal(ch.progress, 7);
  CH.applyEvent(ch, 'salvage', { bag: { bio: 9 } }, {});
  assert.equal(ch.progress, 10);
  assert.equal(ch.done, true);
  assert.equal(CH.applyEvent(ch, 'craft', {}, {}), false);
  // наборы за год: без повторов шаблона внутри набора и с корректными целями
  for (let i = 0; i < 120; i++) {
    const set = CH.generateSet(
      `2027-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
      i % 2 ? 'weekly' : 'daily',
      3,
    );
    assert.equal(new Set(set.map((x) => x.tpl)).size, set.length);
    for (const x of set) assert.ok(x.goal >= 1 && Number.isFinite(x.goal), `${x.tpl}: ${x.goal}`);
  }
});
