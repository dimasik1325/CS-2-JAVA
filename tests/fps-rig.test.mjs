// Тесты FPS-рига (вид от 1-го лица из модели с руками): сопоставление клипов и переходы состояний.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('three');
const { findRigClips, createRigController } = await import('../src/js/models.js');

const NAMES = [
  'RIG_UE5_Comando_AK_Equip',
  'RIG_UE5_Comando_AK_Aim_Fire',
  'RIG_UE5_Comando_AK_Fire',
  'RIG_UE5_Comando_AK_Hold',
  'RIG_UE5_Comando_AK_Idle',
  'RIG_UE5_Comando_AK_Idle_Aim',
  'RIG_UE5_Comando_AK_Reload',
  'RIG_UE5_Comando_AK_Walk',
  'RIG_UE5_Comando_AK_Walk_Aim',
  'RIG_UE5_Comando_AK__Run',
  'RIG_UE5_Comando_Natural_pose',
];
const DUR = { Equip: 1.83, Fire: 0.67, Reload: 4.58, Idle: 2.5, Walk: 1, Run: 0.79, Hold: 0.75 };
const durOf = (n) => (/pose$/.test(n) ? 0 : DUR[Object.keys(DUR).find((k) => n.includes(k))] || 1);
const makeClips = () =>
  NAMES.map((n) => {
    const d = durOf(n);
    return new THREE.AnimationClip(n, d, [
      new THREE.NumberKeyframeTrack('.dummy', [0, Math.max(d, 0.01)], [0, 1]),
    ]);
  });

test('FPS-риг: клипы пакета АК-47 сопоставляются с состояниями без путаницы aim/fire/walk', () => {
  const c = findRigClips(makeClips());
  const n = (k) => c[k]?.name.replace('RIG_UE5_Comando_', '');
  assert.equal(n('idle'), 'AK_Idle');
  assert.equal(n('aim'), 'AK_Idle_Aim');
  assert.equal(n('fire'), 'AK_Fire');
  assert.equal(n('aimFire'), 'AK_Aim_Fire');
  assert.equal(n('walk'), 'AK_Walk');
  assert.equal(n('walkAim'), 'AK_Walk_Aim');
  assert.equal(n('run'), 'AK__Run');
  assert.equal(n('equip'), 'AK_Equip');
  assert.equal(n('reload'), 'AK_Reload');
});

test('FPS-риг: недостающие клипы подменяются ближайшими', () => {
  const only = [new THREE.AnimationClip('Gun_Idle', 1, []), new THREE.AnimationClip('Gun_Reload', 2, [])];
  const c = findRigClips(only);
  assert.equal(c.aim.name, 'Gun_Idle');
  assert.equal(c.walk.name, 'Gun_Idle');
  assert.equal(c.run.name, 'Gun_Idle');
  assert.equal(c.fire, null);
});

test('FPS-риг: доставание → покой → прицел/ходьба/бег → выстрел → перезарядка синхронно с таймером', () => {
  const root = new THREE.Object3D();
  root.dummy = 0;
  const ctl = createRigController(root, findRigClips(makeClips()), { reload: [0.35, 3.8], equipSpeed: 1.6 });
  const base = { reloadU: -1, ads: 0, moving: false, sprint: false };
  const step = (secs, s) => {
    for (let t = 0; t < secs; t += 1 / 60) ctl.update(1 / 60, s);
  };
  assert.equal(ctl.state(), 'idle');
  ctl.equip();
  step(0.5, base);
  assert.equal(ctl.state(), 'equip', 'доставание не прерывается покоем');
  step(1.0, base);
  assert.equal(ctl.state(), 'idle');
  step(0.2, { ...base, ads: 1 });
  assert.equal(ctl.state(), 'aim');
  step(0.2, { ...base, moving: true });
  assert.equal(ctl.state(), 'walk');
  step(0.2, { ...base, moving: true, ads: 1 });
  assert.equal(ctl.state(), 'walkAim');
  step(0.2, { ...base, moving: true, sprint: true });
  assert.equal(ctl.state(), 'run');
  ctl.fire(false);
  step(0.1, base);
  assert.equal(ctl.state(), 'fire');
  ctl.fire(true);
  step(0.1, { ...base, ads: 1 });
  assert.equal(ctl.state(), 'aimFire');
  step(1.0, base);
  assert.equal(ctl.state(), 'idle', 'после отдачи — обратно в покой');
  for (const u of [0, 0.5, 1]) {
    step(1 / 60, { ...base, reloadU: u });
    assert.equal(ctl.state(), 'reload');
    assert.ok(
      Math.abs(ctl.actions.reload.time - (0.35 + u * (3.8 - 0.35))) < 1e-6,
      'время клипа = окно × прогресс',
    );
  }
  step(0.5, base);
  assert.equal(ctl.state(), 'idle');
});

test('FPS-риг: стоп-кадр (dt = 0) сразу показывает нужную позу — без зависания на доставании и переходах', () => {
  const root = new THREE.Object3D();
  root.dummy = 0;
  const ctl = createRigController(root, findRigClips(makeClips()), { reload: [0.35, 3.8] });
  const base = { reloadU: -1, ads: 0, moving: false, sprint: false };
  ctl.equip();
  ctl.update(0, { ...base, reloadU: 0.3 });
  assert.equal(ctl.state(), 'reload');
  const live = Object.entries(ctl.actions).filter(([, a]) => a.isScheduled() && a.getEffectiveWeight() > 0);
  assert.deepEqual(
    live.map(([k]) => k),
    ['reload'],
    'в стоп-кадре активен только клип перезарядки',
  );
  assert.equal(ctl.actions.reload.getEffectiveWeight(), 1);
  ctl.equip();
  ctl.update(0, base);
  assert.equal(ctl.state(), 'idle', 'стоп-кадр после доставания — поза покоя');
});
