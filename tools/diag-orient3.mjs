// Надежная диагностика ориентации: определяет ствол (длинная ось), конец
// со стволом (мушкой), и направление «вверх» (от рукояти — она висит вниз).
// Выводит готовые значения axis/up/front/flip/flipUp для sketchfab.json.
// Использование: node tools/diag-orient3.mjs weapon_revolver weapon_glock
import fs from 'fs';
import path from 'path';
// DOM-заглушки для GLTFLoader в Node
globalThis.self = globalThis;
globalThis.URL = globalThis.URL || URL;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }) };
globalThis.window = globalThis;
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIR = path.join(ROOT, 'models');
const names = process.argv.slice(2);
const loader = new GLTFLoader();

for (const name of names) {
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
    const ix = o.geometry.index;
    const pa = o.geometry.attributes.position;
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
    const area = others.reduce((s, o) => s * Math.max(1e-6, ext[o][1] - ext[o][0]), 1);
    return { area, ext, cen: { [others[0]]: c0 / n, [others[1]]: c1 / n } };
  };
  const sLo = slice(true),
    sHi = slice(false);

  // ствол — конец с МЕНЬШЕЙ площадью сечения (тонкая мушка)
  const muzzleIsLo = sLo.area < sHi.area;
  const muzzle = muzzleIsLo ? sLo : sHi;
  const rear = muzzleIsLo ? sHi : sLo;

  // направление «вниз» = от осевой линии ствола к центру массы заднего
  // конца (рукоять висит вниз). Осевую линию на заднем конце примем за
  // позицию мушки (ствол прямой).
  // down = rear.cen - muzzle.cen (в плоскости поперечных осей)
  const down0 = rear.cen[others[0]] - muzzle.cen[others[0]];
  const down1 = rear.cen[others[1]] - muzzle.cen[others[1]];
  // выбрать доминирующую поперечную ось как «ось up/down»
  const V = Math.abs(down1) >= Math.abs(down0) ? others[1] : others[0];
  const downSign = (V === others[0] ? down0 : down1) >= 0 ? 1 : -1;

  // forward: от заднего (рукоять) к мушке
  const fwdSign = muzzleIsLo ? -1 : 1; // мушкой в -L, если ствол на lo

  console.log(`\n=== ${name} ===`);
  console.log('  размеры (x,y,z):', +size.x.toFixed(3), +size.y.toFixed(3), +size.z.toFixed(3));
  console.log('  ствол axis L =', L, ' len:', +len.toFixed(3));
  console.log('  остальные оси:', others[0], others[1]);
  console.log('  площадь lo:', +sLo.area.toFixed(2), ' hi:', +sHi.area.toFixed(2));
  console.log('  ствол (мушка) на:', muzzleIsLo ? 'lo' : 'hi');
  console.log(
    '  центр мушки:',
    JSON.stringify({
      [others[0]]: +muzzle.cen[others[0]].toFixed(2),
      [others[1]]: +muzzle.cen[others[1]].toFixed(2),
    }),
  );
  console.log(
    '  центр заднего:',
    JSON.stringify({
      [others[0]]: +rear.cen[others[0]].toFixed(2),
      [others[1]]: +rear.cen[others[1]].toFixed(2),
    }),
  );
  console.log('  down (рукоять):', V, downSign > 0 ? '+' : '-', ' => up =', V, downSign > 0 ? '-' : '+');
  console.log('  forward (к мушке):', fwdSign > 0 ? '+' : '-', L);
  console.log('');
  console.log('  >>> РЕКОМЕНДАЦИЯ sketchfab.json:');
  console.log('      axis:', JSON.stringify(L));
  console.log('      up:', JSON.stringify(V));
  // cloneCustomWeapon: f = unit(L, frontIsHigh?1:-1); frontIsHigh => ствол на hi.
  // Мы хотим forward = fwdSign*L. frontIsHigh = (fwdSign === +1).
  const frontIsHigh = fwdSign === 1;
  console.log(
    '      front (ствол на hi):',
    frontIsHigh ? 'true (hi)' : 'false (lo)',
    ' => frontIsHigh =',
    frontIsHigh,
  );
  // upSign в коде: upSign = frontV >= mid ? 1 : -1; верх = unit(V, upSign).
  // Мы хотим верх = (downSign>0 ? -1 : +1)*V  => upSignWanted = downSign>0 ? -1 : +1.
  const upSignWanted = downSign > 0 ? -1 : 1;
  // Текущий upSign (код): frontV >= mid ? 1 : -1, где frontV — центр мушки по V.
  // Чтобы получить upSignWanted, если текущий != wanted, нужен flipUp.
  // Текущий upSign вычислим:
  const frontV = muzzle.cen[V];
  const midV = (min[V] + max[V]) / 2;
  const curUpSign = frontV >= midV ? 1 : -1;
  const needFlipUp = curUpSign !== upSignWanted;
  console.log('      верх должен быть:', upSignWanted > 0 ? '+' : '-', V, ' => flipUp:', needFlipUp);
  console.log(
    '      ===> cfg:',
    JSON.stringify({
      axis: L,
      up: V,
      front: frontIsHigh ? 'hi' : 'lo',
      flip: !frontIsHigh,
      flipUp: needFlipUp,
    }),
  );
}
