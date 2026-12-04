// Поиск рукояти: для револьвера определяет, в какую сторону от оси ствола
// на самом деле направлена рукоять (она висит вниз), по распределению
// точек задней части модели.
// Использование: node tools/find-grip.mjs weapon_revolver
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
const L = ax.reduce((a, b) => (size[b] > size[a] ? b : a));
const others = ax.filter((a) => a !== L);
const len = size[L];
console.log(`=== ${name} ===`);
console.log(
  'размеры:',
  +size.x.toFixed(1),
  +size.y.toFixed(1),
  +size.z.toFixed(1),
  ' L(ствол)=',
  L,
  'len=',
  +len.toFixed(1),
);
console.log('перпендикулярные оси:', others.join(', '));

// ствол — узкий конец. определим, где мушкой.
const slice = (lo) => {
  const ext = { [others[0]]: [Infinity, -Infinity], [others[1]]: [Infinity, -Infinity] };
  let n = 0;
  for (const p of pts) {
    const t = (p[L] - min[L]) / len;
    if (lo ? t > 0.12 : t < 0.88) continue;
    for (const o of others) {
      ext[o][0] = Math.min(ext[o][0], p[o]);
      ext[o][1] = Math.max(ext[o][1], p[o]);
    }
    n++;
  }
  return { area: others.reduce((s, o) => s * Math.max(1e-6, ext[o][1] - ext[o][0]), 1), ext, n };
};
const sLo = slice(true),
  sHi = slice(false);
const muzzleIsLo = sLo.area < sHi.area;
const muzzleEnd = muzzleIsLo ? 'lo' : 'hi';
const rearEnd = muzzleIsLo ? 'hi' : 'lo';
console.log(
  `面积 lo=${sLo.area.toFixed(0)} hi=${sHi.area.toFixed(0)} — мушкой на ${muzzleEnd}, задний конец на ${rearEnd}`,
);

// распределение точек по длине ствола (bucketы)
const N = 20;
const buckets = Array.from({ length: N }, () => ({
  n: 0,
  ext: { [others[0]]: [Infinity, -Infinity], [others[1]]: [Infinity, -Infinity] },
}));
for (const p of pts) {
  const t = (p[L] - min[L]) / len;
  const bi = Math.min(N - 1, Math.max(0, Math.floor(t * N)));
  buckets[bi].n++;
  for (const o of others) {
    buckets[bi].ext[o][0] = Math.min(buckets[bi].ext[o][0], p[o]);
    buckets[bi].ext[o][1] = Math.max(buckets[bi].ext[o][1], p[o]);
  }
}
console.log('\nРаспределение по длине ствола (bucket: n, extent по перпендикулярным осям):');
buckets.forEach((b, i) => {
  const t = (i / N).toFixed(2);
  console.log(
    `  [${t}-${((i + 1) / N).toFixed(2)}] n=${b.n}  ${others[0]}:[${b.ext[others[0]][0].toFixed(0)},${b.ext[others[0]][1].toFixed(0)}] ${others[1]}:[${b.ext[others[1]][0].toFixed(0)},${b.ext[others[1]][1].toFixed(0)}]`,
  );
});

// рукоять — выступ на задней части. Найдём, в какую сторону от оси ствола
// высовывается масса на задних bucketах (последние 3 bucketа).
const rearBuckets = buckets.slice(-3);
let sum0 = 0,
  sum1 = 0,
  cnt = 0;
for (const b of rearBuckets) {
  sum0 += (b.ext[others[0]][0] + b.ext[others[0]][1]) / 2;
  sum1 += (b.ext[others[1]][0] + b.ext[others[1]][1]) / 2;
  cnt++;
}
const rearCen0 = sum0 / cnt,
  rearCen1 = sum1 / cnt;
// ствол-ось: центр ствола по перпендикулярным осям (среднее задних и передних)
const frontBuckets = buckets.slice(0, 3);
let f0 = 0,
  f1 = 0,
  fcnt = 0;
for (const b of frontBuckets) {
  f0 += (b.ext[others[0]][0] + b.ext[others[0]][1]) / 2;
  f1 += (b.ext[others[1]][0] + b.ext[others[1]][1]) / 2;
  fcnt++;
}
const frontCen0 = f0 / fcnt,
  frontCen1 = f1 / fcnt;
const off0 = rearCen0 - frontCen0; // смещение задней части по первой перпендикулярной оси
const off1 = rearCen1 - frontCen1; // смещение задней части по второй перпендикулярной оси
console.log(`\nЦентр задней части: ${others[0]}=${rearCen0.toFixed(1)} ${others[1]}=${rearCen1.toFixed(1)}`);
console.log(
  `Центр передней части: ${others[0]}=${frontCen0.toFixed(1)} ${others[1]}=${frontCen1.toFixed(1)}`,
);
console.log(
  `Смещение задней части (рукоять) от оси ствола: ${others[0]}=${off0.toFixed(1)} ${others[1]}=${off1.toFixed(1)}`,
);
// рукоять висит ВНИЗ. направление «вниз» = смещение задней части от оси ствола.
// выбираем доминирующую ось смещения как «ось вверх-вниз»
const V = Math.abs(off1) >= Math.abs(off0) ? others[1] : others[0];
const downSign = (V === others[0] ? off0 : off1) >= 0 ? 1 : -1;
console.log(
  `\n>>> Рукоять направлена в: ${V} ${downSign > 0 ? '+' : '-'}  =>  верх = ${V} ${downSign > 0 ? '-' : '+'}`,
);
console.log(`>>> Для viewmodel: axis=${L}, up=${V} (ручной up; знак определится через upSign/flipUp)`);
