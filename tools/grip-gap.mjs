// Универсальный расчёт высоты рукояти: на сколько поднять оружие по Y,
// чтобы его нижняя точка (рукоять) совпала с позицией руки (hand.y).
// Читает конфиг ориентации из models/sketchfab.json и vmLen из src/js/weapons.js,
// точно воспроизводя логику cloneCustomWeapon (автоопределение axis/up/front).
// Использование: node tools/grip-gap.mjs weapon_awp [handY]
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
const name = process.argv[2];
const handY = process.argv[3] !== undefined ? parseFloat(process.argv[3]) : -0.07;

// конфиг ориентации из sketchfab.json
const SK = JSON.parse(fs.readFileSync(path.join(ROOT, 'models', 'sketchfab.json'), 'utf8'));
const entry = (SK.weapons || {})[name] || {};
const cfg = {
  axis: entry.axis,
  up: entry.up,
  front: entry.front,
  flip: entry.flip,
  flipUp: entry.flipUp,
  roll: entry.roll,
  scale: entry.scale,
};

// vmLen из weapons.js (распарсенный вручную — минимум зависимостей)
let vmLen = 0.6;
try {
  const wjs = fs.readFileSync(path.join(ROOT, 'src', 'js', 'weapons.js'), 'utf8');
  const id = name.replace(/^weapon_/, '');
  const m = wjs.match(/const VM_LEN = \{([\s\S]*?)\};/);
  if (m) {
    const map = {};
    for (const part of m[1].split(',')) {
      const mm = part.match(/(\w+)\s*:\s*([\d.]+)/);
      if (mm) map[mm[1].trim()] = parseFloat(mm[2]);
    }
    vmLen = map[id] || 0.6;
  }
} catch (e) {
  /* default */
}
const length = vmLen;

const loader = new GLTFLoader();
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
  for (const p of pts) {
    const t = (p[L] - min[L]) / len;
    if (lo ? t > 0.12 : t < 0.88) continue;
    for (const o of others) {
      ext[o][0] = Math.min(ext[o][0], p[o]);
      ext[o][1] = Math.max(ext[o][1], p[o]);
    }
  }
  return { area: others.reduce((s, o) => s * Math.max(1e-6, ext[o][1] - ext[o][0]), 1), ext };
};
const sLo = slice(true),
  sHi = slice(false);
let frontIsHigh = cfg.front === 'wide' ? sHi.area > sLo.area : sHi.area < sLo.area;
if (cfg.flip) frontIsHigh = !frontIsHigh;
const V = cfg.up && cfg.up !== L ? cfg.up : size[others[0]] >= size[others[1]] ? others[0] : others[1];
const front = frontIsHigh ? sHi : sLo;
const frontV = (front.ext[V][0] + front.ext[V][1]) / 2;
let upSign = frontV >= (min[V] + max[V]) / 2 ? 1 : -1;
const unit = (a, sgn) => new THREE.Vector3(a === 'x' ? sgn : 0, a === 'y' ? sgn : 0, a === 'z' ? sgn : 0);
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
if (cfg.roll) holder.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), cfg.roll);
const k = (length / len) * (cfg.scale || 1);
holder.scale.setScalar(k);
holder.updateMatrixWorld(true);

const box = new THREE.Box3();
for (const p of pts) {
  const wp = p.clone().applyQuaternion(holder.quaternion).multiplyScalar(k);
  box.expandByPoint(wp);
}
const c = box.getCenter(new THREE.Vector3());
const off = [0, 0, 0];
holder.position.set(-c.x + off[0], -box.max.y + 0.06 + off[1], -c.z - length * 0.18 + off[2]);
holder.updateMatrixWorld(true);

// нижняя точка оружия после финального позиционирования = рукоять
let minY = Infinity;
for (const p of pts) {
  const wp = p.clone().applyQuaternion(holder.quaternion).multiplyScalar(k).add(holder.position);
  if (wp.y < minY) minY = wp.y;
}
console.log(`=== ${name} ===`);
console.log(`cfg: axis=${cfg.axis || 'auto'}, up=${cfg.up || 'auto'}, vmLen=${length}`);
console.log(`L=${L}, V=${V}, frontIsHigh=${frontIsHigh}, upSign=${upSign}`);
console.log(`рукоять (нижняя точка оружия) Y = ${minY.toFixed(4)}`);
console.log(`позиция руки hand.y = ${handY}`);
console.log(`разница (что нужно прибавить к Y оружия) = ${(handY - minY).toFixed(4)}`);
console.log(`>>> offset: [0, ${(handY - minY).toFixed(3)}, 0] — добавь в sketchfab.json для ${name}`);
