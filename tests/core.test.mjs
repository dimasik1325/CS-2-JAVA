// Тесты ядра: шина событий, модификаторы, слияние профиля, генератор случайных чисел.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { bus, mods } = await import('../src/js/features/core/bus.js');
const { deepMerge, defaultProfile } = await import('../src/js/features/core/store.js');
const { Rng, dayKey, hashString } = await import('../src/js/features/core/rng.js');

test('bus: приоритет и прерывание цепочки при return false', () => {
  const order = [];
  bus.on('t:prio', () => order.push('low'), { prio: -1, owner: 'test' });
  bus.on('t:prio', () => order.push('high'), { prio: 10, owner: 'test' });
  bus.on('t:prio', () => order.push('mid'), { owner: 'test' });
  bus.emit('t:prio');
  assert.deepEqual(order, ['high', 'mid', 'low']);
  order.length = 0;
  bus.on('t:stop', () => false, { prio: 5, owner: 'test' });
  bus.on('t:stop', () => order.push('never'), { owner: 'test' });
  bus.emit('t:stop');
  assert.deepEqual(order, []);
  bus.offOwner('test');
});

test('bus: возврат 0 / undefined / строки цепочку не прерывает', () => {
  let n = 0;
  bus.on('t:ret', () => 0, { prio: 3, owner: 'test' });
  bus.on('t:ret', () => '', { prio: 2, owner: 'test' });
  bus.on('t:ret', () => undefined, { prio: 1, owner: 'test' });
  bus.on('t:ret', () => n++, { owner: 'test' });
  bus.emit('t:ret');
  assert.equal(n, 1);
  bus.offOwner('test');
});

test('bus: ошибка обработчика не ломает остальные; once срабатывает один раз', () => {
  let ok = 0;
  const warn = console.warn;
  console.warn = () => {};
  bus.on(
    't:err',
    () => {
      throw new Error('x');
    },
    { prio: 1, owner: 'test' },
  );
  bus.on('t:err', () => ok++, { owner: 'test' });
  bus.emit('t:err');
  console.warn = warn;
  assert.equal(ok, 1);
  let once = 0;
  bus.once('t:once', () => once++);
  bus.emit('t:once');
  bus.emit('t:once');
  assert.equal(once, 1);
  bus.offOwner('test');
});

test('mods: mul / add / функции / removePrefix', () => {
  mods.set('t_ch', 'a', 2);
  mods.set('t_ch', 'b', (c) => (c.head ? 3 : 1));
  assert.equal(mods.mul('t_ch', { head: false }), 2);
  assert.equal(mods.mul('t_ch', { head: true }), 6);
  mods.set('t_add', 'x:1', 3);
  mods.set('t_add', 'x:2', 2);
  assert.equal(mods.add('t_add'), 5);
  mods.removePrefix('x:');
  assert.equal(mods.add('t_add'), 0);
  mods.remove('t_ch', 'a');
  mods.remove('t_ch', 'b');
  assert.equal(mods.mul('t_ch'), 1);
});

test('deepMerge: добавляет новые поля, сохраняет данные игрока', () => {
  const def = { a: 1, nested: { x: 1, y: 2 }, list: [1], s: 'q' };
  const src = { a: 5, nested: { x: 9 }, extra: true, list: [7, 8], s: 42 };
  assert.deepEqual(deepMerge(def, src), { a: 5, nested: { x: 9, y: 2 }, list: [7, 8], s: 'q', extra: true });
  assert.deepEqual(deepMerge(def, null), def);
});

test('профиль: старое сохранение получает поля обновления 1.4', () => {
  const old = { xp: 5000, career: { kills: 10 }, settings: { lang: 'en' } };
  const p = deepMerge(defaultProfile(), old);
  assert.equal(p.xp, 5000);
  assert.equal(p.career.kills, 10);
  assert.equal(p.settings.lang, 'en');
  for (const k of ['operations', 'season', 'mastery', 'login', 'records', 'cosmetics', 'bounties'])
    assert.ok(k in p, k);
  assert.equal(p.settings.waveEvents, true);
  assert.equal(p.career.opsCompleted, 0);
});

test('Rng: детерминированность и диапазоны', () => {
  const a = new Rng(7);
  const b = new Rng(7);
  for (let i = 0; i < 50; i++) assert.equal(a.float(), b.float());
  const r = new Rng(1);
  for (let i = 0; i < 500; i++) {
    const x = r.float();
    assert.ok(x >= 0 && x < 1);
  }
  const items = [{ w: 0 }, { w: 1 }];
  for (let i = 0; i < 50; i++) assert.equal(r.weighted(items), items[1]);
  assert.match(dayKey(new Date(2026, 10, 9)), /^2026-11-09$/);
  assert.equal(hashString('abc'), hashString('abc'));
});
