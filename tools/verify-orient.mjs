// Проверка ориентации: для каждой модели применяет логику cloneCustomWeapon
// с заданным cfg и выводит, где оказались ствол (muzzle) и рукоять (grip)
// в viewmodel-пространстве (ствол должен быть -Z, рукоять -Y/вниз).
// Использование: node tools/verify-orient.mjs weapon_revolver weapon_glock
import fs from 'fs';
import path from 'path';
globalThis.self = globalThis;
globalThis.URL = globalThis.URL || URL;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }) };
globalThis.window = globalThis;
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIR = path.join(ROOT, 'models');
// конфиги ориентации читаем из sketchfab.json, чтобы синхронизировать с реальной конфигурацией
const SK = JSON.parse(fs.readFileSync(path.join(ROOT, 'models', 'sketchfab.json'), 'utf8'));
const allCfg = {};
for (const [k, e] of Object.entries(SK.weapons || {})) {
  allCfg[k] = {
    axis: e.axis,
    up: e.up,
    front: e.front,
    flip: e.flip,
    flipUp: e.flipUp,
    roll: e.roll,
    offset: e.offset,
    scale: e.scale,
  };
}
const cfgs = allCfg;
const loader = new GLTFLoader();

function unit(a, sgn) {
  return new THREE.Vector3(a === 'x' ? sgn : 0, a === 'y' ? sgn : 0, a === 'z' ? sgn : 0);
}

for (const name of process.argv.slice(2)) {
  const cfg = cfgs[name] || {};
  const file = path.join(DIR, name + '.glb');
  const buf = fs.readFileSync(file);
  const gltf = await new Promise((res, rej) =>
    loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej),
  );
  const model = gltf.scene;
  model.updateMatrixWorld(true);
  const _bv = new THREE.Vector3();
  const pts = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    const ix = o.geometry.index,
      pa = o.geometry.attributes.position;
    const cnt = ix ? ix.count : pa.count;
    const step = Math.max(1, Math.floor(cnt / 4000));
    for (let j = 0; j < cnt; j += step)
      pts.push(
        o
          .getVertexPosition(ix ? ix.getX(j) : j, _bv)
          .applyMatrix4(o.matrixWorld)
          .clone(),
      );
  });
  const min = new THREE.Vector3(Infinity, Infinity, Infinity),
    max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of pts) {
    min.min(p);
    max.max(p);
  }
  const size = new THREE.Vector3().subVectors(max, min);
  const ax = ['x', 'y', 'z'];
  const L = cfg.axis || ax.reduce((a, b) => (size[b] > size[a] ? b : a));
  const others = ax.filter((a) => a !== L);
  const len = size[L];
  const slice = (lo) => {
    const ext = { [others[0]]: [Infinity, -Infinity], [others[1]]: [Infinity, -Infinity] };
    let c0 = 0,
      c1 = 0,
      n = 0;
    for (const p of pts) {
      const t = (p[L] - min[L]) / len;
      if (lo ? t > 0.12 : t < 0.88) continue;
      for (const o of others) {
        ext[o][0] = Math.min(ext[o][0], p[o]);
        ext[o][1] = Math.max(ext[o][1], p[o]);
      }
      c0 += p[others[0]];
      c1 += p[others[1]];
      n++;
    }
    return {
      area: others.reduce((s, o) => s * Math.max(1e-6, ext[o][1] - ext[o][0]), 1),
      ext,
      cen: { [others[0]]: c0 / n, [others[1]]: c1 / n },
    };
  };
  const sLo = slice(true),
    sHi = slice(false);
  let frontIsHigh = sHi.area < sLo.area;
  if (cfg.flip) frontIsHigh = !frontIsHigh;
  const V = cfg.up && cfg.up !== L ? cfg.up : size[others[0]] >= size[others[1]] ? others[0] : others[1];
  const front = frontIsHigh ? sHi : sLo;
  const frontV = (front.ext[V][0] + front.ext[V][1]) / 2;
  let upSign = frontV >= (min[V] + max[V]) / 2 ? 1 : -1;
  if (cfg.flipUp) upSign = -upSign;

  const f = unit(L, frontIsHigh ? 1 : -1);
  const u = unit(V, upSign);
  const r = new THREE.Vector3().crossVectors(f, u);
  const Mm = new THREE.Matrix4().makeBasis(r, u, f);
  const Mt = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, -1),
  );
  const R = Mt.multiply(Mm.transpose());
  const holder = new THREE.Object3D();
  holder.quaternion.setFromRotationMatrix(R);

  // где окажутся ствол и рукоять в viewmodel-пространстве
  const muzzleWorld = f.clone().applyQuaternion(holder.quaternion); // направление ствола
  const gripDir = u.clone().applyQuaternion(holder.quaternion); // направление «вверх» оружия
  // ствол должен быть -Z, верх +Y, рукоять (обратный верх) -Y
  console.log(`\n=== ${name} === cfg=${JSON.stringify(cfg)}`);
  console.log('  frontIsHigh:', frontIsHigh, ' upSign:', upSign, ' V:', V);
  console.log(
    '  ствол (f) в viewmodel:',
    muzzleWorld.x.toFixed(2),
    muzzleWorld.y.toFixed(2),
    muzzleWorld.z.toFixed(2),
    '(должно быть ~0,0,-1)',
  );
  console.log(
    '  верх (u) в viewmodel:',
    gripDir.x.toFixed(2),
    gripDir.y.toFixed(2),
    gripDir.z.toFixed(2),
    '(должно быть ~0,1,0)',
  );
  const ok = Math.abs(muzzleWorld.z + 1) < 0.05 && Math.abs(gripDir.y - 1) < 0.05;
  console.log('  ', ok ? '✅ ствол в -Z, верх в +Y — ориентация корректна' : '❌ ориентация некорректна');
}
