// Игровая карта: большой ночной заброшенный город (центр, жилой квартал, промзона, парк, парковки, заправка)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeo, cylGeo } from './models.js';

export const HALF = 130; // половина размера карты (карта 260×260 м)
const ROAD_W = 9;
const ROADS = [-66, 0, 66]; // дороги вдоль X и вдоль Z
const CELL = 8; // ячейка пространственного индекса коллайдеров

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function canvasTex(w, h, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noiseFill(g, w, h, base, amp, count) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = Math.floor(Math.random() * amp);
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.25})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
}

export function buildWorld(scene, opts) {
  const R = rng(1325);
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const rayMeshes = [];
  const barrels = [];
  const flickers = [];
  const lightSources = []; // источники света — реальные PointLight берутся из небольшого пула (ближайшие к камере)

  // ---------- текстуры ----------
  const asphalt = canvasTex(512, 512, (g, w, h) => {
    noiseFill(g, w, h, '#2b2c2e', 120, 9000);
    g.strokeStyle = 'rgba(10,10,10,0.6)'; g.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) {
      g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(60,10,10,0.25)'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 5 + Math.random() * 15, 0, 7); g.fill(); }
  }, 60);
  const roadTex = canvasTex(256, 256, (g, w, h) => {
    noiseFill(g, w, h, '#202124', 90, 4000);
    g.fillStyle = 'rgba(220,200,90,0.75)'; g.fillRect(w / 2 - 4, 0, 8, h * 0.55);
    g.fillStyle = 'rgba(230,230,230,0.5)'; g.fillRect(10, 0, 5, h); g.fillRect(w - 15, 0, 5, h);
  }, 1);
  const grassTex = canvasTex(256, 256, (g, w, h) => {
    noiseFill(g, w, h, '#1f2a17', 70, 7000);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${40 + Math.random() * 30},${60 + Math.random() * 40},20,0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 1, 3 + Math.random() * 4); }
  }, 1);
  const windowVariants = [0.1, 0.18, 0.26, 0.34].map((lit) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 16; y < h - 16; y += 64) for (let x = 16; x < w - 16; x += 64) {
      const on = Math.random() < lit;
      g.fillStyle = on ? (Math.random() < 0.5 ? '#ffcf73' : '#9fd2ff') : '#050607';
      g.fillRect(x, y, 32, 36);
      if (on) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x + 15, y, 2, 36); }
    }
  }, 1));
  const wallColorTex = canvasTex(256, 256, (g, w, h) => {
    noiseFill(g, w, h, '#3b3a3d', 80, 5000);
    for (let y = 16; y < h - 16; y += 64) for (let x = 16; x < w - 16; x += 64) { g.fillStyle = '#0d0f12'; g.fillRect(x, y, 32, 36); g.strokeStyle = '#222'; g.strokeRect(x - 2, y - 2, 36, 40); }
  }, 1);
  const brickTex = canvasTex(256, 256, (g, w, h) => {
    noiseFill(g, w, h, '#4a2a22', 60, 3000);
    g.fillStyle = 'rgba(20,12,10,0.8)';
    for (let y = 0; y < h; y += 16) { g.fillRect(0, y, w, 2); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) g.fillRect(x, y, 2, 16); }
  }, 1);
  const metalTex = canvasTex(128, 128, (g, w, h) => {
    noiseFill(g, w, h, '#8a8a8a', 60, 1500);
    g.fillStyle = 'rgba(0,0,0,0.35)'; for (let x = 0; x < w; x += 10) g.fillRect(x, 0, 3, h);
  }, 1);

  // ---------- слияние статичной геометрии (меньше вызовов отрисовки) ----------
  const buckets = new Map(); // material -> {geos:[], shadow}
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const addStatic = (geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, shadow = true) => {
    _m4.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(_m4);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    const key = mat.uuid + (shadow ? 's' : 'n');
    if (!buckets.has(key)) buckets.set(key, { mat, geos: [], shadow });
    buckets.get(key).geos.push(g);
  };
  // невидимый «двойник» для попаданий пуль (лучи) — сам не рисуется, рисуется слитая геометрия
  const rayProxy = (x, y, z, w, h, d, ry = 0) => {
    const m = new THREE.Mesh(unitBox, proxyMat);
    m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(w, h, d);
    m.updateMatrixWorld(true);
    rayMeshes.push(m);
    return m;
  };
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const flushStatic = () => {
    for (const { mat, geos, shadow } of buckets.values()) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = shadow; m.receiveShadow = true;
      m.matrixAutoUpdate = false; m.updateMatrix();
      group.add(m);
      geos.forEach((g) => g.dispose());
    }
    buckets.clear();
  };

  // ---------- helpers ----------
  const addCollider = (cx, cz, w, d, h, mesh) => {
    const c = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h, mesh };
    colliders.push(c);
    return c;
  };
  // статичный ящик: слитая геометрия + коллайдер + луч-двойник
  const box = (cx, cy, cz, w, h, d, mat, { collide = true, ray = true, shadow = true } = {}) => {
    addStatic(unitBox, mat, cx, cy, cz, 0, w, h, d, shadow);
    const m = ray ? rayProxy(cx, cy, cz, w, h, d) : null;
    if (collide) addCollider(cx, cz, w, d, cy + h / 2, m);
  };
  const occupied = (x, z, r) => colliders.some((c) => x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
  const onRoad = (x, z, r = 0) => ROADS.some((rd) => Math.abs(x - rd) < ROAD_W / 2 + r || Math.abs(z - rd) < ROAD_W / 2 + r);

  // ---------- земля ----------
  const groundMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95, color: 0xa0a0a0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 120, HALF * 2 + 120), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  group.add(ground); rayMeshes.push(ground); ground.userData.rayNoGrid = true; // плоскость земли — во всех ячейках, тестируем отдельно
  // дороги — по одной полосе на всю длину
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 });
  roadMat.map.repeat.set(1, (HALF * 2) / 8);
  for (const rd of ROADS) {
    for (const rot of [0, 1]) {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, HALF * 2), roadMat);
      r.rotation.x = -Math.PI / 2; if (rot) r.rotation.z = Math.PI / 2;
      if (rot) r.position.set(0, 0.012, rd); else r.position.set(rd, 0.01, 0);
      r.receiveShadow = true; group.add(r);
    }
  }

  // ---------- небо ----------
  scene.background = new THREE.Color(0x05070d);
  const starGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 1500; i++) {
    const th = R() * Math.PI * 2, ph = R() * Math.PI * 0.45;
    const r = 400;
    sp.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r, Math.sin(th) * Math.sin(ph) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, fog: false }));
  scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 16), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false }));
  moon.position.set(-160, 190, -260); scene.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64); gr.addColorStop(0, 'rgba(200,220,255,0.6)'); gr.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }),
    fog: false, depthWrite: false, transparent: true,
  }));
  halo.scale.set(110, 110, 1); halo.position.copy(moon.position); scene.add(halo);
  // силуэты далёких небоскрёбов за стеной
  const skyMat = new THREE.MeshBasicMaterial({ color: 0x0a0d16, fog: false });
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2 + R() * 0.05, dist = 300 + R() * 60;
    const w = 14 + R() * 26, h = 30 + R() * 90;
    addStatic(unitBox, skyMat, Math.cos(a) * dist, h / 2, Math.sin(a) * dist, -a, w, h, w, false);
  }

  // ---------- свет ----------
  const hemi = new THREE.HemisphereLight(0x7080b0, 0x2a2018, 0.9);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x404860, 0.8);
  scene.add(ambient);
  const moonLight = new THREE.DirectionalLight(0xb0c0f0, 1.5);
  moonLight.position.set(-40, 70, -50);
  moonLight.castShadow = true;
  const sc = moonLight.shadow.camera;
  sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 200;
  moonLight.shadow.bias = -0.0008;
  moonLight.shadow.normalBias = 0.03;
  scene.add(moonLight); scene.add(moonLight.target);

  // ---------- общие материалы ----------
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 1 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 1 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x4a4b4f, roughness: 1 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: 0.95, map: canvasTex(128, 128, (g, w, h) => noiseFill(g, w, h, '#77797e', 100, 2000), 1) });
  const crateMat = new THREE.MeshStandardMaterial({
    map: canvasTex(128, 128, (g, w, h) => { noiseFill(g, w, h, '#6b4a2a', 60, 1500); g.strokeStyle = '#3a2614'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.stroke(); }, 1),
    roughness: 0.9,
  });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 1 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 1 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.6, roughness: 0.5 });
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x3a3c40, metalness: 0.5, roughness: 0.6 });
  const containerMats = [0x7a2a1e, 0x1e4a7a, 0x2f6a35, 0x8a6a1a, 0x5a5a5e].map((c) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.3, map: metalTex }); return m; });
  const houseRoofMats = [0x3a1d18, 0x232a33, 0x3b3226].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
  const carColors = [0x7a1f1f, 0x1f3f7a, 0x6b6b6b, 0x2f5a2f, 0xb8a040, 0x222222, 0xdddddd];
  const carMats = carColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.5 }));
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.1, metalness: 0.8 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const headOn = new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), headOff = new THREE.MeshBasicMaterial({ color: 0x333333 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xa31c12, roughness: 0.55, metalness: 0.4 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xe0c020, roughness: 0.6 });
  const neonColors = [0xff2244, 0x22ffaa, 0x33aaff, 0xffaa00, 0xff44ff];

  // ---------- здания ----------
  const building = (x, z, w, d, h, style = 'office') => {
    const rep = new THREE.Vector2(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
    const em = windowVariants[Math.floor(R() * windowVariants.length)].clone(); em.repeat.copy(rep);
    const base = style === 'brick' ? brickTex : wallColorTex;
    const map = base.clone(); map.repeat.copy(rep);
    const hue = Math.floor(R() * 40);
    const sideMat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: style === 'warehouse' ? 0 : 0.9, roughness: 0.9, color: new THREE.Color().setHSL(hue / 360, 0.15, style === 'brick' ? 0.75 : 0.6) });
    const mats = [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat];
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    group.add(m); rayMeshes.push(m);
    addCollider(x, z, w, d, h, m);
    // парапет и всякое на крыше
    addStatic(unitBox, parapetMat, x, h + 0.3, z, 0, w + 0.4, 0.6, d + 0.4, false);
    if (h > 10 && R() < 0.6) addStatic(unitBox, metalTex ? containerMats[4] : parapetMat, x + (R() - 0.5) * w * 0.5, h + 1, z + (R() - 0.5) * d * 0.5, 0, 2.5, 1.6, 2, false);
    // неоновая вывеска
    if (style !== 'warehouse' && R() < 0.45) {
      const col = neonColors[Math.floor(R() * neonColors.length)];
      const sign = new THREE.Mesh(boxGeo(Math.min(w * 0.6, 6), 0.8, 0.15), new THREE.MeshBasicMaterial({ color: col }));
      const faceZ = z > 0 ? z - d / 2 - 0.1 : z + d / 2 + 0.1;
      sign.position.set(x, 3.5, faceZ); group.add(sign);
      flickers.push({ obj: sign, base: col, kind: 'neon', t: R() * 10 });
    }
  };
  const house = (x, z, w, d) => {
    const h = 3.5 + R() * 2.5;
    building(x, z, w, d, h, 'brick');
    // двускатная крыша (без коллизии)
    const roof = new THREE.CylinderGeometry(0.01, Math.SQRT1_2, 1, 4, 1);
    roof.rotateY(Math.PI / 4);
    addStatic(roof, houseRoofMats[Math.floor(R() * houseRoofMats.length)], x, h + 1.1, z, 0, w * 1.45, 2.2, d * 1.45);
  };

  // ---------- кварталы ----------
  // промежутки между дорогами
  const spans = [];
  const edges = [-HALF + 1, ...ROADS.flatMap((r) => [r - ROAD_W / 2, r + ROAD_W / 2]), HALF - 1];
  for (let i = 0; i < edges.length; i += 2) spans.push([edges[i], edges[i + 1]]);
  // тип каждого квартала: [zIndex][xIndex]
  const layout = [
    ['industrial', 'residential', 'residential', 'park'],
    ['parking', 'downtown', 'downtown', 'gas'],
    ['residential', 'downtown', 'downtown', 'industrial'],
    ['park', 'industrial', 'parking', 'residential'],
  ];
  const curb = (x0, x1, z0, z1) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    addStatic(unitBox, curbMat, cx, 0.08, z0 + 0.6, 0, w, 0.16, 1.2, false);
    addStatic(unitBox, curbMat, cx, 0.08, z1 - 0.6, 0, w, 0.16, 1.2, false);
    addStatic(unitBox, curbMat, x0 + 0.6, 0.08, cz, 0, 1.2, 0.16, d, false);
    addStatic(unitBox, curbMat, x1 - 0.6, 0.08, cz, 0, 1.2, 0.16, d, false);
  };

  const lamp = (x, z) => {
    if (occupied(x, z, 0.5)) return;
    addStatic(cylGeo(0.08, 0.1, 6, 8), poleMat, x, 3, z);
    addStatic(unitBox, lampHeadMat, x, 6, z, 0, 0.6, 0.15, 0.3, false);
    addCollider(x, z, 0.3, 0.3, 6, rayProxy(x, 3, z, 0.25, 6, 0.25));
    lightSources.push({ x, y: 5.6, z, color: 0xffd59a, intensity: 10, distance: 22, decay: 1.4, kind: 'lamp', on: true, flicker: R() < 0.3, t: R() * 10 });
  };
  const tree = (x, z) => {
    if (occupied(x, z, 1)) return;
    const h = 3 + R() * 3;
    addStatic(cylGeo(0.12, 0.25, h, 7), bark, x, h / 2, z);
    for (let k = 0; k < 4; k++) {
      const len = 1.5 + R();
      const g = cylGeo(0.03, 0.08, len, 5).clone();
      g.rotateZ((R() - 0.5) * 2.2); g.rotateY(R() * 6);
      addStatic(g, bark, x, h * (0.55 + R() * 0.4), z);
    }
    addCollider(x, z, 0.5, 0.5, h, rayProxy(x, h / 2, z, 0.45, h, 0.45));
  };
  const crate = (x, z) => {
    if (occupied(x, z, 1.2)) return;
    const s = 1 + R() * 0.5;
    box(x, s / 2, z, s, s, s, crateMat);
    if (R() < 0.4) box(x + (R() - 0.5) * 0.3, s + 0.4, z + (R() - 0.5) * 0.3, 0.8, 0.8, 0.8, crateMat);
  };
  const container = (x, z, rot) => {
    const w = rot ? 6 : 2.5, d = rot ? 2.5 : 6;
    if (occupied(x, z, 3.2)) return false;
    const mat = containerMats[Math.floor(R() * containerMats.length)];
    box(x, 1.3, z, w, 2.6, d, mat);
    if (R() < 0.3) { const m2 = containerMats[Math.floor(R() * containerMats.length)]; box(x, 3.9, z, w, 2.6, d, m2); }
    return true;
  };

  const blocks = [];
  for (let zi = 0; zi < 4; zi++) for (let xi = 0; xi < 4; xi++) {
    const [x0, x1] = spans[xi], [z0, z1] = spans[zi];
    blocks.push({ x0, x1, z0, z1, type: layout[zi][xi] });
  }

  // центральная площадь (старт игрока) — свободна
  const plazaFree = (x, z, r) => Math.hypot(x, z) < 12 + r;

  for (const b of blocks) {
    const { x0, x1, z0, z1, type } = b;
    curb(x0, x1, z0, z1);
    const ix0 = x0 + 3.5, ix1 = x1 - 3.5, iz0 = z0 + 3.5, iz1 = z1 - 3.5; // внутренняя часть (тротуар 3.5 м)
    const iw = ix1 - ix0, id = iz1 - iz0;
    if (type === 'downtown') {
      // сетка участков 2x2/3x2, между ними — переулки
      const nx = iw > 54 ? 3 : 2, nz = id > 54 ? 3 : 2;
      const lw = iw / nx, ld = id / nz;
      for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) {
        if (R() < 0.12) { crate(ix0 + lw * (a + 0.5), iz0 + ld * (c + 0.5)); continue; }
        const w = lw - 5 - R() * 4, d = ld - 5 - R() * 4;
        const x = ix0 + lw * (a + 0.5) + (R() - 0.5) * 2, z = iz0 + ld * (c + 0.5) + (R() - 0.5) * 2;
        if (plazaFree(x, z, Math.max(w, d) / 2)) continue;
        building(x, z, w, d, 8 + R() * 20, R() < 0.25 ? 'brick' : 'office');
      }
    } else if (type === 'residential') {
      const nx = Math.max(2, Math.floor(iw / 15)), nz = Math.max(2, Math.floor(id / 15));
      const lw = iw / nx, ld = id / nz;
      for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) {
        const x = ix0 + lw * (a + 0.5), z = iz0 + ld * (c + 0.5);
        if (R() < 0.15) { tree(x, z); continue; }
        house(x + (R() - 0.5) * 1.5, z + (R() - 0.5) * 1.5, Math.min(lw - 5, 7 + R() * 3), Math.min(ld - 5, 7 + R() * 3));
        // невысокий забор вдоль одной стороны участка
        if (R() < 0.5) box(x, 0.5, z + ld / 2 - 1.2, lw - 3, 1, 0.12, fenceMat);
        if (R() < 0.3) tree(x + lw / 2 - 1.5, z - ld / 2 + 1.5);
      }
    } else if (type === 'industrial') {
      // склад + ряды контейнеров
      const ww = Math.min(26, iw * 0.5), wd = Math.min(18, id * 0.4);
      const wx = ix0 + ww / 2 + 2 + R() * (iw - ww - 4), wz = R() < 0.5 ? iz0 + wd / 2 + 2 : iz1 - wd / 2 - 2;
      building(wx, wz, ww, wd, 7 + R() * 3, 'warehouse');
      for (let i = 0; i < 22; i++) {
        const rot = R() < 0.5;
        container(ix0 + 4 + R() * (iw - 8), iz0 + 4 + R() * (id - 8), rot);
      }
      for (let i = 0; i < 8; i++) crate(ix0 + 2 + R() * (iw - 4), iz0 + 2 + R() * (id - 4));
      // сетчатый забор по краю
      box((ix0 + ix1) / 2, 1, iz0 - 1, iw * 0.7, 2, 0.1, fenceMat);
    } else if (type === 'park') {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(iw, id), grassMat);
      g.rotation.x = -Math.PI / 2; g.position.set((ix0 + ix1) / 2, 0.02, (iz0 + iz1) / 2); g.receiveShadow = true;
      g.matrixAutoUpdate = false; g.updateMatrix(); group.add(g);
      // фонтан/памятник в центре
      const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
      addStatic(cylGeo(4, 4.3, 0.8, 20), concrete, cx, 0.4, cz);
      addCollider(cx, cz, 7, 7, 0.8, rayProxy(cx, 0.4, cz, 7, 0.8, 7));
      box(cx, 2.3, cz, 1.4, 3, 1.4, concrete);
      addStatic(cylGeo(0.5, 0.6, 1.6, 10), concrete, cx, 4.6, cz);
      for (let i = 0; i < 26; i++) tree(ix0 + 2 + R() * (iw - 4), iz0 + 2 + R() * (id - 4));
      // скамейки
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, x = cx + Math.cos(a) * 9, z = cz + Math.sin(a) * 9;
        if (occupied(x, z, 1)) continue;
        const rot = Math.abs(Math.cos(a)) > 0.7;
        box(x, 0.45, z, rot ? 0.6 : 2, 0.15, rot ? 2 : 0.6, crateMat);
        box(x + (rot ? 0.3 * Math.sign(Math.cos(a)) : 0), 0.8, z + (rot ? 0 : 0.3 * Math.sign(Math.sin(a))), rot ? 0.1 : 2, 0.55, rot ? 2 : 0.1, crateMat, { collide: false });
      }
      lamp(cx + 6, cz + 6); lamp(cx - 6, cz - 6);
    } else if (type === 'parking') {
      for (let row = 0; row < 4; row++) for (let i = 0; i < 9; i++) {
        if (R() < 0.45) continue;
        const x = ix0 + 4 + i * ((iw - 8) / 8), z = iz0 + 6 + row * ((id - 12) / 3);
        addCar(x, z, false);
      }
      for (let i = 0; i < 6; i++) crate(ix0 + 2 + R() * (iw - 4), iz0 + 2 + R() * (id - 4));
    } else if (type === 'gas') {
      const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
      // навес на колоннах
      addStatic(unitBox, concrete, cx, 5.2, cz, 0, 22, 0.6, 12);
      addStatic(unitBox, new THREE.MeshBasicMaterial({ color: 0xff3322 }), cx, 4.85, cz, 0, 22.1, 0.12, 12.1, false);
      for (const sx of [-9, 9]) for (const sz of [-4.5, 4.5]) box(cx + sx, 2.5, cz + sz, 0.6, 5, 0.6, concrete);
      for (const sx of [-5, 0, 5]) box(cx + sx, 0.8, cz, 1, 1.6, 0.7, containerMats[0]);
      lightSources.push({ x: cx, y: 4.5, z: cz, color: 0xfff1d0, intensity: 14, distance: 26, decay: 1.3, kind: 'lamp', on: true, flicker: true, t: 0 });
      building(cx, iz0 + 6, 16, 9, 4.5, 'office');
      for (let i = 0; i < 6; i++) addBarrel(ix0 + 3 + R() * (iw - 6), iz1 - 3 - R() * 8);
    }
  }

  // ---------- периметр ----------
  concrete.map.repeat.set(20, 1);
  for (const s of [-1, 1]) {
    box(0, 2.5, s * (HALF + 0.5), HALF * 2 + 2, 5, 1, concrete);
    box(s * (HALF + 0.5), 2.5, 0, 1, 5, HALF * 2 + 2, concrete);
  }

  // ---------- машины (отдельные меши — у них несколько деталей) ----------
  function addCar(x, z, rotated) {
    const w = rotated ? 4.2 : 2, d = rotated ? 2 : 4.2;
    if (occupied(x, z, 2.5) || plazaFree(x, z, 2)) return;
    const body = carMats[Math.floor(R() * carMats.length)];
    const ry = rotated ? Math.PI / 2 : 0;
    const local = (lx, ly, lz) => rotated ? [x + lz, ly, z - lx] : [x + lx, ly, z + lz];
    const put = (geo, mat, lx, ly, lz, sx, sy, sz, rz = 0) => {
      const [px, py, pz] = local(lx, ly, lz);
      if (rz) { const g = geo.clone(); g.rotateZ(rz); addStatic(g, mat, px, py, pz, ry, sx, sy, sz); } else addStatic(geo, mat, px, py, pz, ry, sx, sy, sz);
    };
    put(unitBox, body, 0, 0.75, 0, 2, 0.8, 4.2);
    put(unitBox, glass, 0, 1.45, -0.2, 1.8, 0.65, 2.1);
    put(unitBox, body, 0, 1.8, -0.2, 1.82, 0.08, 2.0);
    for (const sx of [-1, 1]) for (const sz of [-1.3, 1.3]) put(cylGeo(0.38, 0.38, 0.3, 12), tire, sx * 0.95, 0.38, sz, 1, 1, 1, Math.PI / 2);
    const hl = R() < 0.3 ? headOn : headOff;
    for (const sx of [-0.65, 0.65]) put(unitBox, hl, sx, 0.85, 2.11, 0.35, 0.18, 0.05);
    addCollider(x, z, w, d, 1.8, rayProxy(x, 0.95, z, w, 1.8, d));
  }

  // брошенные машины на дорогах
  for (let i = 0; i < 46; i++) {
    const rd = ROADS[Math.floor(R() * ROADS.length)];
    const alongZ = R() < 0.5;
    const t = (R() * 2 - 1) * (HALF - 8);
    if (Math.abs(t) < 12) continue;
    const off = rd + (R() < 0.5 ? -1 : 1) * (2 + R() * 1.2);
    if (alongZ) addCar(off, t, false); else addCar(t, off, true);
  }

  // ---------- баррикады из мешков ----------
  for (let i = 0; i < 30; i++) {
    const rd = ROADS[Math.floor(R() * ROADS.length)];
    const along = (R() * 2 - 1) * (HALF - 12);
    const alongZ = R() < 0.5;
    const x = alongZ ? rd + (R() - 0.5) * 4 : along, z = alongZ ? along : rd + (R() - 0.5) * 4;
    if (plazaFree(x, z, 4) || occupied(x, z, 2.5)) continue;
    box(x, 0.5, z, alongZ ? 4 : 1, 1, alongZ ? 1 : 4, sandMat);
  }
  // ящики по городу
  for (let i = 0; i < 60; i++) {
    const x = (R() * 2 - 1) * (HALF - 4), z = (R() * 2 - 1) * (HALF - 4);
    if (plazaFree(x, z, 2) || onRoad(x, z, -1)) continue;
    crate(x, z);
  }

  // ---------- взрывные бочки (отдельные меши — их можно уничтожить) ----------
  function addBarrel(x, z) {
    if (occupied(x, z, 0.8)) return;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const b = new THREE.Mesh(cylGeo(0.42, 0.42, 1.2, 14), barrelMat); b.position.y = 0.6; b.castShadow = true; g.add(b);
    const s = new THREE.Mesh(cylGeo(0.43, 0.43, 0.15, 14), stripe); s.position.y = 0.8; g.add(s);
    group.add(g);
    const barrel = { group: g, mesh: b, hp: 40, alive: true, x, z };
    b.userData.barrel = barrel;
    rayMeshes.push(b);
    barrel.collider = addCollider(x, z, 0.84, 0.84, 1.2, b);
    barrels.push(barrel);
  }
  for (let i = 0; i < 50; i++) {
    const x = (R() * 2 - 1) * (HALF - 5), z = (R() * 2 - 1) * (HALF - 5);
    if (plazaFree(x, z, 0)) continue;
    addBarrel(x, z);
  }

  // ---------- горящие бочки с огнём ----------
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 1 });
  const firePos = [[6, 6], [-6, -7], [30, -8], [-32, 9], [8, 34], [-9, -36], [40, 40], [-42, -44],
    [96, 8], [-98, -6], [8, 100], [-6, -96], [100, 100], [-100, 96], [96, -100], [-96, -98], [60, -30], [-30, 62]];
  for (const [x, z] of firePos) {
    if (occupied(x, z, 0.7)) continue;
    box(x, 0.5, z, 0.8, 1, 0.8, rustMat);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), fireMat.clone());
    f.position.set(x, 1.35, z); group.add(f);
    const src = { x, y: 2, z, color: 0xff7a2a, intensity: 6, distance: 14, decay: 1.6, kind: 'fire', on: true, k: 1 };
    lightSources.push(src);
    flickers.push({ obj: f, src, kind: 'fire', t: R() * 10 });
  }

  // ---------- фонари вдоль дорог ----------
  for (const rd of ROADS) {
    for (let t = -HALF + 10; t < HALF - 5; t += 26) {
      const side = (Math.round(t / 26) % 2 ? 1 : -1) * (ROAD_W / 2 + 0.8);
      if (Math.abs(t - ROADS[0]) < 8 || Math.abs(t - ROADS[1]) < 8 || Math.abs(t - ROADS[2]) < 8) continue;
      lamp(rd + side, t);
      lamp(t, rd - side);
    }
  }

  // ---------- мёртвые деревья вдоль тротуаров ----------
  for (let i = 0; i < 70; i++) {
    const x = (R() * 2 - 1) * (HALF - 4), z = (R() * 2 - 1) * (HALF - 4);
    if (plazaFree(x, z, 1) || onRoad(x, z, 0.5)) continue;
    tree(x, z);
  }

  flushStatic();

  // ---------- точки появления зомби ----------
  const spawnPoints = [];
  for (let i = 0; i < 400 && spawnPoints.length < 220; i++) {
    const x = (R() * 2 - 1) * (HALF - 3), z = (R() * 2 - 1) * (HALF - 3);
    if (Math.hypot(x, z) > 16 && !occupied(x, z, 1.2)) spawnPoints.push(new THREE.Vector3(x, 0, z));
  }

  // ---------- сетка проходимости + карта высот ----------
  const N = HALF * 2;
  const grid = new Uint8Array(N * N);
  const hgrid = new Float32Array(N * N); // макс. высота препятствия в клетке (для линии видимости)
  const markGrid = () => {
    grid.fill(0); hgrid.fill(0);
    for (const c of colliders) {
      if (c.dead) continue;
      const x0 = Math.max(0, Math.floor(c.minX - 0.45 + HALF)), x1 = Math.min(N - 1, Math.floor(c.maxX + 0.45 + HALF));
      const z0 = Math.max(0, Math.floor(c.minZ - 0.45 + HALF)), z1 = Math.min(N - 1, Math.floor(c.maxZ + 0.45 + HALF));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = z * N + x; grid[i] = 1; if (c.h > hgrid[i]) hgrid[i] = c.h; }
    }
  };
  markGrid();

  // ---------- пространственный индекс коллайдеров ----------
  const CN = Math.ceil((HALF * 2 + 4) / CELL);
  const cells = Array.from({ length: CN * CN }, () => []);
  const cellOf = (v) => Math.max(0, Math.min(CN - 1, Math.floor((v + HALF + 2) / CELL)));
  for (const c of colliders) {
    const x0 = cellOf(c.minX - 1), x1 = cellOf(c.maxX + 1), z0 = cellOf(c.minZ - 1), z1 = cellOf(c.maxZ + 1);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * CN + x].push(c);
  }
  // коллайдеры рядом с точкой (радиус объекта ≤ 1 м)
  const near = (x, z) => cells[cellOf(z) * CN + cellOf(x)];

  // пространственный индекс лучей-прокси: на большой карте выстрел тестирует
  // только ячейки, через которые проходит луч (вместо всех ~500 коробок)
  const rCells = Array.from({ length: CN * CN }, () => []);
  for (const m of rayMeshes) {
    if (m.userData.rayNoGrid) continue;
    const p = m.position;
    const x0 = cellOf(p.x - m.scale.x), x1 = cellOf(p.x + m.scale.x);
    const z0 = cellOf(p.z - m.scale.z), z1 = cellOf(p.z + m.scale.z);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) rCells[z * CN + x].push(m);
  }
  // прокси, которые может задеть луч (последовательное прохождение ячеек в плоскости XZ)
  function rayHits(ray, out) {
    out.length = 0;
    const o = ray.ray.origin, d = ray.ray.direction;
    const far = ray.far != null ? ray.far : HALF * 2;
    const stepX = d.x >= 0 ? 1 : -1, stepZ = d.z >= 0 ? 1 : -1;
    const tdx = d.x !== 0 ? CELL / Math.abs(d.x) : Infinity;
    const tdz = d.z !== 0 ? CELL / Math.abs(d.z) : Infinity;
    const edge = (c, step) => (c + (step > 0 ? 1 : 0)) * CELL - HALF - 2;
    let cx = cellOf(o.x), cz = cellOf(o.z);
    let tx = d.x !== 0 ? (edge(cx, stepX) - o.x) / d.x : Infinity;
    let tz = d.z !== 0 ? (edge(cz, stepZ) - o.z) / d.z : Infinity;
    let t = 0, last = -1;
    for (let guard = 0; guard < 900; guard++) {
      if (t > far) break;
      const key = cz * CN + cx;
      // клетки по краю карты повторно тестируем (прокси на краю могут вылезать за границу)
      if (key !== last) { last = key; for (const m of rCells[key]) out.push(m); }
      if (tx < tz) { t = tx; tx += tdx; cx = Math.max(0, Math.min(CN - 1, cx + stepX)); }
      else { t = tz; tz += tdz; cz = Math.max(0, Math.min(CN - 1, cz + stepZ)); }
    }
    return out;
  }

  // ---------- пул динамического света ----------
  let pool = [];
  const setDynLights = (count) => {
    for (const l of pool) scene.remove(l);
    pool = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 20, 1.5);
      l.userData.keep = false;
      scene.add(l); pool.push(l);
    }
  };
  setDynLights(opts.dynLights ? (opts.lightCount ?? 6) : 0);
  let assignT = 0;
  const assigned = [];
  const _cam = new THREE.Vector3();

  let time = 0;
  function update(dt, camPos) {
    time += dt;
    for (const f of flickers) {
      f.t += dt;
      if (f.kind === 'fire') {
        const k = 0.8 + Math.sin(f.t * 13) * 0.1 + Math.sin(f.t * 7.3) * 0.1 + Math.random() * 0.08;
        f.obj.scale.set(1, k * 1.15, 1);
        f.obj.material.color.setHSL(0.06 + Math.random() * 0.03, 1, 0.55);
        f.src.k = k;
      } else if (f.kind === 'neon') {
        const on = Math.sin(f.t * 1.7) > -0.95 || Math.random() < 0.5;
        f.obj.material.color.setHex(on ? f.base : 0x111111);
      }
    }
    for (const s of lightSources) if (s.kind === 'lamp' && s.flicker) { s.t += dt; s.on = Math.sin(s.t * 3) > -0.85 || Math.random() < 0.3; }
    // тень следует за игроком: карта на 260 м, а тень освещает только ±60 м
    if (camPos) {
      moonLight.target.position.set(camPos.x, 0, camPos.z);
      moonLight.position.set(camPos.x - 40, 70, camPos.z - 50);
      moonLight.target.updateMatrixWorld();
    }
    if (!pool.length) return;
    if (camPos) _cam.copy(camPos);
    // раз в 0.2 с выбираем ближайшие источники
    assignT -= dt;
    if (assignT <= 0) {
      assignT = 0.2;
      for (const s of lightSources) s.d = (s.x - _cam.x) ** 2 + (s.z - _cam.z) ** 2;
      const sorted = lightSources.slice().sort((a, b) => a.d - b.d);
      assigned.length = 0;
      for (let i = 0; i < pool.length && i < sorted.length; i++) assigned.push(sorted[i]);
    }
    const fadeFar = 55, fadeNear = 35;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i], s = assigned[i];
      if (!s) { l.intensity = 0; continue; }
      const d = Math.sqrt((s.x - _cam.x) ** 2 + (s.z - _cam.z) ** 2);
      const fade = Math.max(0, Math.min(1, (fadeFar - d) / (fadeFar - fadeNear)));
      l.position.set(s.x, s.y, s.z);
      l.color.setHex(s.color); l.distance = s.distance; l.decay = s.decay;
      let inten = s.intensity;
      if (s.kind === 'fire') inten = 5 * (s.k || 1) + Math.random();
      else if (!s.on) inten = 0.5;
      l.intensity = inten * fade;
    }
  }

  return { group, colliders, rayMeshes, barrels, spawnPoints, grid, hgrid, N, markGrid, near, rayHits, update, setDynLights, moonLight, hemi, ambient, ground };
}
