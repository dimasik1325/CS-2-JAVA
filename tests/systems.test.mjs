// Интеграционный тест: все системы запускаются без DOM, проживают забег
// (волны, убийства, деньги, события), операцию и экран итогов без ошибок.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('three');

const player = {
  pos: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  hp: 100,
  maxHp: 100,
  armor: 0,
  feet: 0,
  vel: new THREE.Vector3(),
};
const G = (globalThis.G = {
  inGame: false,
  state: 'menu',
  playerDead: true,
  wave: 1,
  zombies: [],
  player,
  W: { inv: {}, ads: 0, reload: 0 },
  settings: { particles: 1, viewDist: 160 },
  stats: { kills: 0, headshots: 0, shots: 0, hits: 0, score: 0, money: 0, time: 0 },
  diffKey: 'normal',
  diff: { name: 'N' },
  hud: { notify() {}, center() {}, hitmarker() {} },
  addMoney(v) {
    globalThis.save.money += v;
  },
  setLoadout(ids) {
    this.lo = ids;
  },
  endRun(r) {
    this.ended = r;
  },
  floorAt: () => 0,
  pad: {},
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(),
  audio: { pickup() {} },
  world: {
    spawnPoints: [new THREE.Vector3(12, 0, 8), new THREE.Vector3(-20, 0, 15), new THREE.Vector3(25, 0, -30)],
  },
});
globalThis.save = {
  money: 0,
  supplies: { grenades: 1, medkits: 1, armor: 0 },
  loadout: ['knife', 'glock'],
  owned: ['knife', 'glock'],
};
globalThis.WEAPON_MAP = {
  glock: { id: 'glock', cat: 'pistol', name: 'Glock' },
  knife: { id: 'knife', cat: 'melee', name: 'Knife' },
  ak47: { id: 'ak47', cat: 'rifle', name: 'AK' },
};
globalThis.WEAPONS = Object.values(globalThis.WEAPON_MAP);

const { initFeatures, bus, EVENTS, profile } = await import('../src/js/features/index.js');
const errors = [];
const warn = console.warn;
const error = console.error;
console.warn = (...a) => errors.push(a.map(String).join(' '));
console.error = (...a) => errors.push(a.map(String).join(' '));
const { failed } = initFeatures();
const ZS = globalThis.ZS;
const emit = (n, e = {}) => bus.emit(n, e);
G.startGame = (d) => {
  G.inGame = true;
  G.state = 'playing';
  G.playerDead = false;
  G.wave = 1;
  emit(EVENTS.GAME_START, { diffKey: d, mode: 'survival', map: 'map_newyork' });
};
const kill = (o = {}) =>
  emit(EVENTS.KILL, {
    zombie: { type: 'walker', def: {}, pos: new THREE.Vector3() },
    type: 'walker',
    head: true,
    weapon: globalThis.WEAPON_MAP.ak47,
    boss: false,
    overlord: false,
    melee: false,
    explosive: false,
    distance: 12,
    score: 10,
    pos: new THREE.Vector3(),
    ...o,
  });

test('все системы инициализируются', () => {
  assert.deepEqual(failed, []);
  for (const k of [
    'operations',
    'waveEvents',
    'season',
    'login',
    'records',
    'mastery',
    'bounties',
    'radio',
    'photo',
    'cosmetics',
  ])
    assert.ok(ZS[k], `нет window.ZS.${k}`);
});

test('обычный забег: прогресс, рекорд, сезон, мастерство', () => {
  const xp0 = profile.data.season.xp;
  G.startGame('normal');
  for (let w = 1; w <= 6; w++) {
    emit(EVENTS.WAVE_START, { n: w, boss: w === 5, count: 10 });
    for (let k = 0; k < 30; k++) kill({ boss: w === 5 && k === 0 });
    for (let i = 0; i < 20; i++) emit(EVENTS.TICK, { dt: 0.25, state: 'playing' });
    emit(EVENTS.MONEY, { amount: 500 });
    emit(EVENTS.WAVE_END, { n: w });
    G.wave = w + 1;
  }
  const go = {
    stats: { kills: 180, headshots: 180, shots: 200, hits: 190, score: 9000, time: 420 },
    wave: 6,
    diffKey: 'normal',
    mode: 'survival',
    extra: [],
  };
  emit(EVENTS.GAME_OVER, go);
  G.inGame = false;
  emit(EVENTS.MENU);
  assert.ok(profile.data.records.length >= 1);
  assert.ok(profile.data.season.xp > xp0);
  assert.ok(ZS.mastery.level('ak47') >= 3);
  assert.ok(go.extra.some((x) => x.label === 'Сезонный пропуск'));
});

test('цепочка KILL не прерывается новыми системами', () => {
  let reached = 0;
  bus.on(EVENTS.KILL, () => reached++, { prio: -1000, owner: 'probe' });
  G.inGame = true;
  kill();
  kill({ boss: true });
  bus.offOwner('probe');
  G.inGame = false;
  assert.equal(reached, 2);
});

test('цепочка MENU доходит до последних обработчиков', () => {
  let reached = 0;
  bus.on(EVENTS.MENU, () => reached++, { prio: -10000, owner: 'probe' });
  emit(EVENTS.MENU);
  bus.offOwner('probe');
  assert.equal(reached, 1);
});

test('операция 1 проходится от запуска до награды', () => {
  const ops = ZS.operations;
  const c0 = profile.data.credits;
  assert.equal(ops.launch('op01', 'normal'), true);
  assert.equal(ops.active?.id, 'op01');
  let guard = 0;
  while (ops.active && !ops.result && guard++ < 50) {
    emit(EVENTS.WAVE_START, { n: G.wave, count: 10 });
    for (let k = 0; k < 30; k++) kill();
    emit(EVENTS.WAVE_END, { n: G.wave });
    G.wave++;
  }
  assert.ok(ops.result?.done, 'операция не завершилась');
  assert.ok(ops.result.stars >= 1);
  assert.ok(profile.data.operations.op01.done);
  assert.ok(profile.data.credits > c0);
  const go = {
    stats: { kills: 60, time: 100 },
    wave: G.wave,
    diffKey: 'normal',
    mode: 'survival',
    extra: [],
  };
  emit(EVENTS.GAME_OVER, go);
  assert.ok(go.extra.some((x) => x.label === 'Операция'));
  G.inGame = false;
  emit(EVENTS.MENU);
  assert.equal(ops.active, null);
  assert.equal(ops.pending, null);
});

test('ежедневная награда выдаётся один раз в день', () => {
  ZS.login.touch();
  const first = ZS.login.claim();
  const second = ZS.login.claim();
  assert.ok(first === null || first.credits > 0);
  assert.equal(second, null);
});

test('сезонные награды: нельзя забрать дважды и раньше уровня', () => {
  ZS.season.addXp(3000 * 2);
  const t = ZS.season.state().tier;
  assert.ok(t >= 2);
  ZS.season.claim(1);
  assert.equal(ZS.season.claim(1), false);
  assert.equal(ZS.season.claim(t + 1), false);
});

test('убежище: постройка тратит ресурсы и включает модификаторы', () => {
  const { mods } = globalThis.ZS;
  profile.data.credits = 100000;
  Object.assign(profile.data.materials, { scrap: 5000, chem: 5000, tech: 5000, bio: 5000 });
  const sh = ZS.safehouse;
  const before = mods.mul('reloadTime');
  assert.equal(sh.build('armory'), true);
  assert.ok(mods.mul('reloadTime') < before);
  assert.equal(sh.build('armory'), false); // нужен штаб 2
  assert.equal(sh.build('hq'), true);
  assert.equal(sh.build('hq'), true);
  assert.equal(sh.build('armory'), true);
  assert.equal(sh.level('armory'), 2);
  assert.ok(profile.data.credits < 100000);
  sh.build('infirmary');
  sh.build('infirmary');
  assert.equal(sh.build('infirmary'), false); // лазарет 3 ур. требует штаб 3
  assert.equal(sh.build('hq'), true);
  assert.equal(sh.build('infirmary'), true);
  assert.equal(sh.level('infirmary'), 3);
  assert.deepEqual(sh.startSupplies(), { medkits: 1 });
  sh.build('workshop');
  assert.ok(sh.discount() > 0);
});

test('убежище: производство копится и забирается', () => {
  const sh = ZS.safehouse;
  sh.build('storage');
  profile.data.base.collected = Date.now() - 2 * 3600000;
  const c0 = profile.data.credits;
  const got = sh.collect(true);
  assert.equal(got.credits, 50);
  assert.equal(profile.data.credits, c0 + 50);
  assert.equal(sh.collect(true), null);
});

test('мастерская: крафт снаряжения и бустеров, бустер тратится на старте', () => {
  const sv = ZS.salvage;
  globalThis.save.supplies.medkits = 0;
  assert.equal(sv.craft('medkit'), true);
  assert.equal(globalThis.save.supplies.medkits, 1);
  assert.equal(sv.craft('b_xp'), true);
  assert.equal(profile.data.boosters.owned.b_xp, 1);
  assert.equal(sv.toggleBooster('b_xp'), true);
  assert.equal(sv.toggleBooster('b_cash'), false); // не изготовлен
  G.startGame('normal');
  assert.equal(profile.data.boosters.owned.b_xp, 0);
  assert.deepEqual(profile.data.boosters.active, []);
  assert.ok(ZS.mods.list('xpGain').includes('booster:b_xp'));
  assert.equal(globalThis.save.supplies.medkits, 2); // +1 от лазарета 3 ур.
  emit(EVENTS.GAME_OVER, { stats: {}, wave: 1, diffKey: 'normal', mode: 'survival', extra: [] });
  G.inGame = false;
  emit(EVENTS.MENU);
  assert.ok(!ZS.mods.list('xpGain').includes('booster:b_xp'));
});

test('трофеи: копятся за убийства и переносятся на склад', () => {
  const m0 = { ...profile.data.materials };
  G.startGame('normal');
  kill({ boss: true, type: 'boss', zombie: { type: 'boss', def: {}, pos: new THREE.Vector3() } });
  assert.ok(ZS.salvage.run.scrap >= 12);
  const go = { stats: {}, wave: 5, diffKey: 'normal', mode: 'survival', extra: [] };
  emit(EVENTS.GAME_OVER, go);
  G.inGame = false;
  emit(EVENTS.MENU);
  assert.ok(profile.data.materials.scrap >= m0.scrap + 12);
  assert.ok(go.extra.some((x) => x.label === 'Трофеи'));
});

test('мутаторы: применяются в забеге, не применяются в операции', () => {
  const mu = ZS.mutators;
  profile.data.xp = Math.max(profile.data.xp, 5e6);
  mu.clear();
  assert.equal(mu.toggle('tank'), true);
  assert.equal(mu.toggle('horde'), true);
  assert.equal(mu.toggle('tourist'), true);
  assert.equal(mu.toggle('glass'), false); // несовместим с «Турист»
  assert.equal(mu.toggle('tourist'), true); // снять
  G.startGame('normal');
  assert.equal(ZS.mods.mul('zombieHp'), 1.5);
  assert.ok(Math.abs(ZS.mods.mul('zombieCount') - 1.4) < 1e-9);
  const go = { stats: {}, wave: 10, diffKey: 'normal', mode: 'survival', extra: [] };
  const c0 = profile.data.credits;
  emit(EVENTS.GAME_OVER, go);
  assert.ok(profile.data.credits > c0);
  assert.ok(go.extra.some((x) => x.label.startsWith('Мутаторы')));
  G.inGame = false;
  emit(EVENTS.MENU);
  assert.equal(ZS.mods.mul('zombieHp'), 1);
  assert.equal(mu.best(), 10);
  // в операции мутаторы не действуют
  ZS.operations.launch('op01', 'normal');
  assert.equal(ZS.mods.mul('zombieHp'), 1);
  assert.equal(ZS.mutators.active.length, 0);
  emit(EVENTS.GAME_OVER, { stats: {}, wave: 1, diffKey: 'normal', mode: 'survival', extra: [] });
  G.inGame = false;
  emit(EVENTS.MENU);
  mu.clear();
});

test('вылазка дня: свой набор мутаторов, цель, награда один раз', () => {
  const so = ZS.sorties;
  const mu = ZS.mutators;
  mu.clear();
  mu.toggle('tank'); // выбор игрока не должен действовать в вылазке
  const s = so.current('daily');
  assert.ok(s.mutators.length >= 1);
  const c0 = profile.data.credits;
  const done0 = profile.data.sorties.done || 0;
  assert.equal(so.launch('daily'), true);
  assert.equal(so.active?.id, s.id);
  assert.deepEqual([...mu.active].sort(), [...s.mutators].sort());
  assert.equal(ZS.modes.current, 'survival');
  assert.equal(profile.data.sorties.history[s.id].attempts, 1);
  // волна ниже цели — награды нет
  emit(EVENTS.WAVE_END, { n: s.goal - 1 });
  assert.equal(profile.data.sorties.history[s.id].done, false);
  emit(EVENTS.WAVE_END, { n: s.goal });
  assert.equal(profile.data.sorties.history[s.id].done, true);
  // + награда вылазки (сверху могут прийти уровни сезонного пропуска за опыт)
  assert.ok(profile.data.credits >= c0 + s.reward.credits);
  const c1 = profile.data.credits;
  assert.equal(profile.data.sorties.done, done0 + 1);
  assert.ok(profile.data.sorties.bestStreak >= 1);
  // повторное достижение цели в том же забеге — без второй награды
  emit(EVENTS.WAVE_END, { n: s.goal + 1 });
  assert.equal(profile.data.credits, c1);
  const go = { stats: {}, wave: s.goal + 2, diffKey: s.diff, mode: 'survival', extra: [] };
  emit(EVENTS.GAME_OVER, go);
  // мутаторы в вылазке не платят свои кредиты сверху
  const mx = go.extra.find((x) => x.label.startsWith('Мутаторы'));
  assert.ok(mx && !mx.value.includes('кр.'), mx?.value);
  assert.ok(go.extra.some((x) => x.label === 'Вылазка дня' && x.accent));
  assert.equal(profile.data.sorties.history[s.id].best, s.goal + 2);
  G.inGame = false;
  emit(EVENTS.MENU);
  assert.equal(so.active, null);
  assert.equal(mu.active.length, 0);
  // следующий обычный забег — снова выбор игрока
  G.startGame('normal');
  assert.deepEqual(mu.active, ['tank']);
  assert.equal(so.active, null);
  emit(EVENTS.GAME_OVER, { stats: {}, wave: 1, diffKey: 'normal', mode: 'survival', extra: [] });
  G.inGame = false;
  emit(EVENTS.MENU);
  mu.clear();
  emit(EVENTS.TICK, { dt: 0.5, state: 'menu' });
  assert.equal(ZS.achievements.isUnlocked('sortie_1'), true);
});

test('экспедиции: найм, отправка, возвращение, опыт и ранения', () => {
  const ex = ZS.expeditions;
  const lv = profile.data.base.levels;
  const saved = { ...lv };
  lv.tower = 0;
  assert.equal(ex.available(), false);
  assert.equal(ex.recruit('lena'), false);
  lv.tower = 1;
  lv.hq = Math.max(lv.hq || 0, 2);
  profile.data.credits += 10000;
  const c0 = profile.data.credits;
  assert.equal(ex.recruit('lena'), true);
  assert.equal(profile.data.credits, c0 - 350);
  assert.equal(ex.recruit('lena'), false); // уже в отряде
  assert.equal(ex.recruit('kirill'), true);
  assert.equal(ex.recruit('ilya'), false); // вышка 1 ур. — отряд из двух
  const t0 = Date.UTC(2027, 0, 10, 12);
  assert.equal(ex.check('lab', ['lena'], t0).ok, false); // нужен Штаб 5
  const m = ex.send('garages', ['lena', 'kirill'], t0);
  assert.ok(m && m.end > t0);
  assert.equal(ex.isBusy('lena', t0), true);
  assert.equal(ex.send('pharmacy', ['lena'], t0), null); // занята
  assert.equal(ex.collect(m.uid, t0 + 1000), null); // ещё в пути
  assert.equal(ex.announce(m.end + 1), 1);
  assert.equal(ex.announce(m.end + 2), 0); // одно уведомление на экспедицию
  const mats0 = { ...profile.data.materials };
  const cr0 = profile.data.credits;
  const res = ex.collect(m.uid, m.end + 5);
  assert.ok(res);
  assert.equal(profile.data.expeditions.active.length, 0);
  assert.equal(profile.data.credits >= cr0 + res.credits, true);
  for (const [k, v] of Object.entries(res.mats)) assert.equal(profile.data.materials[k], (mats0[k] || 0) + v);
  assert.equal(profile.data.expeditions.roster.lena.xp, res.xp);
  assert.equal(profile.data.expeditions.log[0].loc, 'garages');
  for (const id of res.injured) assert.equal(ex.isBusy(id, m.end + 10), true);
  // успешная экспедиция открывает полевой отчёт района в кодексе
  assert.equal(ZS.codex.has('field', 'garages'), res.success);
  assert.equal((profile.data.expeditions.done || 0) + (profile.data.expeditions.failed || 0), 1);
  // отзыв: без добычи
  const m2 = ex.send('garages', ['kirill'], m.end + 6 * 3600e3);
  if (m2) {
    assert.equal(ex.recall(m2.uid), true);
    assert.equal(profile.data.expeditions.active.length, 0);
  }
  emit(EVENTS.TICK, { dt: 0.5, state: 'menu' });
  assert.equal(ZS.achievements.isUnlocked('exp_hire'), true);
  Object.assign(lv, saved);
  if (!('tower' in saved)) delete lv.tower;
});

test('мета-испытание засчитывается вне забега, боевое — нет', () => {
  const c = profile.data.challenges;
  ZS.challenges.refresh();
  const saved = c.daily;
  c.daily = [
    {
      id: 't-craft',
      tpl: 'craft',
      params: {},
      goal: 2,
      progress: 0,
      done: false,
      claimed: false,
      reward: { xp: 100, credits: 10 },
    },
    {
      id: 't-kill',
      tpl: 'kills',
      params: {},
      goal: 5,
      progress: 0,
      done: false,
      claimed: false,
      reward: { xp: 100, credits: 10 },
    },
  ];
  G.inGame = false;
  emit(EVENTS.MENU);
  emit('x:craft', { id: 'medkit', kind: 'supply' });
  kill();
  assert.equal(c.daily[0].progress, 1);
  assert.equal(c.daily[1].progress, 0);
  emit('x:craft', { id: 'medkit', kind: 'supply' });
  assert.equal(c.daily[0].done, true);
  c.daily = saved;
});

test('ошибок в консоли нет', () => {
  console.warn = warn;
  console.error = error;
  assert.deepEqual(errors, []);
});
