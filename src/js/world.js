// Игровая карта: большой ночной заброшенный город под Кровавой Луной
// (карантинная площадь, центр, жилой квартал, промзона с биохазардом, готический парк, парковки с крушением вертолёта, АЗС)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeo, cylGeo, capGeo, getPropTemplate, modelInfo, modelCfg } from './models.js';
import { prepareMap, buildMapColliders, MAP_ID } from './mapworld.js';
export let floorAt = () => 0; // высота пола (рельефные карты); на плоских картах 0

export let HALF = 130; // половина размера карты (процедурный город 260×260 м; для карты Sketchfab — по её габаритам)
const PROC_HALF = 130;
const ROAD_W = 9;
const ROADS = [-66, 0, 66]; // дороги вдоль X и вдоль Z
const CELL = 8; // ячейка пространственного индекса коллайдеров

// Направление Кровавой Луны (единое для диска в небе и теней DirectionalLight)
export const MOON_OFFSET = { x: -30, y: 68, z: -74 };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(w, h, draw, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function clampTex(w, h, draw) {
  const t = canvasTex(w, h, draw, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function noiseFill(g, w, h, base, amp, count) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = Math.floor(Math.random() * amp);
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.25})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
}

export function buildWorld(scene, opts) {
  const R = rng(1325);
  // готовая карта Sketchfab (если скачана) полностью заменяет процедурный город
  let mapPrep = null;
  if (opts.map) {
    try {
      mapPrep = prepareMap(opts.map, modelCfg[MAP_ID] || {});
    } catch (e) {
      console.warn('[map] не подготовлена:', e);
      mapPrep = null;
    }
  }
  const MAP = !!mapPrep;
  const TERRAIN = !!mapPrep?.terrain;
  HALF = MAP ? mapPrep.half : PROC_HALF;
  floorAt = TERRAIN ? mapPrep.floorAt : () => 0;
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const rayMeshes = [];
  const barrels = [];
  const flickers = [];
  const lightSources = []; // источники света — реальные PointLight берутся из небольшого пула (ближайшие к камере)

  // ---------- процедурные текстуры ----------
  const asphalt = canvasTex(
    512,
    512,
    (g, w, h) => {
      noiseFill(g, w, h, '#242327', 110, 11000);
      // тёмные влажные пятна и следы копоти
      for (let i = 0; i < 18; i++) {
        const x = Math.random() * w,
          y = Math.random() * h,
          rad = 18 + Math.random() * 45;
        const gr = g.createRadialGradient(x, y, 2, x, y, rad);
        gr.addColorStop(0, 'rgba(10,8,12,0.42)');
        gr.addColorStop(1, 'rgba(10,8,12,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.fill();
      }
      // сетка трещин в асфальте
      g.strokeStyle = 'rgba(8,7,9,0.7)';
      g.lineWidth = 1.4;
      for (let i = 0; i < 18; i++) {
        g.beginPath();
        let x = Math.random() * w,
          y = Math.random() * h;
        g.moveTo(x, y);
        for (let k = 0; k < 9; k++) {
          x += (Math.random() - 0.5) * 52;
          y += (Math.random() - 0.5) * 52;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      // пятна старой крови и ржавчины
      for (let i = 0; i < 9; i++) {
        g.fillStyle = `rgba(${65 + Math.floor(Math.random() * 35)},8,10,${0.2 + Math.random() * 0.18})`;
        g.beginPath();
        g.arc(Math.random() * w, Math.random() * h, 5 + Math.random() * 18, 0, Math.PI * 2);
        g.fill();
      }
    },
    60,
  );

  const roadTex = canvasTex(
    256,
    256,
    (g, w, h) => {
      noiseFill(g, w, h, '#1c1c20', 85, 5000);
      // следы шин вдоль полос
      g.fillStyle = 'rgba(8,8,10,0.32)';
      g.fillRect(w * 0.22, 0, 14, h);
      g.fillRect(w * 0.34, 0, 14, h);
      g.fillRect(w * 0.62, 0, 14, h);
      g.fillRect(w * 0.74, 0, 14, h);
      // прерывистая осевая и краевые линии с потёртостями
      g.fillStyle = 'rgba(225,190,78,0.78)';
      g.fillRect(w / 2 - 4, 0, 8, h * 0.56);
      g.fillStyle = 'rgba(220,215,215,0.48)';
      g.fillRect(10, 0, 5, h);
      g.fillRect(w - 15, 0, 5, h);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = 'rgba(28,28,32,0.55)';
        g.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 14, 3 + Math.random() * 8);
      }
    },
    1,
  );

  const crosswalkTex = clampTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // стоп-линия + полосы «зебры»
    g.fillStyle = 'rgba(232,226,220,0.72)';
    g.fillRect(8, 6, w - 16, 10);
    for (let x = 14; x < w - 18; x += 28) {
      g.fillRect(x, 26, 16, h - 34);
    }
    // потёртости и грязь
    for (let i = 0; i < 90; i++) {
      g.clearRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 12, 2 + Math.random() * 6);
    }
  });

  const plazaDecalTex = clampTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w / 2,
      cy = h / 2;
    // копоть и тормозные следы вокруг центра перекрёстка
    const dark = g.createRadialGradient(cx, cy, 20, cx, cy, 230);
    dark.addColorStop(0, 'rgba(10,6,8,0.55)');
    dark.addColorStop(0.7, 'rgba(25,8,10,0.28)');
    dark.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dark;
    g.beginPath();
    g.arc(cx, cy, 235, 0, Math.PI * 2);
    g.fill();
    // жёлто-чёрное кольцо карантинной зоны
    g.save();
    g.translate(cx, cy);
    for (let i = 0; i < 36; i++) {
      g.beginPath();
      g.arc(0, 0, 190, (i / 36) * Math.PI * 2, ((i + 0.65) / 36) * Math.PI * 2);
      g.strokeStyle = i % 2 === 0 ? 'rgba(225,175,35,0.68)' : 'rgba(20,18,18,0.65)';
      g.lineWidth = 16;
      g.stroke();
    }
    // символ биоопасности в центре
    g.strokeStyle = 'rgba(225,165,30,0.62)';
    g.lineWidth = 12;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 - Math.PI / 2;
      g.beginPath();
      g.arc(Math.cos(a) * 52, Math.sin(a) * 52, 46, a - 2.15, a + 2.15);
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, 24, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(230,175,35,0.65)';
    g.font = 'bold 28px Impact, Arial Black, sans-serif';
    g.textAlign = 'center';
    g.fillText('КАРАНТИН · ЗОНА 04', 0, 142);
    g.fillText('QUARANTINE', 0, -124);
    g.restore();
    // пятна крови и потёртости поверх краски
    for (let i = 0; i < 18; i++) {
      g.fillStyle = `rgba(${85 + Math.floor(Math.random() * 55)},6,10,${0.32 + Math.random() * 0.3})`;
      g.beginPath();
      g.arc(
        cx + (Math.random() - 0.5) * 320,
        cy + (Math.random() - 0.5) * 320,
        6 + Math.random() * 24,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
    for (let i = 0; i < 130; i++) {
      g.clearRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 16, 3 + Math.random() * 10);
    }
  });

  const sidewalkTex = canvasTex(
    256,
    256,
    (g, w, h) => {
      noiseFill(g, w, h, '#444248', 70, 4500);
      g.strokeStyle = 'rgba(20,18,22,0.65)';
      g.lineWidth = 2;
      for (let y = 0; y <= h; y += 64) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      for (let x = 0; x <= w; x += 64) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      // мох и трещины в швах плитки
      for (let i = 0; i < 35; i++) {
        g.fillStyle = 'rgba(28,36,22,0.35)';
        g.fillRect(Math.random() * w, Math.round(Math.random() * 4) * 64 - 2, 8 + Math.random() * 22, 4);
      }
    },
    1,
  );

  const grassTex = canvasTex(
    256,
    256,
    (g, w, h) => {
      noiseFill(g, w, h, '#1b2216', 65, 7500);
      // пожухлая трава и опавшие багровые листья
      for (let i = 0; i < 450; i++) {
        g.fillStyle = `rgba(${34 + Math.random() * 32},${48 + Math.random() * 34},20,0.52)`;
        g.fillRect(Math.random() * w, Math.random() * h, 1, 3 + Math.random() * 4);
      }
      for (let i = 0; i < 120; i++) {
        g.fillStyle = `rgba(${95 + Math.random() * 55},${18 + Math.random() * 20},18,0.45)`;
        g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
      }
    },
    10,
  );

  const windowVariants = [0.09, 0.16, 0.24, 0.32].map((lit) =>
    canvasTex(
      256,
      256,
      (g, w, h) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, h);
        for (let y = 16; y < h - 16; y += 64)
          for (let x = 16; x < w - 16; x += 64) {
            const on = Math.random() < lit;
            if (on) {
              const r = Math.random();
              g.fillStyle = r < 0.52 ? '#ffca70' : r < 0.8 ? '#9ad0ff' : '#ff4d4d';
            } else {
              g.fillStyle = '#040507';
            }
            g.fillRect(x, y, 32, 36);
            if (on) {
              // рама и силуэт жалюзи
              g.fillStyle = 'rgba(0,0,0,0.5)';
              g.fillRect(x + 15, y, 2, 36);
              g.fillRect(x, y + 18, 32, 2);
              if (Math.random() < 0.35) {
                g.fillStyle = 'rgba(0,0,0,0.42)';
                g.fillRect(x, y, 32, 12);
              }
            }
          }
      },
      1,
    ),
  );

  const wallColorTex = canvasTex(
    256,
    256,
    (g, w, h) => {
      noiseFill(g, w, h, '#3a383e', 80, 5500);
      // горизонтальные межэтажные пояса и подтёки
      g.fillStyle = 'rgba(18,16,20,0.45)';
      for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 5);
      for (let y = 16; y < h - 16; y += 64)
        for (let x = 16; x < w - 16; x += 64) {
          g.fillStyle = '#0b0d11';
          g.fillRect(x, y, 32, 36);
          g.strokeStyle = '#232228';
          g.lineWidth = 2;
          g.strokeRect(x - 2, y - 2, 36, 40);
          g.fillStyle = '#2a2930';
          g.fillRect(x - 4, y + 36, 40, 4); // подоконник
        }
    },
    1,
  );

  const brickTex = canvasTex(
    256,
    256,
    (g, w, h) => {
      noiseFill(g, w, h, '#4c2923', 65, 3500);
      g.fillStyle = 'rgba(20,11,10,0.82)';
      for (let y = 0; y < h; y += 16) {
        g.fillRect(0, y, w, 2);
        for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) g.fillRect(x, y, 2, 16);
      }
      for (let y = 16; y < h - 16; y += 64)
        for (let x = 16; x < w - 16; x += 64) {
          g.fillStyle = '#0c0d10';
          g.fillRect(x, y, 32, 36);
          g.fillStyle = '#625b58';
          g.fillRect(x - 3, y - 5, 38, 5); // каменная перемычка
          g.fillRect(x - 3, y + 36, 38, 4);
        }
    },
    1,
  );

  const metalTex = canvasTex(
    128,
    128,
    (g, w, h) => {
      noiseFill(g, w, h, '#8a8a8e', 60, 1600);
      g.fillStyle = 'rgba(0,0,0,0.36)';
      for (let x = 0; x < w; x += 10) g.fillRect(x, 0, 3, h);
      g.fillStyle = 'rgba(90,35,20,0.22)';
      for (let i = 0; i < 8; i++) g.fillRect(Math.random() * w, h - 18, 8 + Math.random() * 20, 18);
    },
    1,
  );

  const hazardTex = canvasTex(
    128,
    64,
    (g, w, h) => {
      g.fillStyle = '#d8a41c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#19191b';
      for (let x = -h; x < w + h; x += 28) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 14, 0);
        g.lineTo(x + 14 + h, h);
        g.lineTo(x + h, h);
        g.closePath();
        g.fill();
      }
      for (let i = 0; i < 300; i++) {
        g.fillStyle = `rgba(0,0,0,${Math.random() * 0.28})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 4);
      }
    },
    1,
  );

  const makeSignTex = (text, fg, bg, border) =>
    clampTex(256, 64, (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = border || fg;
      g.lineWidth = 5;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.shadowColor = fg;
      g.shadowBlur = 12;
      g.fillStyle = fg;
      g.font = 'bold 30px Impact, Arial Black, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 2);
    });

  const signDefs = [
    { text: 'АПТЕКА +', col: 0x22ff99, tex: makeSignTex('АПТЕКА +', '#3cffaa', '#062015') },
    { text: 'БАР · 24 Ч', col: 0xff2a55, tex: makeSignTex('БАР · 24 Ч', '#ff3b6b', '#220610') },
    { text: 'КАРАНТИН', col: 0xffaa11, tex: makeSignTex('КАРАНТИН', '#ffcc22', '#1f1604') },
    { text: 'ОТЕЛЬ', col: 0x44bbff, tex: makeSignTex('ОТЕЛЬ', '#66ccff', '#071826') },
    { text: 'МАГАЗИН 24', col: 0xff55dd, tex: makeSignTex('МАГАЗИН 24', '#ff6eee', '#200820') },
    { text: 'ОПАСНО!', col: 0xff3322, tex: makeSignTex('ОПАСНО!', '#ff4433', '#240606') },
  ];

  // ---------- слияние статичной геометрии (меньше вызовов отрисовки) ----------
  const buckets = new Map(); // material -> {geos:[], shadow}
  const propBuckets = new Map(); // `${propName}:${partIdx}:${variant}` -> { geo, mat, matrices: [] }
  const propStats = {
    houses: 0,
    buildings: 0,
    ruins: 0,
    gasStations: 0,
    streetlights: 0,
    lanterns: 0,
    barrels: 0,
    fireBarrels: 0,
    bioBarrels: 0,
    vehicles: 0,
    containers: 0,
    crates: 0,
    dumpsters: 0,
    barriers: 0,
    sandbags: 0,
    trees: 0,
    fallbackProcedural: 0,
  };
  const _m4 = new THREE.Matrix4(),
    _pm = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _e = new THREE.Euler(),
    _s = new THREE.Vector3(),
    _p = new THREE.Vector3();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  unitBox.userData.shared = true;
  const addPropInstance = (
    propName,
    tpl,
    x,
    y,
    z,
    ry = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    rz = 0,
    matsOverride = null,
    variantKey = '',
  ) => {
    _m4.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    for (let i = 0; i < tpl.parts.length; i++) {
      const part = tpl.parts[i];
      const mat = matsOverride ? matsOverride[i] : part.material;
      const key = `${propName}:${i}:${variantKey}`;
      let b = propBuckets.get(key);
      if (!b) {
        b = { geo: part.geometry, mat, matrices: [] };
        propBuckets.set(key, b);
      }
      _pm.multiplyMatrices(_m4, part.matrix);
      b.matrices.push(_pm.clone());
    }
  };
  const flushPropInstances = () => {
    for (const { geo, mat, matrices } of propBuckets.values()) {
      if (!matrices.length) continue;
      if (!mat.transparent) {
        mat.depthWrite = true;
        mat.depthTest = true;
      }
      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      // отсечение по пирамиде видимости (раньше весь город рисовался в каждом кадре и в тени)
      if (im.computeBoundingSphere) {
        im.computeBoundingSphere();
        im.frustumCulled = true;
      } else im.frustumCulled = false;
      group.add(im);
    }
    propBuckets.clear();
  };
  const addStatic = (geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, shadow = true, rx = 0, rz = 0) => {
    _m4.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(_m4);
    for (const k of Object.keys(g.attributes))
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    const key = mat.uuid + (shadow ? 's' : 'n');
    if (!buckets.has(key)) buckets.set(key, { mat, geos: [], shadow });
    buckets.get(key).geos.push(g);
  };
  // невидимый «двойник» для попаданий пуль (лучи) — сам не рисуется, рисуется слитая геометрия
  const rayProxy = (x, y, z, w, h, d, ry = 0) => {
    const m = new THREE.Mesh(unitBox, proxyMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.scale.set(w, h, d);
    m.updateMatrixWorld(true);
    rayMeshes.push(m);
    return m;
  };
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const flushStatic = () => {
    for (const { mat, geos, shadow } of buckets.values()) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      if (!mat.transparent) {
        mat.depthWrite = true;
        mat.depthTest = true;
      }
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      if (mat.userData?.renderOrder != null) m.renderOrder = mat.userData.renderOrder;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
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
  const box = (cx, cy, cz, w, h, d, mat, { collide = true, ray = true, shadow = true, ry = 0 } = {}) => {
    addStatic(unitBox, mat, cx, cy, cz, ry, w, h, d, shadow);
    const cw = Math.abs(Math.cos(ry)) * w + Math.abs(Math.sin(ry)) * d;
    const cd = Math.abs(Math.sin(ry)) * w + Math.abs(Math.cos(ry)) * d;
    const m = ray ? rayProxy(cx, cy, cz, cw, h, cd) : null;
    if (collide) addCollider(cx, cz, cw, cd, cy + h / 2, m);
  };
  const occupied = (x, z, r) =>
    colliders.some((c) => !c.terrain && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
  const onRoad = (x, z, r = 0) =>
    ROADS.some((rd) => Math.abs(x - rd) < ROAD_W / 2 + r || Math.abs(z - rd) < ROAD_W / 2 + r);

  // ---------- земля и дороги (мокрый ночной асфальт с отражением огней и мигалок) ----------
  const groundMat = new THREE.MeshStandardMaterial({
    map: asphalt,
    roughness: 0.72,
    metalness: 0.08,
    color: 0x9c9496,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 160, HALF * 2 + 160), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  rayMeshes.push(ground);
  ground.userData.rayNoGrid = true;
  if (MAP) {
    ground.position.y = -0.04;
    groundMat.color.setHex(0x5a5456);
  }

  if (!MAP) {
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.56,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    roadMat.map.repeat.set(1, (HALF * 2) / 8);
    for (const rd of ROADS) {
      for (const rot of [0, 1]) {
        const r = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, HALF * 2), roadMat);
        r.rotation.x = -Math.PI / 2;
        if (rot) r.rotation.z = Math.PI / 2;
        if (rot) r.position.set(0, 0.012, rd);
        else r.position.set(rd, 0.01, 0);
        r.receiveShadow = true;
        group.add(r);
      }
    }

    // пешеходные переходы на всех 9 перекрёстках + карантинный знак в центре (0, 0)
    const crossMat = new THREE.MeshStandardMaterial({
      map: crosswalkTex,
      transparent: true,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      depthWrite: false,
    });
    crossMat.userData.renderOrder = 1;
    const crossPlane = new THREE.PlaneGeometry(ROAD_W - 0.8, 3.4);
    crossPlane.rotateX(-Math.PI / 2);
    for (const rx of ROADS) {
      for (const rz of ROADS) {
        addStatic(crossPlane, crossMat, rx, 0.018, rz - ROAD_W / 2 - 2.1, 0, 1, 1, 1, false);
        addStatic(crossPlane, crossMat, rx, 0.018, rz + ROAD_W / 2 + 2.1, Math.PI, 1, 1, 1, false);
        addStatic(crossPlane, crossMat, rx - ROAD_W / 2 - 2.1, 0.018, rz, Math.PI / 2, 1, 1, 1, false);
        addStatic(crossPlane, crossMat, rx + ROAD_W / 2 + 2.1, 0.018, rz, -Math.PI / 2, 1, 1, 1, false);
      }
    }
    const plazaDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(15.5, 15.5),
      new THREE.MeshStandardMaterial({
        map: plazaDecalTex,
        transparent: true,
        roughness: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    plazaDecal.renderOrder = 1;
    plazaDecal.rotation.x = -Math.PI / 2;
    plazaDecal.position.set(0, 0.02, 0);
    plazaDecal.receiveShadow = true;
    group.add(plazaDecal);
  } // !MAP (дороги)

  // ---------- НЕБО И КРОВАВАЯ ЛУНА ----------
  scene.background = new THREE.Color(0x0a0d13);
  const skyGroup = new THREE.Group();
  scene.add(skyGroup);

  // купол ночного неба с багровым горизонтом и грозовой дымкой
  const skyDomeTex = clampTex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    // реалистичная городская ночь: глубокий сине-графитовый зенит и натриевое зарево светового загрязнения у горизонта
    gr.addColorStop(0.0, '#03050a');
    gr.addColorStop(0.24, '#070b13');
    gr.addColorStop(0.4, '#111824');
    gr.addColorStop(0.5, '#262a30');
    gr.addColorStop(0.545, '#3a3530');
    gr.addColorStop(0.62, '#15171b');
    gr.addColorStop(1.0, '#0b0c0f');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // багровые облачные полосы у горизонта
    for (let i = 0; i < 45; i++) {
      const cx = Math.random() * w,
        cy = h * (0.28 + Math.random() * 0.28);
      const rw = 35 + Math.random() * 95,
        rh = 6 + Math.random() * 18;
      const cg = g.createRadialGradient(cx, cy, 2, cx, cy, rw);
      const v = 40 + Math.floor(Math.random() * 30);
      cg.addColorStop(0, `rgba(${v + 14},${v + 10},${v + 8},${0.08 + Math.random() * 0.1})`);
      cg.addColorStop(1, 'rgba(14,16,20,0)');
      g.save();
      g.translate(cx, cy);
      g.scale(1, rh / rw);
      g.fillStyle = cg;
      g.beginPath();
      g.arc(0, 0, rw, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  });
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(295, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyDomeTex, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  skyDome.renderOrder = -20;
  skyGroup.add(skyDome);

  // звёздное небо с лёгкими рубиновыми и серебристыми оттенками
  const starGeo = new THREE.BufferGeometry();
  const sp = [],
    scol = [];
  for (let i = 0; i < 1800; i++) {
    const th = R() * Math.PI * 2,
      ph = R() * Math.PI * 0.46;
    const r = 282;
    sp.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r, Math.sin(th) * Math.sin(ph) * r);
    const pick = R();
    if (pick < 0.12) scol.push(1.0, 0.86, 0.72);
    else if (pick < 0.35) scol.push(1.0, 0.85, 0.68);
    else scol.push(0.86, 0.9, 1.0);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  starGeo.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      vertexColors: true,
      size: 1.35,
      sizeAttenuation: false,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.9,
    }),
  );
  stars.renderOrder = -19;
  skyGroup.add(stars);

  // детализированный диск Кровавой Луны (моря, кратеры, лучи и объёмное потемнение к краю)
  const moonPos = new THREE.Vector3(-68, 84, -198);
  const bloodMoonTex = clampTex(512, 512, (g, w, h) => {
    const cx = w / 2,
      cy = h / 2,
      rad = 236;
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.clip();

    // основной сферический градиент затмения (от раскалённо-алого ядра к тёмно-бордовому лимбу)
    const base = g.createRadialGradient(cx - 42, cy - 38, 18, cx, cy, rad);
    // настоящая луна: серебристо-серый реголит, лёгкое потемнение к краю
    base.addColorStop(0.0, '#f4f2ec');
    base.addColorStop(0.4, '#dcdad3');
    base.addColorStop(0.75, '#bdbab2');
    base.addColorStop(0.93, '#98958e');
    base.addColorStop(1.0, '#6f6d68');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    // лунные «моря» (базальтовые низины)
    const maria = [
      [-58, -46, 86, 64, -0.3, 0.36],
      [42, -32, 74, 58, 0.4, 0.32],
      [-24, 34, 92, 54, 0.15, 0.3],
      [68, 44, 56, 42, -0.5, 0.28],
      [-98, 22, 52, 68, 0.2, 0.26],
      [8, -96, 64, 38, 0.0, 0.24],
    ];
    for (const [mx, my, rx, ry, rot, alpha] of maria) {
      const mg = g.createRadialGradient(cx + mx, cy + my, 6, cx + mx, cy + my, rx);
      mg.addColorStop(0, `rgba(70,74,80,${alpha * 1.4})`);
      mg.addColorStop(0.7, `rgba(95,98,102,${alpha * 0.8})`);
      mg.addColorStop(1, 'rgba(110,112,115,0)');
      g.save();
      g.translate(cx + mx, cy + my);
      g.rotate(rot);
      g.scale(1, ry / rx);
      g.fillStyle = mg;
      g.beginPath();
      g.arc(0, 0, rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // лучи крупного кратера (аналог Тихо в нижней части диска)
    const tx = cx + 26,
      ty = cy + 98;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.11;
      const len = 85 + ((i * 37) % 130);
      const lg = g.createLinearGradient(tx, ty, tx + Math.cos(a) * len, ty + Math.sin(a) * len);
      lg.addColorStop(0, 'rgba(255,255,250,0.30)');
      lg.addColorStop(1, 'rgba(255,255,250,0)');
      g.strokeStyle = lg;
      g.lineWidth = 2 + (i % 3);
      g.beginPath();
      g.moveTo(tx, ty);
      g.lineTo(tx + Math.cos(a) * len, ty + Math.sin(a) * len);
      g.stroke();
    }

    // кратеры разного диаметра с подсвеченным валом и тенью внутри
    let seed = 91;
    const mr = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 65; i++) {
      const a = mr() * Math.PI * 2,
        d = Math.sqrt(mr()) * (rad - 18);
      const x = cx + Math.cos(a) * d,
        y = cy + Math.sin(a) * d;
      const cr = 4 + mr() * (i < 10 ? 22 : 11);
      g.fillStyle = 'rgba(60,62,66,0.30)';
      g.beginPath();
      g.arc(x + cr * 0.14, y + cr * 0.14, cr, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,248,0.28)';
      g.lineWidth = Math.max(1.2, cr * 0.14);
      g.beginPath();
      g.arc(x, y, cr, -Math.PI * 0.85, Math.PI * 0.15);
      g.stroke();
    }

    // мягкий внутренний огненный ободок по краю диска
    const rim = g.createRadialGradient(cx, cy, rad * 0.82, cx, cy, rad);
    rim.addColorStop(0, 'rgba(40,42,46,0)');
    rim.addColorStop(0.82, 'rgba(40,42,46,0.12)');
    rim.addColorStop(1, 'rgba(30,32,36,0.45)');
    g.fillStyle = rim;
    g.fillRect(0, 0, w, h);
    g.restore();
  });

  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(14, 64),
    new THREE.MeshBasicMaterial({ map: bloodMoonTex, transparent: true, fog: false, depthWrite: false }),
  );
  moon.position.copy(moonPos);
  moon.lookAt(0, 2, 0);
  moon.renderOrder = -16;
  skyGroup.add(moon);

  // тройное кровавое гало / корона вокруг луны
  const innerHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: clampTex(256, 256, (g) => {
        const gr = g.createRadialGradient(128, 128, 28, 128, 128, 128);
        gr.addColorStop(0.0, 'rgba(225,232,245,0.55)');
        gr.addColorStop(0.32, 'rgba(170,185,210,0.22)');
        gr.addColorStop(0.7, 'rgba(110,125,150,0.06)');
        gr.addColorStop(1.0, 'rgba(80,90,110,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 256, 256);
      }),
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  innerHalo.scale.set(70, 70, 1);
  innerHalo.position.copy(moonPos);
  innerHalo.renderOrder = -17;
  skyGroup.add(innerHalo);

  const outerHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: clampTex(256, 256, (g) => {
        const gr = g.createRadialGradient(128, 128, 16, 128, 128, 128);
        gr.addColorStop(0.0, 'rgba(120,135,160,0.20)');
        gr.addColorStop(0.45, 'rgba(70,82,104,0.08)');
        gr.addColorStop(1.0, 'rgba(40,50,70,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 256, 256);
      }),
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  outerHalo.scale.set(250, 250, 1);
  outerHalo.position.copy(moonPos);
  outerHalo.renderOrder = -18;
  skyGroup.add(outerHalo);

  // плывущие по Кровавой Луне рваные ночные тучи с алой подсветкой
  const moonCloudTex = clampTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const x = 40 + (i / 14) * (w - 80) + (Math.random() - 0.5) * 26;
      const y = h * 0.54 + (Math.random() - 0.5) * 22;
      const r = 20 + Math.random() * 28;
      const cg = g.createRadialGradient(x, y - r * 0.25, 2, x, y, r);
      cg.addColorStop(0, 'rgba(10,12,16,0.78)');
      cg.addColorStop(0.72, 'rgba(34,38,46,0.40)');
      cg.addColorStop(1, 'rgba(80,88,100,0)');
      g.fillStyle = cg;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  });
  const moonClouds = [];
  for (let i = 0; i < 4; i++) {
    const spCloud = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonCloudTex,
        transparent: true,
        opacity: 0.62,
        fog: false,
        depthWrite: false,
      }),
    );
    const w = 72 + i * 14;
    spCloud.scale.set(w, w * 0.42, 1);
    spCloud.renderOrder = -15;
    skyGroup.add(spCloud);
    moonClouds.push({ sprite: spCloud, phase: i * 1.6, speed: 0.025 + i * 0.008, yOff: -12 + (i - 1.5) * 9 });
  }

  // силуэты далёких домов/небоскрёбов за картой рендерятся строго в фоновом небесном слое (skyGroup, renderOrder < 0, depthWrite: false),
  // поэтому они физически НЕ МОГУТ перекрыть ни фонари, ни дома на карте, ни оружие, ни персонажей
  const skyMat = new THREE.MeshBasicMaterial({
    color: 0x07090c,
    fog: false,
    depthWrite: false,
    depthTest: false,
  });
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xff3a30,
    fog: false,
    depthWrite: false,
    depthTest: false,
  });
  const skyGeos = [];
  const beaconGeos = [];
  const pushSkyGeo = (list, geo, x, y, z, ry, sx, sy, sz) => {
    _m4.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0, 'YXZ')), _s.set(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(_m4);
    for (const k of Object.keys(g.attributes))
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    list.push(g);
  };
  for (let i = 0; i < 82; i++) {
    const a = (i / 82) * Math.PI * 2 + R() * 0.05,
      dist = 258 + R() * 26;
    const w = 13 + R() * 24,
      h = 28 + R() * 86;
    const sx = Math.cos(a) * dist,
      sz = Math.sin(a) * dist;
    pushSkyGeo(skyGeos, unitBox, sx, h / 2 - 4, sz, -a, w, h, w);
    if (h > 74) {
      pushSkyGeo(skyGeos, cylGeo(0.35, 0.6, 13, 5), sx, h + 2.5, sz, 0, 1, 1, 1);
      pushSkyGeo(beaconGeos, unitBox, sx, h + 9.5, sz, 0, 1.35, 1.35, 1.35);
    }
  }
  const mergedSkyline = skyGeos.length ? mergeGeometries(skyGeos, false) : null;
  for (const g of skyGeos) g.dispose();
  if (mergedSkyline) {
    const skylineMesh = new THREE.Mesh(mergedSkyline, skyMat);
    skylineMesh.renderOrder = -14;
    skylineMesh.frustumCulled = false;
    skyGroup.add(skylineMesh);
  }
  const mergedBeacons = beaconGeos.length ? mergeGeometries(beaconGeos, false) : null;
  for (const g of beaconGeos) g.dispose();
  if (mergedBeacons) {
    const beaconMesh = new THREE.Mesh(mergedBeacons, beaconMat);
    beaconMesh.renderOrder = -13;
    beaconMesh.frustumCulled = false;
    skyGroup.add(beaconMesh);
  }

  // ---------- освещение Кровавой Луны ----------
  const hemi = new THREE.HemisphereLight(0x7f93b4, 0x1f1c1a, 0.92); // холодное небо / тёплый отражённый свет асфальта
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x3a404b, 0.7);
  scene.add(ambient);
  const moonLight = new THREE.DirectionalLight(0xb9c9ec, 1.7); // лунный свет: голубовато-серебристый
  moonLight.position.set(MOON_OFFSET.x, MOON_OFFSET.y, MOON_OFFSET.z);
  moonLight.castShadow = true;
  const sc = moonLight.shadow.camera;
  sc.left = -64;
  sc.right = 64;
  sc.top = 64;
  sc.bottom = -64;
  sc.near = 1;
  sc.far = 210;
  moonLight.shadow.bias = -0.0008;
  moonLight.shadow.normalBias = 0.03;
  scene.add(moonLight);
  scene.add(moonLight.target);

  // ---------- общие материалы ----------
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1b1a1e, roughness: 0.98 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0x2b292f, roughness: 0.95 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x4d4a50, roughness: 0.95 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.93, color: 0x9b969c });
  const concrete = new THREE.MeshStandardMaterial({
    color: 0x5c585e,
    roughness: 0.95,
    map: canvasTex(128, 128, (g, w, h) => noiseFill(g, w, h, '#7c7980', 100, 2200), 1),
  });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.8 });
  const crateMat = new THREE.MeshStandardMaterial({
    map: canvasTex(
      128,
      128,
      (g, w, h) => {
        noiseFill(g, w, h, '#6b4a2a', 60, 1500);
        g.strokeStyle = '#3a2614';
        g.lineWidth = 8;
        g.strokeRect(4, 4, w - 8, h - 8);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(w, h);
        g.moveTo(w, 0);
        g.lineTo(0, h);
        g.stroke();
      },
      1,
    ),
    roughness: 0.9,
  });
  const milCrateMat = new THREE.MeshStandardMaterial({ color: 0x37442c, roughness: 0.82, metalness: 0.18 });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0x8a7854, roughness: 1 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x291e17, roughness: 1 });
  const bloodLeafMats = [0x441118, 0x330c12, 0x541a18].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }),
  );
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x28292e, metalness: 0.65, roughness: 0.48 });
  const rustSteelMat = new THREE.MeshStandardMaterial({ color: 0x3f2b24, metalness: 0.55, roughness: 0.72 });
  const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1e1e22, metalness: 0.7, roughness: 0.5 });
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
  const parkLampMat = new THREE.MeshBasicMaterial({ color: 0xff9d66 });
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x38393e, metalness: 0.55, roughness: 0.58 });
  const containerMats = [0x7a261e, 0x1e4875, 0x2d6434, 0x8a681a, 0x54545a].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.32, map: metalTex }),
  );
  const dumpsterMat = new THREE.MeshStandardMaterial({ color: 0x23442c, roughness: 0.78, metalness: 0.3 });
  const houseRoofMats = [0x3c1b18, 0x232932, 0x3b3025].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }),
  );
  const carColors = [0x7a1d1d, 0x1f3d75, 0x66666c, 0x2d562e, 0xb2983c, 0x202024, 0xd4d2d6];
  const carMats = carColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.46, metalness: 0.55 }),
  );
  const policeDarkMat = new THREE.MeshStandardMaterial({ color: 0x141923, roughness: 0.42, metalness: 0.6 });
  const ambulanceWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xdcdde2,
    roughness: 0.48,
    metalness: 0.35,
  });
  const ambulanceRedMat = new THREE.MeshStandardMaterial({ color: 0xb81d24, roughness: 0.5, metalness: 0.3 });
  const busYellowMat = new THREE.MeshStandardMaterial({ color: 0xa87c24, roughness: 0.62, metalness: 0.35 });
  const milOliveMat = new THREE.MeshStandardMaterial({ color: 0x343d2a, roughness: 0.72, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.12, metalness: 0.82 });
  const shelterGlass = new THREE.MeshStandardMaterial({
    color: 0x1a2630,
    roughness: 0.15,
    metalness: 0.5,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  shelterGlass.userData.renderOrder = 2;
  const tire = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.92 });
  const headOn = new THREE.MeshBasicMaterial({ color: 0xfff0be }),
    headOff = new THREE.MeshBasicMaterial({ color: 0x2d2d32 });
  const tailOn = new THREE.MeshBasicMaterial({ color: 0xff2424 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xa31c12, roughness: 0.55, metalness: 0.4 });
  const bioBarrelMat = new THREE.MeshStandardMaterial({ color: 0x9aa81e, roughness: 0.55, metalness: 0.38 });
  const toxicPoolMat = new THREE.MeshBasicMaterial({
    color: 0x56ff2e,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  toxicPoolMat.userData.renderOrder = 1;
  const bloodWaterMat = new THREE.MeshStandardMaterial({
    color: 0x5c070e,
    emissive: 0x380308,
    roughness: 0.18,
    metalness: 0.65,
  });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xe0c020, roughness: 0.6 });
  const redBulbMat = new THREE.MeshBasicMaterial({ color: 0xff2824 });
  const amberBulbMat = new THREE.MeshBasicMaterial({ color: 0xffb422 });
  const cyanPosterMat = new THREE.MeshBasicMaterial({ color: 0x68b8d8 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x463020, roughness: 0.92 });

  // ---------- взрывные бочки (отдельные меши — их можно уничтожить) ----------
  const expBarrelName = getPropTemplate('prop_barrel')
    ? 'prop_barrel'
    : getPropTemplate('prop_barrel_bio')
      ? 'prop_barrel_bio'
      : null;
  const expBarrelTpl = expBarrelName ? getPropTemplate(expBarrelName) : null;
  const expBarrelMats = expBarrelTpl
    ? expBarrelTpl.parts.map((p) => {
        const m = p.material.clone();
        if ('emissive' in m) {
          m.emissive = new THREE.Color(0x3a0705);
          m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 0.42);
        }
        return m;
      })
    : null;

  function addBarrel(x, z, by = 0) {
    if (occupied(x, z, 0.8)) return;
    const targetH = 1.2;
    const g = new THREE.Group();
    g.position.set(x, by, z);
    if (expBarrelTpl) {
      const sy = targetH / expBarrelTpl.h;
      const sr = 0.84 / Math.max(expBarrelTpl.w, expBarrelTpl.d);
      const wrap = new THREE.Group();
      wrap.rotation.y = R() * Math.PI * 2;
      wrap.scale.set(sr, sy, sr);
      for (let i = 0; i < expBarrelTpl.parts.length; i++) {
        const part = expBarrelTpl.parts[i];
        const pm = new THREE.Mesh(part.geometry, expBarrelMats[i]);
        pm.matrixAutoUpdate = false;
        pm.matrix.copy(part.matrix);
        pm.castShadow = true;
        pm.receiveShadow = true;
        wrap.add(pm);
      }
      g.add(wrap);
      propStats.barrels++;
    } else {
      propStats.fallbackProcedural++;
      const bMesh = new THREE.Mesh(cylGeo(0.42, 0.42, targetH, 14), barrelMat);
      bMesh.position.y = targetH / 2;
      bMesh.castShadow = true;
      g.add(bMesh);
      const s = new THREE.Mesh(cylGeo(0.43, 0.43, 0.15, 14), stripe);
      s.position.y = 0.8;
      g.add(s);
    }
    group.add(g);
    const hitMesh = rayProxy(x, by + targetH / 2, z, 0.86, targetH, 0.86);
    const barrel = { group: g, mesh: hitMesh, hp: 40, alive: true, x, z, y: by };
    hitMesh.userData.barrel = barrel;
    barrel.collider = addCollider(x, z, 0.84, 0.84, by + targetH, hitMesh);
    barrels.push(barrel);
  }

  let mapStats = null;
  if (MAP) {
    group.add(mapPrep.root);
    mapPrep.root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    const rects = buildMapColliders(mapPrep, addCollider, rayProxy);
    mapStats = {
      ...mapPrep.stats,
      half: mapPrep.half,
      scale: +mapPrep.scale.toFixed(4),
      ground: mapPrep.ground,
      rects,
    };
    Object.defineProperty(mapStats, 'carCenters', { value: mapPrep.carCenters || [] });
    modelInfo._map = mapStats;
  }

  if (!MAP) {
    const foliageGeo = new THREE.DodecahedronGeometry(1, 0);

    // ---------- архитектурные детали зданий ----------
    const addWaterTower = (x, y, z) => {
      for (const sx of [-0.95, 0.95])
        for (const sz of [-0.95, 0.95]) {
          addStatic(cylGeo(0.08, 0.1, 2.2, 6), rustSteelMat, x + sx, y + 1.1, z + sz, 0, 1, 1, 1, false);
        }
      addStatic(cylGeo(1.45, 1.45, 2.4, 12), woodDarkMat, x, y + 3.2, z, 0, 1, 1, 1, false);
      addStatic(new THREE.ConeGeometry(1.65, 0.95, 12), rustSteelMat, x, y + 4.85, z, 0, 1, 1, 1, false);
    };

    const addRoofAntenna = (x, y, z) => {
      addStatic(cylGeo(0.06, 0.16, 5.4, 6), poleMat, x, y + 2.7, z, 0, 1, 1, 1, false);
      addStatic(unitBox, poleMat, x, y + 4.2, z, 0, 1.4, 0.07, 0.07, false);
      addStatic(unitBox, poleMat, x, y + 4.9, z, Math.PI / 2, 1.0, 0.07, 0.07, false);
      addStatic(unitBox, redBulbMat, x, y + 5.5, z, 0, 0.24, 0.24, 0.24, false);
    };

    const pickAvailProp = (candidates) => {
      const avail = candidates.filter((k) => getPropTemplate(k));
      if (!avail.length) return null;
      const name = avail[Math.floor(R() * avail.length)];
      return { name, tpl: getPropTemplate(name) };
    };

    const buildingProcedural = (x, z, w, d, h, style = 'office') => {
      propStats.fallbackProcedural++;
      const rep = new THREE.Vector2(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
      const em = windowVariants[Math.floor(R() * windowVariants.length)].clone();
      em.repeat.copy(rep);
      const base = style === 'brick' ? brickTex : wallColorTex;
      const map = base.clone();
      map.repeat.copy(rep);
      const hue = Math.floor(R() * 40);
      const sideMat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap: em,
        emissive: 0xffffff,
        emissiveIntensity: style === 'warehouse' ? 0 : 0.92,
        roughness: 0.88,
        color: new THREE.Color().setHSL(hue / 360, 0.16, style === 'brick' ? 0.74 : 0.6),
      });
      const mats = [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat];
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
      m.position.set(x, h / 2, z);
      m.castShadow = true;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      group.add(m);
      rayMeshes.push(m);
      addCollider(x, z, w, d, h, m);
      addStatic(unitBox, parapetMat, x, 0.45, z, 0, w + 0.26, 0.9, d + 0.26, false);
      addStatic(unitBox, parapetMat, x, h + 0.32, z, 0, w + 0.45, 0.64, d + 0.45, false);
    };

    const addFacadeExtras = (x, z, actualW, actualD, actualH, style) => {
      const dirZ = z > 0 ? -1 : 1;
      if (actualH > 15 && R() < 0.55)
        addRoofAntenna(x + (R() - 0.5) * actualW * 0.35, actualH, z + (R() - 0.5) * actualD * 0.35);
      if (style !== 'warehouse' && style !== 'house' && R() < 0.58) {
        const def = signDefs[Math.floor(R() * signDefs.length)];
        const sw = Math.min(actualW * 0.68, 5.6);
        const signMat = new THREE.MeshBasicMaterial({ map: def.tex });
        const sign = new THREE.Mesh(boxGeo(sw, 0.95, 0.16), signMat);
        const faceZ = z + dirZ * (actualD / 2 + 0.14);
        sign.position.set(x, Math.min(3.65, actualH * 0.68), faceZ);
        group.add(sign);
        flickers.push({ obj: sign, base: 0xffffff, off: 0x282024, kind: 'neon', t: R() * 10 });
      }
    };

    const building = (x, z, w, d, h, style = 'office') => {
      let cands;
      if (style === 'warehouse') cands = ['prop_warehouse', 'prop_ruin_building', 'prop_building_old'];
      else if (style === 'ruin') cands = ['prop_ruin_building', 'prop_building_old', 'prop_building_brick'];
      else if (h < 7) cands = ['prop_house_2', 'prop_building_brick', 'prop_house_1'];
      else if (style === 'brick' || h < 13.5)
        cands = ['prop_building_brick', 'prop_building_old', 'prop_ruin_building'];
      else
        cands =
          R() < 0.28
            ? ['prop_ruin_building', 'prop_building_tower', 'prop_building_old']
            : ['prop_building_tower', 'prop_building_old', 'prop_building_brick'];

      const picked = pickAvailProp(cands);
      if (!picked) {
        buildingProcedural(x, z, w, d, h, style);
        addFacadeExtras(x, z, w, d, h, style);
        return;
      }
      const { name, tpl } = picked;
      const dirZ = z > 0 ? -1 : 1;
      const needSwap = w > d * 1.15 !== tpl.w > tpl.d * 1.15;
      const ry = needSwap ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : dirZ > 0 ? 0 : Math.PI;
      const rotQuarter = Math.round(Math.abs(ry) / (Math.PI / 2)) % 2 === 1;
      const natW = rotQuarter ? tpl.d : tpl.w;
      const natD = rotQuarter ? tpl.w : tpl.d;
      const rawWorldX = w / natW;
      const rawWorldZ = d / natD;
      const minHScale = Math.min(rawWorldX, rawWorldZ);
      const useWorldX = Math.min(rawWorldX, minHScale * 1.32);
      const useWorldZ = Math.min(rawWorldZ, minHScale * 1.32);
      const sx = rotQuarter ? useWorldZ : useWorldX;
      const sz = rotQuarter ? useWorldX : useWorldZ;
      const maxNatH = style === 'warehouse' ? 11.2 : Math.max(8.5, tpl.h * minHScale * 1.48);
      const targetH = Math.max(4.6, Math.min(h, maxNatH));
      const sy = targetH / tpl.h;
      const actualW = natW * useWorldX;
      const actualD = natD * useWorldZ;
      const actualH = tpl.h * sy;

      addPropInstance(name, tpl, x, 0, z, ry, sx, sy, sz);
      const proxy = rayProxy(x, actualH / 2, z, actualW, actualH, actualD);
      addCollider(x, z, actualW, actualD, actualH, proxy);
      propStats.buildings++;
      addFacadeExtras(x, z, actualW, actualD, actualH, style);
    };

    const house = (x, z, w, d) => {
      const picked = pickAvailProp(['prop_house_1', 'prop_house_2', 'prop_building_brick']);
      if (!picked) {
        const h = 3.6 + R() * 2.5;
        buildingProcedural(x, z, w, d, h, 'brick');
        const roof = new THREE.CylinderGeometry(0.01, Math.SQRT1_2, 1, 4, 1);
        roof.rotateY(Math.PI / 4);
        addStatic(
          roof,
          houseRoofMats[Math.floor(R() * houseRoofMats.length)],
          x,
          h + 1.15,
          z,
          0,
          w * 1.45,
          2.3,
          d * 1.45,
        );
        addStatic(unitBox, parapetMat, x + w * 0.22, h + 1.9, z - d * 0.18, 0, 0.65, 1.5, 0.65, false);
        return;
      }
      const { name, tpl } = picked;
      const rotStep = Math.floor(R() * 4);
      const ry = rotStep * (Math.PI / 2);
      const rotQuarter = rotStep % 2 === 1;
      const natW = rotQuarter ? tpl.d : tpl.w;
      const natD = rotQuarter ? tpl.w : tpl.d;
      const baseS = Math.min(w / natW, d / natD);
      const useWorldX = baseS * (0.95 + R() * 0.1);
      const useWorldZ = baseS * (0.95 + R() * 0.1);
      const sx = rotQuarter ? useWorldZ : useWorldX;
      const sz = rotQuarter ? useWorldX : useWorldZ;
      const targetH = Math.max(4.6, Math.min(8.2, tpl.h * baseS * (0.94 + R() * 0.14)));
      const sy = targetH / tpl.h;
      const actualW = natW * useWorldX;
      const actualD = natD * useWorldZ;
      const actualH = tpl.h * sy;

      addPropInstance(name, tpl, x, 0, z, ry, sx, sy, sz);
      const proxy = rayProxy(x, actualH / 2, z, actualW, actualH, actualD);
      addCollider(x, z, actualW, actualD, actualH, proxy);
      propStats.houses++;
    };

    // ---------- кварталы и тротуары ----------
    const spans = [];
    const edges = [-HALF + 1, ...ROADS.flatMap((r) => [r - ROAD_W / 2, r + ROAD_W / 2]), HALF - 1];
    for (let i = 0; i < edges.length; i += 2) spans.push([edges[i], edges[i + 1]]);
    const layout = [
      ['industrial', 'residential', 'residential', 'park'],
      ['parking', 'downtown', 'downtown', 'gas'],
      ['residential', 'downtown', 'downtown', 'industrial'],
      ['park', 'industrial', 'parking', 'residential'],
    ];

    // широкие плиточные тротуары (3.4 м) с бордюром вокруг каждого квартала (без коллизии, чтобы не цеплять ноги)
    const buildSidewalk = (x0, x1, z0, z1) => {
      const cx = (x0 + x1) / 2,
        cz = (z0 + z1) / 2,
        w = x1 - x0,
        d = z1 - z0,
        sw = 3.4;
      addStatic(unitBox, sidewalkMat, cx, 0.07, z0 + sw / 2, 0, w, 0.14, sw, false);
      addStatic(unitBox, sidewalkMat, cx, 0.07, z1 - sw / 2, 0, w, 0.14, sw, false);
      addStatic(unitBox, sidewalkMat, x0 + sw / 2, 0.07, cz, 0, sw, 0.14, d - sw * 2, false);
      addStatic(unitBox, sidewalkMat, x1 - sw / 2, 0.07, cz, 0, sw, 0.14, d - sw * 2, false);
      // внешний каменный бортик
      addStatic(unitBox, curbMat, cx, 0.09, z0 + 0.18, 0, w, 0.18, 0.36, false);
      addStatic(unitBox, curbMat, cx, 0.09, z1 - 0.18, 0, w, 0.18, 0.36, false);
      addStatic(unitBox, curbMat, x0 + 0.18, 0.09, cz, 0, 0.36, 0.18, d, false);
      addStatic(unitBox, curbMat, x1 - 0.18, 0.09, cz, 0, 0.36, 0.18, d, false);
    };

    // ---------- декорации улиц, укрытия и объекты окружения ----------
    const lamp = (x, z, faceYaw = null) => {
      if (occupied(x, z, 1.15)) return;
      const yaw = faceYaw != null ? faceYaw : x > 0 ? -Math.PI / 2 : Math.PI / 2;
      const tpl = getPropTemplate('prop_streetlight') || getPropTemplate('prop_lantern');
      if (tpl) {
        const targetH = 6.2;
        const s = targetH / tpl.h;
        const ry = yaw - tpl.lampHead.angle;
        const bx = tpl.lampHead.baseX * s,
          bz = tpl.lampHead.baseZ * s;
        const offX = Math.cos(ry) * bx + Math.sin(ry) * bz;
        const offZ = -Math.sin(ry) * bx + Math.cos(ry) * bz;
        addPropInstance('prop_streetlight', tpl, x - offX, 0, z - offZ, ry, s, s, s);
        const reach = Math.max(0.25, tpl.lampHead.reach * s);
        const lx = x + Math.sin(yaw) * reach;
        const lz = z + Math.cos(yaw) * reach;
        const ly = targetH * tpl.lampHead.heightRatio;
        addStatic(unitBox, lampHeadMat, lx, ly - 0.06, lz, yaw, 0.26, 0.08, 0.18, false);
        addCollider(x, z, 0.36, 0.36, targetH, rayProxy(x, targetH / 2, z, 0.32, targetH, 0.32));
        lightSources.push({
          x: lx,
          y: ly - 0.22,
          z: lz,
          color: 0xffcf8c,
          intensity: 10.5,
          distance: 23,
          decay: 1.4,
          kind: 'lamp',
          on: true,
          flicker: R() < 0.32,
          t: R() * 10,
        });
        propStats.streetlights++;
        return;
      }
      propStats.fallbackProcedural++;
      addStatic(cylGeo(0.14, 0.2, 0.7, 8), darkIronMat, x, 0.35, z);
      addStatic(cylGeo(0.075, 0.1, 5.8, 8), poleMat, x, 3.1, z);
      const dx = Math.sin(yaw),
        dz = Math.cos(yaw);
      addStatic(unitBox, poleMat, x + dx * 0.45, 5.95, z + dz * 0.45, yaw, 0.1, 0.1, 1.0, false);
      addStatic(unitBox, lampHeadMat, x + dx * 0.85, 5.86, z + dz * 0.85, yaw, 0.28, 0.14, 0.55, false);
      addCollider(x, z, 0.32, 0.32, 6, rayProxy(x, 3, z, 0.28, 6, 0.28));
      lightSources.push({
        x: x + dx * 0.8,
        y: 5.5,
        z: z + dz * 0.8,
        color: 0xffcf8c,
        intensity: 10.5,
        distance: 23,
        decay: 1.4,
        kind: 'lamp',
        on: true,
        flicker: R() < 0.32,
        t: R() * 10,
      });
    };

    const parkLantern = (x, z) => {
      if (occupied(x, z, 0.5)) return;
      const tpl = getPropTemplate('prop_lantern') || getPropTemplate('prop_streetlight');
      if (tpl) {
        const targetH = 4.05;
        const s = targetH / tpl.h;
        const ry = R() * Math.PI * 2;
        addPropInstance('prop_lantern', tpl, x, 0, z, ry, s, s, s);
        addStatic(unitBox, parkLampMat, x, targetH * 0.84, z, 0, 0.22, 0.28, 0.22, false);
        addCollider(x, z, 0.38, 0.38, targetH, rayProxy(x, targetH / 2, z, 0.34, targetH, 0.34));
        lightSources.push({
          x,
          y: targetH * 0.88,
          z,
          color: 0xff7a52,
          intensity: 7.5,
          distance: 17,
          decay: 1.5,
          kind: 'lamp',
          on: true,
          flicker: R() < 0.25,
          t: R() * 10,
        });
        propStats.lanterns++;
        return;
      }
      propStats.fallbackProcedural++;
      addStatic(cylGeo(0.12, 0.18, 3.6, 8), darkIronMat, x, 1.8, z);
      addStatic(unitBox, parkLampMat, x, 3.78, z, 0, 0.42, 0.52, 0.42, false);
      addStatic(new THREE.ConeGeometry(0.36, 0.28, 6), darkIronMat, x, 4.16, z, 0, 1, 1, 1, false);
      addCollider(x, z, 0.35, 0.35, 4, rayProxy(x, 2, z, 0.32, 4, 0.32));
      lightSources.push({
        x,
        y: 3.8,
        z,
        color: 0xff7a52,
        intensity: 7.5,
        distance: 17,
        decay: 1.5,
        kind: 'lamp',
        on: true,
        flicker: R() < 0.25,
        t: R() * 10,
      });
    };

    const smoothCanopyGeo = new THREE.SphereGeometry(1, 14, 10);
    smoothCanopyGeo.userData.shared = true;

    // Универсальное размещение нормализованной 3D-модели Sketchfab по целевым габаритам (X/Y/Z) с плавным сохранением пропорций
    const placeSketchfabProp = (
      cands,
      x,
      y,
      z,
      ry,
      targetW,
      targetH,
      targetD,
      rx = 0,
      rz = 0,
      maxAspectDrift = 1.38,
    ) => {
      const picked = pickAvailProp(cands);
      if (!picked) return null;
      const { name, tpl } = picked;
      const sy = targetH / Math.max(0.05, tpl.h);
      const rawSx = targetW / Math.max(0.05, tpl.w);
      const rawSz = targetD / Math.max(0.05, tpl.d);
      const sx = Math.max(sy / maxAspectDrift, Math.min(sy * maxAspectDrift, rawSx));
      const sz = Math.max(sy / maxAspectDrift, Math.min(sy * maxAspectDrift, rawSz));
      addPropInstance(name, tpl, x, y, z, ry, sx, sy, sz, rx, rz);
      return { name, tpl, w: tpl.w * sx, h: tpl.h * sy, d: tpl.d * sz };
    };

    const tree = (x, z, withFoliage = false) => {
      if (occupied(x, z, 1.05)) return;
      const h = 4.2 + R() * 3.4;
      const treeCands = withFoliage ? ['prop_tree', 'prop_tree_dead'] : ['prop_tree_dead', 'prop_tree'];
      const placed = placeSketchfabProp(
        treeCands,
        x,
        0,
        z,
        R() * Math.PI * 2,
        h * 0.58,
        h,
        h * 0.58,
        0,
        0,
        1.25,
      );
      if (placed) {
        propStats.trees++;
        addCollider(x, z, 0.54, 0.54, h * 0.85, rayProxy(x, h * 0.42, z, 0.5, h * 0.85, 0.5));
        return;
      }
      propStats.fallbackProcedural++;
      addStatic(cylGeo(0.14, 0.32, h * 0.78, 12), bark, x, h * 0.39, z);
      for (let k = 0; k < 6; k++) {
        const len = 1.5 + R() * 1.3;
        const tilt = 0.45 + R() * 0.7,
          yaw = (k / 6) * Math.PI * 2 + R() * 0.4;
        const by = h * (0.56 + R() * 0.28);
        addStatic(
          cylGeo(0.035, 0.09, len, 8),
          bark,
          x + Math.sin(yaw) * 0.28,
          by,
          z + Math.cos(yaw) * 0.28,
          yaw,
          1,
          1,
          1,
          true,
          tilt,
          0,
        );
        if (withFoliage || R() < 0.35) {
          const lMat = bloodLeafMats[Math.floor(R() * bloodLeafMats.length)];
          const lr = 0.85 + R() * 0.65;
          addStatic(
            smoothCanopyGeo,
            lMat,
            x + Math.sin(yaw) * (0.72 + R() * 0.45),
            by + 0.52,
            z + Math.cos(yaw) * (0.72 + R() * 0.45),
            yaw,
            lr,
            lr * 0.72,
            lr,
          );
        }
      }
      addCollider(x, z, 0.52, 0.52, h, rayProxy(x, h / 2, z, 0.48, h, 0.48));
    };

    const crate = (x, z, military = false) => {
      if (occupied(x, z, 1.25)) return;
      const s = 1.05 + R() * 0.42;
      const ry = (R() - 0.5) * 0.55 + (R() < 0.5 ? Math.PI / 2 : 0);
      const placed = placeSketchfabProp(['prop_crate'], x, 0, z, ry, s * 1.12, s, s * 0.96, 0, 0, 1.35);
      if (placed) {
        propStats.crates++;
        const cw = Math.max(placed.w, placed.d) * 0.92;
        addCollider(x, z, cw, cw, placed.h, rayProxy(x, placed.h / 2, z, placed.w, placed.h, placed.d, ry));
        if (R() < 0.38) {
          const s2 = s * 0.76;
          const ry2 = ry + (R() - 0.5) * 0.45;
          const top = placeSketchfabProp(
            ['prop_crate'],
            x + (R() - 0.5) * 0.18,
            placed.h,
            z + (R() - 0.5) * 0.18,
            ry2,
            s2 * 1.1,
            s2,
            s2 * 0.95,
            0,
            0,
            1.35,
          );
          if (top) {
            propStats.crates++;
            addCollider(
              x,
              z,
              cw,
              cw,
              placed.h + top.h,
              rayProxy(x, placed.h + top.h / 2, z, top.w, top.h, top.d, ry2),
            );
          }
        }
        return;
      }
      propStats.fallbackProcedural++;
      const mat = military ? milCrateMat : crateMat;
      addStatic(capGeo(s * 0.42, s * 0.25, 12), mat, x, s * 0.46, z, ry, 1.15, 0.95, 0.95);
      addCollider(x, z, s, s, s, rayProxy(x, s / 2, z, s, s, s));
    };

    const container = (x, z, rot) => {
      const w = rot ? 6.1 : 2.5,
        d = rot ? 2.5 : 6.1;
      if (occupied(x, z, 3.2)) return false;
      const ry = rot ? Math.PI / 2 : 0;
      const placed = placeSketchfabProp(['prop_container'], x, 0, z, ry, 2.5, 2.62, 6.1, 0, 0, 1.45);
      if (placed) {
        propStats.containers++;
        const cw = rot ? placed.d : placed.w;
        const cd = rot ? placed.w : placed.d;
        let totalH = placed.h;
        const proxy1 = rayProxy(x, placed.h / 2, z, cw, placed.h, cd);
        if (R() < 0.3) {
          const top = placeSketchfabProp(
            ['prop_container'],
            x,
            placed.h,
            z,
            ry + (R() < 0.5 ? Math.PI : 0),
            2.5,
            2.62,
            6.1,
            0,
            0,
            1.45,
          );
          if (top) {
            propStats.containers++;
            totalH += top.h;
            rayProxy(x, placed.h + top.h / 2, z, cw, top.h, cd);
          }
        }
        addCollider(x, z, cw, cd, totalH, proxy1);
        return true;
      }
      propStats.fallbackProcedural++;
      const mat = containerMats[Math.floor(R() * containerMats.length)];
      box(x, 1.3, z, w, 2.6, d, mat);
      return true;
    };

    const addDumpster = (x, z, rot = false) => {
      const w = rot ? 1.38 : 2.2,
        d = rot ? 2.2 : 1.38;
      if (occupied(x, z, 1.5)) return;
      const ry = rot ? Math.PI / 2 : 0;
      const placed = placeSketchfabProp(
        ['prop_dumpster', 'prop_crate'],
        x,
        0,
        z,
        ry,
        2.15,
        1.42,
        1.35,
        0,
        0,
        1.4,
      );
      if (placed) {
        propStats.dumpsters++;
        const cw = rot ? placed.d : placed.w;
        const cd = rot ? placed.w : placed.d;
        addCollider(x, z, cw, cd, placed.h, rayProxy(x, placed.h / 2, z, cw, placed.h, cd));
        return;
      }
      propStats.fallbackProcedural++;
      addStatic(cylGeo(0.68, 0.62, 2.1, 12), dumpsterMat, x, 0.7, z, ry, 1, 1, 0.95, true, 0, Math.PI / 2);
      addCollider(x, z, w, d, 1.4, rayProxy(x, 0.7, z, w, 1.4, d));
    };

    // противотанковый стальной ёж из клёпаных двутавровых балок
    const addHedgehog = (x, z) => {
      if (occupied(x, z, 0.95)) return;
      const y = 0.68;
      for (const yaw of [0.3, 2.4, 4.5]) {
        addStatic(cylGeo(0.085, 0.085, 1.85, 8), rustSteelMat, x, y, z, yaw, 1, 1, 1, true, 0.74, 0);
      }
      addStatic(new THREE.SphereGeometry(0.18, 10, 8), darkIronMat, x, y, z, 0, 1, 1, 1, false);
      addCollider(x, z, 1.25, 1.25, 1.35, rayProxy(x, 0.68, z, 1.25, 1.35, 1.25));
    };

    // бетонный дорожный блок «Джерси» (3D-модель Sketchfab)
    const addJerseyBarrier = (x, z, alongZ = false) => {
      const w = alongZ ? 0.8 : 3.15,
        d = alongZ ? 3.15 : 0.8;
      if (occupied(x, z, 1.7)) return;
      const ry = alongZ ? Math.PI / 2 : 0;
      const placed = placeSketchfabProp(['prop_barrier'], x, 0, z, ry, 3.15, 1.06, 0.82, 0, 0, 1.45);
      if (placed) {
        propStats.barriers++;
        const cw = alongZ ? placed.d : placed.w;
        const cd = alongZ ? placed.w : placed.d;
        addCollider(x, z, cw, cd, placed.h, rayProxy(x, placed.h / 2, z, cw, placed.h, cd));
        return;
      }
      propStats.fallbackProcedural++;
      addStatic(cylGeo(0.28, 0.44, 3.1, 10), concrete, x, 0.52, z, ry, 1, 1, 1, true, 0, Math.PI / 2);
      addCollider(x, z, w, d, 1.04, rayProxy(x, 0.52, z, w, 1.04, d));
    };

    // укрепление из мешков с песком (3D-модель Sketchfab + уложенные округлые мешки в резерве)
    const addSandbagWall = (x, z, alongZ = false) => {
      const w = alongZ ? 1.05 : 3.6,
        d = alongZ ? 3.6 : 1.05;
      if (occupied(x, z, 1.9)) return;
      const ry = alongZ ? Math.PI / 2 : 0;
      const placed = placeSketchfabProp(
        ['prop_sandbags', 'prop_barrier'],
        x,
        0,
        z,
        ry,
        3.5,
        1.12,
        1.02,
        0,
        0,
        1.45,
      );
      if (placed) {
        propStats.sandbags++;
        const cw = alongZ ? placed.d : placed.w;
        const cd = alongZ ? placed.w : placed.d;
        addCollider(x, z, cw, cd, placed.h, rayProxy(x, placed.h / 2, z, cw, placed.h, cd));
        return;
      }
      propStats.fallbackProcedural++;
      for (let row = 0; row < 3; row++) {
        for (let col = -1; col <= 1; col++) {
          const off = col * 1.02 + (row % 2) * 0.25;
          const px = alongZ ? x : x + off;
          const pz = alongZ ? z + off : z;
          addStatic(
            capGeo(0.2, 0.58, 10),
            sandMat,
            px,
            0.2 + row * 0.32,
            pz,
            ry,
            1,
            0.78,
            1.15,
            true,
            0,
            Math.PI / 2,
          );
        }
      }
      addCollider(x, z, w, d, 1.05, rayProxy(x, 0.52, z, w, 1.05, d));
    };

    // светофор на углу перекрёстка
    const addTrafficLight = (x, z, faceYaw = 0) => {
      if (occupied(x, z, 0.55)) return;
      addStatic(cylGeo(0.09, 0.12, 5.4, 8), poleMat, x, 2.7, z);
      const dx = Math.sin(faceYaw),
        dz = Math.cos(faceYaw);
      addStatic(unitBox, poleMat, x + dx * 1.15, 5.15, z + dz * 1.15, faceYaw, 0.1, 0.1, 2.3, false);
      const hx = x + dx * 2.1,
        hz = z + dz * 2.1;
      addStatic(unitBox, darkIronMat, hx, 4.95, hz, faceYaw, 0.38, 1.05, 0.34, false);
      const bulb = new THREE.Mesh(boxGeo(0.24, 0.24, 0.38), redBulbMat.clone());
      bulb.position.set(hx, 5.18, hz);
      bulb.rotation.y = faceYaw;
      group.add(bulb);
      flickers.push({ obj: bulb, kind: 'traffic', t: R() * 6 });
      addCollider(x, z, 0.34, 0.34, 5.4, rayProxy(x, 2.7, z, 0.32, 5.4, 0.32));
    };

    // автобусная остановка со стеклянным павильоном и подсветкой расписания
    const addBusStop = (x, z, alongZ = false) => {
      const w = alongZ ? 1.6 : 4.2,
        d = alongZ ? 4.2 : 1.6;
      if (occupied(x, z, 2.4)) return;
      const ry = alongZ ? Math.PI / 2 : 0;
      addStatic(unitBox, darkIronMat, x, 2.35, z, ry, 4.3, 0.14, 1.75);
      addStatic(
        unitBox,
        shelterGlass,
        x + (alongZ ? -0.72 : 0),
        1.2,
        z + (alongZ ? 0 : -0.72),
        ry,
        4.1,
        2.2,
        0.08,
        false,
      );
      addStatic(
        unitBox,
        cyanPosterMat,
        x + (alongZ ? 0 : 1.95),
        1.25,
        z + (alongZ ? 1.95 : 0),
        ry,
        0.12,
        1.65,
        1.25,
        false,
      );
      addStatic(unitBox, woodDarkMat, x, 0.48, z + (alongZ ? 0 : -0.35), ry, 2.8, 0.12, 0.45, false);
      addCollider(x, z, w, d, 2.4, rayProxy(x, 1.2, z, w, 2.4, d));
    };

    // сторожевая вышка карантина с прожектором
    const addWatchtower = (x, z) => {
      if (occupied(x, z, 2.6)) return;
      for (const sx of [-1.25, 1.25])
        for (const sz of [-1.25, 1.25]) {
          addStatic(cylGeo(0.11, 0.14, 5.2, 6), woodDarkMat, x + sx, 2.6, z + sz);
        }
      addStatic(unitBox, woodDarkMat, x, 5.2, z, 0, 3.1, 0.22, 3.1);
      for (const sz of [-1.45, 1.45]) addStatic(unitBox, milCrateMat, x, 5.75, z + sz, 0, 3.1, 0.95, 0.12);
      for (const sx of [-1.45, 1.45]) addStatic(unitBox, milCrateMat, x + sx, 5.75, z, 0, 0.12, 0.95, 3.1);
      addStatic(new THREE.ConeGeometry(2.45, 1.2, 4), rustSteelMat, x, 7.35, z, Math.PI / 4);
      addStatic(unitBox, headOn, x, 6.35, z + (z > 0 ? -1.55 : 1.55), 0, 0.55, 0.38, 0.25, false);
      addCollider(x, z, 2.8, 2.8, 7.2, rayProxy(x, 3.6, z, 2.8, 7.2, 2.8));
      lightSources.push({
        x,
        y: 6.3,
        z,
        color: 0xfff0c8,
        intensity: 13,
        distance: 26,
        decay: 1.35,
        kind: 'lamp',
        on: true,
        flicker: false,
        t: 0,
      });
    };

    // токсичный разлив биоопасных отходов
    const addToxicSpill = (x, z) => {
      if (occupied(x, z, 1.4)) return;
      const rad = 1.8 + R() * 1.4;
      const poolGeo = new THREE.CircleGeometry(rad, 18);
      poolGeo.rotateX(-Math.PI / 2);
      addStatic(poolGeo, toxicPoolMat, x, 0.025, z, 0, 1, 1, 1, false);
      // поваленная биохазард-бочка у края лужи
      const bx = x + rad * 0.55;
      const bioName = getPropTemplate('prop_barrel_bio')
        ? 'prop_barrel_bio'
        : getPropTemplate('prop_barrel')
          ? 'prop_barrel'
          : null;
      const bioTpl = bioName ? getPropTemplate(bioName) : null;
      if (bioTpl) {
        const sy = 1.12 / bioTpl.h;
        const sr = 0.78 / Math.max(bioTpl.w, bioTpl.d);
        const yaw = R() * 3;
        const halfLen = 0.56;
        addPropInstance(
          bioName,
          bioTpl,
          bx + Math.cos(yaw) * halfLen,
          0.4,
          z - Math.sin(yaw) * halfLen,
          yaw,
          sr,
          sy,
          sr,
          0,
          Math.PI / 2,
        );
        propStats.bioBarrels++;
      } else {
        addStatic(
          cylGeo(0.38, 0.38, 1.1, 12),
          bioBarrelMat,
          bx,
          0.38,
          z,
          R() * 3,
          1,
          1,
          1,
          true,
          0,
          Math.PI / 2,
        );
      }
      addCollider(bx, z, 1.1, 0.8, 0.8, rayProxy(bx, 0.4, z, 1.1, 0.8, 0.8));
      lightSources.push({
        x,
        y: 0.7,
        z,
        color: 0x55ff33,
        intensity: 5.5,
        distance: 12,
        decay: 1.7,
        kind: 'lamp',
        on: true,
        flicker: false,
        t: 0,
      });
    };

    // ---------- транспорт (3D-модели Sketchfab: легковые, внедорожники, полиция с мигалками, фургоны, автобусы, сбитый вертолёт) ----------
    function addCar(x, z, rotated, variant = 'civil') {
      const isVan = variant === 'ambulance';
      const baseW = isVan ? 2.18 : 2.02;
      const baseD = isVan ? 4.95 : 4.45;
      const baseH = isVan ? 2.15 : 1.62;
      const w = rotated ? baseD : baseW,
        d = rotated ? baseW : baseD;
      if (occupied(x, z, 2.6) || plazaFree(x, z, 2.2)) return;
      const jitter = (R() - 0.5) * 0.14;
      const ry = (rotated ? Math.PI / 2 : 0) + (R() < 0.5 ? Math.PI : 0) + jitter;
      const local = (lx, ly, lz) => [
        x + Math.cos(ry) * lx + Math.sin(ry) * lz,
        ly,
        z - Math.sin(ry) * lx + Math.cos(ry) * lz,
      ];

      let cands;
      if (variant === 'police') cands = ['prop_car_police', 'prop_car_sedan', 'prop_car_suv'];
      else if (variant === 'ambulance') cands = ['prop_car_van', 'prop_car_suv', 'prop_car_sedan'];
      else
        cands =
          R() < 0.36
            ? ['prop_car_suv', 'prop_car_sedan', 'prop_car_van']
            : ['prop_car_sedan', 'prop_car_suv'];

      const placed = placeSketchfabProp(cands, x, 0, z, ry, baseW, baseH, baseD, 0, 0, 1.38);
      if (placed) {
        propStats.vehicles++;
        const cw = rotated ? placed.d : placed.w;
        const cd = rotated ? placed.w : placed.d;
        addCollider(x, z, cw, cd, placed.h, rayProxy(x, placed.h / 2, z, placed.w, placed.h, placed.d, ry));
        if (variant === 'police') {
          const barY = placed.h + 0.05;
          const [bx, , bz] = local(-0.34, barY, -0.05);
          const [rx2, , rz2] = local(0.34, barY, -0.05);
          const barGeo = capGeo(0.065, 0.24, 10);
          const barBlue = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x2266ff }));
          const barRed = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xff1e2a }));
          barBlue.position.set(bx, barY, bz);
          barBlue.rotation.set(0, ry, Math.PI / 2);
          barRed.position.set(rx2, barY, rz2);
          barRed.rotation.set(0, ry, Math.PI / 2);
          group.add(barBlue, barRed);
          const src = {
            x,
            y: barY + 0.45,
            z,
            color: 0xff2233,
            intensity: 8.5,
            distance: 19,
            decay: 1.45,
            kind: 'police',
            on: true,
          };
          lightSources.push(src);
          flickers.push({ blue: barBlue, red: barRed, src, kind: 'police', t: R() * 5 });
        }
        return;
      }

      // Округлый резервный кузов (если внешние .glb ещё не загружены)
      propStats.fallbackProcedural++;
      const body =
        variant === 'police'
          ? policeDarkMat
          : isVan
            ? ambulanceWhiteMat
            : carMats[Math.floor(R() * carMats.length)];
      addStatic(capGeo(0.52, 2.9, 14), body, x, 0.72, z, ry, 1.78, 0.72, 1, true, Math.PI / 2, 0);
      addStatic(
        capGeo(0.46, isVan ? 2.3 : 1.45, 14),
        glass,
        x,
        1.28,
        z,
        ry,
        1.56,
        isVan ? 0.92 : 0.68,
        1,
        true,
        Math.PI / 2,
        0,
      );
      for (const sx of [-0.94, 0.94])
        for (const sz of [-1.34, 1.34]) {
          const [wx, wy, wz] = local(sx, 0.38, sz);
          addStatic(cylGeo(0.38, 0.38, 0.28, 16), tire, wx, wy, wz, ry, 1, 1, 1, true, 0, Math.PI / 2);
        }
      if (variant === 'police') {
        const [bx, , bz] = local(-0.34, 1.72, -0.1);
        const [rx2, , rz2] = local(0.34, 1.72, -0.1);
        const barGeo = capGeo(0.065, 0.24, 10);
        const barBlue = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x2266ff }));
        const barRed = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xff1e2a }));
        barBlue.position.set(bx, 1.72, bz);
        barBlue.rotation.set(0, ry, Math.PI / 2);
        barRed.position.set(rx2, 1.72, rz2);
        barRed.rotation.set(0, ry, Math.PI / 2);
        group.add(barBlue, barRed);
        const src = {
          x,
          y: 2.25,
          z,
          color: 0xff2233,
          intensity: 8,
          distance: 18,
          decay: 1.5,
          kind: 'police',
          on: true,
        };
        lightSources.push(src);
        flickers.push({ blue: barBlue, red: barRed, src, kind: 'police', t: R() * 5 });
      }
      addCollider(x, z, w, d, baseH, rayProxy(x, baseH / 2, z, baseW, baseH, baseD, ry));
    }

    function addBus(x, z, rotated) {
      const w = rotated ? 9.4 : 2.68,
        d = rotated ? 2.68 : 9.4;
      if (occupied(x, z, 5.0) || plazaFree(x, z, 4.5)) return;
      const ry = (rotated ? Math.PI / 2 : 0) + (R() < 0.5 ? Math.PI : 0) + (R() - 0.5) * 0.08;
      const placed = placeSketchfabProp(
        ['prop_bus', 'prop_car_van'],
        x,
        0,
        z,
        ry,
        2.68,
        2.96,
        9.4,
        0,
        0,
        1.42,
      );
      if (placed) {
        propStats.vehicles++;
        const cw = rotated ? placed.d : placed.w;
        const cd = rotated ? placed.w : placed.d;
        addCollider(x, z, cw, cd, placed.h, rayProxy(x, placed.h / 2, z, placed.w, placed.h, placed.d, ry));
        return;
      }
      propStats.fallbackProcedural++;
      const mat = R() < 0.65 ? busYellowMat : milOliveMat;
      addStatic(capGeo(1.18, 6.8, 16), mat, x, 1.65, z, ry, 1.12, 1.02, 1, true, Math.PI / 2, 0);
      addCollider(x, z, w, d, 2.9, rayProxy(x, 1.45, z, 2.68, 2.9, 9.4, ry));
    }

    // место крушения эвакуационного вертолёта (3D-модель Sketchfab + огонь двигателя)
    function addHeliWreck(x, z) {
      if (occupied(x, z, 5.5)) return;
      const ry = 0.38;
      const placed = placeSketchfabProp(
        ['prop_helicopter'],
        x,
        -0.15,
        z,
        ry,
        3.4,
        3.1,
        9.6,
        0.1,
        -0.16,
        1.45,
      );
      if (placed) {
        propStats.vehicles++;
        addCollider(x, z, 4.4, 7.6, 2.7, rayProxy(x, 1.35, z, 3.6, 2.7, 8.2, ry));
      } else {
        propStats.fallbackProcedural++;
        addStatic(
          capGeo(1.05, 3.6, 14),
          milOliveMat,
          x,
          1.35,
          z,
          ry,
          1.08,
          0.96,
          1,
          true,
          Math.PI / 2 + 0.08,
          -0.14,
        );
        addStatic(
          cylGeo(0.24, 0.42, 4.6, 12),
          milOliveMat,
          x + 1.4,
          1.75,
          z + 3.9,
          ry,
          1,
          1,
          1,
          true,
          Math.PI / 2 - 0.06,
          0,
        );
        addCollider(x, z, 4.6, 7.2, 2.6, rayProxy(x, 1.3, z, 4.6, 2.6, 7.2));
      }
      const fireCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.58, 1.55, 12),
        new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.88, depthWrite: false }),
      );
      fireCone.position.set(x + 0.4, 2.35, z + 0.6);
      group.add(fireCone);
      const src = {
        x: x + 0.4,
        y: 3.1,
        z: z + 0.6,
        color: 0xff6a1f,
        intensity: 9.5,
        distance: 20,
        decay: 1.42,
        kind: 'fire',
        on: true,
        k: 1,
      };
      lightSources.push(src);
      flickers.push({ obj: fireCone, src, kind: 'fire', t: 1.3 });
    }

    const blocks = [];
    for (let zi = 0; zi < 4; zi++)
      for (let xi = 0; xi < 4; xi++) {
        const [x0, x1] = spans[xi],
          [z0, z1] = spans[zi];
        blocks.push({ x0, x1, z0, z1, type: layout[zi][xi], xi, zi });
      }

    // центральная площадь (старт игрока в (0,0)) — чистая для боя в радиусе 11.5 м
    const plazaFree = (x, z, r) => Math.hypot(x, z) < 11.5 + r;

    let heliPlaced = false;
    for (const b of blocks) {
      const { x0, x1, z0, z1, type } = b;
      buildSidewalk(x0, x1, z0, z1);
      const ix0 = x0 + 3.5,
        ix1 = x1 - 3.5,
        iz0 = z0 + 3.5,
        iz1 = z1 - 3.5;
      const iw = ix1 - ix0,
        id = iz1 - iz0;

      if (type === 'downtown') {
        const nx = iw > 54 ? 3 : 2,
          nz = id > 54 ? 3 : 2;
        const lw = iw / nx,
          ld = id / nz;
        for (let a = 0; a < nx; a++)
          for (let c = 0; c < nz; c++) {
            const bx = ix0 + lw * (a + 0.5),
              bz = iz0 + ld * (c + 0.5);
            if (R() < 0.12) {
              addDumpster(bx - 1.4, bz);
              crate(bx + 1.2, bz, true);
              continue;
            }
            const w = lw - 5 - R() * 4,
              d = ld - 5 - R() * 4;
            const x = bx + (R() - 0.5) * 2,
              z = bz + (R() - 0.5) * 2;
            if (plazaFree(x, z, Math.max(w, d) / 2)) continue;
            building(x, z, w, d, 9 + R() * 21, R() < 0.28 ? 'brick' : 'office');
            if (R() < 0.55) addDumpster(x + (w / 2 + 1.1) * (R() < 0.5 ? 1 : -1), z);
          }
      } else if (type === 'residential') {
        const nx = Math.max(2, Math.floor(iw / 15)),
          nz = Math.max(2, Math.floor(id / 15));
        const lw = iw / nx,
          ld = id / nz;
        for (let a = 0; a < nx; a++)
          for (let c = 0; c < nz; c++) {
            const x = ix0 + lw * (a + 0.5),
              z = iz0 + ld * (c + 0.5);
            if (R() < 0.15) {
              tree(x, z, true);
              continue;
            }
            house(
              x + (R() - 0.5) * 1.5,
              z + (R() - 0.5) * 1.5,
              Math.min(lw - 5, 7 + R() * 3),
              Math.min(ld - 5, 7 + R() * 3),
            );
            if (R() < 0.5) box(x, 0.5, z + ld / 2 - 1.2, lw - 3, 1, 0.12, fenceMat);
            if (R() < 0.4) tree(x + lw / 2 - 1.5, z - ld / 2 + 1.5, true);
          }
      } else if (type === 'industrial') {
        const ww = Math.min(26, iw * 0.5),
          wd = Math.min(18, id * 0.4);
        const wx = ix0 + ww / 2 + 2 + R() * (iw - ww - 4),
          wz = R() < 0.5 ? iz0 + wd / 2 + 2 : iz1 - wd / 2 - 2;
        building(wx, wz, ww, wd, 7.5 + R() * 3, 'warehouse');
        // заводская дымовая труба с маячком
        const chX = wx + ww / 2 + 2.2,
          chZ = wz;
        if (!occupied(chX, chZ, 1.6)) {
          addStatic(cylGeo(0.75, 1.25, 17, 12), parapetMat, chX, 8.5, chZ);
          addStatic(cylGeo(0.86, 0.86, 0.9, 12), ambulanceRedMat, chX, 15.5, chZ, 0, 1, 1, 1, false);
          addStatic(unitBox, redBulbMat, chX, 17.2, chZ, 0, 0.35, 0.35, 0.35, false);
          addCollider(chX, chZ, 2.2, 2.2, 17, rayProxy(chX, 8.5, chZ, 2.2, 17, 2.2));
        }
        for (let i = 0; i < 22; i++) {
          const rot = R() < 0.5;
          container(ix0 + 4 + R() * (iw - 8), iz0 + 4 + R() * (id - 8), rot);
        }
        for (let i = 0; i < 8; i++) crate(ix0 + 2 + R() * (iw - 4), iz0 + 2 + R() * (id - 4), R() < 0.5);
        // токсичные разливы и сторожевая вышка
        addToxicSpill(ix0 + iw * 0.3, iz0 + id * 0.52);
        addToxicSpill(ix0 + iw * 0.72, iz0 + id * 0.48);
        addWatchtower(ix1 - 4.5, iz1 - 4.5);
        box((ix0 + ix1) / 2, 1, iz0 - 1, iw * 0.68, 2, 0.1, fenceMat);
      } else if (type === 'park') {
        const g = new THREE.Mesh(new THREE.PlaneGeometry(iw, id), grassMat);
        g.rotation.x = -Math.PI / 2;
        g.position.set((ix0 + ix1) / 2, 0.02, (iz0 + iz1) / 2);
        g.receiveShadow = true;
        g.matrixAutoUpdate = false;
        g.updateMatrix();
        group.add(g);
        const cx = (ix0 + ix1) / 2,
          cz = (iz0 + iz1) / 2;
        // каменные дорожки крестом к центральному фонтану
        addStatic(unitBox, sidewalkMat, cx, 0.035, cz, 0, iw - 2, 0.04, 2.6, false);
        addStatic(unitBox, sidewalkMat, cx, 0.035, cz, 0, 2.6, 0.04, id - 2, false);
        // готический мемориальный фонтан с кровавой водой и обелиском
        addStatic(cylGeo(4.4, 4.7, 0.85, 22), concrete, cx, 0.42, cz);
        addStatic(cylGeo(3.85, 3.85, 0.12, 22), bloodWaterMat, cx, 0.8, cz, 0, 1, 1, 1, false);
        addCollider(cx, cz, 7.4, 7.4, 0.9, rayProxy(cx, 0.45, cz, 7.4, 0.9, 7.4));
        box(cx, 2.4, cz, 1.5, 3.2, 1.5, concrete);
        addStatic(new THREE.ConeGeometry(0.95, 2.6, 4), concrete, cx, 5.3, cz, Math.PI / 4);
        lightSources.push({
          x: cx,
          y: 1.8,
          z: cz,
          color: 0xff2a38,
          intensity: 7,
          distance: 16,
          decay: 1.5,
          kind: 'lamp',
          on: true,
          flicker: false,
          t: 0,
        });

        // кованая ограда парка с широкими проходами и каменными столбами на всех 4 сторонах
        const segW = (iw - 12) / 2;
        if (segW > 4) {
          for (const sz of [iz0 + 0.4, iz1 - 0.4]) {
            box(ix0 + 1 + segW / 2, 0.65, sz, segW, 1.3, 0.14, darkIronMat);
            box(ix1 - 1 - segW / 2, 0.65, sz, segW, 1.3, 0.14, darkIronMat);
            // входная арка парка
            box(cx - 3.4, 1.5, sz, 0.7, 3.0, 0.7, concrete);
            box(cx + 3.4, 1.5, sz, 0.7, 3.0, 0.7, concrete);
            addStatic(unitBox, darkIronMat, cx, 3.1, sz, 0, 7.5, 0.28, 0.35, false);
          }
        }
        // старые надгробные плиты в дальнем углу сквера
        for (let gx = 0; gx < 3; gx++)
          for (let gz = 0; gz < 2; gz++) {
            const tx = ix0 + 4.5 + gx * 2.4,
              tz = iz0 + 4.5 + gz * 2.8;
            if (!occupied(tx, tz, 0.7)) box(tx, 0.55, tz, 0.65, 1.1, 0.22, concrete);
          }

        parkLantern(cx + 6.5, cz + 6.5);
        parkLantern(cx - 6.5, cz - 6.5);
        parkLantern(cx + 6.5, cz - 6.5);
        parkLantern(cx - 6.5, cz + 6.5);
        for (let i = 0; i < 28; i++) tree(ix0 + 2.5 + R() * (iw - 5), iz0 + 2.5 + R() * (id - 5), true);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2,
            x = cx + Math.cos(a) * 9.4,
            z = cz + Math.sin(a) * 9.4;
          if (occupied(x, z, 1)) continue;
          const rot = Math.abs(Math.cos(a)) > 0.7;
          box(x, 0.45, z, rot ? 0.6 : 2.1, 0.15, rot ? 2.1 : 0.6, woodDarkMat);
          box(
            x + (rot ? 0.3 * Math.sign(Math.cos(a)) : 0),
            0.8,
            z + (rot ? 0 : 0.3 * Math.sign(Math.sin(a))),
            rot ? 0.1 : 2.1,
            0.55,
            rot ? 2.1 : 0.1,
            woodDarkMat,
            { collide: false },
          );
        }
      } else if (type === 'parking') {
        const cx = (ix0 + ix1) / 2,
          cz = (iz0 + iz1) / 2;
        if (!heliPlaced) {
          heliPlaced = true;
          addHeliWreck(cx, cz);
          addWatchtower(ix0 + 4.5, iz0 + 4.5);
          for (let k = 0; k < 5; k++) crate(cx + (R() - 0.5) * 14, cz + (R() - 0.5) * 14, true);
        }
        for (let row = 0; row < 4; row++)
          for (let i = 0; i < 8; i++) {
            if (R() < 0.46) continue;
            const x = ix0 + 4.5 + i * ((iw - 9) / 7),
              z = iz0 + 6 + row * ((id - 12) / 3);
            const pick = R();
            addCar(x, z, false, pick < 0.12 ? 'police' : pick < 0.22 ? 'ambulance' : 'civil');
          }
        addBus(ix1 - 5.5, cz, false);
        for (let i = 0; i < 6; i++) crate(ix0 + 2 + R() * (iw - 4), iz0 + 2 + R() * (id - 4));
      } else if (type === 'gas') {
        const cx = (ix0 + ix1) / 2,
          cz = (iz0 + iz1) / 2;
        const gasPlaced = placeSketchfabProp(
          ['prop_gas_station'],
          cx,
          0,
          cz - 1.5,
          0,
          19.5,
          6.2,
          13.5,
          0,
          0,
          1.45,
        );
        if (gasPlaced) {
          propStats.gasStations++;
          addCollider(
            cx,
            cz - 1.5,
            gasPlaced.w * 0.86,
            gasPlaced.d * 0.86,
            gasPlaced.h,
            rayProxy(cx, gasPlaced.h / 2, cz - 1.5, gasPlaced.w * 0.86, gasPlaced.h, gasPlaced.d * 0.86),
          );
        } else {
          addStatic(unitBox, concrete, cx, 5.2, cz, 0, 22, 0.6, 12);
          addStatic(
            unitBox,
            new THREE.MeshBasicMaterial({ color: 0xff2b22 }),
            cx,
            4.85,
            cz,
            0,
            22.15,
            0.14,
            12.15,
            false,
          );
          for (const sx of [-9, 9])
            for (const sz of [-4.5, 4.5])
              addStatic(cylGeo(0.32, 0.36, 5, 12), concrete, cx + sx, 2.5, cz + sz);
          building(cx, iz0 + 6, 16, 9, 4.6, 'office');
        }
        // высокая дорожная стела АЗС с подсветкой цен
        const px = ix0 + 2.2,
          pz = iz1 - 2.5;
        if (!occupied(px, pz, 1.2)) {
          addStatic(cylGeo(0.28, 0.34, 7.2, 12), darkIronMat, px, 3.6, pz);
          addStatic(
            unitBox,
            new THREE.MeshBasicMaterial({ color: 0xff3b28 }),
            px,
            5.8,
            pz,
            0,
            1.45,
            1.8,
            0.45,
            false,
          );
          addStatic(unitBox, amberBulbMat, px, 4.1, pz, 0, 1.35, 1.2, 0.45, false);
          addCollider(px, pz, 1.2, 0.8, 7.2, rayProxy(px, 3.6, pz, 1.2, 7.2, 0.8));
        }
        lightSources.push({
          x: cx,
          y: 4.5,
          z: cz,
          color: 0xfff1d0,
          intensity: 14,
          distance: 26,
          decay: 1.3,
          kind: 'lamp',
          on: true,
          flicker: true,
          t: 0,
        });
        addCar(cx - 5.5, iz1 - 5.5, true, 'civil');
        addCar(cx + 5.8, iz1 - 6.2, false, 'police');
        for (let i = 0; i < 7; i++) addBarrel(ix0 + 3 + R() * (iw - 6), iz1 - 3 - R() * 8);
      }
    }

    // ---------- укреплённый периметр карантинной зоны ----------
    concrete.map.repeat.set(20, 1);
    for (const s of [-1, 1]) {
      box(0, 2.75, s * (HALF + 0.5), HALF * 2 + 2, 5.5, 1.1, concrete);
      box(s * (HALF + 0.5), 2.75, 0, 1.1, 5.5, HALF * 2 + 2, concrete);
      // жёлто-чёрная предупреждающая полоса и колючий козырёк по верху стены
      addStatic(unitBox, hazardMat, 0, 1.2, s * (HALF - 0.08), 0, HALF * 2, 0.4, 0.05, false);
      addStatic(unitBox, hazardMat, s * (HALF - 0.08), 1.2, 0, 0, 0.05, 0.4, HALF * 2, false);
      addStatic(unitBox, darkIronMat, 0, 5.65, s * (HALF + 0.35), 0, HALF * 2 + 2, 0.35, 0.5, false);
      addStatic(unitBox, darkIronMat, s * (HALF + 0.35), 5.65, 0, 0, 0.5, 0.35, HALF * 2 + 2, false);
    }

    // ---------- декоративное кольцо карантинного блокпоста вокруг центральной площади ----------
    addCar(-13.5, -3.2, true, 'police');
    addCar(13.8, 3.3, true, 'ambulance');
    addJerseyBarrier(-12.5, 2.8, true);
    addJerseyBarrier(12.5, -2.8, true);
    addSandbagWall(-8.6, -11.8, false);
    addSandbagWall(8.6, 11.8, false);
    addHedgehog(-3.2, -13.2);
    addHedgehog(3.2, 13.2);
    crate(-10.5, 9.8, true);
    crate(10.5, -9.8, true);

    // светофоры на ключевых перекрёстках (включая центральный)
    for (const rx of ROADS) {
      for (const rz of ROADS) {
        addTrafficLight(rx - ROAD_W / 2 - 1.1, rz - ROAD_W / 2 - 1.1, 0);
        addTrafficLight(rx + ROAD_W / 2 + 1.1, rz + ROAD_W / 2 + 1.1, Math.PI);
      }
    }

    // автобусные остановки вдоль проспектов
    for (const rd of ROADS) {
      for (const pos of [-96, -34, 34, 96]) {
        addBusStop(pos, rd + ROAD_W / 2 + 1.8, false);
        addBusStop(rd - ROAD_W / 2 - 1.8, pos, true);
      }
    }

    // брошенные машины, патрульные авто, скорые и автобусы на дорогах
    for (let i = 0; i < 48; i++) {
      const rd = ROADS[Math.floor(R() * ROADS.length)];
      const alongZ = R() < 0.5;
      const t = (R() * 2 - 1) * (HALF - 9);
      if (Math.abs(t) < 16) continue;
      const off = rd + (R() < 0.5 ? -1 : 1) * (2 + R() * 1.2);
      const pick = R();
      const kind = pick < 0.14 ? 'police' : pick < 0.23 ? 'ambulance' : 'civil';
      if (pick > 0.92) {
        if (alongZ) addBus(off, t, false);
        else addBus(t, off, true);
      } else if (alongZ) addCar(off, t, false, kind);
      else addCar(t, off, true, kind);
    }

    // ---------- блокпосты из мешков с песком, бетонных блоков и противотанковых ежей ----------
    for (let i = 0; i < 34; i++) {
      const rd = ROADS[Math.floor(R() * ROADS.length)];
      const along = (R() * 2 - 1) * (HALF - 12);
      const alongZ = R() < 0.5;
      const x = alongZ ? rd + (R() - 0.5) * 4 : along,
        z = alongZ ? along : rd + (R() - 0.5) * 4;
      if (plazaFree(x, z, 4) || occupied(x, z, 2.5)) continue;
      if (R() < 0.48) addJerseyBarrier(x, z, !alongZ);
      else addSandbagWall(x, z, !alongZ);
      if (R() < 0.45) addHedgehog(x + (alongZ ? 2.6 : 0), z + (alongZ ? 0 : 2.6));
    }

    // ящики по городу
    for (let i = 0; i < 64; i++) {
      const x = (R() * 2 - 1) * (HALF - 4),
        z = (R() * 2 - 1) * (HALF - 4);
      if (plazaFree(x, z, 2) || onRoad(x, z, -1)) continue;
      crate(x, z, R() < 0.35);
    }

    for (let i = 0; i < 52; i++) {
      const x = (R() * 2 - 1) * (HALF - 5),
        z = (R() * 2 - 1) * (HALF - 5);
      if (plazaFree(x, z, 0)) continue;
      addBarrel(x, z);
    }

    // ---------- горящие бочки с огнём ----------
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xff7a1a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 1 });
    const fireBarrelName = getPropTemplate('prop_barrel_bio')
      ? 'prop_barrel_bio'
      : getPropTemplate('prop_barrel')
        ? 'prop_barrel'
        : null;
    const fireBarrelTpl = fireBarrelName ? getPropTemplate(fireBarrelName) : null;
    const fireBarrelMats = fireBarrelTpl
      ? fireBarrelTpl.parts.map((p) => {
          const m = p.material.clone();
          if (m.color) m.color.multiplyScalar(0.55);
          if ('emissive' in m) {
            m.emissive = new THREE.Color(0x280d03);
            m.emissiveIntensity = 0.55;
          }
          if ('roughness' in m) m.roughness = Math.max(m.roughness || 0, 0.85);
          return m;
        })
      : null;
    const firePos = [
      [8.5, 8.5],
      [-8.5, -8.5],
      [8.5, -8.5],
      [-8.5, 8.5],
      [30, -8],
      [-32, 9],
      [8, 34],
      [-9, -36],
      [40, 40],
      [-42, -44],
      [96, 8],
      [-98, -6],
      [8, 100],
      [-6, -96],
      [100, 100],
      [-100, 96],
      [96, -100],
      [-96, -98],
      [60, -30],
      [-30, 62],
    ];
    for (const [x, z] of firePos) {
      if (occupied(x, z, 0.7)) continue;
      if (fireBarrelTpl) {
        const sy = 1.04 / fireBarrelTpl.h;
        const sr = 0.84 / Math.max(fireBarrelTpl.w, fireBarrelTpl.d);
        addPropInstance(
          fireBarrelName,
          fireBarrelTpl,
          x,
          0,
          z,
          R() * Math.PI * 2,
          sr,
          sy,
          sr,
          0,
          0,
          fireBarrelMats,
          'charred',
        );
        propStats.fireBarrels++;
      } else {
        addStatic(cylGeo(0.42, 0.42, 1.02, 12), rustMat, x, 0.51, z);
      }
      addCollider(x, z, 0.84, 0.84, 1.05, rayProxy(x, 0.52, z, 0.84, 1.05, 0.84));
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.95, 8), fireMat.clone());
      f.position.set(x, 1.38, z);
      group.add(f);
      const src = {
        x,
        y: 2,
        z,
        color: 0xff7a2a,
        intensity: 6.5,
        distance: 15,
        decay: 1.55,
        kind: 'fire',
        on: true,
        k: 1,
      };
      lightSources.push(src);
      flickers.push({ obj: f, src, kind: 'fire', t: R() * 10 });
    }

    // ---------- фонари вдоль дорог ----------
    for (const rd of ROADS) {
      for (let t = -HALF + 10; t < HALF - 5; t += 26) {
        const side = (Math.round(t / 26) % 2 ? 1 : -1) * (ROAD_W / 2 + 0.9);
        if (Math.abs(t - ROADS[0]) < 8 || Math.abs(t - ROADS[1]) < 8 || Math.abs(t - ROADS[2]) < 8) continue;
        lamp(rd + side, t, side > 0 ? -Math.PI / 2 : Math.PI / 2);
        lamp(t, rd - side, -side > 0 ? Math.PI : 0);
      }
    }

    // ---------- деревья вдоль тротуаров ----------
    for (let i = 0; i < 72; i++) {
      const x = (R() * 2 - 1) * (HALF - 4),
        z = (R() * 2 - 1) * (HALF - 4);
      if (plazaFree(x, z, 1) || onRoad(x, z, 0.5)) continue;
      tree(x, z, R() < 0.45);
    }
  } // !MAP

  flushStatic();
  flushPropInstances();
  modelInfo._worldProps = { ...propStats };

  // ---------- точки появления зомби ----------
  const spawnPoints = [];
  if (!MAP) {
    for (let i = 0; i < 450 && spawnPoints.length < 220; i++) {
      const x = (R() * 2 - 1) * (HALF - 3),
        z = (R() * 2 - 1) * (HALF - 3);
      if (Math.hypot(x, z) > 16 && !occupied(x, z, 1.2)) spawnPoints.push(new THREE.Vector3(x, 0, z));
    }
  }
  const playerStart = new THREE.Vector3(0, 0, 0);

  // ---------- сетка проходимости + карта высот ----------
  const N = HALF * 2;
  const grid = new Uint8Array(N * N);
  const hgrid = new Float32Array(N * N);
  const GPAD = MAP ? 0.15 : 0.45; // отступ от препятствий в сетке поиска пути
  const markGrid = () => {
    grid.fill(0);
    hgrid.fill(0);
    for (const c of colliders) {
      if (c.dead || c.step) continue;
      // рельеф: ячейка не блокируется, а получает высоту пола (проходимость решает перепад высот)
      const pad = c.terrain ? 0 : GPAD;
      const x0 = Math.max(0, Math.floor(c.minX - pad + HALF)),
        x1 = Math.min(N - 1, Math.floor(c.maxX + pad + HALF - 1e-4));
      const z0 = Math.max(0, Math.floor(c.minZ - pad + HALF)),
        z1 = Math.min(N - 1, Math.floor(c.maxZ + pad + HALF - 1e-4));
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const i = z * N + x;
          if (!c.terrain) grid[i] = 1;
          if (c.h > hgrid[i]) hgrid[i] = c.h;
        }
    }
  };
  markGrid();

  // ---------- карта Sketchfab: достижимая зона, старт игрока, спавн зомби, бочки, свет ----------
  if (MAP) {
    const comp = new Int32Array(N * N).fill(-1);
    const q = new Int32Array(N * N);
    let best = -1,
      bestSize = 0;
    for (let s0 = 0, id = 0; s0 < N * N; s0++) {
      if (grid[s0] || comp[s0] !== -1) continue;
      let head = 0,
        tail = 0;
      q[tail++] = s0;
      comp[s0] = id;
      const ok = (c, n) => !grid[n] && comp[n] === -1 && (!TERRAIN || Math.abs(hgrid[n] - hgrid[c]) <= 0.62);
      while (head < tail) {
        const c = q[head++],
          cx = c % N,
          cz = (c / N) | 0;
        if (cx > 0 && ok(c, c - 1)) {
          comp[c - 1] = id;
          q[tail++] = c - 1;
        }
        if (cx < N - 1 && ok(c, c + 1)) {
          comp[c + 1] = id;
          q[tail++] = c + 1;
        }
        if (cz > 0 && ok(c, c - N)) {
          comp[c - N] = id;
          q[tail++] = c - N;
        }
        if (cz < N - 1 && ok(c, c + N)) {
          comp[c + N] = id;
          q[tail++] = c + N;
        }
      }
      if (tail > bestSize) {
        bestSize = tail;
        best = id;
      }
      id++;
    }
    const open = [];
    for (let c = 0; c < N * N; c++) {
      if (comp[c] !== best) continue;
      const cx = c % N,
        cz = (c / N) | 0;
      if (cx < 2 || cz < 2 || cx > N - 3 || cz > N - 3) continue;
      let clear = true;
      for (let dz = -1; dz <= 1 && clear; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const n = c + dz * N + dx;
          if (grid[n] || (TERRAIN && Math.abs(hgrid[n] - hgrid[c]) > 0.3)) {
            clear = false;
            break;
          }
        }
      if (clear) open.push(c);
    }
    const pos = (c) =>
      new THREE.Vector3(
        (c % N) + 0.5 - HALF,
        TERRAIN ? floorAt((c % N) + 0.5 - HALF, ((c / N) | 0) + 0.5 - HALF) : 0,
        ((c / N) | 0) + 0.5 - HALF,
      );
    if (open.length) {
      let bc = open[0],
        bd = Infinity;
      for (const c of open) {
        const p = pos(c);
        const d = p.x * p.x + p.z * p.z;
        if (d < bd) {
          bd = d;
          bc = c;
        }
      }
      playerStart.copy(pos(bc));
      // зомби появляются по всей достижимой зоне (не внутри закрытых зданий)
      const pool = open.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(R() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      for (const c of pool) {
        if (spawnPoints.length >= (TERRAIN ? 700 : 260)) break;
        const p = pos(c);
        if (p.distanceTo(playerStart) > 10) spawnPoints.push(p);
      }
      if (!spawnPoints.length) for (const c of pool.slice(0, 60)) spawnPoints.push(pos(c));
      // взрывные бочки и горящие бочки-костры вдоль улиц
      let nb = 0,
        nf = 0;
      const fireMatM = new THREE.MeshBasicMaterial({
        color: 0xff7a1a,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const charMat = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 1, metalness: 0.2 });
      const barrelTarget = Math.min(
        TERRAIN ? 34 : 18,
        Math.max(8, Math.round(bestSize / (TERRAIN ? 180 : 450))),
      );
      for (const c of pool) {
        const p = pos(c);
        if (p.distanceTo(playerStart) < 7) continue;
        if (nb < barrelTarget) {
          addBarrel(p.x, p.z, p.y);
          nb++;
          continue;
        }
        if (nf < 8) {
          if (occupied(p.x, p.z, 0.8)) continue;
          addStatic(cylGeo(0.42, 0.42, 1.02, 12), charMat, p.x, p.y + 0.51, p.z);
          addCollider(p.x, p.z, 0.84, 0.84, p.y + 1.05, rayProxy(p.x, p.y + 0.52, p.z, 0.84, 1.05, 0.84));
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.95, 8), fireMatM.clone());
          f.position.set(p.x, p.y + 1.38, p.z);
          group.add(f);
          const src = {
            x: p.x,
            y: p.y + 2,
            z: p.z,
            color: 0xff7a2a,
            intensity: 6.5,
            distance: 15,
            decay: 1.55,
            kind: 'fire',
            on: true,
            k: 1,
          };
          lightSources.push(src);
          flickers.push({ obj: f, src, kind: 'fire', t: R() * 10 });
          nf++;
          continue;
        }
        break;
      }
      // тёплые уличные огни (динамический пул света берёт ближайшие к камере)
      const LB = TERRAIN ? 26 : 20,
        seen = new Set();
      for (const c of open) {
        const p = pos(c);
        const key = Math.floor((p.x + HALF) / LB) + ':' + Math.floor((p.z + HALF) / LB);
        if (seen.has(key)) continue;
        seen.add(key);
        lightSources.push({
          x: p.x,
          y: p.y + 4.2,
          z: p.z,
          color: R() < 0.25 ? 0xff5040 : 0xffc27a,
          intensity: 4.6,
          distance: 22,
          decay: 1.6,
          kind: 'lamp',
          on: true,
          flicker: R() < 0.3,
          t: R() * 10,
        });
      }
      flushStatic();
      markGrid();
      // убрать точки появления, занятые бочками
      for (let i = spawnPoints.length - 1; i >= 0; i--)
        if (occupied(spawnPoints[i].x, spawnPoints[i].z, 0.55)) spawnPoints.splice(i, 1);
    }
    if (mapStats) {
      mapStats.reachable = bestSize;
      mapStats.spawnPoints = spawnPoints.length;
      mapStats.start = [+playerStart.x.toFixed(1), +playerStart.z.toFixed(1)];
    }
  }

  // ---------- пространственный индекс коллайдеров ----------
  const CN = Math.ceil((HALF * 2 + 4) / CELL);
  const cells = Array.from({ length: CN * CN }, () => []);
  const cellOf = (v) => Math.max(0, Math.min(CN - 1, Math.floor((v + HALF + 2) / CELL)));
  for (const c of colliders) {
    const x0 = cellOf(c.minX - 1),
      x1 = cellOf(c.maxX + 1),
      z0 = cellOf(c.minZ - 1),
      z1 = cellOf(c.maxZ + 1);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * CN + x].push(c);
  }
  const near = (x, z) => cells[cellOf(z) * CN + cellOf(x)];

  // пространственный индекс лучей-прокси
  const rCells = Array.from({ length: CN * CN }, () => []);
  for (const m of rayMeshes) {
    if (m.userData.rayNoGrid) continue;
    const p = m.position;
    const x0 = cellOf(p.x - m.scale.x),
      x1 = cellOf(p.x + m.scale.x);
    const z0 = cellOf(p.z - m.scale.z),
      z1 = cellOf(p.z + m.scale.z);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) rCells[z * CN + x].push(m);
  }
  function rayHits(ray, out) {
    out.length = 0;
    const o = ray.ray.origin,
      d = ray.ray.direction;
    const far = ray.far != null ? ray.far : HALF * 2;
    const stepX = d.x >= 0 ? 1 : -1,
      stepZ = d.z >= 0 ? 1 : -1;
    const tdx = d.x !== 0 ? CELL / Math.abs(d.x) : Infinity;
    const tdz = d.z !== 0 ? CELL / Math.abs(d.z) : Infinity;
    const edge = (c, step) => (c + (step > 0 ? 1 : 0)) * CELL - HALF - 2;
    let cx = cellOf(o.x),
      cz = cellOf(o.z);
    let tx = d.x !== 0 ? (edge(cx, stepX) - o.x) / d.x : Infinity;
    let tz = d.z !== 0 ? (edge(cz, stepZ) - o.z) / d.z : Infinity;
    let t = 0,
      last = -1;
    for (let guard = 0; guard < 900; guard++) {
      if (t > far) break;
      const key = cz * CN + cx;
      if (key !== last) {
        last = key;
        for (const m of rCells[key]) out.push(m);
      }
      if (tx < tz) {
        t = tx;
        tx += tdx;
        cx = Math.max(0, Math.min(CN - 1, cx + stepX));
      } else {
        t = tz;
        tz += tdz;
        cz = Math.max(0, Math.min(CN - 1, cz + stepZ));
      }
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
      scene.add(l);
      pool.push(l);
    }
  };
  setDynLights(opts.dynLights ? (opts.lightCount ?? 6) : 0);
  let assignT = 0;
  const assigned = [];
  const _cam = new THREE.Vector3();
  const moonRight = new THREE.Vector3(-moonPos.z, 0, moonPos.x).normalize();

  let time = 0;
  function update(dt, camPos) {
    time += dt;
    // пульсация короны Кровавой Луны и дрейф ночных туч по диску
    const pulse = 1 + Math.sin(time * 1.15) * 0.045 + Math.sin(time * 2.7) * 0.02;
    innerHalo.scale.set(108 * pulse, 108 * pulse, 1);
    outerHalo.scale.set(250 * (0.98 + pulse * 0.03), 250 * (0.98 + pulse * 0.03), 1);
    for (const mc of moonClouds) {
      const s = Math.sin(time * mc.speed + mc.phase) * 34;
      mc.sprite.position.set(
        moonPos.x * 0.94 + moonRight.x * s,
        moonPos.y * 0.94 + mc.yOff,
        moonPos.z * 0.94 + moonRight.z * s,
      );
    }

    for (const f of flickers) {
      f.t += dt;
      if (f.kind === 'fire') {
        const k = 0.82 + Math.sin(f.t * 13) * 0.1 + Math.sin(f.t * 7.3) * 0.1 + Math.random() * 0.08;
        f.obj.scale.set(1, k * 1.15, 1);
        f.obj.material.color.setHSL(0.055 + Math.random() * 0.03, 1, 0.55);
        f.src.k = k;
      } else if (f.kind === 'neon') {
        const on = Math.sin(f.t * 1.7) > -0.94 || Math.random() < 0.5;
        f.obj.material.color.setHex(on ? f.base : f.off);
      } else if (f.kind === 'police') {
        const redPhase = Math.sin(f.t * 11) > 0;
        f.red.material.color.setHex(redPhase ? 0xff1e2a : 0x2a060a);
        f.blue.material.color.setHex(redPhase ? 0x081633 : 0x2277ff);
        f.src.color = redPhase ? 0xff2233 : 0x2266ff;
      } else if (f.kind === 'traffic') {
        const on = Math.sin(f.t * 3.4) > 0;
        f.obj.material.color.setHex(on ? 0xffaa18 : 0x441208);
      }
    }
    for (const s of lightSources)
      if (s.kind === 'lamp' && s.flicker) {
        s.t += dt;
        s.on = Math.sin(s.t * 3) > -0.85 || Math.random() < 0.3;
      }

    if (camPos) {
      skyGroup.position.set(camPos.x, 0, camPos.z);
      moonLight.target.position.set(camPos.x, 0, camPos.z);
      moonLight.position.set(camPos.x + MOON_OFFSET.x, MOON_OFFSET.y, camPos.z + MOON_OFFSET.z);
      moonLight.target.updateMatrixWorld();
    }
    if (!pool.length) return;
    if (camPos) _cam.copy(camPos);
    assignT -= dt;
    if (assignT <= 0) {
      assignT = 0.2;
      for (const s of lightSources) s.d = (s.x - _cam.x) ** 2 + (s.z - _cam.z) ** 2;
      const sorted = lightSources.slice().sort((a, b) => a.d - b.d);
      assigned.length = 0;
      for (let i = 0; i < pool.length && i < sorted.length; i++) assigned.push(sorted[i]);
    }
    const fadeFar = 58,
      fadeNear = 36;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i],
        s = assigned[i];
      if (!s) {
        l.intensity = 0;
        continue;
      }
      const d = Math.sqrt((s.x - _cam.x) ** 2 + (s.z - _cam.z) ** 2);
      const fade = Math.max(0, Math.min(1, (fadeFar - d) / (fadeFar - fadeNear)));
      l.position.set(s.x, s.y, s.z);
      l.color.setHex(s.color);
      l.distance = s.distance;
      l.decay = s.decay;
      let inten = s.intensity;
      if (s.kind === 'fire') inten = 5.5 * (s.k || 1) + Math.random();
      else if (s.kind === 'police') inten = 7.5;
      else if (!s.on) inten = 0.5;
      l.intensity = inten * fade;
    }
  }

  return {
    group,
    skyGroup,
    colliders,
    rayMeshes,
    barrels,
    spawnPoints,
    playerStart,
    isMap: MAP,
    terrain: TERRAIN,
    floorAt,
    mapStats,
    grid,
    hgrid,
    N,
    markGrid,
    near,
    rayHits,
    update,
    setDynLights,
    moonLight,
    hemi,
    ambient,
    ground,
    propStats,
  };
}
