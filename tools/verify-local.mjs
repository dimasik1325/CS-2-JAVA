// Local Node + Three.js verification harness for Zombies Shooter.
// Loads the committed .glb models from ./models, builds the world, weapons,
// pickups and 3rd-person rigs, and asserts the gameplay invariants:
//   MAT-CHECK  : no transparent / non-depth-writing PBR materials leak
//   TP-CHECK   : weapon-mounted-in-hand rig swings during melee
//   WORLD      : buildWorld produces colliders / spawns / dynamic prop templates
// This mirrors (without a real browser/GPU) the Electron ZS_SMOKE CI assertions.

import Module from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const hookCode = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "three") {
    return { url: ${JSON.stringify(pathToFileURL(path.join(root, "src/lib/three/build/three.module.js")).href)}, shortCircuit: true };
  }
  if (specifier.startsWith("three/addons/")) {
    const sub = specifier.slice("three/addons/".length);
    return { url: ${JSON.stringify(pathToFileURL(path.join(root, "src/lib/three/examples/jsm/")).href)} + sub, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
`;
Module.register("data:text/javascript;base64," + Buffer.from(hookCode).toString("base64"));

globalThis.ProgressEvent = class ProgressEvent { constructor(t, i = {}) { Object.assign(this, i); this.type = t; } };
globalThis.self = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const makeCtx = () => new Proxy({}, {
  get: (t, p) => {
    if (p in t) return t[p];
    if (p === "createLinearGradient" || p === "createRadialGradient") return () => ({ addColorStop() {} });
    if (p === "measureText") return () => ({ width: 10 });
    if (p === "getImageData") return () => ({ data: new Uint8ClampedArray(16) });
    if (p === "canvas") return { width: 4, height: 4 };
    return () => {};
  },
  set: (t, p, v) => (t[p] = v, true),
});
globalThis.document = {
  createElement(tag) {
    if (tag === "canvas") return { width: 4, height: 4, style: {}, getContext: makeCtx, addEventListener() {} };
    if (tag === "img") return { width: 4, height: 4, style: {}, addEventListener() {}, getContext: makeCtx };
    return { style: {}, width: 4, height: 4, addEventListener() {}, getContext: makeCtx };
  },
  createElementNS() { return { style: {}, addEventListener() {}, getContext: makeCtx }; },
  getElementById: () => null,
};
globalThis.window = {
  devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
  addEventListener() {}, removeEventListener() {},
  native: { externalModels: async () => ({ dir: null, files: [] }) },
};
globalThis.URL.createObjectURL = () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
globalThis.URL.revokeObjectURL = () => {};
globalThis.Image = class FakeImage { set src(_v) { setTimeout(() => { this.width = 4; this.height = 4; this.onload?.(); }, 0); } addEventListener(ev, fn) { if (ev === "load") this.onload = fn; } removeEventListener() {} };

const resolveFile = (u) => {
  let s = u && u.url ? u.url : String(u);
  if (s.startsWith("data:")) return null;
  const base = path.basename(s.replace(/[?#].*$/, ""));
  const candidate = path.join(root, "models", base);
  return fs.existsSync(candidate) ? candidate : path.join(root, base);
};
globalThis.fetch = async (u) => {
  const fp = resolveFile(u);
  if (!fp) return new Response(Buffer.from(String(u).split(",")[1] || "", "base64"), { status: 200 });
  const buf = fs.readFileSync(fp);
  return new Response(buf, { status: 200 });
};

const THREE = await import("three");
THREE.DefaultLoadingManager.setURLModifier((u) => {
  if (typeof u !== "string") return u;
  if (u.startsWith("file://") || u.startsWith("data:")) return u;
  return "file://" + root + "/" + u.replace(/^\.\.\//, "");
});
// Stub texture decode so Node does not need an image codec (geometry is what we verify)
THREE.ImageLoader.prototype.load = function (_u, onLoad) { onLoad && onLoad({ width: 4, height: 4, style: {}, addEventListener() {} }); return this; };
THREE.ImageBitmapLoader.prototype.load = function (_u, onLoad) { onLoad && onLoad({ width: 4, height: 4, close() {} }); return this; };

const models = await import(pathToFileURL(path.join(root, "src/js/models.js")).href);
const { buildWorld } = await import(pathToFileURL(path.join(root, "src/js/world.js")).href);
const { WEAPONS } = await import(pathToFileURL(path.join(root, "src/js/weapons.js")).href);
const { ZOMBIE_TYPES } = await import(pathToFileURL(path.join(root, "src/js/zombies.js")).href);
const { PLAYER_OUTFITS } = await import(pathToFileURL(path.join(root, "src/js/settings.js")).href);

let failures = 0;
const ok = (m) => console.log("  ✓ " + m);
const bad = (m) => { failures++; console.log("  ✗ " + m); };

const allIds = [
  ...models.PROP_IDS,
  ...WEAPONS.map((w) => "weapon_" + w.id),
  ...Object.keys(ZOMBIE_TYPES).map((z) => "zombie_" + z),
  ...PLAYER_OUTFITS.map((o) => "player_" + o.id),
];
const loaded = await models.loadCustomModels(allIds);
console.log(`\n[load] ${loaded.length} GLBs loaded locally (of ${allIds.length} requested)`);
if (loaded.length === 0) bad("no GLBs loaded — fetch stub or models dir broken");
else ok(`${loaded.length} GLBs loaded`);

// ---------- MAT-CHECK (mirrors G.materialAudit() in game.js) ----------
// GLB models: must be opaque, DoubleSide, depth-writing; only weapon optic-lens glass allowed transparent.
// World group: transparent materials allowed but must NOT write depth.
// Sky group: exactly the 2 background sky layers must be depthWrite=false, depthTest=false, renderOrder<0.
function auditGltf(gltf, name) {
  let glbBadOpaque = 0, glbBadSide = 0, glbBadTrans = 0;
  if (!gltf?.scene) return { glbBadOpaque, glbBadSide, glbBadTrans };
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (!m) continue;
      const label = ((m.name || "") + " " + (o.name || "")).toLowerCase();
      const isAllowedLens = name.startsWith("weapon_") && /(rds.*glass|optic.*glass|scope.*glass|lens)/i.test(label);
      if (!m.transparent && (!m.depthWrite || !m.depthTest || m.opacity < 1)) glbBadOpaque++;
      if (m.transparent && !isAllowedLens) glbBadTrans++;
      if (m.side !== THREE.DoubleSide) glbBadSide++;
    }
  });
  return { glbBadOpaque, glbBadSide, glbBadTrans };
}
function auditWorld(world) {
  let worldBadOpaque = 0, worldTransWriteDepth = 0;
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
  let skyOutskirtsOk = 0, skyOutskirtsBad = 0;
  if (world?.skyGroup) {
    world.skyGroup.traverse((o) => {
      if (!o.isMesh || (o.renderOrder !== -14 && o.renderOrder !== -13)) return;
      if (!o.material.depthWrite && !o.material.depthTest && o.renderOrder < 0) skyOutskirtsOk++;
      else skyOutskirtsBad++;
    });
  }
  return { worldBadOpaque, worldTransWriteDepth, skyOutskirtsOk, skyOutskirtsBad };
}
let glbChecked = 0, glbBadOpaque = 0, glbBadSide = 0, glbBadTrans = 0;
const checkObj = (root, tag) => { /* noop placeholder kept for compat */ };

// ---------- WORLD ----------
console.log("\n[WORLD] buildWorld");
const scene = new THREE.Scene();
const world = buildWorld(scene, { dynLights: 6 });
if (world.colliders.length > 100) ok(`colliders = ${world.colliders.length}`); else bad(`too few colliders (${world.colliders.length})`);
if (world.spawnPoints.length > 50) ok(`spawnPoints = ${world.spawnPoints.length}`); else bad(`too few spawnPoints (${world.spawnPoints.length})`);
if (world.barrels.length > 0) ok(`barrels = ${world.barrels.length}`); else bad("no explosive barrels");
if (world.rayMeshes.length > 100) ok(`rayMeshes = ${world.rayMeshes.length}`); else bad(`too few rayMeshes (${world.rayMeshes.length})`);
const ps = world.propStats || {};
console.log("  propStats:", JSON.stringify(ps));
const glbBacked = (ps.houses || 0) + (ps.buildings || 0) + (ps.ruins || 0) + (ps.gasStations || 0) + (ps.streetlights || 0) + (ps.lanterns || 0) + (ps.vehicles || 0) + (ps.containers || 0) + (ps.crates || 0) + (ps.dumpsters || 0) + (ps.barriers || 0) + (ps.sandbags || 0) + (ps.trees || 0);
if (glbBacked > 0) ok(`GLB-backed props placed = ${glbBacked}`); else bad("no GLB-backed props placed (all fallback)");
// every locally-available prop template must build
let tplOk = 0, tplMiss = 0;
for (const id of models.PROP_IDS) {
  if (!loaded.includes(id)) continue;
  if (models.getPropTemplate(id)) tplOk++; else { tplMiss++; bad(`missing prop template for ${id}`); }
}
console.log(`  prop templates locally available: ${tplOk} ok, ${tplMiss} missing`);

// ---------- MAP (готовая карта Sketchfab) ----------
{
  const worldMod = await import(pathToFileURL(path.join(root, "src/js/world.js")).href);
  const { MAP_ID } = await import(pathToFileURL(path.join(root, "src/js/mapworld.js")).href);
  let mapGltf = null;
  if (process.env.MAP_FILE) {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const buf = fs.readFileSync(path.resolve(root, process.env.MAP_FILE));
    mapGltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", res, rej));
  } else if (fs.existsSync(path.join(root, "models", MAP_ID + ".glb"))) {
    await models.loadCustomModels([MAP_ID]);
    mapGltf = models.customModels[MAP_ID] || null;
  }
  console.log("\n[MAP] Sketchfab map world");
  if (!mapGltf) console.log("  (map_city.glb нет локально — пропуск)");
  else {
    const t0 = Date.now();
    const mw = buildWorld(new THREE.Scene(), { dynLights: 6, map: mapGltf });
    const t1 = Date.now();
    console.log("  mapStats:", JSON.stringify(mw.mapStats), `build=${t1 - t0}ms HALF=${worldMod.HALF}`);
    if (mw.isMap) ok("world built from Sketchfab map"); else bad("map not used");
    if (mw.colliders.length > 20) ok(`map colliders = ${mw.colliders.length}`); else bad(`too few map colliders (${mw.colliders.length})`);
    if (mw.spawnPoints.length >= 30) ok(`map spawnPoints = ${mw.spawnPoints.length}`); else bad(`too few map spawnPoints (${mw.spawnPoints.length})`);
    if ((mw.mapStats?.reachable || 0) > 300) ok(`reachable area = ${mw.mapStats.reachable} m²`); else bad(`reachable area too small (${mw.mapStats?.reachable})`);
    if (mw.barrels.length > 0) ok(`map barrels = ${mw.barrels.length}`); else bad("no barrels on map");
    const st = mw.playerStart;
    const inside = mw.colliders.some((c) => !c.step && st.x + 0.4 > c.minX && st.x - 0.4 < c.maxX && st.z + 0.4 > c.minZ && st.z - 0.4 < c.maxZ);
    if (!inside) ok(`player start free (${st.x.toFixed(1)}, ${st.z.toFixed(1)})`); else bad("player start inside collider");
    const badSpawn = mw.spawnPoints.filter((p) => mw.colliders.some((c) => !c.step && !c.dead && p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ)).length;
    if (badSpawn === 0) ok("all spawn points outside colliders"); else bad(`${badSpawn} spawn points inside colliders`);
    // ASCII-превью сетки проходимости (для ручной проверки)
    const N = mw.N, H = worldMod.HALF, rows = [];
    const sp = new Set(mw.spawnPoints.map((p) => Math.floor(p.z + H) * N + Math.floor(p.x + H)));
    const sc = Math.floor(st.z + H) * N + Math.floor(st.x + H);
    for (let z = 0; z < N; z += 2) {
      let r = "";
      for (let x = 0; x < N; x++) { const c = z * N + x; r += c === sc ? "@" : sp.has(c) ? "z" : mw.grid[c] ? (mw.hgrid[c] >= 50 ? " " : "#") : "."; }
      rows.push(r);
    }
    fs.writeFileSync("/tmp/mapgrid.txt", rows.join("\n"));
    const am = auditWorld(mw);
    if (am.worldBadOpaque === 0 && am.worldTransWriteDepth === 0) ok("map world materials depth-correct"); else bad(`map world materials bad ${JSON.stringify(am)}`);
  }
}

// ---------- WEAPONS ----------
console.log("\n[WEAPON] buildWeapon for all WEAPONS");
let wOk = 0, wBad = 0;
for (const w of WEAPONS) {
  let built;
  try { built = models.buildWeapon(w); } catch (e) { wBad++; bad(`buildWeapon(${w.id}) threw: ${e.message}`); continue; }
  if (built?.group && built?.muzzle) wOk++;
  else { wBad++; bad(`buildWeapon(${w.id}) returned no group/muzzle`); }
}
if (wBad === 0) ok(`all ${wOk} weapons built with muzzle`); else bad(`${wBad} weapons failed`);

// ---------- GLB-оружие: ориентация (длина по -Z, верх по +Y, ствол спереди и сверху) ----------
console.log("\n[WEAPON-GLB] orientation of Sketchfab weapons");
{
  let gOk = 0, gWarn = 0;
  const _p = new THREE.Vector3();
  for (const w of WEAPONS) {
    const gl = models.customModels["weapon_" + w.id];
    if (!gl) { gWarn++; console.log(`  ! ${w.id}: нет GLB`); continue; }
    const melee = w.cat === "melee";
    const vm = models.cloneCustomWeapon(gl, w.vmLen || 0.6, "weapon_" + w.id, melee);
    vm.group.updateMatrixWorld(true);
    const pts = [];
    vm.group.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const pa = o.geometry.attributes.position; const step = Math.max(1, Math.floor(pa.count / 3000));
      for (let i = 0; i < pa.count; i += step) pts.push(o.getVertexPosition(i, _p).applyMatrix4(o.matrixWorld).clone());
    });
    const bb = new THREE.Box3().setFromPoints(pts); const sz = bb.getSize(new THREE.Vector3());
    const front = pts.filter((p) => p.z < bb.min.z + sz.z * 0.12);
    const fy = front.reduce((a, p) => a + p.y, 0) / Math.max(1, front.length);
    const fyRel = (fy - bb.min.y) / Math.max(1e-6, sz.y);
    const flags = [];
    const xs = pts.map((p) => p.x).sort((a, b) => a - b), ys = pts.map((p) => p.y).sort((a, b) => a - b);
    const pq = (arr, q) => arr[Math.floor(q * (arr.length - 1))];
    const core = `core98=${(pq(xs, 0.99) - pq(xs, 0.01)).toFixed(2)}x${(pq(ys, 0.99) - pq(ys, 0.01)).toFixed(2)}`;
    if (!(sz.z >= sz.x && sz.z >= sz.y)) flags.push("длина не по Z");
    if (!melee && !["m60", "m2"].includes(w.id) && sz.x > sz.y * 1.05) flags.push("лежит на боку");
    if (!melee && w.id !== "snowball" && fyRel < (w.id === "revolver" ? 0.08 : 0.42)) flags.push(`ствол внизу (${fyRel.toFixed(2)})`);
    const line = `${w.id.padEnd(13)} size=${sz.toArray().map((v) => v.toFixed(2)).join("x")} frontY=${fyRel.toFixed(2)} ${core} orient=${JSON.stringify(models.modelInfo["weapon_" + w.id]?.orient || {})}`;
    if (flags.length) { gWarn++; console.log("  ! " + line + "  <- " + flags.join(", ")); } else { gOk++; console.log("    " + line); }
  }
  if (process.env.NAMES) for (const id of process.env.NAMES.split(",")) { const nm = []; models.customModels["weapon_" + id].scene.traverse((o) => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); const s = b.getSize(new THREE.Vector3()); nm.push(`${o.name}[${o.parent?.name}] ${s.x.toFixed(2)}x${s.y.toFixed(2)}x${s.z.toFixed(2)}`); } }); console.log("  NAMES", id, nm.join(" | ")); }
  if (process.env.RENDER) {
    const { renderTiles } = await import(pathToFileURL(path.join(root, "tools/render-silhouettes.mjs")).href);
    const ids = process.env.RENDER === "1" ? WEAPONS.map((w) => w.id) : process.env.RENDER.split(",");
    for (let i = 0; i < ids.length; i += 8) {
      const chunk = ids.slice(i, i + 8);
      const objs = chunk.map((id) => { const w = WEAPONS.find((x) => x.id === id); return models.cloneCustomWeapon(models.customModels["weapon_" + id], w.vmLen || 0.6, "weapon_" + id, w.cat === "melee").group; });
      renderTiles(objs, `/tmp/weapons_${i / 8}.png`, { tile: 240, cols: 4 });
      console.log(`  render /tmp/weapons_${i / 8}.png: ${chunk.join(", ")}`);
    }
  }
  if (gWarn === 0) ok(`all ${gOk} GLB weapons oriented sanely`); else bad(`${gWarn} GLB weapons need orientation review`);
}

// ---------- PICKUPS ----------
console.log("\n[PICKUP] buildPickup");
let pOk = 0;
for (const pk of ["ammo", "med", "armor"]) {
  try { models.buildPickup(pk); pOk++; }
  catch (e) { bad(`buildPickup(${pk}) threw: ${e.message}`); }
}
if (pOk === 3) ok("ammo/med/armor pickups built");

// ---------- 3P RIG / TP-CHECK (melee swing) ----------
console.log("\n[TP-CHECK] 3rd-person rig melee swing");
const wKnife = WEAPONS.find((w) => w.id === "knife") || WEAPONS[0];
let rigOk = 0, rigBad = 0;
for (const o of PLAYER_OUTFITS) {
  if (!loaded.includes("player_" + o.id)) { console.log(`  (skip ${o.id} — no local GLB)`); continue; }
  let av;
  try { av = models.clonePlayerModel(o, 1.78); } catch (e) { rigBad++; bad(`clonePlayerModel(${o.id}) threw: ${e.message}`); continue; }
  try { av.setWeapon(wKnife); } catch (e) { rigBad++; bad(`setWeapon(${o.id}): ${e.message}`); continue; }
  // settle into idle, then begin a melee strike
  av.update(0.016, { pitch: 0 });
  av.triggerAction("melee", wKnife);
  av.update(0.001, { pitch: 0 });
  av.root.updateMatrixWorld(true);
  const p1 = av.weaponMount.getWorldPosition(new THREE.Vector3());
  // advance ~8 frames into the swing
  for (let i = 0; i < 8; i++) av.update(0.016, { pitch: 0 });
  av.root.updateMatrixWorld(true);
  const p2 = av.weaponMount.getWorldPosition(new THREE.Vector3());
  const disp = p1.distanceTo(p2);
  if (disp >= 0.08) rigOk++;
  else { rigBad++; bad(`melee swing too small for ${o.id}: ${disp.toFixed(3)}`); }
}
if (rigBad === 0) ok(`3P rig melee swing OK for ${rigOk} outfits`); else bad(`${rigBad} rigs failed swing`);
// точное зеркало G.thirdPersonState(): размах рукояти ножа > 0.4, кончика ножа > 0.8, кончика катаны > 1.5
{
  const measureSwing = (av, wDef) => {
    av.setWeapon(wDef);
    av.update(0, { speed: 0, pitch: 0 });
    av.root.updateMatrixWorld(true);
    const gP = [], tP = [];
    av.triggerAction("melee", wDef);
    for (let i = 0; i < 26; i++) {
      av.update(0.02, { speed: 0, pitch: 0 });
      av.root.updateMatrixWorld(true);
      gP.push(av.weaponMount.getWorldPosition(new THREE.Vector3()));
      tP.push(av.muzzle.getWorldPosition(new THREE.Vector3()));
    }
    let gMax = 0, tMax = 0;
    for (let i = 0; i < tP.length; i++) for (let j = i + 1; j < tP.length; j++) { gMax = Math.max(gMax, gP[i].distanceTo(gP[j])); tMax = Math.max(tMax, tP[i].distanceTo(tP[j])); }
    return { gMax, tMax };
  };
  const wKat = WEAPONS.find((w) => w.id === "katana");
  let spanBad = 0;
  for (const o of PLAYER_OUTFITS) {
    if (!loaded.includes("player_" + o.id)) continue;
    const av = models.clonePlayerModel(o, 1.78);
    const k = measureSwing(av, wKnife), kt = measureSwing(av, wKat);
    const okk = k.gMax > 0.4 && k.tMax > 0.8 && kt.tMax > 1.5;
    console.log(`    ${o.id.padEnd(10)} knifeGrip=${k.gMax.toFixed(3)} knifeTip=${k.tMax.toFixed(3)} katanaTip=${kt.tMax.toFixed(3)} ${okk ? "" : "<-- FAIL"}`);
    if (!okk) spanBad++;
  }
  if (spanBad === 0) ok("melee swing spans (CI meleeAnimOk) OK"); else bad(`${spanBad} outfits fail CI meleeAnimOk`);
}

// ---------- MAT-CHECK (mirrors G.materialAudit) ----------
// production render range: near 0.22, far = max(360, viewDist+150); default viewDist ~200 -> far 360
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.22, 360);
console.log("\n[MAT-CHECK] G.materialAudit-equivalent");
for (const [name, gltf] of Object.entries(models.customModels)) {
  const a = auditGltf(gltf, name);
  glbChecked++; glbBadOpaque += a.glbBadOpaque; glbBadSide += a.glbBadSide; glbBadTrans += a.glbBadTrans;
}
const w = auditWorld(world);
const depthRatio = +(camera?.far / camera?.near).toFixed(1);
const matOk = glbChecked >= 45 && glbBadOpaque === 0 && glbBadSide === 0 && glbBadTrans === 0
  && w.worldBadOpaque === 0 && w.worldTransWriteDepth === 0 && w.skyOutskirtsOk === 2 && w.skyOutskirtsBad === 0
  && camera.near >= 0.2 && depthRatio < 2200;
console.log(`  glbChecked=${glbChecked} glbBadOpaque=${glbBadOpaque} glbBadSide=${glbBadSide} glbBadTrans=${glbBadTrans}`);
console.log(`  worldBadOpaque=${w.worldBadOpaque} worldTransWriteDepth=${w.worldTransWriteDepth} skyOutskirtsOk=${w.skyOutskirtsOk} skyOutskirtsBad=${w.skyOutskirtsBad} depthRatio=${depthRatio}`);
if (glbBadOpaque === 0) ok("GLB materials all opaque+depth-writing"); else bad(`${glbBadOpaque} GLB opaque-without-depth`);
if (glbBadSide === 0) ok("GLB materials all DoubleSide"); else bad(`${glbBadSide} GLB non-DoubleSide`);
if (glbBadTrans === 0) ok("GLB transparent materials only allowed optic lens"); else bad(`${glbBadTrans} GLB illegal transparent`);
if (w.worldBadOpaque === 0) ok("world opaque materials depth-write"); else bad(`${w.worldBadOpaque} world opaque-without-depth`);
if (w.worldTransWriteDepth === 0) ok("world transparent materials do not write depth"); else bad(`${w.worldTransWriteDepth} world transparent writing depth`);
if (w.skyOutskirtsOk === 2 && w.skyOutskirtsBad === 0) ok("sky background layers correctly non-occluding"); else bad("sky background layers wrong");
if (matOk) ok("MAT-CHECK (matOk=true)"); else bad("MAT-CHECK matOk=false");

console.log(`\n==== ${failures === 0 ? "ALL LOCAL INVARIANTS PASSED" : failures + " FAILURE(S)"} ====`);
process.exit(failures === 0 ? 0 : 1);
