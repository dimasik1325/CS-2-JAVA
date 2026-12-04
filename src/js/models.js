// Процедурные 3D-модели (зомби, оружие, пикапы) + загрузка пользовательских .glb моделей
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const geoCache = new Map();
export function boxGeo(w, h, d) {
  const k = `b${w}_${h}_${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
export function cylGeo(rt, rb, h, seg = 12) {
  const k = `c${rt}_${rb}_${h}_${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
}
function sphGeo(r, seg = 12) {
  const k = `s${r}_${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)));
  return geoCache.get(k);
}
export function capGeo(r, len, seg = 10) {
  const k = `cap${r}_${len}_${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, seg));
  return geoCache.get(k);
}
const mat = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...opts });

function part(geo, material, x, y, z, parent) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ======================= ЗОМБИ =======================
export function buildZombie(def) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // всё тело (для анимации смерти)
  root.add(body);
  const skin = mat(def.skin);
  const cloth = mat(def.cloth);
  const pants = mat(def.pants ?? 0x2d3340);
  const blood = mat(0x5a0a0a, { roughness: 0.4 });
  const eye = new THREE.MeshBasicMaterial({ color: def.eyes ?? 0xffdd33 });
  const mats = [skin, cloth, pants, blood];
  const parts = {};
  const hit = [];
  const tag = (m, p) => {
    m.userData.part = p;
    hit.push(m);
    return m;
  };
  const s = def.build || {};
  const W = s.w ?? 1,
    H = s.h ?? 1;

  if (def.id === 'crawler') {
    // ползун — туловище горизонтально
    const torso = tag(part(boxGeo(0.46, 0.26, 0.7), cloth, 0, 0.32, 0.05, body), 'body');
    parts.torso = torso;
    const headG = new THREE.Group();
    headG.position.set(0, 0.42, 0.52);
    body.add(headG);
    tag(part(boxGeo(0.3, 0.3, 0.3), skin, 0, 0, 0.05, headG), 'head');
    part(boxGeo(0.06, 0.04, 0.02), eye, -0.07, 0.03, 0.21, headG);
    part(boxGeo(0.06, 0.04, 0.02), eye, 0.07, 0.03, 0.21, headG);
    parts.head = headG;
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.28, 0.4, 0.3);
      body.add(arm);
      tag(part(boxGeo(0.12, 0.12, 0.6), skin, 0, -0.1, 0.25, arm), 'body');
      parts[sx < 0 ? 'armL' : 'armR'] = arm;
      const leg = new THREE.Group();
      leg.position.set(sx * 0.12, 0.3, -0.3);
      body.add(leg);
      tag(part(boxGeo(0.15, 0.15, 0.55), pants, 0, -0.12, -0.25, leg), 'body');
      parts[sx < 0 ? 'legL' : 'legR'] = leg;
    }
    part(boxGeo(0.2, 0.05, 0.2), blood, 0.1, 0.46, 0.0, body);
    return { root, body, parts, hit, mats, height: 0.6 };
  }

  const legH = 0.85 * H,
    torsoH = 0.7 * H,
    hipY = legH;
  // ноги
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.13 * W, hipY, 0);
    body.add(leg);
    tag(part(boxGeo(0.19 * W, legH, 0.21 * W), pants, 0, -legH / 2, 0, leg), 'body');
    part(boxGeo(0.2 * W, 0.08, 0.3 * W), mat(0x1a1a1a), 0, -legH + 0.04, 0.04, leg);
    parts[sx < 0 ? 'legL' : 'legR'] = leg;
  }
  // торс
  const torsoG = new THREE.Group();
  torsoG.position.y = hipY;
  body.add(torsoG);
  parts.torso = torsoG;
  const belly = def.id === 'bloater';
  if (belly) {
    const b = tag(
      part(
        sphGeo(0.48 * W, 14),
        mat(0x7c8f3a, { emissive: 0x2a3a00, emissiveIntensity: 0.6 }),
        0,
        torsoH * 0.45,
        0.08,
        torsoG,
      ),
      'body',
    );
    b.scale.set(1, 1.05, 0.95);
    mats.push(b.material);
    for (let i = 0; i < 6; i++) {
      const p = part(
        sphGeo(0.07, 8),
        mat(0xa8d040, { emissive: 0x88ff00, emissiveIntensity: 0.8 }),
        (Math.random() - 0.5) * 0.6,
        torsoH * 0.45 + (Math.random() - 0.5) * 0.5,
        0.45,
        torsoG,
      );
      mats.push(p.material);
    }
  } else {
    tag(part(boxGeo(0.52 * W, torsoH, 0.3 * W), cloth, 0, torsoH / 2, 0, torsoG), 'body');
    // кровавые пятна / рваная одежда
    for (let i = 0; i < 3; i++) {
      part(
        boxGeo(0.12 + Math.random() * 0.12, 0.1 + Math.random() * 0.12, 0.02),
        blood,
        (Math.random() - 0.5) * 0.35 * W,
        torsoH * (0.2 + Math.random() * 0.7),
        0.16 * W,
        torsoG,
      );
    }
  }
  if (def.id === 'armored') {
    const vest = mat(0x2f3a2a, { roughness: 0.6, metalness: 0.3 });
    mats.push(vest);
    part(boxGeo(0.58 * W, torsoH * 0.75, 0.38 * W), vest, 0, torsoH * 0.55, 0, torsoG);
    for (const sx of [-1, 1])
      part(boxGeo(0.12, 0.1, 0.05), mat(0x3b4733), sx * 0.15, torsoH * 0.45, 0.2 * W, torsoG);
  }
  if (def.id === 'boss') {
    const spike = mat(0xd9d2c0, { roughness: 0.5 });
    mats.push(spike);
    for (let i = 0; i < 7; i++) {
      const c = part(
        cylGeo(0, 0.06, 0.35, 6),
        spike,
        (i - 3) * 0.12,
        torsoH * (0.55 + Math.abs(i - 3) * -0.05),
        -0.18,
        torsoG,
      );
      c.rotation.x = -0.9;
    }
    const glow = part(
      sphGeo(0.12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff2200 }),
      0,
      torsoH * 0.6,
      0.17,
      torsoG,
    );
    glow.scale.z = 0.4;
  }
  if (def.id === 'toxic') {
    const tank = part(
      cylGeo(0.12, 0.12, 0.45, 10),
      mat(0x4caf50, { emissive: 0x1b5e20, emissiveIntensity: 1 }),
      0,
      torsoH * 0.55,
      -0.24 * W,
      torsoG,
    );
    mats.push(tank.material);
  }
  // голова
  const headG = new THREE.Group();
  headG.position.y = torsoH;
  torsoG.add(headG);
  parts.head = headG;
  const hs = def.headScale ?? 1;
  const head = tag(part(boxGeo(0.32 * hs, 0.34 * hs, 0.32 * hs), skin, 0, 0.2 * hs, 0, headG), 'head');
  part(boxGeo(0.07 * hs, 0.045 * hs, 0.02), eye, -0.075 * hs, 0.24 * hs, 0.165 * hs, headG);
  part(boxGeo(0.07 * hs, 0.045 * hs, 0.02), eye, 0.075 * hs, 0.24 * hs, 0.165 * hs, headG);
  part(boxGeo(0.16 * hs, 0.05 * hs, 0.02), blood, 0, 0.1 * hs, 0.165 * hs, headG); // рот
  if (def.id === 'armored') {
    const helm = mat(0x39432f, { roughness: 0.5, metalness: 0.4 });
    mats.push(helm);
    part(boxGeo(0.38, 0.14, 0.38), helm, 0, 0.38, 0, headG).userData.part = 'helmet';
  }
  if (def.id === 'spitter') {
    part(boxGeo(0.2, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: 0x9cff3a }), 0, 0.1, 0.18, headG);
  }
  if (def.id === 'screamer') {
    head.scale.set(0.9, 1.25, 0.9);
    part(boxGeo(0.14, 0.16, 0.03), new THREE.MeshBasicMaterial({ color: 0x110000 }), 0, 0.08, 0.17, headG);
  }
  // руки
  const armLen = (def.armLen ?? 0.72) * H;
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(sx * (0.33 * W + (belly ? 0.12 : 0)), torsoH * 0.92, 0);
    torsoG.add(arm);
    tag(part(boxGeo(0.14 * W, armLen, 0.14 * W), skin, 0, -armLen / 2, 0, arm), 'body');
    part(boxGeo(0.16 * W, armLen * 0.4, 0.16 * W), cloth, 0, -armLen * 0.18, 0, arm);
    if (def.id === 'boss' || def.id === 'brute') {
      part(boxGeo(0.22 * W, 0.2, 0.22 * W), skin, 0, -armLen, 0.02, arm); // кулаки
    }
    parts[sx < 0 ? 'armL' : 'armR'] = arm;
  }
  return { root, body, parts, hit, mats, height: hipY + torsoH + 0.38 * hs };
}

// ======================= ОРУЖИЕ (вид от первого лица) =======================
export function buildWeapon(w) {
  const g = new THREE.Group();
  const metal = mat(w.color ?? 0x2b2d31, { roughness: 0.45, metalness: 0.6 });
  const dark = mat(0x151619, { roughness: 0.5, metalness: 0.5 });
  const wood = mat(0x7a4a26, { roughness: 0.75 });
  const grip = mat(0x1c1c1c, { roughness: 0.9 });
  const muzzle = new THREE.Object3D();
  g.add(muzzle);
  const P = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    g.add(mesh);
    return mesh;
  };
  const barrel = (r, len, z, y = 0, m = dark, x = 0) => P(cylGeo(r, r, len, 10), m, x, y, z, Math.PI / 2);
  let spinner = null;

  switch (w.id) {
    case 'knife':
      P(boxGeo(0.035, 0.03, 0.13), grip, 0, 0, 0.05);
      P(boxGeo(0.07, 0.035, 0.015), dark, 0, 0, -0.02);
      P(boxGeo(0.012, 0.045, 0.24), metal, 0, 0.005, -0.15);
      break;
    case 'bat': {
      P(cylGeo(0.022, 0.022, 0.25, 8), grip, 0, 0, 0.1, Math.PI / 2);
      P(cylGeo(0.055, 0.025, 0.6, 10), wood, 0, 0, -0.3, Math.PI / 2);
      const nail = mat(0x999999, { metalness: 0.8, roughness: 0.3 });
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2,
          z = -0.35 - Math.random() * 0.22;
        P(
          cylGeo(0.004, 0.004, 0.14, 4),
          nail,
          Math.cos(a) * 0.05,
          Math.sin(a) * 0.05,
          z,
          0,
          0,
          a + Math.PI / 2,
        );
      }
      break;
    }
    case 'machete':
      P(boxGeo(0.035, 0.035, 0.15), grip, 0, 0, 0.06);
      P(boxGeo(0.012, 0.075, 0.5), metal, 0, 0.012, -0.27);
      break;
    case 'axe':
      P(boxGeo(0.035, 0.035, 0.75), wood, 0, 0, -0.2);
      P(boxGeo(0.02, 0.16, 0.12), metal, 0, 0.06, -0.52);
      P(boxGeo(0.03, 0.05, 0.06), dark, 0, -0.04, -0.52);
      break;
    case 'katana':
      P(boxGeo(0.032, 0.032, 0.22), mat(0x220c0c), 0, 0, 0.08);
      P(
        cylGeo(0.05, 0.05, 0.012, 12),
        mat(0xb08d3c, { metalness: 0.8, roughness: 0.3 }),
        0,
        0,
        -0.04,
        Math.PI / 2,
      );
      P(boxGeo(0.01, 0.035, 0.75), metal, 0, 0.005, -0.42);
      break;
    case 'glock':
    case 'deagle': {
      const k = w.id === 'deagle' ? 1.25 : 1;
      P(boxGeo(0.045 * k, 0.05 * k, 0.2 * k), metal, 0, 0.03 * k, -0.05 * k);
      P(boxGeo(0.042 * k, 0.12 * k, 0.055 * k), grip, 0, -0.05 * k, 0.03 * k, 0.25);
      P(boxGeo(0.01, 0.015, 0.01), dark, 0, 0.065 * k, -0.13 * k);
      muzzle.position.set(0, 0.03 * k, -0.17 * k);
      break;
    }
    case 'revolver':
      barrel(0.014, 0.2, -0.15, 0.04, metal);
      P(cylGeo(0.035, 0.035, 0.06, 8), metal, 0, 0.03, -0.03, Math.PI / 2);
      P(boxGeo(0.035, 0.05, 0.08), metal, 0, 0.035, 0.03);
      P(boxGeo(0.035, 0.11, 0.05), wood, 0, -0.04, 0.06, 0.35);
      muzzle.position.set(0, 0.04, -0.26);
      break;
    case 'uzi':
      P(boxGeo(0.06, 0.08, 0.24), metal, 0, 0.02, -0.05);
      P(boxGeo(0.04, 0.16, 0.045), grip, 0, -0.08, -0.02);
      barrel(0.012, 0.06, -0.2, 0.03);
      muzzle.position.set(0, 0.03, -0.23);
      break;
    case 'mp5':
      P(boxGeo(0.055, 0.08, 0.32), metal, 0, 0.02, -0.06);
      P(boxGeo(0.035, 0.14, 0.045), dark, 0, -0.08, -0.08, -0.25);
      P(boxGeo(0.04, 0.1, 0.045), grip, 0, -0.06, 0.06, 0.3);
      P(boxGeo(0.03, 0.06, 0.2), dark, 0, 0.0, 0.18);
      barrel(0.016, 0.12, -0.27, 0.025);
      muzzle.position.set(0, 0.025, -0.33);
      break;
    case 'p90':
      P(boxGeo(0.065, 0.1, 0.45), metal, 0, 0.0, -0.05);
      P(boxGeo(0.05, 0.03, 0.3), mat(0x28231e), 0, 0.065, -0.08);
      barrel(0.012, 0.06, -0.3, 0.01);
      muzzle.position.set(0, 0.01, -0.33);
      break;
    case 'pump':
    case 'dbarrel':
    case 'aa12': {
      const dbl = w.id === 'dbarrel';
      if (dbl) {
        barrel(0.02, 0.62, -0.32, 0.03, dark, -0.021);
        barrel(0.02, 0.62, -0.32, 0.03, dark, 0.021);
      } else barrel(0.022, 0.6, -0.3, 0.04);
      if (w.id === 'pump') P(cylGeo(0.03, 0.03, 0.18, 10), wood, 0, 0.0, -0.32, Math.PI / 2);
      if (w.id === 'aa12') {
        P(boxGeo(0.07, 0.12, 0.42), metal, 0, 0.01, -0.12);
        P(boxGeo(0.06, 0.16, 0.12), dark, 0, -0.12, -0.08);
      } else P(boxGeo(0.06, 0.07, 0.18), dbl ? wood : metal, 0, 0.02, 0.02);
      P(boxGeo(0.05, 0.09, 0.3), w.id === 'aa12' ? dark : wood, 0, -0.03, 0.22, 0.12);
      muzzle.position.set(0, 0.04, -0.62);
      break;
    }
    case 'ak47':
    case 'm4a1': {
      const ak = w.id === 'ak47';
      P(boxGeo(0.06, 0.09, 0.42), ak ? dark : metal, 0, 0.02, -0.06);
      barrel(0.013, 0.32, -0.42, 0.04);
      P(boxGeo(0.055, 0.06, 0.2), ak ? wood : dark, 0, 0.0, -0.3);
      const m = P(boxGeo(0.04, 0.18, 0.07), ak ? mat(0x8a5a2b) : dark, 0, -0.1, -0.08, ak ? -0.35 : -0.12);
      m.position.z = -0.1;
      P(boxGeo(0.04, 0.12, 0.05), grip, 0, -0.08, 0.08, 0.3);
      P(boxGeo(0.05, 0.08, 0.26), ak ? wood : dark, 0, -0.01, 0.28);
      if (!ak) {
        P(boxGeo(0.04, 0.05, 0.08), dark, 0, 0.09, -0.04);
        P(boxGeo(0.03, 0.03, 0.005), new THREE.MeshBasicMaterial({ color: 0xff3333 }), 0, 0.1, -0.08);
      }
      muzzle.position.set(0, 0.04, -0.6);
      break;
    }
    case 'awp':
      P(boxGeo(0.07, 0.1, 0.5), metal, 0, 0.0, -0.05);
      barrel(0.015, 0.55, -0.55, 0.03);
      P(cylGeo(0.035, 0.035, 0.32, 12), dark, 0, 0.11, -0.08, Math.PI / 2);
      P(boxGeo(0.06, 0.12, 0.3), metal, 0, -0.03, 0.3);
      P(boxGeo(0.04, 0.1, 0.06), dark, 0, -0.1, -0.02);
      muzzle.position.set(0, 0.03, -0.83);
      break;
    case 'minigun': {
      P(boxGeo(0.16, 0.16, 0.3), metal, 0, -0.02, 0.05);
      P(boxGeo(0.04, 0.12, 0.05), grip, 0, 0.14, 0.02);
      spinner = new THREE.Group();
      spinner.position.z = -0.25;
      g.add(spinner);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const b = new THREE.Mesh(cylGeo(0.014, 0.014, 0.6, 8), dark);
        b.rotation.x = Math.PI / 2;
        b.position.set(Math.cos(a) * 0.045, Math.sin(a) * 0.045, -0.2);
        spinner.add(b);
      }
      const ring = new THREE.Mesh(cylGeo(0.07, 0.07, 0.03, 12), metal);
      ring.rotation.x = Math.PI / 2;
      ring.position.z = -0.4;
      spinner.add(ring);
      P(cylGeo(0.06, 0.06, 0.2, 12), dark, 0.1, -0.1, 0.1, Math.PI / 2);
      muzzle.position.set(0, 0, -0.78);
      break;
    }
    case 'rpg':
      P(cylGeo(0.045, 0.045, 0.9, 12), metal, 0, 0.04, 0.0, Math.PI / 2);
      P(cylGeo(0.0, 0.07, 0.18, 12), mat(0x5d6b3a), 0, 0.04, -0.54, -Math.PI / 2);
      P(cylGeo(0.07, 0.04, 0.08, 12), mat(0x5d6b3a), 0, 0.04, -0.41, Math.PI / 2);
      P(boxGeo(0.035, 0.12, 0.05), grip, 0, -0.06, -0.05, 0.2);
      P(boxGeo(0.035, 0.12, 0.05), grip, 0, -0.06, 0.15, 0.2);
      P(cylGeo(0.06, 0.05, 0.12, 12), dark, 0, 0.04, 0.5, Math.PI / 2);
      muzzle.position.set(0, 0.04, -0.6);
      break;
    case 'flamethrower':
      P(
        cylGeo(0.07, 0.07, 0.35, 14),
        mat(0xb03a1f, { metalness: 0.4, roughness: 0.4 }),
        0,
        -0.04,
        0.05,
        Math.PI / 2,
      );
      P(cylGeo(0.02, 0.025, 0.45, 10), dark, 0, 0.05, -0.3, Math.PI / 2);
      P(boxGeo(0.04, 0.12, 0.05), grip, 0, -0.03, -0.18, 0.2);
      P(sphGeo(0.012, 6), new THREE.MeshBasicMaterial({ color: 0x66aaff }), 0, 0.03, -0.53);
      muzzle.position.set(0, 0.05, -0.55);
      break;
    case 'snowball':
      P(
        sphGeo(0.07, 12),
        mat(0xf4f8ff, { roughness: 0.9, metalness: 0, emissive: 0x223344, emissiveIntensity: 0.15 }),
        0,
        0,
        -0.05,
      );
      P(sphGeo(0.072, 6), mat(0xe8f0ff, { roughness: 1, metalness: 0 }), 0, 0, -0.05);
      muzzle.position.set(0, 0, -0.18);
      break;
    case 'm2':
      // тяжёлый пулемёт .50: ствол + щит + короб + сошник
      P(cylGeo(0.06, 0.06, 0.9, 14), dark, 0, 0.02, -0.45, Math.PI / 2);
      P(cylGeo(0.075, 0.075, 0.3, 14), metal, 0, -0.02, 0.05, Math.PI / 2);
      P(boxGeo(0.16, 0.2, 0.12), mat(0x3a3a30, { roughness: 0.6, metalness: 0.5 }), 0, -0.06, 0.12);
      P(boxGeo(0.28, 0.05, 0.14), metal, 0, -0.16, 0.12);
      P(cylGeo(0.018, 0.018, 0.5, 8), grip, 0, -0.18, 0.2, Math.PI / 2);
      muzzle.position.set(0, 0.02, -0.95);
      break;
    default: {
      // Реалистичный многоэлементный запасной корпус по классу оружия (никаких «серых кирпичей»)
      if (w.cat === 'melee') {
        P(cylGeo(0.017, 0.02, 0.42, 12), wood, 0, 0, -0.08, Math.PI / 2);
        P(capGeo(0.028, 0.12, 12), metal, 0, 0.02, -0.34, 0, 0, Math.PI / 2);
        muzzle.position.set(0, 0, -0.4);
      } else if (w.cat === 'pistol') {
        P(capGeo(0.02, 0.16, 12), metal, 0, 0.032, -0.05, Math.PI / 2);
        barrel(0.01, 0.18, -0.07, 0.036, dark);
        P(capGeo(0.018, 0.09, 10), grip, 0, -0.045, 0.03, 0.28);
        muzzle.position.set(0, 0.036, -0.18);
      } else if (w.cat === 'smg') {
        P(capGeo(0.026, 0.26, 12), metal, 0, 0.022, -0.06, Math.PI / 2);
        barrel(0.012, 0.18, -0.24, 0.026, dark);
        P(capGeo(0.015, 0.13, 10), dark, 0, -0.085, -0.06, -0.16);
        P(capGeo(0.017, 0.085, 10), grip, 0, -0.06, 0.06, 0.26);
        muzzle.position.set(0, 0.026, -0.35);
      } else if (w.cat === 'shotgun') {
        barrel(0.019, 0.58, -0.28, 0.038, dark);
        barrel(0.016, 0.42, -0.22, 0.012, metal);
        P(cylGeo(0.027, 0.027, 0.18, 12), wood, 0, 0.01, -0.28, Math.PI / 2);
        P(capGeo(0.026, 0.18, 12), metal, 0, 0.024, 0.02, Math.PI / 2);
        P(capGeo(0.022, 0.22, 10), wood, 0, -0.022, 0.22, Math.PI / 2 + 0.14);
        muzzle.position.set(0, 0.038, -0.6);
      } else if (w.cat === 'sniper') {
        P(capGeo(0.026, 0.38, 12), metal, 0, 0.015, -0.06, Math.PI / 2);
        barrel(0.014, 0.62, -0.52, 0.028, dark);
        P(cylGeo(0.026, 0.026, 0.28, 14), dark, 0, 0.085, -0.06, Math.PI / 2);
        P(cylGeo(0.032, 0.026, 0.05, 14), dark, 0, 0.085, -0.21, Math.PI / 2);
        P(capGeo(0.022, 0.24, 10), wood, 0, -0.02, 0.25, Math.PI / 2 + 0.08);
        muzzle.position.set(0, 0.028, -0.84);
      } else {
        P(capGeo(0.027, 0.34, 12), metal, 0, 0.02, -0.06, Math.PI / 2);
        barrel(0.013, 0.36, -0.4, 0.034, dark);
        P(cylGeo(0.024, 0.024, 0.2, 12), dark, 0, 0.02, -0.28, Math.PI / 2);
        P(capGeo(0.017, 0.15, 10), dark, 0, -0.095, -0.08, -0.22);
        P(capGeo(0.017, 0.09, 10), grip, 0, -0.068, 0.07, 0.28);
        P(capGeo(0.022, 0.2, 10), dark, 0, -0.01, 0.24, Math.PI / 2 + 0.06);
        muzzle.position.set(0, 0.034, -0.6);
      }
    }
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  return { group: g, muzzle, spinner };
}

// ======================= ПИКАПЫ (реалистичные 3D-модели Sketchfab + скруглённый резерв) =======================
export function clonePropModel(propName, targetHeight = 0.28, centerPivot = false) {
  const tpl = getPropTemplate(propName);
  if (!tpl || !tpl.parts.length) return null;
  const wrap = new THREE.Group();
  const s = targetHeight / Math.max(0.01, tpl.h);
  const holder = new THREE.Group();
  for (const p of tpl.parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.applyMatrix4(p.matrix);
    m.castShadow = false;
    m.receiveShadow = false;
    holder.add(m);
  }
  holder.scale.setScalar(s);
  if (centerPivot) holder.position.y = -targetHeight * 0.5;
  wrap.add(holder);
  return wrap;
}

export function buildPickup(kind) {
  const g = new THREE.Group();
  if (kind === 'ammo') {
    const glb = clonePropModel('prop_ammo_box', 0.28, false);
    if (glb) {
      glb.position.y = 0.03;
      g.add(glb);
    } else {
      const olive = mat(0x3f4a28, { roughness: 0.52, metalness: 0.45 });
      const brass = mat(0xd4a024, { metalness: 0.88, roughness: 0.25, emissive: 0x3b2600 });
      const body = part(capGeo(0.11, 0.2, 12), olive, 0, 0.14, 0, g);
      body.rotation.z = Math.PI / 2;
      body.scale.set(1.05, 1, 0.82);
      for (let i = -2; i <= 2; i++) {
        const c = part(cylGeo(0.016, 0.016, 0.11, 10), brass, i * 0.042, 0.25, 0, g);
        c.rotation.x = 0.18;
      }
    }
  } else if (kind === 'health') {
    const glb = clonePropModel('prop_medkit', 0.28, false);
    if (glb) {
      glb.position.y = 0.03;
      g.add(glb);
    } else {
      const pouch = mat(0xd8dfe4, { roughness: 0.48, metalness: 0.12 });
      const red = mat(0xc81d25, { roughness: 0.4, emissive: 0x440608 });
      const darkStrap = mat(0x23272c, { roughness: 0.75 });
      const bag = part(capGeo(0.12, 0.16, 14), pouch, 0, 0.15, 0, g);
      bag.rotation.z = Math.PI / 2;
      bag.scale.set(1, 1, 0.72);
      const s1 = part(cylGeo(0.125, 0.125, 0.026, 14), darkStrap, -0.075, 0.15, 0, g);
      s1.rotation.z = Math.PI / 2;
      s1.scale.set(1, 1, 0.73);
      const s2 = part(cylGeo(0.125, 0.125, 0.026, 14), darkStrap, 0.075, 0.15, 0, g);
      s2.rotation.z = Math.PI / 2;
      s2.scale.set(1, 1, 0.73);
      const cr1 = part(capGeo(0.02, 0.09, 10), red, 0, 0.15, 0.088, g);
      const cr2 = part(capGeo(0.02, 0.09, 10), red, 0, 0.15, 0.088, g);
      cr2.rotation.z = Math.PI / 2;
      void cr1;
    }
  } else if (kind === 'money') {
    const gold = mat(0xffcf33, { metalness: 0.92, roughness: 0.2, emissive: 0x553800 });
    const rim = mat(0xffe98a, { metalness: 0.95, roughness: 0.15 });
    for (let i = 0; i < 4; i++) {
      const ox = (i % 2 === 0 ? -1 : 1) * 0.055;
      const oz = (i < 2 ? -1 : 1) * 0.035;
      part(cylGeo(0.105, 0.105, 0.034, 18), gold, ox, 0.06 + i * 0.036, oz, g);
      part(cylGeo(0.11, 0.11, 0.008, 18), rim, ox, 0.076 + i * 0.036, oz, g);
    }
  } else if (kind === 'armor') {
    const glb = clonePropModel('prop_armor_vest', 0.44, false);
    if (glb) {
      glb.position.y = 0.04;
      g.add(glb);
    } else {
      const kevlar = mat(0x2c3947, { roughness: 0.55, metalness: 0.35, emissive: 0x09131d });
      const plate = mat(0x45586c, { roughness: 0.38, metalness: 0.55 });
      const vest = part(cylGeo(0.17, 0.19, 0.34, 16), kevlar, 0, 0.24, 0, g);
      vest.scale.set(1.05, 1, 0.55);
      const chest = part(capGeo(0.09, 0.14, 12), plate, 0, 0.25, 0.065, g);
      chest.scale.set(1.25, 1, 0.35);
      part(capGeo(0.028, 0.12, 10), kevlar, -0.11, 0.41, 0, g);
      part(capGeo(0.028, 0.12, 10), kevlar, 0.11, 0.41, 0, g);
    }
  } else if (kind === 'grenade') {
    const gr = cloneGrenadeModel(0.26, false);
    gr.position.y = 0.03;
    gr.rotation.z = 0.18;
    g.add(gr);
  }
  return g;
}

export function cloneGrenadeModel(targetHeight = 0.22, centerPivot = false) {
  const glb = clonePropModel('prop_grenade', targetHeight, centerPivot);
  if (glb) return glb;
  // Запасная процедурная граната M67 (до загрузки prop_grenade.glb)
  const wrap = new THREE.Group();
  const holder = new THREE.Group();
  const r = targetHeight * 0.38;
  const body = part(sphGeo(r, 14), mat(0x3f4d2b, { roughness: 0.55, metalness: 0.25 }), 0, r, 0, holder);
  body.scale.set(1, 1.08, 1);
  part(
    cylGeo(r * 0.34, r * 0.42, r * 0.42, 12),
    mat(0x6e7378, { metalness: 0.75, roughness: 0.32 }),
    0,
    r * 2.08,
    0,
    holder,
  );
  const lever = part(
    capGeo(r * 0.12, r * 1.0, 8),
    mat(0x565c49, { metalness: 0.6, roughness: 0.4 }),
    0,
    r * 1.48,
    r * 0.62,
    holder,
  );
  void lever;
  const ring = part(
    cylGeo(r * 0.28, r * 0.28, r * 0.06, 12),
    mat(0xc8b464, { metalness: 0.85, roughness: 0.25 }),
    -r * 0.38,
    r * 2.05,
    0,
    holder,
  );
  ring.rotation.x = Math.PI / 2;
  if (centerPivot) holder.position.y = -targetHeight * 0.5;
  wrap.add(holder);
  return wrap;
}

// ======================= .GLB МОДЕЛИ (Sketchfab) =======================
// Модели лежат в папке models/ (скачиваются tools/fetch-sketchfab.js) или в папке models рядом с .exe:
//   zombie_walker.glb … zombie_boss.glb, weapon_ak47.glb и т.д.
export const customModels = {};
export const modelCfg = {};
export const modelInfo = {}; // диагностика (для CI smoke-теста)
export const PROP_IDS = [
  'prop_house_1',
  'prop_house_2',
  'prop_building_brick',
  'prop_building_old',
  'prop_building_tower',
  'prop_ruin_building',
  'prop_warehouse',
  'prop_gas_station',
  'prop_streetlight',
  'prop_lantern',
  'prop_barrel',
  'prop_barrel_bio',
  'prop_grenade',
  'prop_car_sedan',
  'prop_car_police',
  'prop_car_van',
  'prop_car_suv',
  'prop_bus',
  'prop_helicopter',
  'prop_container',
  'prop_dumpster',
  'prop_crate',
  'prop_barrier',
  'prop_sandbags',
  'prop_tree',
  'prop_tree_dead',
  'prop_medkit',
  'prop_ammo_box',
  'prop_armor_vest',
];
export function getPropTemplate(name) {
  return customModels[name]?.userData?.propTemplate || null;
}
let envMap = null; // карта окружения для PBR-материалов моделей (иначе металл выглядит чёрным)
export function setModelEnvMap(tex) {
  envMap = tex;
}
// отдельное окружение для мира (ночной город) и анизотропная фильтрация текстур (чёткий асфальт и фасады под углом)
let worldEnvMap = null,
  maxAniso = 1;
export function setWorldEnvMap(tex) {
  worldEnvMap = tex;
}
export function setModelAnisotropy(n) {
  maxAniso = Math.max(1, n | 0);
}
const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
const _bv = new THREE.Vector3();
let _sourcesPromise = null;

async function getModelSources() {
  if (_sourcesPromise) return _sourcesPromise;
  _sourcesPromise = (async () => {
    const sources = [];
    try {
      const r = await fetch('../models/sketchfab.json');
      if (r.ok) {
        const cfg = await r.json();
        Object.assign(
          modelCfg,
          cfg.zombies || {},
          cfg.weapons || {},
          cfg.props || {},
          cfg.players || {},
          cfg.maps || {},
        );
      }
    } catch (e) {
      /* нет конфига */
    }
    try {
      if (window.native?.externalModels) {
        const ext = await window.native.externalModels();
        if (ext?.dir)
          for (const f of ext.files) sources.push({ name: f.replace(/\.glb$/i, ''), url: ext.dir + '/' + f });
      }
    } catch (e) {
      /* ignore */
    }
    try {
      const r = await fetch('../models/manifest.json');
      if (r.ok) {
        const list = await r.json();
        for (const f of list)
          if (!sources.find((s) => s.name === f.replace(/\.glb$/i, '')))
            sources.push({ name: f.replace(/\.glb$/i, ''), url: '../models/' + f });
      }
    } catch (e) {
      /* нет манифеста */
    }
    return sources;
  })();
  return _sourcesPromise;
}

export async function loadCustomModels(ids, onProgress) {
  const loader = new GLTFLoader();
  const sources = await getModelSources();
  const queue = sources.filter((s) => ids.includes(s.name) && !customModels[s.name]);
  const total = queue.length;
  if (!total) return Object.keys(customModels);
  const isMobile =
    typeof window !== 'undefined' &&
    (!!window.androidNative || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));
  const concurrency = isMobile ? 4 : 8;
  let cursor = 0,
    done = 0,
    aborted = false;
  // фоновая догрузка: игра уже идёт, поэтому общий лимит щедрый (большие анимированные модели на слабых ПК/CI грузятся дольше)
  const overallTimer = setTimeout(
    () => {
      aborted = true;
    },
    isMobile ? 90000 : 140000,
  );
  const loadOne = (s) =>
    new Promise((res) => {
      if (aborted) {
        res();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        done++;
        try {
          onProgress?.(done, total, s.name);
        } catch (e) {
          /* ignore */
        }
        res();
      };
      const timer = setTimeout(() => {
        console.warn('GLB таймаут', s.name);
        finish();
      }, 40000);
      try {
        loader.load(
          s.url,
          (gltf) => {
            clearTimeout(timer);
            if (!aborted) {
              try {
                prepareGltf(gltf, s.name);
                customModels[s.name] = gltf;
              } catch (e) {
                console.warn('GLB не подготовлен', s.name, e);
              }
            }
            finish();
          },
          undefined,
          (err) => {
            clearTimeout(timer);
            console.warn('GLB ошибка', s.name, err);
            finish();
          },
        );
      } catch (e) {
        clearTimeout(timer);
        finish();
      }
    });
  const workers = Array.from({ length: Math.min(concurrency, total) }, async () => {
    while (cursor < total && !aborted) {
      const item = queue[cursor++];
      await loadOne(item);
      if (isMobile && done % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }
  });
  await Promise.all(workers);
  clearTimeout(overallTimer);
  return Object.keys(customModels);
}

// убрать «root motion» (смещение тела вперёд внутри анимации), чтобы зомби шли на месте, а двигала их игра
function inPlace(clip, info) {
  for (const tr of clip.tracks) {
    if (!tr.name.endsWith('.position')) continue;
    const t = tr.times,
      v = tr.values,
      n = t.length;
    if (n < 2) continue;
    const T0 = t[0],
      T = t[n - 1] - T0 || 1;
    for (let a = 0; a < 3; a++) {
      const d = v[(n - 1) * 3 + a] - v[a];
      if (Math.abs(d) < 1e-4) continue;
      if (info) info.push(tr.name.split('.')[0].slice(0, 20) + ':' + 'xyz'[a] + '=' + d.toFixed(2));
      for (let i = 0; i < n; i++) v[i * 3 + a] -= d * ((t[i] - T0) / T);
    }
  }
}

// Оставить в модели только основной объект: связная компонента (по треугольникам и соседним вокселям)
// с наибольшим размером. Убирает лишние копии оружия, магазины и патроны, лежащие рядом на витринных моделях.
function isolateMainObject(scene) {
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh && o.geometry?.attributes?.position) meshes.push(o);
  });
  let total = 0;
  for (const m of meshes) total += m.geometry.attributes.position.count;
  if (!meshes.length || total > 400000) return 0;
  const world = meshes.map((m) => {
    if (m.isSkinnedMesh) m.skeleton.update();
    const n = m.geometry.attributes.position.count,
      arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, _bv).applyMatrix4(m.matrixWorld);
      arr[i * 3] = _bv.x;
      arr[i * 3 + 1] = _bv.y;
      arr[i * 3 + 2] = _bv.z;
    }
    return arr;
  });
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const arr of world)
    for (let i = 0; i < arr.length; i += 3)
      for (let a = 0; a < 3; a++) {
        const v = arr[i + a];
        if (v < min[a]) min[a] = v;
        if (v > max[a]) max[a] = v;
      }
  const cell = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 100 || 1;
  const keyOf = (x, y, z) =>
    (Math.floor((x - min[0]) / cell) * 128 + Math.floor((y - min[1]) / cell)) * 128 +
    Math.floor((z - min[2]) / cell);
  const parent = new Map();
  const find = (k) => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r);
    while (parent.get(k) !== r) {
      const n = parent.get(k);
      parent.set(k, r);
      k = n;
    }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a),
      rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const vkeys = world.map((arr) => {
    const k = new Int32Array(arr.length / 3);
    for (let i = 0; i < k.length; i++) {
      k[i] = keyOf(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);
      if (!parent.has(k[i])) parent.set(k[i], k[i]);
    }
    return k;
  });
  const tri = (m) => {
    const g = m.geometry;
    return g.index ? g.index.array : null;
  };
  meshes.forEach((m, mi) => {
    const idx = tri(m),
      keys = vkeys[mi],
      n = idx ? idx.length : keys.length;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = idx ? idx[t] : t,
        b = idx ? idx[t + 1] : t + 1,
        c = idx ? idx[t + 2] : t + 2;
      union(keys[a], keys[b]);
      union(keys[a], keys[c]);
    }
  });
  // соседние занятые воксели (26-соседство) — детали, которые касаются друг друга
  for (const k of [...parent.keys()]) {
    const z = k % 128,
      y = Math.floor(k / 128) % 128,
      x = Math.floor(k / 16384);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dy && !dz) continue;
          const nx = x + dx,
            ny = y + dy,
            nz = z + dz;
          if (nx < 0 || ny < 0 || nz < 0) continue;
          const nk = (nx * 128 + ny) * 128 + nz;
          if (parent.has(nk)) union(k, nk);
        }
  }
  // размер компонент
  const comp = new Map();
  for (const k of parent.keys()) {
    const r = find(k),
      z = k % 128,
      y = Math.floor(k / 128) % 128,
      x = Math.floor(k / 16384);
    let c = comp.get(r);
    if (!c) comp.set(r, (c = { lo: [x, y, z], hi: [x, y, z], n: 0 }));
    c.n++;
    c.lo = [Math.min(c.lo[0], x), Math.min(c.lo[1], y), Math.min(c.lo[2], z)];
    c.hi = [Math.max(c.hi[0], x), Math.max(c.hi[1], y), Math.max(c.hi[2], z)];
  }
  if (comp.size < 2) return 0;
  let best = null,
    bestScore = -1;
  for (const [r, c] of comp) {
    const d = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]);
    const sc = d * 1000 + c.n * 0.001;
    if (sc > bestScore) {
      bestScore = sc;
      best = r;
    }
  }
  let removed = 0;
  const done = new Set();
  meshes.forEach((m, mi) => {
    const g = m.geometry;
    if (done.has(g)) return;
    done.add(g);
    const idx = tri(m),
      keys = vkeys[mi],
      n = idx ? idx.length : keys.length,
      out = [];
    for (let t = 0; t + 2 < n; t += 3) {
      const a = idx ? idx[t] : t,
        b = idx ? idx[t + 1] : t + 1,
        c = idx ? idx[t + 2] : t + 2;
      if (find(keys[a]) === best) out.push(a, b, c);
      else removed++;
    }
    if (out.length === n) return;
    if (!out.length) {
      m.visible = false;
      return;
    }
    g.setIndex(out);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    if (m.isSkinnedMesh) {
      m.boundingBox = null;
      m.boundingSphere = null;
    }
  });
  return removed;
}

// ======================= АНИМАЦИЯ ПЕРЕЗАРЯДКИ ИЗ GLB =======================
// Узлы, которые двигаются при перезарядке (магазин, патроны, гильзы)
const RELOAD_PART_RE =
  /mag|clip|bullet|shell|round|slug|cartridge|ammo|drum|rocket|missile|grenade|canister/i;
const ARM_BONE_RE =
  /hand|arm|finger|thumb|index|middle|ring|pinky|wrist|elbow|shoulder|clavicle|palm|knuckle/i;
function trackNode(tr) {
  const n = tr.name;
  const i = n.lastIndexOf('.');
  return n.slice(0, i).split(/[/]/).pop();
}
// Окно перезарядки внутри одной общей дорожки ("allanims", "Scene"): самый длинный отрезок, где двигаются магазин/патроны
function reloadWindow(clip) {
  const times = new Set();
  const parts = clip.tracks.filter(
    (t) => RELOAD_PART_RE.test(trackNode(t)) && !/cylinder|empty/i.test(trackNode(t)) && t.times.length > 1,
  );
  if (!parts.length) return null;
  const segs = [];
  for (const tr of parts) {
    const sz = tr.getValueSize(),
      v = tr.values,
      isQ = tr.name.endsWith('.quaternion');
    let span = 0;
    if (!isQ) {
      for (let i = sz; i < v.length; i += sz)
        for (let a = 0; a < sz; a++) span = Math.max(span, Math.abs(v[i + a] - v[a]));
    }
    const thr = isQ ? 0.12 : Math.max(1e-4, span * 0.25);
    for (let k = 1; k < tr.times.length; k++) {
      let d = 0;
      if (isQ) {
        const dot = Math.abs(
          v[0] * v[k * 4] + v[1] * v[k * 4 + 1] + v[2] * v[k * 4 + 2] + v[3] * v[k * 4 + 3],
        );
        d = 2 * Math.acos(Math.min(1, dot));
      } else for (let a = 0; a < sz; a++) d = Math.max(d, Math.abs(v[k * sz + a] - v[a]));
      if (d > thr) times.add(+tr.times[k].toFixed(3));
    }
  }
  const ts = [...times].sort((a, b) => a - b);
  if (!ts.length) return null;
  let best = null,
    cur = [ts[0], ts[0]];
  for (let i = 1; i <= ts.length; i++) {
    if (i < ts.length && ts[i] - cur[1] < 0.45) {
      cur[1] = ts[i];
      continue;
    }
    if (!best || cur[1] - cur[0] > best[1] - best[0]) best = cur;
    if (i < ts.length) cur = [ts[i], ts[i]];
  }
  const a = Math.max(0, best[0] - 0.35),
    b = Math.min(clip.duration, best[1] + 0.35);
  return b - a > 0.6 ? [a, b] : null;
}
function findReloadAnim(gltf, name) {
  const cfg = modelCfg[name] || {};
  const anims = (gltf.animations || []).filter((a) => a.duration > 0.3 && a.tracks.length);
  if (!anims.length || cfg.reloadAnim === false) return null;
  let clip = null,
    range = null;
  if (cfg.reloadClip) clip = anims.find((a) => a.name === cfg.reloadClip) || null;
  if (!clip) {
    const c = anims.filter((a) => /reload/i.test(a.name) && !/crouch|sh_|third|3p|tp_|empty/i.test(a.name));
    const pool = c.length ? c : anims.filter((a) => /reload/i.test(a.name));
    pool.sort((a, b) => b.tracks.length - a.tracks.length || a.name.length - b.name.length);
    clip = pool[0] || null;
  }
  if (clip) range = cfg.reloadRange || [0, clip.duration];
  else if (anims.length <= 2) {
    const big = anims.reduce((a, b) => (b.duration > a.duration ? b : a));
    const win = cfg.reloadRange || reloadWindow(big);
    if (win) {
      clip = big;
      range = win;
    }
  }
  if (!clip || !(range[1] - range[0] > 0.3)) return null;
  return { clip, start: range[0], end: range[1] };
}
// Поставить модель в позу первого кадра перезарядки (так её держат в руках)
function poseAt(root, clip, t) {
  const mx = new THREE.AnimationMixer(root);
  const a = mx.clipAction(clip);
  a.play();
  a.paused = true;
  a.time = t;
  mx.update(0);
  root.updateMatrixWorld(true);
  return { mixer: mx, action: a };
}
// Скрыть FPS-руки (вершины скиннинга на костях кистей/рук), вспышки и служебные плоскости
function hideAnimJunk(scene) {
  scene.updateMatrixWorld(true);
  let hidden = 0;
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    const nm = (o.name || '') + ' ' + (o.parent?.name || '');
    if (/viewer|camera|helper|gizmo|crosshair|reticle|parallax|muzzle_?flash|^flash|^aim/i.test(nm)) {
      o.visible = false;
      hidden++;
      return;
    }
    const g = o.geometry;
    g.computeBoundingBox();
    const sz = g.boundingBox.getSize(new THREE.Vector3());
    const mx = Math.max(sz.x, sz.y, sz.z),
      mn = Math.min(sz.x, sz.y, sz.z);
    if (g.attributes.position.count < 300 && mn < mx * 0.01) {
      o.visible = false;
      hidden++;
      return;
    }
    if (o.isSkinnedMesh && g.attributes.skinIndex && g.attributes.skinWeight) {
      const bones = o.skeleton.bones,
        si = g.attributes.skinIndex,
        sw = g.attributes.skinWeight;
      const n = si.count,
        step = Math.max(1, Math.floor(n / 2000));
      let arm = 0,
        tot = 0;
      for (let i = 0; i < n; i += step) {
        let bi = 0,
          bw = -1;
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k);
          if (w > bw) {
            bw = w;
            bi = si.getComponent(i, k);
          }
        }
        tot++;
        if (ARM_BONE_RE.test(bones[bi]?.name || '') && !/weapon|gun|mag/i.test(bones[bi]?.name || '')) arm++;
      }
      if (tot && arm / tot > 0.5) {
        o.visible = false;
        hidden++;
      }
    }
  });
  return hidden;
}

// Убрать случайные плоские подложки/фоны (ground/shadow plane) у скачанных пропсов и домов
function cleanPropScene(scene) {
  scene.updateMatrixWorld(true);
  const sceneBox = new THREE.Box3();
  const items = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    const bb = new THREE.Box3().setFromObject(o);
    if (bb.isEmpty()) return;
    sceneBox.union(bb);
    const sz = bb.getSize(new THREE.Vector3());
    items.push({ mesh: o, bb, sz, area: Math.max(0.0001, sz.x * sz.z) });
  });
  if (items.length < 2 || sceneBox.isEmpty()) return 0;
  const sceneSz = sceneBox.getSize(new THREE.Vector3());
  const sceneArea = Math.max(0.0001, sceneSz.x * sceneSz.z);
  let hidden = 0;
  const bgRe =
    /^(ground|floor_plane|shadow_plane|shadowcatcher|backdrop|background|sky|dome|hdri|stage|pedestal|plane(\.\d+)?)$/i;
  for (const it of items) {
    const nearBottom = it.bb.min.y <= sceneBox.min.y + sceneSz.y * 0.08;
    const flatBackdrop = nearBottom && it.sz.y < sceneSz.y * 0.028 && it.area > sceneArea * 0.65;
    const namedPlane =
      bgRe.test(it.mesh.name || '') && it.sz.y < sceneSz.y * 0.04 && it.area > sceneArea * 0.45;
    if (flatBackdrop || namedPlane) {
      it.mesh.visible = false;
      hidden++;
    }
  }
  return hidden;
}

// Нормализованный шаблон пропса (центрирован по X/Z, низ стоит ровно на y = 0) для InstancedMesh и разрушаемых объектов
function buildPropTemplate(scene, name) {
  scene.updateMatrixWorld(true);
  let yaw = ((modelCfg[name]?.yaw || 0) * Math.PI) / 180;
  let rotY = new THREE.Matrix4().makeRotationY(yaw);
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh && o.visible && o.geometry?.attributes?.position) meshes.push(o);
  });
  if (!meshes.length) return null;

  const computeBounds = (ryMat) => {
    const box = new THREE.Box3();
    const tm = new THREE.Matrix4();
    for (const m of meshes) {
      tm.multiplyMatrices(ryMat, m.matrixWorld);
      const pos = m.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 4000));
      for (let i = 0; i < pos.count; i += step) {
        _bv.fromBufferAttribute(pos, i).applyMatrix4(tm);
        box.expandByPoint(_bv);
      }
    }
    return box;
  };

  let bb = computeBounds(rotY);
  if (bb.isEmpty()) return null;
  // Автоматическое выравнивание вытянутых машин, автобусов, контейнеров и барьеров по канонической оси карты
  if (modelCfg[name]?.yaw == null) {
    const spanX = bb.max.x - bb.min.x;
    const spanZ = bb.max.z - bb.min.z;
    const wantLongZ = /^prop_(car_|bus|helicopter|container)/.test(name);
    const wantLongX = /^prop_(barrier|sandbags|dumpster)/.test(name);
    if ((wantLongZ && spanX > spanZ * 1.15) || (wantLongX && spanZ > spanX * 1.15)) {
      yaw += Math.PI / 2;
      rotY = new THREE.Matrix4().makeRotationY(yaw);
      bb = computeBounds(rotY);
    }
  }
  const rawW = Math.max(0.01, bb.max.x - bb.min.x);
  const rawH = Math.max(0.01, bb.max.y - bb.min.y);
  const rawD = Math.max(0.01, bb.max.z - bb.min.z);
  const cx = (bb.min.x + bb.max.x) / 2;
  const cz = (bb.min.z + bb.max.z) / 2;
  // Нормализуем высоту каждого шаблона к 1.0 м, чтобы в InstancedMesh не попадали экстремальные масштабы (0.005 или 180)
  const unitScale = 1 / rawH;
  const w = rawW * unitScale;
  const h = 1;
  const d = rawD * unitScale;
  const norm = new THREE.Matrix4()
    .makeScale(unitScale, unitScale, unitScale)
    .multiply(new THREE.Matrix4().makeTranslation(-cx, -bb.min.y, -cz))
    .multiply(rotY);

  const rawParts = [];
  let baseX = 0,
    baseZ = 0,
    baseN = 0;
  const topPts = [];
  const isLamp = name === 'prop_streetlight' || name === 'prop_lantern';

  for (const m of meshes) {
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat) continue;
    const partMat = norm.clone().multiply(m.matrixWorld);
    m.geometry.userData.shared = true;
    rawParts.push({ geometry: m.geometry, material: mat, matrix: partMat });
    if (isLamp) {
      const pos = m.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 1500));
      for (let i = 0; i < pos.count; i += step) {
        _bv.fromBufferAttribute(pos, i).applyMatrix4(partMat);
        if (_bv.y < h * 0.22) {
          baseX += _bv.x;
          baseZ += _bv.z;
          baseN++;
        } else if (_bv.y > h * 0.72) topPts.push(_bv.x, _bv.y, _bv.z);
      }
    }
  }
  if (!rawParts.length) return null;

  // Слить суб-меши с одинаковым материалом в один BufferGeometry и запечь нормализованную матрицу в вершины
  const byMat = new Map();
  for (const p of rawParts) {
    let list = byMat.get(p.material);
    if (!list) byMat.set(p.material, (list = []));
    list.push(p);
  }
  const identM = new THREE.Matrix4();
  const parts = [];
  for (const [material, list] of byMat) {
    if (list.length === 1) {
      const g = list[0].geometry.clone();
      g.applyMatrix4(list[0].matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      g.userData.shared = true;
      parts.push({ geometry: g, material, matrix: identM.clone() });
      continue;
    }
    try {
      const hasIdx = list.every((p) => !!p.geometry.index);
      const noIdx = list.every((p) => !p.geometry.index);
      const keepAttrs = ['position', 'normal', 'uv'].filter((k) =>
        list.every((p) => !!p.geometry.attributes[k]),
      );
      const geos = list.map((p) => {
        const g = hasIdx || noIdx ? p.geometry.clone() : p.geometry.toNonIndexed();
        g.applyMatrix4(p.matrix);
        for (const k of Object.keys(g.attributes)) {
          if (!keepAttrs.includes(k)) g.deleteAttribute(k);
        }
        return g;
      });
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (merged) {
        if (!merged.attributes.normal) merged.computeVertexNormals();
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        merged.userData.shared = true;
        parts.push({ geometry: merged, material, matrix: identM.clone() });
        continue;
      }
    } catch {}
    for (const p of list) {
      const g = p.geometry.clone();
      g.applyMatrix4(p.matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      g.userData.shared = true;
      parts.push({ geometry: g, material: p.material, matrix: identM.clone() });
    }
  }

  let lampHead = { angle: 0, reach: 0, heightRatio: 0.9, baseX: 0, baseZ: 0 };
  if (isLamp) {
    const bx = baseN ? baseX / baseN : 0;
    const bz = baseN ? baseZ / baseN : 0;
    let bestR = 0,
      bestX = bx,
      bestY = h * 0.9,
      bestZ = bz;
    for (let i = 0; i < topPts.length; i += 3) {
      const dx = topPts[i] - bx,
        dz = topPts[i + 2] - bz;
      const r = Math.hypot(dx, dz);
      if (r > bestR) {
        bestR = r;
        bestX = topPts[i];
        bestY = topPts[i + 1];
        bestZ = topPts[i + 2];
      }
    }
    const reach = bestR > h * 0.06 ? bestR * 0.85 : 0;
    const angle = reach > 0 ? Math.atan2(bestX - bx, bestZ - bz) : 0;
    lampHead = { angle, reach, heightRatio: Math.min(0.96, Math.max(0.75, bestY / h)), baseX: bx, baseZ: bz };
  }

  return { w, h, d, parts, lampHead };
}

function sanitizeModelMaterial(m, o, name) {
  if (!m) return;
  const isProp = name.startsWith('prop_');
  const label = ((m.name || '') + ' ' + (o?.name || '')).toLowerCase();
  // Единственное допустимое полупрозрачное стекло — крошечная линза коллиматорного прицела оружия
  const isOpticLens =
    name.startsWith('weapon_') &&
    /(rds.*glass|optic.*glass|scope.*glass|lens)/i.test(label) &&
    m.transparent &&
    m.opacity > 0.02 &&
    m.opacity < 0.4;
  if (isOpticLens) {
    m.transparent = true;
    m.opacity = Math.min(m.opacity, 0.14);
    m.depthWrite = false;
    m.depthTest = true;
    m.side = THREE.DoubleSide;
    m.needsUpdate = true;
    return;
  }

  const wasBlend = !!m.transparent;
  if (wasBlend && /decal/i.test(label)) {
    m.alphaTest = Math.max(m.alphaTest || 0, 0.25);
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
  } else if (wasBlend && /reticle/i.test(label)) {
    m.alphaTest = Math.max(m.alphaTest || 0, 0.35);
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
  } else if (
    wasBlend &&
    m.map &&
    (/^prop_tree/.test(name) || /(leaf|leaves|foliage|branch|canopy|pine|needles|bush|fern|ivy)/i.test(label))
  ) {
    m.alphaTest = Math.max(m.alphaTest || 0, 0.35);
  } else if (wasBlend && m.map && !isProp) {
    if (/esta_hair/i.test(label)) m.alphaTest = 0;
    else if (/hair|zombiegirl/i.test(label)) m.alphaTest = Math.max(m.alphaTest || 0, 0.22);
    else m.alphaTest = Math.max(m.alphaTest || 0, 0.1);
  }
  if (m.alphaTest > 0.55) m.alphaTest = 0.5;

  // Гарантируем полную непрозрачность, запись в Z-буфер и двусторонний рендер (исправляет вывернутые нормали и перекрытие фоном)
  m.transparent = false;
  m.opacity = 1;
  m.depthWrite = true;
  m.depthTest = true;
  m.colorWrite = true;
  m.blending = THREE.NormalBlending;
  if ('transmission' in m && m.transmission > 0) m.transmission = 0;
  m.side = THREE.DoubleSide;
  m.needsUpdate = true;
}

function prepareGltf(gltf, name) {
  const isProp = name.startsWith('prop_');
  const isMap = name.startsWith('map_');
  const isLamp = name === 'prop_streetlight' || name === 'prop_lantern';
  gltf.scene.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.userData.shared = true;
      o.castShadow = true;
      o.receiveShadow = isProp || isMap;
      if (o.isSkinnedMesh) o.frustumCulled = false;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      // Скрыть случайно попавшие меши рук/рукавов во внешних моделях оружия
      if (name.startsWith('weapon_')) {
        const wLabel = ((o.name || '') + ' ' + ms.map((m) => m?.name || '').join(' ')).toLowerCase();
        if (
          /(?:^|[^a-z])(arms?|sleeves?|gloves?|fingers?|wrist|forearm|upperarm|skin_hand)(?:$|[^a-z])/i.test(
            wLabel,
          )
        ) {
          o.visible = false;
          // у FPS-рига руки — часть вида от 1-го лица: материалы готовим, видимость вернёт cloneFpsRig
          if (!modelCfg[name]?.fpsRig) return;
        }
      }
      // Скрыть служебные/коллизионные пустышки с нулевой непрозрачностью (например, rig-кольца и капсулы в zombie_armored)
      if (ms.length && ms.every((m) => m && m.transparent && m.opacity <= 0.02)) {
        o.visible = false;
        return;
      }
      for (const m of ms) {
        if (!m) continue;
        sanitizeModelMaterial(m, o, name);
        const isWeapon = name.startsWith('weapon_');
        const env = isWeapon ? envMap : worldEnvMap || envMap;
        if (env && 'envMap' in m && !m.envMap) {
          m.envMap = env;
          m.envMapIntensity = isWeapon
            ? 1.0
            : worldEnvMap
              ? isProp
                ? 0.6
                : isMap
                  ? 0.5
                  : 0.4
              : isProp
                ? 0.55
                : isMap
                  ? 0.4
                  : 0.35;
        }
        if (maxAniso > 1 && (isMap || isProp || isWeapon))
          for (const k of TEX_KEYS)
            if (m[k] && m[k].anisotropy < maxAniso) {
              m[k].anisotropy = maxAniso;
              m[k].needsUpdate = true;
            }
        if (
          isLamp &&
          /glass|bulb|light|emis|glow|lantern_glass|lamp_head/i.test((m.name || '') + ' ' + (o.name || ''))
        ) {
          if ('emissive' in m) {
            m.emissive = new THREE.Color(name === 'prop_lantern' ? 0xff8248 : 0xffd48e);
            m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 2.0);
          }
        }
      }
    }
  });
  const info = (modelInfo[name] = {});
  if (isProp || name.startsWith('player_')) {
    try {
      info.hiddenBackdrops = cleanPropScene(gltf.scene);
    } catch (e) {
      /* ignore */
    }
    if (isProp && modelCfg[name]?.isolate) {
      try {
        info.removedTris = isolateMainObject(gltf.scene);
      } catch (e) {
        info.isolateError = e.message;
      }
    }
  }
  if (name.startsWith('player_')) {
    // Скрыть вшитое мелкое оружие в руках персонажа, чтобы не пересекалось с реальным экипированным оружием игрока
    let allTris = 0;
    const meshList = [];
    gltf.scene.traverse((o) => {
      if (o.isMesh && o.visible && o.geometry?.attributes?.position) {
        const tc = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        allTris += tc;
        meshList.push({ o, tc });
      }
    });
    let hiddenProps = 0;
    for (const { o, tc } of meshList) {
      const mNames = (Array.isArray(o.material) ? o.material : [o.material])
        .map((m) => m?.name || '')
        .join(' ');
      const label = (o.name || '') + ' ' + mNames;
      if (
        tc < allTris * 0.35 &&
        /(?:^|[^a-z])(gun|rifle|pistol|weapon|carbine|smg|shotgun|ak47|m4a1|knife_blade)(?:$|[^a-z])/i.test(
          label,
        )
      ) {
        o.visible = false;
        hiddenProps++;
      }
    }
    if (hiddenProps) info.hiddenHeldProps = hiddenProps;
  }
  const bb = new THREE.Box3().setFromObject(gltf.scene);
  info.size = bb
    .getSize(new THREE.Vector3())
    .toArray()
    .map((v) => +v.toPrecision(3));
  let meshes = 0,
    tris = 0;
  gltf.scene.traverse((o) => {
    if (o.isMesh && o.visible) {
      meshes++;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    }
  });
  info.meshes = meshes;
  info.tris = Math.round(tris);
  info.anims = gltf.animations.map((a) => a.name + '(' + a.duration.toFixed(1) + 's)');
  // оружие с анимацией перезарядки: поза первого кадра, без isolate (магазин/патроны — отдельные детали)
  const reloadAnim = name.startsWith('weapon_') ? findReloadAnim(gltf, name) : null;
  if (reloadAnim) {
    try {
      poseAt(
        gltf.scene,
        reloadAnim.clip,
        modelCfg[name]?.restAt === 'end' ? reloadAnim.end : reloadAnim.start,
      );
      gltf.userData.reloadAnim = reloadAnim;
      info.reloadAnim = {
        clip: reloadAnim.clip.name,
        start: +reloadAnim.start.toFixed(2),
        end: +reloadAnim.end.toFixed(2),
      };
      info.hiddenJunk = hideAnimJunk(gltf.scene);
    } catch (e) {
      info.reloadAnimError = e.message;
      gltf.userData.reloadAnim = null;
    }
  }
  if (
    name.startsWith('weapon_') &&
    modelCfg[name]?.isolate !== false &&
    (!gltf.userData.reloadAnim || modelCfg[name]?.isolate === true)
  ) {
    try {
      info.removedTris = isolateMainObject(gltf.scene);
    } catch (e) {
      info.isolateError = e.message;
    }
  }
  if (isProp) {
    gltf.userData.propTemplate = buildPropTemplate(gltf.scene, name);
    if (gltf.userData.propTemplate) {
      const t = gltf.userData.propTemplate;
      info.propSize = [+t.w.toFixed(2), +t.h.toFixed(2), +t.d.toFixed(2)];
      info.parts = t.parts.length;
    }
  }
  if (name.startsWith('zombie_') || name.startsWith('player_')) {
    info.rootMotion = [];
    for (const c of gltf.animations) inPlace(c, info.rootMotion);
    const find = (re) => gltf.animations.find((a) => re.test(a.name));
    gltf.userData.clips = {
      idle: find(/idle|stand|breath|wait/i) || null,
      walk:
        find(/walk/i) ||
        find(/run|move|crawl/i) ||
        gltf.animations.find(
          (a) =>
            !/idle|stand|breath|wait|death|die|attack|punch|bite|hit|slash|swing|claw|strike|scream|skill|spotted|pose/i.test(
              a.name,
            ),
        ) ||
        null,
      run: find(/run|sprint|jog/i) || null,
      attack: find(/attack|punch|bite|hit|slash|swing|claw|strike/i) || null,
      death: find(/death|die|dying|dead/i) || null,
    };
    gltf.userData.limbs = findLimbs(gltf.scene);
    info.limbs = gltf.userData.limbs ? Object.keys(gltf.userData.limbs).join(',') : null;
    info.clips = Object.fromEntries(
      Object.entries(gltf.userData.clips).map(([k, c]) => [k, c?.name ?? null]),
    );
  }
}

// ---------- процедурная ходьба по скелету (для моделей без анимации ходьбы) ----------
const tokens = (n) =>
  n
    .replace(/mixamorig:?/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
function sideOf(n) {
  const t = tokens(n);
  if (t.includes('left') || t.includes('l')) return 'L';
  if (t.includes('right') || t.includes('r')) return 'R';
  return null;
}
function findLimbs(scene) {
  const depth = (o) => {
    let d = 0;
    while (o.parent) {
      d++;
      o = o.parent;
    }
    return d;
  };
  const best = {};
  scene.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name,
      t = tokens(n);
    if (/ik|pole|ctrl|control|roll|target|end|finger|thumb|index|toe|twist/i.test(n)) return;
    const kind = t.some((x) => x === 'foot' || x === 'ankle')
      ? 'leg'
      : t.some((x) => x === 'hand' || x === 'wrist')
        ? 'arm'
        : null;
    if (!kind) return;
    const side = sideOf(n);
    if (!side) return;
    const lower = o.parent,
      upper = lower?.parent;
    if (!lower?.isBone || !upper?.isBone || /ik|pole|ctrl|control|roll|target/i.test(lower.name + upper.name))
      return;
    const key = kind + side,
      d = depth(o);
    if (!best[key] || d < best[key].d) best[key] = { d, names: [upper.name, lower.name] };
  });
  if (!best.legL || !best.legR) return null;
  // Запасной поиск плеча → предплечья для ригов с IK-кистями (например, shoulderL → arm1L → arm3L)
  if (!best.armL || !best.armR) {
    scene.traverse((o) => {
      if (!o.isBone) return;
      const t = tokens(o.name);
      if (!t.some((x) => x === 'shoulder' || x === 'clavicle' || x === 'collar')) return;
      const side = sideOf(o.name);
      if (!side || best['arm' + side]) return;
      const upper = o.children.find((c) => c.isBone && !/ik|pole|ctrl|target|end|twist/i.test(c.name));
      const lower = upper?.children.find((c) => c.isBone && !/ik|pole|ctrl|target|end|twist/i.test(c.name));
      if (upper && lower) best['arm' + side] = { d: depth(lower), names: [upper.name, lower.name] };
    });
  }
  return Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.names]));
}
const _q1 = new THREE.Quaternion(),
  _q2 = new THREE.Quaternion(),
  _q3 = new THREE.Quaternion(),
  _ax = new THREE.Vector3();
function swing(bone, base, axis, angle) {
  bone.parent.getWorldQuaternion(_q1);
  _q2.setFromAxisAngle(axis, angle);
  _q3.copy(_q1).invert().multiply(_q2).multiply(_q1);
  bone.quaternion.copy(_q3).multiply(base);
}
function setupProcWalk(model, limbs, root) {
  const P = {};
  for (const k of ['legL', 'legR', 'armL', 'armR']) {
    const l = limbs[k];
    if (!l) continue;
    const a = model.getObjectByName(l[0]),
      b = model.getObjectByName(l[1]);
    if (a && b) P[k] = { a, b, a0: a.quaternion.clone(), b0: b.quaternion.clone() };
  }
  if (!P.legL || !P.legR) return null;
  root.updateMatrixWorld(true);
  // руки вытянуты вперёд — классическая поза зомби (из любой исходной позы: T, A, опущенные)
  for (const k of ['armL', 'armR']) {
    const L = P[k];
    if (!L) continue;
    const pa = L.a.getWorldPosition(new THREE.Vector3()),
      pb = L.b.getWorldPosition(new THREE.Vector3());
    const cur = pb.sub(pa).normalize();
    const target = new THREE.Vector3(k === 'armL' ? 0.15 : -0.15, -0.2, 1).normalize();
    const qw = new THREE.Quaternion().setFromUnitVectors(cur, target);
    const qp = L.a.parent.getWorldQuaternion(new THREE.Quaternion());
    L.a.quaternion.premultiply(qp.clone().invert().multiply(qw).multiply(qp));
    L.a0.copy(L.a.quaternion);
    root.updateMatrixWorld(true);
    // предплечье — продолжает плечо
    const pc = L.b.getWorldPosition(new THREE.Vector3()),
      hand = L.b.children.find((c) => c.isBone);
    if (hand) {
      const ph = hand.getWorldPosition(new THREE.Vector3());
      const cur2 = ph.sub(pc).normalize();
      const qw2 = new THREE.Quaternion().setFromUnitVectors(cur2, target);
      const qp2 = L.b.parent.getWorldQuaternion(new THREE.Quaternion());
      L.b.quaternion.premultiply(qp2.clone().invert().multiply(qw2).multiply(qp2));
      L.b0.copy(L.b.quaternion);
    }
  }
  const proc = {
    phase: Math.random() * 6,
    update(dt, k) {
      proc.phase += dt * 5.5 * k;
      const s = Math.sin(proc.phase),
        c = Math.cos(proc.phase);
      root.getWorldQuaternion(_q1);
      _ax.set(1, 0, 0).applyQuaternion(_q1);
      const ax = _ax.clone();
      swing(P.legL.a, P.legL.a0, ax, -s * 0.45);
      swing(P.legR.a, P.legR.a0, ax, s * 0.45);
      swing(P.legL.b, P.legL.b0, ax, Math.max(0, c) * 0.75);
      swing(P.legR.b, P.legR.b0, ax, Math.max(0, -c) * 0.75);
      if (P.armL) swing(P.armL.a, P.armL.a0, ax, s * 0.12 - 0.05);
      if (P.armR) swing(P.armR.a, P.armR.a0, ax, -s * 0.12 - 0.05);
    },
  };
  return proc;
}

// клон GLB-зомби, масштабированный под нужную высоту + невидимые хитбоксы (быстрый и точный рейкаст)
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
export function cloneCustomZombie(gltf, height, name, def) {
  const cfg = modelCfg[name] || {};
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const holder = new THREE.Group();
  body.add(holder);
  const model = SkeletonUtils.clone(gltf.scene);
  holder.add(model);
  holder.rotation.set(cfg.rotX || 0, cfg.rotY || 0, cfg.rotZ || 0);
  model.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.boundingBox = null;
      o.boundingSphere = null;
    }
  });
  // анимации
  const clips = gltf.userData.clips || {};
  let mixer = null,
    proc = null;
  const actions = {};
  const limbs = gltf.userData.limbs;
  if (limbs && (cfg.procedural || !clips.walk)) proc = setupProcWalk(model, limbs, root);
  const walkClip = proc ? null : clips.walk || clips.attack || gltf.animations[0] || null;
  if (walkClip) {
    mixer = new THREE.AnimationMixer(model);
    actions.walk = mixer.clipAction(walkClip);
    if (clips.attack && clips.attack !== walkClip) actions.attack = mixer.clipAction(clips.attack);
    if (clips.death) actions.death = mixer.clipAction(clips.death);
    actions.walk.play();
    mixer.update(0);
    if (actions.attack) {
      actions.attack.setLoop(THREE.LoopOnce, 1);
      actions.attack.clampWhenFinished = false;
    }
    if (actions.death) {
      actions.death.setLoop(THREE.LoopOnce, 1);
      actions.death.clampWhenFinished = true;
    }
  }
  if (proc) proc.update(0, 0);
  // габариты — по позе первого кадра анимации. Считаются один раз на тип (дорогой обход скелета),
  // затем берутся из кэша — так появление зомби не вызывает подлагиваний.
  const cacheKey = name + '|' + height;
  const cache = (gltf.userData.boxCache ||= {});
  let cached = cache[cacheKey];
  if (!cached) {
    holder.updateMatrixWorld(true);
    const bx = new THREE.Box3().setFromObject(holder);
    const spheres = [];
    model.traverse((o) => {
      if (o.isSkinnedMesh) {
        o.boundingBox = null;
        o.boundingSphere = null;
        o.computeBoundingSphere();
        const sph = o.boundingSphere.clone();
        sph.radius *= 1.6;
        spheres.push(sph);
      }
    });
    cached = cache[cacheKey] = { box: bx, spheres };
  }
  let si = 0;
  model.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.boundingBox = null;
      const sph = cached.spheres[si++];
      o.boundingSphere = sph ? sph.clone() : null;
    }
  });
  const box = cached.box;
  const size = box.getSize(new THREE.Vector3());
  const k = (height / Math.max(0.01, size.y)) * (cfg.scale || 1);
  holder.scale.setScalar(k);
  const c = box.getCenter(new THREE.Vector3());
  holder.position.set(-c.x * k, -box.min.y * k, -c.z * k);
  if (actions.walk) actions.walk.time = Math.random() * walkClip.duration;
  const mats = [];
  model.traverse((o) => {
    if (o.isMesh) {
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      for (const m of [].concat(o.material)) {
        mats.push(m);
        // модели без текстуры (белые) — окрашиваем цветом из sketchfab.json (color/colorMix)
        if (cfg.color && !m.map && m.color) m.color.lerp(new THREE.Color(cfg.color), cfg.colorMix ?? 0.75);
        if (def?.tint && m.color) m.color.lerp(new THREE.Color(def.tint), 0.35);
      }
    }
  });
  // хитбоксы
  const H = height * (cfg.scale || 1);
  const crawl = def?.id === 'crawler' && (size.z * k > H * 1.2 || cfg.crawl);
  const w = Math.max(0.35, Math.min(size.x, size.z) * k * 0.7) * (def?.build?.w || 1);
  const hit = [];
  // хитбоксы с запасом: у игрока камера на высоте ~1.7 м, а выстрел по горизонту
  // должен бить в тело зомби на расстоянии, а не пролетать над ним
  const bodyBox = new THREE.Mesh(boxGeo(1, 1, 1), hitMat);
  bodyBox.scale.set(w * 1.2, H * 0.98, w * 0.9);
  bodyBox.position.y = H * 0.49;
  const headBox = new THREE.Mesh(boxGeo(1, 1, 1), hitMat);
  const hs = Math.max(0.32, H * 0.2);
  headBox.scale.set(hs, hs * 1.15, hs);
  headBox.position.y = H * 0.93;
  if (crawl) {
    bodyBox.scale.set(w, H * 0.8, Math.max(0.8, size.z * k * 0.8));
    headBox.position.set(0, H * 0.7, size.z * k * 0.4);
  }
  bodyBox.userData.part = 'body';
  headBox.userData.part = 'head';
  body.add(bodyBox, headBox);
  hit.push(headBox, bodyBox);
  return { root, body, parts: {}, hit, mats, height: H, mixer, actions, proc, custom: true };
}

function visibleBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(),
    b = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (o.isSkinnedMesh && o.geometry?.attributes?.position) {
      // у скиннинговых мешей кэшированный boundingBox относится к другой позе/масштабу — считаем по вершинам с костями
      o.skeleton.update();
      const pa = o.geometry.attributes.position,
        st = Math.max(1, Math.floor(pa.count / 3000));
      for (let i = 0; i < pa.count; i += st)
        box.expandByPoint(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld));
      return;
    }
    b.setFromObject(o);
    box.union(b);
  });
  return box;
}

// Выравнивание оружия по линии прицеливания: ствол строго вдоль -Z по центру (x=0), без крена.
// yaw — по смещению ствола (передний срез) относительно ствольной коробки; roll — главная ось поперечного сечения средней части.
const _alP = new THREE.Vector3();
export function weaponAlignInfo(root) {
  root.updateMatrixWorld(true);
  const pts = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const pa = o.geometry.attributes.position,
      st = Math.max(1, Math.floor(pa.count / 2500));
    for (let i = 0; i < pa.count; i += st)
      pts.push(o.getVertexPosition(i, _alP).applyMatrix4(o.matrixWorld).clone());
  });
  if (pts.length < 50) return null;
  const bb = new THREE.Box3().setFromPoints(pts);
  const sz = bb.getSize(new THREE.Vector3());
  const slice = (a, b) => pts.filter((p) => p.z >= bb.min.z + sz.z * a && p.z <= bb.min.z + sz.z * b);
  const mean = (arr, k) => arr.reduce((s, p) => s + p[k], 0) / Math.max(1, arr.length);
  const front = slice(0, 0.08);
  const midAll = slice(0.35, 0.75);
  const ysM = midAll.map((p) => p.y).sort((x, y) => x - y);
  const yHalf = ysM[Math.floor(ysM.length * 0.5)] ?? 0;
  const midTop = midAll.filter((p) => p.y >= yHalf);
  const fx = mean(front, 'x'),
    fz = mean(front, 'z');
  const mx = mean(midTop, 'x'),
    mz = mean(midTop, 'z');
  const yaw = Math.atan2(fx - mx, -(fz - mz)); // >0: ствол уходит вправо
  // крен: главная ось сечения средней части (x,y)
  const cx = mean(midAll, 'x'),
    cy = mean(midAll, 'y');
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (const p of midAll) {
    const dx = p.x - cx,
      dy = p.y - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const roll = 0.5 * Math.atan2(2 * sxy, syy - sxx); // угол главной оси от вертикали
  return { yaw, roll, frontX: fx, width: sz.x, height: sz.y, elong: syy / Math.max(1e-9, sxx) };
}
// угол наклона верхнего профиля передней части оружия (после ориентации q): ствол → горизонталь
const _lvP = new THREE.Vector3();
export function levelAngle(pts, q) {
  let zmin = Infinity,
    zmax = -Infinity;
  const tp = new Float32Array(pts.length * 2);
  for (let i = 0; i < pts.length; i++) {
    _lvP.copy(pts[i]).applyQuaternion(q);
    tp[i * 2] = _lvP.z;
    tp[i * 2 + 1] = _lvP.y;
    if (_lvP.z < zmin) zmin = _lvP.z;
    if (_lvP.z > zmax) zmax = _lvP.z;
  }
  const len = zmax - zmin;
  if (!(len > 0)) return 0;
  const S = 12,
    top = new Array(S).fill(-Infinity);
  for (let i = 0; i < pts.length; i++) {
    const t = (tp[i * 2] - zmin) / len; // перед — минимальный z
    if (t > 0.4) continue;
    const k = Math.min(S - 1, Math.floor((t / 0.4) * S));
    if (tp[i * 2 + 1] > top[k]) top[k] = tp[i * 2 + 1];
  }
  let n = 0,
    sz = 0,
    sy = 0,
    szz = 0,
    szy = 0;
  for (let k = 0; k < S; k++) {
    if (!isFinite(top[k])) continue;
    const z = zmin + ((k + 0.5) / S) * 0.4 * len,
      y = top[k];
    n++;
    sz += z;
    sy += y;
    szz += z * z;
    szy += z * y;
  }
  if (n < 5) return 0;
  const den = n * szz - sz * sz;
  if (Math.abs(den) < 1e-12) return 0;
  const b = (n * szy - sz * sy) / den;
  return Math.atan(b);
}

// ориентация оружия: длинная ось → вперёд (-Z), ствол — у узкого конца, верх — по положению ствола
export function cloneCustomWeapon(gltf, length, name, melee = false) {
  const cfg = modelCfg[name] || {};
  const g = new THREE.Group();
  const holder = new THREE.Group();
  g.add(holder);
  const model = SkeletonUtils.clone(gltf.scene);
  holder.add(model);
  // анимация перезарядки из модели (магазин выходит/входит, затвор, патроны)
  let anim = null;
  const ra = gltf.userData?.reloadAnim;
  if (ra && !melee) {
    try {
      const rest = cfg.restAt === 'end' ? ra.end : ra.start;
      // поза для ориентации/хвата: начало общей дорожки (обычно «в руках»), а не начало окна перезарядки,
      // где FPS-риг уже задирает оружие; корпус потом фиксируется в этой позе (lockBody)
      const lock = cfg.lockBody !== false;
      const poseT = lock ? (cfg.poseT ?? (cfg.restAt === 'end' ? rest : 0)) : rest;
      const pa = poseAt(model, ra.clip, poseT);
      // поза покоя (без перезарядки) = чистая поза начала дорожки: в начале окна перезарядки у некоторых моделей барабан/затвор уже открыт
      anim = {
        mixer: pa.mixer,
        action: pa.action,
        start: ra.start,
        end: ra.end,
        rest: lock && cfg.restAt !== 'end' ? poseT : rest,
        t: poseT,
      };
    } catch (e) {
      anim = null;
    }
  }
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (o.isSkinnedMesh) o.skeleton.update();
  });
  // корпус оружия держим неподвижно относительно руки: анимации из FPS-ригов (MP5, SCAR, CS2) таскают
  // всё оружие за кистью аниматора, а у нас своя рука — двигаться должны только магазин/затвор/патроны
  if (anim && cfg.lockBody !== false) {
    const body = findBodyNode(model);
    if (body) {
      anim.model = model;
      anim.model0 = model.matrix.clone();
      anim.body = body;
      anim.bodyRest = model.matrixWorld.clone().invert().multiply(body.matrixWorld);
    }
  }
  // скрыть лишние части (сложенный приклад, сошки и т.п.) по regex из конфига
  if (cfg.hide) {
    const re = new RegExp(cfg.hide, 'i');
    model.traverse((o) => {
      if (o.isMesh && re.test(o.name || '')) o.visible = false;
    });
  }
  // кости лишних деталей (запасной магазин рядом с оружием) — схлопнуть в точку
  if (cfg.hideBones) {
    const re = new RegExp(cfg.hideBones, 'i'),
      hb = [];
    model.traverse((o) => {
      if (o.isBone && re.test(o.name || '')) hb.push(o);
    });
    for (const b of hb) b.scale.setScalar(1e-4);
    if (anim) anim.hideBones = hb;
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (o.isSkinnedMesh) o.skeleton.update();
    });
  }
  // запасные патроны/магазины, которые в позе покоя лежат в стороне от оружия, — показывать только во время перезарядки
  if (anim) {
    const main = new THREE.Box3(),
      parts = [];
    model.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const nm = (o.name || '') + ' ' + (o.parent?.name || '');
      if (RELOAD_PART_RE.test(nm) && !o.isSkinnedMesh) parts.push(o);
      else main.union(new THREE.Box3().setFromObject(o));
    });
    if (!main.isEmpty()) {
      const ms = main.getSize(new THREE.Vector3());
      main.expandByScalar(Math.max(ms.x, ms.y, ms.z) * 0.03);
      anim.loose = [];
      for (const o of parts) {
        const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
        if (!main.containsPoint(c)) {
          o.visible = false;
          anim.loose.push(o);
        }
      }
    }
  }
  // собрать вершины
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
  if (!pts.length) return { group: g, muzzle: new THREE.Object3D(), spinner: null, anim: null };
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
  // поперечное сечение у концов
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
    const area = others.reduce((s, o) => s * Math.max(1e-6, ext[o][1] - ext[o][0]), 1);
    return { area, ext };
  };
  const sLo = slice(true),
    sHi = slice(false);
  // огнестрел и клинки: вперёд — узкий конец (ствол / острие); бита, топор: вперёд — широкий конец (front: "wide")
  let frontIsHigh = cfg.front === 'wide' ? sHi.area > sLo.area : sHi.area < sLo.area;
  if (cfg.flip) frontIsHigh = !frontIsHigh;
  const V = cfg.up && cfg.up !== L ? cfg.up : size[others[0]] >= size[others[1]] ? others[0] : others[1];
  if (modelInfo[name])
    modelInfo[name].orient = {
      L,
      V,
      lo: +sLo.area.toPrecision(2),
      hi: +sHi.area.toPrecision(2),
      frontIsHigh,
    };
  const front = frontIsHigh ? sHi : sLo;
  const frontV = (front.ext[V][0] + front.ext[V][1]) / 2;
  let upSign = frontV >= (min[V] + max[V]) / 2 ? 1 : -1;
  if (melee) upSign = 1;
  if (cfg.flipUp) upSign = -upSign;
  const unit = (a, sgn) => new THREE.Vector3(a === 'x' ? sgn : 0, a === 'y' ? sgn : 0, a === 'z' ? sgn : 0);
  const f = unit(L, frontIsHigh ? 1 : -1);
  const u = unit(V, upSign);
  const r = new THREE.Vector3().crossVectors(f, u);
  // R * f = -Z, R * u = +Y, R * r = +X
  const Mm = new THREE.Matrix4().makeBasis(r, u, f);
  const Mt = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, -1),
  );
  const R = Mt.multiply(Mm.transpose());
  holder.quaternion.setFromRotationMatrix(R);
  if (cfg.roll) holder.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), cfg.roll);
  // автовыравнивание: верхняя линия ствола/кожуха (передние 40%) должна быть горизонтальной
  if (!melee && cfg.level === true) {
    const lv = levelAngle(pts, holder.quaternion);
    if (Math.abs(lv) > 0.03 && Math.abs(lv) < 0.42) holder.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), lv);
    if (modelInfo[name]?.orient) modelInfo[name].orient.level = +lv.toFixed(3);
  }
  if (cfg.pitch) holder.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), cfg.pitch);
  // выравнивание по линии прицеливания (иначе при прицеливании ствол смотрит чуть влево/вправо или оружие завалено набок)
  let align = null;
  if (!melee && !cfg.noAlign) {
    try {
      const a0 = weaponAlignInfo(holder);
      if (a0) {
        if (Math.abs(a0.yaw) > 0.008 && Math.abs(a0.yaw) < 0.12)
          holder.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a0.yaw);
        if (a0.elong >= 5 && Math.abs(a0.roll) > 0.025 && Math.abs(a0.roll) < 0.15)
          holder.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), a0.roll);
        align = { yaw: +a0.yaw.toFixed(3), roll: +a0.roll.toFixed(3) };
      }
    } catch (e) {
      align = null;
    }
  }
  const k = (length / len) * (cfg.scale || 1);
  holder.scale.setScalar(k);
  holder.updateMatrixWorld(true);
  const box = visibleBox(holder);
  const c = box.getCenter(new THREE.Vector3());
  // хват — примерно на 30% от задней части, верх оружия чуть выше руки
  const off = cfg.offset || [0, 0, 0];
  holder.position.set(
    -c.x + off[0],
    -box.max.y + (melee ? 0.03 : 0.06) + off[1],
    -c.z - (melee ? length * 0.35 : length * 0.18) + off[2],
  );
  if (melee) holder.position.y = -c.y + off[1];
  // ствол — строго по центру (x = 0): центр габаритов смещают рукоятки затвора, прицелы, магазины сбоку
  let barrelShift = 0;
  if (align) {
    const a1 = weaponAlignInfo(g);
    if (a1 && Math.abs(a1.frontX) < a1.width * 0.45) {
      barrelShift = a1.frontX;
      holder.position.x -= barrelShift;
    }
    align.frontX = +barrelShift.toFixed(4);
    if (modelInfo[name]) modelInfo[name].align = align;
  }
  g.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.frustumCulled = false;
    // оружие без текстуры (белое) — окрасить цветом из sketchfab.json
    if (cfg.color)
      for (const m of [].concat(o.material))
        if (m && !m.map && m.color && !m.userData.recolored) {
          m.color.lerp(new THREE.Color(cfg.color), cfg.colorMix ?? 0.85);
          m.userData.recolored = true;
        }
  });
  const muzzle = new THREE.Object3D();
  muzzle.position.set(
    align ? 0 : holder.position.x + c.x,
    holder.position.y + (box.max.y - (box.max.y - box.min.y) * 0.25),
    holder.position.z + box.min.z,
  );
  g.add(muzzle);
  // показать позу покоя (начало перезарядки) с зафиксированным корпусом
  if (anim && anim.t !== anim.rest) {
    const t0 = anim.t;
    anim.t = -1;
    setWeaponReloadAnim(anim, 0);
    if (!anim.body) anim.t = anim.rest;
    void t0;
  }
  return { group: g, muzzle, spinner: null, anim };
}
// Кадр перезарядки: u = 0..1 (0 и 1 — оружие в обычной позе)
const _bm1 = new THREE.Matrix4(),
  _bm2 = new THREE.Matrix4();
// узел, от которого зависит больше всего вершин корпуса (кость скиннинга или сам меш)
function findBodyNode(model) {
  const score = new Map();
  const add = (n, k) => score.set(n, (score.get(n) || 0) + k);
  model.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    const nm = (o.name || '') + ' ' + (o.parent?.name || '');
    if (RELOAD_PART_RE.test(nm) && !o.isSkinnedMesh) return;
    const g = o.geometry;
    if (o.isSkinnedMesh && g.attributes.skinIndex && g.attributes.skinWeight) {
      const si = g.attributes.skinIndex,
        sw = g.attributes.skinWeight,
        bones = o.skeleton.bones;
      const n = si.count,
        step = Math.max(1, Math.floor(n / 4000));
      for (let i = 0; i < n; i += step) {
        let bi = 0,
          bw = -1;
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k);
          if (w > bw) {
            bw = w;
            bi = si.getComponent(i, k);
          }
        }
        const b = bones[bi];
        if (!b || (ARM_BONE_RE.test(b.name || '') && !/weapon|gun/i.test(b.name || ''))) continue;
        if (RELOAD_PART_RE.test(b.name || '')) continue;
        add(b, step);
      }
    } else add(o, g.attributes.position.count);
  });
  let best = null,
    bs = 0;
  for (const [n, k] of score)
    if (k > bs) {
      bs = k;
      best = n;
    }
  return best;
}
export function setWeaponReloadAnim(anim, u) {
  if (!anim) return;
  const t = u <= 0 || u >= 1 ? anim.rest : anim.start + u * (anim.end - anim.start);
  if (Math.abs(t - anim.t) < 1e-4) return;
  anim.t = t;
  anim.action.time = t;
  anim.mixer.update(0);
  if (anim.body) {
    // компенсировать движение корпуса: X = model0 · B_rest · B_cur⁻¹
    const m = anim.model;
    m.updateMatrixWorld(true);
    _bm1.copy(m.matrixWorld).invert().multiply(anim.body.matrixWorld).invert();
    _bm2.copy(anim.model0).multiply(anim.bodyRest).multiply(_bm1);
    _bm2.decompose(m.position, m.quaternion, m.scale);
    m.updateMatrixWorld(true);
  }
  // запасной магазин скрыт только в позе покоя; во время перезарядки он участвует в анимации
  if (anim.hideBones && (u <= 0 || u >= 1)) for (const b of anim.hideBones) b.scale.setScalar(1e-4);
  if (anim.loose?.length) {
    const show = u > 0.03 && u < 0.97;
    for (const o of anim.loose) o.visible = show;
  }
}

// ======================= FPS-РИГ: руки и оружие из модели как вид от первого лица =======================
// Модели вида «FPS Character Animation Pack» содержат свои руки и набор клипов (idle/aim/fire/walk/run/equip/reload).
// В sketchfab.json: "fpsRig": { "eye": [x, y, z] (точка глаз в координатах модели), "forward": "+z" | "-z",
//                               "reload": [начало, конец] (окно клипа перезарядки, сек) }.
const RIG_CLIP_RE = {
  idle: /(^|[_|\s])idle$/i,
  aim: /idle[_ ]?aim$/i,
  fire: /(^|[_|\s])fire$/i,
  aimFire: /aim[_ ]?fire$/i,
  walk: /(^|[_|\s])walk$/i,
  walkAim: /walk[_ ]?aim$/i,
  run: /(^|[_|\s])run$/i,
  equip: /equip|draw/i,
  reload: /reload/i,
};
export function findRigClips(animations) {
  const out = {};
  for (const [k, re] of Object.entries(RIG_CLIP_RE)) {
    out[k] =
      animations.find(
        (a) =>
          a.duration > 0.05 &&
          re.test(a.name) &&
          !(k === 'fire' && /aim[_ ]?fire$/i.test(a.name)) &&
          !(k === 'idle' && /idle[_ ]?aim$/i.test(a.name)) &&
          !(k === 'walk' && /walk[_ ]?aim$/i.test(a.name)),
      ) || null;
  }
  out.aim ||= out.idle;
  out.aimFire ||= out.fire;
  out.walkAim ||= out.walk || out.aim;
  out.walk ||= out.idle;
  out.run ||= out.walk;
  return out;
}
export function hasFpsRig(name) {
  const gl = customModels[name];
  return !!(modelCfg[name]?.fpsRig && gl && findRigClips(gl.animations || []).idle);
}
// Контроллер клипов рига: плавные переходы, выстрел перезапускает клип отдачи, перезарядка идёт синхронно с таймером игры
export function createRigController(root, clips, cfg = {}) {
  const mixer = new THREE.AnimationMixer(root);
  const act = {};
  for (const [k, c] of Object.entries(clips)) if (c) act[k] = mixer.clipAction(c);
  for (const k of ['fire', 'aimFire', 'equip'])
    if (act[k]) act[k].setLoop(THREE.LoopOnce).clampWhenFinished = true;
  const rl = act.reload;
  const rr = cfg.reload || (rl ? [0, rl.getClip().duration] : [0, 0]);
  let cur = null,
    curKey = '',
    oneShot = 0,
    oneKey = '';
  const to = (key, fade = 0.18) => {
    const a = act[key];
    if (!a || key === curKey) return a;
    a.reset();
    a.enabled = true;
    a.setEffectiveTimeScale(1);
    a.setEffectiveWeight(1);
    a.play();
    if (cur && fade > 0) {
      a.fadeIn(fade);
      cur.fadeOut(fade);
    } else {
      for (const o of Object.values(act)) if (o !== a) o.stop();
    }
    cur = a;
    curKey = key;
    return a;
  };
  const ctl = {
    mixer,
    actions: act,
    reloadRange: rr,
    state: () => curKey,
    // выстрел: клип отдачи с начала (при очереди — каждый раз заново)
    fire(aiming) {
      const key = aiming && act.aimFire ? 'aimFire' : 'fire';
      if (!act[key]) return;
      if (curKey === key) act[key].reset().play();
      else to(key, 0.05);
      oneKey = key;
      oneShot = act[key].getClip().duration;
    },
    // доставание оружия
    equip() {
      if (!act.equip) return;
      for (const a of Object.values(act)) a.stop();
      cur = null;
      curKey = '';
      to('equip', 0);
      act.equip.setEffectiveTimeScale(cfg.equipSpeed || 1.6);
      oneKey = 'equip';
      oneShot = act.equip.getClip().duration / (cfg.equipSpeed || 1.6);
    },
    // s: { reloadU (-1 — нет перезарядки), ads (0..1), moving, sprint }
    update(dt, s) {
      // dt = 0 (стоп-кадр: пауза, отладочные снимки CI) — плавные переходы не продвинутся, поэтому
      // состояние меняем мгновенно, а разовые клипы (доставание, отдача) не ждём
      const frozen = !(dt > 0);
      if (frozen) oneShot = 0;
      if (s.reloadU >= 0 && rl) {
        if (curKey !== 'reload') {
          to('reload', frozen ? 0 : 0.12);
          oneShot = 0;
        }
        rl.setEffectiveTimeScale(0);
        rl.time = rr[0] + Math.min(1, Math.max(0, s.reloadU)) * (rr[1] - rr[0]);
      } else {
        if (oneShot > 0) oneShot -= dt;
        const busy = oneShot > 0 && curKey === oneKey;
        if (!busy) {
          const aim = s.ads > 0.5;
          const key = s.sprint && !aim ? 'run' : s.moving ? (aim ? 'walkAim' : 'walk') : aim ? 'aim' : 'idle';
          to(key, frozen ? 0 : curKey === 'reload' ? 0.25 : 0.18);
        }
      }
      mixer.update(dt);
    },
  };
  to('idle', 0);
  mixer.update(0);
  return ctl;
}
const _rigV = new THREE.Vector3();
// Клон рига, поставленный так, что точка глаз — в начале координат, взгляд — вдоль -Z (как у камеры вида от 1-го лица)
export function cloneFpsRig(gltf, name) {
  const cfg = modelCfg[name]?.fpsRig || {};
  const group = new THREE.Group();
  const model = SkeletonUtils.clone(gltf.scene);
  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.scale.set(1, 1, 1);
  const holder = new THREE.Group();
  holder.add(model);
  group.add(holder);
  // руки в риге — часть вида: вернуть видимость всем сеткам (при загрузке руки скрывались для обычного режима)
  model.traverse((o) => {
    if (!o.isMesh) return;
    const nm = (o.name || '') + ' ' + (o.parent?.name || '');
    o.visible = !/viewer|camera|helper|gizmo|crosshair|reticle|muzzle_?flash|^flash/i.test(nm);
    o.frustumCulled = false;
  });
  const clips = findRigClips(gltf.animations || []);
  const ctl = createRigController(model, clips, cfg);
  model.updateMatrixWorld(true);
  // точка глаз: из конфига или над головной костью
  let eye = null;
  if (Array.isArray(cfg.eye)) eye = new THREE.Vector3(...cfg.eye);
  else {
    let headBone = null;
    model.traverse((o) => {
      if (!headBone && o.isBone && /(^|[-_])(head|spine\.?006)/i.test(o.name) && !/^CB/i.test(o.name))
        headBone = o;
    });
    eye = headBone
      ? headBone.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.03, 0.06))
      : new THREE.Vector3(0, 1.6, 0);
  }
  const fwdPlusZ = (cfg.forward || '+z') === '+z';
  holder.rotation.set(0, fwdPlusZ ? Math.PI : 0, 0);
  holder.position.copy(eye).applyEuler(holder.rotation).multiplyScalar(-1);
  group.updateMatrixWorld(true);
  // корпус оружия (меши, скиннинг которых не на костях рук) и дульный срез: крайняя точка корпуса по направлению взгляда
  const gunMeshes = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const bones = o.skeleton?.bones || [];
    const armRig =
      bones.length && bones.filter((b) => ARM_BONE_RE.test(b.name || '')).length > bones.length * 0.2;
    if (!armRig) gunMeshes.push(o);
  });
  let muzzle = new THREE.Vector3(0.12, -0.12, -0.8),
    best = Infinity;
  const gunBox = new THREE.Box3();
  for (const m of gunMeshes) {
    const pa = m.geometry.attributes.position,
      st = Math.max(1, Math.floor(pa.count / 3000));
    for (let i = 0; i < pa.count; i += st) {
      const p = m.getVertexPosition(i, _rigV).applyMatrix4(m.matrixWorld);
      gunBox.expandByPoint(p);
      if (p.z < best) {
        best = p.z;
        muzzle = p.clone();
      }
    }
  }
  // кость корпуса оружия — к ней крепим вспышку, чтобы она следовала за отдачей и движениями рук
  let gunBone = null;
  for (const m of gunMeshes) {
    for (const b of m.skeleton?.bones || [])
      if (!gunBone && /grip|body|weapon|gun|root/i.test(b.name) && !/^_?rootJoint$/i.test(b.name))
        gunBone = b;
  }
  return { group, model, controller: ctl, muzzle, gunBone, gunBox, clips: Object.keys(ctl.actions) };
}

// ======================= 3D-ПЕРСОНАЖ ИГРОКА (3-е ЛИЦО И МАГАЗИН ОДЕЖДЫ) =======================
function clipHasLegStride(clip, limbs) {
  if (!clip) return false;
  // Исключаем клипы в T-позе ("tpose walk") и танцевальные эмоуты ("groovy", "dance"), чтобы руки персонажа держали оружие
  if (/tpose|t[-_ ]pose|dance|emote|groovy|taunt/i.test(clip.name || '')) return false;
  const legNames = new Set([...(limbs?.legL || []), ...(limbs?.legR || [])].map((s) => s.toLowerCase()));
  let maxDelta = 0;
  for (const tr of clip.tracks) {
    if (!tr.name.endsWith('.quaternion')) continue;
    const boneName = tr.name.slice(0, -11).split(/[/.]/).pop().toLowerCase();
    const isLeg = legNames.has(boneName) || /upleg|thigh|calf|shin|leg|hip/i.test(boneName);
    if (!isLeg) continue;
    const v = tr.values;
    if (v.length < 8) continue;
    for (let i = 4; i < v.length; i += 4) {
      const dot = Math.abs(v[0] * v[i] + v[1] * v[i + 1] + v[2] * v[i + 2] + v[3] * v[i + 3]);
      const ang = 2 * Math.acos(Math.min(1, dot));
      if (ang > maxDelta) maxDelta = ang;
    }
  }
  return maxDelta > 0.16;
}

function detectHumanoidYaw(model, limbs) {
  if (!limbs) return 0;
  model.updateMatrixWorld(true);
  const pair =
    limbs.armL && limbs.armR
      ? [limbs.armL[0], limbs.armR[0]]
      : limbs.legL && limbs.legR
        ? [limbs.legL[0], limbs.legR[0]]
        : null;
  if (!pair) return 0;
  const bL = model.getObjectByName(pair[0]),
    bR = model.getObjectByName(pair[1]);
  if (!bL || !bR) return 0;
  const pL = bL.getWorldPosition(new THREE.Vector3());
  const pR = bR.getWorldPosition(new THREE.Vector3());
  const left = pL.sub(pR);
  left.y = 0;
  if (left.lengthSq() < 1e-6) return 0;
  left.normalize();
  // В правой системе координат: LEFT × UP = направление ВПЕРЁД (грудь/лицо персонажа)
  const fwd = new THREE.Vector3().crossVectors(left, new THREE.Vector3(0, 1, 0)).normalize();
  return -Math.atan2(fwd.x, fwd.z);
}

function isTwoHandedWeaponDef(wDef) {
  if (!wDef) return false;
  if (wDef.cat === 'pistol') return false;
  if (wDef.cat === 'melee') return wDef.id === 'chainsaw';
  return true;
}

function findPlayerHandNodes(model, limbs) {
  let handR = null,
    handL = null,
    armRUpper = null,
    armRLower = null,
    armLUpper = null,
    armLLower = null;
  let ikHandR = null,
    ikHandL = null,
    tipR = null,
    tipL = null;
  let wristR = null,
    wristL = null,
    rMid = null,
    rIndex = null,
    rPinky = null,
    rThumb = null,
    lMid = null;

  if (limbs?.armR) {
    armRUpper = model.getObjectByName(limbs.armR[0]) || null;
    armRLower = model.getObjectByName(limbs.armR[1]) || null;
    if (armRLower) {
      handR =
        armRLower.children.find((c) => c.isBone && !/twist|roll/i.test(c.name)) ||
        armRLower.children.find((c) => c.isBone) ||
        null;
      let cur = handR || armRLower;
      for (let i = 0; i < 4 && cur; i++) {
        const next = cur.children.find(
          (c) =>
            c.isBone &&
            /fix|wrist|hand/i.test(c.name) &&
            !/thumb|index|middle|ring|pinky|f_|metacarp/i.test(c.name),
        );
        if (!next) break;
        cur = next;
      }
      tipR = cur;
    }
  }
  if (limbs?.armL) {
    armLUpper = model.getObjectByName(limbs.armL[0]) || null;
    armLLower = model.getObjectByName(limbs.armL[1]) || null;
    if (armLLower) {
      handL =
        armLLower.children.find((c) => c.isBone && !/twist|roll/i.test(c.name)) ||
        armLLower.children.find((c) => c.isBone) ||
        null;
      let cur = handL || armLLower;
      for (let i = 0; i < 4 && cur; i++) {
        const next = cur.children.find(
          (c) =>
            c.isBone &&
            /fix|wrist|hand/i.test(c.name) &&
            !/thumb|index|middle|ring|pinky|f_|metacarp/i.test(c.name),
        );
        if (!next) break;
        cur = next;
      }
      tipL = cur;
    }
  }

  model.traverse((b) => {
    if (!b.isBone) return;
    const n = b.name;
    if (/^ikarmr/i.test(n)) ikHandR = b;
    if (/^ikarml/i.test(n)) ikHandL = b;
    if (!wristR && /(righthand|r_wrist|^handr)/i.test(n) && !/thumb|index|middle|ring|pinky|end/i.test(n))
      wristR = b;
    if (!wristL && /(lefthand|l_wrist|^handl)/i.test(n) && !/thumb|index|middle|ring|pinky|end/i.test(n))
      wristL = b;
    if (!rMid && /(righthandmiddle1|^r_middle1|^f_middle01r)/i.test(n)) rMid = b;
    if (!rIndex && /(righthandindex1|^r_index1|^f_index01r)/i.test(n)) rIndex = b;
    if (!rPinky && /(righthandpinky1|^r_pinky1|^f_pinky01r)/i.test(n)) rPinky = b;
    if (!rThumb && /(righthandthumb2|^r_thumb2|^thumb02r)/i.test(n)) rThumb = b;
    if (!lMid && /(lefthandmiddle1|^l_middle1|^f_middle01l)/i.test(n)) lMid = b;
  });
  if (!rThumb) {
    model.traverse((b) => {
      if (b.isBone && !rThumb && /(righthandthumb1|^r_thumb1|^thumb01r|^metacarpals0r)/i.test(b.name))
        rThumb = b;
    });
  }
  if (!wristR) wristR = handR || tipR || armRLower;
  if (!wristL) wristL = handL || tipL || armLLower;

  const fingerBonesR = [];
  if (wristR) {
    wristR.traverse((b) => {
      if (!b.isBone || b === wristR) return;
      const n = b.name;
      if (/(end|tip|4_|_04$|4$)/i.test(n)) return;
      if (/(thumb|index|middle|ring|pinky|f_)/i.test(n)) {
        const isThumb = /thumb|metacarpals0/i.test(n);
        fingerBonesR.push({ bone: b, bindQ: b.quaternion.clone(), isThumb });
      }
    });
  }

  return {
    handR: wristR || tipR || handR || armRLower,
    handL: wristL || tipL || handL || null,
    wristR,
    wristL,
    rMid,
    rIndex,
    rPinky,
    rThumb,
    lMid,
    fingerBonesR,
    armRUpper,
    armRLower,
    armLUpper,
    armLLower,
    ikHandR,
    ikHandL,
    tipR,
    tipL,
  };
}

function setupPlayerProcRig(model, limbs, root, handNodes) {
  const P = {};
  for (const k of ['legL', 'legR', 'armL', 'armR']) {
    const l = limbs?.[k];
    if (!l) continue;
    const a = model.getObjectByName(l[0]),
      b = model.getObjectByName(l[1]);
    if (a && b)
      P[k] = {
        a,
        b,
        bindA: a.quaternion.clone(),
        bindB: b.quaternion.clone(),
        a0: a.quaternion.clone(),
        b0: b.quaternion.clone(),
      };
  }
  if (!P.legL || !P.legR) return null;

  const poseArm = (L, localUpperDir, localForeDir) => {
    if (!L) return;
    L.a.quaternion.copy(L.bindA);
    L.b.quaternion.copy(L.bindB);
    root.updateMatrixWorld(true);
    const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
    const upperDir = localUpperDir.clone().normalize().applyQuaternion(rootQ);
    const foreDir = localForeDir.clone().normalize().applyQuaternion(rootQ);
    const pa = L.a.getWorldPosition(new THREE.Vector3()),
      pb = L.b.getWorldPosition(new THREE.Vector3());
    const cur = pb.sub(pa);
    if (cur.lengthSq() > 1e-6) {
      cur.normalize();
      const qw = new THREE.Quaternion().setFromUnitVectors(cur, upperDir);
      const qp = L.a.parent.getWorldQuaternion(new THREE.Quaternion());
      L.a.quaternion.premultiply(qp.clone().invert().multiply(qw).multiply(qp));
      L.a0.copy(L.a.quaternion);
      root.updateMatrixWorld(true);
    }
    let hand =
      (handNodes && (L === P.armR ? handNodes.tipR : handNodes.tipL)) || L.b.children.find((c) => c.isBone);
    if (hand) {
      const pc = L.b.getWorldPosition(new THREE.Vector3());
      let ph = hand.getWorldPosition(new THREE.Vector3());
      if (ph.distanceTo(pc) < 0.05 && hand.children?.[0]?.isBone) {
        hand = hand.children[0];
        ph = hand.getWorldPosition(new THREE.Vector3());
      }
      const cur2 = ph.sub(pc);
      if (cur2.lengthSq() > 1e-6) {
        cur2.normalize();
        const qw2 = new THREE.Quaternion().setFromUnitVectors(cur2, foreDir);
        const qp2 = L.b.parent.getWorldQuaternion(new THREE.Quaternion());
        L.b.quaternion.premultiply(qp2.clone().invert().multiply(qw2).multiply(qp2));
        L.b0.copy(L.b.quaternion);
        root.updateMatrixWorld(true);
      }
    }
  };

  let curStanceMode = '';
  const setStance = (mode) => {
    const m = typeof mode === 'string' ? mode : mode ? 'two' : 'pistol';
    if (curStanceMode === m) return;
    curStanceMode = m;
    if (m === 'two') {
      // Двуручный хват автомата/винтовки: правая рука чуть правее корпуса, левая поддерживает цевьё
      poseArm(P.armR, new THREE.Vector3(-0.22, -0.46, 0.78), new THREE.Vector3(0.05, 0.14, 0.99));
      poseArm(P.armL, new THREE.Vector3(-0.4, -0.48, 0.76), new THREE.Vector3(-0.46, 0.14, 0.88));
    } else if (m === 'melee') {
      // Боевая стойка ближнего боя: правая рука вынесена вправо наготове, левая в защитной стойке
      poseArm(P.armR, new THREE.Vector3(-0.28, -0.46, 0.74), new THREE.Vector3(0.04, 0.22, 0.97));
      poseArm(P.armL, new THREE.Vector3(0.18, -0.78, 0.42), new THREE.Vector3(-0.18, -0.1, 0.98));
    } else {
      // Одноручный хват пистолета: правая рука вынесена вперёд-вправо
      poseArm(P.armR, new THREE.Vector3(-0.24, -0.38, 0.85), new THREE.Vector3(-0.02, 0.12, 0.99));
      poseArm(P.armL, new THREE.Vector3(0.16, -0.84, 0.34), new THREE.Vector3(-0.12, -0.3, 0.92));
    }
  };
  setStance('two');

  const _ikTmp = new THREE.Vector3();
  const _ikElbow = new THREE.Vector3();
  const _ikTip = new THREE.Vector3();
  const _ikFore = new THREE.Vector3();
  const _ikWrist = new THREE.Vector3();
  const _ikMid = new THREE.Vector3();
  const _ikCur = new THREE.Vector3();
  const _ikParentQ = new THREE.Quaternion();
  const _ikDeltaQ = new THREE.Quaternion();
  const ikBindR = handNodes?.ikHandR ? handNodes.ikHandR.quaternion.clone() : null;
  const ikBindL = handNodes?.ikHandL ? handNodes.ikHandL.quaternion.clone() : null;

  const syncSingleIkHand = (ikBone, ikBindQ, elbowBone, tipBone, wristBone, midBone) => {
    if (!ikBone || !tipBone || !ikBone.parent) return;
    if (ikBindQ) ikBone.quaternion.copy(ikBindQ);
    tipBone.getWorldPosition(_ikTmp);
    ikBone.parent.worldToLocal(_ikTmp);
    ikBone.position.copy(_ikTmp);
    if (elbowBone && wristBone && midBone) {
      ikBone.updateMatrixWorld(true);
      elbowBone.getWorldPosition(_ikElbow);
      tipBone.getWorldPosition(_ikTip);
      _ikFore.subVectors(_ikTip, _ikElbow);
      wristBone.getWorldPosition(_ikWrist);
      midBone.getWorldPosition(_ikMid);
      _ikCur.subVectors(_ikMid, _ikWrist);
      if (_ikFore.lengthSq() > 1e-6 && _ikCur.lengthSq() > 1e-6) {
        _ikFore.normalize();
        _ikCur.normalize();
        _ikDeltaQ.setFromUnitVectors(_ikCur, _ikFore);
        ikBone.parent.getWorldQuaternion(_ikParentQ);
        ikBone.quaternion.premultiply(_ikParentQ.clone().invert().multiply(_ikDeltaQ).multiply(_ikParentQ));
        ikBone.updateMatrixWorld(true);
      }
    }
  };

  const syncIkHands = () => {
    syncSingleIkHand(
      handNodes?.ikHandR,
      ikBindR,
      P.armR?.b,
      handNodes?.tipR,
      handNodes?.wristR,
      handNodes?.rMid,
    );
    syncSingleIkHand(
      handNodes?.ikHandL,
      ikBindL,
      P.armL?.b,
      handNodes?.tipL,
      handNodes?.wristL,
      handNodes?.lMid,
    );
  };
  syncIkHands();

  const proc = {
    phase: 0,
    moveBlend: 0,
    breath: Math.random() * 6,
    setStance,
    syncIkHands,
    P,
    update(dt, moveK, pitch = 0, crouchK = 0, airK = 0, actionKick = 0) {
      proc.breath += dt * 2.2;
      const targetBlend = Math.min(1.35, Math.max(0, moveK));
      proc.moveBlend += (targetBlend - proc.moveBlend) * Math.min(1, dt * 10);
      if (proc.moveBlend > 0.02) proc.phase += dt * (4.6 + proc.moveBlend * 3.4);
      const amp = proc.moveBlend * (1 - airK * 0.55);
      const s = Math.sin(proc.phase) * amp;
      const c = Math.cos(proc.phase) * amp;
      root.getWorldQuaternion(_q1);
      const ax = _ax.set(1, 0, 0).applyQuaternion(_q1).clone();
      const crouchHip = crouchK * 0.55 + airK * 0.35;
      const crouchKnee = crouchK * 0.95 + airK * 0.65;
      swing(P.legL.a, P.legL.a0, ax, -s * 0.52 - crouchHip);
      swing(P.legR.a, P.legR.a0, ax, s * 0.52 - crouchHip);
      swing(P.legL.b, P.legL.b0, ax, Math.max(0, c) * 0.82 + crouchKnee);
      swing(P.legR.b, P.legR.b0, ax, Math.max(0, -c) * 0.82 + crouchKnee);
      const twoHanded = curStanceMode === 'two';
      const aimPitch = -Math.max(-0.75, Math.min(0.75, pitch)) * (curStanceMode === 'melee' ? 0.35 : 0.58);
      const idleSway = Math.sin(proc.breath) * 0.022;
      if (P.armR) {
        P.armR.b.quaternion.copy(P.armR.b0);
        swing(P.armR.a, P.armR.a0, ax, aimPitch - actionKick * 0.28 + s * 0.06 + idleSway);
      }
      if (P.armL) {
        P.armL.b.quaternion.copy(P.armL.b0);
        const lMul = twoHanded ? 0.85 : 0.2;
        swing(
          P.armL.a,
          P.armL.a0,
          ax,
          aimPitch * lMul - actionKick * (twoHanded ? 0.18 : 0.04) - s * (twoHanded ? 0.08 : 0.26) - idleSway,
        );
      }
      syncIkHands();
    },
  };
  return proc;
}

function buildProceduralPlayer(palette = {}, height = 1.78) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const s = height / 1.78;
  const mCloth = mat(palette.cloth ?? 0x4b5838, { roughness: 0.78 });
  const mVest = mat(palette.vest ?? 0x2a3122, { roughness: 0.65, metalness: 0.2 });
  const mPants = mat(palette.pants ?? 0x343d29, { roughness: 0.82 });
  const mHelmet = mat(palette.helmet ?? 0x3b462e, { roughness: 0.5, metalness: 0.3 });
  const mVisor = mat(palette.visor ?? 0x24343f, {
    roughness: 0.2,
    metalness: 0.75,
    emissive: palette.visor ?? 0x112233,
    emissiveIntensity: 0.25,
  });
  const mSkin = mat(palette.skin ?? 0xd2a684, { roughness: 0.75 });
  const mBoot = mat(0x181a1d, { roughness: 0.7 });

  const hip = new THREE.Group();
  hip.position.y = 0.92 * s;
  body.add(hip);
  part(boxGeo(0.36 * s, 0.16 * s, 0.22 * s), mPants, 0, 0, 0, hip);
  const torso = new THREE.Group();
  torso.position.y = 0.08 * s;
  hip.add(torso);
  part(boxGeo(0.4 * s, 0.48 * s, 0.24 * s), mCloth, 0, 0.24 * s, 0, torso);
  part(boxGeo(0.43 * s, 0.36 * s, 0.27 * s), mVest, 0, 0.25 * s, 0.01 * s, torso);
  // тактический рюкзак / баллон на спине (-Z, так как лицо в +Z)
  part(boxGeo(0.28 * s, 0.34 * s, 0.13 * s), mVest, 0, 0.26 * s, -0.18 * s, torso);

  const head = new THREE.Group();
  head.position.y = 0.52 * s;
  torso.add(head);
  part(boxGeo(0.22 * s, 0.24 * s, 0.22 * s), mSkin, 0, 0.12 * s, 0, head);
  part(boxGeo(0.25 * s, 0.15 * s, 0.25 * s), mHelmet, 0, 0.19 * s, -0.01 * s, head);
  part(boxGeo(0.21 * s, 0.08 * s, 0.04 * s), mVisor, 0, 0.14 * s, 0.115 * s, head);

  const makeLeg = (x) => {
    const u = new THREE.Group();
    u.position.set(x * s, -0.04 * s, 0);
    hip.add(u);
    part(boxGeo(0.15 * s, 0.44 * s, 0.16 * s), mPants, 0, -0.22 * s, 0, u);
    const l = new THREE.Group();
    l.position.y = -0.44 * s;
    u.add(l);
    part(boxGeo(0.13 * s, 0.4 * s, 0.14 * s), mPants, 0, -0.2 * s, 0, l);
    part(boxGeo(0.14 * s, 0.1 * s, 0.22 * s), mBoot, 0, -0.41 * s, 0.03 * s, l);
    return { u, l };
  };
  const legL = makeLeg(0.1),
    legR = makeLeg(-0.1);

  const makeArm = (x) => {
    const u = new THREE.Group();
    u.position.set(x * s, 0.44 * s, 0);
    torso.add(u);
    part(boxGeo(0.12 * s, 0.3 * s, 0.12 * s), mCloth, 0, -0.15 * s, 0, u);
    const l = new THREE.Group();
    l.position.y = -0.28 * s;
    u.add(l);
    part(boxGeo(0.1 * s, 0.28 * s, 0.1 * s), mCloth, 0, -0.14 * s, 0, l);
    const hand = new THREE.Object3D();
    hand.position.set(0, -0.27 * s, 0.02 * s);
    l.add(hand);
    part(boxGeo(0.085 * s, 0.09 * s, 0.09 * s), mBoot, 0, -0.27 * s, 0.01 * s, l);
    return { u, l, hand };
  };
  const armL = makeArm(0.26),
    armR = makeArm(-0.26);

  let phase = 0,
    blend = 0,
    breath = 0,
    stanceMode = 'two';
  const updateProc = (dt, moveK, pitch = 0, crouchK = 0, airK = 0, actionKick = 0, meleePose = null) => {
    breath += dt * 2.2;
    blend += (Math.min(1.35, Math.max(0, moveK)) - blend) * Math.min(1, dt * 10);
    if (blend > 0.02) phase += dt * (4.8 + blend * 3.4);
    const amp = blend * (1 - airK * 0.5);
    const sw = Math.sin(phase) * amp,
      cw = Math.cos(phase) * amp;
    const twoHanded = stanceMode === 'two';
    hip.position.y = (0.92 - crouchK * 0.28) * s + Math.abs(sw) * 0.025 * s;
    torso.rotation.x = crouchK * 0.25 + blend * 0.08 + (meleePose ? meleePose.torsoLean : 0);
    torso.rotation.y = meleePose ? meleePose.torsoYaw : 0;
    legL.u.rotation.x = -sw * 0.55 - crouchK * 0.55;
    legR.u.rotation.x = sw * 0.55 - crouchK * 0.55;
    legL.l.rotation.x = Math.max(0, cw) * 0.8 + crouchK * 0.95;
    legR.l.rotation.x = Math.max(0, -cw) * 0.8 + crouchK * 0.95;
    const aim = -Math.max(-0.75, Math.min(0.75, pitch)) * (stanceMode === 'melee' ? 0.35 : 0.65);
    const basePitch = twoHanded ? -1.05 : stanceMode === 'melee' ? -0.92 : -1.16;
    armR.u.rotation.x =
      basePitch + aim - actionKick * 0.32 + (meleePose ? meleePose.armPitch : 0) + Math.sin(breath) * 0.02;
    armR.u.rotation.y = (stanceMode === 'melee' ? -0.18 : 0) + (meleePose ? meleePose.armYaw : 0);
    armR.u.rotation.z = twoHanded ? 0.04 : -0.06;
    armR.l.rotation.x =
      (twoHanded ? -0.38 : stanceMode === 'melee' ? -0.46 : -0.26) + (meleePose ? meleePose.lunge * 0.38 : 0);
    if (twoHanded) {
      armL.u.rotation.x = -1.0 + aim * 0.85 - actionKick * 0.2;
      armL.u.rotation.y = -0.46;
      armL.l.rotation.x = -0.45;
    } else {
      armL.u.rotation.x = -0.42 - sw * 0.26;
      armL.u.rotation.y = -0.14;
      armL.l.rotation.x = -0.34;
    }
  };
  updateProc(0, 0, 0, 0, 0, 0, null);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  return {
    root,
    body,
    handR: armR.hand,
    handL: armL.hand,
    armRUpper: armR.u,
    armRLower: armR.l,
    setStance: (m) => {
      stanceMode = typeof m === 'string' ? m : m ? 'two' : 'pistol';
    },
    updateProc,
  };
}

const _handWorld = new THREE.Vector3();
const _knuckleWorld = new THREE.Vector3();
const _thumbWorld = new THREE.Vector3();
const _pinkyWorld = new THREE.Vector3();
const _elbowWorld = new THREE.Vector3();
const _shoulderWorld = new THREE.Vector3();
const _leftHandWorld = new THREE.Vector3();
const _handFwd = new THREE.Vector3();
const _thumbSide = new THREE.Vector3();
const _palmIn = new THREE.Vector3();
const _upperVec = new THREE.Vector3();
const _foreVec = new THREE.Vector3();
const _hingeAxis = new THREE.Vector3();
const _curlAxis = new THREE.Vector3();
const _gripWorld = new THREE.Vector3();
const _worldAxisX = new THREE.Vector3();
const _worldAxisY = new THREE.Vector3();
const _rootRight = new THREE.Vector3();
const _rootUp = new THREE.Vector3();
const _rootFwd = new THREE.Vector3();

function computeMeleeStrikePose(u, wDef, combo) {
  let swing = 0;
  let lunge = 0;
  if (u < 0.2) {
    const kW = Math.sin((u / 0.2) * (Math.PI * 0.5));
    swing = -0.48 * kW;
    lunge = -0.18 * kW;
  } else if (u < 0.58) {
    const tS = (u - 0.2) / 0.38;
    const kS = tS * tS * (3 - 2 * tS);
    swing = -0.48 + 1.48 * kS;
    lunge = -0.18 * (1 - kS) + Math.sin(tS * Math.PI) * 0.82;
  } else {
    const tR = (u - 0.58) / 0.42;
    const kR = 1 - tR * tR * (3 - 2 * tR);
    swing = kR;
    lunge = kR * 0.16;
  }

  const wid = wDef?.id || 'knife';
  const heavyChop = wid === 'axe' || wid === 'sledgehammer';
  if (heavyChop) {
    return {
      swing,
      lunge,
      armPitch: swing < 0 ? swing * 1.45 : swing * 0.72,
      armYaw: swing * 0.48,
      torsoYaw: swing * 0.3,
      torsoLean: Math.max(0, swing) * 0.18 - (swing < 0 ? -swing * 0.08 : 0),
      wristPitch: swing * 1.24,
      wristYaw: swing * 0.34,
      wristRoll: -0.16 + swing * 0.24,
    };
  }
  if (combo === 1) {
    if (wid === 'knife') {
      // Второй удар ножом — стремительный выпад/обратный порез вперёд
      return {
        swing,
        lunge: lunge * 1.15 + Math.max(0, swing) * 0.25,
        armPitch: swing * 0.32,
        armYaw: 0.22 - swing * 0.54,
        torsoYaw: swing * 0.24,
        torsoLean: Math.max(0, swing) * 0.16,
        wristPitch: swing * 1.18,
        wristYaw: -swing * 0.36,
        wristRoll: 0.38 * Math.max(0, swing),
      };
    }
    // Обратный рубящий взмах слева направо (катана, мачете, бита)
    return {
      swing,
      lunge,
      armPitch: swing * 0.54,
      armYaw: 0.32 - swing * 0.88,
      torsoYaw: -swing * 0.32,
      torsoLean: Math.max(0, swing) * 0.14,
      wristPitch: swing * 1.12,
      wristYaw: -swing * 0.66,
      wristRoll: 0.48 * Math.max(0, swing),
    };
  }
  // Диагональный рубящий удар сверху-справа налево
  return {
    swing,
    lunge,
    armPitch: swing < 0 ? swing * 1.12 : swing * 0.64,
    armYaw: swing * 0.86,
    torsoYaw: swing * 0.34,
    torsoLean: Math.max(0, swing) * 0.15,
    wristPitch: swing * 1.18,
    wristYaw: swing * 0.64,
    wristRoll: -0.34 * Math.max(0, swing),
  };
}

export function clonePlayerModel(outfit, height = 1.78) {
  const id = typeof outfit === 'string' ? outfit : outfit?.id || 'ksk';
  const name = 'player_' + id;
  const gltf = customModels[name];
  const cfg = modelCfg[name] || {};

  let root,
    body,
    mixer = null,
    procRig = null,
    fallbackProc = null,
    fallbackStance = null,
    isCustom = false;
  let handNodes = null;
  const actions = {};

  if (gltf) {
    isCustom = true;
    root = new THREE.Group();
    body = new THREE.Group();
    root.add(body);
    const holder = new THREE.Group();
    body.add(holder);
    const model = SkeletonUtils.clone(gltf.scene);
    holder.add(model);
    model.traverse((o) => {
      if (o.isSkinnedMesh) {
        o.boundingBox = null;
        o.boundingSphere = null;
        o.frustumCulled = false;
      }
      if (o.isMesh) {
        const matName = (Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || '';
        const meshTag = ((o.name || '') + ' ' + matName).toLowerCase();
        // Скрыть запечённые в модель пистолеты/ножи (например, в player_specops), чтобы в руке было только текущее оружие игрока
        if (/\b(pistol|rifle|gun|knife|bullet|shell|clip)\b|_(pistol|knife)_/i.test(meshTag)) {
          o.visible = false;
        }
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });

    const limbs = gltf.userData.limbs;
    handNodes = findPlayerHandNodes(model, limbs);
    const autoYaw = cfg.rotY !== undefined ? cfg.rotY : detectHumanoidYaw(model, limbs);
    holder.rotation.set(cfg.rotX || 0, autoYaw, cfg.rotZ || 0);

    const clips = gltf.userData.clips || {};
    const hasWalkStride = clipHasLegStride(clips.walk, limbs) || clipHasLegStride(clips.run, limbs);

    if (hasWalkStride && !cfg.procedural) {
      mixer = new THREE.AnimationMixer(model);
      const walkClip = clipHasLegStride(clips.walk, limbs) ? clips.walk : clips.run;
      if (walkClip) actions.walk = mixer.clipAction(walkClip);
      if (clips.run && clips.run !== walkClip && clipHasLegStride(clips.run, limbs))
        actions.run = mixer.clipAction(clips.run);
      if (clips.idle && clips.idle !== walkClip) actions.idle = mixer.clipAction(clips.idle);
      if (actions.idle) {
        actions.idle.play();
        if (actions.walk) {
          actions.walk.play();
          actions.walk.setEffectiveWeight(0);
        }
        if (actions.run) {
          actions.run.play();
          actions.run.setEffectiveWeight(0);
        }
      } else if (actions.walk) {
        actions.walk.play();
      }
      mixer.update(0);
    } else if (limbs) {
      procRig = setupPlayerProcRig(model, limbs, root, handNodes);
      if (procRig) procRig.update(0, 0, 0, 0, 0, 0);
    } else if (gltf.animations[0]) {
      mixer = new THREE.AnimationMixer(model);
      actions.idle = mixer.clipAction(gltf.animations[0]);
      actions.idle.play();
      mixer.update(0);
    }

    holder.updateMatrixWorld(true);
    // Игнорировать крошечные оторванные детали высоко над шлемом (например, маячок на player_hazmat), чтобы рост персонажа был точным
    const meshBoxes = [];
    holder.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const mb = new THREE.Box3().setFromObject(o);
      if (!mb.isEmpty()) {
        const verts = o.geometry?.attributes?.position?.count || 0;
        meshBoxes.push({ o, mb, verts });
      }
    });
    if (meshBoxes.length > 2) {
      const sortedTops = meshBoxes
        .filter((m) => m.verts >= 80)
        .map((m) => m.mb.max.y)
        .sort((a, b) => a - b);
      const bodyTop = sortedTops.length ? sortedTops[sortedTops.length - 1] : Infinity;
      for (const m of meshBoxes) {
        if (m.verts < 160 && m.mb.min.y > bodyTop + 0.25) {
          m.o.visible = false;
          m.o.removeFromParent();
        }
      }
    }

    const bx = visibleBox(holder);
    const sz = bx.getSize(new THREE.Vector3());
    if (sz.y > 1e-3) {
      const k = (height / sz.y) * (cfg.scale || 1);
      holder.scale.setScalar(k);
      holder.updateMatrixWorld(true);
      const bx2 = visibleBox(holder);
      const c = bx2.getCenter(new THREE.Vector3());
      holder.position.set(-c.x, -bx2.min.y, -c.z);
    }
  } else {
    const built = buildProceduralPlayer(outfit?.palette, height);
    root = built.root;
    body = built.body;
    fallbackProc = built.updateProc;
    fallbackStance = built.setStance;
    handNodes = {
      handR: built.handR,
      handL: built.handL,
      wristR: built.handR,
      wristL: built.handL,
      armRUpper: built.armRUpper,
      armRLower: built.armRLower,
      fingerBonesR: [],
    };
  }

  // Крепление рукояти текущего оружия точно в ладони правой руки персонажа (персонаж смотрит в +Z, правая рука на -X)
  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.22, height * 0.72, 0.42);
  body.add(weaponMount);
  const weaponPivot = new THREE.Group();
  weaponPivot.rotation.y = Math.PI; // оружие строится стволом/клинком в -Z → разворачиваем в +Z
  weaponMount.add(weaponPivot);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.04, -0.55);
  weaponPivot.add(muzzle);

  // 3D-вспышка выстрела прямо на дульном срезе оружия в руках персонажа
  const tpFlashMat = new THREE.MeshBasicMaterial({
    color: 0xffc458,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tpFlash = new THREE.Group();
  const fpGeo = new THREE.PlaneGeometry(0.24, 0.24);
  const fp1 = new THREE.Mesh(fpGeo, tpFlashMat);
  const fp2 = new THREE.Mesh(fpGeo, tpFlashMat);
  fp2.rotation.y = Math.PI / 2;
  const fp3 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.32), tpFlashMat);
  fp3.rotation.x = Math.PI / 2;
  fp3.position.z = -0.1;
  tpFlash.add(fp1, fp2, fp3);
  tpFlash.visible = false;

  let curWeaponKey = '';
  let equippedWeaponDef = null;
  let quickMeleeDef = null;
  let activeWeaponDef = null;
  let curTwoHanded = true;
  let actionKick = 0;
  let meleeSwingT = 0;
  let meleeSwingDur = 0.38;
  let meleeCombo = 1;
  let chainsawRevT = 0;
  let flashTimer = 0;
  let strideBob = 0;

  function applyStanceForWeapon(wDef) {
    curTwoHanded = isTwoHandedWeaponDef(wDef);
    const mode = !wDef ? 'pistol' : curTwoHanded ? 'two' : wDef.cat === 'melee' ? 'melee' : 'pistol';
    if (procRig?.setStance) procRig.setStance(mode);
    if (fallbackStance) fallbackStance(mode);
  }

  function rebuildMountedWeapon(wDef) {
    activeWeaponDef = wDef || null;
    applyStanceForWeapon(activeWeaponDef);

    const nextId = activeWeaponDef?.id || null;
    const hasCustomWeapon = activeWeaponDef ? !!customModels['weapon_' + activeWeaponDef.id] : false;
    const nextKey = nextId ? `${nextId}|${hasCustomWeapon ? 'glb' : 'proc'}` : '';
    if (nextKey === curWeaponKey) return;
    curWeaponKey = nextKey;
    while (weaponPivot.children.length) weaponPivot.remove(weaponPivot.children[0]);
    if (!activeWeaponDef) {
      muzzle.position.set(0, 0.04, -0.45);
      weaponPivot.add(muzzle);
      tpFlash.visible = false;
      return;
    }
    const wName = 'weapon_' + activeWeaponDef.id;
    const cm = customModels[wName];
    const minLen = activeWeaponDef.cat === 'pistol' ? 0.27 : 0.34;
    const tpLen = Math.min(1.08, Math.max(minLen, (activeWeaponDef.vmLen || 0.65) * 0.94));
    const wm = cm
      ? cloneCustomWeapon(cm, tpLen, wName, activeWeaponDef.cat === 'melee')
      : buildWeapon(activeWeaponDef);
    wm.group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });

    // Смещаем локальный центр (0,0,0) модели точно в рукоять, чтобы ствол/клинок лежал СНАРУЖИ ладони, а не внутри текстуры руки
    wm.group.updateMatrixWorld(true);
    const wb = visibleBox(wm.group);
    let shiftX = 0,
      shiftY = 0,
      shiftZ = 0;
    if (!wb.isEmpty()) {
      const wLen = Math.max(0.12, wb.max.z - wb.min.z);
      const wH = Math.max(0.06, wb.max.y - wb.min.y);
      const gripX = (wb.min.x + wb.max.x) * 0.5;
      let gripY = 0;
      let gripZ = 0;
      if (activeWeaponDef.cat === 'melee') {
        if (activeWeaponDef.id === 'chainsaw') {
          gripZ = wb.max.z - Math.min(0.18, wLen * 0.24);
          gripY = wb.max.y - wH * 0.32;
        } else {
          // Рукоять ножа / биты / топора / катаны находится у заднего края (+Z), лезвие уходит вперёд (-Z)
          gripZ = wb.max.z - Math.min(0.11, Math.max(0.044, wLen * 0.14));
          gripY = (wb.min.y + wb.max.y) * 0.5;
        }
      } else if (activeWeaponDef.cat === 'pistol') {
        gripZ = wb.max.z - Math.min(0.088, wLen * 0.18);
        gripY = wb.max.y - Math.min(0.115, Math.max(0.068, wH * 0.58));
      } else {
        // Пистолетная рукоять автомата / дробовика / пулемёта расположена под ствольной коробкой
        gripZ = Math.min(0.055, wb.max.z - Math.min(0.24, wLen * 0.28));
        gripY = wb.max.y - 0.072;
      }
      shiftX = -gripX;
      shiftY = -gripY;
      shiftZ = -gripZ;
      wm.group.position.x += shiftX;
      wm.group.position.y += shiftY;
      wm.group.position.z += shiftZ;
    }

    weaponPivot.add(wm.group);
    muzzle.position.set(
      wm.muzzle.position.x + shiftX,
      wm.muzzle.position.y + shiftY,
      wm.muzzle.position.z + shiftZ,
    );
    tpFlash.position.copy(muzzle.position);
    tpFlash.visible = false;
    weaponPivot.add(muzzle, tpFlash);
  }

  function setWeapon(wDef) {
    equippedWeaponDef = wDef || null;
    const shown = meleeSwingT > 0 && quickMeleeDef ? quickMeleeDef : equippedWeaponDef;
    rebuildMountedWeapon(shown);
  }

  function triggerAction(kind = 'shoot', actionWeaponDef = null) {
    if (kind === 'melee' || kind === 'throw') {
      const strikeW = actionWeaponDef || equippedWeaponDef;
      if (strikeW?.id === 'chainsaw') {
        chainsawRevT = 0.22;
        return;
      }
      if (actionWeaponDef && actionWeaponDef !== equippedWeaponDef) {
        quickMeleeDef = actionWeaponDef;
      }
      meleeCombo = (meleeCombo + 1) % 2;
      const wid = strikeW?.id || 'knife';
      if (wid === 'knife') meleeSwingDur = 0.33;
      else if (wid === 'axe' || wid === 'sledgehammer') meleeSwingDur = 0.48;
      else if (wid === 'bat') meleeSwingDur = 0.42;
      else meleeSwingDur = 0.38;
      meleeSwingT = 1.0;
      rebuildMountedWeapon(quickMeleeDef || equippedWeaponDef);
    } else {
      actionKick = Math.min(1.0, actionKick + 0.65);
      if (activeWeaponDef && activeWeaponDef.cat !== 'melee' && activeWeaponDef.projectile !== 'flame') {
        flashTimer = 0.055;
      }
    }
  }

  const rotateBoneWorldAxis = (bone, worldAxis, angle) => {
    if (!bone || !bone.parent || Math.abs(angle) < 1e-5) return;
    bone.parent.getWorldQuaternion(_q1);
    _q2.setFromAxisAngle(worldAxis, angle);
    _q3.copy(_q1).invert().multiply(_q2).multiply(_q1);
    bone.quaternion.premultiply(_q3);
  };

  const adjustElbowExtension = (shoulderBone, elbowBone, wristBone, lungeAmount) => {
    if (!shoulderBone || !elbowBone || !wristBone || Math.abs(lungeAmount) < 1e-4) return;
    elbowBone.updateMatrixWorld(true);
    shoulderBone.getWorldPosition(_shoulderWorld);
    elbowBone.getWorldPosition(_elbowWorld);
    wristBone.getWorldPosition(_handWorld);
    _upperVec.subVectors(_elbowWorld, _shoulderWorld);
    _foreVec.subVectors(_handWorld, _elbowWorld);
    if (_upperVec.lengthSq() < 1e-6 || _foreVec.lengthSq() < 1e-6) return;
    _upperVec.normalize();
    _foreVec.normalize();
    _hingeAxis.crossVectors(_foreVec, _upperVec);
    if (_hingeAxis.lengthSq() < 1e-6) return;
    _hingeAxis.normalize();
    const curBend = Math.acos(Math.max(-1, Math.min(1, _upperVec.dot(_foreVec))));
    const deltaAngle =
      lungeAmount > 0
        ? Math.min(curBend * 0.78, curBend * lungeAmount * 0.75)
        : Math.max(-0.55, lungeAmount * 0.65);
    rotateBoneWorldAxis(elbowBone, _hingeAxis, deltaAngle);
    elbowBone.updateMatrixWorld(true);
  };

  function update(dt, state = {}) {
    const speed = state.speed || 0;
    const sprint = !!state.sprint;
    const crouchK = state.crouch ? 1 : 0;
    const airK = state.onGround === false ? 1 : 0;
    const pitch = state.pitch || 0;
    const ads = state.ads || 0;
    const moveK = speed / 4.6;

    actionKick = Math.max(0, actionKick - dt * 5.5);
    if (meleeSwingT > 0) {
      meleeSwingT = Math.max(0, meleeSwingT - dt / Math.max(0.2, meleeSwingDur));
      if (meleeSwingT === 0 && quickMeleeDef) {
        quickMeleeDef = null;
        rebuildMountedWeapon(equippedWeaponDef);
      }
    }
    chainsawRevT = Math.max(0, chainsawRevT - dt);
    flashTimer = Math.max(0, flashTimer - dt);

    const shownDef = meleeSwingT > 0 && quickMeleeDef ? quickMeleeDef : equippedWeaponDef;
    if (shownDef !== activeWeaponDef) rebuildMountedWeapon(shownDef);

    const isMelee = activeWeaponDef?.cat === 'melee';
    const meleePose =
      meleeSwingT > 0 ? computeMeleeStrikePose(1 - meleeSwingT, activeWeaponDef, meleeCombo) : null;

    if (tpFlash.parent) {
      const showFlash = flashTimer > 0 && !!activeWeaponDef && !isMelee;
      tpFlash.visible = showFlash;
      if (showFlash) {
        tpFlash.rotation.z = Math.random() * Math.PI * 2;
        tpFlash.scale.setScalar(0.85 + Math.random() * 0.5);
      }
    }

    if (state.dead) {
      const fall = Math.min(1, (state.deadT || 0) * 2.2);
      body.rotation.x = -fall * 1.42;
      body.rotation.y = 0;
      body.position.y = fall * 0.12;
      tpFlash.visible = false;
      return;
    }

    const clampedPitch = Math.max(-0.8, Math.min(0.8, pitch));

    if (mixer) {
      const moving = speed > 0.22;
      if (actions.idle) {
        const wMove = moving ? Math.min(1, speed / 2.2) : 0;
        const useRun = sprint && !!actions.run && speed > 5.0;
        actions.idle.setEffectiveWeight(1 - wMove);
        if (actions.walk) {
          actions.walk.setEffectiveWeight(useRun ? 0 : wMove);
          actions.walk.timeScale = Math.max(0.65, Math.min(1.65, speed / 3.8));
        }
        if (actions.run) {
          actions.run.setEffectiveWeight(useRun ? wMove : 0);
          actions.run.timeScale = Math.max(0.75, Math.min(1.45, speed / 6.2));
        }
        mixer.update(dt);
      } else if (actions.walk) {
        if (moving) {
          actions.walk.timeScale = Math.max(0.55, Math.min(1.75, speed / 4.0));
          mixer.update(dt);
        } else {
          // Сбросить скелет к текущему кадру без шага на месте, чтобы не накапливались поправки рук
          actions.walk.timeScale = 0;
          mixer.update(0);
        }
      } else {
        mixer.update(dt);
      }

      // Плавное приседание, наклон корпуса и разворот плеч при ударе ближним оружием
      const targetScaleY = state.crouch ? 0.76 : 1.0;
      body.scale.y += (targetScaleY - body.scale.y) * Math.min(1, dt * 10);
      body.rotation.x =
        (sprint && speed > 4 ? 0.1 : 0) + (state.crouch ? 0.12 : 0) + (meleePose ? meleePose.torsoLean : 0);
      body.rotation.y = meleePose ? meleePose.torsoYaw : 0;
      body.position.y = 0;

      if (handNodes?.armRUpper) {
        body.updateMatrixWorld(true);
        body.getWorldQuaternion(_q1);
        _worldAxisX.set(1, 0, 0).applyQuaternion(_q1);
        _worldAxisY.set(0, 1, 0).applyQuaternion(_q1);
        const meleeGuardPitch = isMelee && !curTwoHanded ? 0.16 : 0;
        const aimAngle =
          -clampedPitch * (isMelee ? 0.35 : 0.55) -
          actionKick * 0.26 +
          meleeGuardPitch +
          (meleePose ? meleePose.armPitch : 0);
        const outboardYaw = curTwoHanded ? -0.18 : isMelee ? -0.34 : -0.3;
        rotateBoneWorldAxis(
          handNodes.armRUpper,
          _worldAxisY,
          outboardYaw + (meleePose ? meleePose.armYaw : 0),
        );
        rotateBoneWorldAxis(handNodes.armRUpper, _worldAxisX, aimAngle);
        if (meleePose && handNodes.armRLower && (handNodes.tipR || handNodes.wristR)) {
          adjustElbowExtension(
            handNodes.armRUpper,
            handNodes.armRLower,
            handNodes.tipR || handNodes.wristR,
            meleePose.lunge,
          );
        }
        if (!curTwoHanded && handNodes.armLUpper) {
          rotateBoneWorldAxis(handNodes.armLUpper, _worldAxisY, 0.38);
          rotateBoneWorldAxis(handNodes.armLUpper, _worldAxisX, 0.48);
        }
      }
    } else if (procRig) {
      procRig.update(dt, moveK, pitch, crouchK, airK, actionKick);
      const targetY = -crouchK * 0.24 * height;
      body.position.y += (targetY - body.position.y) * Math.min(1, dt * 10);
      body.rotation.x =
        (sprint && speed > 4 ? 0.1 : 0) + crouchK * 0.14 + (meleePose ? meleePose.torsoLean : 0);
      body.rotation.y = meleePose ? meleePose.torsoYaw : 0;
      body.scale.y = 1;
      if (meleePose && procRig.P?.armR) {
        body.updateMatrixWorld(true);
        body.getWorldQuaternion(_q1);
        _worldAxisX.set(1, 0, 0).applyQuaternion(_q1);
        _worldAxisY.set(0, 1, 0).applyQuaternion(_q1);
        rotateBoneWorldAxis(procRig.P.armR.a, _worldAxisY, meleePose.armYaw);
        rotateBoneWorldAxis(procRig.P.armR.a, _worldAxisX, meleePose.armPitch);
        adjustElbowExtension(
          procRig.P.armR.a,
          procRig.P.armR.b,
          handNodes?.tipR || handNodes?.wristR,
          meleePose.lunge,
        );
        procRig.syncIkHands?.();
      }
    } else if (fallbackProc) {
      fallbackProc(dt, moveK, pitch, crouchK, airK, actionKick, meleePose);
      body.position.y = 0;
      body.rotation.x = 0;
      body.rotation.y = 0;
    } else {
      if (speed > 0.2) strideBob += dt * (5 + moveK * 3);
      body.position.y = speed > 0.2 ? Math.abs(Math.sin(strideBob)) * 0.04 : 0;
    }

    // Расчёт анатомического базиса правой ладони, сгибание пальцев вокруг рукояти и жёсткая привязка оружия к центру хвата
    body.updateMatrixWorld(true);
    body.getWorldQuaternion(_q1);
    _rootRight.set(-1, 0, 0).applyQuaternion(_q1);
    _rootUp.set(0, 1, 0).applyQuaternion(_q1);
    _rootFwd.set(0, 0, 1).applyQuaternion(_q1);

    let gripLocalX = -0.22,
      gripLocalY = height * (state.crouch ? 0.56 : 0.71),
      gripLocalZ = 0.42;
    const wristBone = handNodes?.wristR || handNodes?.handR;

    if (wristBone) {
      // На процедурных скелетах сбрасываем пальцы к bind-позе перед сгибанием, чтобы углы не накапливались
      if (!mixer && handNodes?.fingerBonesR?.length) {
        for (const fb of handNodes.fingerBonesR) fb.bone.quaternion.copy(fb.bindQ);
        wristBone.updateMatrixWorld(true);
      }

      wristBone.getWorldPosition(_handWorld);
      if (handNodes?.rMid) {
        handNodes.rMid.getWorldPosition(_knuckleWorld);
        _handFwd.subVectors(_knuckleWorld, _handWorld);
      } else if (handNodes?.armRLower) {
        handNodes.armRLower.getWorldPosition(_elbowWorld);
        _handFwd.subVectors(_handWorld, _elbowWorld);
        _knuckleWorld
          .copy(_handWorld)
          .addScaledVector(_handFwd.lengthSq() > 1e-6 ? _handFwd.normalize() : _rootFwd, 0.09);
      } else {
        _handFwd.copy(_rootFwd);
        _knuckleWorld.copy(_handWorld).addScaledVector(_rootFwd, 0.09);
      }
      if (_handFwd.lengthSq() < 1e-6) _handFwd.copy(_rootFwd);
      else _handFwd.normalize();

      // Направление к большому пальцу / верхнему краю кулака (от мизинца к указательному/большому)
      if (handNodes?.rIndex && handNodes?.rPinky) {
        handNodes.rIndex.getWorldPosition(_thumbWorld);
        handNodes.rPinky.getWorldPosition(_pinkyWorld);
        _thumbSide.subVectors(_thumbWorld, _pinkyWorld);
      } else if (handNodes?.rThumb) {
        handNodes.rThumb.getWorldPosition(_thumbWorld);
        _thumbSide.subVectors(_thumbWorld, _handWorld);
      } else {
        _thumbSide.copy(_rootUp);
      }
      _thumbSide.addScaledVector(_handFwd, -_thumbSide.dot(_handFwd));
      if (_thumbSide.lengthSq() < 1e-6) {
        _thumbSide.copy(_rootUp).addScaledVector(_handFwd, -_rootUp.dot(_handFwd));
      }
      if (_thumbSide.lengthSq() < 1e-6) _thumbSide.copy(_rootUp);
      else _thumbSide.normalize();

      // Внутренняя нормаль правой ладони: thumbSide × handFwd (направлена ВНУТРЬ ладони, прочь от тыльной стороны кисти!)
      _palmIn.crossVectors(_thumbSide, _handFwd);
      if (_palmIn.lengthSq() < 1e-6) _palmIn.copy(_rootRight).negate();
      else _palmIn.normalize();

      // Сгибаем пальцы правой кисти вокруг рукояти оружия, чтобы открытые пальцы не проходили сквозь меш оружия
      if (activeWeaponDef && handNodes?.fingerBonesR?.length) {
        _curlAxis.copy(_thumbSide).negate();
        const curlAngle = isMelee ? 0.72 : 0.62;
        for (const fb of handNodes.fingerBonesR) {
          if (fb.isThumb) {
            rotateBoneWorldAxis(fb.bone, _handFwd, -0.35);
          } else {
            rotateBoneWorldAxis(fb.bone, _curlAxis, curlAngle);
          }
        }
        wristBone.updateMatrixWorld(true);
      }

      // Точка хвата лежит в ложбинке ладони у костяшек + смещена по внутренней нормали ладони (снаружи текстуры кисти и предплечья!)
      _gripWorld.lerpVectors(_handWorld, _knuckleWorld, 0.76);
      _gripWorld.addScaledVector(_palmIn, 0.032);
      _gripWorld.addScaledVector(_thumbSide, 0.008);
      body.worldToLocal(_gripWorld);
      gripLocalX = _gripWorld.x;
      gripLocalY = _gripWorld.y;
      gripLocalZ = _gripWorld.z;
    }

    const revBuzz = chainsawRevT > 0 ? Math.sin(performance.now() * 0.09) * 0.012 : 0;
    weaponMount.position.set(
      gripLocalX + ads * 0.02 + revBuzz,
      gripLocalY + ads * 0.02 + revBuzz * 0.6,
      gripLocalZ - actionKick * 0.055 + (chainsawRevT > 0 ? 0.09 : 0),
    );

    if (isMelee && !curTwoHanded) {
      // В ближнем бою оружие вращается синхронно с предплечьем и кистью: в стойке клинок поднят ~50° вверх, при ударе сечёт широкой дугой!
      let forePitch = -0.18;
      let foreYaw = 0.08;
      if (handNodes?.armRLower) {
        handNodes.armRLower.getWorldPosition(_elbowWorld);
        body.worldToLocal(_elbowWorld);
        const fdx = gripLocalX - _elbowWorld.x;
        const fdy = gripLocalY - _elbowWorld.y;
        const fdz = gripLocalZ - _elbowWorld.z;
        const fh = Math.hypot(fdx, fdz);
        if (fh > 0.03) {
          forePitch = -Math.atan2(fdy, fh);
          foreYaw = Math.atan2(fdx, fdz);
        }
      }
      const guardTilt = activeWeaponDef?.id === 'knife' ? -0.72 : -0.88;
      weaponMount.rotation.set(
        guardTilt + forePitch * 0.85 - clampedPitch * 0.32 + (meleePose ? meleePose.wristPitch : 0),
        foreYaw * 0.85 + 0.08 + (meleePose ? meleePose.wristYaw : 0),
        -0.1 + (meleePose ? meleePose.wristRoll : 0),
      );
    } else {
      let yawInward = curTwoHanded ? 0.06 * (1 - ads * 0.7) : 0.02 * (1 - ads);
      if (curTwoHanded && handNodes?.handL && wristBone) {
        handNodes.handL.getWorldPosition(_leftHandWorld);
        body.worldToLocal(_leftHandWorld);
        const dz = _leftHandWorld.z - gripLocalZ;
        const dx = _leftHandWorld.x - gripLocalX;
        if (dz > 0.05) {
          yawInward = Math.max(-0.12, Math.min(0.26, Math.atan2(dx, dz) * 0.34)) * (1 - ads * 0.65);
        }
      }
      weaponMount.rotation.set(
        -clampedPitch * 0.68 - actionKick * 0.2 + (chainsawRevT > 0 ? 0.08 : 0),
        yawInward,
        0,
      );
    }
  }

  return { root, body, weaponMount, weaponPivot, muzzle, setWeapon, triggerAction, update, isCustom, id };
}
