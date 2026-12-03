// Готовые карты с Sketchfab (models/map_*.glb) вместо процедурного города.
// Из геометрии карты строится карта высот 0.5 м.
//  • плоские карты (map_city): стены, машины, столбы → коллайдеры, бордюры → «ступеньки», пустота → невидимые стены;
//  • карты с рельефом (terrain: true, напр. de_dust2): для каждой ячейки ищется пол с запасом высоты над головой
//    (проходы под арками, тоннели), ячейки становятся «платформами» нужной высоты — по пандусам и лестницам
//    можно подниматься, со стен и крыш — спрыгивать.
import * as THREE from 'three';

export const MAPS = [
  { id: 'map_newyork', name: 'МЕГАПОЛИС', sub: 'Объёмные кварталы · огромная карта', icon: '🌆' },
  { id: 'map_oldstreet', name: 'СТАРАЯ УЛИЦА', sub: 'Кирпичные дома · узкие улочки', icon: '🧱' },
  { id: 'map_postwar', name: 'ПОСЛЕВОЕННЫЙ ГОРОД', sub: 'Разрушенные кварталы · большая карта', icon: '🏙' },
  { id: 'map_city', name: 'ЗАБРОШЕННАЯ УЛИЦА', sub: 'Тесные переулки · ближний бой', icon: '🏚' },
];
// выбранная карта хранится в localStorage (меню → «Карта»); по умолчанию — «Мегаполис» (объёмные дома)
export let MAP_ID = (() => {
  try { const v = globalThis.localStorage?.getItem('zs_map2'); if (v && MAPS.some((m) => m.id === v)) return v; } catch (e) { /* нет storage */ }
  return 'map_newyork';
})();
export function setActiveMap(id, persist = false) {
  if (MAPS.some((m) => m.id === id)) MAP_ID = id;
  if (persist) try { globalThis.localStorage?.setItem('zs_map2', MAP_ID); } catch (e) { /* ignore */ }
  return MAP_ID;
}
export const MAP_RES = 0.5; // размер ячейки карты высот, м
const VOID = -1;
const SLOT = 0.25;          // вертикальный шаг занятости столбца (terrain)
const SLOTS = 192;          // 48 м по высоте
const WORDS = SLOTS / 32;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _n = new THREE.Vector3();

// служебная геометрия движков (Source/Unreal): невидимые стены, триггеры, небо
const TOOL_RE = /(^|[^a-z])(tools?|nodraw|playerclip|clip|trigger|hint|skip|invisible|areaportal|occluder|blocklight|blockbullets|skybox|sky_|toolsskybox|fog_volume|collision|collider|ucx_|ubx_)/i;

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
      cb(wp, i0 * 3, i1 * 3, i2 * 3, m);
    }
  }
}


// доля прозрачных текселей в текстуре материала (alphaTest/бывший BLEND) — по уменьшенной копии; null, если прочитать нельзя
const _alphaCache = new Map();
function textureAlphaHoles(mat) {
  const tex = mat?.map;
  const img = tex?.image;
  if (!img || !(mat.alphaTest > 0 || mat.transparent)) return 0;
  if (_alphaCache.has(tex.uuid)) return _alphaCache.get(tex.uuid);
  let frac = 0;
  try {
    const S = 64;
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(S, S) : (typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: S, height: S }) : null);
    const cx = cv?.getContext('2d');
    if (cx) {
      cx.drawImage(img, 0, 0, S, S);
      const d = cx.getImageData(0, 0, S, S).data;
      const thr = Math.max(0.1, mat.alphaTest || 0) * 255;
      let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < thr) n++;
      frac = n / (S * S);
    }
  } catch (e) { frac = 0; }
  _alphaCache.set(tex.uuid, frac);
  return frac;
}
function mostlyTransparent(m) {
  const mats = [].concat(m.material).filter(Boolean);
  return mats.length > 0 && mats.every((x) => textureAlphaHoles(x) > 0.55);
}
// скрыть служебные меши и «небесный куб»
function cleanMap(src, cfg = {}) {
  const hideRe = cfg.hide ? new RegExp(cfg.hide, 'i') : null;
  let hidden = 0;
  const meshes = meshList(src);
  src.updateMatrixWorld(true);
  const boxes = meshes.map((m) => new THREE.Box3().setFromObject(m));
  const all = new THREE.Box3(); for (const b of boxes) all.union(b);
  const allDiag = all.getSize(new THREE.Vector3()).length();
  meshes.forEach((m, i) => {
    const mats = [].concat(m.material).filter(Boolean);
    const label = (m.name || '') + ' ' + mats.map((x) => x.name || '').join(' ');
    const tc = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    const diag = boxes[i].getSize(_a).length();
    const flat = _a.y < diag * 0.02; // плоская плоскость на всю карту — это земля/дорога, а не небо
    const sky = (!flat && diag > allDiag * 0.85 && tc < 400) || (diag > allDiag * 0.6 && /(^|[^a-z])(sky|ciel|dome|hdri|sphere)/i.test(label));
    if (TOOL_RE.test(label) || sky || (hideRe && hideRe.test(label)) || mats.every((x) => x.visible === false || (x.transparent && x.opacity < 0.02))) { m.visible = false; hidden++; }
  });
  return hidden;
}

// модель лежит «на боку» (Z-up) — повернуть, чтобы горизонтальные поверхности смотрели вверх
function fixUpAxis(src) {
  const meshes = meshList(src);
  src.updateMatrixWorld(true);
  let ay = 0, az = 0;
  forEachTriangle(meshes, (wp, a, b, c) => {
    _a.set(wp[a], wp[a + 1], wp[a + 2]); _b.set(wp[b], wp[b + 1], wp[b + 2]); _c.set(wp[c], wp[c + 1], wp[c + 2]);
    _e1.subVectors(_b, _a); _e2.subVectors(_c, _a); _n.crossVectors(_e1, _e2);
    ay += Math.abs(_n.y); az += Math.abs(_n.z);
  });
  if (az > ay * 1.6) { src.rotation.x -= Math.PI / 2; src.updateMatrixWorld(true); return true; }
  return false;
}

// Подготовка карты (один раз): масштаб, центрирование, уровень земли, карта высот
export function prepareMap(gltf, cfg = {}) {
  if (gltf.userData.mapPrepared) return gltf.userData.mapPrepared;
  const src = gltf.scene;
  const root = new THREE.Group();
  root.name = 'sketchfabMap';
  root.add(src);
  const terrain = !!cfg.terrain;
  const hidden = cleanMap(src, cfg);
  // стеклянные фасады небоскрёбов (почти прозрачные + transmission) выглядят как «висящие этажи» — делаем их тонированным непрозрачным стеклом
  if (cfg.opaqueGlass) {
    const gRe = new RegExp(cfg.opaqueGlass, 'i');
    src.traverse((o) => {
      if (!o.isMesh) return;
      const fix = (m) => {
        if (!m || !gRe.test(m.name || '')) return m;
        const n = m.clone();
        n.transparent = false; n.opacity = 1; n.depthWrite = true; n.alphaTest = 0;
        if ('transmission' in n) n.transmission = 0;
        n.color?.setRGB(0.10, 0.15, 0.20);
        if ('metalness' in n) n.metalness = 0.7;
        if ('roughness' in n) n.roughness = 0.18;
        n.needsUpdate = true;
        return n;
      };
      o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    });
  }
  const rotated = cfg.upAxis === 'z' ? (src.rotation.x -= Math.PI / 2, src.updateMatrixWorld(true), true) : (terrain && cfg.upAxis !== 'y' ? fixUpAxis(src) : false);
  root.updateMatrixWorld(true);
  const meshes = meshList(src);
  const box = new THREE.Box3();
  for (const m of meshes) box.expandByObject(m);
  const ext = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) || 1;
  let s = cfg.scale || 1;
  if (!cfg.scale) {
    // карты в дюймах Source (de_dust2 ≈ 9000 ед.) / сантиметрах / километрах приводим к игровому размеру
    if (terrain && ext > 2500 && ext < 30000) s = 0.0254 * 0.75; // 1 ед. Source ≈ 1.9 см
    else if (ext > 900) s = 260 / ext;
    else if (ext < 30) s = 140 / ext;
    if (terrain && ext * s > 300) s = 300 / ext;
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
  if (cfg.groundY == null && !terrain) forEachTriangle(meshes, (wp, a, b, c) => {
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
  const W = Math.round((half * 2) / MAP_RES);
  const inv = 1 / MAP_RES;
  const code = new Int16Array(W * W);
  let blocked = 0, voids = 0, floorMin = 0;
  let floor = null;

  // меши без коллизий (трава, кусты, плющ): видимы, но не блокируют проход
  const ncRe = cfg.noCollide ? new RegExp(cfg.noCollide, 'i') : null;
  // + меши с почти прозрачной текстурой (сетки, провода, листва): их не видно — значит и стеной быть не должны
  const colMeshes = meshes.filter((m) => !(ncRe && ncRe.test((m.name || '') + ' ' + [].concat(m.material).map((x) => x?.name || '').join(' '))) && !mostlyTransparent(m));
  if (!terrain) {
    // 2) карта высот препятствий (плоская карта)
    const top = new Float32Array(W * W).fill(-1e9);
    const has = new Uint8Array(W * W);
    const STEP = 0.34;
    // roofBlock: дома-«коробки» без интерьера — ячейки под горизонтальной крышей выше roofBlock м считаются зданием
    const roofY = cfg.roofBlock ? +cfg.roofBlock : 0;
    forEachTriangle(colMeshes, (wp, a, b, c) => {
      const ax = wp[a], ay = wp[a + 1], az = wp[a + 2];
      const bx = wp[b], by = wp[b + 1], bz = wp[b + 2];
      const cx = wp[c], cy = wp[c + 1], cz = wp[c + 2];
      const minY = Math.min(ay, by, cy);
      let grounded = minY < 1.5; // стены, столбы, машины, заборы (а не крыши, навесы, кроны)
      if (roofY && !grounded && minY > roofY) {
        _e1.set(bx - ax, by - ay, bz - az); _e2.set(cx - ax, cy - ay, cz - az); _n.crossVectors(_e1, _e2);
        const len = _n.length();
        if (len > 1e-9 && Math.abs(_n.y) / len > 0.9) grounded = true;
      }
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
    for (let k = 0; k < W * W; k++) {
      if (!has[k]) { code[k] = VOID; voids++; continue; }
      const h = top[k];
      if (!(h > 0.2)) continue;
      const hq = h < 2 ? Math.ceil(h * 10) / 10 : Math.min(40, Math.ceil(h));
      code[k] = Math.round(hq * 10);
      blocked++;
    }
  } else {
    // 2') рельеф: занятость столбца по высоте (биты по 25 см) + отдельно «полы» (поверхности, смотрящие вверх)
    const y0 = fullBox.min.y;
    const occ = new Uint32Array(W * W * WORDS);
    const flo = new Uint32Array(W * W * WORDS);
    const STEP = 0.2;
    forEachTriangle(meshes, (wp, a, b, c) => {
      const ax = wp[a], ay = wp[a + 1], az = wp[a + 2];
      const bx = wp[b], by = wp[b + 1], bz = wp[b + 2];
      const cx = wp[c], cy = wp[c + 1], cz = wp[c + 2];
      _e1.set(bx - ax, by - ay, bz - az); _e2.set(cx - ax, cy - ay, cz - az); _n.crossVectors(_e1, _e2);
      const len = _n.length();
      if (len < 1e-9) return;
      const up = _n.y / len > 0.55; // пол, пандус, ступень
      const maxEdge = Math.max(_e1.length(), _e2.length(), Math.hypot(cx - bx, cy - by, cz - bz));
      const n = Math.max(1, Math.min(1400, Math.ceil(maxEdge / STEP)));
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        for (let j = 0; j <= n - i; j++) {
          const v = j / n;
          const x = ax + (bx - ax) * u + (cx - ax) * v;
          const z = az + (bz - az) * u + (cz - az) * v;
          const gx = Math.floor((x + half) * inv), gz = Math.floor((z + half) * inv);
          if (gx < 0 || gz < 0 || gx >= W || gz >= W) continue;
          const y = ay + (by - ay) * u + (cy - ay) * v;
          const sl = Math.floor((y - y0) / SLOT);
          if (sl < 0 || sl >= SLOTS) continue;
          const base = (gz * W + gx) * WORDS + (sl >> 5), bit = 1 << (sl & 31);
          occ[base] |= bit;
          if (up) flo[base] |= bit;
        }
      }
    });
    const isSet = (arr, k, sl) => sl >= 0 && sl < SLOTS && (arr[k * WORDS + (sl >> 5)] & (1 << (sl & 31))) !== 0;
    const HEAD = Math.ceil(1.75 / SLOT); // запас над полом
    floor = new Float32Array(W * W).fill(NaN);
    const solidTop = new Float32Array(W * W).fill(NaN);
    for (let k = 0; k < W * W; k++) {
      let any = false, topSl = -1;
      for (let w = 0; w < WORDS; w++) if (occ[k * WORDS + w]) { any = true; topSl = w * 32 + 31 - Math.clz32(occ[k * WORDS + w]); }
      if (!any) continue;
      // самый нижний пол, над которым свободно HEAD слотов (кроме 1-го слота над полом — толщина плиты)
      for (let sl = 0; sl < SLOTS; sl++) {
        if (!isSet(flo, k, sl)) continue;
        // верхний слот этой же поверхности (толщина/наклон в пределах ячейки)
        let s2 = sl; while (s2 + 1 < SLOTS && isSet(flo, k, s2 + 1) && s2 - sl < 2) s2++;
        let free = true;
        for (let h = s2 + 2; h <= s2 + HEAD; h++) if (isSet(occ, k, h)) { free = false; break; }
        if (free) { floor[k] = y0 + (s2 + 1) * SLOT; break; }
        sl = s2;
      }
      if (Number.isNaN(floor[k])) solidTop[k] = y0 + (topSl + 1) * SLOT;
    }
    // опускаем карту так, чтобы основной уровень улиц был на 0
    const hist = new Map();
    for (let k = 0; k < W * W; k++) if (!Number.isNaN(floor[k])) { const b = Math.round(floor[k] * 2); hist.set(b, (hist.get(b) || 0) + 1); }
    let mainB = 0, mainN = -1; for (const [b, n] of hist) if (n > mainN) { mainN = n; mainB = b; }
    let lowB = mainB; for (const [b, n] of hist) if (b < lowB && n > mainN * 0.08) lowB = b;
    const shift = lowB / 2;
    root.position.y -= shift;
    root.updateMatrixWorld(true);
    fullBox.translate(_a.set(0, -shift, 0));
    for (let k = 0; k < W * W; k++) {
      if (!Number.isNaN(floor[k])) {
        let f = floor[k] - shift;
        if (f < 0.06) f = 0;
        floor[k] = f;
        if (f > 0.05) { code[k] = Math.min(32000, Math.max(1, Math.round(f * 10))); blocked++; }
      } else if (!Number.isNaN(solidTop[k])) {
        const t = Math.max(0.3, solidTop[k] - shift);
        floor[k] = t;
        code[k] = Math.min(32000, Math.max(3, Math.round(t * 10)));
        blocked++;
      } else { code[k] = VOID; voids++; }
    }
    // одиночные дыры/шум: ячейка-пустота, окружённая полом → пол соседей
    for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
      const k = z * W + x;
      if (code[k] !== VOID) continue;
      let n = 0, sum = 0;
      for (const d of [-1, 1, -W, W]) if (code[k + d] !== VOID) { n++; sum += Number.isNaN(floor[k + d]) ? 0 : floor[k + d]; }
      if (n >= 3) { const f = sum / n; floor[k] = f; code[k] = f > 0.05 ? Math.max(1, Math.round(f * 10)) : 0; voids--; }
    }
    floorMin = 0;
  }
  // невидимая рамка по периметру
  for (let i = 0; i < W; i++) { code[i] = VOID; code[(W - 1) * W + i] = VOID; code[i * W] = VOID; code[i * W + W - 1] = VOID; }

  let tris = 0;
  for (const m of meshes) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  const prepared = {
    root, half, W, code, scale: s, ground, terrain, floor,
    floorAt(x, z) {
      if (!terrain) return 0;
      const gx = Math.floor((x + half) * inv), gz = Math.floor((z + half) * inv);
      if (gx < 0 || gz < 0 || gx >= W || gz >= W) return 0;
      const f = floor[gz * W + gx];
      return Number.isNaN(f) ? 0 : f;
    },
    stats: { meshes: meshes.length, hiddenTool: hidden, rotated, terrain, tris: Math.round(tris), size: fullBox.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(1)), blockedCells: blocked, voidCells: voids, cells: W * W, floorMin },
  };
  gltf.userData.mapPrepared = prepared;
  return prepared;
}

// Коллайдеры из карты высот (жадное слияние ячеек в прямоугольники)
export function buildMapColliders(prep, addCollider, rayProxy) {
  const { W, code, half, terrain } = prep;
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
        if (terrain) c.terrain = true;
        else if (h <= 0.5) c.step = true;
      }
      rects++;
    }
  }
  return rects;
}
