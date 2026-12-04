import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

import akData from '../assets/models/fp_ak47.glb';
import pistolData from '../assets/models/fp_pistol.glb';
import shotgunData from '../assets/models/fp_shotgun.glb';
import sniperData from '../assets/models/fp_sniper.glb';
import soldierData from '../assets/models/soldier.glb';
import alienData from '../assets/models/alien.glb';
import medData from '../assets/models/item_med.glb';
import ammoData from '../assets/models/item_ammo.glb';

/* ============================================================
   ARENA STRIKE — волны противостояния
   Вдохновлено FPS Character Animation Pack AK-47 (DuqueCD7)
   ============================================================ */

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const hud = $('hud');
const screens = {
  loading: $('screen-loading'),
  menu: $('screen-menu'),
  pause: $('screen-pause'),
  over: $('screen-over'),
};
function showScreen(name) {
  for (const k of Object.keys(screens)) screens[k].classList.toggle('hidden', k !== name);
  hud.style.display = (name === null || name === undefined) ? 'block' : 'none';
}

// ---------- Renderer / scenes ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;

const scene = new THREE.Scene();
const viewScene = new THREE.Scene(); // viewmodel (рисуется поверх, без клиппинга о стенами)
scene.fog = new THREE.Fog(0x4a5a78, 55, 140);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.03, 500);
const vmCamera = camera; // тот же объект — viewmodel в той же проекции
// камера — ребёнок viewScene: viewmodel (потомок камеры) рисуется только во втором проходе
viewScene.add(camera);
// свет для viewmodel-сцены (иначе руки/оружие будут чёрными)
viewScene.add(new THREE.AmbientLight(0xffffff, 0.95));
const vmDir = new THREE.DirectionalLight(0xfff1dc, 2.0);
vmDir.position.set(3, 5, 2);
viewScene.add(vmDir);
viewScene.add(new THREE.HemisphereLight(0xcfe0ff, 0x404040, 0.5));

// ---------- State ----------
let gameState = 'loading'; // loading | menu | playing | paused | over
let score = 0, kills = 0, headKills = 0, wave = 0;
let waveQueue = 0, waveSpawnTimer = 0, betweenWaves = 0;
const enemies = [];
const pickups = [];
const effects = [];
const colliders = []; // { box: THREE.Box3, mesh }

const clock = new THREE.Clock();
const TEST = new URLSearchParams(location.search).has('test');

// ============================================================
//  AUDIO (WebAudio, синтез)
// ============================================================
let AC = null, masterGain = null;
function initAudio() {
  if (AC) return;
  AC = new (window.AudioContext || window.webkitAudioContext)();
  masterGain = AC.createGain();
  masterGain.gain.value = 0.5;
  masterGain.connect(AC.destination);
}
function noiseBuffer(dur = 0.5) {
  const n = Math.floor(AC.sampleRate * dur);
  const buf = AC.createBuffer(1, n, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
function playShot(kind) {
  if (!AC) return;
  const t = AC.currentTime;
  const src = AC.createBufferSource();
  src.buffer = noiseBuffer(0.4);
  const f = AC.createBiquadFilter();
  const g = AC.createGain();
  let dur = 0.18, freq = 1800, vol = 0.55;
  if (kind === 'shotgun') { dur = 0.35; freq = 900; vol = 0.7; }
  if (kind === 'sniper') { dur = 0.45; freq = 2400; vol = 0.75; }
  if (kind === 'pistol') { dur = 0.14; freq = 2200; vol = 0.45; }
  f.type = 'lowpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(masterGain);
  src.start(t); src.stop(t + dur + 0.05);
  // низкий «удар»
  const o = AC.createOscillator();
  const og = AC.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(kind === 'sniper' ? 90 : 130, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
  og.gain.setValueAtTime(vol * 0.8, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  o.connect(og); og.connect(masterGain);
  o.start(t); o.stop(t + 0.2);
}
function blip(freq, dur, vol, type = 'square') {
  if (!AC) return;
  const t = AC.currentTime;
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(masterGain);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  hit: () => blip(1100, 0.06, 0.25),
  head: () => { blip(1600, 0.07, 0.3); setTimeout(() => blip(2100, 0.08, 0.28), 50); },
  kill: () => { blip(500, 0.12, 0.3, 'sawtooth'); setTimeout(() => blip(750, 0.1, 0.25), 80); },
  hurt: () => blip(160, 0.2, 0.4, 'sawtooth'),
  reload: () => { blip(700, 0.05, 0.2); setTimeout(() => blip(500, 0.06, 0.2), 140); },
  dry: () => blip(300, 0.05, 0.15, 'square'),
  pickup: () => { blip(880, 0.08, 0.25); setTimeout(() => blip(1320, 0.1, 0.25), 70); },
  wave: () => { blip(330, 0.25, 0.3, 'sawtooth'); setTimeout(() => blip(440, 0.3, 0.3, 'sawtooth'), 220); },
  die: () => { blip(220, 0.4, 0.4, 'sawtooth'); setTimeout(() => blip(110, 0.6, 0.35, 'sawtooth'), 300); },
  step: () => blip(90 + Math.random() * 40, 0.04, 0.06, 'triangle'),
};

// ============================================================
//  ASSETS
// ============================================================
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function parseGLB(u8) {
  const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  return new Promise((res, rej) => loader.parse(ab, '', res, rej));
}
function toTex(gltf) {
  gltf.scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) {
        o.material.envMapIntensity = 0.7;
      }
    }
  });
  return gltf;
}

const A = {}; // assets
async function loadAssets() {
  const steps = [
    ['АК-47', () => parseGLB(akData), 'ak'],
    ['Пистолет', () => parseGLB(pistolData), 'pistol'],
    ['Дробовик', () => parseGLB(shotgunData), 'shotgun'],
    ['Снайперка', () => parseGLB(sniperData), 'sniper'],
    ['Боец', () => parseGLB(soldierData), 'soldier'],
    ['Пришелец', () => parseGLB(alienData), 'alien'],
    ['Аптечка', () => parseGLB(medData), 'med'],
    ['Патроны', () => parseGLB(ammoData), 'ammo'],
  ];
  for (let i = 0; i < steps.length; i++) {
    const [label, fn, key] = steps[i];
    $('loading-text').textContent = 'Загрузка: ' + label;
    $('loading-bar').style.width = Math.round((i / steps.length) * 100) + '%';
    A[key] = toTex(await fn());
  }
  $('loading-bar').style.width = '100%';
  $('loading-text').textContent = 'Готово';
}

// ============================================================
//  WORLD
// ============================================================
function gridTexture(size = 512, cell = 64, base = '#3c4148', line = 'rgba(0,0,0,0.3)') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},0.02)`;
    g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  g.strokeStyle = line;
  g.lineWidth = 2;
  for (let x = 0; x <= size; x += cell) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, size); g.stroke(); }
  for (let y = 0; y <= size; y += cell) { g.beginPath(); g.moveTo(0, y); g.lineTo(size, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function crateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#6b5233';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = `rgba(${40 + Math.random() * 60},${25 + Math.random() * 40},10,0.15)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 3, 1);
  }
  g.strokeStyle = '#3d2c18';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 246);
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 256); g.stroke();
  g.beginPath(); g.moveTo(256, 0); g.lineTo(0, 256); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
function metalTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5a6470';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 4, 2);
  }
  g.strokeStyle = 'rgba(20,24,30,0.6)';
  g.lineWidth = 4;
  for (let y = 0; y < 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function addCollider(mesh) {
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  colliders.push({ box, mesh });
}

function buildWorld() {
  // Sky
  const skyGeo = new THREE.SphereGeometry(400, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 horizon = vec3(0.92, 0.48, 0.22);
        vec3 mid = vec3(0.35, 0.42, 0.58);
        vec3 top = vec3(0.08, 0.13, 0.28);
        vec3 col = mix(horizon, mid, smoothstep(-0.05, 0.35, h));
        col = mix(col, top, smoothstep(0.3, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Lights
  const hemi = new THREE.HemisphereLight(0x8899cc, 0x33302a, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd9a0, 1.6);
  sun.position.set(35, 55, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -35; sun.shadow.camera.right = 35;
  sun.shadow.camera.top = 35; sun.shadow.camera.bottom = -35;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x6070a0, 0.25));

  // Floor
  const floorTex = gridTexture();
  floorTex.repeat.set(16, 16);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Walls
  const wallMat = new THREE.MeshStandardMaterial({ map: metalTexture(), roughness: 0.8, metalness: 0.08, color: 0xb8c2cc });
  wallMat.map.repeat.set(8, 1.5);
  const wallH = 6, half = 24;
  const walls = [
    [0, wallH / 2, -half, 48, wallH, 1],
    [0, wallH / 2, half, 48, wallH, 1],
    [-half, wallH / 2, 0, 1, wallH, 48],
    [half, wallH / 2, 0, 1, wallH, 48],
  ];
  for (const [x, y, z, sx, sy, sz] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wallMat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    addCollider(m);
  }

  // Crates & barriers
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85 });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTexture(), roughness: 0.65, metalness: 0.15, color: 0x93a2b0 });
  const crateDefs = [
    // [x, z, w, h, d, mat]
    [-8, -6, 2, 2, 2, 0], [-6.2, -6, 2, 2, 2, 0], [-7.1, -6, 2, 2, 2, 1], // stack
    [10, 8, 2.5, 1.6, 2.5, 0], [12.8, 8, 2.5, 1.6, 2.5, 0],
    [10, 8, 2.5, 1.6, 2.5, 1],
    [-12, 10, 3, 2.2, 2, 0],
    [5, -12, 2, 2, 2, 0], [7, -12.5, 2, 2, 2, 1],
    [-4, 14, 4, 1.4, 1.4, 1], // low barrier
    [14, -4, 1.4, 1.4, 4, 1],
    [-14, -12, 2.2, 2.2, 2.2, 0],
    [0, 0, 3.5, 1.2, 3.5, 1],   // центральная платформа
    [0, 4.5, 2, 1.2, 2, 0],
    [-16, 2, 2, 2.6, 2, 0],
    [7, 14, 2, 2, 2, 1],
    [-2, -16, 2.5, 1.8, 2.5, 0],
  ];
  for (const [x, z, w, h, d, mi] of crateDefs) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mi === 0 ? crateMat : metalMat);
    m.position.set(x, h / 2, z);
    m.rotation.y = (Math.random() - 0.5) * 0.3;
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    addCollider(m);
  }

  // Декор: колонны
  const colMat = new THREE.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.8 });
  for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, wallH, 10), colMat);
    c.position.set(x, wallH / 2, z);
    c.castShadow = true; c.receiveShadow = true;
    scene.add(c);
    addCollider(c);
  }
}

// ============================================================
//  PLAYER
// ============================================================
const player = {
  pos: new THREE.Vector3(0, 0, 16),
  vel: new THREE.Vector3(),
  yaw: 0, // смотрит вдоль -Z, в центр арены
  pitch: 0,
  hp: 100, maxHp: 100,
  radius: 0.45,
  height: 1.7,
  eye: 1.6,
  grounded: true,
  bob: 0,
  bobAmt: 0,
  lastDamage: -99,
  sprint: false,
  stepTimer: 0,
};
function playerEye() {
  return new THREE.Vector3(player.pos.x, player.pos.y + player.eye, player.pos.z);
}
function applyLook(dx, dy) {
  if (gameState !== 'playing') return;
  const sens = 0.0022;
  player.yaw -= dx * sens;
  player.pitch -= dy * sens;
  player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
}

// collision helpers
function moveHorizontal(pos, dx, dz, r, height, feetY) {
  // X
  if (dx !== 0) {
    pos.x += dx;
    for (const { box } of colliders) {
      if (feetY + height <= box.min.y + 0.05 || feetY >= box.max.y - 0.05) continue;
      if (pos.x + r > box.min.x && pos.x - r < box.max.x && pos.z + r > box.min.z && pos.z - r < box.max.z) {
        if (dx > 0) pos.x = box.min.x - r; else pos.x = box.max.x + r;
      }
    }
  }
  // Z
  if (dz !== 0) {
    pos.z += dz;
    for (const { box } of colliders) {
      if (feetY + height <= box.min.y + 0.05 || feetY >= box.max.y - 0.05) continue;
      if (pos.x + r > box.min.x && pos.x - r < box.max.x && pos.z + r > box.min.z && pos.z - r < box.max.z) {
        if (dz > 0) pos.z = box.min.z - r; else pos.z = box.max.z + r;
      }
    }
  }
}
function groundHeight(x, z, feetY, r) {
  let g = 0;
  for (const { box } of colliders) {
    if (x + r > box.min.x && x - r < box.max.x && z + r > box.min.z && z - r < box.max.z) {
      if (box.max.y <= feetY + 0.35 && box.max.y > g) g = box.max.y;
    }
  }
  return g;
}

const keys = {};
function updatePlayer(dt) {
  const speed = player.sprint ? 7.2 : 4.8;
  let fx = 0, fz = 0;
  if (keys['KeyW']) fz -= 1;
  if (keys['KeyS']) fz += 1;
  if (keys['KeyA']) fx -= 1;
  if (keys['KeyD']) fx += 1;
  const moving = fx !== 0 || fz !== 0;
  if (moving) {
    const len = Math.hypot(fx, fz);
    fx /= len; fz /= len;
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    // forward = (-sin, -cos) при yaw: камера смотрит вдоль -Z с поворотом
    const wx = fx * cos - fz * sin;
    const wz = -fx * sin - fz * cos;
    player.vel.x = wx * speed;
    player.vel.z = wz * speed;
  } else {
    player.vel.x *= Math.pow(0.0001, dt);
    player.vel.z *= Math.pow(0.0001, dt);
  }

  // gravity
  player.vel.y -= 22 * dt;

  const feet = player.pos.y;
  moveHorizontal(player.pos, player.vel.x * dt, player.vel.z * dt, player.radius, player.height, feet);

  player.pos.y += player.vel.y * dt;
  const gh = groundHeight(player.pos.x, player.pos.z, player.pos.y, player.radius * 0.7);
  if (player.pos.y <= gh) {
    player.pos.y = gh;
    player.vel.y = 0;
    player.grounded = true;
  } else {
    player.grounded = false;
  }

  // camera
  camera.position.copy(playerEye());
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.rotation.z = 0;

  // view bob
  const targetBob = moving && player.grounded ? (player.sprint ? 1 : 0.6) : 0;
  player.bobAmt += (targetBob - player.bobAmt) * Math.min(1, dt * 8);
  if (player.bobAmt > 0.05) {
    player.bob += dt * (player.sprint ? 13 : 9);
    player.stepTimer -= dt;
    if (player.stepTimer <= 0) {
      sfx.step();
      player.stepTimer = player.sprint ? 0.32 : 0.45;
    }
  }

  // low hp vignette
  $('lowhp-vignette').classList.toggle('on', player.hp > 0 && player.hp <= 30);

  // regen
  if (player.hp > 0 && clock.elapsedTime - player.lastDamage > 7 && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + 4 * dt);
  }
}
function damagePlayer(amount) {
  if (player.hp <= 0 || gameState !== 'playing') return;
  player.hp -= amount;
  player.lastDamage = clock.elapsedTime;
  sfx.hurt();
  const v = $('dmg-vignette');
  v.style.opacity = '1';
  setTimeout(() => (v.style.opacity = '0'), 180);
  // slight shake
  player.pitch += (Math.random() - 0.5) * 0.04;
  if (player.hp <= 0) {
    player.hp = 0;
    gameOver();
  }
  updateHUD();
}
function jump() {
  if (player.grounded && gameState === 'playing') {
    player.vel.y = 8.2;
    player.grounded = false;
  }
}

// ============================================================
//  WEAPONS
// ============================================================
const WEAPONS = [
  { id: 'ak', name: 'АК-47', auto: true, rpm: 600, mag: 30, reserve: 120, dmg: 26, pellets: 1, spread: 0.018, reload: 2.1, kind: 'ak', zoom: 0, kick: 0.022 },
  { id: 'pistol', name: 'ПИСТОЛЕТ', auto: false, rpm: 320, mag: 12, reserve: 60, dmg: 38, pellets: 1, spread: 0.01, reload: 1.4, kind: 'pistol', zoom: 0, kick: 0.02 },
  { id: 'shotgun', name: 'ДРОБОВИК', auto: false, rpm: 65, mag: 6, reserve: 30, dmg: 13, pellets: 9, spread: 0.07, reload: 2.6, kind: 'shotgun', zoom: 0, kick: 0.055 },
  { id: 'sniper', name: 'СНАЙПЕРКА', auto: false, rpm: 42, mag: 5, reserve: 25, dmg: 95, pellets: 1, spread: 0.001, reload: 3.0, kind: 'sniper', zoom: 24, kick: 0.06 },
];
let curWeapon = 0;
const ammoState = WEAPONS.map((w) => ({ mag: w.mag, reserve: w.reserve }));
let fireCooldown = 0, reloadTimer = 0, isReloading = false;
let adsFactor = 0; // 0..1
let aiming = false;

// viewmodel groups
const vmRoot = new THREE.Group();
camera.add(vmRoot); // следуёт за камерой; камера живёт в viewScene → 2-й проход
let akVM = null;      // полный fp_ak47 с руками
const gunVMs = [];    // простые модели оружия
let akMixer = null, akActions = {};
let akCurrentAction = null;
let muzzleFlash = null, muzzleLight = null;
let recoilOffset = new THREE.Vector3();
let recoilRot = new THREE.Vector3();
let weaponBob = new THREE.Vector3();

function setupViewmodels() {
  // --- AK: руки + винтовка из fp_ak47 ---
  const ak = skeletonClone(A.ak.scene);
  // убираем статичную винтовку (для NPC), оставляем скин с руками
  const staticGun = ak.getObjectByName('AK47_static');
  if (staticGun) staticGun.removeFromParent();
  ak.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; o.renderOrder = 10; } });

  akVM = new THREE.Group();
  // Модель смотрит вдоль +Z, глаза на (0, 1.598, 0.022). Камера смотрит вдоль -Z.
  // Поворачиваем на PI по Y и сдвигаем, чтобы глаза были в начале координат камеры.
  const inner = new THREE.Group();
  inner.add(ak);
  inner.rotation.y = Math.PI;
  inner.position.set(0, -1.598, 0.022);
  akVM.add(inner);
  akVM.position.set(0, 0, 0);
  vmRoot.add(akVM);

  akMixer = new THREE.AnimationMixer(ak);
  const clips = A.ak.animations;
  for (const c of clips) {
    akActions[c.name] = akMixer.clipAction(c);
  }
  if (akActions['idle']) {
    akActions['idle'].play();
    akCurrentAction = akActions['idle'];
  }

  // --- Простые оружия (пистолет/дробовик/снайпер) ---
  const gunConfigs = [
    { key: 'pistol', pos: [0.16, -0.16, -0.38], rot: [0, Math.PI, 0], scale: 1.0 },
    { key: 'shotgun', pos: [0.14, -0.15, -0.42], rot: [0, Math.PI, 0], scale: 1.0 },
    { key: 'sniper', pos: [0.12, -0.13, -0.5], rot: [0, Math.PI, 0], scale: 1.0 },
  ];
  for (const cfg of gunConfigs) {
    const g = skeletonClone(A[cfg.key].scene);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; o.renderOrder = 10; } });
    const grp = new THREE.Group();
    grp.position.set(...cfg.pos);
    grp.rotation.set(...cfg.rot);
    grp.scale.setScalar(cfg.scale);
    grp.add(g);
    grp.visible = false;
    vmRoot.add(grp);
    gunVMs.push(grp);
  }

  // muzzle flash
  const flashTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,240,180,1)');
    grad.addColorStop(0.35, 'rgba(255,160,40,0.85)');
    grad.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  muzzleFlash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0,
  }));
  muzzleFlash.scale.setScalar(0.22);
  muzzleFlash.position.set(0.12, -0.08, -0.75);
  vmRoot.add(muzzleFlash);
  muzzleLight = new THREE.PointLight(0xffaa44, 0, 8);
  muzzleLight.position.set(0.12, -0.05, -0.7);
  scene.add(muzzleLight); // в основном мире — чтобы подсвечивать арену

  applyWeaponVisibility();
}
function akPlay(name, fade = 0.15) {
  if (!akActions[name] || !akMixer) return;
  const next = akActions[name];
  if (akCurrentAction === next) return;
  next.reset().setEffectiveWeight(1).fadeIn(fade).play();
  if (akCurrentAction) akCurrentAction.fadeOut(fade);
  akCurrentAction = next;
}
function akShootAnim() {
  if (akActions['fire']) {
    const a = akActions['fire'];
    a.reset().setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    a.setEffectiveWeight(1).fadeIn(0.05).play();
    if (akCurrentAction && akCurrentAction !== a) akCurrentAction.fadeOut(0.05);
    akCurrentAction = a;
    // вернуть idle после выстрела
    const dur = a.getClip().duration;
    clearTimeout(akShootAnim._t);
    akShootAnim._t = setTimeout(() => akPlay('idle', 0.2), dur * 900);
  }
}
function akReloadAnim() {
  if (akActions['reload']) {
    const a = akActions['reload'];
    a.reset().setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    a.setEffectiveWeight(1).fadeIn(0.1).play();
    if (akCurrentAction && akCurrentAction !== a) akCurrentAction.fadeOut(0.1);
    akCurrentAction = a;
    const dur = a.getClip().duration;
    clearTimeout(akReloadAnim._t);
    akReloadAnim._t = setTimeout(() => akPlay('idle', 0.25), dur * 950);
  }
}
function applyWeaponVisibility() {
  if (!akVM) return;
  const w = WEAPONS[curWeapon];
  akVM.visible = w.kind === 'ak';
  gunVMs.forEach((g, i) => { g.visible = WEAPONS[i + 1] && WEAPONS[i + 1].kind !== 'ak' && curWeapon === i + 1; });
}
function switchWeapon(idx) {
  if (idx < 0 || idx >= WEAPONS.length || idx === curWeapon || isReloading && false) return;
  if (isReloading) { reloadTimer = 0; isReloading = false; }
  curWeapon = idx;
  applyWeaponVisibility();
  fireCooldown = Math.max(fireCooldown, 0.35);
  // грохот при смене
  recoilOffset.z = 0.05;
  updateHUD();
}
function startReload() {
  const w = WEAPONS[curWeapon];
  const st = ammoState[curWeapon];
  if (isReloading || st.mag >= w.mag || st.reserve <= 0) return;
  isReloading = true;
  reloadTimer = w.reload;
  sfx.reload();
  if (w.kind === 'ak') akReloadAnim();
  $('reload-hint').textContent = 'ПЕРЕЗАРЯДКА...';
}
function finishReload() {
  const w = WEAPONS[curWeapon];
  const st = ammoState[curWeapon];
  const need = w.mag - st.mag;
  const take = Math.min(need, st.reserve);
  st.mag += take;
  st.reserve -= take;
  isReloading = false;
  $('reload-hint').textContent = '';
  updateHUD();
}

// ---------- shooting ----------
const raycaster = new THREE.Raycaster();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function currentSpread() {
  const w = WEAPONS[curWeapon];
  let s = w.spread;
  if (aiming && w.zoom > 0) s *= 0.15;
  else if (aiming) s *= 0.5;
  if (player.sprint) s *= 1.6;
  return s;
}
function tryFire() {
  if (gameState !== 'playing' || isReloading || fireCooldown > 0) return;
  const w = WEAPONS[curWeapon];
  const st = ammoState[curWeapon];
  if (st.mag <= 0) {
    sfx.dry();
    fireCooldown = 0.3;
    if (st.reserve > 0) startReload();
    return;
  }
  st.mag--;
  fireCooldown = 60 / w.rpm;
  sfx.playShot ? null : playShot(w.kind);
  playShot(w.kind);

  // viewmodel kick
  recoilOffset.z += w.kick * 1.6;
  recoilOffset.y += w.kick * 0.5;
  recoilRot.x -= w.kick * 2.2;
  if (w.kind === 'ak') akShootAnim();
  muzzleFlash.material.opacity = 1;
  muzzleFlash.scale.setScalar(0.16 + Math.random() * 0.14);
  muzzleLight.intensity = 6;

  // camera kick
  player.pitch += w.kick * (aiming ? 0.5 : 1) * (0.7 + Math.random() * 0.6);
  player.yaw += (Math.random() - 0.5) * w.kick * 0.6;

  // raycast
  const spread = currentSpread();
  for (let p = 0; p < w.pellets; p++) {
    const dir = new THREE.Vector3(0, 0, -1);
    dir.applyQuaternion(camera.quaternion);
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 0.5;
    dir.normalize();
    fireBullet(playerEye(), dir, w.dmg, w.pellets > 1);
  }
  spawnTracer();
  updateHUD();
  if (st.mag === 0 && st.reserve > 0) setTimeout(() => { if (ammoState[curWeapon].mag === 0) startReload(); }, 250);
}

const hitboxes = []; // живые хитбоксы врагов
function fireBullet(origin, dir, dmg, isPellet) {
  raycaster.set(origin, dir);
  raycaster.far = 120;
  const targets = [];
  for (const e of enemies) {
    if (e.alive && e.hitbox) targets.push(e.hitbox);
  }
  // мир
  const worldMeshes = [];
  scene.traverse((o) => { if (o.isMesh && !o.userData.noHit && !o.isSprite) worldMeshes.push(o); });
  const hits = raycaster.intersectObjects([...targets, ...worldMeshes], false);
  if (!hits.length) return;
  const h = hits[0];
  const eh = h.object.userData.enemy;
  if (eh && eh.alive) {
    const isHead = h.object.userData.part === 'head';
    const finalDmg = dmg * (isHead ? 2 : 1);
    damageEnemy(eh, finalDmg, isHead, h.point, dir);
  } else {
    spawnImpact(h.point, h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : dir.clone().negate());
  }
}

function spawnTracer() {
  const from = playerEye().clone();
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const down = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
  from.add(dir.clone().multiplyScalar(0.5)).add(right.multiplyScalar(0.12)).add(down.multiplyScalar(0.1));
  const to = from.clone().add(dir.multiplyScalar(60));
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({ color: 0xffdd88, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  const line = new THREE.Line(geo, mat);
  line.userData.noHit = true;
  scene.add(line);
  effects.push({ obj: line, life: 0.07, max: 0.07, type: 'fade' });
}
function spawnImpact(point, normal) {
  const geo = new THREE.PlaneGeometry(0.12, 0.12);
  const mat = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(point).add(normal.clone().multiplyScalar(0.01));
  m.lookAt(point.clone().add(normal));
  m.userData.noHit = true;
  scene.add(m);
  effects.push({ obj: m, life: 6, max: 6, type: 'decal' });
  // искры
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 4, 4),
      new THREE.MeshBasicMaterial({ color: 0xffcc66, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    s.position.copy(point);
    s.userData.noHit = true;
    s.userData.vel = normal.clone().multiplyScalar(2 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3));
    scene.add(s);
    effects.push({ obj: s, life: 0.35, max: 0.35, type: 'spark' });
  }
}

// ============================================================
//  ENEMIES
// ============================================================
const ENEMY_DEFS = {
  soldier: { hp: 110, speed: 3.4, dmg: 12, score: 100, range: 1.7, atkCd: 1.1, scale: 1, name: 'Боец' },
  alien: { hp: 65, speed: 5.2, dmg: 9, score: 150, range: 1.6, atkCd: 0.85, scale: 1, name: 'Пришелец' },
};

function makeHitbox(def, scale) {
  const bodyH = 1.55 * scale;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, bodyH, 0.5),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  body.position.y = bodyH / 2 + 0.1;
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.34, 0.36),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  head.position.y = bodyH + 0.1 + 0.1;
  const group = new THREE.Group();
  group.add(body, head);
  return { group, body, head };
}

function spawnEnemy(type, pos) {
  const def = ENEMY_DEFS[type];
  const src = type === 'soldier' ? A.soldier : A.alien;
  const model = skeletonClone(src.scene);
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      o.userData.noHit = true; // попадания — по хитбоксам
    }
  });
  const root = new THREE.Group();
  root.add(model);

  const scale = def.scale * (type === 'alien' ? 1.05 : 1);
  root.scale.setScalar(scale);
  root.position.copy(pos);
  scene.add(root);

  const hb = makeHitbox(def, scale);
  root.add(hb.group);

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const c of src.animations) actions[c.name] = mixer.clipAction(c);
  const play = (name, fade = 0.2) => {
    if (!actions[name]) return;
    const a = actions[name];
    if (enemy._action === a) return;
    a.reset().fadeIn(fade).play();
    if (enemy._action) enemy._action.fadeOut(fade);
    enemy._action = a;
  };
  if (actions['Idle']) actions['Idle'].play();

  const waveHpMul = 1 + Math.max(0, wave - 1) * 0.12;
  const enemy = {
    type, def, root, model, mixer, actions, play,
    hp: def.hp * waveHpMul,
    maxHp: def.hp * waveHpMul,
    alive: true,
    hitbox: hb.group,
    atkTimer: 0,
    spawnT: 0,
    flashT: 0,
    deathT: -1,
    _action: actions['Idle'] || null,
    vel: new THREE.Vector3(),
    strafePhase: Math.random() * Math.PI * 2,
  };
  hb.body.userData.enemy = enemy;
  hb.body.userData.part = 'body';
  hb.head.userData.enemy = enemy;
  hb.head.userData.part = 'head';
  hb.group.userData.enemy = enemy;

  // materials flash on hit
  enemy.flashMats = [];
  model.traverse((o) => {
    if (o.isMesh && o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.emissive) enemy.flashMats.push({ m, base: m.emissive.clone() });
      }
    }
  });

  // spawn scale-in
  root.scale.setScalar(0.01);
  enemy.spawnT = 0.45;

  enemies.push(enemy);
  return enemy;
}

function damageEnemy(e, dmg, isHead, point, dir) {
  if (!e.alive) return;
  e.hp -= dmg;
  e.flashT = 0.1;
  for (const { m, base } of e.flashMats) m.emissive.setRGB(0.7, 0.1, 0.1);
  if (isHead) sfx.head(); else sfx.hit();
  showHitmark(false);
  // knockback slight
  e.vel.add(dir.clone().setY(0).normalize().multiplyScalar(1.2));
  spawnBlood(point);
  if (e.hp <= 0) killEnemy(e, isHead);
}
function killEnemy(e, isHead) {
  e.alive = false;
  e.deathT = 0;
  e.hitbox.visible = false;
  e.hitbox.userData.enemy = null;
  for (const hb of e.hitbox.children) hb.userData.enemy = null;
  if (e.actions['Death']) {
    const a = e.actions['Death'];
    a.reset().setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    a.fadeIn(0.1).play();
    if (e._action) e._action.fadeOut(0.1);
    e._action = a;
  }
  const pts = e.def.score + (isHead ? 50 : 0);
  score += pts;
  kills++;
  if (isHead) headKills++;
  sfx.kill();
  showHitmark(true);
  updateHUD();
  // drop
  if (Math.random() < 0.22) spawnPickup('med', e.root.position.clone());
  else if (Math.random() < 0.3) spawnPickup('ammo', e.root.position.clone());
}
function spawnBlood(point) {
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 4, 4),
      new THREE.MeshBasicMaterial({ color: 0xaa1111, transparent: true, opacity: 0.95, depthWrite: false })
    );
    s.position.copy(point);
    s.userData.noHit = true;
    s.userData.vel = new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3 + 1, (Math.random() - 0.5) * 4);
    scene.add(s);
    effects.push({ obj: s, life: 0.5, max: 0.5, type: 'spark' });
  }
}
function showHitmark(kill) {
  const h = $('hitmark');
  h.classList.toggle('kill', kill);
  h.style.opacity = '1';
  clearTimeout(showHitmark._t);
  showHitmark._t = setTimeout(() => (h.style.opacity = '0'), kill ? 220 : 120);
}

function updateEnemies(dt) {
  const eye = playerEye();
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    e.mixer.update(dt);

    if (e.flashT > 0) {
      e.flashT -= dt;
      if (e.flashT <= 0) for (const { m, base } of e.flashMats) m.emissive.copy(base);
    }

    // spawn-in
    if (e.spawnT > 0) {
      e.spawnT -= dt;
      const k = 1 - Math.max(0, e.spawnT) / 0.45;
      const s = e.def.scale * (e.type === 'alien' ? 1.05 : 1);
      e.root.scale.setScalar(s * (0.01 + 0.99 * k * k));
      if (e.spawnT > 0) continue;
      e.root.scale.setScalar(s);
    }

    if (!e.alive) {
      e.deathT += dt;
      if (e.deathT > 2.4) {
        scene.remove(e.root);
        enemies.splice(i, 1);
      }
      continue;
    }

    // AI
    const toP = tmpV.copy(player.pos).sub(e.root.position);
    toP.y = 0;
    const dist = toP.length();
    e.atkTimer -= dt;

    if (dist > e.def.range) {
      // движение к игроку + лёгкий стрейф
      const dir = toP.normalize();
      e.strafePhase += dt * 1.4;
      const strafe = Math.sin(e.strafePhase) * 0.35;
      const vx = dir.x - dir.z * strafe;
      const vz = dir.z + dir.x * strafe;
      const sp = e.def.speed * (1 + Math.max(0, wave - 1) * 0.03);
      const dx = vx * sp * dt + e.vel.x * dt;
      const dz = vz * sp * dt + e.vel.z * dt;
      moveHorizontal(e.root.position, dx, dz, 0.4, 1.6, 0);
      e.root.position.y = groundHeight(e.root.position.x, e.root.position.z, 0.1, 0.3);
      e.play(dist > 8 ? (e.actions['Run'] ? 'Run' : 'Walk') : 'Walk');
      // поворот к игроку
      const targetYaw = Math.atan2(toP.x, toP.z);
      let dy = targetYaw - e.root.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      e.root.rotation.y += dy * Math.min(1, dt * 8);
    } else {
      e.play('Idle');
      const targetYaw = Math.atan2(toP.x, toP.z);
      let dy = targetYaw - e.root.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      e.root.rotation.y += dy * Math.min(1, dt * 8);
      if (e.atkTimer <= 0) {
        e.atkTimer = e.def.atkCd;
        damagePlayer(e.def.dmg);
        // lunge visual
        e.root.position.add(toP.normalize().multiplyScalar(0.25));
      }
    }
    e.vel.multiplyScalar(Math.pow(0.02, dt));

    // separation
    for (const o of enemies) {
      if (o === e || !o.alive) continue;
      const d = tmpV2.copy(e.root.position).sub(o.root.position);
      d.y = 0;
      const dl = d.length();
      if (dl > 0.001 && dl < 1.1) {
        d.normalize().multiplyScalar((1.1 - dl) * 2.5 * dt);
        e.root.position.add(d);
      }
    }
  }
}

// ============================================================
//  PICKUPS
// ============================================================
function spawnPickup(kind, pos) {
  const src = kind === 'med' ? A.med : A.ammo;
  const m = skeletonClone(src.scene);
  m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.noHit = true; } });
  const grp = new THREE.Group();
  grp.add(m);
  // подбираем размер
  const box = new THREE.Box3().setFromObject(m);
  const size = box.getSize(new THREE.Vector3());
  const s = 0.55 / Math.max(size.x, size.y, size.z, 0.01);
  m.scale.setScalar(s);
  m.position.y = -box.min.y * s;
  grp.position.copy(pos);
  grp.position.y = groundHeight(pos.x, pos.z, 0.5, 0.3) + 0.05;
  scene.add(grp);
  pickups.push({ kind, root: grp, t: Math.random() * Math.PI * 2, life: 30 });
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.t += dt;
    p.life -= dt;
    p.root.rotation.y += dt * 1.8;
    p.root.position.y += Math.sin(p.t * 3) * dt * 0.15;
    if (p.life <= 0) { scene.remove(p.root); pickups.splice(i, 1); continue; }
    const d = p.root.position.distanceTo(player.pos);
    if (d < 1.3 && gameState === 'playing') {
      if (p.kind === 'med') {
        if (player.hp >= player.maxHp) continue;
        player.hp = Math.min(player.maxHp, player.hp + 30);
        flashMsg('+30 ЗДОРОВЬЯ', '#9fe0a0');
      } else {
        let any = false;
        for (let wi = 0; wi < WEAPONS.length; wi++) {
          const w = WEAPONS[wi];
          const add = Math.ceil(w.mag * 0.6);
          if (ammoState[wi].reserve < w.reserve) {
            ammoState[wi].reserve = Math.min(w.reserve, ammoState[wi].reserve + add);
            any = true;
          }
        }
        if (!any) continue;
        flashMsg('+ПАТРОНЫ', '#ffd27a');
      }
      sfx.pickup();
      scene.remove(p.root);
      pickups.splice(i, 1);
      updateHUD();
    }
  }
}

// ============================================================
//  WAVES
// ============================================================
function startWave(n) {
  wave = n;
  const count = 3 + n * 2;
  waveQueue = count;
  waveSpawnTimer = 0.5;
  betweenWaves = 0;
  flashMsg('ВОЛНА ' + n, '#ffb347');
  sfx.wave();
  if (n >= 3 && Math.random() < 0.5) {
    // пара аптечек на волну
    spawnPickup('med', new THREE.Vector3((Math.random() - 0.5) * 30, 0, (Math.random() - 0.5) * 30));
  }
  updateHUD();
}
function updateWaves(dt) {
  if (betweenWaves > 0) {
    betweenWaves -= dt;
    if (betweenWaves <= 0) startWave(wave + 1);
    return;
  }
  if (waveQueue > 0) {
    waveSpawnTimer -= dt;
    const aliveCount = enemies.filter((e) => e.alive).length;
    if (waveSpawnTimer <= 0 && aliveCount < 10) {
      waveSpawnTimer = Math.max(0.6, 2.2 - wave * 0.1);
      waveQueue--;
      const type = wave >= 2 && Math.random() < Math.min(0.55, 0.2 + wave * 0.06) ? 'alien' : 'soldier';
      // спавн по краю
      const ang = Math.random() * Math.PI * 2;
      const r = 19 + Math.random() * 3;
      const pos = new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      pos.x = Math.max(-22, Math.min(22, pos.x));
      pos.z = Math.max(-22, Math.min(22, pos.z));
      spawnEnemy(type, pos);
    }
  } else if (enemies.every((e) => !e.alive)) {
    // волна пройдена
    betweenWaves = 4;
    score += 200 * wave;
    player.hp = Math.min(player.maxHp, player.hp + 20);
    flashMsg('ВОЛНА ' + wave + ' ПРОЙДЕНА  +' + 200 * wave, '#9fe0a0');
    updateHUD();
  }
}

// ============================================================
//  EFFECTS UPDATE
// ============================================================
function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const fx = effects[i];
    fx.life -= dt;
    if (fx.type === 'spark' && fx.obj.userData.vel) {
      fx.obj.userData.vel.y -= 9 * dt;
      fx.obj.position.addScaledVector(fx.obj.userData.vel, dt);
      fx.obj.material.opacity = Math.max(0, fx.life / fx.max);
    } else if (fx.type === 'fade') {
      fx.obj.material.opacity = Math.max(0, (fx.life / fx.max) * 0.7);
    } else if (fx.type === 'decal') {
      if (fx.life < 1) fx.obj.material.opacity = fx.life;
    }
    if (fx.life <= 0) {
      scene.remove(fx.obj);
      if (fx.obj.geometry) fx.obj.geometry.dispose();
      if (fx.obj.material) fx.obj.material.dispose();
      effects.splice(i, 1);
    }
  }
  // muzzle decay + свет следует за камерой
  if (muzzleFlash) {
    muzzleFlash.material.opacity = Math.max(0, muzzleFlash.material.opacity - dt * 18);
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 55);
    const off = new THREE.Vector3(0.12, -0.05, -0.7).applyQuaternion(camera.quaternion);
    muzzleLight.position.copy(camera.position).add(off);
  }
}

// ============================================================
//  VIEWMODEL UPDATE
// ============================================================
function updateViewmodel(dt) {
  if (!akVM) return;
  if (akMixer) akMixer.update(dt);

  // ADS
  const w = WEAPONS[curWeapon];
  const targetAds = aiming ? 1 : 0;
  adsFactor += (targetAds - adsFactor) * Math.min(1, dt * 12);

  // bob
  const bobX = Math.sin(player.bob) * 0.012 * player.bobAmt * (1 - adsFactor * 0.8);
  const bobY = Math.abs(Math.cos(player.bob)) * 0.01 * player.bobAmt * (1 - adsFactor * 0.8);

  // recoil spring
  recoilOffset.multiplyScalar(Math.pow(0.0001, dt));
  recoilRot.multiplyScalar(Math.pow(0.0001, dt));

  const baseX = 0, baseY = 0, baseZ = 0;
  vmRoot.position.set(baseX + bobX + weaponBob.x, baseY + bobY + weaponBob.y - adsFactor * 0.02, baseZ + weaponBob.z);
  vmRoot.rotation.set(recoilRot.x, recoilRot.y, recoilRot.z);

  // для АК доп. сдвиг при ADS (прицел по центру)
  if (akVM) {
    const akTargetX = adsFactor * 0.0;
    akVM.position.x = akTargetX;
    akVM.position.y = -adsFactor * 0.04;
    akVM.position.z = adsFactor * 0.06 - recoilOffset.z;
  }
  gunVMs.forEach((g) => {
    if (!g.visible) return;
    g.position.z = -0.42 + recoilOffset.z * 2 + adsFactor * 0.08;
    g.position.y = -0.15 + recoilOffset.y + bobY * 0.5;
    g.position.x = 0.14 * (1 - adsFactor) + bobX * 0.5;
    g.rotation.x = recoilRot.x;
  });

  // FOV
  const baseFov = 75;
  const zoomFov = w.zoom > 0 ? w.zoom : (aiming ? 55 : baseFov);
  const targetFov = aiming ? zoomFov : baseFov;
  const sprintFov = player.sprint && !aiming ? 4 : 0;
  camera.fov += (targetFov + sprintFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();

  $('scope-overlay').style.display = aiming && w.zoom > 0 ? 'block' : 'none';
  $('crosshair').style.display = aiming && w.zoom > 0 ? 'none' : 'block';
}

// ============================================================
//  HUD
// ============================================================
function updateHUD() {
  const w = WEAPONS[curWeapon];
  const st = ammoState[curWeapon];
  $('hp-bar').style.width = Math.max(0, (player.hp / player.maxHp) * 100) + '%';
  $('hp-num').textContent = Math.ceil(Math.max(0, player.hp));
  $('weapon-name').textContent = w.name;
  $('ammo-mag').textContent = st.mag;
  $('ammo-res').textContent = st.reserve;
  $('wave').textContent = betweenWaves > 0 ? 'ПЕРЕРЫВ' : 'ВОЛНА ' + wave;
  $('score').textContent = 'СЧЁТ: ' + score;
  $('kills').textContent = 'УБИЙСТВ: ' + kills;
  if (!isReloading) {
    $('reload-hint').textContent = st.mag === 0 ? 'НЕТ ПАТРОНОВ' : '';
  }
}
let msgTimer = null;
function flashMsg(text, color) {
  const el = $('msg-center');
  el.textContent = text;
  el.style.color = color || '#ffb347';
  el.style.opacity = '1';
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => (el.style.opacity = '0'), 1600);
}

// ============================================================
//  GAME FLOW
// ============================================================
function resetGame() {
  // clear enemies
  for (const e of enemies) scene.remove(e.root);
  enemies.length = 0;
  for (const p of pickups) scene.remove(p.root);
  pickups.length = 0;
  for (const fx of effects) scene.remove(fx.obj);
  effects.length = 0;
  score = 0; kills = 0; headKills = 0; wave = 0;
  betweenWaves = 0; waveQueue = 0;
  player.hp = player.maxHp;
  player.pos.set(0, 0, 16);
  player.vel.set(0, 0, 0);
  player.yaw = Math.PI;
  player.pitch = 0;
  player.lastDamage = -99;
  curWeapon = 0;
  for (let i = 0; i < WEAPONS.length; i++) {
    ammoState[i].mag = WEAPONS[i].mag;
    ammoState[i].reserve = WEAPONS[i].reserve;
  }
  isReloading = false; reloadTimer = 0; fireCooldown = 0;
  aiming = false; adsFactor = 0;
  applyWeaponVisibility();
  updateHUD();
  startWave(1);
}
function startGame() {
  initAudio();
  if (AC && AC.state === 'suspended') AC.resume();
  resetGame();
  gameState = 'playing';
  showScreen(null);
  hud.style.display = 'block';
  if (!TEST) canvas.requestPointerLock();
}
function pauseGame() {
  if (gameState !== 'playing') return;
  gameState = 'paused';
  showScreen('pause');
}
function resumeGame() {
  if (gameState !== 'paused') return;
  gameState = 'playing';
  showScreen(null);
  hud.style.display = 'block';
  if (!TEST) canvas.requestPointerLock();
}
function quitToMenu() {
  gameState = 'menu';
  document.exitPointerLock?.();
  showScreen('menu');
  hud.style.display = 'none';
}
function gameOver() {
  gameState = 'over';
  document.exitPointerLock?.();
  sfx.die();
  $('go-wave').textContent = wave;
  $('go-score').textContent = score;
  $('go-kills').textContent = kills;
  $('go-head').textContent = headKills;
  showScreen('over');
}

// ============================================================
//  INPUT
// ============================================================
document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Escape') {
    if (gameState === 'playing') pauseGame();
    else if (gameState === 'paused') resumeGame();
  }
  if (gameState !== 'playing') return;
  if (e.code === 'Space') { e.preventDefault(); jump(); }
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Digit1') switchWeapon(0);
  if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'Digit3') switchWeapon(2);
  if (e.code === 'Digit4') switchWeapon(3);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') player.sprint = true;
});
document.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') player.sprint = false;
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas || TEST) {
    applyLook(e.movementX || 0, e.movementY || 0);
  }
});
document.addEventListener('mousedown', (e) => {
  if (gameState !== 'playing') return;
  if (e.button === 0) {
    tryFire();
    if (WEAPONS[curWeapon].auto) keys._lmb = true;
  }
  if (e.button === 2) aiming = true;
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) keys._lmb = false;
  if (e.button === 2) aiming = false;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('wheel', (e) => {
  if (gameState !== 'playing') return;
  const dir = e.deltaY > 0 ? 1 : -1;
  switchWeapon((curWeapon + dir + WEAPONS.length) % WEAPONS.length);
}, { passive: true });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && gameState === 'playing' && !TEST) {
    pauseGame();
  }
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// кнопки экранов
$('btn-start').onclick = () => startGame();
$('btn-resume').onclick = () => resumeGame();
$('btn-quit').onclick = () => quitToMenu();
$('btn-retry').onclick = () => startGame();
$('btn-menu').onclick = () => quitToMenu();

// ============================================================
//  MAIN LOOP
// ============================================================
let autoFireT = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (gameState === 'playing') {
    // авто-огонь
    if (keys._lmb && WEAPONS[curWeapon].auto) tryFire();

    if (fireCooldown > 0) fireCooldown -= dt;
    if (isReloading) {
      reloadTimer -= dt;
      if (reloadTimer <= 0) finishReload();
    }

    updatePlayer(dt);
    updateWaves(dt);
    updateEnemies(dt);
    updatePickups(dt);
    updateEffects(dt);
    updateViewmodel(dt);
    updateHUD();
  } else if (gameState === 'menu' || gameState === 'over' || gameState === 'paused') {
    // медленный облёт камеры в меню
    if (gameState === 'menu') {
      const t = clock.elapsedTime * 0.15;
      camera.position.set(Math.sin(t) * 20, 8, Math.cos(t) * 20);
      camera.lookAt(0, 1.5, 0);
      if (akVM) { /* viewmodel скрыт в меню */ }
    }
    updateEffects(dt);
    if (akMixer) akMixer.update(dt);
  }

  // render
  renderer.clear();
  renderer.render(scene, camera);
  if (gameState === 'playing' || gameState === 'paused' || gameState === 'over') {
    if (gameState !== 'menu') {
      renderer.clearDepth();
      renderer.render(viewScene, vmCamera);
    }
  }
}

// ============================================================
//  INIT
// ============================================================
async function init() {
  showScreen('loading');
  await loadAssets();
  buildWorld();
  setupViewmodels();
  vmRoot.visible = true;
  updateHUD();

  // скрыть viewmodel в меню
  const hideVM = () => { if (gameState !== 'playing') vmRoot.visible = false; else vmRoot.visible = true; };

  showScreen('menu');
  gameState = 'menu';
  hud.style.display = 'none';

  // в меню камера кружится, viewmodel прячем каждый кадр
  const origFrameHook = () => { vmRoot.visible = gameState === 'playing'; };

  // test mode: сразу стартовать
  if (TEST) {
    startGame();
    // расставить пару врагов для скриншота
    setTimeout(() => {
      spawnEnemy('soldier', new THREE.Vector3(-4, 0, 8));
      spawnEnemy('alien', new THREE.Vector3(5, 0, 6));
      spawnEnemy('soldier', new THREE.Vector3(0, 0, 4));
      player.yaw = 0; // взгляд вдоль -Z, на центр арены
      player.pitch = -0.05;
    }, 300);
  }

  // hook visibility into loop via wrapper
  const _frame = frame;
  // (frame уже запущен ниже)

  frame();

  // ensure vm visibility logic every frame
  setInterval(origFrameHook, 50);
}

// debug API for tests
window.__game = {
  start: () => startGame(),
  spawn: (type, x, z) => spawnEnemy(type, new THREE.Vector3(x, 0, z)),
  state: () => ({ gameState, wave, score, kills, hp: player.hp, enemies: enemies.filter((e) => e.alive).length, weapon: WEAPONS[curWeapon].id }),
  look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch; },
  damage: (n) => damagePlayer(n),
  switchWeapon,
  debugViewmodel: () => {
    if (!akVM) return 'no akVM';
    const box = new THREE.Box3().setFromObject(akVM);
    const camPos = camera.position.clone();
    akVM.updateWorldMatrix(true, true);
    const wpos = new THREE.Vector3();
    akVM.getWorldPosition(wpos);
    return JSON.stringify({
      visible: akVM.visible,
      vmRootVisible: vmRoot.visible,
      worldPos: wpos.toArray().map((n) => +n.toFixed(2)),
      camPos: camPos.toArray().map((n) => +n.toFixed(2)),
      localBox: { min: box.min.toArray().map((n) => +n.toFixed(2)), max: box.max.toArray().map((n) => +n.toFixed(2)) },
      children: akVM.children.length,
      clipNames: Object.keys(akActions),
      curAction: akCurrentAction ? akCurrentAction.getClip().name : null,
      inViewScene: (() => { let o = akVM, p = null; while (o) { p = o; o = o.parent; } return p === viewScene || (p && p.type === 'Scene'); })(),
      meshCount: (() => { let n = 0; akVM.traverse((o) => { if (o.isMesh) n++; }); return n; })(),
    }, null, 2);
  },
};

init().catch((err) => {
  console.error(err);
  $('loading-text').textContent = 'Ошибка: ' + err.message;
});
