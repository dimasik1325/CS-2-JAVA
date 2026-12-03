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
