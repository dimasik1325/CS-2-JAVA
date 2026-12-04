// Local Node + Three.js verification harness for Zombies Shooter.
// Loads the committed .glb models from ./models, builds the world, weapons,
// pickups and 3rd-person rigs, and asserts the gameplay invariants:
//   MAT-CHECK  : no transparent / non-depth-writing PBR materials leak
//   TP-CHECK   : weapon-mounted-in-hand rig swings during melee
//   WORLD      : buildWorld produces colliders / spawns / dynamic prop templates
// This mirrors (without a real browser/GPU) the Electron ZS_SMOKE CI assertions.

import Module from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const hookCode = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "three") {
    return { url: ${JSON.stringify(pathToFileURL(path.join(root, 'src/lib/three/build/three.module.js')).href)}, shortCircuit: true };
  }
  if (specifier.startsWith("three/addons/")) {
    const sub = specifier.slice("three/addons/".length);
    return { url: ${JSON.stringify(pathToFileURL(path.join(root, 'src/lib/three/examples/jsm/')).href)} + sub, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
`;
Module.register('data:text/javascript;base64,' + Buffer.from(hookCode).toString('base64'));

globalThis.ProgressEvent = class ProgressEvent {
  constructor(t, i = {}) {
    Object.assign(this, i);
    this.type = t;
  }
};
globalThis.self = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const makeCtx = () =>
  new Proxy(
    {},
    {
      get: (t, p) => {
        if (p in t) return t[p];
        if (p === 'createLinearGradient' || p === 'createRadialGradient')
          return () => ({ addColorStop() {} });
        if (p === 'measureText') return () => ({ width: 10 });
        if (p === 'getImageData') return () => ({ data: new Uint8ClampedArray(16) });
        if (p === 'canvas') return { width: 4, height: 4 };
        return () => {};
      },
      set: (t, p, v) => ((t[p] = v), true),
    },
  );
globalThis.document = {
  createElement(tag) {
    if (tag === 'canvas')
      return { width: 4, height: 4, style: {}, getContext: makeCtx, addEventListener() {} };
    if (tag === 'img') return { width: 4, height: 4, style: {}, addEventListener() {}, getContext: makeCtx };
    return { style: {}, width: 4, height: 4, addEventListener() {}, getContext: makeCtx };
  },
  createElementNS() {
    return { style: {}, addEventListener() {}, getContext: makeCtx };
  },
  getElementById: () => null,
};
globalThis.window = {
  devicePixelRatio: 1,
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
  removeEventListener() {},
  native: { externalModels: async () => ({ dir: null, files: [] }) },
};
globalThis.URL.createObjectURL = () =>
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
globalThis.URL.revokeObjectURL = () => {};
globalThis.Image = class FakeImage {
  set src(_v) {
    setTimeout(() => {
      this.width = 4;
      this.height = 4;
      this.onload?.();
    }, 0);
  }
  addEventListener(ev, fn) {
    if (ev === 'load') this.onload = fn;
  }
  removeEventListener() {}
};

const resolveFile = (u) => {
  let s = u && u.url ? u.url : String(u);
  if (s.startsWith('data:')) return null;
  const base = path.basename(s.replace(/[?#].*$/, ''));
  const candidate = path.join(root, 'models', base);
  return fs.existsSync(candidate) ? candidate : path.join(root, base);
};
globalThis.fetch = async (u) => {
  const fp = resolveFile(u);
  if (!fp) return new Response(Buffer.from(String(u).split(',')[1] || '', 'base64'), { status: 200 });
  const buf = fs.readFileSync(fp);
  return new Response(buf, { status: 200 });
};

const THREE = await import('three');
THREE.DefaultLoadingManager.setURLModifier((u) => {
  if (typeof u !== 'string') return u;
  if (u.startsWith('file://') || u.startsWith('data:')) return u;
  return 'file://' + root + '/' + u.replace(/^\.\.\//, '');
});
// Stub texture decode so Node does not need an image codec (geometry is what we verify)
THREE.ImageLoader.prototype.load = function (_u, onLoad) {
  onLoad && onLoad({ width: 4, height: 4, style: {}, addEventListener() {} });
  return this;
};
THREE.ImageBitmapLoader.prototype.load = function (_u, onLoad) {
  onLoad && onLoad({ width: 4, height: 4, close() {} });
  return this;
};

const models = await import(pathToFileURL(path.join(root, 'src/js/models.js')).href);
const { buildWorld } = await import(pathToFileURL(path.join(root, 'src/js/world.js')).href);
const { WEAPONS } = await import(pathToFileURL(path.join(root, 'src/js/weapons.js')).href);
const { ZOMBIE_TYPES } = await import(pathToFileURL(path.join(root, 'src/js/zombies.js')).href);
const { PLAYER_OUTFITS } = await import(pathToFileURL(path.join(root, 'src/js/settings.js')).href);

let failures = 0;
const ok = (m) => console.log('  ✓ ' + m);
const bad = (m) => {
  failures++;
  console.log('  ✗ ' + m);
};

const allIds = [
  ...models.PROP_IDS,
  ...WEAPONS.map((w) => 'weapon_' + w.id),
  ...Object.keys(ZOMBIE_TYPES).map((z) => 'zombie_' + z),
  ...PLAYER_OUTFITS.map((o) => 'player_' + o.id),
];
const loaded = await models.loadCustomModels(allIds);
console.log(`\n[load] ${loaded.length} GLBs loaded locally (of ${allIds.length} requested)`);
if (loaded.length === 0) bad('no GLBs loaded — fetch stub or models dir broken');
else ok(`${loaded.length} GLBs loaded`);

// ---------- MAT-CHECK (mirrors G.materialAudit() in game.js) ----------
// GLB models: must be opaque, DoubleSide, depth-writing; only weapon optic-lens glass allowed transparent.
// World group: transparent materials allowed but must NOT write depth.
// Sky group: exactly the 2 background sky layers must be depthWrite=false, depthTest=false, renderOrder<0.
function auditGltf(gltf, name) {
  let glbBadOpaque = 0,
    glbBadSide = 0,
    glbBadTrans = 0;
  if (!gltf?.scene) return { glbBadOpaque, glbBadSide, glbBadTrans };
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (!m) continue;
      const label = ((m.name || '') + ' ' + (o.name || '')).toLowerCase();
      const isAllowedLens =
        name.startsWith('weapon_') && /(rds.*glass|optic.*glass|scope.*glass|lens)/i.test(label);
      if (!m.transparent && (!m.depthWrite || !m.depthTest || m.opacity < 1)) glbBadOpaque++;
      if (m.transparent && !isAllowedLens) glbBadTrans++;
      if (m.side !== THREE.DoubleSide) glbBadSide++;
    }
  });
  return { glbBadOpaque, glbBadSide, glbBadTrans };
}
function auditWorld(world) {
  let worldBadOpaque = 0,
    worldTransWriteDepth = 0;
  if (world?.group) {
    world.group.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (!m || !m.visible) continue;
        if (!m.transparent && (!m.depthWrite || !m.depthTest)) worldBadOpaque++;
        if (m.transparent && m.depthWrite) worldTransWriteDepth++;
      }
    });
  }
  let skyOutskirtsOk = 0,
    skyOutskirtsBad = 0;
  if (world?.skyGroup) {
    world.skyGroup.traverse((o) => {
      if (!o.isMesh || (o.renderOrder !== -14 && o.renderOrder !== -13)) return;
      if (!o.material.depthWrite && !o.material.depthTest && o.renderOrder < 0) skyOutskirtsOk++;
      else skyOutskirtsBad++;
    });
  }
  return { worldBadOpaque, worldTransWriteDepth, skyOutskirtsOk, skyOutskirtsBad };
}
let glbChecked = 0,
  glbBadOpaque = 0,
  glbBadSide = 0,
  glbBadTrans = 0;
const checkObj = (root, tag) => {
  /* noop placeholder kept for compat */
};

// ---------- WORLD ----------
console.log('\n[WORLD] buildWorld');
const scene = new THREE.Scene();
const world = buildWorld(scene, { dynLights: 6 });
if (world.colliders.length > 100) ok(`colliders = ${world.colliders.length}`);
else bad(`too few colliders (${world.colliders.length})`);
if (world.spawnPoints.length > 50) ok(`spawnPoints = ${world.spawnPoints.length}`);
else bad(`too few spawnPoints (${world.spawnPoints.length})`);
if (world.barrels.length > 0) ok(`barrels = ${world.barrels.length}`);
else bad('no explosive barrels');
if (world.rayMeshes.length > 100) ok(`rayMeshes = ${world.rayMeshes.length}`);
else bad(`too few rayMeshes (${world.rayMeshes.length})`);
const ps = world.propStats || {};
console.log('  propStats:', JSON.stringify(ps));
const glbBacked =
  (ps.houses || 0) +
  (ps.buildings || 0) +
  (ps.ruins || 0) +
  (ps.gasStations || 0) +
  (ps.streetlights || 0) +
  (ps.lanterns || 0) +
  (ps.vehicles || 0) +
  (ps.containers || 0) +
  (ps.crates || 0) +
  (ps.dumpsters || 0) +
  (ps.barriers || 0) +
  (ps.sandbags || 0) +
  (ps.trees || 0);
if (glbBacked > 0) ok(`GLB-backed props placed = ${glbBacked}`);
else bad('no GLB-backed props placed (all fallback)');
// every locally-available prop template must build
let tplOk = 0,
  tplMiss = 0;
for (const id of models.PROP_IDS) {
  if (!loaded.includes(id)) continue;
  if (models.getPropTemplate(id)) tplOk++;
  else {
    tplMiss++;
    bad(`missing prop template for ${id}`);
  }
}
console.log(`  prop templates locally available: ${tplOk} ok, ${tplMiss} missing`);

// ---------- MAP (готовая карта Sketchfab) ----------
{
  const worldMod = await import(pathToFileURL(path.join(root, 'src/js/world.js')).href);
  const mwMod = await import(pathToFileURL(path.join(root, 'src/js/mapworld.js')).href);
  if (process.env.MAPID) mwMod.setActiveMap(process.env.MAPID);
  const MAP_ID = mwMod.MAP_ID;
  let mapGltf = null;
  if (process.env.MAP_FILE) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const buf = fs.readFileSync(path.resolve(root, process.env.MAP_FILE));
    mapGltf = await new Promise((res, rej) =>
      new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej),
    );
  } else if (fs.existsSync(path.join(root, 'models', MAP_ID + '.glb'))) {
    await models.loadCustomModels([MAP_ID]);
    mapGltf = models.customModels[MAP_ID] || null;
  }
  console.log('\n[MAP] Sketchfab map world');
  if (!mapGltf) console.log('  (map_city.glb нет локально — пропуск)');
  else {
    const t0 = Date.now();
    const mw = buildWorld(new THREE.Scene(), { dynLights: 6, map: mapGltf });
    const t1 = Date.now();
    console.log('  mapStats:', JSON.stringify(mw.mapStats), `build=${t1 - t0}ms HALF=${worldMod.HALF}`);
    if (mw.isMap) ok('world built from Sketchfab map');
    else bad('map not used');
    if (mw.colliders.length > 20) ok(`map colliders = ${mw.colliders.length}`);
    else bad(`too few map colliders (${mw.colliders.length})`);
    if (mw.spawnPoints.length >= 30) ok(`map spawnPoints = ${mw.spawnPoints.length}`);
    else bad(`too few map spawnPoints (${mw.spawnPoints.length})`);
    if ((mw.mapStats?.reachable || 0) > 300) ok(`reachable area = ${mw.mapStats.reachable} m²`);
    else bad(`reachable area too small (${mw.mapStats?.reachable})`);
    if (mw.barrels.length > 0) ok(`map barrels = ${mw.barrels.length}`);
    else bad('no barrels on map');
    const st = mw.playerStart;
    const inside = mw.colliders.some(
      (c) =>
        !c.step &&
        !c.terrain &&
        st.x + 0.4 > c.minX &&
        st.x - 0.4 < c.maxX &&
        st.z + 0.4 > c.minZ &&
        st.z - 0.4 < c.maxZ,
    );
    if (!inside) ok(`player start free (${st.x.toFixed(1)}, ${st.z.toFixed(1)})`);
    else bad('player start inside collider');
    const badSpawn = mw.spawnPoints.filter((p) =>
      mw.colliders.some(
        (c) =>
          !c.step && !c.dead && !c.terrain && p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ,
      ),
    ).length;
    if (badSpawn === 0) ok('all spawn points outside colliders');
    else bad(`${badSpawn} spawn points inside colliders`);
    // ASCII-превью сетки проходимости (для ручной проверки)
    const N = mw.N,
      H = worldMod.HALF,
      rows = [];
    const sp = new Set(mw.spawnPoints.map((p) => Math.floor(p.z + H) * N + Math.floor(p.x + H)));
    const sc = Math.floor(st.z + H) * N + Math.floor(st.x + H);
    for (let z = 0; z < N; z += 2) {
      let r = '';
      for (let x = 0; x < N; x++) {
        const c = z * N + x;
        r +=
          c === sc
            ? '@'
            : sp.has(c)
              ? 'z'
              : mw.grid[c]
                ? mw.hgrid[c] >= 50
                  ? ' '
                  : '#'
                : mw.terrain
                  ? '0123456789abcdefghijklmnopqrstuvwxyz'[
                      Math.max(0, Math.min(35, Math.round(mw.hgrid[c] / 0.5) + 4))
                    ]
                  : '.';
      }
      rows.push(r);
    }
    fs.writeFileSync('/tmp/mapgrid.txt', rows.join('\n'));
    if (mw.terrain) {
      const { Zombie } = await import(pathToFileURL(path.join(root, 'src/js/zombies.js')).href);
      const Gz = {
        wave: 1,
        diff: { zHp: 1, zSpeed: 1, zDmg: 1 },
        scene: new THREE.Scene(),
        world: mw,
        zombies: [],
      };
      let okN = 0,
        badN = 0,
        maxErr = 0;
      for (let i = 0; i < 60; i++) {
        const sp = mw.spawnPoints[(i * 37) % mw.spawnPoints.length];
        const z = new Zombie('walker', sp.clone(), Gz);
        z.spawnT = 0;
        z.pos.y = sp.y;
        z._dt = 0.016;
        for (let k = 0; k < 40; k++) z.resolve(Gz);
        const err = Math.abs(z.pos.y - mw.floorAt(z.pos.x, z.pos.z));
        maxErr = Math.max(maxErr, err);
        if (err < 0.35) okN++;
        else badN++;
      }
      const ys = mw.spawnPoints.map((p) => p.y);
      const lv = new Set(ys.map((y) => Math.round(y)));
      console.log(
        `  terrain: spawn floor levels=${[...lv].sort((a, b) => a - b).join(',')} start.y=${mw.playerStart.y?.toFixed(2)} zombieFloorErr max=${maxErr.toFixed(2)}`,
      );
      if (badN === 0) ok(`zombies stand on terrain (${okN}/60)`);
      else bad(`${badN}/60 zombies not on terrain floor`);
    }
    if (process.env.MAPNAMES) {
      const nm = [];
      mapGltf.scene.traverse((o) => {
        if (o.isMesh) {
          const b = new THREE.Box3().setFromObject(o);
          const s = b.getSize(new THREE.Vector3());
          nm.push([
            s.x * s.z,
            `${o.name}[${o.material?.name}] vis=${o.visible} ${s.x.toFixed(1)}x${s.y.toFixed(1)}x${s.z.toFixed(1)} y=${b.min.y.toFixed(1)}..${b.max.y.toFixed(1)} tris=${(o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3}`,
          ]);
        }
      });
      nm.sort((a, b) => b[0] - a[0]);
      console.log('  MAPNAMES\n   ' + nm.map((x) => x[1]).join('\n   '));
    }
    if (process.env.MATINFO) {
      const seen = new Set();
      mapGltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) {
          if (!m || seen.has(m)) continue;
          seen.add(m);
          console.log(
            `  MAT ${m.name} ${m.type} r=${m.roughness?.toFixed(2)} m=${m.metalness?.toFixed(2)} map=${!!m.map} rmap=${!!m.roughnessMap} nmap=${!!m.normalMap} em=${m.emissive?.getHexString()}/${!!m.emissiveMap} aT=${m.alphaTest} env=${m.envMapIntensity}`,
          );
        }
      });
    }
    if (process.env.CARINFO) {
      // колёса машин: кластеры по XZ (ячейка 3 м, flood-fill), низ колеса vs высота дороги под ним
      mapGltf.scene.updateMatrixWorld(true);
      const pts = [];
      const v = new THREE.Vector3();
      mapGltf.scene.traverse((o) => {
        if (o.isMesh && /WheelTex/i.test(o.material?.name || '')) {
          const pa = o.geometry.attributes.position;
          for (let i = 0; i < pa.count; i += 3) {
            v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
            pts.push([v.x, v.y, v.z]);
          }
        }
      });
      const cell = new Map();
      for (const p of pts) {
        const k = Math.floor(p[0] / 1.5) + ',' + Math.floor(p[2] / 1.5);
        const c = cell.get(k) || { min: 1e9, n: 0, x: p[0], z: p[2] };
        c.min = Math.min(c.min, p[1]);
        c.n++;
        cell.set(k, c);
      }
      const ray = new THREE.Raycaster();
      const ground = [];
      mapGltf.scene.traverse((o) => {
        if (o.isMesh && o.visible && /Streets|side_walks|Curb|lanes/i.test(o.material?.name || ''))
          ground.push(o);
      });
      // flood-fill соседних ячеек → отдельные машины
      const seen = new Set(),
        cars = [];
      for (const k of cell.keys()) {
        if (seen.has(k)) continue;
        const st = [k];
        seen.add(k);
        const car = { min: 1e9, x: 0, z: 0, n: 0, cells: 0 };
        while (st.length) {
          const q = st.pop();
          const c = cell.get(q);
          car.min = Math.min(car.min, c.min);
          car.x += c.x * c.n;
          car.z += c.z * c.n;
          car.n += c.n;
          car.cells++;
          const [a, b] = q.split(',').map(Number);
          for (let dx = -1; dx <= 1; dx++)
            for (let dz = -1; dz <= 1; dz++) {
              const nk = a + dx + ',' + (b + dz);
              if (cell.has(nk) && !seen.has(nk)) {
                seen.add(nk);
                st.push(nk);
              }
            }
        }
        car.x /= car.n;
        car.z /= car.n;
        cars.push(car);
      }
      const gaps = [];
      for (const c of cars) {
        ray.set(new THREE.Vector3(c.x, c.min + 0.05, c.z), new THREE.Vector3(0, -1, 0));
        const h = ray.intersectObjects(ground, false)[0];
        gaps.push([
          +(c.min - (h ? h.point.y : NaN)).toFixed(3),
          +c.min.toFixed(2),
          c.x.toFixed(0),
          c.z.toFixed(0),
        ]);
      }
      gaps.sort((a, b) => b[0] - a[0]);
      const hist = {};
      for (const g of gaps) {
        const b = isNaN(g[0]) ? 'nohit' : (Math.round(g[0] * 10) / 10).toFixed(1);
        hist[b] = (hist[b] || 0) + 1;
      }
      console.log(
        '  CARINFO cars=' +
          gaps.length +
          ' hist(gap m)=' +
          JSON.stringify(hist) +
          ' top=' +
          JSON.stringify(gaps.slice(0, 8)) +
          ' groundMeshes=' +
          ground.length +
          ' mapY=' +
          mapGltf.scene.position.y,
      );
    }
    if (process.env.MAPRENDER) {
      const { renderTiles } = await import(
        pathToFileURL(path.join(root, 'tools/render-silhouettes.mjs')).href
      );
      renderTiles([mapGltf.scene], `/tmp/map_${MAP_ID}.png`, { tile: 700, cols: 1 });
      console.log(`  render /tmp/map_${MAP_ID}.png`);
    }
    const am = auditWorld(mw);
    if (am.worldBadOpaque === 0 && am.worldTransWriteDepth === 0) ok('map world materials depth-correct');
    else bad(`map world materials bad ${JSON.stringify(am)}`);
  }
}

// ---------- ZOMBIES ----------
console.log('\n[ZOMBIE] custom zombie models');
for (const t of ['boss', 'overlord']) {
  const cm = models.customModels['zombie_' + t];
  if (!cm) {
    bad(`zombie_${t}: нет GLB`);
    continue;
  }
  try {
    const def = ZOMBIE_TYPES[t];
    const m = models.cloneCustomZombie(cm, def.build?.h ? 1.8 * def.build.h : 1.85, 'zombie_' + t, def);
    m.mixer?.update(0.5);
    const bb = new THREE.Box3().setFromObject(m.root);
    const sz = bb.getSize(new THREE.Vector3());
    console.log(
      `  ${t}: height=${m.height?.toFixed(2)} box=${sz
        .toArray()
        .map((v) => v.toFixed(2))
        .join(
          'x',
        )} hit=${m.hit.length} actions=${Object.keys(m.actions || {}).join(',')} anims=${JSON.stringify(models.modelInfo['zombie_' + t]?.anims || []).slice(0, 200)}`,
    );
    if (process.env.RENDERZ) {
      const { renderTiles } = await import(
        pathToFileURL(path.join(root, 'tools/render-silhouettes.mjs')).href
      );
      for (const h of m.hit) h.visible = false;
      renderTiles([m.root], `/tmp/zombie_${t}.png`, { tile: 400, cols: 1 });
    }
    if (process.env.RENDERZ) {
      const nm = [];
      m.root.traverse((o) => {
        if (o.isMesh) {
          const b = new THREE.Box3().setFromObject(o);
          const s = b.getSize(new THREE.Vector3());
          nm.push(`${o.visible ? '' : '(H)'}${o.name} ${s.x.toFixed(1)}x${s.y.toFixed(1)}x${s.z.toFixed(1)}`);
        }
      });
      console.log('   meshes:', nm.join(' | '));
    }
    if (m.hit.length && sz.y > 2) ok(`zombie_${t} built`);
    else bad(`zombie_${t} looks wrong`);
  } catch (e) {
    bad(`zombie_${t} threw ${e.message}`);
  }
}

// ---------- WEAPONS ----------
console.log('\n[WEAPON] buildWeapon for all WEAPONS');
let wOk = 0,
  wBad = 0;
for (const w of WEAPONS) {
  let built;
  try {
    built = models.buildWeapon(w);
  } catch (e) {
    wBad++;
    bad(`buildWeapon(${w.id}) threw: ${e.message}`);
    continue;
  }
  if (built?.group && built?.muzzle) wOk++;
  else {
    wBad++;
    bad(`buildWeapon(${w.id}) returned no group/muzzle`);
  }
}
if (wBad === 0) ok(`all ${wOk} weapons built with muzzle`);
else bad(`${wBad} weapons failed`);

// ---------- GLB-оружие: ориентация (длина по -Z, верх по +Y, ствол спереди и сверху) ----------
console.log('\n[WEAPON-GLB] orientation of Sketchfab weapons');
{
  let gOk = 0,
    gWarn = 0;
  const _p = new THREE.Vector3();
  for (const w of WEAPONS) {
    const gl = models.customModels['weapon_' + w.id];
    if (!gl) {
      gWarn++;
      console.log(`  ! ${w.id}: нет GLB`);
      continue;
    }
    const melee = w.cat === 'melee';
    const vm = models.cloneCustomWeapon(gl, w.vmLen || 0.6, 'weapon_' + w.id, melee);
    vm.group.updateMatrixWorld(true);
    const pts = [];
    vm.group.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const pa = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pa.count / 3000));
      for (let i = 0; i < pa.count; i += step)
        pts.push(o.getVertexPosition(i, _p).applyMatrix4(o.matrixWorld).clone());
    });
    const bb = new THREE.Box3().setFromPoints(pts);
    const sz = bb.getSize(new THREE.Vector3());
    const front = pts.filter((p) => p.z < bb.min.z + sz.z * 0.12);
    const fy = front.reduce((a, p) => a + p.y, 0) / Math.max(1, front.length);
    const fyRel = (fy - bb.min.y) / Math.max(1e-6, sz.y);
    const flags = [];
    const xs = pts.map((p) => p.x).sort((a, b) => a - b),
      ys = pts.map((p) => p.y).sort((a, b) => a - b);
    const pq = (arr, q) => arr[Math.floor(q * (arr.length - 1))];
    const core = `core98=${(pq(xs, 0.99) - pq(xs, 0.01)).toFixed(2)}x${(pq(ys, 0.99) - pq(ys, 0.01)).toFixed(2)}`;
    if (!(sz.z >= sz.x && sz.z >= sz.y)) flags.push('длина не по Z');
    if (!melee && !['m60', 'm2'].includes(w.id) && sz.x > sz.y * 1.05) flags.push('лежит на боку');
    if (
      !melee &&
      w.id !== 'snowball' &&
      fyRel < (w.id === 'revolver' ? 0.08 : w.id === 'dbarrel' ? 0.2 : 0.42)
    )
      flags.push(`ствол внизу (${fyRel.toFixed(2)})`);
    const line = `${w.id.padEnd(13)} size=${sz
      .toArray()
      .map((v) => v.toFixed(2))
      .join(
        'x',
      )} frontY=${fyRel.toFixed(2)} ${core} lv=${models.levelAngle(pts, new THREE.Quaternion()).toFixed(2)} orient=${JSON.stringify(models.modelInfo['weapon_' + w.id]?.orient || {})}`;
    if (flags.length) {
      gWarn++;
      console.log('  ! ' + line + '  <- ' + flags.join(', '));
    } else {
      gOk++;
      console.log('    ' + line);
    }
  }
  if (process.env.NAMES)
    for (const id of process.env.NAMES.split(',')) {
      const nm = [];
      models.customModels['weapon_' + id].scene.traverse((o) => {
        if (o.isMesh) {
          const b = new THREE.Box3().setFromObject(o);
          const s = b.getSize(new THREE.Vector3());
          nm.push(`${o.name}[${o.parent?.name}] ${s.x.toFixed(2)}x${s.y.toFixed(2)}x${s.z.toFixed(2)}`);
        }
      });
      console.log('  NAMES', id, nm.join(' | '));
    }
  if (process.env.ANIMINFO)
    for (const id of process.env.ANIMINFO.split(',')) {
      const gl = models.customModels['weapon_' + id];
      if (!gl) continue;
      const ms = [];
      let bones = 0;
      gl.scene.traverse((o) => {
        if (o.isBone) bones++;
        if (o.isMesh) {
          const b = new THREE.Box3().setFromObject(o);
          const s = b.getSize(new THREE.Vector3());
          ms.push(
            `${o.visible ? '' : '(H)'}${o.isSkinnedMesh ? 'S:' : ''}${o.name}[${o.parent?.name}] ${s.x.toFixed(2)}x${s.y.toFixed(2)}x${s.z.toFixed(2)} v${o.geometry.attributes.position.count}`,
          );
        }
      });
      console.log(
        `  ANIM ${id} bones=${bones} info=${JSON.stringify(models.modelInfo['weapon_' + id] || {}).slice(0, 300)}`,
      );
      console.log('    meshes: ' + ms.join(' | '));
      console.log(
        '    clips: ' +
          (gl.animations || [])
            .map((c) => `${c.name}(${c.duration.toFixed(2)}s,${c.tracks.length}tr)`)
            .join(' | '),
      );
    }
  // ---------- анимации перезарядки ----------
  {
    const list = [];
    for (const w of WEAPONS) {
      const gl = models.customModels['weapon_' + w.id];
      if (!gl || w.cat === 'melee') continue;
      const vm = models.cloneCustomWeapon(gl, w.vmLen || 0.6, 'weapon_' + w.id, false);
      if (!vm.anim) continue;
      const sample = (u) => {
        models.setWeaponReloadAnim(vm.anim, u);
        vm.group.updateMatrixWorld(true);
        const pts = [];
        vm.group.traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          const pa = o.geometry.attributes.position;
          const st = Math.max(1, Math.floor(pa.count / 1500));
          for (let i = 0; i < pa.count; i += st)
            pts.push(o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld));
        });
        return pts;
      };
      const p0 = sample(0);
      let maxD = 0,
        maxC = 0;
      for (const u of [0.25, 0.5, 0.75]) {
        const p = sample(u);
        const c0 = new THREE.Box3().setFromPoints(p0).getCenter(new THREE.Vector3()),
          c1 = new THREE.Box3().setFromPoints(p).getCenter(new THREE.Vector3());
        maxC = Math.max(maxC, c0.distanceTo(c1));
        for (let i = 0; i < Math.min(p.length, p0.length); i++) maxD = Math.max(maxD, p[i].distanceTo(p0[i]));
      }
      sample(0);
      const len = w.vmLen || 0.6;
      list.push(w.id);
      console.log(
        `  ANIM-RELOAD ${w.id.padEnd(12)} ${JSON.stringify(models.modelInfo['weapon_' + w.id].reloadAnim)} hidden=${models.modelInfo['weapon_' + w.id].hiddenJunk} body=${vm.anim.body?.name || '-'} centerShift=${(maxC / len).toFixed(2)}L maxVert=${(maxD / len).toFixed(2)}L`,
      );
    }
    console.log(`  reload-animated weapons: ${list.length} (${list.join(',')})`);
    if (process.env.RENDERANIM) {
      const { renderTiles } = await import(
        pathToFileURL(path.join(root, 'tools/render-silhouettes.mjs')).href
      );
      const ids = process.env.RENDERANIM.split(',');
      for (const u of (process.env.ANIMU || '0,0.5').split(',').map(Number)) {
        const objs = ids.map((id) => {
          const w = WEAPONS.find((x) => x.id === id);
          const vm = models.cloneCustomWeapon(
            models.customModels['weapon_' + id],
            w.vmLen || 0.6,
            'weapon_' + id,
            false,
          );
          models.setWeaponReloadAnim(vm.anim, u);
          return vm.group;
        });
        renderTiles(objs, `/tmp/anim_${u}.png`, { tile: 240, cols: 4 });
        console.log(`  render /tmp/anim_${u}.png`);
      }
    }
  }
  if (process.env.ROLLINFO) {
    const _p = new THREE.Vector3();
    for (const w of WEAPONS) {
      if (w.cat === 'melee') continue;
      const gl = models.customModels['weapon_' + w.id];
      if (!gl) continue;
      const vm = models.cloneCustomWeapon(gl, w.vmLen || 0.6, 'weapon_' + w.id, false);
      vm.group.updateMatrixWorld(true);
      const pts = [];
      vm.group.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        if (o.isSkinnedMesh) o.skeleton.update();
        const pa = o.geometry.attributes.position;
        const st = Math.max(1, Math.floor(pa.count / 4000));
        for (let i = 0; i < pa.count; i += st)
          pts.push(o.getVertexPosition(i, _p).applyMatrix4(o.matrixWorld).clone());
      });
      const bb = new THREE.Box3().setFromPoints(pts);
      const sz = bb.getSize(new THREE.Vector3());
      const front = pts.filter((p) => p.z < bb.min.z + sz.z * 0.1);
      const fx = front.reduce((a, p) => a + p.x, 0) / front.length;
      const mid = pts.filter((p) => p.z > bb.min.z + sz.z * 0.3 && p.z < bb.max.z - sz.z * 0.2);
      const ys = mid.map((p) => p.y).sort((a, b) => a - b);
      const yT = ys[Math.floor(ys.length * 0.85)],
        yB = ys[Math.floor(ys.length * 0.15)];
      const top = mid.filter((p) => p.y >= yT),
        bot = mid.filter((p) => p.y <= yB);
      const xT = top.reduce((a, p) => a + p.x, 0) / top.length,
        xB = bot.reduce((a, p) => a + p.x, 0) / bot.length;
      const yTm = top.reduce((a, p) => a + p.y, 0) / top.length,
        yBm = bot.reduce((a, p) => a + p.y, 0) / bot.length;
      const roll = Math.atan2(xT - xB, yTm - yBm);
      const ai = models.weaponAlignInfo(vm.group);
      console.log(
        `  ALIGN ${w.id.padEnd(12)} yaw=${ai.yaw.toFixed(3)} pcaRoll=${ai.roll.toFixed(3)} elong=${ai.elong.toFixed(1)} frontX=${ai.frontX.toFixed(4)}`,
      );
      console.log(
        `  ROLL ${w.id.padEnd(12)} roll=${roll.toFixed(3)} frontX=${fx.toFixed(4)} topX=${xT.toFixed(4)} botX=${xB.toFixed(4)} bbX=${((bb.min.x + bb.max.x) / 2).toFixed(4)} w=${sz.x.toFixed(3)} muz=${vm.muzzle.position
          .toArray()
          .map((v) => v.toFixed(3))
          .join(',')}`,
      );
    }
  }
  if (process.env.VMSHOT) {
    // вид от первого лица: оружие в позе «от бедра» через камеру как в игре (fov 62, 16:9), кадры u = ANIMU
    const { renderPerspective } = await import(
      pathToFileURL(path.join(root, 'tools/render-silhouettes.mjs')).href
    );
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.01, 10);
    const frames = [];
    for (const id of process.env.VMSHOT.split(','))
      for (const u of (process.env.ANIMU || '0').split(',').map(Number)) {
        const w = WEAPONS.find((x) => x.id === id);
        const melee = w.cat === 'melee';
        const vm = models.cloneCustomWeapon(
          models.customModels['weapon_' + id],
          w.vmLen || 0.6,
          'weapon_' + id,
          melee,
        );
        if (vm.anim) models.setWeaponReloadAnim(vm.anim, u);
        const pivot = new THREE.Group();
        pivot.add(vm.group);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.11));
        hand.position.set(0.006, -0.068, 0.052);
        const hip = process.env.ADS
          ? [0, -0.15 + (w.cat === 'pistol' ? -0.02 : 0) - vm.muzzle.position.y, -0.38]
          : melee
            ? [0.3, -0.32, -0.5]
            : w.cat === 'pistol'
              ? (process.env.HIPP || '0.14,-0.15,-0.42').split(',').map(Number)
              : (process.env.HIPR || '0.18,-0.18,-0.48').split(',').map(Number);
        pivot.position.set(...hip);
        const hp = new THREE.Group();
        hp.add(hand);
        hp.position.copy(pivot.position);
        {
          pivot.updateMatrixWorld(true);
          const bb = new THREE.Box3();
          const v = new THREE.Vector3();
          pivot.traverse((o) => {
            if (!o.isMesh || !o.visible) return;
            if (o.isSkinnedMesh) o.skeleton.update();
            const pa = o.geometry.attributes.position;
            for (let i = 0; i < pa.count; i += 7)
              bb.expandByPoint(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld));
          });
          console.log(
            '  VM',
            id,
            u,
            'min',
            bb.min
              .toArray()
              .map((x) => x.toFixed(3))
              .join(','),
            'max',
            bb.max
              .toArray()
              .map((x) => x.toFixed(3))
              .join(','),
          );
        }
        frames.push([{ obj: pivot }, { obj: hp, color: [90, 140, 90] }]);
      }
    renderPerspective(frames, cam, '/tmp/vm.png', {
      overlay: [
        [0.695, 0.845, 0.977, 0.97],
        [0.02, 0.77, 0.33, 0.97],
        [0.13, 0.7, 0.74, 0.82],
      ],
    });
    console.log('  render /tmp/vm.png');
  }
  if (process.env.RENDER) {
    const { renderTiles } = await import(pathToFileURL(path.join(root, 'tools/render-silhouettes.mjs')).href);
    const ids = process.env.RENDER === '1' ? WEAPONS.map((w) => w.id) : process.env.RENDER.split(',');
    for (let i = 0; i < ids.length; i += 8) {
      const chunk = ids.slice(i, i + 8);
      const objs = chunk.map((id) => {
        const w = WEAPONS.find((x) => x.id === id);
        return models.cloneCustomWeapon(
          models.customModels['weapon_' + id],
          w.vmLen || 0.6,
          'weapon_' + id,
          w.cat === 'melee',
        ).group;
      });
      renderTiles(objs, `/tmp/weapons_${i / 8}.png`, { tile: 240, cols: 4 });
      console.log(`  render /tmp/weapons_${i / 8}.png: ${chunk.join(', ')}`);
    }
  }
  if (gWarn === 0) ok(`all ${gOk} GLB weapons oriented sanely`);
  else bad(`${gWarn} GLB weapons need orientation review`);
}

// ---------- PICKUPS ----------
console.log('\n[PICKUP] buildPickup');
let pOk = 0;
for (const pk of ['ammo', 'med', 'armor']) {
  try {
    models.buildPickup(pk);
    pOk++;
  } catch (e) {
    bad(`buildPickup(${pk}) threw: ${e.message}`);
  }
}
if (pOk === 3) ok('ammo/med/armor pickups built');

// ---------- 3P RIG / TP-CHECK (melee swing) ----------
console.log('\n[TP-CHECK] 3rd-person rig melee swing');
const wKnife = WEAPONS.find((w) => w.id === 'knife') || WEAPONS[0];
let rigOk = 0,
  rigBad = 0;
for (const o of PLAYER_OUTFITS) {
  if (!loaded.includes('player_' + o.id)) {
    console.log(`  (skip ${o.id} — no local GLB)`);
    continue;
  }
  let av;
  try {
    av = models.clonePlayerModel(o, 1.78);
  } catch (e) {
    rigBad++;
    bad(`clonePlayerModel(${o.id}) threw: ${e.message}`);
    continue;
  }
  try {
    av.setWeapon(wKnife);
  } catch (e) {
    rigBad++;
    bad(`setWeapon(${o.id}): ${e.message}`);
    continue;
  }
  // settle into idle, then begin a melee strike
  av.update(0.016, { pitch: 0 });
  av.triggerAction('melee', wKnife);
  av.update(0.001, { pitch: 0 });
  av.root.updateMatrixWorld(true);
  const p1 = av.weaponMount.getWorldPosition(new THREE.Vector3());
  // advance ~8 frames into the swing
  for (let i = 0; i < 8; i++) av.update(0.016, { pitch: 0 });
  av.root.updateMatrixWorld(true);
  const p2 = av.weaponMount.getWorldPosition(new THREE.Vector3());
  const disp = p1.distanceTo(p2);
  if (disp >= 0.08) rigOk++;
  else {
    rigBad++;
    bad(`melee swing too small for ${o.id}: ${disp.toFixed(3)}`);
  }
}
if (rigBad === 0) ok(`3P rig melee swing OK for ${rigOk} outfits`);
else bad(`${rigBad} rigs failed swing`);
// точное зеркало G.thirdPersonState(): размах рукояти ножа > 0.4, кончика ножа > 0.8, кончика катаны > 1.5
{
  const measureSwing = (av, wDef) => {
    av.setWeapon(wDef);
    av.update(0, { speed: 0, pitch: 0 });
    av.root.updateMatrixWorld(true);
    const gP = [],
      tP = [];
    av.triggerAction('melee', wDef);
    for (let i = 0; i < 26; i++) {
      av.update(0.02, { speed: 0, pitch: 0 });
      av.root.updateMatrixWorld(true);
      gP.push(av.weaponMount.getWorldPosition(new THREE.Vector3()));
      tP.push(av.muzzle.getWorldPosition(new THREE.Vector3()));
    }
    let gMax = 0,
      tMax = 0;
    for (let i = 0; i < tP.length; i++)
      for (let j = i + 1; j < tP.length; j++) {
        gMax = Math.max(gMax, gP[i].distanceTo(gP[j]));
        tMax = Math.max(tMax, tP[i].distanceTo(tP[j]));
      }
    return { gMax, tMax };
  };
  const wKat = WEAPONS.find((w) => w.id === 'katana');
  let spanBad = 0;
  for (const o of PLAYER_OUTFITS) {
    if (!loaded.includes('player_' + o.id)) continue;
    const av = models.clonePlayerModel(o, 1.78);
    const k = measureSwing(av, wKnife),
      kt = measureSwing(av, wKat);
    const okk = k.gMax > 0.4 && k.tMax > 0.8 && kt.tMax > 1.5;
    console.log(
      `    ${o.id.padEnd(10)} knifeGrip=${k.gMax.toFixed(3)} knifeTip=${k.tMax.toFixed(3)} katanaTip=${kt.tMax.toFixed(3)} ${okk ? '' : '<-- FAIL'}`,
    );
    if (!okk) spanBad++;
  }
  if (spanBad === 0) ok('melee swing spans (CI meleeAnimOk) OK');
  else bad(`${spanBad} outfits fail CI meleeAnimOk`);
}

// ---------- MAT-CHECK (mirrors G.materialAudit) ----------
// production render range: near 0.22, far = max(360, viewDist+150); default viewDist ~200 -> far 360
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.22, 360);
console.log('\n[MAT-CHECK] G.materialAudit-equivalent');
for (const [name, gltf] of Object.entries(models.customModels)) {
  const a = auditGltf(gltf, name);
  glbChecked++;
  glbBadOpaque += a.glbBadOpaque;
  glbBadSide += a.glbBadSide;
  glbBadTrans += a.glbBadTrans;
}
const w = auditWorld(world);
const depthRatio = +(camera?.far / camera?.near).toFixed(1);
const matOk =
  glbChecked >= 45 &&
  glbBadOpaque === 0 &&
  glbBadSide === 0 &&
  glbBadTrans === 0 &&
  w.worldBadOpaque === 0 &&
  w.worldTransWriteDepth === 0 &&
  w.skyOutskirtsOk === 2 &&
  w.skyOutskirtsBad === 0 &&
  camera.near >= 0.2 &&
  depthRatio < 2200;
console.log(
  `  glbChecked=${glbChecked} glbBadOpaque=${glbBadOpaque} glbBadSide=${glbBadSide} glbBadTrans=${glbBadTrans}`,
);
console.log(
  `  worldBadOpaque=${w.worldBadOpaque} worldTransWriteDepth=${w.worldTransWriteDepth} skyOutskirtsOk=${w.skyOutskirtsOk} skyOutskirtsBad=${w.skyOutskirtsBad} depthRatio=${depthRatio}`,
);
if (glbBadOpaque === 0) ok('GLB materials all opaque+depth-writing');
else bad(`${glbBadOpaque} GLB opaque-without-depth`);
if (glbBadSide === 0) ok('GLB materials all DoubleSide');
else bad(`${glbBadSide} GLB non-DoubleSide`);
if (glbBadTrans === 0) ok('GLB transparent materials only allowed optic lens');
else bad(`${glbBadTrans} GLB illegal transparent`);
if (w.worldBadOpaque === 0) ok('world opaque materials depth-write');
else bad(`${w.worldBadOpaque} world opaque-without-depth`);
if (w.worldTransWriteDepth === 0) ok('world transparent materials do not write depth');
else bad(`${w.worldTransWriteDepth} world transparent writing depth`);
if (w.skyOutskirtsOk === 2 && w.skyOutskirtsBad === 0) ok('sky background layers correctly non-occluding');
else bad('sky background layers wrong');
if (matOk) ok('MAT-CHECK (matOk=true)');
else bad('MAT-CHECK matOk=false');

console.log(`\n==== ${failures === 0 ? 'ALL LOCAL INVARIANTS PASSED' : failures + ' FAILURE(S)'} ====`);
process.exit(failures === 0 ? 0 : 1);
