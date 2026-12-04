// Эмпирическая анализ ориентации: применяет cloneCustomWeapon-трансформ
// к модели и определяет, где в viewmodel-пространстве оказались дуло (мушкой)
// и рукоять, по сечениям крайних точек.
// Использование: node tools/analyze-revolver.mjs weapon_revolver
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
const cfg = { axis: 'y', up: 'z' }; // текущий конфиг револьвера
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
let frontIsHigh = sHi.area < sLo.area;
if (cfg.flip) frontIsHigh = !frontIsHigh;
const V = cfg.up && cfg.up !== L ? cfg.up : size[others[0]] >= size[others[1]] ? others[0] : others[1];
const front = frontIsHigh ? sHi : sLo;
const frontV = (front.ext[V][0] + front.ext[V][1]) / 2;
let upSign = frontV >= (min[V] + max[V]) / 2 ? 1 : -1;
if (cfg.flipUp) upSign = -upSign;

function unit(a, sgn) {
  return new THREE.Vector3(a === 'x' ? sgn : 0, a === 'y' ? sgn : 0, a === 'z' ? sgn : 0);
}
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

// применить вращение к всем точкам
const rot = new THREE.Vector3();
const oriented = pts.map((p) => {
  rot.copy(p).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(R));
  return rot.clone();
});

// найти крайние точки в viewmodel-пространстве
let fwd = { z: Infinity },
  back = { z: -Infinity },
  up = { y: -Infinity },
  down = { y: Infinity };
let fwdPt, backPt, upPt, downPt;
for (const p of oriented) {
  if (p.z < fwd.z) {
    fwd.z = p.z;
    fwdPt = p;
  }
  if (p.z > back.z) {
    back.z = p.z;
    backPt = p;
  }
  if (p.y > up.y) {
    up.y = p.y;
    upPt = p;
  }
  if (p.y < down.y) {
    down.y = p.y;
    downPt = p;
  }
}
// сечение точки: собрать соседние точки в радиусе
function crossAt(pt, all) {
  const ext = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] };
  let n = 0;
  for (const q of all) {
    if (q.distanceTo(pt) > 0.15) continue;
    ext.x[0] = Math.min(ext.x[0], q.x);
    ext.x[1] = Math.max(ext.x[1], q.x);
    ext.y[0] = Math.min(ext.y[0], q.y);
    ext.y[1] = Math.max(ext.y[1], q.y);
    ext.z[0] = Math.min(ext.z[0], q.z);
    ext.z[1] = Math.max(ext.z[1], q.z);
    n++;
  }
  return { n, ext, size: (ext.x[1] - ext.x[0]) * (ext.y[1] - ext.y[0]) * (ext.z[1] - ext.z[0]) };
}
console.log(`=== ${name} === cfg=${JSON.stringify(cfg)}`);
console.log('frontIsHigh:', frontIsHigh, 'upSign:', upSign, 'V:', V, 'L:', L);
console.log(`\nКрайние точки в viewmodel-пространстве:`);
console.log(
  `  forward (-Z, мушкой): z=${fwd.z.toFixed(3)}  сечение面积=${crossAt(fwdPt, oriented).size.toFixed(4)} n=${crossAt(fwdPt, oriented).n}`,
);
console.log(
  `  back   (+Z, задний):  z=${back.z.toFixed(3)}  сечение面积=${crossAt(backPt, oriented).size.toFixed(4)} n=${crossAt(backPt, oriented).n}`,
);
console.log(
  `  up     (+Y, верх):    y=${up.y.toFixed(3)}  сечение面积=${crossAt(upPt, oriented).size.toFixed(4)} n=${crossAt(upPt, oriented).n}`,
);
console.log(
  `  down   (-Y, низ):    y=${down.y.toFixed(3)}  сечение面积=${crossAt(downPt, oriented).size.toFixed(4)} n=${crossAt(downPt, oriented).n}`,
);
// дуло = тонкий конец спереди (-Z), рукоять = крупная часть сзади-внизу
const fwdCross = crossAt(fwdPt, oriented);
const downCross = crossAt(downPt, oriented);
console.log(`\nАнализ:`);
console.log(
  `  спереди (-Z) сечение: ${fwdCross.size.toFixed(3)} — ${fwdCross.size < 5 ? 'ТОНКOE (дуло/мушка) ✅' : 'КРУПНОЕ (это не дуло) ❌'}`,
);
console.log(
  `  снизу (-Y) сечение:   ${downCross.size.toFixed(3)} — ${downCross.size > 5 ? 'КРУПНОЕ (рукоять) ✅' : 'ТОНКOE (не рукоять) ❌'}`,
);
console.log(`  задний (+Z) сечение:  ${crossAt(backPt, oriented).size.toFixed(3)}`);
console.log(`  верхний (+Y) сечение: ${crossAt(upPt, oriented).size.toFixed(3)}`);
