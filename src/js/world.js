// Игровая карта: ночной заброшенный город
import * as THREE from 'three';
import { boxGeo, cylGeo } from './models.js';

export const HALF = 70; // половина размера карты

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
  const lamps = [];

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
  }, 36);
  const roadTex = canvasTex(256, 256, (g, w, h) => {
    noiseFill(g, w, h, '#202124', 90, 4000);
    g.fillStyle = 'rgba(220,200,90,0.75)'; g.fillRect(w / 2 - 4, 0, 8, h * 0.55);
  }, 1);
  const windowsTex = (lit) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 16; y < h - 16; y += 64) for (let x = 16; x < w - 16; x += 64) {
      const on = Math.random() < lit;
      g.fillStyle = on ? (Math.random() < 0.5 ? '#ffcf73' : '#9fd2ff') : '#050607';
      g.fillRect(x, y, 32, 36);
      if (on) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x + 15, y, 2, 36); }
    }
  }, 1);
  const wallColorTex = canvasTex(256, 256, (g, w, h) => {
    noiseFill(g, w, h, '#3b3a3d', 80, 5000);
    for (let y = 16; y < h - 16; y += 64) for (let x = 16; x < w - 16; x += 64) { g.fillStyle = '#0d0f12'; g.fillRect(x, y, 32, 36); g.strokeStyle = '#222'; g.strokeRect(x - 2, y - 2, 36, 40); }
  }, 1);

  // ---------- земля ----------
  const groundMat = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95, color: 0xa0a0a0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 60, HALF * 2 + 60), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  group.add(ground); rayMeshes.push(ground);
  // дороги
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9 });
  for (const rot of [0, Math.PI / 2]) {
    for (let i = -HALF; i < HALF; i += 8) {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(9, 8), roadMat);
      r.rotation.x = -Math.PI / 2; r.rotation.z = rot;
      if (rot === 0) r.position.set(0, 0.01, i + 4); else r.position.set(i + 4, 0.011, 0);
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

  // ---------- свет ----------
  const hemi = new THREE.HemisphereLight(0x7080b0, 0x2a2018, 0.9);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x404860, 0.8);
  scene.add(ambient);
  const moonLight = new THREE.DirectionalLight(0xb0c0f0, 1.5);
  moonLight.position.set(-40, 70, -50);
  moonLight.castShadow = true;
  const sc = moonLight.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 1; sc.far = 220;
  moonLight.shadow.bias = -0.0008;
  moonLight.shadow.normalBias = 0.03;
  scene.add(moonLight); scene.add(moonLight.target);

  // ---------- helpers ----------
  const addCollider = (cx, cz, w, d, h, mesh) => {
    colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h, mesh });
  };
  const addBox = (cx, cy, cz, w, h, d, material, collide = true, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(cx, cy, cz);
    m.castShadow = shadow; m.receiveShadow = true;
    group.add(m); rayMeshes.push(m);
    if (collide) addCollider(cx, cz, w, d, cy + h / 2, m);
    return m;
  };
  const occupied = (x, z, r) => colliders.some((c) => x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);

  // ---------- здания ----------
  const buildings = [];
  const quads = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const blocks = [
    [22, 22, 12, 12], [44, 18, 12, 14], [20, 44, 14, 12], [50, 48, 16, 14], [56, 22, 8, 12], [24, 60, 10, 8],
  ];
  for (const [qx, qz] of quads) {
    for (const [bx, bz, bw, bd] of blocks) {
      if (R() < 0.12) continue;
      const w = bw * (0.85 + R() * 0.3), d = bd * (0.85 + R() * 0.3), h = 6 + R() * 14;
      buildings.push([bx * qx, bz * qz, w, d, h]);
    }
  }
  for (const [x, z, w, d, h] of buildings) {
    const hue = Math.floor(R() * 40);
    const rep = new THREE.Vector2(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
    const em = windowsTex(0.12 + R() * 0.25); em.repeat.copy(rep);
    const sideMat = new THREE.MeshStandardMaterial({ map: wallColorTex.clone(), emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.9, color: new THREE.Color().setHSL(hue / 360, 0.15, 0.6) });
    sideMat.map.repeat.copy(rep); sideMat.map.needsUpdate = true;
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 1 });
    const mats = [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat];
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true;
    group.add(m); rayMeshes.push(m);
    addCollider(x, z, w, d, h, m);
    // парапет на крыше
    const parapet = new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 1 });
    const pm = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.6, d + 0.4), parapet);
    pm.position.set(x, h + 0.3, z); group.add(pm);
    // неоновая вывеска на некоторых
    if (R() < 0.45) {
      const colors = [0xff2244, 0x22ffaa, 0x33aaff, 0xffaa00];
      const col = colors[Math.floor(R() * colors.length)];
      const sign = new THREE.Mesh(boxGeo(Math.min(w * 0.6, 6), 0.8, 0.15), new THREE.MeshBasicMaterial({ color: col }));
      const faceZ = z > 0 ? z - d / 2 - 0.1 : z + d / 2 + 0.1;
      sign.position.set(x, 3.5, faceZ); group.add(sign);
      flickers.push({ obj: sign, base: col, kind: 'neon', t: R() * 10 });
    }
  }

  // ---------- периметр ----------
  const concrete = new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: 0.95, map: canvasTex(128, 128, (g, w, h) => noiseFill(g, w, h, '#77797e', 100, 2000), 1) });
  concrete.map.repeat.set(20, 1);
  for (const s of [-1, 1]) {
    addBox(0, 2, s * (HALF + 0.5), HALF * 2 + 2, 4, 1, concrete);
    addBox(s * (HALF + 0.5), 2, 0, 1, 4, HALF * 2 + 2, concrete);
  }

  // ---------- машины ----------
  const carColors = [0x7a1f1f, 0x1f3f7a, 0x6b6b6b, 0x2f5a2f, 0xb8a040, 0x222222, 0xdddddd];
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.1, metalness: 0.8 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const addCar = (x, z, rotated) => {
    const w = rotated ? 4.2 : 2, d = rotated ? 2 : 4.2;
    if (occupied(x, z, 2.5)) return;
    const body = new THREE.MeshStandardMaterial({ color: carColors[Math.floor(R() * carColors.length)], roughness: 0.5, metalness: 0.5 });
    const g = new THREE.Group(); g.position.set(x, 0, z); if (rotated) g.rotation.y = Math.PI / 2;
    const b = new THREE.Mesh(boxGeo(2, 0.8, 4.2), body); b.position.y = 0.75; b.castShadow = b.receiveShadow = true; g.add(b);
    const cab = new THREE.Mesh(boxGeo(1.8, 0.65, 2.1), glass); cab.position.set(0, 1.45, -0.2); cab.castShadow = true; g.add(cab);
    const roof = new THREE.Mesh(boxGeo(1.82, 0.08, 2.0), body); roof.position.set(0, 1.8, -0.2); g.add(roof);
    for (const sx of [-1, 1]) for (const sz of [-1.3, 1.3]) {
      const t = new THREE.Mesh(cylGeo(0.38, 0.38, 0.3, 12), tire); t.rotation.z = Math.PI / 2; t.position.set(sx * 0.95, 0.38, sz); g.add(t);
    }
    const hl = new THREE.MeshBasicMaterial({ color: R() < 0.3 ? 0xfff2c0 : 0x333333 });
    for (const sx of [-0.65, 0.65]) { const l = new THREE.Mesh(boxGeo(0.35, 0.18, 0.05), hl); l.position.set(sx, 0.85, 2.11); g.add(l); }
    group.add(g); rayMeshes.push(b, cab);
    addCollider(x, z, w, d, 1.8, b);
  };
  for (let i = 0; i < 16; i++) {
    const alongZ = R() < 0.5;
    const t = (R() * 2 - 1) * (HALF - 8);
    if (Math.abs(t) < 10) continue;
    const off = (R() < 0.5 ? -1 : 1) * (2.2 + R() * 1.5);
    if (alongZ) addCar(off, t, false); else addCar(t, off, true);
  }
  for (let i = 0; i < 8; i++) addCar((R() * 2 - 1) * (HALF - 6), (R() * 2 - 1) * (HALF - 6), R() < 0.5);

  // ---------- ящики, баррикады ----------
  const crateMat = new THREE.MeshStandardMaterial({
    map: canvasTex(128, 128, (g, w, h) => { noiseFill(g, w, h, '#6b4a2a', 60, 1500); g.strokeStyle = '#3a2614'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.stroke(); }, 1),
    roughness: 0.9,
  });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 1 });
  for (let i = 0; i < 40; i++) {
    const x = (R() * 2 - 1) * (HALF - 4), z = (R() * 2 - 1) * (HALF - 4);
    if (Math.hypot(x, z) < 8 || occupied(x, z, 1.5)) continue;
    const s = 1 + R() * 0.5;
    addBox(x, s / 2, z, s, s, s, crateMat);
    if (R() < 0.4) addBox(x + (R() - 0.5) * 0.3, s + 0.4, z + (R() - 0.5) * 0.3, 0.8, 0.8, 0.8, crateMat);
  }
  for (let i = 0; i < 12; i++) {
    const x = (R() * 2 - 1) * (HALF - 10), z = (R() * 2 - 1) * (HALF - 10);
    if (Math.hypot(x, z) < 10 || occupied(x, z, 3)) continue;
    const rot = R() < 0.5;
    addBox(x, 0.5, z, rot ? 4 : 1, 1, rot ? 1 : 4, sandMat);
  }

  // ---------- взрывные бочки ----------
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xa31c12, roughness: 0.55, metalness: 0.4 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xe0c020, roughness: 0.6 });
  const addBarrel = (x, z) => {
    if (occupied(x, z, 0.8)) return;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const b = new THREE.Mesh(cylGeo(0.42, 0.42, 1.2, 14), barrelMat); b.position.y = 0.6; b.castShadow = true; g.add(b);
    const s = new THREE.Mesh(cylGeo(0.43, 0.43, 0.15, 14), stripe); s.position.y = 0.8; g.add(s);
    group.add(g);
    const barrel = { group: g, mesh: b, hp: 40, alive: true, x, z };
    b.userData.barrel = barrel;
    rayMeshes.push(b);
    addCollider(x, z, 0.84, 0.84, 1.2, b);
    barrel.collider = colliders[colliders.length - 1];
    barrels.push(barrel);
  };
  for (let i = 0; i < 22; i++) {
    const x = (R() * 2 - 1) * (HALF - 5), z = (R() * 2 - 1) * (HALF - 5);
    if (Math.hypot(x, z) < 9) continue;
    addBarrel(x, z);
  }

  // ---------- горящие бочки с огнём ----------
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 1 });
  const firePos = [[6, 6], [-6, -7], [30, -8], [-32, 9], [8, 34], [-9, -36], [40, 40], [-42, -44]];
  for (const [x, z] of firePos) {
    if (occupied(x, z, 0.7)) continue;
    addBox(x, 0.5, z, 0.8, 1, 0.8, rustMat);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), fireMat.clone());
    f.position.set(x, 1.35, z); group.add(f);
    let light = null;
    if (opts.dynLights) { light = new THREE.PointLight(0xff7a2a, 6, 14, 1.6); light.position.set(x, 2, z); group.add(light); }
    flickers.push({ obj: f, light, kind: 'fire', t: R() * 10 });
  }

  // ---------- фонари ----------
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.6, roughness: 0.5 });
  const lampPos = [[5.5, 18], [-5.5, -18], [18, -5.5], [-18, 5.5], [5.5, -45], [-5.5, 45], [45, 5.5], [-45, -5.5]];
  for (const [x, z] of lampPos) {
    const pole = new THREE.Mesh(cylGeo(0.08, 0.1, 6, 8), poleMat); pole.position.set(x, 3, z); pole.castShadow = true; group.add(pole);
    const head = new THREE.Mesh(boxGeo(0.6, 0.15, 0.3), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); head.position.set(x, 6, z); group.add(head);
    addCollider(x, z, 0.3, 0.3, 6, pole);
    if (opts.dynLights) {
      const l = new THREE.PointLight(0xffd59a, 10, 22, 1.4); l.position.set(x, 5.6, z); group.add(l);
      lamps.push(l);
      if (R() < 0.35) flickers.push({ obj: head, light: l, kind: 'lamp', t: R() * 10 });
    }
  }

  // ---------- мёртвые деревья ----------
  const bark = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 1 });
  for (let i = 0; i < 18; i++) {
    const x = (R() * 2 - 1) * (HALF - 4), z = (R() * 2 - 1) * (HALF - 4);
    if (Math.hypot(x, z) < 9 || occupied(x, z, 1)) continue;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const h = 3 + R() * 3;
    const trunk = new THREE.Mesh(cylGeo(0.12, 0.25, h, 7), bark); trunk.position.y = h / 2; trunk.castShadow = true; g.add(trunk);
    for (let k = 0; k < 4; k++) {
      const br = new THREE.Mesh(cylGeo(0.03, 0.08, 1.5 + R(), 5), bark);
      br.position.y = h * (0.55 + R() * 0.4); br.rotation.z = (R() - 0.5) * 2.2; br.rotation.y = R() * 6;
      br.castShadow = true; g.add(br);
    }
    group.add(g); rayMeshes.push(trunk);
    addCollider(x, z, 0.5, 0.5, h, trunk);
  }

  // ---------- точки появления зомби ----------
  const spawnPoints = [];
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2;
    const r = HALF - 3;
    const x = Math.cos(ang) * r * (Math.abs(Math.cos(ang)) > 0.7 ? 1 : 1.2);
    const z = Math.sin(ang) * r * (Math.abs(Math.sin(ang)) > 0.7 ? 1 : 1.2);
    const cx = Math.max(-HALF + 2, Math.min(HALF - 2, x)), cz = Math.max(-HALF + 2, Math.min(HALF - 2, z));
    if (!occupied(cx, cz, 1)) spawnPoints.push(new THREE.Vector3(cx, 0, cz));
  }
  for (let i = 0; i < 30; i++) {
    const x = (R() * 2 - 1) * (HALF - 3), z = (R() * 2 - 1) * (HALF - 3);
    if (Math.hypot(x, z) > 30 && !occupied(x, z, 1.2)) spawnPoints.push(new THREE.Vector3(x, 0, z));
  }

  // ---------- сетка проходимости для поиска пути ----------
  const N = HALF * 2;
  const grid = new Uint8Array(N * N);
  const markGrid = () => {
    grid.fill(0);
    for (const c of colliders) {
      if (c.dead) continue;
      const x0 = Math.max(0, Math.floor(c.minX - 0.45 + HALF)), x1 = Math.min(N - 1, Math.floor(c.maxX + 0.45 + HALF));
      const z0 = Math.max(0, Math.floor(c.minZ - 0.45 + HALF)), z1 = Math.min(N - 1, Math.floor(c.maxZ + 0.45 + HALF));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) grid[z * N + x] = 1;
    }
  };
  markGrid();

  let time = 0;
  function update(dt) {
    time += dt;
    for (const f of flickers) {
      f.t += dt;
      if (f.kind === 'fire') {
        const k = 0.8 + Math.sin(f.t * 13) * 0.1 + Math.sin(f.t * 7.3) * 0.1 + Math.random() * 0.08;
        f.obj.scale.set(1, k * 1.15, 1);
        f.obj.material.color.setHSL(0.06 + Math.random() * 0.03, 1, 0.55);
        if (f.light) f.light.intensity = 5 * k + Math.random();
      } else if (f.kind === 'lamp') {
        const on = Math.sin(f.t * 3) > -0.85 || Math.random() < 0.3;
        if (f.light) f.light.intensity = on ? 10 : 0.5;
        f.obj.material.color.setHex(on ? 0xffe2a0 : 0x333022);
      } else if (f.kind === 'neon') {
        const on = Math.sin(f.t * 1.7) > -0.95 || Math.random() < 0.5;
        f.obj.material.color.setHex(on ? f.base : 0x111111);
      }
    }
  }

  return { group, colliders, rayMeshes, barrels, spawnPoints, grid, N, markGrid, update, moonLight, hemi, ambient, ground };
}
