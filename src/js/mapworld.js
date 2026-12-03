// Готовая карта с Sketchfab (models/map_city.glb) вместо процедурного города.
// Из геометрии карты строится карта высот 0.5 м: стены, машины, столбы → коллайдеры,
// бордюры/ступени → «ступеньки», пустота за пределами карты → невидимые стены.
import * as THREE from 'three';

export const MAP_ID = 'map_city';
export const MAP_RES = 0.5; // размер ячейки карты высот, м
const VOID = -1;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _n = new THREE.Vector3();

function meshList(root) {
  const out = [];
  root.traverse((o) => { if (o.isMesh && o.visible && o.geometry?.attributes?.position) out.push(o); });
  return out;
}

// мировые координаты вершин + индексы треугольников (без копирования лишнего)
function forEachTriangle(meshes, cb) {
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    const idx = m.geometry.index;
    const n = pos.count;
    const wp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      _a.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      wp[i * 3] = _a.x; wp[i * 3 + 1] = _a.y; wp[i * 3 + 2] = _a.z;
    }
    const tc = idx ? idx.count : n;
    for (let t = 0; t + 2 < tc; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      cb(wp, i0 * 3, i1 * 3, i2 * 3);
    }
  }
}

// Подготовка карты (один раз): масштаб, центрирование, уровень земли, карта высот
export function prepareMap(gltf, cfg = {}) {
  if (gltf.userData.mapPrepared) return gltf.userData.mapPrepared;
  const src = gltf.scene;
  const root = new THREE.Group();
  root.name = 'sketchfabMap';
  root.add(src);
  root.updateMatrixWorld(true);
  const meshes = meshList(src);
  const box = new THREE.Box3();
  for (const m of meshes) box.expandByObject(m);
  const ext = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) || 1;
  let s = cfg.scale || 1;
  if (!cfg.scale) {
    // карты в сантиметрах/километрах приводим к игровому размеру
    if (ext > 900) s = 260 / ext;
    else if (ext < 30) s = 140 / ext;
  }
  root.scale.setScalar(s);
  root.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
  root.updateMatrixWorld(true);

  // 1) уровень земли: из конфига (groundY в единицах модели) или по наибольшей площади горизонтальных треугольников
  if (cfg.groundY != null) {
    root.position.y = -cfg.groundY * s;
    root.updateMatrixWorld(true);
  }
  const bins = new Map();
  if (cfg.groundY == null) forEachTriangle(meshes, (wp, a, b, c) => {
    _a.set(wp[a], wp[a + 1], wp[a + 2]); _b.set(wp[b], wp[b + 1], wp[b + 2]); _c.set(wp[c], wp[c + 1], wp[c + 2]);
    _e1.subVectors(_b, _a); _e2.subVectors(_c, _a); _n.crossVectors(_e1, _e2);
    const area2 = _n.length();
    if (area2 < 1e-6 || Math.abs(_n.y) / area2 < 0.9) return;
    const y = (_a.y + _b.y + _c.y) / 3;
    const k = Math.round(y * 10);
    bins.set(k, (bins.get(k) || 0) + area2 * 0.5);
  });
  let bestK = 0, bestA = -1;
  for (const [k, a] of bins) if (a > bestA) { bestA = a; bestK = k; }
  // если ниже есть почти такой же большой пол — берём нижний (улица ниже крыш)
  for (const [k, a] of bins) if (k < bestK && a > bestA * 0.5) bestK = k;
  const ground = bins.size ? bestK / 10 : 0;
  root.position.y -= ground;
  root.updateMatrixWorld(true);

  const fullBox = new THREE.Box3();
  for (const m of meshes) fullBox.expandByObject(m);
  const half = Math.max(24, Math.ceil(Math.max(Math.abs(fullBox.min.x), Math.abs(fullBox.max.x), Math.abs(fullBox.min.z), Math.abs(fullBox.max.z))) + 2);

  // 2) карта высот препятствий
  const W = Math.round((half * 2) / MAP_RES);
  const top = new Float32Array(W * W).fill(-1e9);
  const has = new Uint8Array(W * W);
  const STEP = 0.34;
  const inv = 1 / MAP_RES;
  forEachTriangle(meshes, (wp, a, b, c) => {
    const ax = wp[a], ay = wp[a + 1], az = wp[a + 2];
    const bx = wp[b], by = wp[b + 1], bz = wp[b + 2];
    const cx = wp[c], cy = wp[c + 1], cz = wp[c + 2];
    const minY = Math.min(ay, by, cy);
    const grounded = minY < 1.5; // стены, столбы, машины, заборы (а не крыши, навесы, кроны)
    const maxEdge = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz));
    const n = Math.max(1, Math.min(1500, Math.ceil(maxEdge / STEP)));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      for (let j = 0; j <= n - i; j++) {
        const v = j / n;
        const x = ax + (bx - ax) * u + (cx - ax) * v;
        const z = az + (bz - az) * u + (cz - az) * v;
        const gx = Math.floor((x + half) * inv), gz = Math.floor((z + half) * inv);
        if (gx < 0 || gz < 0 || gx >= W || gz >= W) continue;
        const k = gz * W + gx;
        has[k] = 1;
        if (grounded) {
          const y = ay + (by - ay) * u + (cy - ay) * v;
          if (y > top[k]) top[k] = y;
        }
      }
    }
  });

  // коды ячеек: 0 — проходимо, VOID — за краем карты, >0 — высота препятствия ×10 (квантованная)
  const code = new Int16Array(W * W);
  let blocked = 0, voids = 0;
  for (let k = 0; k < W * W; k++) {
    if (!has[k]) { code[k] = VOID; voids++; continue; }
    const h = top[k];
    if (!(h > 0.2)) continue;
    const hq = h < 2 ? Math.ceil(h * 10) / 10 : Math.min(40, Math.ceil(h));
    code[k] = Math.round(hq * 10);
    blocked++;
  }
  // невидимая рамка по периметру
  for (let i = 0; i < W; i++) { code[i] = VOID; code[(W - 1) * W + i] = VOID; code[i * W] = VOID; code[i * W + W - 1] = VOID; }

  let tris = 0;
  for (const m of meshes) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  const prepared = {
    root, half, W, code, scale: s, ground,
    stats: { meshes: meshes.length, tris: Math.round(tris), size: fullBox.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(1)), blockedCells: blocked, voidCells: voids, cells: W * W },
  };
  gltf.userData.mapPrepared = prepared;
  return prepared;
}

// Коллайдеры из карты высот (жадное слияние ячеек в прямоугольники)
export function buildMapColliders(prep, addCollider, rayProxy) {
  const { W, code, half } = prep;
  const used = new Uint8Array(W * W);
  let rects = 0;
  for (let z = 0; z < W; z++) {
    for (let x = 0; x < W; x++) {
      const k0 = z * W + x;
      const val = code[k0];
      if (val === 0 || used[k0]) continue;
      let w = 1;
      while (x + w < W && code[k0 + w] === val && !used[k0 + w]) w++;
      let d = 1;
      outer: while (z + d < W) {
        const row = (z + d) * W + x;
        for (let i = 0; i < w; i++) if (code[row + i] !== val || used[row + i]) break outer;
        d++;
      }
      for (let dz = 0; dz < d; dz++) used.fill(1, (z + dz) * W + x, (z + dz) * W + x + w);
      const cw = w * MAP_RES, cd = d * MAP_RES;
      const cx = -half + x * MAP_RES + cw / 2, cz = -half + z * MAP_RES + cd / 2;
      if (val === VOID) {
        const c = addCollider(cx, cz, cw, cd, 60, null);
        c.void = true;
      } else {
        const h = val / 10;
        const proxy = h > 0.5 ? rayProxy(cx, h / 2, cz, cw, h, cd) : null;
        const c = addCollider(cx, cz, cw, cd, h, proxy);
        if (h <= 0.5) c.step = true;
      }
      rects++;
    }
  }
  return rects;
}
