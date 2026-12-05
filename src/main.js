// ============================================================
// ARENA STRIKE v2.0 — main orchestrator
// Ties together: world, player, weapons, enemies, effects,
// audio, UI, game session. 100 features registered in config.
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import soldierGLB from '../assets/models/soldier.glb';
import alienGLB from '../assets/models/alien.glb';
import fpAkGLB from '../assets/models/fp_ak47.glb';
import fpPistolGLB from '../assets/models/fp_pistol.glb';
import fpShotgunGLB from '../assets/models/fp_shotgun.glb';
import fpSniperGLB from '../assets/models/fp_sniper.glb';
import itemMedGLB from '../assets/models/item_med.glb';
import itemAmmoGLB from '../assets/models/item_ammo.glb';

import { VERSION, GAME_TITLE, WEAPONS, MAPS, DEFAULT_SETTINGS, STORAGE_KEYS, KILLSTREAKS, FEATURES, POWERUPS } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { WeaponSystem, Viewmodel, fireBullet, ProjectileSystem, GrenadeSystem, WeaponRuntime } from './weapons.js';
import { EnemyManager, Enemy } from './enemies.js';
import {
  ParticleSystem, DecalSystem, TracerSystem, ShellSystem, RainSystem,
  LightningSystem, ScreenShake, SmokeCloud, ExplosionFX,
  bloodBurst, muzzleSmoke, sparkBurst, stepDust, pickupSparkle, levelPillar,
  DamageNumbers, FpsCounter,
} from './effects.js';
import { UI } from './ui.js';
import {
  GameSession, Progression, ScoreSystem, loadSettings, saveSettings,
  loadHighscores, xpForLevel,
} from './game.js';
import {
  initAudio, resumeAudio, setVolumes, play, playWeapon, startMusicLoop, stopMusicLoop,
  getAudioState,
} from './audio.js';

// ============================================================
// BOOTSTRAP DOM
// ============================================================
const mount = document.getElementById('app') || (() => {
  const d = document.createElement('div');
  d.id = 'app';
  document.body.appendChild(d);
  return d;
})();

// inject base styles once
injectStyles();
hideLegacyHtmlScreens();
// and again after DOM ready in case of late parse
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', hideLegacyHtmlScreens);
}

function hideLegacyHtmlScreens() {
  // old v1 screens from index.html must not overlay the new UI
  for (const id of ['screen-loading', 'screen-menu', 'screen-pause', 'screen-over', 'hud']) {
    const el = document.getElementById(id);
    if (el) {
      el.style.display = 'none';
      el.classList.add('hidden');
      el.setAttribute('aria-hidden', 'true');
    }
  }
  // belt & suspenders: any .screen not managed by new UI gets hidden
  document.querySelectorAll('body > .screen').forEach((el) => {
    if (!el.classList.contains('screen-menu') && el.id && el.id.startsWith('screen-')) {
      el.style.display = 'none';
      el.classList.add('hidden');
    }
  });
}

function injectStyles() {
  if (document.getElementById('arena-styles')) return;
  const style = document.createElement('style');
  style.id = 'arena-styles';
  style.textContent = `
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #04060a; }
    #app { width: 100%; height: 100%; position: relative; }
    canvas.gl { display: block; width: 100%; height: 100%; position: absolute; inset: 0; }
    @keyframes toastIn { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }
    @keyframes slideIn { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: none; } }
    button:focus { outline: none; }
    ::-webkit-scrollbar { width: 8px; }
    ::-webkit-scrollbar-thumb { background: #334; border-radius: 4px; }
    ::-webkit-scrollbar-track { background: #112; }
  `;
  document.head.appendChild(style);
}

// ============================================================
// CORE OBJECTS
// ============================================================
const settings = loadSettings(DEFAULT_SETTINGS);

// renderer
const renderer = new THREE.WebGLRenderer({
  antialias: settings.quality !== 'low',
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.quality === 'ultra' ? 2 : 1.5));
renderer.shadowMap.enabled = settings.shadows !== false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.className = 'gl';
mount.appendChild(renderer.domElement);

// scenes
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.08, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);

// second scene for viewmodel (no depth conflicts)
const viewScene = new THREE.Scene();

// systems
const world = new World(scene);
const player = new Player(camera, world);
const weapons = new WeaponSystem();
const effects = {
  particles: new ParticleSystem(scene, 4000),
  decals: new DecalSystem(scene, 180),
  tracers: new TracerSystem(scene, 60),
  shells: new ShellSystem(scene, 50),
  rain: new RainSystem(scene, 1400, 60),
  lightning: new LightningSystem(scene, null),
  shake: new ScreenShake(),
  smoke: new SmokeCloud(scene),
  explosions: new ExplosionFX(scene),
  dmgNums: null, // created after UI
  fps: null,
};
const projectiles = new ProjectileSystem(scene, world);
const grenades = new GrenadeSystem(scene, world);
const enemies = new EnemyManager(scene, world, makeEnemyModel);

// session + UI
const session = new GameSession();
session.settings = settings;

let ui = null;
let vm = null;
let assets = {};
let running = false;
let paused = false;
let lastT = performance.now();
let gameTime = 0;
let hurtFlash = 0;
let waveBannerShown = 0;
let slowmoFactor = 1;
let readyStreakKeys = { 1: 'radar', 2: 'airdrop', 3: 'overdrive', 4: 'reaper', 5: 'nuke' };
let tutorialTimer = 0;
let spawnPickupTick = 0;

// ============================================================
// INPUT
// ============================================================
const input = {
  fwd: 0, strafe: 0,
  jump: false, crouch: false, sprint: false, slide: false, dash: false,
  fire: false, ads: false, adsPressed: false, reload: false,
  melee: false, grenade: false,
  switchPrimary: false, switchSecondary: false,
  switchPrev: false, switchNext: false,
  lookDX: 0, lookDY: 0,
  streak1: false, streak2: false, streak3: false, streak4: false, streak5: false,
  pause: false, map: false,
};

const keys = new Set();
let pointerLocked = false;
let mouseSensitivityScale = 1;

function bindInput() {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    // prevent game keys scrolling
    if (['Space', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
      if (running && !paused) e.preventDefault();
    }
    if (e.code === 'Escape') {
      if (session.state === 'playing') togglePause(true);
      else if (session.state === 'paused') togglePause(false);
    }
    if (e.code === 'Tab' && running) {
      e.preventDefault();
      if (session.state === 'playing') togglePause(true);
      else if (session.state === 'paused') togglePause(false);
    }
    if (e.code === 'KeyM' && running && session.state === 'playing') {
      // toggle minimap size / visibility
      settings.showMinimap = !settings.showMinimap;
      saveSettings(settings);
    }
    // killstreak hotkeys 1-5? conflict with weapon switch — use F1-F5
    if (e.code === 'F1') input.streak1 = true;
    if (e.code === 'F2') input.streak2 = true;
    if (e.code === 'F3') input.streak3 = true;
    if (e.code === 'F4') input.streak4 = true;
    if (e.code === 'F5') input.streak5 = true;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  window.addEventListener('mousedown', (e) => {
    if (!running || paused) return;
    if (!pointerLocked) {
      renderer.domElement.requestPointerLock?.();
      return;
    }
    if (e.button === 0) { input.fire = true; input._fireEdge = true; }
    if (e.button === 2) { input.ads = true; input.adsPressed = true; }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) input.fire = false;
    if (e.button === 2) input.ads = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('mousemove', (e) => {
    if (!pointerLocked || paused || !running) return;
    input.lookDX += e.movementX || 0;
    input.lookDY += e.movementY || 0;
  });

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    if (!pointerLocked && running && session.state === 'playing' && !paused) {
      // auto-pause on unlock
      togglePause(true);
    }
  });

  window.addEventListener('wheel', (e) => {
    if (!running || paused) return;
    if (e.deltaY > 0) input.switchNext = true;
    else input.switchPrev = true;
  }, { passive: true });

  window.addEventListener('resize', onResize);
  window.addEventListener('blur', () => {
    if (running && session.state === 'playing' && !paused) togglePause(true);
  });
}

function readMovementInput() {
  input.fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  input.strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  input.jump = keys.has('Space');
  input.crouch = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC');
  input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.slide = keys.has('KeyC') && player.sprinting; // crouch while sprint = slide
  input.dash = keys.has('KeyQ');
  input.reload = keys.has('KeyR');
  input.melee = keys.has('KeyF');
  input.grenade = keys.has('KeyG');
  input.switchPrimary = keys.has('Digit1');
  input.switchSecondary = keys.has('Digit2');
}

function clearEdges() {
  input.adsPressed = false;
  input._fireEdge = false;
  input.switchPrev = false;
  input.switchNext = false;
  input.switchPrimary = false;
  input.switchSecondary = false;
  input.streak1 = input.streak2 = input.streak3 = input.streak4 = input.streak5 = false;
  input.lookDX = 0;
  input.lookDY = 0;
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const scale = settings.resolutionScale || 1;
  renderer.setSize(Math.floor(w * scale), Math.floor(h * scale), false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// ============================================================
// ASSETS LOADING
// ============================================================
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function parseGLB(buf) {
  return new Promise((resolve, reject) => {
    loader.parse(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      '', resolve, reject,
    );
  });
}

function prepareViewmodel(gltf, { forward = 'z+', scale = 1, y = 0 } = {}) {
  const scene = gltf.scene;
  scene.scale.setScalar(scale);
  scene.position.y = y;
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      o.renderOrder = 10;
      if (o.material) {
        o.material.depthTest = true;
        o.material.depthWrite = true;
      }
    }
  });
  if (forward === 'z-') {
    // ensure muzzle points -Z (three camera forward)
    // models from DPILS often +z — flip if needed (runtime check by bbox)
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    // no auto flip; models already tuned
  }
  return scene;
}

function prepareEnemyModel(gltf, def) {
  const s = gltf.scene;
  // face -Z? enemies use yaw = atan2(dir.x, dir.z) so model should face +Z
  s.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      // tint by type
      if (o.material && o.material.color && def && def.color != null) {
        // keep original textures; slight tint via emissive at low level
      }
    }
  });
  return s;
}

async function loadAllAssets(onProgress = () => {}) {
  const jobs = [
    ['soldier', soldierGLB, 1],
    ['alien', alienGLB, 1],
    ['fp_ak47', fpAkGLB, 1],
    ['fp_pistol', fpPistolGLB, 1],
    ['fp_shotgun', fpShotgunGLB, 1],
    ['fp_sniper', fpSniperGLB, 1],
    ['item_med', itemMedGLB, 1],
    ['item_ammo', itemAmmoGLB, 1],
  ];
  let done = 0;
  for (const [key, buf, scale] of jobs) {
    try {
      const gltf = await parseGLB(buf);
      assets[key] = gltf;
      onProgress(done / jobs.length, key);
    } catch (e) {
      console.warn('asset fail', key, e);
      assets[key] = null;
    }
    done++;
    onProgress(done / jobs.length, key);
  }
}

function makeEnemyModel(typeId, enemy) {
  const def = enemy.def;
  const key = def.model === 'alien' ? 'alien' : 'soldier';
  const src = assets[key];
  if (src && src.scene) {
    const m = src.scene.clone(true);
    // apply elite/boss tints
    if (enemy.elite || enemy.isBoss) {
      m.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          if (enemy.isBoss) o.material.emissive = new THREE.Color(0x330011);
          else if (enemy.elite) o.material.emissive = new THREE.Color(0x221100);
        }
      });
    }
    // scale to def scale (models are ~1.8m)
    m.scale.setScalar(1.0);
    return m;
  }
  // fallback capsule handled by EnemyManager._fallbackModel — return null to trigger it
  return null;
}

function buildViewmodel() {
  vm = new Viewmodel(camera, assets);
  // register weapons
  const map = {
    ak47: 'fp_ak47',
    pistol: 'fp_pistol',
    shotgun: 'fp_shotgun',
    sniper: 'fp_sniper',
    smg: 'fp_ak47',
    lmg: 'fp_ak47',
    revolver: 'fp_pistol',
    rocket: 'fp_sniper',
  };
  for (const [wid, assetKey] of Object.entries(map)) {
    const src = assets[assetKey];
    if (!src) continue;
    const model = src.scene.clone(true);
    // tune position for first-person
    // DPILS viewmodels: origin near grip; we place at right-hand offset in Viewmodel
    model.rotation.y = Math.PI; // face away from camera (-Z)
    model.position.set(0.05, -0.12, -0.15);
    model.scale.setScalar(wid === 'rocket' ? 0.9 : 1.0);
    vm.register(wid, model);
  }
  vm.addLaser(scene);
}

// ============================================================
// ENEMY CONTEXT CALLBACKS
// ============================================================
const enemyCtx = {
  player,
  world,
  spawnEnemyProjectile(from, dir) {
    const origin = from.pos.clone();
    origin.y += from.headY;
    enemies.spawnProjectile(origin, dir, from.projectileSpeed || 30, from.damage * 0.9);
    play('weapon:pistol');
  },
  onEnemyMelee(from) {
    if (!player.alive) return;
    // line of sight check
    const origin = from.pos.clone(); origin.y += 1.4;
    const dir = player.pos.clone().sub(origin).normalize();
    const hit = world.raycast(origin, dir, origin.distanceTo(player.pos));
    const blocked = hit && hit.t < origin.distanceTo(player.pos) - 0.5;
    if (blocked) return;
    player.takeDamage(from.damage);
    session.score.onDamageTaken(from.damage);
    hurtFlash = Math.min(1, hurtFlash + 0.55);
    effects.shake.add(0.35);
    play('hurt');
  },
  onEnemySuicide(from) {
    // explosion at position
    const p = from.pos.clone();
    explodeAt(p, from.def.explodeRadius || 5, from.damage, 'enemy');
  },
  onPlayerHitByProjectile(p) {
    player.takeDamage(p.damage);
    session.score.onDamageTaken(p.damage);
    hurtFlash = Math.min(1, hurtFlash + 0.4);
    effects.shake.add(0.2);
    play('hurt');
    bloodBurst(effects.particles, player.pos.clone().add(new THREE.Vector3(0, -0.3, 0)), p.dir.clone().negate(), 5);
  },
  healPulse(from) {
    const allies = enemies.alliesNear(from.pos, from.def.healRadius || 12);
    for (const a of allies) {
      if (a !== from) a.heal(from.def.healPulse || 30);
    }
    // visual ring
    pickupSparkle(effects.particles, from.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x44ddaa);
  },
  summonMinions(from, type, count) {
    for (let i = 0; i < count; i++) {
      const pos = from.pos.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6,
      ));
      const e = new Enemy(type, world, { difficulty: session.difficulty });
      e.spawnAt(pos);
      const m = makeEnemyModel(type, e) || enemies._fallbackModel(e);
      e.attachModel(m);
      enemies.list.push(e);
      enemies.director.notifySpawned();
    }
    ui?.toast(`${from.def.name} призывает подмогу!`, '#aa44ff', '👥');
    play('wave_start');
  },
};

// ============================================================
// EXPLOSIONS / DAMAGE helpers
// ============================================================
function explodeAt(point, radius, damage, source = 'player') {
  effects.explosions.spawn(point, radius);
  effects.particles.burst(point, 0xffaa33, 30, { speed: 9, size: 0.3, life: 0.8, gravity: -6 });
  effects.particles.burst(point, 0xff4400, 16, { speed: 5, size: 0.45, life: 1.1, gravity: 2 });
  effects.shake.add(Math.min(1, radius / 8));
  playExplosionAudio(radius);

  // damage enemies
  for (const e of [...enemies.list]) {
    if (!e.alive) continue;
    const d = e.pos.distanceTo(point);
    if (d > radius) continue;
    const falloff = 1 - (d / radius) * 0.7;
    const dmg = damage * falloff;
    const dir = e.pos.clone().sub(point).normalize();
    const died = e.takeDamage(dmg, { dir, source });
    if (died) onEnemyKilled(e, { weapon: source === 'player' ? 'rocket' : 'explosion', point: e.pos.clone() });
    else {
      // show damage number
      spawnDmgAt(e, dmg, false);
      session.score.onDamageDealt(dmg);
    }
  }

  // damage player if enemy explosion
  if (source === 'enemy' || source === 'barrel') {
    const d = player.pos.distanceTo(point);
    if (d < radius && player.alive) {
      const falloff = 1 - (d / radius) * 0.6;
      player.takeDamage(damage * falloff * 0.5);
      session.score.onDamageTaken(damage * falloff * 0.5);
      hurtFlash = Math.min(1, hurtFlash + 0.5);
      play('hurt');
    }
  }

  // damage props
  for (const prop of [...world.props]) {
    const pd = Math.hypot(prop.x - point.x, prop.z - point.z);
    if (pd < radius) {
      const destroyed = world.damageProp(prop, damage);
      if (destroyed) onPropDestroyed(destroyed, point);
    }
  }

  // chain barrels
  if (source !== 'chain') {
    for (const prop of [...world.props]) {
      if (prop.type !== 'barrel') continue;
      const pd = Math.hypot(prop.x - point.x, prop.z - point.z);
      if (pd < radius + 1) {
        // delayed chain
        setTimeout(() => {
          if (world.props.includes(prop)) {
            world.damageProp(prop, 999);
            explodeAt(new THREE.Vector3(prop.x, prop.y * 0.5, prop.z), prop.explosion.radius, prop.explosion.damage, 'chain');
          }
        }, 120 + Math.random() * 180);
      }
    }
  }
}

function playExplosionAudio(size) {
  play('explosion');
}

function onPropDestroyed(prop, point) {
  if (prop.type === 'barrel') {
    explodeAt(new THREE.Vector3(prop.x, 0.7, prop.z), prop.explosion.radius, prop.explosion.damage, 'barrel');
  } else {
    // wood burst
    effects.particles.burst(new THREE.Vector3(prop.x, 0.5, prop.z), 0xaa8844, 14, { speed: 5, size: 0.2, life: 0.7 });
    effects.shake.add(0.15);
    play('melee_hit');
    // maybe drop ammo
    if (Math.random() < 0.35) {
      pickups.spawn('ammo', new THREE.Vector3(prop.x, 0, prop.z), { life: 20 });
    }
  }
}

function spawnDmgAt(enemy, dmg, headshot) {
  if (!ui || !settings.showDamageNumbers) return;
  // project to screen
  const v = enemy.pos.clone();
  v.y += enemy.headY;
  v.project(camera);
  if (v.z > 1) return;
  const x = (v.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
  ui.spawnDamageNumber(x, y, dmg, { headshot });
}

// ============================================================
// PICKUPS manager (game.js PickupManager needs scene — instantiate)
// ============================================================
import { PickupManager } from './game.js';
const pickups = new PickupManager(scene, world);

// ============================================================
// KILL / HIT pipeline
// ============================================================
function onEnemyKilled(enemy, opts = {}) {
  const weapon = opts.weapon || 'rifle';
  const headshot = !!opts.headshot;

  // score + xp + streaks
  const result = session.addKillFeedback(
    { baseScore: enemy.scoreValue, xp: enemy.xpValue },
    { headshot, weapon },
  );

  // fx
  bloodBurst(effects.particles, opts.point || enemy.pos.clone().add(new THREE.Vector3(0, 1, 0)),
    opts.dir || new THREE.Vector3(0, 1, 0), 14);
  effects.shake.add(enemy.isBoss ? 0.5 : 0.12);

  // killfeed
  const wname = WEAPONS[weapon]?.name || (weapon === 'melee' ? 'Нож' : weapon === 'grenade' ? 'Граната' : weapon === 'explosion' ? '💥' : 'Пуля');
  ui?.pushKillfeed('ТЫ', enemy.def.name + (enemy.elite ? ` [${enemy.elite.name}]` : ''), { headshot, weapon: wname });

  // multikill
  if (result.multikill >= 2) ui?.showMultikill(result.multikill);
  if (result.multikill >= 2) play('multikill', result.multikill);

  // hit sounds
  if (headshot) {
    play('headshot');
    ui?.showHitmarker(true);
  } else {
    ui?.showHitmarker(false);
  }
  play('kill');

  // killstreak toasts
  for (const ks of result.streaks || []) {
    ui?.toast(`${ks.icon} ${ks.name}: ${ks.desc}`, '#ff8800', '', 3.5);
  }

  // levelup toasts
  for (const ev of result.xpEvents || []) {
    if (ev.type === 'levelup') {
      ui?.toast(`УРОВЕНЬ ${ev.level}!`, '#aa88ff', '⬆', 3);
      play('levelup');
      levelPillar(effects.particles, player.pos.clone());
      weapons.syncUnlocks(ev.level);
      // refill ammo as reward
      weapons.active?.refillAll();
    }
    if (ev.type === 'weapon_unlock') {
      ui?.toast(`Новое оружие: ${ev.name}!`, '#66ddff', '🔫', 3.5);
    }
  }

  // score toast for boss
  if (enemy.isBoss) {
    ui?.toast(`БОСС ПОВЕРЖЕН! +${result.points}`, '#ff2266', '👑', 4);
    session.score.bossKills++;
    effects.shake.add(0.8);
  }

  // director
  enemies.director.notifyKilled();

  // maybe drop loot
  const roll = Math.random();
  if (roll < 0.18) {
    pickups.spawn('medkit', enemy.pos.clone(), { life: 18 });
  } else if (roll < 0.4) {
    pickups.spawn('ammo', enemy.pos.clone(), { life: 18 });
  } else if (roll < 0.48) {
    const ids = Object.keys(POWERUPS);
    pickups.spawn(ids[(Math.random() * ids.length) | 0], enemy.pos.clone(), { life: 15 });
  }
}

// ============================================================
// WEAPON FIRE → world
// ============================================================
function handleWeaponEvents(events) {
  if (!events) return;
  const w = weapons.active;
  for (const ev of events) {
    if (ev.type === 'fire') {
      const wr = ev.weapon || w;
      const origin = camera.position.clone();
      const dir = player.getLookDir();

      // spread: base + bloom + move + air
      let spread = wr.spread;
      const hSpeed = Math.hypot(player.vel.x, player.vel.z);
      if (!player.onGround) spread += 0.03;
      else if (hSpeed > 1) spread += wr.hipSpread * 0.4 * Math.min(1, hSpeed / 6);

      // aim assist nudge on spread? just reduce slightly
      if (player.aimAssist > 0) spread *= (1 - player.aimAssist * 0.2);

      const damage = wr.damage;
      const hits = fireBullet(world, enemies, origin, dir, wr, damage, {
        spread,
        perks: weapons.active ? null : null,
        powerDmg: player.hasPowerup('dbl_damage') || session.killstreaks.has('overdrive'),
      });

      // process hits
      let anyHitEnemy = false;
      let anyHitWorld = false;
      for (const h of hits) {
        if (h.enemy) {
          anyHitEnemy = true;
          const died = h.died;
          session.score.onDamageDealt(h.damage);
          if (died) {
            onEnemyKilled(h.enemy, {
              headshot: h.headshot,
              weapon: wr.defId,
              point: h.point,
              dir: dir.clone(),
            });
          } else {
            bloodBurst(effects.particles, h.point, dir.clone(), h.headshot ? 10 : 6);
            spawnDmgAt(h.enemy, h.damage, h.headshot);
            ui?.showHitmarker(h.headshot);
            if (h.headshot) play('headshot');
            else play('hit');
          }
          // vampire perk
          if (weapons.active && perkOwned('vampire')) {
            player.heal(h.damage * 0.2);
          }
        } else if (h.entity) {
          anyHitWorld = true;
          const destroyed = world.damageProp(h.entity, h.damage || damage);
          if (destroyed) onPropDestroyed(destroyed, h.point);
          sparkBurst(effects.particles, h.point, h.normal || new THREE.Vector3(0, 1, 0));
          effects.decals.add(h.point, h.normal || new THREE.Vector3(0, 1, 0), h.entity?.type === 'crate' ? 1.3 : 1);
        } else if (h.point && !h.miss) {
          anyHitWorld = true;
          sparkBurst(effects.particles, h.point, h.normal || new THREE.Vector3(0, 1, 0));
          effects.decals.add(h.point, h.normal || new THREE.Vector3(0, 1, 0), 1);
        }

        // tracer from muzzle to point
        if (wr.def.tracers && h.point) {
          const muzzle = vm ? vm.getMuzzleWorld() : origin.clone();
          effects.tracers.fire(muzzle, h.point, 0xffdd88);
        }
      }

      // muzzle flash + smoke + shell
      if (vm) {
        const muzzle = vm.getMuzzleWorld();
        const mdir = player.getLookDir();
        muzzleSmoke(effects.particles, muzzle, mdir);
        vm.addKick(wr.def.kick || 0.05);
        // shells
        const right = player.getRight().clone();
        const up = new THREE.Vector3(0, 1, 0);
        const fwd = player.getForward().clone();
        effects.shells.eject(muzzle.clone().addScaledVector(right, 0.1).addScaledVector(fwd, -0.2), right, up, fwd);
      }
      effects.shake.add((wr.def.kick || 0.05) * 0.4);

      // rocket projectile
      if (wr.def.projectile === 'rocket') {
        const muzzle = vm ? vm.getMuzzleWorld() : camera.position.clone();
        const dirR = player.getLookDir();
        projectiles.spawnRocket(muzzle, dirR, wr.damage, wr.def.splash || 60, wr.def.splashRadius || 6);
      }

      // camera recoil
      const rec = ev;
      if (ev.h != null) {
        player.yaw += ev.h * 0.015 * (1 / Math.max(0.5, wr.adsT * 2 + 0.5));
        player.pitch += (ev.v || 0) * 0.02 * 0.5;
        // clamp handled in handleLook — do manual clamp
        const lim = Math.PI / 2 - 0.05;
        player.pitch = Math.max(-lim, Math.min(lim, player.pitch));
      }

      // dry/auto reload counter
      if (wr.ammo === 0) {
        session.score.onReload?.();
      }
    }

    if (ev.type === 'recoil') {
      // already applied above when fire event carries h/v; recoil events separate
    }

    if (ev.type === 'melee') {
      performMelee();
    }

    if (ev.type === 'grenade') {
      const dir = player.getLookDir();
      const origin = camera.position.clone().addScaledVector(dir, 0.5);
      grenades.throwGrenade(origin, dir, {
        damage: 100, radius: 6, owner: 'player', type: 'frag',
      });
    }
  }
}

function perkOwned(id) {
  return session.perkShop.owned.has(id);
}

function performMelee() {
  const origin = camera.position.clone();
  const dir = player.getLookDir();
  // check enemies within 2.2m
  const hits = enemies.raycastAll(origin, dir, 2.4);
  if (hits.length) {
    const h = hits[0];
    const dmg = 80;
    const died = h.enemy.takeDamage(dmg, { dir, source: 'melee' });
    bloodBurst(effects.particles, h.point, dir, 12);
    play('melee_hit');
    effects.shake.add(0.2);
    if (died) {
      onEnemyKilled(h.enemy, { weapon: 'melee', point: h.point, dir });
    } else {
      spawnDmgAt(h.enemy, dmg, false);
      session.score.onDamageDealt(dmg);
    }
  } else {
    // swing whiff — spark on wall?
    const hit = world.raycast(origin, dir, 2.2);
    if (hit) sparkBurst(effects.particles, hit.point, hit.normal);
  }
}

// ============================================================
// PROJECTILES / GRENADES callbacks
// ============================================================
function updateProjectiles(dt) {
  projectiles.update(dt, enemies, player, (point, p) => {
    explodeAt(point, p.splashRadius, p.damage, 'player');
  });

  grenades.update(dt, enemies, player, world, (point, g) => {
    if (g.type === 'smoke') {
      effects.smoke.spawn(point, 5, 10);
      play('explosion');
      return;
    }
    explodeAt(point, g.radius, g.damage, 'player');
  });
}

// ============================================================
// WAVE FLOW
// ============================================================
function updateWaves(dt) {
  const res = enemies.director.update(dt, (type, elite, boss) => {
    const ok = enemies.spawnOne(type, elite, boss);
    if (ok && boss) {
      ui?.showWaveBanner('👑 БОСС!', '#ff2266');
      ui?.toast('Босс на арене!', '#ff2266', '👑', 3);
      play('wave_start');
    }
    return ok;
  });

  session.wave = enemies.director.wave;
  session.waveState = {
    wave: enemies.director.wave,
    remaining: res.remaining || 0,
    progress: enemies.director.progress,
    intermission: res.intermission || 0,
    spawning: !!res.spawning,
    bossAlive: enemies.count((e) => e.isBoss) > 0,
  };

  // wave start banner
  if (enemies.director.wave !== waveBannerShown && !enemies.director.betweenWaves) {
    waveBannerShown = enemies.director.wave;
    const isBoss = enemies.director.bossWaves.has(enemies.director.wave);
    ui?.showWaveBanner(
      isBoss ? `ВОЛНА ${enemies.director.wave} — БОСС` : `ВОЛНА ${enemies.director.wave}`,
      isBoss ? '#ff2266' : '#ff4466',
    );
    play('wave_start');
    // spawn some pickups each wave
    if (enemies.director.wave > 1) {
      const pts = world.pickupPoints;
      for (let i = 0; i < 3; i++) {
        const p = pts[(Math.random() * pts.length) | 0];
        if (p) pickups.spawn(Math.random() > 0.5 ? 'medkit' : 'ammo', p.clone(), { life: 30 });
      }
    }
  }

  // wave complete → shop
  if (res.waveComplete && session.state === 'playing') {
    const info = session.score.endWave();
    session.progression.stats.bestWave = Math.max(session.progression.stats.bestWave, session.wave);
    ui?.showWaveBanner('ВОЛНА ОТБИТА', '#44ff88');
    play('wave_clear');
    if (info.noDamage) {
      ui?.toast(`БЕЗ УРОНА! +${info.bonus}`, '#44ff88', '✨', 3);
    }
    // XP for wave
    session.progression.addXp(50 + session.wave * 15);
    // enter shop (Feature #83)
    setTimeout(() => {
      if (session.state === 'playing') openShop();
    }, 900);
  }
}

function openShop() {
  session.enterShop(session.waveState);
  document.exitPointerLock?.();
  ui?.openShop(
    session.perkShop.offered,
    session.score.score,
    session.perkShop.rerollCost,
    session.perkShop.owned.size,
  );
}

// ============================================================
// STREAKS activation (F1-F5)
// ============================================================
function handleStreaks() {
  const map = [
    [input.streak1, 'radar'],
    [input.streak2, 'airdrop'],
    [input.streak3, 'overdrive'],
    [input.streak4, 'reaper'],
    [input.streak5, 'nuke'],
  ];
  for (const [pressed, id] of map) {
    if (!pressed) continue;
    const def = session.killstreaks.activate(id);
    if (!def) {
      ui?.showHint('Килстрик не готов', 1.2);
      play('error');
      continue;
    }
    ui?.toast(`${def.icon} ${def.name}!`, '#ff8800', '', 2.5);
    play('powerup');

    switch (id) {
      case 'radar':
        // already shows all on minimap when active — flag is enough
        break;
      case 'airdrop':
        pickups.spawn('medkit', player.pos.clone().add(new THREE.Vector3(2, 0, 0)), { life: 30 });
        pickups.spawn('ammo', player.pos.clone().add(new THREE.Vector3(-2, 0, 0)), { life: 30 });
        break;
      case 'overdrive':
        player.grantPowerup('dbl_damage', 10);
        break;
      case 'reaper':
        slowmoFactor = 0.45;
        setTimeout(() => { slowmoFactor = 1; }, 5000);
        break;
      case 'nuke': {
        const killed = enemies.killAll();
        for (const e of killed) {
          onEnemyKilled(e, { weapon: 'explosion', point: e.pos.clone() });
        }
        ui?.showWaveBanner('☢️ ЯДЕРНЫЙ УДАР', '#ffff44');
        effects.shake.add(1);
        for (let i = 0; i < 5; i++) {
          setTimeout(() => {
            const p = new THREE.Vector3((Math.random() - 0.5) * 60, 1, (Math.random() - 0.5) * 60);
            explodeAt(p, 10, 50, 'chain');
          }, i * 150);
        }
        break;
      }
    }
  }
}

// ============================================================
// PAUSE / FLOW
// ============================================================
function togglePause(on) {
  if (!running) return;
  if (on && session.state === 'playing') {
    session.state = 'paused';
    paused = true;
    document.exitPointerLock?.();
    ui?.showScreen('pause');
    stopMusicLoop();
  } else if (!on && session.state === 'paused') {
    session.state = 'playing';
    paused = false;
    ui?.showScreen('playing');
    ui?.showHud(true);
    renderer.domElement.requestPointerLock?.();
    startMusicLoop();
  }
}

function startRun(mapId, difficulty) {
  session.newRun(difficulty, mapId);
  running = true;
  paused = false;
  slowmoFactor = 1;
  waveBannerShown = 0;
  hurtFlash = 0;

  ui?.showLoading('ГЕНЕРАЦИЯ КАРТЫ…', MAPS[mapId]?.name || mapId);
  initAudio();
  resumeAudio();
  setVolumes({
    master: settings.masterVolume,
    music: settings.musicVolume,
    sfx: settings.sfxVolume,
  });

  // async load map
  setTimeout(async () => {
    try {
      ui?.setLoadingProgress(0.2, 'Строим геометрию…');
      await world.load(mapId);
      ui?.setLoadingProgress(0.5, 'Расставляем пропсы…');
      if (mapId === 'arena') await world.loadProps();
      ui?.setLoadingProgress(0.7, 'Размещаем противников…');

      // reset systems
      enemies.reset();
      enemies.difficulty = difficulty;
      enemies.director.difficulty = difficulty;
      projectiles.clear();
      grenades.clear();
      effects.particles.clear();
      effects.decals.clear();
      effects.tracers.clear();
      effects.shells.clear();
      effects.smoke.clear();
      effects.explosions.clear();
      pickups.clear();

      // player spawn
      const spawn = new THREE.Vector3(0, 0, 10);
      player.reset(spawn);
      player.applySettings(settings);
      player.regenEnabled = true;

      // weapons
      weapons.deserialize(null);
      weapons.syncUnlocks(session.progression.level);
      // give best unlocked primary
      let primary = 'ak47';
      const unlocked = [...weapons.unlocked].filter((id) => WEAPONS[id]?.slot === 'primary');
      if (unlocked.length) primary = unlocked[unlocked.length - 1];
      weapons.equipLoadout(primary, weapons.unlocked.has('pistol') ? 'pistol' : 'pistol');
      if (vm) vm.show(weapons.active?.defId || 'ak47');

      // pickups populate
      pickups.populate(world);
      // extra powerup spawns
      for (let i = 0; i < 4; i++) {
        const p = world.pickupPoints[(Math.random() * world.pickupPoints.length) | 0];
        if (p) {
          const ids = Object.keys(POWERUPS);
          pickups.spawn(ids[(Math.random() * ids.length) | 0], p.clone(), { life: 40 });
        }
      }

      // weather clear
      world.setWeather('clear');
      effects.rain.setEnabled(false);

      // streaks reset
      session.killstreaks.reset();

      // start waves
      enemies.director.startFirstWave();

      // music
      startMusicLoop();

      // HUD on
      ui?.showScreen('playing');
      ui?.showHud(true);
      session.state = 'playing';

      // tutorial (Feature #97)
      if (!session.tutorialShown) {
        ui?.showScreen('tutorial');
        session.state = 'paused';
        paused = true;
      } else {
        renderer.domElement.requestPointerLock?.();
      }

      ui?.setLoadingProgress(1, 'Готово');
      ui?.toast(`${MAPS[mapId]?.name || mapId} · ${DIFFICULTY_NAME(difficulty)}`, '#66ccff', '🗺', 3);
    } catch (e) {
      console.error('startRun failed', e);
      ui?.toast('Ошибка загрузки карты: ' + e.message, '#ff4455', '⚠', 5);
      ui?.showScreen('menu');
      running = false;
    }
  }, 50);
}

function DIFFICULTY_NAME(id) {
  return { easy: 'Новобранец', normal: 'Солдат', hard: 'Ветеран', nightmare: 'Кошмар' }[id] || id;
}

function finishTutorial() {
  session.tutorialShown = true;
  session.persist();
  session.state = 'playing';
  paused = false;
  ui?.showScreen('playing');
  ui?.showHud(true);
  renderer.domElement.requestPointerLock?.();
}

function restartRun() {
  const { mapId, difficulty } = session;
  running = false;
  startRun(mapId, difficulty);
}

function toMenu() {
  running = false;
  paused = false;
  session.state = 'menu';
  document.exitPointerLock?.();
  stopMusicLoop();
  enemies.reset();
  ui?.showScreen('menu');
  ui?.refreshScores(loadHighscores());
}

function onPlayerDeath() {
  play('death');
  stopMusicLoop();
  effects.shake.add(1);
  document.exitPointerLock?.();

  const res = session.onPlayerDeath();
  const newAch = [...session.achievements.queue]; // toast queue
  session.achievements.queue = [];

  // collect new achievements from session
  const achieved = [];
  for (const a of newAch) achieved.push(a);

  const isNewBest = res.entry.score >= (session.progression.stats.bestScore || 0);
  ui?.openDeath({
    entry: res.entry,
    score: session.score,
    wave: session.wave,
    progression: session.progression,
    distance: player.stats.distance,
    bestScore: session.progression.stats.bestScore,
    isNewBest,
    newAchievements: achieved,
  });
}

// ============================================================
// SETTINGS apply
// ============================================================
function applySettings(s) {
  camera.fov = s.fov;
  camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = s.shadows !== false;
  player.applySettings(s);
  setVolumes({
    master: s.masterVolume,
    music: s.musicVolume,
    sfx: s.sfxVolume,
  });
  // quality
  const pr = s.quality === 'ultra' ? 2 : s.quality === 'high' ? 1.5 : s.quality === 'medium' ? 1.25 : 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pr));
  onResize();
  if (ui) ui.setCrosshair(s.crosshairStyle, s.crosshairColor, s.crosshairSize);
  // fps counter visibility handled in hud update
}

function persistSettings() {
  saveSettings(settings);
}

// ============================================================
// UI construction (needs callbacks)
// ============================================================
function buildUI() {
  ui = new UI(mount, session, {
    startRun: (map, diff) => startRun(map, diff),
    resume: () => togglePause(false),
    restart: () => restartRun(),
    toMenu: () => toMenu(),
    applySettings: (s) => applySettings(s),
    saveSettings: () => persistSettings(),
    buyPerk: (id) => {
      const r = session.perkShop.buy(id, session.score.score);
      if (r.ok) {
        session.score.score -= r.cost;
        player.addPerk(r.perk.id);
        play('buy');
        ui?.toast(`Перк: ${r.perk.name}`, '#c9f', ' perk', 2.5);
        ui?.openShop(session.perkShop.offered, session.score.score, session.perkShop.rerollCost, session.perkShop.owned.size);
      } else {
        play('error');
        ui?.showHint(r.reason === 'money' ? 'Не хватает очков' : 'Уже куплено', 1.5);
      }
    },
    rerollShop: () => {
      const r = session.perkShop.reroll(session.score.score);
      if (r.ok) {
        session.score.score -= r.cost;
        play('click');
        ui?.openShop(session.perkShop.offered, session.score.score, session.perkShop.rerollCost, session.perkShop.owned.size);
      } else play('error');
    },
    skipShop: () => {
      session.score.score += 300;
      leaveShop();
    },
    leaveShop: () => leaveShop(),
    finishTutorial: () => finishTutorial(),
  });

  effects.dmgNums = new DamageNumbers(ui.hudDmgLayer);
  effects.fps = new FpsCounter(ui.hudFps);
  ui.setCrosshair(settings.crosshairStyle, settings.crosshairColor, settings.crosshairSize);
}

function leaveShop() {
  session.leaveShop();
  ui?.showScreen('playing');
  ui?.showHud(true);
  renderer.domElement.requestPointerLock?.();
  // heal a bit between waves
  player.heal(15);
  startMusicLoop();
}

// ============================================================
// MAIN LOOP
// ============================================================
function tick(now) {
  requestAnimationFrame(tick);
  window.__rafN = (window.__rafN || 0) + 1;
  let dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (window.__lastState !== session.state + '|' + paused) {
    window.__lastState = session.state + '|' + paused;
    window.__stateLog = window.__stateLog || [];
    window.__stateLog.push(window.__lastState + '@' + Math.round(performance.now()));
  }

  // FPS
  effects.fps?.update(dt);

  // always render (menu has 3D bg? we render world if loaded)
  if (!running) {
    // idle: slow rotate camera for menu backdrop if world loaded
    if (world.root.children.length) {
      camera.position.set(Math.sin(now * 0.0002) * 30, 12, Math.cos(now * 0.0002) * 30);
      camera.lookAt(0, 2, 0);
      world.flickerTorches(now * 0.001);
      renderer.render(scene, camera);
    } else {
      renderer.clear();
    }
    ui?.tick(dt);
    clearEdges();
    return;
  }

  if (session.state === 'playing' && !paused) {
    try {
    // keep legacy v1 overlay hidden every frame
    if (window.__legCheck === undefined) window.__legCheck = 0;
    if ((window.__legCheck++ % 15) === 0) hideLegacyHtmlScreens();
    // slowmo (reaper streak)
    const sdt = dt * slowmoFactor;
    gameTime += sdt;
    player.gameTime = gameTime;
    window.__tickN = (window.__tickN || 0) + 1;

    // look
    readMovementInput();
    if (input.lookDX || input.lookDY) {
      player.handleLook(input.lookDX, input.lookDY);
    }

    // aim assist
    if (player.aimAssist > 0) {
      player.applyAimAssist(enemies.list, sdt);
    }

    // player
    player.update(sdt, input);

    // footstep dust
    // (audio handled in player)

    // weapons
    const events = weapons.update(sdt, input, player, session.perkShop.owned);
    handleWeaponEvents(events);
    // ADS zoom
    const w = weapons.active;
    if (w) {
      const targetFov = w.adsing
        ? settings.fov / w.adsZoom
        : settings.fov;
      camera.fov += (targetFov - camera.fov) * Math.min(1, 12 * sdt);
      camera.updateProjectionMatrix();

      // auto reload
      w.maybeAutoReload(session.perkShop.owned);
      // switch viewmodel
      if (vm && vm.currentId !== w.defId) {
        vm.show(w.defId);
      }
      // skin tint (Feature #92)
      if (vm && w.skin && vm.currentId) {
        // apply once per skin change
        if (vm._lastSkin !== w.defId + w.skin) {
          vm._lastSkin = w.defId + w.skin;
          const tint = { classic: 0xffffff, gold: 0xffcc33, arctic: 0xbfe8ff, red: 0xff4444, purple: 0xaa44ff, camo: 0x668844 }[w.skin] || 0xffffff;
          vm.setSkinTint(w.defId, tint);
        }
      }
    }
    if (vm) vm.update(sdt, w, player, input);

    // enemies
    const waveRes = enemies.update(sdt, enemyCtx);

    // waves
    updateWaves(sdt);

    // projectiles
    updateProjectiles(sdt);

    // pickups
    pickups.update(sdt, player, {
      refillAmmo: (frac) => {
        const w2 = weapons.active;
        if (w2) w2.addAmmo(frac, session.perkShop.owned);
        // also secondary
        const sec = weapons.slots.secondary;
        if (sec && sec !== w2) sec.addAmmo(frac * 0.5, session.perkShop.owned);
      },
      onPickup: (type, def) => {
        if (type === 'medkit') ui?.showHint('+35 HP', 1);
        if (type === 'ammo') ui?.showHint('+Патроны', 1);
        if (def) ui?.toast(def.name, '#' + (def.color || 0xffffff).toString(16).padStart(6, '0'), def.icon, 2);
        pickupSparkle(effects.particles, player.pos.clone().add(new THREE.Vector3(0, -0.5, 0)),
          (POWERUPS[type] && POWERUPS[type].color) || (type === 'medkit' ? 0x44ff88 : 0xffcc44));
      },
    });

    // session timers
    session.update(sdt);

    // streaks input
    handleStreaks();

    // world tick
    world.weatherTick(sdt);
    world.flickerTorches(now * 0.001);

    // weather particles
    const wdef = world.weather;
    if (wdef === 'rain' || wdef === 'storm') {
      effects.rain.setEnabled(true);
      effects.rain.update(sdt, player.pos);
      if (wdef === 'storm' && effects.lightning) {
        effects.lightning.update(sdt);
        if (effects.lightning.flash > 0.9 && Math.random() < 0.3) play('lightning');
      }
    } else {
      effects.rain.setEnabled(false);
    }

    // effects update
    effects.particles.update(sdt);
    effects.decals.fadeAll(sdt);
    effects.tracers.update(sdt);
    effects.shells.update(sdt, world.floorY);
    effects.smoke.update(sdt);
    effects.explosions.update(sdt);
    effects.shake.update(sdt);
    effects.dmgNums?.update(sdt);
    hurtFlash = Math.max(0, hurtFlash - sdt * 1.5);

    // low HP pulse sound?
    // camera shake apply
    camera.position.x += effects.shake.offset.x;
    camera.position.y += effects.shake.offset.y;
    camera.position.z += effects.shake.offset.z;
    camera.rotation.z += effects.shake.rotOffset;

    // death check
    if (!player.alive) {
      onPlayerDeath();
    }
    } catch (err) {
      window.__tickErr = String(err && err.stack || err);
      console.error('TICK', err);
    }

    // HUD data
    const ww = weapons.active;
    const xpNeed = xpForLevel(session.progression.level);
    ui?.updateHud({
      wave: session.wave,
      score: session.score.score,
      combo: session.score.combo,
      enemies: session.waveState.remaining,
      spawning: session.waveState.spawning,
      waveProgress: session.waveState.progress,
      hp: player.hp,
      maxHp: player.maxHp,
      armor: player.armor,
      maxArmor: player.maxArmor,
      stamina: player.stamina,
      maxStamina: player.maxStamina,
      yaw: player.yaw,
      weapon: ww ? {
        name: ww.def.name,
        ammo: ww.ammo,
        reserve: ww.reserveAmmo,
        reloading: ww.reloading,
        grenades: ww.grenades,
        skin: ww.skin,
      } : null,
      powerups: player.getHudState().powerups,
      streaks: session.killstreaks.listActive(),
      readyStreaks: [...session.killstreaks.unlockedThisRun].map((id, i) => ({
        ...KILLSTREAKS.find((k) => k.id === id),
        key: ['F1', 'F2', 'F3', 'F4', 'F5'][KILLSTREAKS.findIndex((k) => k.id === id)] || 'F1',
      })),
      level: session.progression.level,
      xp: session.progression.xp,
      xpNext: xpNeed,
      showFps: settings.showFps,
      fpsText: effects.fps ? `FPS ${effects.fps.fps} (min ${effects.fps.min} max ${effects.fps.max})` : '',
      showMinimap: settings.showMinimap,
      hurtFlash,
      scoped: ww && ww.adsing && ww.adsZoom > 2,
      adsZoom: ww ? ww.adsZoom : 1,
    });

    // minimap
    if (settings.showMinimap && ui) {
      const showAll = session.killstreaks.has('radar');
      // temporarily filter: always show boss/elite; others within range unless radar
      const listForMap = showAll ? enemies.list : enemies.list.filter((e) =>
        e.isBoss || e.elite || e.pos.distanceTo(player.pos) < 25,
      );
      ui.drawMinimap(world, player, listForMap, pickups.items);
    }

    // tutorial hint timer
    if (session.tutorialShown && gameTime < 8) {
      // brief control reminders
    }

    // render: 2-pass
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (vm) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(viewScene, camera);
      renderer.autoClear = true;
    }
  } else if (session.state === 'paused' || session.state === 'shop'
    || session.state === 'dead' || session.state === 'menu') {
    // freeze world but keep rendering last frame state
    if (world.root.children.length) {
      renderer.render(scene, camera);
      if (vm) {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(viewScene, camera);
        renderer.autoClear = true;
      }
    }
    ui?.tick(dt);
  }

  clearEdges();
}

// ============================================================
// DEBUG API (smoke tests)
// ============================================================
window.__game = {
  start(opts = {}) {
    startRun(opts.map || 'arena', opts.difficulty || 'normal');
    return true;
  },
  state() {
    const w = weapons.active;
    return {
      running,
      state: session.state,
      paused,
      hp: player.hp,
      maxHp: player.maxHp,
      armor: player.armor,
      pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
      yaw: player.yaw,
      pitch: player.pitch,
      alive: player.alive,
      wave: session.wave,
      enemies: enemies.list.filter((e) => e.alive).length,
      score: session.score.score,
      combo: session.score.combo,
      kills: session.score.kills,
      level: session.progression.level,
      weapon: w ? {
        id: w.defId, name: w.def.name, ammo: w.ammo, reserve: w.reserveAmmo,
        reloading: w.reloading, adsing: w.adsing, skin: w.skin,
        attachments: [...w.attachments],
      } : null,
      stamina: player.stamina,
      sprinting: player.sprinting,
      crouching: player.crouching,
      sliding: player.sliding,
      mapId: world.mapId,
      weather: world.weather,
      props: world.props.length,
      colliders: world.boxColliders.length,
      spawnPoints: world.spawnPoints.length,
      fps: effects.fps ? effects.fps.fps : 0,
      features: FEATURES.length,
      version: VERSION,
      audio: getAudioState(),
      streaks: [...session.killstreaks.unlockedThisRun],
      perks: [...session.perkShop.owned],
      debug: {
        tickN: window.__tickN || 0,
        rafN: window.__rafN || 0,
        stateLog: (window.__stateLog || []).slice(-8),
        tickErr: window.__tickErr || null,
        invuln: +(player.invulnTimer || 0).toFixed(2),
        god: player.godMode,
        gameTime: +(gameTime || 0).toFixed(1),
        drawT: w ? +(w.drawT || 0).toFixed(2) : null,
        cd: w ? +(w.cooldown || 0).toFixed(2) : null,
        fire: input.fire,
        fireHeld: w ? w.triggerHeld : null,
        canFire: w ? w.canFire : null,
        alive: player.alive,
        directorWave: enemies.director.wave,
        spawnQ: enemies.director.spawnQueue.length,
        directorAlive: enemies.director.alive,
        between: enemies.director.betweenWaves,
      },
    };
  },
  spawn(type = 'grunt', opts = {}) {
    return enemies.spawnOne(type, opts.elite || null, !!opts.boss);
  },
  look(yaw, pitch) {
    player.yaw = yaw;
    player.pitch = pitch;
  },
  damage(amount = 10) {
    player.invulnTimer = 0;
    player.godMode = false;
    const r = player.takeDamage(amount);
    session.score.onDamageTaken(amount);
    return r;
  },
  setGod(on) {
    player.godMode = !!on;
    return player.godMode;
  },
  skipDraw() {
    const w = weapons.active;
    if (w) { w.drawT = 0; w.cooldown = 0; }
    return true;
  },
  tickN() { return window.__tickN || 0; },
  rafN() { return window.__rafN || 0; },
  heal(amount = 50) {
    player.heal(amount);
    return player.hp;
  },
  switchWeapon(slot) {
    return weapons.switchSlot(slot);
  },
  fireOnce() {
    input.fire = true;
    input._fireEdge = true;
    setTimeout(() => { input.fire = false; }, 30);
    return true;
  },
  setFire(on) {
    input.fire = !!on;
  },
  setAds(on) {
    input.ads = !!on;
    input.adsPressed = !!on;
  },
  move(fwd, strafe) {
    input.fwd = fwd;
    input.strafe = strafe;
  },
  debugViewmodel() {
    if (!vm || !vm.currentModel) return { error: 'no vm' };
    const box = new THREE.Box3().setFromObject(vm.currentModel);
    return {
      id: vm.currentId,
      visible: vm.currentModel.visible,
      pos: vm.currentModel.position.toArray().map((n) => +n.toFixed(3)),
      worldMin: box.min.toArray().map((n) => +n.toFixed(3)),
      worldMax: box.max.toArray().map((n) => +n.toFixed(3)),
      cameraPos: camera.position.toArray().map((n) => +n.toFixed(3)),
      rootPos: vm.root.position.toArray().map((n) => +n.toFixed(3)),
    };
  },
  listFeatures() {
    return FEATURES.map((f) => `#${f.id} ${f.name}`);
  },
  settings() {
    return { ...settings };
  },
  setSetting(key, value) {
    settings[key] = value;
    applySettings(settings);
    persistSettings();
    return settings[key];
  },
  unlockAll() {
    weapons.unlocked = new Set(Object.keys(WEAPONS));
    weapons.syncUnlocks(99);
    session.progression.level = 99;
    return true;
  },
  grantStreak(id) {
    session.killstreaks.unlockedThisRun.add(id);
    return true;
  },
  buyPerk(id) {
    const r = session.perkShop.buy(id, session.score.score);
    if (r.ok) {
      session.score.score -= r.cost;
      player.addPerk(id);
    }
    return r;
  },
  killAll() {
    const list = enemies.list.filter((e) => e.alive);
    for (const e of list) {
      e.takeDamage(99999, {});
      onEnemyKilled(e, { weapon: 'rifle', point: e.pos.clone() });
    }
    return list.length;
  },
  skipWave() {
    return this.killAll();
  },
  tutorialDone() {
    finishTutorial();
    return true;
  },
  forceShop() {
    openShop();
    return true;
  },
  weather(id) {
    world.setWeather(id);
    return world.weather;
  },
  loadMap(id) {
    return world.load(id);
  },
  pause(on) {
    togglePause(!!on);
    return session.state;
  },
};

// ============================================================
// INIT
// ============================================================
async function init() {
  hideLegacyHtmlScreens();
  bindInput();
  buildUI();
  applySettings(settings);
  onResize();

  ui?.showLoading('ЗАГРУЗКА МОДЕЛЕЙ…', 'Sketchfab FPS Pack + карта');

  await loadAllAssets((frac, name) => {
    ui?.setLoadingProgress(frac * 0.8, name);
  });

  ui?.setLoadingProgress(0.85, 'Собираем видовое оружие…');
  buildViewmodel();

  // preload arena so menu has backdrop
  ui?.setLoadingProgress(0.9, 'Прелоад арены…');
  try {
    await world.load('arena');
    await world.loadProps();
    // place camera for menu
    camera.position.set(25, 14, 25);
    camera.lookAt(0, 2, 0);
  } catch (e) {
    console.warn('menu backdrop failed', e);
  }

  ui?.setLoadingProgress(1, 'Готово');
  ui?.showScreen('menu');
  ui?.refreshScores(loadHighscores());

  // click-to-start audio context
  const unlock = () => {
    initAudio();
    resumeAudio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  running = false;
  lastT = performance.now();
  requestAnimationFrame(tick);

  console.log(`${GAME_TITLE} v${VERSION} ready — ${FEATURES.length} features`);
}

init().catch((e) => {
  console.error('INIT FAILED', e);
  document.body.innerHTML = `<pre style="color:#f66;padding:20px;">INIT FAILED:\n${e.stack || e}</pre>`;
});
