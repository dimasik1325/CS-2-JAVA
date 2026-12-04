// Английская локализация: у видимых строк контента 1.4 есть перевод,
// в словаре нет дублей, шаблоны с функциями переводят вложенные части.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { EN, PATTERNS_EN } = await import('../src/js/features/data/i18n-en.js');
const { translate } = await import('../src/js/features/i18n.js');

const CYR = /[а-яё]/i;
/** Строки без перевода (ни точного, ни по шаблону). */
function missing(strings) {
  const out = [];
  for (const s of strings) {
    if (!s || typeof s !== 'string' || !CYR.test(s)) continue;
    if (s in EN) continue;
    if (PATTERNS_EN.some(([re]) => re.test(s))) continue;
    out.push(s);
  }
  return out;
}

test('словарь EN без повторяющихся ключей', () => {
  const src = readFileSync(new URL('../src/js/features/data/i18n-en.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export const EN = {'), src.indexOf('export const PATTERNS_EN'));
  const keys = [...body.matchAll(/^ {2}('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[^\s:'"/][^:]*?):/gm)].map((m) =>
    m[1].replace(/^['"]|['"]$/g, ''),
  );
  const seen = new Set();
  const dups = keys.filter((k) => (seen.has(k) ? true : (seen.add(k), false)));
  assert.deepEqual(dups, []);
  assert.ok(keys.length > 1000);
});

test('контент 1.4 переведён: достижения, мутаторы, убежище, сезоны, вылазки, экспедиции', async () => {
  const ad = await import('../src/js/features/data/achievements-data.js');
  const mu = await import('../src/js/features/data/mutators-data.js');
  const sh = await import('../src/js/features/data/safehouse-data.js');
  const sv = await import('../src/js/features/data/salvage-data.js');
  const sd = await import('../src/js/features/data/season-data.js');
  const so = await import('../src/js/features/data/sorties-data.js');
  const ex = await import('../src/js/features/data/expeditions-data.js');
  const cf = await import('../src/js/features/data/codex-field.js');
  const strings = [
    ...ad.ACHIEVEMENTS.flatMap((a) => [a.name, a.desc]),
    ...mu.MUTATORS.flatMap((m) => [m.name, m.desc]),
    ...sh.FACILITIES.flatMap((f) => [f.name, f.desc]),
    ...sv.MATERIALS.flatMap((m) => [m.name, m.short, m.desc]),
    ...sv.RECIPES.flatMap((r) => [r.name, r.desc]),
    ...Object.values(sd.TITLES).map((t) => t.name),
    ...Object.values(sd.BANNERS).map((b) => b.name),
    ...sd.SEASONS.flatMap((s) => [s.name, s.desc]),
    ...Object.values(so.SORTIE_KINDS).flatMap((k) => [k.name, k.desc]),
    ...so.SORTIE_NAMES,
    ...Object.values(ex.ROLES).flatMap((r) => [r.name, r.desc, r.bonusText(1), r.bonusText(10)]),
    ...ex.SURVIVORS.flatMap((s) => [s.name, s.bio]),
    ...ex.LOCATIONS.flatMap((l) => [l.name, l.desc, ex.hoursText(l.hours)]),
    ...ex.DANGER_NAMES,
    ...Object.values(cf.FIELD_REPORTS).flatMap((r) => [r.title, r.found]),
    cf.FIELD_HINT,
  ];
  assert.deepEqual(missing(strings), []);
});

test('шаблоны с функциями переводят вложенные части', () => {
  assert.equal(translate('Сезон 2 · Оттепель', 'en'), 'Season 2 · Thaw');
  assert.equal(translate('«Пепельная среда»', 'en'), '“Ash Wednesday”');
  assert.equal(translate('Экспедиция вернулась: Школа №17', 'en'), 'Expedition returned: School No. 17');
  assert.equal(translate('Кирилл «Бык» сейчас занят', 'en'), 'Kirill “Bull” is busy right now');
  assert.equal(translate('Изготовить 3 предмета в мастерской', 'en'), 'Craft 3 items in the workshop');
  assert.equal(translate('  Отряд  ', 'en'), '  Squad  ');
  assert.equal(translate('Отряд', 'ru'), 'Отряд');
});
