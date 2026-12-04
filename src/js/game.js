// ZOMBIES SHOOTER — главный модуль игры
import * as THREE from 'three';
import {
  settings,
  saveSettings,
  save,
  persist,
  resetSave,
  DIFFICULTY,
  isTouchMode,
  IS_MOBILE_DEVICE,
  PLAYER_OUTFITS,
  OUTFIT_MAP,
  wardrobe,
} from './settings.js';
import { audio } from './audio.js';
import { WEAPONS, WEAPON_MAP, upgradeMult } from './weapons.js';
import { buildWorld, HALF, MOON_OFFSET, floorAt } from './world.js';
import { Effects } from './effects.js';
import { Zombie, ZOMBIE_TYPES, pickZombieType } from './zombies.js';
import {
  buildWeapon,
  buildPickup,
  loadCustomModels,
  customModels,
  cloneCustomWeapon,
  hasFpsRig,
  cloneFpsRig,
  setWeaponReloadAnim,
  cloneCustomZombie,
  clonePlayerModel,
  cloneGrenadeModel,
  modelInfo,
  setModelEnvMap,
  setWorldEnvMap,
  setModelAnisotropy,
  PROP_IDS,
  boxGeo,
  cylGeo,
  capGeo,
} from './models.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PostFX, installHeightFog, buildCityEnvironment } from './postfx.js';
installHeightFog(); // до компиляции первых шейдеров
import { MAP_ID, MAPS, setActiveMap } from './mapworld.js';
import { ui, shop, hud, terminal, inventory } from './ui.js';
import { bus, mods, EVENTS } from './features/core/bus.js';
import { modes } from './features/modes.js';
import { initFeatures } from './features/index.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ======================= ГЛОБАЛЬНОЕ СОСТОЯНИЕ =======================
const G = {
  state: 'loading',
  settings,
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.22, 380),
  zombies: [],
  pickups: [],
  projectiles: [],
  hazards: [],
  wave: 1,
  diff: DIFFICULTY.normal,
  diffKey: 'normal',
  inGame: false,
  playerDead: true,
  infiniteAmmo: false,
  hud,
  stats: null,
};
window.G = G;
window.WEAPONS = WEAPONS;
window.WEAPON_MAP = WEAPON_MAP;
window.ui = ui;
window.terminal = terminal;
window.save = save;
window.persistSave = persist;
window.customModels = customModels;
window.modelInfo = modelInfo;
const scene = G.scene;
const camera = G.camera;
camera.rotation.order = 'YXZ';
scene.add(camera);

// сцена для оружия в руках (рисуется поверх, без клиппинга в стены)
const viewScene = new THREE.Scene();
const viewCamera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.01, 10);
viewScene.add(new THREE.HemisphereLight(0xc8d4ff, 0x302020, 1.6));
const vdl = new THREE.DirectionalLight(0xffffff, 1.6);
vdl.position.set(1, 2, 1);
viewScene.add(vdl);
const viewFlashLight = new THREE.PointLight(0xffaa44, 0, 3, 2);
viewScene.add(viewFlashLight);
const viewHolder = new THREE.Group();
viewScene.add(viewHolder);
const muzzleLight = new THREE.PointLight(0xffb060, 0, 14, 2);
scene.add(muzzleLight);

let renderer;
// динамическое разрешение: держит 60 FPS, снижая внутреннее разрешение при просадках
const dynRes = { scale: 1, acc: 0, frames: 0, good: 0 };
function targetPixelRatio() {
  // «Разрешение экрана» из настроек: ширина кадра в пикселях (высота — по пропорциям окна); 'auto' — родное окна
  const fixed = settings.resolution && settings.resolution !== 'auto' ? +settings.resolution : 0;
  const dpr =
    fixed > 0
      ? fixed / Math.max(1, innerWidth)
      : Math.min(window.devicePixelRatio || 1, IS_MOBILE_DEVICE ? 2 : 1.25);
  return clamp(
    dpr * settings.resScale * (settings.dynRes === false ? 1 : dynRes.scale),
    0.2,
    fixed > 0 ? 8 : 2.5,
  );
}
G.renderSize = () => {
  const v = renderer?.getDrawingBufferSize?.(new THREE.Vector2());
  return v ? [v.x, v.y] : null;
};
function applyPixelRatio() {
  if (renderer) {
    renderer.setPixelRatio(targetPixelRatio());
    postfx?.setPixelRatio(targetPixelRatio());
  }
}
// ---- «Графика 2026»: HDR пост-обработка (bloom, GTAO, грейдинг, резкость) ----
let postfx = null;
function rebuildPostFX() {
  if (postfx) {
    try {
      postfx.dispose();
    } catch (e) {
      /* ignore */
    }
    postfx = null;
  }
  G.postfx = null;
  if (!renderer || !settings.postfx) return;
  try {
    postfx = new PostFX(renderer, scene, camera, viewScene, viewCamera, {
      msaa: !!settings.antialias && targetPixelRatio() <= 1.6,
      bloom: !!settings.bloom,
      ao: !!settings.ao,
      motionBlur: !!settings.motionBlur,
    });
    if (settings.ao) postfx.enableAO();
    G.postfx = postfx;
  } catch (e) {
    console.warn('[postfx] отключено:', e);
    postfx = null;
  }
}
function updateDynRes(dt) {
  if (settings.dynRes === false || !renderer) return;
  dynRes.acc += dt;
  dynRes.frames++;
  if (dynRes.acc < 1) return;
  const fps = dynRes.frames / dynRes.acc;
  dynRes.acc = 0;
  dynRes.frames = 0;
  const prev = dynRes.scale;
  if (fps < 50) {
    dynRes.scale = Math.max(0.55, dynRes.scale - (fps < 38 ? 0.15 : 0.08));
    dynRes.good = 0;
  } else if (fps > 58) {
    if (++dynRes.good >= 3 && dynRes.scale < 1) {
      dynRes.scale = Math.min(1, dynRes.scale + 0.05);
      dynRes.good = 0;
    }
  } else dynRes.good = 0;
  if (dynRes.scale !== prev) applyPixelRatio();
}
G.dynRes = dynRes;
function createRenderer() {
  const old = $('game');
  let canvas = old;
  if (renderer) {
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas = document.createElement('canvas');
    canvas.id = 'game';
    old.replaceWith(canvas);
  }
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: settings.antialias,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    console.warn('WebGLRenderer fallback:', e);
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  }
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(targetPixelRatio());
  renderer.shadowMap.enabled = settings.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // тени перерисовываются через кадр (см. loop) — вдвое дешевле shadow-pass
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15 * settings.brightness;
  renderer.autoClear = false;
  canvas.addEventListener('click', onCanvasClick);
  G.renderer = renderer;
  setModelAnisotropy(Math.min(IS_MOBILE_DEVICE ? 4 : 8, renderer.capabilities.getMaxAnisotropy?.() || 1));
  rebuildPostFX();
}

// ======================= СЕНСОРНОЕ СОСТОЯНИЕ (ТЕЛЕФОН) =======================
const touchState = {
  enabled: false,
  moveId: null,
  joyOriginX: 0,
  joyOriginY: 0,
  moveX: 0,
  moveZ: 0,
  autoSprint: false,
  lookId: null,
  lookLastX: 0,
  lookLastY: 0,
  fireId: null,
  fireLastX: 0,
  fireLastY: 0,
  fireLeftId: null,
  adsToggle: false,
  crouchToggle: false,
  jumpQueued: false,
};
G.touchState = touchState;

function haptic(ms = 12) {
  try {
    if (window.native?.vibrate) window.native.vibrate(ms);
    else if (navigator.vibrate) navigator.vibrate(ms);
  } catch (e) {
    /* ignore */
  }
}

function resetTouchInputs() {
  touchState.moveId = null;
  touchState.lookId = null;
  touchState.fireId = null;
  touchState.fireLeftId = null;
  touchState.moveX = 0;
  touchState.moveZ = 0;
  touchState.autoSprint = false;
  touchState.jumpQueued = false;
  const stick = $('touchJoyStick');
  if (stick) stick.style.transform = 'translate3d(0px, 0px, 0px)';
  const sprintBadge = $('touchSprintBadge');
  if (sprintBadge) sprintBadge.classList.remove('on');
  $('btnFire')?.classList.remove('active');
  $('btnFireLeft')?.classList.remove('active');
  if (touchState.enabled) {
    mouse.left = false;
    mouse.right = false;
  }
}

let _rotateDismissed = false;
function updateRotateHint() {
  const rh = $('rotateHint');
  if (!rh) return;
  const portraitPhone =
    isTouchMode() && !window.androidNative && innerHeight > innerWidth * 1.05 && !_rotateDismissed;
  rh.classList.toggle('hidden', !portraitPhone);
}

function syncTouchMode() {
  const on = isTouchMode();
  touchState.enabled = on;
  document.body.classList.toggle('touch-mode', on);
  const tc = $('touchControls');
  if (tc) tc.classList.toggle('hidden', !on || G.state !== 'playing');
  if (!on) resetTouchInputs();
  updateRotateHint();
}

// ======================= МИР =======================
let world, effects;
function buildLevel() {
  if (world) {
    scene.remove(world.group);
    world.group.traverse((o) => {
      if (o.geometry && !o.geometry.parameters?.cached && !o.geometry.userData?.shared)
        o.geometry.dispose?.();
    });
    // убрать свет/небо, добавленные напрямую в сцену
    for (const o of [...scene.children])
      if (o !== camera && o !== muzzleLight && !o.userData.keep) scene.remove(o);
  }
  if (effects) {
    scene.remove(effects.solid.mesh, effects.glow.mesh);
  }
  world = buildWorld(scene, {
    dynLights: settings.dynLights,
    lightCount: lightCountFor(),
    map: customModels[MAP_ID] || null,
  });
  world.builtWithLights = `${settings.dynLights}${lightCountFor()}`;
  G.world = world;
  effects = new Effects(scene, settings);
  effects.builtParticles = settings.particles;
  G.effects = effects;
  applyShadowSettings();
  scene.fog = new THREE.Fog(0x161a21, 10, settings.viewDist); // нейтрально-холодная ночная дымка
  camera.near = 0.22;
  camera.far = Math.max(360, settings.viewDist + 150);
  camera.updateProjectionMatrix();
  flow.dist = new Int16Array(world.N * world.N);
  flow.queue = new Int32Array(world.N * world.N);
  flow.t = 0;
}

function lightCountFor() {
  return settings.quality === 'ultra'
    ? 8
    : settings.quality === 'medium'
      ? 4
      : settings.quality === 'low'
        ? 3
        : 6;
}

function applyShadowSettings() {
  if (!world) return;
  renderer.shadowMap.enabled = settings.shadows;
  world.moonLight.castShadow = settings.shadows;
  const sz = +settings.shadowRes;
  // мягкие края теней (PCF с диском Фогеля): полутень как у настоящего света, а не «лесенка»
  world.moonLight.shadow.radius = sz >= 2048 ? 3 : 2;
  if (world.moonLight.shadow.mapSize.x !== sz) {
    world.moonLight.shadow.mapSize.set(sz, sz);
    if (world.moonLight.shadow.map) {
      world.moonLight.shadow.map.dispose();
      world.moonLight.shadow.map = null;
    }
  }
  scene.traverse((o) => {
    if (o.material) {
      const m = Array.isArray(o.material) ? o.material : [o.material];
      m.forEach((x) => (x.needsUpdate = true));
    }
  });
  renderer.shadowMap.needsUpdate = true;
}

G.applySettings = (key) => {
  const all = key === 'all';
  if (all || /Vol$/.test(key)) audio.applyVolumes();
  if (key === 'antialias' && renderer) {
    const curAA = renderer.getContext?.()?.getContextAttributes?.()?.antialias;
    if (curAA !== undefined && curAA !== settings.antialias) {
      createRenderer();
      applyShadowSettings();
    } else rebuildPostFX();
  }
  if (
    (all ||
      key === 'postfx' ||
      key === 'bloom' ||
      key === 'ao' ||
      key === 'motionBlur' ||
      key === 'resolution') &&
    renderer
  ) {
    const o = postfx?.opts;
    const stale =
      !postfx !== !settings.postfx ||
      (postfx &&
        (!!o.bloom !== !!settings.bloom ||
          !!o.ao !== !!settings.ao ||
          !!o.motionBlur !== !!settings.motionBlur ||
          !!o.msaa !== (!!settings.antialias && targetPixelRatio() <= 1.6)));
    if (stale) rebuildPostFX();
  }
  if ((all || key === 'resScale' || key === 'dynRes' || key === 'resolution') && renderer) {
    if (key === 'resScale' || key === 'dynRes' || key === 'resolution') dynRes.scale = 1;
    applyPixelRatio();
  }
  if ((all || key === 'shadows' || key === 'shadowRes') && renderer) applyShadowSettings();
  if (
    (all || key === 'dynLights' || key === 'quality') &&
    world &&
    world.builtWithLights !== `${settings.dynLights}${lightCountFor()}`
  ) {
    world.setDynLights(settings.dynLights ? lightCountFor() : 0);
    world.builtWithLights = `${settings.dynLights}${lightCountFor()}`;
  }
  if (all || key === 'viewDist') {
    if (scene.fog) scene.fog.far = settings.viewDist;
    camera.near = 0.22;
    camera.far = Math.max(360, settings.viewDist + 150);
    camera.updateProjectionMatrix();
  }
  if ((all || key === 'brightness') && renderer) renderer.toneMappingExposure = 1.15 * settings.brightness;
  if (all || key === 'showFps') $('fps')?.classList.toggle('hidden', !settings.showFps);
  if (all || key === 'crosshairColor') $('crosshair')?.style.setProperty('--c', settings.crosshairColor);
  if (all || key === 'touchControls') syncTouchMode();
  if (all || key === 'cameraMode') syncPlayerAvatarVisibility();
  if (key === 'fullscreen') setFullscreen(settings.fullscreen);
  bus.emit(EVENTS.SETTINGS, { key });
};

function setFullscreen(v) {
  if (window.native?.setFullscreen) {
    window.native.setFullscreen(v);
    return;
  }
  try {
    if (v && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!v && document.fullscreenElement) document.exitFullscreen?.();
  } catch (e) {
    /* ignore */
  }
}

// ======================= ПОИСК ПУТИ (поле потока) =======================
const flow = { dist: null, queue: null, t: 0, cell: -1, age: 0 };
function computeFlow() {
  const N = world.N,
    grid = world.grid,
    dist = flow.dist,
    q = flow.queue;
  const px = clamp(Math.floor(player.pos.x + HALF), 0, N - 1),
    pz = clamp(Math.floor(player.pos.z + HALF), 0, N - 1);
  dist.fill(-1);
  let head = 0,
    tail = 0;
  const start = pz * N + px;
  flow.cell = start;
  flow.age = 0;
  dist[start] = 0;
  q[tail++] = start;
  while (head < tail) {
    const c = q[head++];
    const cx = c % N,
      cz = (c / N) | 0,
      d = dist[c] + 1;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx,
          nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const n = nz * N + nx;
        if (dist[n] !== -1 || grid[n]) continue;
        if (dx && dz && (grid[cz * N + nx] || grid[nz * N + cx])) continue;
        // рельеф: зомби поднимается максимум на ступеньку, спрыгивает — до 3.5 м
        if (world.terrain) {
          const climb = world.hgrid[c] - world.hgrid[n];
          if (climb > 0.62 || climb < -3.5) continue;
          if (
            dx &&
            dz &&
            (Math.abs(world.hgrid[cz * N + nx] - world.hgrid[c]) > 0.62 ||
              Math.abs(world.hgrid[nz * N + cx] - world.hgrid[c]) > 0.62)
          )
            continue;
        }
        dist[n] = d;
        q[tail++] = n;
      }
  }
}
const _flowV = new THREE.Vector3();
G.flowDir = (p, toP, d) => {
  if (d < 3 || !flow.dist) return toP;
  const N = world.N;
  const cx = clamp(Math.floor(p.x + HALF), 0, N - 1),
    cz = clamp(Math.floor(p.z + HALF), 0, N - 1);
  let cur = flow.dist[cz * N + cx];
  if (cur < 0) cur = 32767;
  let best = cur,
    bx = 0,
    bz = 0;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx,
        nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const v = flow.dist[nz * N + nx];
      if (v >= 0 && v < best) {
        best = v;
        bx = dx;
        bz = dz;
      }
    }
  if (best === cur) return toP;
  _flowV.set(cx + bx + 0.5 - HALF - p.x, 0, cz + bz + 0.5 - HALF - p.z).normalize();
  if (cur < 4) _flowV.lerp(toP, 0.5).normalize();
  return _flowV;
};
G.lineOfSight = (a, b) => {
  const N = world.N;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const steps = Math.floor(len / 0.7);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.floor(a.x + dx * t + HALF),
      z = Math.floor(a.z + dz * t + HALF);
    if (x < 0 || z < 0 || x >= N || z >= N) return false;
    // разрешаем видеть поверх низких препятствий (карта высот)
    if (world.terrain) {
      const base = a.y + (b.y - a.y) * t;
      if (world.hgrid[z * N + x] > base + 1.3) return false;
    } else if (world.hgrid[z * N + x] > 1.3) return false;
  }
  return true;
};

// ======================= ИГРОК =======================
const player = {
  pos: new THREE.Vector3(0, 1.7, 0),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  hp: 100,
  maxHp: 100,
  armor: 0,
  stamina: 100,
  onGround: true,
  crouch: false,
  eye: 1.7,
  feet: 0,
  radius: 0.4,
  bob: 0,
  hurtSoundCd: 0,
  heartCd: 0,
};
G.player = player;
const keys = new Set();
const mouse = { left: false, right: false, dx: 0, dy: 0 };
window.mouse = mouse;
window.mouse = mouse;
let shakeTrauma = 0;
G.shake = (a) => {
  if (settings.cameraShake) shakeTrauma = Math.min(1, shakeTrauma + a);
};

// ======================= ОРУЖИЕ =======================
const W = {
  slot: 0,
  lastSlot: 0,
  def: null,
  inv: {},
  cd: 0,
  reload: 0,
  reloadTotal: 0,
  reloadStage: 0,
  switching: 0,
  ads: 0,
  spin: 0,
  bloom: 0,
  kick: 0,
  swing: -1,
  swingDur: 0.3,
  pendingMelee: null,
  firedThisPress: false,
  flashT: 0,
  view: null,
  quick: -1,
  swayX: 0,
  swayY: 0,
  inspect: -1,
  inspectT: 0,
};
G.W = W;
// ---- публичный интерфейс ядра для систем features/ (через window.G) ----
G.hud = hud;
G.viewHolder = viewHolder;
G.audio = audio;
G.floorAt = (x, z) => floorAt(x, z);
G.isBlocked = (x, y, z) => {
  const hit = pointInCollider(new THREE.Vector3(x, y, z));
  return !!(hit && !hit.terrain);
};
// заменить набор оружия (режимы «Гонка вооружений», «Только пистолеты»)
G.setLoadout = (ids, activeId) => {
  const list = ids.filter((id) => WEAPON_MAP[id]).slice(0, 4);
  while (list.length < 4) list.push(null);
  save.loadout = list;
  for (const id of list) if (id && !save.owned.includes(id)) save.owned.push(id);
  W.inv = {};
  for (const id of list) if (id) addToInventory(id);
  W.slot = -1;
  W.def = null;
  let idx = activeId ? list.indexOf(activeId) : -1;
  if (idx < 0) idx = list.findIndex((id) => id && WEAPON_MAP[id].cat !== 'melee');
  if (idx < 0) idx = list.findIndex(Boolean);
  if (idx >= 0) selectSlot(idx, true);
};
// досрочно завершить забег (цель режима выполнена / время вышло)
G.endRun = (reason) => {
  if (!G.inGame || G.playerDead) return;
  G.endReason = reason || '';
  G.playerDead = true;
  G.state = 'dead';
  G.deadT = 2.2;
  audio.stopAllLoops();
  hud.center(reason || 'ЗАБЕГ ЗАВЕРШЁН', `Волна ${G.wave}`);
};
// фильтр магазина в режимах с ограничением категорий оружия
G.shopFilter = (w) => {
  const r = window.ZS?.operations?.activeRules?.() || modes.active?.rules;
  return !r?.onlyCats || r.onlyCats.includes(w.cat);
};
G.pad = { active: false, mx: 0, mz: 0, sprint: false, crouch: false, jump: false };
window.WEAPON_MAP = WEAPON_MAP;
window.WEAPONS = WEAPONS;
window.save = save;

const flashTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,220,1)');
  gr.addColorStop(0.3, 'rgba(255,190,80,0.9)');
  gr.addColorStop(1, 'rgba(255,100,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2,
      r = i % 2 ? 12 : 32;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.fill();
  return new THREE.CanvasTexture(c);
})();
const flashMat = new THREE.MeshBasicMaterial({
  map: flashTex,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});

// модели оружия в руках кэшируются — повторное переключение не создаёт их заново (без подлагиваний)
const vmCache = new Map();
const vmSleeve = new THREE.MeshStandardMaterial({ color: 0x232820, roughness: 0.84, metalness: 0.08 });
const vmCuffMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.72, metalness: 0.22 });
const vmGloveMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.62, metalness: 0.2 });
const vmKnuckleMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.32, metalness: 0.65 });
const vmWatchDialMat = new THREE.MeshStandardMaterial({
  color: 0x0a1c1e,
  emissive: 0x12b8a6,
  emissiveIntensity: 0.75,
  roughness: 0.25,
  metalness: 0.5,
});
const vmMagMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.44, metalness: 0.68 });
const vmShellMat = new THREE.MeshStandardMaterial({ color: 0xb3221b, roughness: 0.52 });
const vmBrassMat = new THREE.MeshStandardMaterial({ color: 0xd2a842, roughness: 0.3, metalness: 0.92 });
const vmRocketMat = new THREE.MeshStandardMaterial({ color: 0x4f5a3a, roughness: 0.65 });
const vmTankMat = new THREE.MeshStandardMaterial({ color: 0x9a2a18, roughness: 0.48, metalness: 0.45 });

function buildTacticalFpHand(isLeft = false) {
  const sgn = isLeft ? -1 : 1;
  const g = new THREE.Group();
  // Анатомическая ладонь в тактической перчатке
  const palm = new THREE.Mesh(capGeo(0.031, 0.036, 12), vmGloveMat);
  palm.scale.set(1.12, 0.72, 1.18);
  palm.rotation.x = Math.PI / 2;
  g.add(palm);

  // Карбоновая защита костяшек
  const knuckle = new THREE.Mesh(capGeo(0.011, 0.048, 10), vmKnuckleMat);
  knuckle.rotation.z = Math.PI / 2;
  knuckle.position.set(0, -0.012, -0.024);
  g.add(knuckle);

  // Согнутые пальцы на рукояти / цевье
  for (let i = 0; i < 4; i++) {
    const fx = (i - 1.5) * 0.0165;
    const f1 = new THREE.Mesh(capGeo(0.0076, 0.028, 8), vmGloveMat);
    f1.position.set(fx, 0.008, -0.044);
    f1.rotation.set(0.85, 0, sgn * -0.12);
    g.add(f1);
  }
  // Большой палец сбоку обхватывает оружие
  const thumb = new THREE.Mesh(capGeo(0.009, 0.03, 8), vmGloveMat);
  thumb.position.set(-sgn * 0.034, 0.018, -0.014);
  thumb.rotation.set(0.45, 0, sgn * 0.68);
  g.add(thumb);

  // Манжета на запястье
  const cuff = new THREE.Mesh(cylGeo(0.036, 0.039, 0.042, 14), vmCuffMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, -0.004, 0.048);
  g.add(cuff);
  return g;
}

function buildTacticalFpForearm(withWatch = false) {
  const g = new THREE.Group();
  const sleeve = new THREE.Mesh(cylGeo(0.037, 0.048, 0.46, 16), vmSleeve);
  sleeve.rotation.x = Math.PI / 2;
  g.add(sleeve);
  // Складка боевого рукава у локтя
  const fold = new THREE.Mesh(cylGeo(0.044, 0.046, 0.055, 14), vmSleeve);
  fold.rotation.x = Math.PI / 2;
  fold.position.z = 0.09;
  g.add(fold);
  if (withWatch) {
    const strap = new THREE.Mesh(cylGeo(0.039, 0.039, 0.022, 14), vmCuffMat);
    strap.rotation.x = Math.PI / 2;
    strap.position.z = -0.18;
    g.add(strap);
    const dial = new THREE.Mesh(cylGeo(0.016, 0.017, 0.008, 14), vmWatchDialMat);
    dial.position.set(0.022, 0.032, -0.18);
    dial.rotation.z = -0.45;
    g.add(dial);
  }
  return g;
}

// вид от 1-го лица из FPS-рига модели: свои руки и клипы модели (idle/aim/fire/walk/run/equip/reload)
function makeRigViewmodel(w) {
  const rv = cloneFpsRig(customModels['weapon_' + w.id], 'weapon_' + w.id);
  const pivot = new THREE.Group();
  pivot.add(rv.group);
  const lh = new THREE.Group();
  lh.visible = false;
  pivot.add(lh);
  const fl = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), flashMat);
  fl.add(p1);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.32), flashMat);
  p2.rotation.y = Math.PI / 2;
  p2.position.z = -0.1;
  fl.add(p2);
  fl.position.copy(rv.muzzle);
  fl.visible = false;
  pivot.add(fl);
  pivot.traverse((o) => {
    if (o.isMesh) o.frustumCulled = false;
  });
  // дульный срез в координатах кости корпуса: вспышка следует за оружием в любой позе рук
  pivot.updateMatrixWorld(true);
  const muzzleBone = rv.gunBone ? rv.gunBone.worldToLocal(rv.muzzle.clone()) : null;
  return {
    pivot,
    flash: fl,
    spinner: null,
    muzzleLocal: rv.muzzle.clone(),
    lh,
    item: null,
    rest: new THREE.Vector3(),
    magwell: new THREE.Vector3(0, -0.13, -0.1),
    port: new THREE.Vector3(0.03, -0.05, -0.1),
    twoHanded: false,
    anim: null,
    rig: rv.controller,
    rigGunBone: rv.gunBone,
    rigMuzzleBone: muzzleBone,
  };
}
const _rigMz = new THREE.Vector3();
function syncRigMuzzle(vmc) {
  if (!vmc.rigGunBone || !vmc.rigMuzzleBone) return;
  vmc.pivot.updateMatrixWorld(true);
  vmc.rigGunBone.localToWorld(_rigMz.copy(vmc.rigMuzzleBone));
  vmc.pivot.worldToLocal(_rigMz);
  vmc.flash.position.copy(_rigMz);
  vmc.muzzleLocal.copy(_rigMz);
}

function makeViewmodel(w) {
  if (w.cat !== 'melee' && hasFpsRig('weapon_' + w.id)) {
    try {
      return makeRigViewmodel(w);
    } catch (e) {
      console.warn('FPS-риг', w.id, e);
    }
  }
  const cm = customModels['weapon_' + w.id];
  const vm = cm ? cloneCustomWeapon(cm, w.vmLen, 'weapon_' + w.id, w.cat === 'melee') : buildWeapon(w);
  const pivot = new THREE.Group();
  pivot.add(vm.group);
  // правая рука в тактической перчатке + предплечье
  const hand = buildTacticalFpHand(false);
  hand.position.set(0.006, -0.068, 0.052);
  pivot.add(hand);
  const arm = buildTacticalFpForearm(false);
  arm.position.set(0.032, -0.098, 0.31);
  arm.rotation.x = 0.15;
  pivot.add(arm);

  // левая рука — отдельная группа с тактическими часами, двигается при перезарядке
  const twoHanded = w.cat !== 'melee' && w.cat !== 'pistol';
  const lh = new THREE.Group();
  const lhand = buildTacticalFpHand(true);
  lh.add(lhand);
  const larm = buildTacticalFpForearm(true);
  larm.position.set(-0.155, -0.068, 0.205);
  larm.rotation.y = -0.88;
  lh.add(larm);
  const rest = twoHanded ? new THREE.Vector3(-0.01, -0.032, -0.26) : new THREE.Vector3(-0.22, -0.42, 0.12);
  lh.position.copy(rest);
  lh.visible = twoHanded;
  pivot.add(lh);
  // предмет в левой руке: скруглённый магазин / патрон / ракета / баллон
  const kind = reloadKind(w);
  let item = null;
  if (w.cat !== 'melee') {
    if (kind === 'shell' || kind === 'break') {
      item = new THREE.Group();
      const rSh = w.id === 'revolver' ? 0.01 : w.id === 'm32' ? 0.025 : 0.014;
      const sh = new THREE.Mesh(cylGeoVM(rSh, 0.072), w.id === 'revolver' ? vmBrassMat : vmShellMat);
      sh.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(cylGeoVM(rSh * 1.06, 0.018), vmBrassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.z = 0.034;
      sh.add(rim);
      item.add(sh);
      if (kind === 'break') {
        const s2 = sh.clone();
        s2.position.x = 0.038;
        item.add(s2);
      }
      item.position.set(0.01, 0.06, -0.02);
    } else if (kind === 'rocket') {
      item = new THREE.Group();
      const body = new THREE.Mesh(cylGeoVM(0.048, 0.4), vmRocketMat);
      body.rotation.x = Math.PI / 2;
      item.add(body);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.2, 14), vmRocketMat);
      tip.rotation.x = -Math.PI / 2;
      tip.position.z = -0.3;
      item.add(tip);
      item.position.set(0, 0.07, -0.1);
    } else if (kind === 'tank') {
      item = new THREE.Group();
      const tank = new THREE.Mesh(capGeo(0.068, 0.16, 14), vmTankMat);
      const valve = new THREE.Mesh(cylGeoVM(0.022, 0.04), vmBrassMat);
      valve.position.y = 0.16;
      item.add(tank, valve);
      item.position.set(0, 0.1, 0);
    } else if (kind === 'box') {
      item = new THREE.Group();
      const drum = new THREE.Mesh(
        cylGeo(0.078, 0.078, 0.12, 16),
        new THREE.MeshStandardMaterial({ color: 0x354226, roughness: 0.65, metalness: 0.35 }),
      );
      drum.rotation.z = Math.PI / 2;
      item.add(drum);
      item.position.set(0, 0.09, 0);
    } else {
      const pistol = w.cat === 'pistol';
      item = new THREE.Group();
      const magBody = new THREE.Mesh(capGeo(pistol ? 0.016 : 0.022, pistol ? 0.1 : 0.16, 10), vmMagMat);
      magBody.scale.set(0.82, 1, 1.48);
      const round = new THREE.Mesh(cylGeoVM(0.006, pistol ? 0.028 : 0.048), vmBrassMat);
      round.rotation.x = Math.PI / 2;
      round.position.y = pistol ? 0.065 : 0.095;
      item.add(magBody, round);
      item.position.set(0, pistol ? 0.08 : 0.12, 0);
      if (!pistol && (w.id === 'ak47' || w.id === 'scar' || w.id === 'saiga12')) item.rotation.x = 0.24;
    }
    item.visible = false;
    lh.add(item);
  }
  // вспышка выстрела
  const fl = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), flashMat);
  fl.add(p1);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.32), flashMat);
  p2.rotation.y = Math.PI / 2;
  p2.position.z = -0.1;
  fl.add(p2);
  fl.position.copy(vm.muzzle.position);
  fl.visible = false;
  vm.group.add(fl);
  pivot.traverse((o) => {
    if (o.isMesh) o.frustumCulled = false;
  });
  // точки для анимации перезарядки (в координатах pivot)
  const pistol = w.cat === 'pistol';
  const muzzle = vm.muzzle.position.clone();
  const magwell = pistol
    ? new THREE.Vector3(0.005, -0.15, 0.05)
    : new THREE.Vector3(0, -0.13, Math.max(-0.12, muzzle.z * 0.18));
  const port = new THREE.Vector3(0.03, -0.05, Math.max(-0.1, muzzle.z * 0.12));
  return {
    pivot,
    flash: fl,
    spinner: vm.spinner,
    muzzleLocal: muzzle,
    lh,
    item,
    rest,
    magwell,
    port,
    twoHanded,
    anim: vm.anim || null,
  };
}
const _cylCache = new Map();
function cylGeoVM(r, h) {
  const k = r + '_' + h;
  if (!_cylCache.has(k)) _cylCache.set(k, new THREE.CylinderGeometry(r, r, h, 10));
  return _cylCache.get(k);
}

function buildViewmodel() {
  viewHolder.clear();
  const w = W.def;
  if (!w) return;
  let vmc = vmCache.get(w.id);
  if (!vmc) {
    vmc = makeViewmodel(w);
    vmCache.set(w.id, vmc);
  }
  vmc.flash.visible = false;
  vmc.lh.position.copy(vmc.rest);
  vmc.lh.visible = vmc.twoHanded;
  if (vmc.item) vmc.item.visible = false;
  W.vm = vmc;
  W.flash = vmc.flash;
  W.spinner = vmc.spinner;
  W.muzzleLocal = vmc.muzzleLocal;
  viewHolder.add(vmc.pivot);
  W.view = vmc.pivot;
  if (vmc.rig) vmc.rig.equip();
  bus.emit(EVENTS.WEAPON_SWITCH, { weapon: w, view: vmc.pivot });
}
// заранее собрать стартовый набор моделей оружия в руках; остальные догружаются фоном во время заставки/меню
G.warmViewmodels = (allNow = false) => {
  const list =
    !allNow || IS_MOBILE_DEVICE
      ? WEAPONS.filter((w) => save.loadout.includes(w.id) || w.id === 'knife' || w.id === 'glock')
      : WEAPONS;
  for (const w of list)
    if (!vmCache.has(w.id)) {
      try {
        vmCache.set(w.id, makeViewmodel(w));
      } catch (e) {
        console.warn(e);
      }
    }
  for (const v of vmCache.values()) viewHolder.add(v.pivot);
  try {
    renderer.compile(viewScene, viewCamera);
  } catch (e) {
    console.warn(e);
  }
  viewHolder.clear();
};

function initInventory() {
  W.inv = {};
  for (const id of save.loadout) if (id) addToInventory(id);
}
function addToInventory(id) {
  const w = WEAPON_MAP[id];
  if (!w || W.inv[id]) return;
  W.inv[id] = { mag: w.mag || 0, reserve: w.reserve || 0 };
}
G.refillAmmo = () => {
  for (const id of save.loadout) {
    if (!id) continue;
    addToInventory(id);
    const w = WEAPON_MAP[id];
    if (w.cat !== 'melee' || w.throwable) {
      W.inv[id].reserve = w.reserve;
    }
  }
};
G.setInfiniteAmmo = (on) => {
  G.infiniteAmmo = !!on;
  for (const w of WEAPONS) {
    if (w.cat === 'melee' && !w.throwable) continue;
    if (G.infiniteAmmo) {
      if (!W.inv[w.id]) W.inv[w.id] = { mag: w.mag || 0, reserve: w.reserve || 0 };
      W.inv[w.id].mag = w.mag || 0;
      W.inv[w.id].reserve = w.reserve || 0;
    } else if (W.inv[w.id]) {
      W.inv[w.id].mag = Math.min(w.mag || 0, Math.max(0, W.inv[w.id].mag));
      W.inv[w.id].reserve = Math.min(w.reserve || 0, Math.max(0, W.inv[w.id].reserve));
    }
  }
  if (G.infiniteAmmo) {
    W.reload = 0;
    W.shell = null;
    W.reloadCommitted = false;
  }
  if (G.inGame) updateHud(0);
};
G.refreshHud = () => {
  if (G.inGame) updateHud(0);
};
G.onLoadoutChanged = () => {
  if (!G.inGame) return;
  for (const id of save.loadout) if (id) addToInventory(id);
  if (!save.loadout[W.slot]) {
    const i = save.loadout.findIndex(Boolean);
    selectSlot(i, true);
  } else if (save.loadout[W.slot] !== W.def?.id) selectSlot(W.slot, true);
  updateHud(0);
};

function selectSlot(i, force = false) {
  const id = save.loadout[i];
  if (!id || (!force && i === W.slot && W.def)) return;
  if (i !== W.slot) W.lastSlot = W.slot;
  W.slot = i;
  W.def = WEAPON_MAP[id];
  addToInventory(id);
  W.switching = 0.35;
  W.reload = 0;
  W.spin = 0;
  W.swing = -1;
  W.pendingMelee = null;
  W.inspect = -1;
  touchState.adsToggle = false;
  audio.stopLoop('flame');
  audio.stopLoop('spin');
  audio.switchWeapon();
  buildViewmodel();
  if (playerAvatar) playerAvatar.setWeapon(W.def);
}
function cycleWeapon(dir) {
  for (let k = 1; k <= 4; k++) {
    const i = (W.slot + dir * k + 8) % 4;
    if (save.loadout[i]) {
      selectSlot(i);
      return;
    }
  }
}

// ---- перезарядка ----
// виды: mag (магазин), boltmag (магазин + затвор каждый раз), shell (по одному патрону, можно прервать выстрелом),
// break (переломка), rocket (ракета в ствол), box (короб пулемёта), tank (баллон огнемёта)
function reloadKind(w) {
  if (w.reloadKind) return w.reloadKind;
  if (w.id === 'pump' || w.id === 'spas12' || w.id === 'm32' || w.id === 'revolver') return 'shell';
  if (w.id === 'dbarrel') return 'break';
  if (w.id === 'rpg') return 'rocket';
  if (w.id === 'minigun' || w.id === 'm2') return 'box';
  if (w.id === 'flamethrower') return 'tank';
  if (w.id === 'awp' || w.id === 'barrett') return 'boltmag';
  return 'mag';
}
const SHELL_TIME = { pump: 0.42, spas12: 0.36, m32: 0.5, revolver: 0.3 };
// события фаз (доля времени → звук); commit — момент, когда патроны уже в оружии
const RELOAD_EVENTS = {
  mag: {
    ev: [
      [0.03, 'cloth'],
      [0.08, 'magout'],
      [0.6, 'magin'],
    ],
    commit: 0.66,
    bolt: 0.8,
  },
  boltmag: {
    ev: [
      [0.03, 'cloth'],
      [0.08, 'magout'],
      [0.6, 'magin'],
      [0.76, 'bolt'],
    ],
    commit: 0.66,
  },
  box: {
    ev: [
      [0.08, 'open'],
      [0.16, 'magout'],
      [0.6, 'magin'],
      [0.84, 'close'],
    ],
    commit: 0.66,
  },
  tank: {
    ev: [
      [0.05, 'cloth'],
      [0.2, 'open'],
      [0.6, 'magin'],
      [0.82, 'close'],
    ],
    commit: 0.66,
  },
  break: {
    ev: [
      [0.1, 'open'],
      [0.3, 'shell'],
      [0.5, 'shell'],
      [0.62, 'shell'],
      [0.8, 'close'],
    ],
    commit: 0.66,
  },
  rocket: {
    ev: [
      [0.12, 'cloth'],
      [0.58, 'rocket'],
      [0.84, 'close'],
    ],
    commit: 0.66,
  },
};
function startReload() {
  if (G.infiniteAmmo) return;
  const w = W.def;
  if (!w || (w.cat === 'melee' && !w.throwable) || W.reload > 0) return;
  const st = W.inv[w.id];
  if (st.mag >= w.mag || st.reserve <= 0) return;
  touchState.adsToggle = false;
  const kind = reloadKind(w);
  W.rk = kind;
  W.reloadEmpty = st.mag === 0;
  W.reloadStage = 0;
  W.reloadCommitted = false;
  W.spin = 0;
  audio.stopLoop('flame');
  if (kind === 'shell') {
    W.shell = {
      phase: 'start',
      t: 0,
      start: 0.35,
      each: SHELL_TIME[w.id] || 0.4,
      end: W.reloadEmpty && w.id !== 'revolver' && w.id !== 'm32' ? 0.6 : 0.4,
      loaded: 0,
      stop: false,
    };
    const need = Math.min(w.mag - st.mag, st.reserve);
    W.shell.each *= mods.mul('reloadTime', { weapon: w });
    W.reload = W.reloadTotal = W.shell.start + need * W.shell.each + W.shell.end;
    audio.reloadFx(w.id === 'revolver' || w.id === 'm32' ? 'open' : 'cloth');
  } else {
    // пустой магазин — дольше (нужно передёрнуть затвор)
    const extra = W.reloadEmpty && kind === 'mag' ? 1.18 : 1;
    W.reload = W.reloadTotal = w.reload * extra * mods.mul('reloadTime', { weapon: w });
  }
  bus.emit(EVENTS.RELOAD, { weapon: w, empty: W.reloadEmpty });
}
function commitReload(w, st) {
  const take = Math.min(w.mag - st.mag, st.reserve);
  st.mag += take;
  st.reserve -= take;
  W.reloadCommitted = true;
}

const ray = new THREE.Raycaster();
const _dir = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _tv = new THREE.Vector3();
const _tpPivot = new THREE.Vector3();
const _tpDesired = new THREE.Vector3();
const _tpDir = new THREE.Vector3();
const _tpFwd = new THREE.Vector3();
const _camRay = new THREE.Raycaster();
const _camTargets = [];
const zombieMeshes = [];

let playerAvatar = null;
let playerAvatarKey = '';

function isThirdPersonView() {
  return settings.cameraMode === 'third' && !(W.def?.scope && W.ads > 0.85);
}

function ensurePlayerAvatar(force = false) {
  const outfit = OUTFIT_MAP[wardrobe.equipped] || PLAYER_OUTFITS[0];
  const hasGlb = !!customModels['player_' + outfit.id];
  const key = outfit.id + '|' + (hasGlb ? 'glb' : 'proc');
  if (!force && playerAvatar && playerAvatarKey === key) {
    playerAvatar.root.userData.keep = true;
    if (playerAvatar.root.parent !== scene) scene.add(playerAvatar.root);
    playerAvatar.setWeapon(W.def);
    return playerAvatar;
  }
  if (playerAvatar) scene.remove(playerAvatar.root);
  playerAvatar = clonePlayerModel(outfit, 1.78);
  playerAvatar.root.userData.keep = true;
  playerAvatarKey = key;
  playerAvatar.setWeapon(W.def);
  scene.add(playerAvatar.root);
  syncPlayerAvatarVisibility();
  return playerAvatar;
}

function toggleCameraMode() {
  settings.cameraMode = settings.cameraMode === 'third' ? 'first' : 'third';
  saveSettings();
  ui.refreshSettings?.();
  ui.refreshGraphics?.();
  syncPlayerAvatarVisibility();
  if (G.inGame) {
    hud.notify(settings.cameraMode === 'third' ? 'Вид от третьего лица' : 'Вид от первого лица', '#66ccff');
  }
}
G.toggleCameraMode = toggleCameraMode;

function syncPlayerAvatarVisibility() {
  if (settings.cameraMode === 'third') ensurePlayerAvatar();
  if (!playerAvatar) return;
  const visible = G.inGame && isThirdPersonView() && G.state !== 'menu' && G.state !== 'splash';
  playerAvatar.root.visible = visible;
  if (visible) {
    playerAvatar.root.position.set(player.pos.x, player.feet, player.pos.z);
    playerAvatar.root.rotation.y = player.yaw + Math.PI;
    playerAvatar.setWeapon(W.def);
    playerAvatar.update(0, {
      speed: 0,
      sprint: false,
      crouch: !!player.crouch,
      onGround: !!player.onGround,
      pitch: player.pitch,
      ads: W.ads || 0,
      dead: !!G.playerDead,
    });
    if (!G.playerDead && G.state !== 'playing') {
      // Пересчитать камеру сразу, если переключили вид на паузе / в гардеробе
      positionThirdPersonCamera(
        player.pos.x,
        player.feet + player.eye,
        player.pos.z,
        player.pitch,
        player.yaw,
        0,
      );
    }
  } else if (G.inGame && !G.playerDead && G.state !== 'playing') {
    camera.position.set(player.pos.x, player.feet + player.eye, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
  }
}

function positionThirdPersonCamera(eyeX, eyeY, eyeZ, pitch, yaw, roll) {
  camera.rotation.set(pitch, yaw, roll);
  cameraDir(_tpFwd, 0);
  const rx = Math.cos(yaw),
    rz = -Math.sin(yaw);
  const ads = W.ads || 0;
  const distBack = lerp(2.48, 1.48, ads);
  const sideOff = lerp(0.66, 0.48, ads);
  const upOff = lerp(0.16, 0.08, ads);

  _tpPivot.set(eyeX, eyeY - 0.08, eyeZ);
  _tpDesired.set(
    _tpPivot.x + rx * sideOff - _tpFwd.x * distBack,
    _tpPivot.y + upOff - _tpFwd.y * distBack,
    _tpPivot.z + rz * sideOff - _tpFwd.z * distBack,
  );
  _tpDesired.x = clamp(_tpDesired.x, -(HALF - 0.35), HALF - 0.35);
  _tpDesired.z = clamp(_tpDesired.z, -(HALF - 0.35), HALF - 0.35);
  _tpDesired.y = Math.max(Math.max(0.32, player.feet + 0.25), _tpDesired.y);

  _tpDir.subVectors(_tpDesired, _tpPivot);
  const fullDist = _tpDir.length();
  let actualDist = fullDist;
  if (fullDist > 0.05 && world) {
    _tpDir.divideScalar(fullDist);
    _camRay.set(_tpPivot, _tpDir);
    _camRay.far = fullDist;
    _camTargets.length = 0;
    world.rayHits(_camRay, _camTargets);
    if (world.ground) _camTargets.push(world.ground);
    const hits = _camRay.intersectObjects(_camTargets, false);
    for (const h of hits) {
      if (h.object.userData?.barrel) continue;
      actualDist = Math.max(0.38, h.distance - 0.22);
      break;
    }
    camera.position.copy(_tpPivot).addScaledVector(_tpDir, actualDist);
  } else {
    camera.position.copy(_tpDesired);
  }
  camera.position.y = Math.max(0.32, camera.position.y);
  if (playerAvatar) {
    playerAvatar.root.visible = G.inGame && isThirdPersonView() && actualDist > 0.52;
  }
}

G.onOutfitChanged = () => {
  ensurePlayerAvatar(true);
  syncPlayerAvatarVisibility();
};
G.activeWeaponId = () => W.def?.id || null;
G.thirdPersonState = () => {
  let weaponMeshes = 0;
  if (playerAvatar?.weaponMount) {
    playerAvatar.weaponMount.traverse((o) => {
      if (o.isMesh && o.visible) weaponMeshes++;
    });
  }
  let meleeKnifeGripSpan = 0,
    meleeKnifeTipSpan = 0,
    meleeKatanaTipSpan = 0;
  if (playerAvatar) {
    const prevDef = W.def;
    const measureSwing = (wDef) => {
      playerAvatar.setWeapon(wDef);
      playerAvatar.update(0, { speed: 0, pitch: 0 });
      playerAvatar.root.updateMatrixWorld(true);
      const gPts = [],
        tPts = [];
      playerAvatar.triggerAction('melee', wDef);
      for (let i = 0; i < 26; i++) {
        playerAvatar.update(0.02, { speed: 0, pitch: 0 });
        playerAvatar.root.updateMatrixWorld(true);
        gPts.push(playerAvatar.weaponMount.getWorldPosition(new THREE.Vector3()));
        tPts.push(playerAvatar.muzzle.getWorldPosition(new THREE.Vector3()));
      }
      let gMax = 0,
        tMax = 0;
      for (let i = 0; i < tPts.length; i++) {
        for (let j = i + 1; j < tPts.length; j++) {
          gMax = Math.max(gMax, gPts[i].distanceTo(gPts[j]));
          tMax = Math.max(tMax, tPts[i].distanceTo(tPts[j]));
        }
      }
      return { gMax: +gMax.toFixed(3), tMax: +tMax.toFixed(3) };
    };
    const kRes = measureSwing(WEAPON_MAP.knife);
    const katRes = measureSwing(WEAPON_MAP.katana);
    meleeKnifeGripSpan = kRes.gMax;
    meleeKnifeTipSpan = kRes.tMax;
    meleeKatanaTipSpan = katRes.tMax;
    playerAvatar.setWeapon(prevDef);
    playerAvatar.update(0, { speed: 0, pitch: player.pitch, ads: W.ads || 0 });
    playerAvatar.root.updateMatrixWorld(true);
  }
  const cross = $('crosshair');
  const avatarInScene = !!(playerAvatar && playerAvatar.root.parent === scene && playerAvatar.root.visible);
  const fpsGunHidden = !(W.view && W.view.visible) && settings.cameraMode === 'third';
  const crosshairShown = !!(cross && cross.style.opacity !== '0');
  const camDist = +camera.position.distanceTo(player.pos).toFixed(2);
  const meleeAnimOk = meleeKnifeGripSpan > 0.4 && meleeKnifeTipSpan > 0.8 && meleeKatanaTipSpan > 1.5;
  return {
    tpOk:
      settings.cameraMode === 'third' &&
      avatarInScene &&
      fpsGunHidden &&
      crosshairShown &&
      weaponMeshes > 0 &&
      camDist > 1.8 &&
      meleeAnimOk,
    cameraMode: settings.cameraMode,
    avatarInScene,
    avatarCustom: !!playerAvatar?.isCustom,
    fpsGunHidden,
    crosshairShown,
    weaponId: W.def?.id || null,
    weaponMeshes,
    camDist,
    meleeKnifeGripSpan,
    meleeKnifeTipSpan,
    meleeKatanaTipSpan,
  };
};

// ---- отладочные кадры (CI делает скриншоты: превью в оружейной, перезарядка, карта) ----
G.debugFreeze = false;
G.weaponIds = () => WEAPONS.map((w) => w.id);
G.debugResume = () => {
  for (const id of ['inventory', 'shop', 'pause']) $(id)?.classList.add('hidden');
  inventory.close?.();
  shop.running = false;
  ui.stack = [];
  ui.showBase(null);
  $('hud').classList.remove('hidden');
  G.state = 'playing';
  settings.cameraMode = 'first';
  syncPlayerAvatarVisibility();
  return true;
};
G.debugInvPreview = (id) => {
  if (G.state === 'playing') openInventory();
  inventory._showPreview(id);
  inventory.holder.rotation.y = 0.6;
  const r = $('invPreviewCanvas').getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
};
G.debugLook = (x, z, yaw, pitch = 0, eye = 1.7) => {
  player.pos.set(x, 1.7, z);
  player.feet = world?.floorAt ? world.floorAt(x, z) : 0;
  player.eye = eye;
  player.yaw = yaw;
  player.pitch = pitch;
  player.vel.set(0, 0, 0);
  for (const z0 of G.zombies) if (z0.model?.root) z0.model.root.visible = false;
  return true;
};
// ракурс на ближайшую машину с проходимой точки в ~5 м (для CI-скриншотов)
G.debugCarView = () => {
  const cs = world?.mapStats?.carCenters;
  if (!cs?.length || !world.grid) return null;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[(i * 7) % cs.length];
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2,
        x = c.x + Math.cos(ang) * 5,
        z = c.z + Math.sin(ang) * 5;
      const gx = Math.floor(x + HALF),
        gz = Math.floor(z + HALF);
      if (gx < 1 || gz < 1 || gx >= world.N - 1 || gz >= world.N - 1 || world.grid[gz * world.N + gx])
        continue;
      return [x, z, Math.atan2(-(c.x - x), -(c.z - z)), -0.2];
    }
  }
  return null;
};
G.debugReload = (id, u) => {
  const w = WEAPON_MAP[id];
  if (!w) return false;
  const inter = $('intermission');
  if (inter) inter.style.visibility = 'hidden';
  addToInventory(id);
  const st = W.inv[id];
  st.mag = 0;
  st.reserve = 999;
  W.def = w;
  buildViewmodel();
  if (playerAvatar) playerAvatar.setWeapon(w);
  W.switching = 0;
  W.swing = -1;
  W.quick = -1;
  W.inspect = -1;
  W.ads = 0;
  W.kick = 0;
  W.flashT = 0;
  W.spin = 0;
  const kind = reloadKind(w);
  W.rk = kind;
  W.reloadEmpty = true;
  W.reloadStage = 99;
  W.reloadCommitted = true;
  if (u <= 0) {
    W.reload = 0;
    W.shell = null;
    return true;
  }
  if (kind === 'shell') {
    const each = SHELL_TIME[w.id] || 0.4;
    const sh = { phase: 'start', t: 0, start: 0.35, each, end: 0.4, loaded: 0, stop: false };
    if (u < 0.15) sh.t = (u / 0.15) * sh.start;
    else if (u < 0.85) {
      sh.phase = 'load';
      sh.t = ((((u - 0.15) / 0.7) * 3) % 1) * each;
    } else {
      sh.phase = 'end';
      sh.t = ((u - 0.85) / 0.15) * sh.end;
    }
    W.shell = sh;
    W.reloadTotal = 3;
    W.reload = 3 * (1 - u);
  } else {
    W.shell = null;
    W.reloadTotal = w.reload || 2;
    W.reload = W.reloadTotal * (1 - u);
  }
  return true;
};

G.debugSplash = () => {
  const sp = $('splash');
  sp.style.transition = '';
  sp.style.opacity = '';
  sp.classList.remove('wide', 'dim', 'lit', 'flash');
  for (const id of ['splash1', 'splash2', 'splash3']) $(id)?.classList.remove('show', 'out');
  // перезапустить CSS-анимации
  sp.querySelectorAll('*').forEach((el) => {
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  });
  runSplash();
  return true;
};

G.materialAudit = () => {
  let glbBadOpaque = 0,
    glbBadSide = 0,
    glbBadTrans = 0,
    glbChecked = 0;
  for (const [name, gltf] of Object.entries(customModels)) {
    if (!gltf?.scene) continue;
    glbChecked++;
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
  }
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
  const depthRatio = +(camera.far / camera.near).toFixed(1);
  return {
    matOk:
      glbChecked >= 45 &&
      glbBadOpaque === 0 &&
      glbBadSide === 0 &&
      glbBadTrans === 0 &&
      worldBadOpaque === 0 &&
      worldTransWriteDepth === 0 &&
      skyOutskirtsOk === 2 &&
      skyOutskirtsBad === 0 &&
      camera.near >= 0.2 &&
      depthRatio < 2200,
    glbChecked,
    glbByKind: Object.keys(customModels).reduce((a, k) => {
      const t = k.split('_')[0];
      a[t] = (a[t] || 0) + 1;
      return a;
    }, {}),
    mapId: MAP_ID,
    isMap: !!world?.isMap,
    terrain: !!world?.terrain,
    reloadAnims: WEAPONS.filter((w) => customModels['weapon_' + w.id]?.userData?.reloadAnim).length,
    glbBadOpaque,
    glbBadSide,
    glbBadTrans,
    worldBadOpaque,
    worldTransWriteDepth,
    skyOutskirtsOk,
    depthRatio,
  };
};

function muzzleWorld(out) {
  if (isThirdPersonView() && playerAvatar) {
    playerAvatar.root.updateMatrixWorld(true);
    return playerAvatar.muzzle.getWorldPosition(out);
  }
  // приблизительная позиция ствола в мировых координатах (вид от 1-го лица)
  const ads = W.ads;
  out.set(lerp(0.22, 0, ads), lerp(-0.18, -0.08, ads), -0.7);
  return camera.localToWorld(out);
}

function aimTargetPoint(maxDist = 70, spread = 0) {
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const d = cameraDir(new THREE.Vector3(), spread);
  ray.set(origin, d);
  ray.far = maxDist;
  _shootTargets.length = 0;
  world.rayHits(ray, _shootTargets);
  if (world.ground) _shootTargets.push(world.ground);
  for (const m of zombieMeshes) _shootTargets.push(m);
  const h = ray.intersectObjects(_shootTargets, false)[0];
  return h ? h.point.clone() : origin.addScaledVector(d, maxDist);
}

function cameraDir(out, spread = 0) {
  out.set(0, 0, -1);
  if (spread > 0) {
    const a = Math.random() * Math.PI * 2,
      r = Math.sqrt(Math.random()) * spread;
    out.x += Math.cos(a) * r;
    out.y += Math.sin(a) * r;
  }
  return out.normalize().applyQuaternion(camera.quaternion);
}

function currentSpread(w) {
  let s = w.spread || 0;
  if (w.hipSpread && W.ads < 0.85) s = w.hipSpread;
  s *= 1 - W.ads * 0.6;
  const sp = Math.hypot(player.vel.x, player.vel.z);
  if (sp > 1) s *= 1 + Math.min(1, sp / 6) * 0.8;
  if (!player.onGround) s *= 2.2;
  if (player.crouch) s *= 0.7;
  return (s + W.bloom) * mods.mul('spread', { weapon: w });
}

function hitZombie(z, dmg, part, point, dir, w, extra = {}) {
  const head = part === 'head';
  if (w.cat === 'melee') dmg *= mods.mul('meleeDamage', { weapon: w });
  const killed = z.damage(dmg, G, {
    part,
    headMult: w.headMult ?? (w.cat === 'melee' ? 1.6 : 2),
    dir,
    knock: w.knock ?? 0.4,
    weapon: w,
    ...extra,
  });
  effects.blood(
    point,
    dir,
    head ? 1.6 : 0.8,
    z.def.id === 'spitter' || z.def.id === 'toxic' ? 0x4a8a10 : 0x8a0a0a,
  );
  if (head) {
    effects.blood(point, null, 1);
    audio.headshot();
  } else audio.hitmarker();
  hud.hitmarker(head);
  G.stats.hits++;
  return killed;
}

const _shootTargets = [];
function hitscan(origin, dir, range, dmg, w, camOff = 0) {
  ray.set(origin, dir);
  ray.far = range;
  // только прокси в ячейках луча + зомби рядом (большая карта — не тестируем всё)
  _shootTargets.length = 0;
  world.rayHits(ray, _shootTargets);
  _shootTargets.push(world.ground);
  for (const m of zombieMeshes) _shootTargets.push(m);
  const hits = ray.intersectObjects(_shootTargets, false);
  let pierce = w.pierce || 1;
  const hitSet = new Set();
  let end = null;
  for (const h of hits) {
    const ud = h.object.userData;
    if (ud.part !== undefined) {
      const z = ud.zombie;
      if (!z || z.dead || hitSet.has(z)) continue;
      hitSet.add(z);
      let part = ud.part;
      if (part === 'auto') part = h.point.y - z.pos.y > z.height * 0.82 ? 'head' : 'body';
      const effDist = Math.max(0, h.distance - camOff);
      const fall = w.cat === 'shotgun' ? clamp(1 - (effDist / w.range) * 0.7, 0.3, 1) : 1;
      hitZombie(z, dmg * fall, part, h.point, dir, w);
      if (--pierce <= 0) {
        end = h.point;
        break;
      }
      continue;
    }
    if (ud.barrel) {
      damageBarrel(ud.barrel, dmg);
      effects.sparks(h.point);
      end = h.point;
      break;
    }
    // вид от 3-го лица: стены/столбы между камерой и игроком не останавливают пулю (стреляет персонаж, а не камера)
    if (camOff > 0 && h.distance < camOff - 0.15) continue;
    end = h.point;
    effects.sparks(h.point, null);
    break;
  }
  return end || _v2.copy(origin).addScaledVector(dir, range);
}

function fireOnce() {
  const w = W.def;
  const st = W.inv[w.id];
  if (G.infiniteAmmo) {
    st.mag = w.mag || 1;
    st.reserve = w.reserve || 0;
  } else {
    if (st.mag <= 0) {
      audio.empty();
      W.firedThisPress = true;
      W.cd = 0.3;
      if (st.reserve > 0) startReload();
      return false;
    }
    st.mag--;
  }
  G.stats.shots++;
  bus.emit(EVENTS.SHOT, { weapon: w });
  const mult = upgradeMult(save.upgrades[w.id]);
  const dmg = w.dmg * mult;
  const tp = isThirdPersonView();
  const origin = camera.getWorldPosition(_v1).clone();
  const camOff = tp ? origin.distanceTo(player.pos) : 0;
  const muzzle = muzzleWorld(new THREE.Vector3());
  if (w.projectile === 'rocket') {
    if (tp) {
      const target = aimTargetPoint(80, 0.003);
      const d = target.sub(muzzle).normalize();
      spawnRocket(muzzle.clone().addScaledVector(d, 0.35), d, dmg, w);
    } else {
      const d = cameraDir(new THREE.Vector3(), 0.003);
      spawnRocket(origin.clone().addScaledVector(d, 0.8), d, dmg, w);
    }
    audio.rocket(player.pos);
    audio.shot(w.sound, null);
  } else if (w.projectile === 'flame') {
    flameShot(w, dmg, muzzle);
  } else {
    const spread = currentSpread(w);
    const pellets = w.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const d = cameraDir(_dir, spread);
      const end = hitscan(origin, d, w.range + camOff, dmg, w, camOff);
      // трассер только вперёд по линии выстрела: если точка попадания позади/сбоку от ствола (упор в стену, объект между
      // камерой 3-го лица и игроком) — не рисуем, иначе получался «луч назад» к камере
      if (pellets === 1 || i % 3 === 0)
        if (Math.random() < (w.cat === 'smg' || w.cat === 'heavy' ? 0.5 : 0.9)) {
          if (_tv.copy(end).sub(muzzle).dot(d) > 4) effects.tracer(muzzle, end);
        }
    }
    audio.shot(w.sound, null);
  }
  playerAvatar?.triggerAction('shoot');
  // отдача
  if (w.projectile !== 'flame') {
    const r =
      (w.recoil || 0) * (1 - W.ads * 0.4) * (player.crouch ? 0.75 : 1) * mods.mul('recoil', { weapon: w });
    player.pitch += r * (0.7 + Math.random() * 0.5);
    player.yaw += (Math.random() - 0.5) * r * 0.6;
    W.kick = Math.min(1, W.kick + 0.25 + r * 5);
    W.bloom = Math.min(0.08, W.bloom + r * 0.35);
    W.flashT = 0.05;
    W.vm?.rig?.fire(W.ads > 0.5);
    if (w.cat === 'shotgun' || w.id === 'rpg' || w.id === 'awp') G.shake(0.15);
  }
  if (!G.infiniteAmmo && st.mag <= 0 && st.reserve > 0)
    setTimeout(() => {
      if (W.def === w && W.inv[w.id].mag <= 0) startReload();
    }, 250);
  return true;
}

function flameShot(w, dmg, muzzle) {
  const d = cameraDir(new THREE.Vector3(), 0);
  for (let i = 0; i < 3; i++) {
    const v = d.clone().multiplyScalar(11 + Math.random() * 5);
    v.x += (Math.random() - 0.5) * 2.5;
    v.y += (Math.random() - 0.5) * 2 + 0.6;
    v.z += (Math.random() - 0.5) * 2.5;
    effects.fire(muzzle, v, 0.18 + Math.random() * 0.25);
  }
  const origin = player.pos;
  for (const z of G.zombies) {
    if (z.dead || z.spawnT > 0) continue;
    _v2.set(z.pos.x - origin.x, z.pos.y + z.height * 0.5 - origin.y, z.pos.z - origin.z);
    const dist = _v2.length();
    if (dist > w.range + z.radius) continue;
    const ang = _v2.normalize().angleTo(d);
    if (ang > 0.32 + z.radius / Math.max(1, dist)) continue;
    if (!G.lineOfSight(origin, z.pos)) continue;
    z.damage(dmg, G, { fire: true, weapon: w, dir: d, knock: 0.05 });
    if (!z.def.fireImmune) z.burn = 3.5;
    z.burnDps = w.burn * upgradeMult(save.upgrades[w.id]);
    G.lastFireWeapon = w;
    if (Math.random() < 0.2) hud.hitmarker(false);
  }
  for (const b of world.barrels) {
    if (!b.alive) continue;
    const dist = Math.hypot(b.x - origin.x, b.z - origin.z);
    if (
      dist < w.range &&
      _v2
        .set(b.x - origin.x, 0.6 - origin.y, b.z - origin.z)
        .normalize()
        .angleTo(d) < 0.3
    )
      damageBarrel(b, dmg * 0.5);
  }
}

function meleeAttack(w, quick = false) {
  W.cd = quick ? 0.5 : 1 / w.rate;
  if (quick) {
    W.quick = 0;
  } else {
    W.swing = 0;
    W.swingDur = Math.min(0.4, 0.85 / w.rate);
  }
  audio.melee(null);
  playerAvatar?.triggerAction('melee', w);
  W.pendingMelee = { t: (quick ? 0.4 : W.swingDur) * 0.35, w };
}
function applyMelee(w) {
  const mult = upgradeMult(save.upgrades[w.id]);
  const fwd = cameraDir(new THREE.Vector3(), 0);
  const fx = fwd.x,
    fz = fwd.z,
    fl = Math.hypot(fx, fz) || 1;
  // попадание в голову — по лучу (с учётом дистанции камеры в виде от 3-го лица)
  const camOrigin = camera.getWorldPosition(_v1);
  const camOff = isThirdPersonView() ? camOrigin.distanceTo(player.pos) : 0;
  ray.set(camOrigin, fwd);
  ray.far = w.range + 0.6 + camOff;
  const rh = ray.intersectObjects(zombieMeshes, false)[0];
  const cands = [];
  for (const z of G.zombies) {
    if (z.dead || z.spawnT > 0) continue;
    const dx = z.pos.x - player.pos.x,
      dz = z.pos.z - player.pos.z;
    const dist = Math.hypot(dx, dz) - z.radius;
    if (dist > w.range) continue;
    if (Math.abs(z.pos.y + z.height * 0.5 - player.pos.y) > 2.2) continue;
    const dot = (dx * fx + dz * fz) / (Math.hypot(dx, dz) * fl || 1);
    if (Math.acos(clamp(dot, -1, 1)) > w.arc / 2 + 0.15 && dist > 0.4) continue;
    cands.push({ z, dist });
  }
  cands.sort((a, b) => a.dist - b.dist);
  const maxT = { katana: 4, axe: 2, machete: 2, bat: 2, knife: 1, sledgehammer: 4, chainsaw: 3 }[w.id] || 1;
  let any = false;
  for (const c of cands.slice(0, maxT)) {
    const isHead =
      rh &&
      rh.object.userData.zombie === c.z &&
      (rh.object.userData.part === 'head' ||
        (rh.object.userData.part === 'auto' && rh.point.y - c.z.pos.y > c.z.height * 0.82));
    const point =
      rh && rh.object.userData.zombie === c.z
        ? rh.point
        : c.z.pos.clone().setY(c.z.pos.y + c.z.height * 0.65);
    hitZombie(c.z, w.dmg * mult, isHead ? 'head' : 'body', point, _v2.set(fx / fl, 0, fz / fl).clone(), w);
    any = true;
  }
  for (const b of world.barrels)
    if (b.alive && Math.hypot(b.x - player.pos.x, b.z - player.pos.z) < w.range + 0.4) {
      damageBarrel(b, w.dmg);
      any = true;
    }
  if (any) {
    audio.meleeHit(null, w.dmg > 100);
    G.shake(0.12);
  }
}

// Анимации ударов ближнего оружия — отдельная, реалистичная анимация для каждого
// вида со своя фаза: подготовка (wind-up, отведение), удар (k, пик в 0.35 —
// момент попадания), следование (follow-through, замедление и возврат).
// prep: 0→1→0 на [0, 0.35] (отведение → разгон), rec: 0→1→0 на [0.35, 1]
// (продолжение → возврат). Возвращает смещения/повороты, суммируемые к позе.
function meleeSwingAnim(w, t, k) {
  const prep = t < 0.35 ? Math.sin((t / 0.35) * Math.PI) : 0;
  const rec = t > 0.35 ? Math.sin(((t - 0.35) / 0.65) * Math.PI) : 0;
  // финальная дельта = отведение (в противоположную сторону) + удар + следование
  const mix = (strike, cock = 0.7, follow = 0.35) => ({
    px: -strike.px * prep * cock + strike.px * k - strike.px * rec * follow,
    py: -strike.py * prep * cock + strike.py * k - strike.py * rec * follow,
    pz: -strike.pz * prep * cock + strike.pz * k - strike.pz * rec * follow,
    rx: -strike.rx * prep * cock + strike.rx * k - strike.rx * rec * follow,
    ry: -strike.ry * prep * cock + strike.ry * k - strike.ry * rec * follow,
    rz: -strike.rz * prep * cock + strike.rz * k - strike.rz * rec * follow,
  });
  switch (w.id) {
    case 'knife': {
      // тычок: отведение назад, резкий выпад вперёд, возврат
      const s = { pz: -0.3, px: -0.07, rx: -0.32 };
      return mix(s, 0.6, 0.3);
    }
    case 'bat': {
      // широкий горизонтальный замах битой: отведение назад, пролёт через цель
      const s = { px: -0.48, ry: 1.5, rz: 0.95, rx: -0.3, py: -0.04 };
      return mix(s, 0.8, 0.5);
    }
    case 'machete': {
      // диагональный рубящий удар: отведение вверх-назад, рубящий пролёт
      const s = { px: -0.42, ry: 1.0, rz: 1.15, rx: -0.5, py: -0.06 };
      return mix(s, 0.8, 0.45);
    }
    case 'axe': {
      // рубящий удар сверху вниз: подъём топора вверх, мощный удар вниз
      const s = { rx: 0.95, pz: -0.26, ry: 0.4, rz: 0.3, py: -0.08 };
      return mix(s, 0.85, 0.4);
    }
    case 'katana': {
      // быстрый резкий удар саблей: краткое отведение, пролёт-рубка
      const s = { px: -0.4, ry: 1.6, rz: 0.75, rx: -0.35, py: -0.04 };
      return mix(s, 0.7, 0.4);
    }
    case 'sledgehammer': {
      // мощный удар сверху кувалдой: медленный подъём, тяжёлый удар вниз
      const s = { rx: 1.05, pz: -0.32, py: -0.12, ry: 0.3, rz: 0.3 };
      return mix(s, 0.9, 0.45);
    }
    case 'chainsaw': {
      // бросок вперёд с дрожащей вибрацией (бензопила): резкий выпад + вибрация
      const s = { pz: -0.34, rx: -0.45, px: -0.1 };
      const base = mix(s, 0.5, 0.3);
      // вибрация двигателя — независимо от фаз, дрожание по all осям
      base.ry = Math.sin(t * 32) * 0.07;
      base.rz = Math.sin(t * 27) * 0.05;
      return base;
    }
    default: {
      // snowball и прочие — бросок: отведение назад, бросок вперёд
      const s = { pz: -0.32, px: -0.15, rx: -0.45 };
      return mix(s, 0.7, 0.3);
    }
  }
}
G.meleeSwingAnim = meleeSwingAnim;

// Анимации просмотра оружия (кнопка I) — своя анимация для КАЖДОго оружия.
// u — прогресс 0→1. ВОЗВРАЩАЕТ позу {px,py,pz,rx,ry,rz}.
// ВАЖНО: все движения — плавные ОДНOKРАТНЫЕ дуги (Math.sin(u*PI)) и медленные
// непрерывные повороты в одну сторону, без мультицикленного синуса. Так
// получается вдумчивое, реалистичное examinedщение, а не дерганое «влево-вправо».
const _a = (u) => Math.sin(u * Math.PI); // одна плавная дуга 0→1→0
const _ab = (u, lo, hi) => {
  const t = clamp((u - lo) / (hi - lo), 0, 1);
  return Math.sin(t * Math.PI);
}; // дуга на отрезке
const _turn = (u, amp) => _a(u) * amp; // медленный поворот-показ
function inspectAnim(w, u) {
  const id = w.id;
  const e = u < 0.1 ? u / 0.1 : u > 0.9 ? (1 - u) / 0.1 : 1; // мягкий вход-выход
  const C = { x: 0.22, y: -0.2, z: -0.42 }; // центровая поза осмотра
  const set = (x, y, z, rx, ry, rz) => ({ px: x, py: y, pz: z, rx, ry, rz });
  switch (id) {
    // ===== БЛИЖНИЙ БОЙ =====
    case 'knife': // медленный флип — показ обеих сторон клинка
      return set(C.x, C.y - 0.02 * _a(u), C.z, 0.15 + _turn(u, 0.6), _turn(u, 0.9), _turn(u, 0.4) * e);
    case 'bat': // медленный горизонтальный поворот, показ биты
      return set(C.x + 0.03 * _a(u), C.y, C.z + 0.04, -0.15 * e, _turn(u, 1.4), _turn(u, 0.5) * e);
    case 'machete': // медленная диагональная рубка-показ
      return set(C.x, C.y - 0.04 * _a(u), C.z - 0.03, 0.2 + _turn(u, 0.5), _turn(u, 1.2), _turn(u, 0.7) * e);
    case 'axe': // медленный поворот топора: то обозначить головку, то ручку
      return set(
        C.x + 0.04 * _a(u),
        C.y - 0.05 * _a(u),
        C.z,
        _turn(u, 0.8),
        _turn(u, 1.3),
        _turn(u, 0.6) * e,
      );
    case 'katana': // достаётся, поднимается вверх и плавно возвращается (плавный выброс)
      return set(
        C.x,
        C.y - 0.16 * _ab(u, 0.15, 0.6),
        C.z - 0.02,
        0.1 + _turn(u, 0.4),
        _turn(u, 1.0),
        _turn(u, 0.5) * e,
      );
    case 'sledgehammer': // медленный подъём и опускание кувалды через плечо
      return set(
        C.x - 0.04,
        C.y - 0.1 * _a(u),
        C.z + 0.04,
        0.2 + _turn(u, 0.7),
        _turn(u, 0.6),
        _turn(u, 0.4) * e,
      );
    case 'chainsaw': // медленный наклон, показ полотна, лёгкое дрожание
      return set(C.x, C.y - 0.03, C.z - 0.05, 0.3 + _turn(u, 0.4), 0.15 * e, _turn(u, 0.5) * e);
    case 'snowball': // медленный подкид-ловля
      return set(C.x, C.y - 0.14 * _ab(u, 0.2, 0.7), C.z, 0.1 * e, _turn(u, 0.7), 0.1 * e);
    // ===== ПИСТОЛЕТЫ =====
    case 'glock': // медленный флип в руке
      return set(C.x, C.y, C.z + 0.04, 0.1 + _turn(u, 0.7), _turn(u, 1.0), _turn(u, 0.4) * e);
    case 'deagle': // медленный поворот двухуровневый
      return set(C.x - 0.03, C.y + 0.02, C.z + 0.03, 0.2 + _turn(u, 0.6), _turn(u, 1.2), _turn(u, 0.5) * e);
    case 'revolver': // медленное непрерывное вращение (скручивая, один оборот)
      return set(C.x, C.y - 0.02, C.z + 0.05, 0.05, u * Math.PI * 2 * e, 0);
    case 'm9': // медленный флип Беретты
      return set(C.x + 0.02, C.y, C.z + 0.04, 0.15 + _turn(u, 0.6), _turn(u, 1.1), _turn(u, 0.45) * e);
    case 'm1911': // медленный классический флип
      return set(C.x - 0.02, C.y + 0.02, C.z + 0.04, 0.2 + _turn(u, 0.6), _turn(u, 1.1), _turn(u, 0.45) * e);
    case 'cz75': // медленный поворот CZ
      return set(C.x, C.y - 0.02, C.z + 0.04, 0.1 + _turn(u, 0.65), _turn(u, 1.3), _turn(u, 0.5) * e);
    // ===== СУМОЧНОЕ =====
    case 'uzi': // медленный флип-поворот УЗИ
      return set(C.x + 0.02, C.y, C.z, 0.15 + _turn(u, 0.6), _turn(u, 1.1), _turn(u, 0.45) * e);
    case 'mp5': // медленный поворот MP5
      return set(C.x - 0.02, C.y, C.z - 0.02, 0.2 + _turn(u, 0.5), _turn(u, 1.0), _turn(u, 0.4) * e);
    case 'p90': // характерный медленный поворот P90
      return set(C.x, C.y - 0.03, C.z, 0.3 * e + _turn(u, 0.4), _turn(u, 0.9), _turn(u, 0.6) * e);
    case 'vector': // медленный угловой поворот Vector
      return set(C.x + 0.02, C.y, C.z - 0.02, 0.2 + _turn(u, 0.5), _turn(u, 1.0), _turn(u, 0.5) * e);
    case 'mp7': // медленный флип MP7
      return set(C.x, C.y, C.z, 0.15 + _turn(u, 0.6), _turn(u, 1.1), _turn(u, 0.45) * e);
    // ===== ВИНТОВКИ-ПУЛЬГИ =====
    case 'ak47': // медленный флип-поворот АК
      return set(C.x - 0.03, C.y, C.z - 0.03, 0.2 + _turn(u, 0.55), _turn(u, 1.0), _turn(u, 0.45) * e);
    case 'm4a1': // медленный поворот M4A1
      return set(C.x - 0.02, C.y, C.z - 0.04, 0.25 * e + _turn(u, 0.45), _turn(u, 0.9), _turn(u, 0.4) * e);
    case 'm16': // медленный флип M16
      return set(C.x, C.y, C.z - 0.03, 0.2 + _turn(u, 0.55), _turn(u, 1.0), _turn(u, 0.45) * e);
    case 'sks': // медленный подъём и показ SKS
      return set(
        C.x - 0.02,
        C.y - 0.08 * _a(u),
        C.z - 0.05,
        0.3 * e + _turn(u, 0.4),
        _turn(u, 0.8),
        _turn(u, 0.35) * e,
      );
    case 'mosin': // медленный подъём классической Мосина
      return set(
        C.x - 0.02,
        C.y - 0.1 * _a(u),
        C.z - 0.06,
        0.35 * e + _turn(u, 0.4),
        _turn(u, 0.7),
        _turn(u, 0.35) * e,
      );
    case 'dragunov': // медленный подъём SVD, показ оптики
      return set(
        C.x - 0.03,
        C.y - 0.08 * _a(u),
        C.z - 0.04,
        0.3 * e + _turn(u, 0.45),
        _turn(u, 0.8),
        _turn(u, 0.4) * e,
      );
    case 'awp': // медленное прицеливание-позирование
      return set(
        C.x - 0.04,
        C.y - 0.04 * _a(u),
        C.z - 0.1,
        0.1 + _turn(u, 0.3),
        0.1 + _turn(u, 0.4),
        0.1 * e,
      );
    case 'scar': // медленный поворот SCAR-H
      return set(C.x - 0.02, C.y, C.z - 0.03, 0.25 * e + _turn(u, 0.45), _turn(u, 0.9), _turn(u, 0.4) * e);
    case 'barrett': // крупный медленный подъём и показ Barrett
      return set(
        C.x - 0.05,
        C.y - 0.1 * _a(u),
        C.z - 0.08,
        0.35 * e + _turn(u, 0.4),
        _turn(u, 0.7),
        _turn(u, 0.35) * e,
      );
    // ===== ГРАНАТОМЁТЫ / ОГНЕМЁТЫ =====
    case 'rpg': // медленный взвод на плечо
      return set(C.x - 0.04, C.y - 0.02, C.z - 0.05, 0.3 + _turn(u, 0.45), _turn(u, 0.8), _turn(u, 0.35) * e);
    case 'm32': // медленное вращение M32
      return set(
        C.x - 0.03,
        C.y - 0.08 * _a(u),
        C.z - 0.04,
        0.2 + _turn(u, 0.45),
        _turn(u, 1.0),
        _turn(u, 0.45) * e,
      );
    case 'flamethrower': // медленный наклон, показ огнемёта
      return set(C.x - 0.03, C.y - 0.02, C.z - 0.02, 0.4 + _turn(u, 0.35), _turn(u, 0.8), _turn(u, 0.4) * e);
    // ===== ТЯЖЁЛЫЕ =====
    case 'm60': // медленный поворот M60
      return set(C.x - 0.03, C.y, C.z - 0.04, 0.25 * e + _turn(u, 0.45), _turn(u, 0.9), _turn(u, 0.4) * e);
    case 'm2': // крупный медленный подъём M2
      return set(
        C.x - 0.05,
        C.y - 0.1 * _a(u),
        C.z - 0.06,
        0.35 * e + _turn(u, 0.4),
        _turn(u, 0.7),
        _turn(u, 0.35) * e,
      );
    case 'minigun': // медленное непрерывное вращение (бункер медленно вертится)
      return set(C.x, C.y - 0.03, C.z - 0.02, 0.2 + _turn(u, 0.3), u * Math.PI * 2 * e, _turn(u, 0.3) * e);
    // ===== ДВУСТВОЛКИ =====
    case 'pump': // медленный отжим ледобара (один плавный ход)
      return set(C.x, C.y + 0.05 * _a(u), C.z - 0.04, 0.2 + 0.3 * _a(u), _turn(u, 0.6), _turn(u, 0.3) * e);
    case 'dbarrel': // медленный разлом двухстволки
      return set(C.x, C.y + 0.02, C.z + 0.02, 0.4 - 0.4 * _a(u), _turn(u, 0.8), _turn(u, 0.4) * e);
    case 'aa12': // медленный поворот AA-12
      return set(C.x - 0.02, C.y, C.z - 0.02, 0.2 + _turn(u, 0.5), _turn(u, 1.0), _turn(u, 0.45) * e);
    case 'spas12': // медленный отжим SPAS-12 с наклоном
      return set(
        C.x + 0.03,
        C.y + 0.05 * _a(u),
        C.z - 0.02,
        0.15 + 0.3 * _a(u),
        _turn(u, 0.5),
        _turn(u, 0.5) * e,
      );
    case 'saiga12': // медленный отжим Сайги
      return set(C.x, C.y + 0.04 * _a(u), C.z - 0.03, 0.2 + 0.25 * _a(u), _turn(u, 0.7), _turn(u, 0.35) * e);
    case 'm1014': // медленный поворот Benelli с показом ствола
      return set(
        C.x - 0.03,
        C.y - 0.03 * _a(u),
        C.z - 0.06,
        0.3 * e + _turn(u, 0.4),
        _turn(u, 0.9),
        _turn(u, 0.45) * e,
      );
    default: // запас — медленный поворот
      return set(C.x, C.y, C.z, 0.1 * e, _turn(u, 0.9), _turn(u, 0.35) * e);
  }
}
G.inspectAnim = inspectAnim;

// ======================= СНАРЯДЫ И ВЗРЫВЫ =======================
const rocketGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.5, 8);
rocketGeo.rotateX(Math.PI / 2);
const rocketMat = new THREE.MeshStandardMaterial({ color: 0x5d6b3a });
const grenadeGeo = new THREE.SphereGeometry(0.1, 10, 8);
const grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: 0.6 });
const acidGeo = new THREE.SphereGeometry(0.16, 8, 6);
const acidMat = new THREE.MeshBasicMaterial({ color: 0x88ff22 });

function spawnRocket(pos, dir, dmg, w) {
  const m = new THREE.Mesh(rocketGeo, rocketMat);
  m.position.copy(pos);
  m.lookAt(pos.clone().add(dir));
  scene.add(m);
  G.projectiles.push({
    type: 'rocket',
    mesh: m,
    vel: dir.clone().multiplyScalar(42),
    life: 5,
    dmg,
    radius: w.radius,
    w,
  });
}
function throwGrenade() {
  if (save.supplies.grenades <= 0) {
    hud.notify('Нет гранат! Купите в магазине', '#f66');
    return;
  }
  save.supplies.grenades--;
  const tp = isThirdPersonView();
  let startPos, d;
  if (tp) {
    startPos = muzzleWorld(new THREE.Vector3());
    startPos.y = Math.max(startPos.y, player.feet + 1.25);
    const target = aimTargetPoint(55, 0);
    d = target.sub(startPos).normalize();
  } else {
    d = cameraDir(new THREE.Vector3(), 0);
    startPos = camera.getWorldPosition(new THREE.Vector3()).addScaledVector(d, 0.6);
  }
  const m = cloneGrenadeModel(0.2, true);
  m.position.copy(startPos);
  scene.add(m);
  const vel = d.multiplyScalar(17);
  vel.y += 4;
  vel.add(_v1.set(player.vel.x, 0, player.vel.z).multiplyScalar(0.5));
  G.projectiles.push({
    type: 'grenade',
    mesh: m,
    vel,
    life: 2.3,
    dmg: 260 * mods.mul('grenadeDamage'),
    radius: 6.5,
  });
  bus.emit(EVENTS.GRENADE, {});
  playerAvatar?.triggerAction('throw');
  audio.grenadeThrow();
}
G.spawnAcid = (from, vel, dmg) => {
  const m = new THREE.Mesh(acidGeo, acidMat);
  m.position.copy(from);
  scene.add(m);
  G.projectiles.push({ type: 'acid', mesh: m, vel, life: 4, dmg });
};
const snowballGeo = new THREE.SphereGeometry(0.09, 12, 10);
const snowballMat = new THREE.MeshStandardMaterial({
  color: 0xf4f8ff,
  roughness: 0.9,
  emissive: 0x223344,
  emissiveIntensity: 0.15,
});
function throwSnowball(w) {
  const st = W.inv[w.id];
  if (!st) return;
  if (G.infiniteAmmo) {
    st.mag = w.mag || 1;
    st.reserve = w.reserve || 0;
  } else {
    if (st.mag <= 0) return;
    st.mag--;
  }
  W.cd = 1 / w.rate;
  W.kick = Math.min(1, W.kick + 0.08);
  const tp = isThirdPersonView();
  let origin, d;
  if (tp) {
    origin = muzzleWorld(new THREE.Vector3());
    d = aimTargetPoint(50, 0.02).sub(origin).normalize();
  } else {
    d = cameraDir(new THREE.Vector3(), 0.02);
    origin = camera.getWorldPosition(_v1).clone().addScaledVector(d, 0.5);
  }
  const m = new THREE.Mesh(snowballGeo, snowballMat);
  m.position.copy(origin);
  scene.add(m);
  const vel = d.multiplyScalar(14);
  vel.y += 2.5;
  vel.add(_v1.set(player.vel.x, 0, player.vel.z).multiplyScalar(0.4));
  G.projectiles.push({
    type: 'snowball',
    mesh: m,
    vel,
    life: 2.5,
    dmg: w.dmg * upgradeMult(save.upgrades[w.id]),
    w,
  });
  playerAvatar?.triggerAction('throw', w);
  audio.shot(w.sound, null);
  if (!G.infiniteAmmo && st.mag <= 0 && st.reserve > 0)
    setTimeout(() => {
      if (W.def === w && W.inv[w.id].mag <= 0) startReload();
    }, 300);
}

function pointInCollider(p) {
  for (const c of world.near(p.x, p.z)) {
    if (c.dead) continue;
    if (p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ && p.y < c.h) return c;
  }
  return null;
}

function updateProjectiles(dt) {
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const pr = G.projectiles[i];
    const m = pr.mesh;
    pr.life -= dt;
    const prev = m.position.clone();
    let boom = pr.life <= 0;
    if (pr.type === 'rocket') {
      m.position.addScaledVector(pr.vel, dt);
      effects.fire(m.position, _v1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), 0.15);
      if (Math.random() < 0.7) effects.smoke(m.position, 1);
      if (
        m.position.y < 0.1 ||
        pointInCollider(m.position) ||
        Math.abs(m.position.x) > HALF ||
        Math.abs(m.position.z) > HALF
      )
        boom = true;
      for (const z of G.zombies) {
        if (z.dead) continue;
        if (
          Math.hypot(z.pos.x - m.position.x, z.pos.z - m.position.z) < z.radius + 0.3 &&
          m.position.y > z.pos.y &&
          m.position.y < z.pos.y + z.height
        ) {
          boom = true;
          break;
        }
      }
      if (boom) explode(m.position.clone(), pr.radius, pr.dmg, { weapon: pr.w, playerDmg: 35 });
    } else if (pr.type === 'grenade') {
      pr.vel.y -= 20 * dt;
      m.position.addScaledVector(pr.vel, dt);
      if (m.position.y < 0.1) {
        m.position.y = 0.1;
        if (Math.abs(pr.vel.y) > 1.5) audio.bounce(m.position);
        pr.vel.y *= -0.45;
        pr.vel.x *= 0.7;
        pr.vel.z *= 0.7;
      }
      const c = pointInCollider(m.position);
      if (c) {
        // отскок от стенки
        const fromX = prev.x <= c.minX || prev.x >= c.maxX;
        if (prev.y >= c.h) {
          m.position.y = c.h + 0.1;
          pr.vel.y *= -0.4;
          pr.vel.x *= 0.7;
          pr.vel.z *= 0.7;
        } else {
          m.position.copy(prev);
          if (fromX) pr.vel.x *= -0.5;
          else pr.vel.z *= -0.5;
        }
        audio.bounce(m.position);
      }
      m.rotation.x += dt * 8;
      m.rotation.z += dt * 4.5;
      if (pr.life < 0.6 && Math.random() < 0.5)
        effects.glow.emit(m.position.x, m.position.y + 0.1, m.position.z, 0, 1, 0, 0.15, 0.05, 0xff2222, 0);
      if (boom)
        explode(m.position.clone(), pr.radius, pr.dmg, { weapon: { name: 'Граната' }, playerDmg: 50 });
    } else if (pr.type === 'acid') {
      pr.vel.y -= 9.8 * dt;
      m.position.addScaledVector(pr.vel, dt);
      effects.acid(m.position, 0.5);
      const dp = m.position.distanceTo(_v1.set(player.pos.x, player.pos.y - 0.5, player.pos.z));
      if (dp < 0.9) {
        G.damagePlayer(pr.dmg, m.position);
        boom = true;
      } else if (m.position.y < 0.05 || pointInCollider(m.position)) {
        boom = true;
        const fy = floorAt(m.position.x, m.position.z);
        G.hazards.push({ pos: m.position.clone().setY(fy), radius: 1.6, dps: 9 * G.diff.zDmg, life: 4 });
        effects.addCloud(m.position.clone().setY(fy), 1.4, 4, 0x88ff22);
      }
      if (boom) {
        effects.acid(m.position, 8);
        audio.splat(m.position, 0.4);
      }
    } else if (pr.type === 'snowball') {
      pr.vel.y -= 14 * dt;
      m.position.addScaledVector(pr.vel, dt);
      m.rotation.x += dt * 6;
      m.rotation.z += dt * 4;
      // попадание в зомби
      for (const z of G.zombies) {
        if (z.dead || z.spawnT > 0) continue;
        _v2.set(z.pos.x - m.position.x, z.pos.y + z.height * 0.5 - m.position.y, z.pos.z - m.position.z);
        if (_v2.length() < z.radius + 0.15) {
          const dir = _v2.clone().normalize();
          z.damage(pr.dmg, G, {
            part: 'body',
            headMult: pr.w?.headMult,
            dir,
            knock: pr.w?.knock ?? 0.4,
            weapon: pr.w,
          });
          effects.snowBurst(m.position.clone());
          audio.splat(m.position, 0.5);
          boom = true;
          break;
        }
      }
      if (
        m.position.y < 0.1 ||
        pointInCollider(m.position) ||
        Math.abs(m.position.x) > HALF ||
        Math.abs(m.position.z) > HALF
      ) {
        effects.snowBurst(m.position.clone());
        audio.splat(m.position, 0.3);
        boom = true;
      }
    }
    if (boom) {
      scene.remove(m);
      G.projectiles.splice(i, 1);
    }
  }
}

function explode(pos, radius, dmg, opts = {}) {
  effects.explosion(pos, radius);
  if (opts.color)
    for (let i = 0; i < effects.n(30); i++)
      effects.glow.emit(
        pos.x,
        pos.y,
        pos.z,
        (Math.random() - 0.5) * 12,
        Math.random() * 8,
        (Math.random() - 0.5) * 12,
        0.6,
        0.25,
        opts.color,
        4,
        2,
      );
  audio.explosion(pos, radius > 6 ? 1.2 : 0.9);
  const pd = player.pos.distanceTo(pos);
  G.shake(clamp(1.2 - pd / (radius * 3), 0, 0.9));
  const w = opts.weapon || { name: 'Взрыв' };
  for (const z of G.zombies) {
    if (z.dead || z.spawnT > 0) continue;
    const d = Math.hypot(z.pos.x - pos.x, z.pos.z - pos.z) - z.radius;
    if (d > radius) continue;
    const k = 1 - clamp(d / radius, 0, 1) * 0.7;
    const dir = _v1
      .set(z.pos.x - pos.x, 0, z.pos.z - pos.z)
      .normalize()
      .clone();
    if (opts.source === 'zombie')
      z.damage(dmg * k, G, {
        explosive: true,
        dir,
        knock: 6,
        weapon: { name: 'Взрыв зомби' },
        noReward: false,
      });
    else {
      const killed = z.damage(dmg * k, G, { explosive: true, dir, knock: 6, weapon: w });
      if (!killed) hud.hitmarker(false);
    }
  }
  for (const b of world.barrels) {
    if (!b.alive) continue;
    if (Math.hypot(b.x - pos.x, b.z - pos.z) < radius)
      setTimeout(() => damageBarrel(b, 999), 120 + Math.random() * 150);
  }
  if (pd < radius + 0.5 && !G.playerDead) {
    const k = 1 - clamp(pd / (radius + 0.5), 0, 1);
    const selfK = opts.source === 'zombie' ? 1 : mods.mul('explosionSelfDamage');
    G.damagePlayer((opts.playerDmg ?? dmg * 0.3) * k * selfK, pos, false, 6 * k);
  }
}
G.explode = explode;

function damageBarrel(b, dmg) {
  if (!b.alive) return;
  b.hp -= dmg;
  if (b.hp <= 0) {
    b.alive = false;
    bus.emit(EVENTS.BARREL, { pos: { x: b.x, z: b.z } });
    world.group.remove(b.group);
    b.collider.dead = true;
    const idx = world.rayMeshes.indexOf(b.mesh);
    if (idx >= 0) world.rayMeshes.splice(idx, 1);
    world.markGrid();
    flow.cell = -1;
    explode(new THREE.Vector3(b.x, 0.8, b.z), 6.5, 280, {
      weapon: { name: 'Взрывная бочка' },
      playerDmg: 55,
    });
  }
}

// ======================= ИГРОК: УРОН =======================
G.damagePlayer = (amount, srcPos, silent = false, knock = 0) => {
  if (G.playerDead || !G.inGame || amount <= 0) return;
  let a = amount * mods.mul('damageTaken', { srcPos, silent });
  if (a <= 0) return;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, a * 0.6);
    player.armor -= absorbed;
    a -= absorbed;
  }
  player.hp -= a;
  G.stats.damageTaken += a;
  hud.dmgFlash = Math.min(0.9, hud.dmgFlash + (silent ? 0.02 : 0.25 + a / 60));
  if (!silent) {
    if (player.hurtSoundCd <= 0) {
      audio.playerHurt();
      player.hurtSoundCd = 0.3;
    }
    G.shake(0.12 + a / 100);
    if (srcPos) {
      const dx = srcPos.x - player.pos.x,
        dz = srcPos.z - player.pos.z;
      const fx = -Math.sin(player.yaw),
        fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw),
        rz = -Math.sin(player.yaw);
      hud.damageDir(Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz));
      if (knock) {
        const l = Math.hypot(dx, dz) || 1;
        player.vel.x -= (dx / l) * knock;
        player.vel.z -= (dz / l) * knock;
        player.vel.y += knock * 0.3;
        player.onGround = false;
      }
    }
  } else if (player.hurtSoundCd <= 0) {
    player.hurtSoundCd = 1.2;
    audio.playerHurt();
  }
  if (player.hp <= 0) {
    // навыки («Последний рубеж») могут отменить смертельный удар
    const lethal = { amount: a, cancel: false };
    bus.emit('x:lethal', lethal);
    if (lethal.cancel) player.hp = 1;
  }
  bus.emit(EVENTS.PLAYER_DAMAGED, { amount: a, hp: player.hp, silent, src: srcPos || null });
  if (player.hp <= 0) killPlayer();
};

function killPlayer() {
  player.hp = 0;
  G.playerDead = true;
  G.state = 'dead';
  G.deadT = 0;
  audio.stopAllLoops();
  audio.roar(player.pos);
  hud.center('ВЫ ПОГИБЛИ', `Волна ${G.wave}`);
  bus.emit(EVENTS.PLAYER_DEATH, { wave: G.wave });
}

// ======================= ВОЛНЫ =======================
const waveState = { toSpawn: 0, spawnT: 0, intermission: 0, active: false, bossPending: false, bossT: 0 };
G.waveState = waveState;
function startWave(n) {
  G.wave = n;
  const boss = n % 5 === 0;
  const overlord = n % 20 === 0;
  waveState.bossType = overlord ? 'overlord' : 'boss';
  let count = Math.round((5 + n * 3 + n * n * 0.12) * G.diff.count * mods.mul('zombieCount', { wave: n }));
  if (boss) count = Math.round(count * 0.6);
  waveState.toSpawn = count;
  waveState.spawnT = 1.5;
  waveState.active = true;
  waveState.intermission = 0;
  waveState.bossPending = boss;
  waveState.bossT = 4;
  waveState.total = count + (boss ? 1 : 0);
  $('intermission').classList.add('hidden');
  hud.center(`ВОЛНА ${n}`, overlord ? 'Идёт Циклоп-Повелитель' : boss ? 'Приближается босс' : 'Они идут…');
  if (overlord) waveState.bossT = 6;
  audio.waveStart();
  audio.music?.play(boss ? 'boss' : 'game');
  bus.emit(EVENTS.WAVE_START, { n, boss, overlord, count: waveState.total });
}
function endWave() {
  waveState.active = false;
  waveState.intermission = Math.max(3, 25 * mods.mul('intermission'));
  const bonus = Math.round((200 + G.wave * 120) * G.diff.money);
  addMoney(bonus);
  G.stats.waves = G.wave;
  hud.center('ВОЛНА ПРОЙДЕНА', `Бонус +$${bonus}`);
  audio.waveClear();
  audio.music?.play('game');
  if (G.wave > save.best.wave) save.best.wave = G.wave;
  persist();
  $('bossBar').classList.add('hidden');
  bus.emit(EVENTS.WAVE_END, { n: G.wave });
}
// Полоса здоровья босса: имя, фаза, цвет (Повелитель — фиолетовая)
function showBossBar(b) {
  const bar = $('bossBar');
  if (!bar) return;
  bar.classList.remove('hidden', 'enraged');
  bar.classList.toggle('overlord', !!b.def.overlord);
  const nm = bar.querySelector('.boss-name');
  if (nm) nm.textContent = b.def.name.toUpperCase();
  const ph = $('bossPhase');
  if (ph) ph.textContent = b.def.overlord ? 'ФАЗА I' : `ВОЛНА ${G.wave}`;
}
G.onBossEnrage = () => {
  $('bossBar')?.classList.add('enraged');
  const ph = $('bossPhase');
  if (ph) ph.textContent = 'ФАЗА II · ЯРОСТЬ';
};
// Призыв орды боссом: зомби вылезают из-под земли вокруг него
G.summonZombies = (center, types) => {
  const alive = G.zombies.filter((z) => !z.dead).length;
  const room = Math.max(0, settings.maxZombies + 6 - alive);
  for (let i = 0; i < Math.min(room, types.length); i++) {
    const a = (i / types.length) * Math.PI * 2 + Math.random() * 0.5;
    const pos = new THREE.Vector3(center.x + Math.cos(a) * 3.5, 0, center.z + Math.sin(a) * 3.5);
    pos.y = floorAt(pos.x, pos.z);
    const hit = pointInCollider(_v2.set(pos.x, pos.y + 0.5, pos.z));
    if (hit && !hit.terrain) pos.copy(center);
    if (Math.abs(pos.y - center.y) > 0.8) pos.copy(center);
    const z = new Zombie(types[i], pos, G);
    G.zombies.push(z);
    effects.smoke(pos.clone(), 4);
  }
};
function spawnZombie(type) {
  const pts = world.spawnPoints;
  let best = null;
  // большая карта: появляются на расстоянии 24–60 м от игрока (не прямо перед носом и не на другом конце города)
  _v1.set(player.pos.x, 0, player.pos.z);
  let bestScore = Infinity;
  for (let i = 0; i < 40; i++) {
    const p = pts[Math.floor(Math.random() * pts.length)];
    const d = p.distanceTo(_v1);
    if (d > 24 && d < 60) {
      best = p;
      break;
    }
    const score = d < 24 ? 1000 - d : d;
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  const pos = best.clone();
  pos.x += (Math.random() - 0.5) * 2;
  pos.z += (Math.random() - 0.5) * 2;
  const z = new Zombie(type, pos, G);
  G.zombies.push(z);
  return z;
}
function updateWaves(dt) {
  if (waveState.active) {
    const alive = G.zombies.filter((z) => !z.dead).length;
    if (waveState.toSpawn > 0 && alive < settings.maxZombies) {
      waveState.spawnT -= dt;
      if (waveState.spawnT <= 0) {
        waveState.spawnT = Math.max(0.25, 1.3 - G.wave * 0.06) * (0.6 + Math.random() * 0.8);
        spawnZombie(pickZombieType(G.wave));
        waveState.toSpawn--;
      }
    }
    if (waveState.bossPending) {
      waveState.bossT -= dt;
      if (waveState.bossT <= 0) {
        waveState.bossPending = false;
        const bt = waveState.bossType || 'boss';
        const b = spawnZombie(bt);
        G.boss = b;
        audio.roar(b.pos);
        if (bt === 'overlord') {
          audio.roar(b.pos);
          G.shake(0.9);
        }
        hud.notify(
          bt === 'overlord' ? 'ЦИКЛОП-ПОВЕЛИТЕЛЬ ПРОБУДИЛСЯ' : 'МУТАНТ-ТИТАН ПОЯВИЛСЯ',
          bt === 'overlord' ? '#d9b8ff' : '#ff6a5c',
        );
        showBossBar(b);
      }
    }
    if (waveState.toSpawn <= 0 && !waveState.bossPending && alive === 0) endWave();
  } else if (waveState.intermission > 0) {
    waveState.intermission -= dt;
    const el = $('intermission');
    el.classList.remove('hidden');
    if (isTouchMode()) {
      el.innerHTML = `<div class="t">Следующая волна (${G.wave + 1}) через ${Math.ceil(waveState.intermission)} с</div>
        <div class="inter-actions"><button type="button" class="inter-btn" data-inter="shop">Оружие</button><button type="button" class="inter-btn" data-inter="wardrobe">Одежда</button><button type="button" class="inter-btn alt" data-inter="skip">В бой</button></div>`;
    } else {
      el.innerHTML = `<div class="t">Следующая волна (${G.wave + 1}) через ${Math.ceil(waveState.intermission)} с</div>
        <div class="k"><kbd>B</kbd> Оружейная &nbsp;&nbsp; <kbd>O</kbd> Магазин одежды &nbsp;&nbsp; <kbd>Enter</kbd> Начать сейчас</div>`;
    }
    if (waveState.intermission <= 0) startWave(G.wave + 1);
  }
}

function addMoney(v) {
  if (v > 0) v *= mods.mul('moneyGain');
  v = Math.round(v);
  if (!v) return;
  save.money += v;
  G.stats.money += v;
  hud.moneyPopup(v);
  bus.emit(EVENTS.MONEY, { amount: v });
}
G.addMoney = addMoney;

G.onZombieKilled = (z, opts) => {
  if (!G.inGame) return;
  const head = opts.part === 'head';
  if (!opts.self) {
    G.stats.kills++;
    if (head) G.stats.headshots++;
    save.totalKills++;
    const score = Math.round(z.def.score * (head ? 1.5 : 1) * (1 + G.wave * 0.05));
    G.stats.score += score;
    addMoney(z.def.reward * G.diff.money * (head ? 1.5 : 1));
    hud.kill(opts.weapon?.name || 'Огонь', z.def.name, head);
    const wpn = opts.weapon || null;
    bus.emit(EVENTS.KILL, {
      zombie: z,
      type: z.type,
      head,
      weapon: wpn,
      boss: !!z.def.boss,
      overlord: !!z.def.overlord,
      explosive: !!opts.explosive,
      fire: !!opts.fire,
      melee: wpn?.cat === 'melee' && !opts.explosive && !opts.fire,
      turret: !!opts.turret,
      distance: Math.hypot(z.pos.x - player.pos.x, z.pos.z - player.pos.z),
      score,
      pos: z.pos.clone(),
    });
    // выпадение предметов
    const r = Math.random() / Math.max(0.1, mods.mul('dropChance'));
    if (z.def.boss) {
      for (let i = 0; i < 6; i++) dropPickup(['money', 'ammo', 'health'][i % 3], z.pos, 2);
      if (z.def.overlord)
        for (let i = 0; i < 8; i++) dropPickup(['money', 'armor', 'grenade', 'health'][i % 4], z.pos, 3);
      hud.center(
        z.def.overlord ? 'ПОВЕЛИТЕЛЬ ПОВЕРЖЕН!' : 'БОСС ПОВЕРЖЕН!',
        `+$${Math.round(z.def.reward * G.diff.money)}`,
      );
      $('bossBar').classList.add('hidden');
      G.boss = null;
    } else if (r < 0.12) dropPickup('ammo', z.pos);
    else if (r < 0.19) dropPickup('health', z.pos);
    else if (r < 0.36) dropPickup('money', z.pos);
    else if (r < 0.385) dropPickup('grenade', z.pos);
    else if (r < 0.395) dropPickup('armor', z.pos);
  }
};

function dropPickup(kind, pos, scatter = 0.3) {
  const m = buildPickup(kind);
  m.position.set(pos.x + (Math.random() - 0.5) * scatter, 0, pos.z + (Math.random() - 0.5) * scatter);
  scene.add(m);
  G.pickups.push({ mesh: m, kind, life: 45, t: Math.random() * 6 });
}
const PICKUP_NAMES = {
  ammo: 'патроны',
  health: 'аптечку (+30 HP)',
  money: 'деньги',
  grenade: 'гранату',
  armor: 'броню (+50)',
};
// можно ли сейчас подобрать предмет (null — можно, иначе причина)
function pickupBlock(kind) {
  if (kind === 'ammo') {
    for (const id of save.loadout) {
      const w = WEAPON_MAP[id];
      if (w && w.cat !== 'melee' && W.inv[id] && W.inv[id].reserve < w.reserve) return null;
    }
    return 'патроны полные';
  }
  if (kind === 'health') return player.hp < player.maxHp ? null : 'здоровье полное';
  if (kind === 'grenade') return save.supplies.grenades < 8 ? null : 'максимум гранат';
  if (kind === 'armor') return player.armor < 100 ? null : 'броня полная';
  return null;
}
function collectPickup(p) {
  if (p.kind === 'ammo') {
    for (const id of save.loadout) {
      const w = WEAPON_MAP[id];
      if (!w || w.cat === 'melee' || !W.inv[id]) continue;
      const st = W.inv[id];
      if (st.reserve < w.reserve) st.reserve = Math.min(w.reserve, st.reserve + Math.ceil(w.reserve * 0.3));
    }
    hud.notify('+ Боеприпасы', '#ffcc33');
    audio.pickup('ammo');
  } else if (p.kind === 'health') {
    player.hp = Math.min(player.maxHp, player.hp + 30 * mods.mul('healing'));
    hud.notify('+30 HP', '#66ff66');
    audio.pickup('health');
  } else if (p.kind === 'money') {
    const v = Math.round((40 + Math.random() * 80 + G.wave * 10) * G.diff.money);
    addMoney(v);
    hud.notify(`+$${v}`, '#ffcc33');
    audio.pickup('money');
  } else if (p.kind === 'grenade') {
    save.supplies.grenades++;
    hud.notify('+1 Граната', '#aaff66');
    audio.pickup('ammo');
  } else if (p.kind === 'armor') {
    player.armor = Math.min(100, player.armor + 50);
    hud.notify('+50 Броня', '#66aaff');
    audio.pickup('health');
  }
  bus.emit(EVENTS.PICKUP, { kind: p.kind });
}
const PICK_RANGE = 1.9;
let usePromptKey = '';
function setUsePrompt(html, dim) {
  const key = html + (dim ? '1' : '');
  if (key === usePromptKey) return;
  usePromptKey = key;
  const el = document.getElementById('usePrompt');
  if (!el) return;
  el.classList.toggle('hidden', !html);
  el.classList.toggle('dim', !!dim);
  el.innerHTML = html;
}
// На ПК — подбор клавишей E; на телефоне (сенсорный режим) — автоматический подбор при приближении!
const AUTO_PULL_RANGE = 3.2;
const AUTO_PICK_RANGE = 2.35;
function updatePickups(dt) {
  if (touchState.enabled) {
    let blockedNear = null,
      blockedDist = Infinity;
    for (let i = G.pickups.length - 1; i >= 0; i--) {
      const p = G.pickups[i];
      p.life -= dt;
      p.t += dt;
      const m = p.mesh;
      m.rotation.y += dt * 2;
      m.position.y = (p.fy ?? (p.fy = floorAt(m.position.x, m.position.z))) + 0.15 + Math.sin(p.t * 3) * 0.1;
      m.visible = p.life > 5 || Math.sin(p.t * 20) > 0;
      if (p.life <= 0) {
        scene.remove(m);
        G.pickups.splice(i, 1);
        continue;
      }
      if (player.feet - (p.fy || 0) > 1.8 || G.playerDead) continue;
      let dx = player.pos.x - m.position.x,
        dz = player.pos.z - m.position.z;
      let d = Math.hypot(dx, dz);
      if (d > AUTO_PULL_RANGE) continue;
      const block = pickupBlock(p.kind);
      if (!block) {
        if (d > 0.01 && d > AUTO_PICK_RANGE) {
          const pull = Math.min(d, 7.5 * dt);
          m.position.x += (dx / d) * pull;
          m.position.z += (dz / d) * pull;
          d -= pull;
        }
        if (d <= AUTO_PICK_RANGE) {
          collectPickup(p);
          haptic(12);
          scene.remove(m);
          G.pickups.splice(i, 1);
        }
      } else if (d < 1.65 && d < blockedDist) {
        blockedDist = d;
        blockedNear = block;
      }
    }
    setUsePrompt(blockedNear ? blockedNear[0].toUpperCase() + blockedNear.slice(1) : '', true);
    G.useRequested = false;
    return;
  }

  let best = null,
    bestScore = Infinity;
  const fwd = cameraDir(_v1, 0);
  const fl = Math.hypot(fwd.x, fwd.z) || 1;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i];
    p.life -= dt;
    p.t += dt;
    const m = p.mesh;
    m.rotation.y += dt * 2;
    m.position.y = (p.fy ?? (p.fy = floorAt(m.position.x, m.position.z))) + 0.15 + Math.sin(p.t * 3) * 0.1;
    m.visible = p.life > 5 || Math.sin(p.t * 20) > 0;
    if (p.life <= 0) {
      scene.remove(m);
      G.pickups.splice(i, 1);
      continue;
    }
    const dx = m.position.x - player.pos.x,
      dz = m.position.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > PICK_RANGE || player.feet > 1.8 || G.playerDead) continue;
    // предпочитаем предмет, на который смотрит игрок
    const facing = d > 0.01 ? (dx * fwd.x + dz * fwd.z) / (d * fl) : 1;
    const score = d - facing * 0.8;
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  if (best) {
    const block = pickupBlock(best.kind);
    if (G.useRequested && !block) {
      collectPickup(best);
      scene.remove(best.mesh);
      G.pickups.splice(G.pickups.indexOf(best), 1);
      setUsePrompt('');
    } else {
      if (G.useRequested && block) hud.notify(block[0].toUpperCase() + block.slice(1), '#f66');
      setUsePrompt(
        `<kbd>E</kbd>Подобрать ${PICKUP_NAMES[best.kind] || 'предмет'}${block ? ` — ${block}` : ''}`,
        !!block,
      );
    }
  } else setUsePrompt('');
  G.useRequested = false;
}

// ======================= ДВИЖЕНИЕ ИГРОКА =======================
function updatePlayer(dt) {
  const w = W.def;
  // обзор
  const zoomK = camera.fov / settings.fov;
  const sens = 0.0021 * settings.sensitivity * zoomK;
  player.yaw -= mouse.dx * sens;
  player.pitch -= mouse.dy * sens * (settings.invertY ? -1 : 1);
  W.swayX = lerp(W.swayX, clamp(mouse.dx * 0.002, -0.06, 0.06), Math.min(1, dt * 10));
  W.swayY = lerp(W.swayY, clamp(mouse.dy * 0.002, -0.06, 0.06), Math.min(1, dt * 10));
  mouse.dx = mouse.dy = 0;
  player.pitch = clamp(player.pitch, -1.55, 1.55);

  // ввод (клавиатура + виртуальный аналоговый стик на телефоне)
  const pad = G.pad;
  let ix = touchState.enabled ? touchState.moveX : 0;
  let iz = touchState.enabled ? touchState.moveZ : 0;
  if (pad.active) {
    ix += pad.mx;
    iz += pad.mz;
  }
  if (keys.has('KeyW')) iz -= 1;
  if (keys.has('KeyS')) iz += 1;
  if (keys.has('KeyA')) ix -= 1;
  if (keys.has('KeyD')) ix += 1;
  const inMag = Math.hypot(ix, iz);
  const moving = inMag > 0.08;
  const analogFactor = (touchState.enabled || pad.active) && !keys.size ? clamp(inMag, 0, 1) : moving ? 1 : 0;
  player.crouch =
    keys.has('ControlLeft') ||
    keys.has('KeyC') ||
    (touchState.enabled && touchState.crouchToggle) ||
    (pad.active && pad.crouch);
  const wantSprint =
    (keys.has('ShiftLeft') || (touchState.enabled && touchState.autoSprint) || (pad.active && pad.sprint)) &&
    iz < -0.35 &&
    !player.crouch &&
    W.ads < 0.3;
  const sprint = wantSprint && player.stamina > 1;
  // регенерация здоровья (канал hpRegen) считается в features/perks.js:
  // только после 5 с без урона, как обещают описания навыков и событий
  if (sprint && moving) player.stamina = Math.max(0, player.stamina - 22 * dt * mods.mul('staminaDrain'));
  else player.stamina = Math.min(100, player.stamina + (moving ? 12 : 20) * dt * mods.mul('staminaRegen'));
  let speed = 5.2;
  if (sprint) speed = 8.2;
  if (player.crouch) speed = 2.6;
  speed *= 1 - W.ads * 0.4;
  if (w?.moveMult) speed *= w.moveMult;
  if (w?.cat === 'melee') speed *= 1.08;
  speed *= mods.mul('moveSpeed', { sprint, weapon: w });
  G.sprinting = !!(sprint && moving);
  if (G.sprinting && touchState.adsToggle) touchState.adsToggle = false;

  const s = Math.sin(player.yaw),
    c = Math.cos(player.yaw);
  let wx = ix * c + iz * s,
    wz = -ix * s + iz * c;
  const wl = Math.hypot(wx, wz);
  if (wl > 0) {
    wx = (wx / wl) * analogFactor;
    wz = (wz / wl) * analogFactor;
  }
  const accel = player.onGround ? 12 : 2.5;
  player.vel.x = lerp(player.vel.x, wx * speed, Math.min(1, accel * dt));
  player.vel.z = lerp(player.vel.z, wz * speed, Math.min(1, accel * dt));

  if ((keys.has('Space') || touchState.jumpQueued || (pad.active && pad.jump)) && player.onGround) {
    player.vel.y = 7.2;
    player.onGround = false;
  }
  touchState.jumpQueued = false;
  player.vel.y -= 22 * dt * mods.mul('gravity');

  // перемещение с коллизиями
  player.feet += player.vel.y * dt;
  const p = player.pos;
  p.x += player.vel.x * dt;
  p.z += player.vel.z * dt;
  const r = player.radius;
  let ground = 0;
  for (const col of world.near(p.x, p.z)) {
    if (col.dead) continue;
    if (p.x + r <= col.minX || p.x - r >= col.maxX || p.z + r <= col.minZ || p.z - r >= col.maxZ) continue;
    if (player.feet >= col.h - 0.05) {
      ground = Math.max(ground, col.h);
      continue;
    }
    if (
      col.h - player.feet < (world.terrain ? 0.62 : 0.45) &&
      (player.onGround || (world.terrain && player.vel.y <= 0 && col.h - player.feet < 0.3))
    ) {
      ground = Math.max(ground, col.h);
      player.feet = col.h;
      continue;
    }
    const ox1 = p.x + r - col.minX,
      ox2 = col.maxX - (p.x - r);
    const oz1 = p.z + r - col.minZ,
      oz2 = col.maxZ - (p.z - r);
    const mx = Math.min(ox1, ox2),
      mz = Math.min(oz1, oz2);
    if (mx < mz) {
      p.x += ox1 < ox2 ? -ox1 : ox2;
      player.vel.x = 0;
    } else {
      p.z += oz1 < oz2 ? -oz1 : oz2;
      player.vel.z = 0;
    }
  }
  p.x = clamp(p.x, -HALF + r, HALF - r);
  p.z = clamp(p.z, -HALF + r, HALF - r);
  if (player.feet <= ground) {
    if (!player.onGround && player.vel.y < -12) {
      G.damagePlayer((-player.vel.y - 12) * 4, null, true);
    }
    if (!player.onGround && player.vel.y < -4) G.shake(0.06);
    player.feet = ground;
    player.vel.y = 0;
    player.onGround = true;
  } else if (world.terrain && player.onGround && player.vel.y <= 0 && player.feet - ground < 0.65) {
    // рельеф: спуск по лестнице/пандусу без «подлётов»
    player.feet = ground;
    player.vel.y = 0;
  } else if (player.feet > ground + 0.05) player.onGround = false;

  // высота глаз + покачивание
  player.eye = lerp(player.eye, player.crouch ? 1.05 : 1.7, Math.min(1, dt * 12));
  const hs = Math.hypot(player.vel.x, player.vel.z);
  if (player.onGround && hs > 0.5) player.bob += dt * hs * 1.6;
  const bobY = player.onGround ? Math.sin(player.bob * 2) * 0.035 * Math.min(1, hs / 5) : 0;
  p.y = player.feet + player.eye;

  // аптечка / регенерация брони нет; урон от ядовитых луж
  for (let i = G.hazards.length - 1; i >= 0; i--) {
    const h = G.hazards[i];
    h.life -= dt;
    if (h.life <= 0) {
      G.hazards.splice(i, 1);
      continue;
    }
    if (player.feet - h.pos.y < 0.6 && Math.hypot(p.x - h.pos.x, p.z - h.pos.z) < h.radius)
      G.damagePlayer(h.dps * dt, null, true);
  }
  player.hurtSoundCd -= dt;
  if (player.hp < 30 && !G.playerDead) {
    player.heartCd -= dt;
    if (player.heartCd <= 0) {
      audio.heartbeat();
      player.heartCd = 0.9;
    }
  }

  // камера и 3D-персонаж игрока (1-е / 3-е лицо)
  shakeTrauma = Math.max(0, shakeTrauma - dt * 1.5);
  const sh = shakeTrauma * shakeTrauma;
  const t = performance.now() / 1000;
  const camPitch = player.pitch + sh * 0.08 * Math.sin(t * 37);
  const camYaw = player.yaw + sh * 0.08 * Math.sin(t * 29 + 1);
  const camRoll =
    sh * 0.06 * Math.sin(t * 41 + 2) + (keys.has('KeyA') ? 0.008 : 0) - (keys.has('KeyD') ? 0.008 : 0);

  if (settings.cameraMode === 'third') {
    const av = ensurePlayerAvatar();
    av.root.position.set(p.x, player.feet, p.z);
    av.root.rotation.y = player.yaw + Math.PI;
    av.update(dt, {
      speed: Math.hypot(player.vel.x, player.vel.z),
      sprint: !!G.sprinting,
      crouch: !!player.crouch,
      onGround: !!player.onGround,
      pitch: player.pitch,
      ads: W.ads || 0,
      dead: false,
    });
  } else if (playerAvatar) {
    playerAvatar.root.visible = false;
  }

  if (isThirdPersonView()) {
    positionThirdPersonCamera(p.x, p.y + bobY * 0.35, p.z, camPitch, camYaw, camRoll);
  } else {
    if (playerAvatar) playerAvatar.root.visible = false;
    camera.position.set(p.x, p.y + bobY, p.z);
    camera.rotation.set(camPitch, camYaw, camRoll);
  }
  audio.listener.x = p.x;
  audio.listener.z = p.z;
  audio.listener.yaw = player.yaw;
}

// ======================= ОБНОВЛЕНИЕ ОРУЖИЯ =======================
function updateWeapon(dt) {
  const w = W.def;
  if (!w) return;
  const st = W.inv[w.id];
  W.switching = Math.max(0, W.switching - dt);
  W.bloom = Math.max(0, W.bloom - dt * 0.12);
  W.kick = Math.max(0, W.kick - dt * 7);
  W.flashT -= dt;

  // прицеливание
  const wantAds =
    (mouse.right || (touchState.enabled && touchState.adsToggle)) &&
    w.cat !== 'melee' &&
    W.reload <= 0 &&
    !G.sprinting;
  W.ads = clamp(W.ads + (wantAds ? dt * 7 * mods.mul('adsSpeed') : -dt * 8), 0, 1);

  // перезарядка
  if (W.reload > 0 && W.rk === 'shell') {
    // по одному патрону; выстрел прерывает перезарядку
    const sh = W.shell;
    sh.t += dt;
    if (mouse.left && st.mag > 0 && sh.phase !== 'end') sh.stop = true;
    if (sh.phase === 'start' && sh.t >= sh.start) {
      sh.phase = 'load';
      sh.t = 0;
    }
    if (sh.phase === 'load') {
      if (sh.stop || st.mag >= w.mag || st.reserve <= 0) {
        sh.phase = 'end';
        sh.t = 0;
        if (sh.stop) sh.end = Math.min(sh.end, 0.3);
      } else if (sh.t >= sh.each) {
        sh.t -= sh.each;
        st.mag++;
        st.reserve--;
        sh.loaded++;
        audio.reloadFx('shell');
        if (st.mag >= w.mag || st.reserve <= 0 || sh.stop) {
          sh.phase = 'end';
          sh.t = 0;
        }
      }
    }
    if (sh.phase === 'end') {
      if (W.reloadStage === 0) {
        W.reloadStage = 1;
        audio.reloadFx(w.id === 'revolver' || w.id === 'm32' ? 'close' : W.reloadEmpty ? 'pump' : 'cloth');
      }
      if (sh.t >= sh.end) {
        W.reload = 0;
        W.shell = null;
        if (sh.stop) W.firedThisPress = false;
      }
    }
    if (W.shell) {
      const left = Math.min(w.mag - st.mag, st.reserve);
      W.reload = Math.max(
        0.01,
        (sh.phase === 'start' ? sh.start - sh.t : 0) +
          (sh.phase === 'end' ? 0 : left * sh.each - (sh.phase === 'load' ? sh.t : 0)) +
          (sh.phase === 'end' ? sh.end - sh.t : sh.end),
      );
      W.reloadTotal = Math.max(W.reloadTotal, W.reload);
    }
  } else if (W.reload > 0) {
    W.reload -= dt;
    const prog = 1 - W.reload / W.reloadTotal;
    const prof = RELOAD_EVENTS[W.rk] || RELOAD_EVENTS.mag;
    const evs = prof.ev.slice();
    if (prof.bolt && W.reloadEmpty) evs.push([prof.bolt, w.cat === 'pistol' ? 'slide' : 'bolt']);
    while (W.reloadStage < evs.length && prog >= evs[W.reloadStage][0]) {
      audio.reloadFx(evs[W.reloadStage][1]);
      W.reloadStage++;
    }
    if (!W.reloadCommitted && prog >= prof.commit) commitReload(w, st);
    if (W.reload <= 0) {
      if (!W.reloadCommitted) commitReload(w, st);
      W.reload = 0;
    }
  }

  // ближний бой
  if (W.pendingMelee) {
    W.pendingMelee.t -= dt;
    if (W.pendingMelee.t <= 0) {
      applyMelee(W.pendingMelee.w);
      W.pendingMelee = null;
    }
  }
  if (W.swing >= 0) {
    W.swing += dt / W.swingDur;
    if (W.swing >= 1) W.swing = -1;
  }
  if (W.quick >= 0) {
    W.quick += dt / 0.4;
    if (W.quick >= 1) W.quick = -1;
  }

  // стрельба
  W.cd -= dt;
  const canAct = W.switching <= 0 && W.reload <= 0 && W.quick < 0 && !G.sprinting && W.inspect < 0;
  if (w.spinup) {
    if (mouse.left && W.reload <= 0) {
      W.spin = Math.min(w.spinup, W.spin + dt);
      audio.startLoop('spin', 'spin');
    } else {
      W.spin = Math.max(0, W.spin - dt * 0.7);
      if (W.spin <= 0) audio.stopLoop('spin');
    }
    if (W.spinner) W.spinner.rotation.z += dt * (W.spin / w.spinup) * 40;
  }
  let firing = false;
  if (mouse.left && canAct) {
    if (w.cat === 'melee') {
      if (w.throwable) {
        if (W.cd <= 0) throwSnowball(w);
      } else if (W.cd <= 0) meleeAttack(w);
    } else {
      // spinup-оружия (M2, M60, миниган) стреляют сразу при удержании;
      // wind-up (W.spin) — это визуал + множитель скорости стрельбы:
      // полностью раскрученное оружие стреляет на полной скорости.
      if (w.auto || !W.firedThisPress) {
        const rateMult = w.spinup ? (W.spin >= w.spinup ? 1 : 0.6) : 1;
        let guard = 0;
        while (W.cd <= 0 && guard++ < 4) {
          if (!fireOnce()) break;
          firing = true;
          W.cd += 1 / (w.rate * rateMult * mods.mul('fireRate', { weapon: w }));
          if (!w.auto) {
            W.firedThisPress = true;
            break;
          }
        }
      }
    }
  }
  if (W.cd < 0) W.cd = 0;
  if (w.projectile === 'flame') {
    if (firing || (mouse.left && canAct && (G.infiniteAmmo || st.mag > 0))) audio.startLoop('flame', 'flame');
    else audio.stopLoop('flame');
  }

  // FOV
  const targetFov =
    W.ads > 0 && (w.zoom || w.cat !== 'melee')
      ? lerp(settings.fov, w.zoom || settings.fov * 0.78, W.ads)
      : settings.fov;
  const sprintFov = G.sprinting ? 6 : 0;
  camera.fov = lerp(camera.fov, targetFov + sprintFov, Math.min(1, dt * 14));
  camera.updateProjectionMatrix();

  // ---- анимация оружия в руках ----
  const v = W.view;
  if (!v) return;
  const tp = isThirdPersonView();
  const scoped = w.scope && W.ads > 0.85;
  $('scope').style.display = scoped ? 'block' : 'none';
  v.visible = !scoped && !tp;
  const melee = w.cat === 'melee';
  // поза «от бедра» выше и ближе к центру: оружие не прячется за панелью патронов в правом нижнем углу
  // FPS-риг модели: глаза рига совпадают с камерой, позы (от бедра, прицел, бег) задают клипы модели
  const rigVm = W.vm?.rig ? W.vm : null;
  const hip = rigVm
    ? [0, 0, 0]
    : melee
      ? [0.3, -0.32, -0.5]
      : w.cat === 'pistol'
        ? [0.14, -0.15, -0.42]
        : [0.18, -0.18, -0.48];
  const adsP = rigVm
    ? [0, 0, 0]
    : [0, -0.15 + (w.cat === 'pistol' ? -0.02 : 0) - (W.muzzleLocal?.y || 0), -0.38];
  const hs = Math.hypot(player.vel.x, player.vel.z);
  const bob = (player.onGround ? Math.min(1, hs / 5) : 0) * (rigVm ? 0.4 : 1);
  const bx = Math.sin(player.bob) * 0.015 * bob * (1 - W.ads * 0.8);
  const by = Math.abs(Math.cos(player.bob)) * 0.015 * bob * (1 - W.ads * 0.8);
  let px = lerp(hip[0], adsP[0], W.ads) + bx - W.swayX * 0.5;
  let py = lerp(hip[1], adsP[1], W.ads) - by + W.swayY * 0.5;
  let pz = lerp(hip[2], adsP[2], W.ads) + W.kick * 0.07;
  let rx = W.kick * (rigVm ? 0.05 : 0.12) + (melee ? 0.35 : 0),
    ry = W.swayX * 1.5,
    rz = 0;
  if (rigVm) pz -= W.kick * 0.04;
  if (melee && w.id !== 'knife') {
    rx = 0.75;
    rz = -0.35;
  }
  // переключение (у FPS-рига — свой клип доставания)
  if (W.switching > 0 && !rigVm) {
    const k = W.switching / 0.35;
    py -= k * 0.35;
    rx -= k * 0.8;
  }
  // перезарядка
  const vmc = W.vm;
  if (vmc) {
    vmc.lh.position.copy(vmc.rest);
    vmc.lh.rotation.set(0, 0, 0);
    vmc.lh.visible = vmc.twoHanded;
    if (vmc.item) vmc.item.visible = false;
  }
  if (rigVm) {
    // клипы рига: перезарядка синхронно с таймером игры, иначе прицел/ходьба/бег/покой (выстрел и доставание — разовые)
    rigVm.rig.update(dt, {
      reloadU: W.reload > 0 ? clamp(1 - W.reload / Math.max(0.05, W.reloadTotal), 0, 1) : -1,
      ads: W.ads,
      moving: player.onGround && hs > 0.6,
      sprint: !!G.sprinting,
    });
    syncRigMuzzle(rigVm);
  }
  // анимация перезарядки самой модели (магазин, затвор, патроны) — синхронно с таймером перезарядки
  if (vmc?.anim)
    setWeaponReloadAnim(
      vmc.anim,
      W.reload > 0 ? clamp(1 - W.reload / Math.max(0.05, W.reloadTotal), 0, 1) : 0,
    );
  if (W.reload > 0 && vmc?.anim) {
    // у модели есть своя анимация перезарядки (магазин/затвор/патроны двигает сама модель) —
    // никакой «самодельной» хореографии рук: только лёгкий наклон, чтобы окно магазина было видно
    const u = clamp(1 - W.reload / Math.max(0.05, W.reloadTotal), 0, 1);
    const k = _sm(0.0, 0.12, u) * (1 - _sm(0.85, 1.0, u));
    const f = w.cat === 'pistol' ? 0.7 : 1;
    rz += 0.32 * k * f; // крен: окно магазина/патронника к центру
    rx += 0.1 * k * f; // ствол чуть вверх — низ оружия в кадре
    ry += 0.06 * k * f;
    px -= 0.05 * k * f;
    py += 0.05 * k * f;
  } else if (W.reload > 0 && vmc && !rigVm) {
    const o = reloadPose(w, vmc);
    if (vmc.anim && vmc.item) vmc.item.visible = false;
    px += o.px;
    py += o.py;
    pz += o.pz;
    rx += o.rx;
    ry += o.ry;
    rz += o.rz;
    // Лёгкая «рабочая установка»: оружие чуть ниже и ближе, чтобы видно было
    // окно зарядки/руки. Не «парение» к груди — reloadPose уже даёт реальный
    // наклон в рабочую позицию, здесь только стабильный масштаб.
    const u = clamp(1 - W.reload / Math.max(0.05, W.reloadTotal), 0, 1);
    const k = _sm(0.02, 0.1, u) * (1 - _sm(0.76, 0.94, u));
    const f = w.cat === 'pistol' ? 0.6 : 1;
    // оружие поднимается к центру экрана и разворачивается окном магазина к игроку —
    // иначе магазин и левая рука уходят под нижний край кадра и перезарядку не видно
    px -= 0.09 * k * f; // к центру
    py += 0.13 * k * f; // выше — магазинный колодец в кадре
    pz += 0.04 * k * f; // ближе — крупнее
    ry += 0.1 * k * f; // стволом к центру экрана
    rx += 0.1 * k * f; // ствол чуть вверх — низ оружия (магазин) виден
  }
  // бег (у FPS-рига — клип бега)
  if (G.sprinting && !rigVm) {
    rx -= 0.25;
    ry += 0.6;
    px -= 0.05;
    py -= 0.04;
  }
  // удар — отдельная анимация для каждого ближнего оружия
  if (W.swing >= 0) {
    const t = W.swing;
    const k = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65;
    const a = meleeSwingAnim(w, t, k);
    px += a.px || 0;
    py += a.py || 0;
    pz += a.pz || 0;
    rx += a.rx || 0;
    ry += a.ry || 0;
    rz += a.rz || 0;
  }
  if (W.quick >= 0) {
    const k = Math.sin(W.quick * Math.PI);
    pz -= k * 0.3;
    px -= k * 0.15;
    rx -= k * 0.4;
  }
  // просмотр оружия (кнопка I): своя крутая анимация для КАЖДОго оружия
  // (ближнего и огнестрельного) — вызов per-weapon inspectAnim.
  if (W.inspect >= 0) {
    W.inspectT -= dt;
    if (W.inspectT <= 0) {
      W.inspect = -1;
    } else {
      const u = 1 - Math.max(0, W.inspectT) / 3.0; // 0 → 1
      const a = inspectAnim(w, u);
      if (rigVm) {
        // риг уже стоит «в глазах»: осмотр — смещение относительно обычной позы от бедра
        const b = inspectAnim(w, 0);
        px += a.px - b.px;
        py += a.py - b.py;
        pz += a.pz - b.pz;
        // поворот вокруг глаз уводит руки из кадра — ослабляем
        rx += (a.rx - b.rx) * 0.4;
        ry += (a.ry - b.ry) * 0.4;
        rz += (a.rz - b.rz) * 0.4;
      } else {
        px = a.px;
        py = a.py;
        pz = a.pz;
        rx = a.rx;
        ry = a.ry;
        rz = a.rz;
      }
    }
  }
  v.position.set(px, py, pz);
  v.rotation.set(rx, ry, rz);
  if (W.flash) {
    const on = W.flashT > 0;
    W.flash.visible = on && !tp;
    if (on && !tp) {
      W.flash.rotation.z = Math.random() * 6;
      W.flash.scale.setScalar(0.8 + Math.random() * 0.6);
    }
    viewFlashLight.intensity = on && !tp ? 4 : 0;
    viewFlashLight.position.set(px, py + 0.05, pz - 0.5);
    muzzleLight.intensity = on ? 12 : 0;
    if (on) {
      if (tp) muzzleWorld(muzzleLight.position);
      else muzzleLight.position.copy(camera.position);
    }
  }
}

// ---- анимация перезарядки: поза оружия + путь левой руки ----
const _sm = (a, b, u) => {
  const t = clamp((u - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const _pulse = (a, b, u) => (u < a || u > b ? 0 : Math.sin(((u - a) / (b - a)) * Math.PI));
const _rp = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };
const _ka = new THREE.Vector3(),
  _kb = new THREE.Vector3();
// ключевые точки [доля, Vector3] → плавная интерполяция
function pathAt(keys, u, out) {
  if (u <= keys[0][0]) return out.copy(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const [a, pa] = keys[i - 1],
        [b, pb] = keys[i];
      const t = _sm(a, b, u);
      return out.copy(pa).lerp(pb, t);
    }
  }
  return out.copy(keys[keys.length - 1][1]);
}
const BELT = new THREE.Vector3(-0.28, -0.5, 0.18);

// =====================================================================
// Перевозка: СВОЯ реалистичная хореография для КАЖДОго огнестрельного
// оружия. spec:
//   cant: [rz, rx, px, py] — множители наклона оружия на рабочий диапазон
//   pouch: [x,y,z] — подсумок (новый магазин/патрон/лента/баллон)
//   drop: [dx,dy,dz] — смещение от окна магазина, где выпадает старый
//   seat: [dx,dy,dz] — смещение от окна магазина для вставки
//   t: {out, pocket, draw, seat, rack, back} — доли фаз прогресса
//   rack: 'bolt'|'slide'|'pump'|'cylinder'|'none'
//   shell / break / rocket / box / tank — точечные параметры по виду
// =====================================================================
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function rackPoint(w, vmc, rack) {
  if (rack === 'slide') return new THREE.Vector3(0.0, 0.04, 0.05); // ползук затворной рамы (пистолет)
  if (w.cat === 'pistol') return new THREE.Vector3(0.0, 0.04, 0.05);
  const hz = Math.max(-0.08, vmc.muzzleLocal.z * 0.1);
  return new THREE.Vector3(0.07, 0.0, hz); // ручка затвора (СМГ/винтовка)
}
const RELOAD_ANIM = {
  // ---- пистолеты (оружие в правой, работа левой) ----
  glock: {
    cant: [0.5, 0.3, 0.03, 0.03],
    pouch: [-0.28, -0.46, 0.24],
    drop: [-0.03, -0.18, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.34, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'slide',
  },
  m9: {
    cant: [0.48, 0.32, 0.03, 0.03],
    pouch: [-0.26, -0.45, 0.25],
    drop: [-0.04, -0.17, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.21, draw: 0.35, seat: 0.6, rack: 0.74, back: 0.87 },
    rack: 'slide',
  },
  m1911: {
    cant: [0.52, 0.3, 0.03, 0.03],
    pouch: [-0.27, -0.46, 0.23],
    drop: [-0.03, -0.18, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.57, rack: 0.71, back: 0.85 },
    rack: 'slide',
  },
  cz75: {
    cant: [0.5, 0.31, 0.03, 0.03],
    pouch: [-0.29, -0.45, 0.24],
    drop: [-0.03, -0.18, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.22, draw: 0.36, seat: 0.61, rack: 0.75, back: 0.88 },
    rack: 'slide',
  },
  deagle: {
    cant: [0.6, 0.36, 0.04, 0.04],
    pouch: [-0.3, -0.47, 0.24],
    drop: [-0.05, -0.18, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.22, draw: 0.36, seat: 0.6, rack: 0.74, back: 0.87 },
    rack: 'slide',
  },
  revolver: {
    cant: [0.7, 0.3, 0.03, 0.02],
    pouch: [-0.28, -0.46, 0.24],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.06, pocket: 0.2, draw: 0.3, seat: 0.5, rack: 0.7, back: 0.86 },
    rack: 'cylinder',
    shell: { port: [0, -0.04, 0.04], pouch: [-0.28, -0.46, 0.24], pressZ: 0.02, pressX: 0.015 },
  },
  // ---- СМГ (двуручно, затвор) ----
  uzi: {
    cant: [0.7, 0.5, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  mp5: {
    cant: [0.72, 0.52, 0.04, 0.04],
    pouch: [-0.29, -0.45, 0.23],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.21, draw: 0.34, seat: 0.59, rack: 0.73, back: 0.87 },
    rack: 'bolt',
  },
  p90: {
    cant: [0.68, 0.48, 0.04, 0.04],
    pouch: [-0.27, -0.44, 0.25],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  vector: {
    cant: [0.74, 0.54, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.22, draw: 0.35, seat: 0.6, rack: 0.74, back: 0.87 },
    rack: 'bolt',
  },
  mp7: {
    cant: [0.7, 0.5, 0.04, 0.04],
    pouch: [-0.28, -0.45, 0.23],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  // ---- ружья (двуручно, затвор) ----
  ak47: {
    cant: [0.78, 0.56, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  m4a1: {
    cant: [0.7, 0.5, 0.04, 0.04],
    pouch: [-0.29, -0.45, 0.23],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.21, draw: 0.34, seat: 0.59, rack: 0.73, back: 0.87 },
    rack: 'bolt',
  },
  m16: {
    cant: [0.74, 0.53, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  scar: {
    cant: [0.76, 0.55, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  awp: {
    cant: [0.7, 0.5, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.08, pocket: 0.24, draw: 0.4, seat: 0.62, rack: 0.8, back: 0.9 },
    rack: 'bolt',
  },
  sks: {
    cant: [0.72, 0.52, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.22, draw: 0.36, seat: 0.6, rack: 0.75, back: 0.88 },
    rack: 'bolt',
  },
  mosin: {
    cant: [0.8, 0.58, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.08, pocket: 0.24, draw: 0.4, seat: 0.62, rack: 0.82, back: 0.9 },
    rack: 'bolt',
  },
  dragunov: {
    cant: [0.78, 0.56, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.05, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.22, draw: 0.36, seat: 0.6, rack: 0.76, back: 0.89 },
    rack: 'bolt',
  },
  barrett: {
    cant: [0.82, 0.6, 0.05, 0.05],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.06, -0.2, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.08, pocket: 0.24, draw: 0.4, seat: 0.62, rack: 0.8, back: 0.9 },
    rack: 'bolt',
  },
  // ---- дробовики ----
  pump: {
    cant: [0.7, 0.4, 0.03, 0.03],
    pouch: [-0.3, -0.46, 0.22],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.05, pocket: 0.18, draw: 0.28, seat: 0.45, rack: 0.7, back: 0.86 },
    rack: 'pump',
    shell: {
      port: [0, -0.05, 0.06],
      pouch: [-0.3, -0.46, 0.22],
      pressZ: 0.028,
      pressX: 0.02,
      fore: [0, 0, 0.16],
    },
  },
  spas12: {
    cant: [0.66, 0.38, 0.03, 0.03],
    pouch: [-0.29, -0.45, 0.23],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.05, pocket: 0.18, draw: 0.28, seat: 0.46, rack: 0.72, back: 0.87 },
    rack: 'pump',
    shell: {
      port: [0, -0.05, 0.06],
      pouch: [-0.29, -0.45, 0.23],
      pressZ: 0.026,
      pressX: 0.018,
      fore: [0, 0, 0.15],
    },
  },
  aa12: {
    cant: [0.6, 0.34, 0.03, 0.03],
    pouch: [-0.3, -0.46, 0.22],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.05, pocket: 0.18, draw: 0.28, seat: 0.46, rack: 0.7, back: 0.86 },
    rack: 'pump',
    shell: {
      port: [0, -0.05, 0.05],
      pouch: [-0.3, -0.46, 0.22],
      pressZ: 0.025,
      pressX: 0.018,
      fore: [0, 0, 0.15],
    },
  },
  saiga12: {
    cant: [0.68, 0.46, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.06, pocket: 0.2, draw: 0.33, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'bolt',
  },
  m1014: {
    cant: [0.7, 0.48, 0.04, 0.04],
    pouch: [-0.3, -0.46, 0.22],
    drop: [-0.04, -0.19, 0.05],
    seat: [0, -0.02, 0.03],
    t: { out: 0.07, pocket: 0.21, draw: 0.34, seat: 0.59, rack: 0.73, back: 0.87 },
    rack: 'bolt',
  },
  dbarrel: {
    cant: [0.5, 0.3, 0.03, 0.02],
    pouch: [-0.3, -0.46, 0.22],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.05, pocket: 0.2, draw: 0.3, seat: 0.5, rack: 0.7, back: 0.86 },
    rack: 'none',
    break: {
      open0: 0.05,
      open1: 0.2,
      close0: 0.74,
      close1: 0.9,
      openRx: 0.6,
      openPz: 0.1,
      openRz: 0.15,
      eject: 0.025,
      click: 0.2,
      port: [0, 0.03, 0.03],
    },
  },
  // ---- тяжёлое ----
  minigun: {
    cant: [0.5, 0.45, 0.05, 0.05],
    pouch: [-0.3, -0.46, 0.2],
    drop: [-0.04, -0.2, 0.05],
    seat: [0, -0.02, 0.04],
    t: { out: 0.06, pocket: 0.2, draw: 0.34, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'none',
  },
  m2: {
    cant: [0.5, 0.45, 0.05, 0.05],
    pouch: [-0.3, -0.46, 0.2],
    drop: [-0.04, -0.2, 0.05],
    seat: [0, -0.02, 0.04],
    t: { out: 0.06, pocket: 0.2, draw: 0.34, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'none',
  },
  m60: {
    cant: [0.5, 0.45, 0.05, 0.05],
    pouch: [-0.3, -0.46, 0.2],
    drop: [-0.04, -0.2, 0.05],
    seat: [0, -0.02, 0.04],
    t: { out: 0.07, pocket: 0.22, draw: 0.36, seat: 0.6, rack: 0.74, back: 0.88 },
    rack: 'none',
  },
  rpg: {
    cant: [0.5, 0.4, 0.03, 0.03],
    pouch: [-0.28, -0.46, 0.24],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.05, pocket: 0.18, draw: 0.3, seat: 0.5, rack: 0.7, back: 0.86 },
    rack: 'none',
    rocket: { cantRx: 0.25, cantPy: 0.03, cantPx: 0.02, front: [0, 0, -0.26], press: 0.03 },
  },
  m32: {
    cant: [0.72, 0.34, 0.03, 0.02],
    pouch: [-0.28, -0.46, 0.24],
    drop: [0, 0, 0],
    seat: [0, 0, 0],
    t: { out: 0.06, pocket: 0.2, draw: 0.3, seat: 0.5, rack: 0.72, back: 0.87 },
    rack: 'cylinder',
    shell: { port: [0, -0.03, 0.04], pouch: [-0.28, -0.46, 0.24], pressZ: 0.02, pressX: 0.015 },
  },
  flamethrower: {
    cant: [0.5, 0.4, 0.05, 0.05],
    pouch: [-0.3, -0.46, 0.2],
    drop: [-0.04, -0.2, 0.05],
    seat: [0, -0.02, 0.04],
    t: { out: 0.06, pocket: 0.2, draw: 0.34, seat: 0.58, rack: 0.72, back: 0.86 },
    rack: 'none',
  },
};

// Реальная хореография для конкретного оружия. Возвращает _rp (о),
// если есть spec, иначе null — тогда идёт общий откат в reloadPose.
function weaponReloadPose(w, vmc, u, work) {
  const spec = RELOAD_ANIM[w.id];
  if (!spec) return null;
  const o = _rp;
  o.px = o.py = o.pz = o.rx = o.ry = o.rz = 0;
  const lh = vmc.lh;
  const kind = W.rk;
  const R = vmc.rest,
    M = vmc.magwell;
  const [cz, cx, cpx, cpy] = spec.cant;
  // крен по часовой: окно магазина разворачивается к центру экрана, к левой руке
  o.rz -= work * cz * 0.6;
  o.rx -= work * cx * 0.25;
  o.px -= work * cpx;
  o.py += work * cpy;
  lh.visible = true;
  const pouch = V3(...spec.pouch);
  const drop = M.clone().add(V3(...spec.drop));
  const seat = M.clone().add(V3(...spec.seat));
  const t = spec.t;

  // ---- по одному патрону (помпа, SPAS-12, M32, револьвер) ----
  if (kind === 'shell' && W.shell) {
    const sh = W.shell;
    const sl = spec.shell || {};
    const spouch = V3(...(sl.pouch || spec.pouch));
    const P = vmc.port.clone().add(V3(...(sl.port || [0, -0.05, 0.05])));
    if (sh.phase === 'load') {
      const s = sh.t / sh.each;
      pathAt(
        [
          [0, spouch],
          [0.3, P],
          [0.5, P],
          [0.72, P],
          [0.86, P],
          [1, spouch],
        ],
        s,
        lh.position,
      );
      if (vmc.item) vmc.item.visible = s < 0.6;
      o.pz -= _pulse(0.45, 0.72, s) * (sl.pressZ || 0.025);
      o.rx += _pulse(0.45, 0.72, s) * (sl.pressX || 0.02);
    } else if (sh.phase === 'start') {
      pathAt(
        [
          [0, vmc.twoHanded ? R : spouch],
          [1, spouch],
        ],
        _sm(0, sh.start, sh.t),
        lh.position,
      );
    } else {
      const ue = sh.t / sh.end;
      if (spec.rack === 'pump') {
        const fore = R.clone().add(V3(...(sl.fore || [0, 0, 0.15])));
        pathAt(
          [
            [0, spouch],
            [0.3, R],
            [0.5, fore],
            [0.7, R],
            [1, R],
          ],
          ue,
          lh.position,
        );
        o.pz += _pulse(0.4, 0.8, ue) * 0.03;
      } else if (spec.rack === 'cylinder') {
        // закрыть барабан: плавный поворот и возврат
        o.rz += _pulse(0.2, 0.55, ue) * 0.22;
        o.rx += _pulse(0.2, 0.55, ue) * 0.12;
        pathAt(
          [
            [0, spouch],
            [1, vmc.twoHanded ? R : spouch],
          ],
          ue,
          lh.position,
        );
      } else {
        pathAt(
          [
            [0, spouch],
            [1, vmc.twoHanded ? R : spouch],
          ],
          ue,
          lh.position,
        );
      }
      lh.visible = vmc.twoHanded || ue < 0.9;
    }
    return o;
  }

  // ---- переломка (двустволка) ----
  if (kind === 'break') {
    const br = spec.break || {};
    const open = _sm(br.open0 || 0.05, br.open1 || 0.2, u);
    const close = 1 - _sm(br.close0 || 0.74, br.close1 || 0.9, u);
    o.rx -= open * (br.openRx || 0.6);
    o.pz += open * (br.openPz || 0.1);
    o.rz += open * (br.openRz || 0.15);
    o.rx += close * (br.openRx || 0.6);
    o.pz -= close * (br.openPz || 0.1);
    o.py -= _pulse(0.22, 0.34, u) * (br.eject || 0.025);
    o.rx += _pulse(0.74, 0.84, u) * (br.click || 0.2);
    const port = vmc.port.clone().add(V3(...(br.port || [0, 0.03, 0.03])));
    pathAt(
      [
        [0, R],
        [0.16, R],
        [0.3, pouch],
        [0.42, pouch],
        [0.56, port],
        [0.66, port],
        [0.78, R],
        [1, R],
      ],
      u,
      lh.position,
    );
    if (vmc.item) vmc.item.visible = u > 0.34 && u < 0.62;
    return o;
  }

  // ---- ракета в ствол (РПГ-7) ----
  if (kind === 'rocket') {
    const rk = spec.rocket || {};
    o.rx -= work * (rk.cantRx || 0.25);
    o.py += work * (rk.cantPy || 0.03);
    o.px -= work * (rk.cantPx || 0.02);
    const front = vmc.muzzleLocal.clone().add(V3(...(rk.front || [0, 0, -0.26])));
    const mz = vmc.muzzleLocal;
    pathAt(
      [
        [0, R],
        [0.16, pouch],
        [0.34, pouch],
        [0.48, front],
        [0.6, mz],
        [0.74, R],
        [1, R],
      ],
      u,
      lh.position,
    );
    if (vmc.item) vmc.item.visible = u > 0.3 && u < 0.58;
    o.pz -= _pulse(0.54, 0.66, u) * (rk.press || 0.03);
    return o;
  }

  // ---- короб/лента/баллон (миниган, M2, M60, огнемёт) ----
  if (kind === 'box' || kind === 'tank') {
    const hv = spec.box || spec.tank || {};
    const drop2 = M.clone().add(V3(...(hv.drop || [-0.04, -0.2, 0.05])));
    const seat2 = M.clone().add(V3(...(hv.seat || [0, -0.02, 0.04])));
    const keys = [
      [0.0, R.clone()],
      [t.out, M.clone()],
      [t.pocket, drop2.clone()],
      [(t.pocket + t.draw) / 2, drop2.clone().lerp(pouch, 0.5)],
      [t.draw, pouch.clone()],
      [(t.draw + t.seat) / 2, seat2.clone().lerp(pouch, 0.6)],
      [t.seat, seat2.clone()],
      [t.rack, M.clone()],
      [t.back, R.clone()],
      [1.0, R.clone()],
    ];
    pathAt(keys, u, lh.position);
    if (vmc.item)
      vmc.item.visible = (u > t.out && u < t.pocket + 0.1) || (u > t.draw - 0.04 && u < t.seat + 0.1);
    o.py -= _pulse(t.out - 0.02, t.pocket, u) * 0.02;
    o.pz -= _pulse(t.seat - 0.04, t.seat + 0.08, u) * 0.035;
    o.rx += _pulse(t.seat - 0.04, t.seat + 0.08, u) * 0.05;
    return o;
  }

  // ---- магазин / затворной магазин (mag / boltmag) ----
  const bolt = kind === 'boltmag' || (W.reloadEmpty && kind === 'mag');
  const startHand = vmc.twoHanded ? R : new THREE.Vector3(-0.24, -0.44, 0.14);
  const keys = [
    [0.0, startHand.clone()],
    [t.out, M.clone()],
    [t.pocket, drop.clone()],
    [(t.pocket + t.draw) / 2, drop.clone().lerp(pouch, 0.5)],
    [t.draw, pouch.clone()],
    [(t.draw + t.seat) / 2, seat.clone().lerp(pouch, 0.6)],
    [t.seat, seat.clone()],
  ];
  let backFrom = t.rack;
  if (bolt && spec.rack && spec.rack !== 'none') {
    const B0 = rackPoint(w, vmc, spec.rack);
    const B1 = B0.clone();
    B1.z += spec.rack === 'slide' ? 0.06 : 0.09;
    keys.push([t.rack - 0.02, B0]);
    keys.push([t.rack, B1]);
    keys.push([t.rack + 0.04, B0]);
    backFrom = t.rack + 0.06;
    // акцент затвора
    o.pz -= _pulse(t.rack - 0.02, t.rack + 0.06, u) * 0.03;
    o.ry -= _pulse(t.rack - 0.04, t.rack + 0.08, u) * 0.16;
    o.rz -= _pulse(t.rack - 0.04, t.rack + 0.08, u) * 0.12;
    o.rx -= _pulse(t.rack - 0.04, t.rack + 0.08, u) * 0.1;
  }
  keys.push([backFrom, M.clone()]);
  keys.push([t.back, R.clone()]);
  keys.push([1.0, R.clone()]);
  pathAt(keys, u, lh.position);
  // акценты веса
  o.py -= _pulse(t.out - 0.02, t.pocket, u) * 0.02; // падение старого магазина
  o.pz -= _pulse(t.seat - 0.04, t.seat + 0.08, u) * (spec.heavy ? 0.035 : 0.03); // press
  o.rx += _pulse(t.seat - 0.04, t.seat + 0.08, u) * 0.05;
  if (vmc.item)
    vmc.item.visible = (u > t.out && u < t.pocket + 0.1) || (u > t.draw - 0.04 && u < t.seat + 0.1);
  return o;
}

function reloadPose(w, vmc) {
  const o = _rp;
  o.px = o.py = o.pz = o.rx = o.ry = o.rz = 0;
  const lh = vmc.lh;
  const kind = W.rk;
  const R = vmc.rest,
    M = vmc.magwell;
  const u = clamp(1 - W.reload / W.reloadTotal, 0, 1);
  const isPistol = w.cat === 'pistol';
  // «Рабочий наклон»: оружие плавно откидывается вниз-вперёд-влево и
  // удерживается в этом положении, пока рука работает — как при реальной
  // перезарядке. Не «парение» к груди: оружие зафиксировано в руке.
  const work = _sm(0.02, 0.1, u) * (1 - _sm(0.76, 0.94, u));
  lh.visible = true;
  // Своя реалистичная хореография для каждого оружия — приоритетнее общего.
  const _custom = weaponReloadPose(w, vmc, u, work);
  if (_custom) return _custom;

  // -----------------------------------------------------------------
  // 1) Поодиночному патрону (помпа, SPAS-12, M32, револьвер)
  // -----------------------------------------------------------------
  if (kind === 'shell' && W.shell) {
    const sh = W.shell;
    const rev = w.id === 'revolver' || w.id === 'm32';
    // оружие естественно откидывается влево-вниз — видно окно зарядки
    o.rz += work * (rev ? 0.8 : 0.7);
    o.rx -= work * 0.32;
    o.px -= work * 0.03;
    o.py += work * 0.02;
    // переломная зарядка: при открытии/закрытии дополнительный крен
    if (rev) {
      const tOpen = sh.phase === 'start' ? _sm(0, sh.start, sh.t) : sh.phase === 'end' ? 0 : 1;
      const tClose = sh.phase === 'end' ? _sm(0, sh.end, sh.t) : 0;
      o.rx -= tOpen * 0.25;
      o.pz += tOpen * 0.06;
      o.rx += tClose * 0.25;
      o.pz -= tClose * 0.06;
    }
    if (sh.phase === 'load') {
      // рука: подсумок → окно зарядки → вставить патрон → обратно (плавная дуга)
      const s = sh.t / sh.each;
      const P = vmc.port;
      const pouch = new THREE.Vector3(-0.3, -0.46, 0.24);
      const atPort = P.clone().add(new THREE.Vector3(0, -0.05, 0.05));
      const push = P.clone();
      pathAt(
        [
          [0, pouch],
          [0.3, atPort],
          [0.5, push],
          [0.72, push],
          [0.86, atPort],
          [1, pouch],
        ],
        s,
        lh.position,
      );
      if (vmc.item) vmc.item.visible = s < 0.6;
      // firm press, когда патрон вошёл
      o.pz -= _pulse(0.45, 0.72, s) * 0.025;
      o.rx += _pulse(0.45, 0.72, s) * 0.02;
    } else if (sh.phase === 'start') {
      const pouch = new THREE.Vector3(-0.3, -0.46, 0.24);
      pathAt(
        [
          [0, vmc.twoHanded ? R : pouch],
          [1, pouch],
        ],
        _sm(0, sh.start, sh.t),
        lh.position,
      );
    } else {
      // конец: закрыть; для помпы — передёрнуть цевьё назад-вперёд
      const ue = sh.t / sh.end;
      if (!rev && W.reloadEmpty && !sh.stop) {
        const fore = R.clone().add(new THREE.Vector3(0, 0.0, 0.14));
        const pouch = new THREE.Vector3(-0.3, -0.46, 0.24);
        pathAt(
          [
            [0, pouch],
            [0.3, R],
            [0.5, fore],
            [0.7, R],
            [1, R],
          ],
          ue,
          lh.position,
        );
        o.pz += _pulse(0.4, 0.8, ue) * 0.03;
      } else {
        const pouch = new THREE.Vector3(-0.3, -0.46, 0.24);
        pathAt(
          [
            [0, pouch],
            [1, vmc.twoHanded ? R : pouch],
          ],
          ue,
          lh.position,
        );
      }
      lh.visible = vmc.twoHanded || ue < 0.9;
    }
    return o;
  }

  // -----------------------------------------------------------------
  // 2) Переломка (двустволка)
  // -----------------------------------------------------------------
  if (kind === 'break') {
    const open = _sm(0.05, 0.2, u); // открыть стволы
    const close = 1 - _sm(0.74, 0.9, u); // закрыть
    o.rx -= open * 0.6;
    o.pz += open * 0.1;
    o.rz += open * 0.15;
    o.rx += close * 0.6;
    o.pz -= close * 0.1;
    o.py -= _pulse(0.22, 0.34, u) * 0.025; // выброс гильз
    o.rx += _pulse(0.74, 0.84, u) * 0.2; // щёлчок закрылки
    const port = vmc.port.clone().add(new THREE.Vector3(0, 0.03, 0.03));
    const pouch = new THREE.Vector3(-0.3, -0.46, 0.24);
    pathAt(
      [
        [0, R],
        [0.16, R],
        [0.3, pouch],
        [0.42, pouch],
        [0.56, port],
        [0.66, port],
        [0.78, R],
        [1, R],
      ],
      u,
      lh.position,
    );
    if (vmc.item) vmc.item.visible = u > 0.34 && u < 0.62;
    return o;
  }

  // -----------------------------------------------------------------
  // 3) Ракета в ствол (РПГ-7)
  // -----------------------------------------------------------------
  if (kind === 'rocket') {
    // ракета вставляется с дульной части: оружие чуть вперёд-вниз
    o.rx -= work * 0.25;
    o.py += work * 0.03;
    o.px -= work * 0.02;
    const front = vmc.muzzleLocal.clone().add(new THREE.Vector3(0, 0.0, -0.26));
    const mz = vmc.muzzleLocal;
    const pouch = new THREE.Vector3(-0.28, -0.46, 0.24);
    pathAt(
      [
        [0, R],
        [0.16, pouch],
        [0.34, pouch],
        [0.48, front],
        [0.6, mz],
        [0.74, R],
        [1, R],
      ],
      u,
      lh.position,
    );
    if (vmc.item) vmc.item.visible = u > 0.3 && u < 0.58;
    o.pz -= _pulse(0.54, 0.66, u) * 0.03; // толчок при вставке
    return o;
  }

  // -----------------------------------------------------------------
  // 4) Магазинные виды (mag / boltmag / box / tank)
  //    Реалистичная последовательность:
  //    1) оружие откинуто вниз-вперёд-влево в рабочей позе
  //    2) нажать кнопку магазина → старый магазин выпадает
  //    3) достать новый из подсумка
  //    4) вставить в окно и firmly зафиксировать
  //    5) (затвор/ползук) отдать затвор
  //    6) вернуть оружие и руку на место
  // -----------------------------------------------------------------
  const heavy = kind === 'box' || kind === 'tank';
  const bolt = kind === 'boltmag' || (W.reloadEmpty && kind === 'mag');
  // естественная рабочая поза: ствол вниз, корпус к рабочей стороне, стабильно
  o.rz += work * (isPistol ? 0.55 : 0.8); // рабочая сторона (влево) к руке-опоре
  o.rx -= work * (isPistol ? 0.34 : 0.55); // ствол вниз-вперёд
  o.px -= work * 0.04;
  o.py += work * 0.035;
  // ключевые точки левой руки
  const pouch = new THREE.Vector3(-0.3, -0.46, 0.24); // подсумок (новый магазин/лента/баллон)
  const drop = M.clone().add(new THREE.Vector3(-0.04, -0.2, 0.06)); // точка, где выпадает старый магазин
  const seat = M.clone().add(new THREE.Vector3(0, -0.02, 0.04)); // точка вставки нового
  // ---- траектория левой руки ----
  // 0.00 : на месте (двуручное — на цевьё, пистолет — на поясе)
  // 0.05 : к окну магазина — нажать кнопку
  // 0.12 : старый магазин выпал — рука слегка следит вниз
  // 0.20 : рука к подсумку
  // 0.32 : хватает новый магазин
  // 0.48 : несёт к окну
  // 0.60 : вставляет и фиксирует (firm press вперёд)
  // 0.70 : (затвор) отдать затвор
  // 0.82 : возвращается на место
  const startHand = vmc.twoHanded ? R : new THREE.Vector3(-0.24, -0.44, 0.14);
  const keys = [
    [0.0, startHand.clone()],
    [0.05, M.clone()],
    [0.12, drop.clone()],
    [0.2, drop.clone().lerp(pouch, 0.5)],
    [0.32, pouch.clone()],
    [0.48, seat.clone().lerp(pouch, 0.6)],
    [0.6, seat.clone()],
    [0.7, M.clone()],
    [0.82, R.clone()],
    [1.0, R.clone()],
  ];
  // акценты веса:
  // падение старого магазина — оружие чуть опускается
  o.py -= _pulse(0.1, 0.2, u) * 0.02;
  // firm press при вставке
  o.pz -= _pulse(0.56, 0.68, u) * (heavy ? 0.035 : 0.03);
  o.rx += _pulse(0.56, 0.68, u) * 0.05;
  // фиксация — лёгкий рывок
  o.pz -= _pulse(0.68, 0.76, u) * 0.018;
  if (bolt) {
    // затвор/ползук: после вставки магазина — рывок назад-вперёд
    const handleZ = vmc.muzzleLocal.z * 0.12;
    const hx = w.cat === 'pistol' ? 0.0 : 0.08;
    const hz = w.cat === 'pistol' ? 0.05 : Math.max(-0.06, handleZ);
    const B0 = new THREE.Vector3(hx, w.cat === 'pistol' ? 0.04 : 0.0, hz);
    const B1 = B0.clone();
    B1.z += w.cat === 'pistol' ? 0.06 : 0.09;
    // заменяем фазу возврата на движение затвора
    keys[8] = [0.72, B0];
    keys[9] = [0.8, B1];
    keys.push([0.86, B0]);
    keys.push([0.94, R.clone()]);
    keys.push([1.0, R.clone()]);
    o.pz -= _pulse(0.78, 0.88, u) * 0.03;
    o.ry -= _pulse(0.74, 0.88, u) * 0.16;
    o.rz -= _pulse(0.74, 0.88, u) * 0.12;
  }
  pathAt(keys, u, lh.position);
  // видимость предмета в левой руке: старый магазин (вынимаем) → новый (вставляем)
  if (vmc.item) vmc.item.visible = (u > 0.12 && u < 0.46) || (u > 0.48 && u < 0.74);
  return o;
}

// название фази перезарядки для индикатора
function reloadStageName(kind, empty) {
  if (W.shell) {
    if (W.shell.phase === 'start') return empty ? 'ОТКРЫТЬ' : 'ПРИГОТОВКА';
    if (W.shell.phase === 'load') return 'ВКЛАДЫВАЮ ПАТРОН';
    return empty ? 'ЗАКРЫВАЮ' : 'ГОТОВО';
  }
  const u = 1 - W.reload / W.reloadTotal;
  const prof = RELOAD_EVENTS[kind] || RELOAD_EVENTS.mag;
  for (const [t, ev] of prof.ev) {
    if (u < t) {
      return (
        {
          cloth: 'ВЫДВИЖУ',
          magout: 'ВЫНИМАЮ',
          magin: 'ВСТАВЛЯЮ',
          open: 'ОТКРЫВАЮ',
          close: 'ЗАКРЫВАЮ',
          shell: 'ВКЛАДЫВАЮ',
          bolt: 'ПЕРЕДЁРГИВАЮ',
          slide: 'ПЕРЕДЁРГИВАЮ',
          rocket: 'ВСТАВЛЯЮ РАКЕТУ',
          pump: 'ПЕРЕДЁРГИВАЮ',
        }[ev] || 'ПЕРЕЗАРЯЖАЮ'
      );
    }
  }
  return 'ГОТОВО';
}

// ======================= HUD =======================
let radarT = 0;
const ICON_MED = '<svg class="ic"><use href="#i-plus"/></svg>',
  ICON_GREN = '<svg class="ic"><use href="#i-bomb"/></svg>';
function updateHud(dt) {
  const e = hud.el;
  const w = W.def;
  hud.set('wave', e.wave, G.wave ? `ВОЛНА ${G.wave}` : 'ПОДГОТОВКА');
  const alive = G.zombies.filter((z) => !z.dead).length;
  hud.set(
    'left',
    e.left,
    waveState.active
      ? `Зомби осталось: ${alive + waveState.toSpawn + (waveState.bossPending ? 1 : 0)}`
      : 'Передышка',
  );
  // прогресс волны и счётчик до босса
  {
    const remain = alive + waveState.toSpawn + (waveState.bossPending ? 1 : 0);
    const prog = waveState.active && waveState.total ? clamp(1 - remain / waveState.total, 0, 1) : 1;
    const pe = $('hudWaveProg');
    if (pe && pe._v !== prog) {
      pe._v = prog;
      pe.style.width = `${prog * 100}%`;
    }
    const nb = $('hudNextBoss');
    if (nb) {
      const w = Math.max(1, G.wave + (waveState.active ? 0 : 1));
      const toOver = (20 - (w % 20)) % 20,
        toBoss = (5 - (w % 5)) % 5;
      const txt =
        toOver === 0
          ? 'Волна Повелителя'
          : toBoss === 0
            ? 'Волна босса'
            : `Босс через ${toBoss} · Повелитель через ${toOver}`;
      if (nb._t !== txt) {
        nb._t = txt;
        nb.textContent = txt;
        nb.classList.toggle('alert', toBoss === 0);
      }
    }
    const tg = $('hudTag');
    if (tg && !tg._set) {
      tg._set = 1;
      tg.textContent = `${(MAPS.find((m) => m.id === MAP_ID) || MAPS[0]).name} · ${world?.isMap ? 'КАРТА' : 'ГОРОД'}`;
    }
  }
  hud.set('score', e.score, `Очки: ${G.stats.score.toLocaleString('ru-RU')} · Убийств: ${G.stats.kills}`);
  if (hud.moneyPlusT > 0) {
    hud.moneyPlusT -= dt;
    if (hud.moneyPlusT <= 0) hud.moneyPlus = 0;
  }
  hud.set(
    'money',
    e.money,
    `$${save.money.toLocaleString('ru-RU')}` +
      (hud.moneyPlus ? `<span class="plus">+${hud.moneyPlus}</span>` : ''),
    'innerHTML',
  );
  hud.set('hp', e.hp.style, `${(player.hp / player.maxHp) * 100}%`, 'width');
  hud.set('hpT', e.hpT, Math.ceil(player.hp));
  hud.set('ar', e.ar.style, `${player.armor}%`, 'width');
  hud.set('arT', e.arT, Math.ceil(player.armor));
  hud.set('st', e.st.style, `${player.stamina}%`, 'width');
  hud.set('med', e.med, `${ICON_MED}${save.supplies.medkits}<kbd>H</kbd>`, 'innerHTML');
  hud.set('gren', e.gren, `${ICON_GREN}${save.supplies.grenades}<kbd>G</kbd>`, 'innerHTML');
  if (touchState.enabled) {
    const gc = $('tGrenCnt'),
      mc = $('tMedCnt');
    if (gc) hud.set('tGren', gc, save.supplies.grenades);
    if (mc) hud.set('tMed', mc, save.supplies.medkits);
    $('btnAds')?.classList.toggle('active', !!(touchState.adsToggle && w && w.cat !== 'melee'));
    $('btnCrouch')?.classList.toggle('active', !!touchState.crouchToggle);
  }
  if (w) {
    const st = W.inv[w.id];
    hud.set('wn', e.weapon, w.name + (save.upgrades[w.id] ? ` +${save.upgrades[w.id]}` : ''));
    const showInf = (w.cat === 'melee' && !w.throwable) || G.infiniteAmmo;
    if (showInf) {
      hud.set('mag', e.mag, '∞');
      hud.set('res', e.reserve, '');
    } else {
      hud.set('mag', e.mag, st.mag);
      hud.set('res', e.reserve, `/ ${st.reserve}`);
    }
    e.mag.parentElement.classList.toggle('low', !showInf && st.mag <= Math.ceil(w.mag * 0.25));
    const slots = save.loadout
      .map(
        (id, i) =>
          `<div data-slot="${i}" class="${i === W.slot ? 'on' : ''}">${i + 1} ${id ? WEAPON_MAP[id].name : '—'}</div>`,
      )
      .join('');
    hud.set('slots', e.slots, slots, 'innerHTML');
    e.reloadBar.classList.toggle('hidden', W.reload <= 0);
    if (W.reload > 0) {
      e.reloadFill.style.width = `${(1 - W.reload / W.reloadTotal) * 100}%`;
      e.reloadStage.textContent = reloadStageName(W.rk, W.reloadEmpty);
    }
    // прицел: в виде от 3-го лица прицел остаётся на экране всегда (кроме снайперского оптического прицела #scope)
    const spread = w.cat === 'melee' ? 0 : currentSpread(w);
    const gap = w.cat === 'melee' ? 3 : 5 + spread * 500 + W.kick * 8;
    e.cross.style.setProperty('--gap', `${gap}px`);
    if (settings.cameraMode === 'third') {
      const scopedNow = w.scope && W.ads > 0.85;
      e.cross.style.opacity = scopedNow ? '0' : '1';
    } else {
      e.cross.style.opacity =
        (W.ads > 0.6 && w.cat !== 'pistol' && w.cat !== 'shotgun') || G.sprinting ? '0' : '1';
    }
  }
  hud.dmgFlash = Math.max(0, hud.dmgFlash - dt * 1.5);
  e.dmg.style.opacity = hud.dmgFlash;
  e.low.style.opacity =
    player.hp < 35 ? (0.5 + Math.sin(performance.now() / 200) * 0.3) * (1 - player.hp / 35) + 0.2 : 0;
  if (G.boss && !G.boss.dead) {
    const f = Math.max(0, G.boss.hp / G.boss.maxHp);
    e.bossFill.style.width = `${f * 100}%`;
    // «отстающая» полоса урона, как в AAA-играх
    G._bossLag = Math.max(f, (G._bossLag ?? 1) - 0.004);
    const lag = $('bossLag');
    if (lag) lag.style.width = `${G._bossLag * 100}%`;
    const hp = $('bossHp');
    if (hp)
      hp.textContent = `${Math.ceil(G.boss.hp).toLocaleString('ru-RU')} / ${Math.ceil(G.boss.maxHp).toLocaleString('ru-RU')}`;
  } else G._bossLag = 1;
  radarT -= dt;
  if (radarT <= 0) {
    radarT = 1 / 20;
    hud.radar(player.pos, player.yaw, G.zombies, G.pickups);
  }
}

// ======================= УПРАВЛЕНИЕ СОСТОЯНИЯМИ =======================
function lockPointer() {
  if (isTouchMode()) return;
  const c = $('game');
  try {
    const p = c.requestPointerLock?.();
    if (p && p.catch)
      p.catch(() => {
        /* пауза включается только клавишей P */
      });
  } catch (e) {
    /* ignore */
  }
}
function onCanvasClick() {
  if (isTouchMode()) return;
  if (G.state === 'playing' && document.pointerLockElement !== $('game')) lockPointer();
}
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === $('game');
  if (!locked) {
    mouse.left = false;
    mouse.right = false;
  }
});

function clearEntities() {
  for (const z of G.zombies) z.dispose(G);
  G.zombies.length = 0;
  for (const p of G.pickups) scene.remove(p.mesh);
  G.pickups.length = 0;
  setUsePrompt('');
  for (const p of G.projectiles) scene.remove(p.mesh);
  G.projectiles.length = 0;
  G.hazards.length = 0;
  effects.clear();
  G.boss = null;
  if (playerAvatar) playerAvatar.root.visible = false;
}

G.startGame = (diffKey) => {
  if (G._endSplash) {
    G.state = 'menu';
    G._endSplash();
  } // запуск поверх заставки — закрыть её
  audio.init();
  resetTouchInputs();
  touchState.adsToggle = false;
  touchState.crouchToggle = false;
  // Прогресс сбрасывается: только начальное состояние (без оружия, которое
  // было забрано ранее — knife/glock по умолчанию, деньги и снаряжение по умолчанию)
  resetSave();
  G.diffKey = diffKey;
  G.diff = DIFFICULTY[diffKey];
  clearEntities();
  // пересобрать уровень (восстановить бочки, применить свет/частицы)
  buildLevel();
  G.inGame = true;
  G.playerDead = false;
  G.wave = 0;
  G.stats = {
    kills: 0,
    headshots: 0,
    shots: 0,
    hits: 0,
    score: 0,
    money: 0,
    waves: 0,
    damageTaken: 0,
    time: 0,
  };
  Object.assign(player, {
    hp: 100,
    armor: save.supplies.armor ? 100 : 0,
    stamina: 100,
    feet: 0,
    yaw: 0,
    pitch: 0,
    onGround: true,
    eye: 1.7,
    bob: 0,
  });
  save.supplies.armor = 0;
  const ps = world?.playerStart;
  player.feet = ps ? ps.y || 0 : 0;
  player.pos.set(ps ? ps.x : 0, player.feet + 1.7, ps ? ps.z : 0);
  player.vel.set(0, 0, 0);
  if (!save.loadout.some(Boolean)) save.loadout[0] = 'knife';
  initInventory();
  W.slot = -1;
  W.def = null;
  const first = save.loadout.findIndex((id) => id && WEAPON_MAP[id].cat !== 'melee');
  selectSlot(first >= 0 ? first : save.loadout.findIndex(Boolean), true);
  ensurePlayerAvatar(true);
  W.ads = 0;
  W.cd = 0;
  Object.assign(waveState, { toSpawn: 0, active: false, intermission: 6, bossPending: false });
  ui.showBase(null);
  $('hud').classList.remove('hidden');
  $('bossBar').classList.add('hidden');
  hud.center('ВЫЖИВИ', 'Первая волна через несколько секунд');
  audio.music?.startGameMusic();
  G.state = 'playing';
  G.endReason = '';
  camera.fov = settings.fov;
  bus.emit(EVENTS.GAME_START, { diffKey, mode: modes.current, map: MAP_ID });
  syncTouchMode();
  lockPointer();
};

function pauseGame() {
  if (G.state !== 'playing') return;
  G.state = 'paused';
  keys.clear();
  resetTouchInputs();
  audio.stopAllLoops();
  mouse.left = mouse.right = false;
  document.exitPointerLock?.();
  syncTouchMode();
  ui.showBase('pause');
  bus.emit(EVENTS.PAUSE, {});
}
G.resume = () => {
  ui.showBase(null);
  G.state = 'playing';
  bus.emit(EVENTS.RESUME, {});
  syncTouchMode();
  lockPointer();
};
function openGameShop() {
  if (!modes.shopAllowed() || window.ZS?.operations?.shopAllowed?.() === false) {
    hud.notify('Магазин недоступен в этом режиме', '#f66');
    audio.denied?.();
    return;
  }
  G.state = 'shop';
  resetTouchInputs();
  audio.stopAllLoops();
  mouse.left = mouse.right = false;
  document.exitPointerLock?.();
  syncTouchMode();
  ui.showBase(null);
  ui.stack = ['__game'];
  ui.open('shop');
}
function openGameWardrobe() {
  G.state = 'wardrobe';
  resetTouchInputs();
  audio.stopAllLoops();
  mouse.left = mouse.right = false;
  document.exitPointerLock?.();
  syncTouchMode();
  ui.showBase(null);
  ui.stack = ['__game'];
  ui.open('wardrobe');
}
G.onUiBack = (closed, cur) => {
  if (cur === '__game') {
    ui.stack = [];
    G.state = 'playing';
    syncTouchMode();
    lockPointer();
  }
};
function openInventory() {
  if (G.state !== 'playing') return;
  G.state = 'paused';
  resetTouchInputs();
  audio.stopAllLoops();
  mouse.left = mouse.right = false;
  document.exitPointerLock?.();
  syncTouchMode();
  ui.showBase(null);
  ui.stack = ['__game'];
  ui.open('inventory');
}
G.openInventory = openInventory;
let _termWasPlaying = false;
function openTerminal() {
  if (terminal.opened || G.state !== 'playing') return;
  _termWasPlaying = true;
  G.state = 'paused';
  resetTouchInputs();
  audio.stopAllLoops();
  mouse.left = mouse.right = false;
  document.exitPointerLock?.();
  syncTouchMode();
  terminal.open();
}
function closeTerminal() {
  if (!terminal.opened) return;
  terminal.close();
  if (_termWasPlaying) {
    _termWasPlaying = false;
    G.state = 'playing';
    syncTouchMode();
    lockPointer();
  }
}
G.openTerminal = openTerminal;
G.closeTerminal = closeTerminal;
G.toMenu = () => {
  resetTouchInputs();
  if (G.inGame && G.stats) finalizeRun();
  G.inGame = false;
  G.playerDead = true;
  clearEntities();
  audio.stopAllLoops();
  document.exitPointerLock?.();
  $('hud').classList.add('hidden');
  enterMenu();
};
function finalizeRun() {
  if (G.stats.score > save.best.score) save.best.score = G.stats.score;
  if (G.stats.kills > save.best.kills) save.best.kills = G.stats.kills;
  persist();
}
function showGameOver() {
  G.state = 'gameover';
  resetTouchInputs();
  const rec = G.stats.score > save.best.score;
  finalizeRun();
  document.exitPointerLock?.();
  syncTouchMode();
  audio.music?.play('gameover');
  const acc = G.stats.shots ? Math.round((G.stats.hits / G.stats.shots) * 100) : 0;
  const m = Math.floor(G.stats.time / 60),
    s = Math.floor(G.stats.time % 60);
  $('goStats').innerHTML = `
    <span>Сложность</span><b>${G.diff.name}</b>
    <span>Достигнута волна</span><b>${G.wave}</b>
    <span>Убито зомби</span><b>${G.stats.kills}</b>
    <span>Выстрелов в голову</span><b>${G.stats.headshots}</b>
    <span>Точность</span><b>${acc}%</b>
    <span>Время выживания</span><b>${m}:${String(s).padStart(2, '0')}</b>
    <span>Заработано денег</span><b>$${G.stats.money.toLocaleString('ru-RU')}</b>
    <span>Очки</span><b>${G.stats.score.toLocaleString('ru-RU')}</b>
    ${rec ? '<div class="rec">НОВЫЙ РЕКОРД</div>' : ''}`;
  $('hud').classList.add('hidden');
  ui.showBase('gameover');
  const goTitle = document.querySelector('#gameover .dead-title');
  const goKick = document.querySelector('#gameover .go-kicker');
  if (goTitle) goTitle.textContent = G.endReason || 'ВЫ ПОГИБЛИ';
  if (goKick) goKick.textContent = G.endReason ? 'ЗАБЕГ ЗАВЕРШЁН' : 'СИГНАЛ ЖИЗНЕДЕЯТЕЛЬНОСТИ ПОТЕРЯН';
  bus.emit(EVENTS.GAME_OVER, {
    stats: G.stats,
    wave: G.wave,
    diffKey: G.diffKey,
    mode: modes.current,
    reason: G.endReason || 'death',
    record: rec,
    extra: [],
  });
}

// ======================= МЕНЮ (фоновая сцена) =======================
let menuT = 0;
function enterMenu() {
  G.state = 'menu';
  G.inGame = false;
  G.playerDead = true;
  G.wave = 1;
  G.stats = { kills: 0, headshots: 0, shots: 0, hits: 0, score: 0, money: 0 };
  resetTouchInputs();
  syncTouchMode();
  ui.showBase('menu');
  audio.music?.play('menu');
  bus.emit(EVENTS.MENU, {});
  // зомби, бродящие на фоне (на телефоне чуть меньше для плавных 60 FPS)
  const bgCount = IS_MOBILE_DEVICE ? 6 : 10;
  for (let i = 0; i < bgCount; i++) {
    const types = ['walker', 'walker', 'runner', 'crawler', 'brute', 'spitter', 'bloater', 'armored'];
    const ty = types[i % types.length];
    // в меню заражённые бредут прямо в кадре, вдоль выбранной «улицы»
    const ms = _menuShot && _menuShot.world === world ? _menuShot : world ? computeMenuShot() : null;
    if (ms && world?.isMap) {
      const d = 7 + (i / bgCount) * Math.max(6, Math.min(ms.fwd - 3, 34)),
        l = (Math.random() - 0.5) * 3.2;
      const z = new Zombie(
        ty,
        new THREE.Vector3(ms.cx + ms.dx * d - ms.dz * l, ms.cy, ms.cz + ms.dz * d + ms.dx * l),
        G,
      );
      G.zombies.push(z);
      z.spawnT = 0;
      z.mesh.position.y = z.baseY;
    } else spawnZombie(ty).spawnT = 0;
  }
  if (!world?.isMap) for (const z of G.zombies) z.mesh.position.y = 0;
}
const _v0Menu = new THREE.Vector3();
// Кинематографичная камера меню: ищем самую длинную открытую «улицу» от точки старта
// (лучами по коллайдерам карты) и снимаем вдоль неё с низкого ракурса — а не в упор в стену.
let _menuShot = null;
const _menuRay = new THREE.Raycaster(),
  _menuTargets = [],
  _menuDir = new THREE.Vector3(),
  _menuO = new THREE.Vector3();
function menuFreeDist(o, ang, max) {
  _menuDir.set(Math.cos(ang), 0, Math.sin(ang));
  _menuRay.set(o, _menuDir);
  _menuRay.far = max;
  _menuTargets.length = 0;
  world.rayHits(_menuRay, _menuTargets);
  const h = _menuRay.intersectObjects(_menuTargets, false).find((x) => !x.object.userData?.barrel);
  return h ? h.distance : max;
}
function computeMenuShot() {
  const mc = world?.playerStart || _v0Menu;
  const my = mc.y || 0;
  _menuO.set(mc.x, my + 1.8, mc.z);
  let best = { ang: Math.PI * 0.39, score: -1, fwd: 14, back: 0 };
  if (world?.rayHits) {
    const N = 32;
    for (let i = 0; i < N; i++) {
      const ang = (i / N) * Math.PI * 2;
      const fwd = menuFreeDist(_menuO, ang, 60);
      const back = menuFreeDist(_menuO, ang + Math.PI, 12);
      // ширина «коридора»: свободное место слева/справа от луча
      const side = Math.min(
        menuFreeDist(_menuO, ang + Math.PI / 2, 10),
        menuFreeDist(_menuO, ang - Math.PI / 2, 10),
      );
      const score = Math.min(fwd, 45) + Math.min(back, 6) * 0.8 + Math.min(side, 6) * 1.5;
      if (score > best.score) best = { ang, score, fwd, back, side };
    }
  }
  const dx = Math.cos(best.ang),
    dz = Math.sin(best.ang);
  const backOff = Math.max(0, Math.min(best.back - 1.2, 5));
  _menuShot = {
    world,
    ang: best.ang,
    fwd: best.fwd,
    cx: mc.x - dx * backOff,
    cz: mc.z - dz * backOff,
    cy: my,
    dx,
    dz,
  };
  return _menuShot;
}
function updateMenu(dt) {
  menuT += dt;
  const ms = _menuShot && _menuShot.world === world ? _menuShot : computeMenuShot();
  const mc = world?.playerStart || _v0Menu;
  const my = ms.cy;
  const mr = Math.max(6, Math.min(ms.fwd * 0.45, 16));
  // медленный «дрон-долли» + лёгкое покачивание, как в меню современных шутеров
  const sway = Math.sin(menuT * 0.07) * 0.16;
  const ca = ms.ang + sway;
  const push = (Math.sin(menuT * 0.05) * 0.5 + 0.5) * 1.6;
  const px = -Math.sin(ms.ang) * 0.9,
    pz = Math.cos(ms.ang) * 0.9; // смещение вбок — объект «в трети кадра»
  camera.position.set(
    ms.cx + ms.dx * push + px,
    my + 2.3 + Math.sin(menuT * 0.23) * 0.12,
    ms.cz + ms.dz * push + pz,
  );
  camera.fov = 52;
  camera.updateProjectionMatrix();
  camera.lookAt(ms.cx + Math.cos(ca) * mr * 2, my + 1.9, ms.cz + Math.sin(ca) * mr * 2);
  // цель для зомби — бродячая точка
  // зомби бредут по улице к камере, оставаясь в кадре
  {
    const d = mr * 0.9 + Math.sin(menuT * 0.11) * 2.5,
      l = Math.sin(menuT * 0.17) * 2.2;
    player.pos.set(ms.cx + ms.dx * d - ms.dz * l, my + 1.7, ms.cz + ms.dz * d + ms.dx * l);
  }
  player.feet = my;
  audio.listener.x = camera.position.x;
  audio.listener.z = camera.position.z;
  audio.listener.yaw = Math.atan2(-(0 - camera.position.x), -(0 - camera.position.z));
  for (let i = G.zombies.length - 1; i >= 0; i--) {
    const z = G.zombies[i];
    if (!z.update(dt, G)) {
      z.dispose(G);
      G.zombies.splice(i, 1);
    }
  }
  flow.t -= dt;
  if (flow.t <= 0) {
    flow.t = 1;
    computeFlow();
  }
}

// ======================= ЗАСТАВКА =======================
function runSplash() {
  G.state = 'splash';
  syncTouchMode();
  const sp = $('splash');
  sp.classList.remove('hidden');
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const show = (id) => $(id)?.classList.add('show');
  const out = (id) => {
    const el = $(id);
    if (el) {
      el.classList.add('out');
      setTimeout(() => el.classList.remove('show', 'out'), 900);
    }
  };
  // Тлеющие угли / пепел
  const cv = $('spEmbers');
  const cx = cv?.getContext('2d');
  const embers = [];
  let raf = 0;
  if (cx) {
    const fit = () => {
      cv.width = innerWidth * Math.min(devicePixelRatio || 1, 1.5);
      cv.height = innerHeight * Math.min(devicePixelRatio || 1, 1.5);
    };
    fit();
    const spawn = (y) =>
      embers.push({
        x: Math.random() * cv.width,
        y: y ?? cv.height + 10,
        r: 0.6 + Math.random() * 2.2,
        vy: 0.3 + Math.random() * 1.1,
        vx: -0.3 + Math.random() * 0.6,
        a: 0.25 + Math.random() * 0.7,
        ph: Math.random() * 6.28,
      });
    for (let i = 0; i < 70; i++) spawn(Math.random() * cv.height);
    const tick = () => {
      if (cv.width !== Math.round(innerWidth * Math.min(devicePixelRatio || 1, 1.5))) fit();
      cx.clearRect(0, 0, cv.width, cv.height);
      cx.globalCompositeOperation = 'lighter';
      for (const e of embers) {
        e.y -= e.vy;
        e.ph += 0.03;
        e.x += e.vx + Math.sin(e.ph) * 0.35;
        if (e.y < -10) {
          e.y = cv.height + 10;
          e.x = Math.random() * cv.width;
        }
        const fl = e.a * (0.7 + 0.3 * Math.sin(e.ph * 3));
        cx.fillStyle = `rgba(255,${(110 + e.r * 30) | 0},60,${fl})`;
        cx.beginPath();
        cx.arc(e.x, e.y, e.r, 0, 6.283);
        cx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  }
  // Печатающийся текст радиоперехвата
  const typeRows = () => {
    const rows = [...sp.querySelectorAll('[data-type]')];
    let delay = 350;
    for (const row of rows) {
      const text = row.dataset.type;
      row.textContent = '';
      for (let i = 1; i <= text.length; i++)
        at(delay + i * 26, () => {
          row.innerHTML = text.slice(0, i) + '<span class="cur"></span>';
        });
      delay += text.length * 26 + 260;
      at(delay, () => {
        row.textContent = text;
      });
    }
  };
  at(150, () => sp.classList.add('wide'));
  at(250, () => show('splash1'));
  at(3100, () => out('splash1'));
  at(3500, () => {
    sp.classList.add('dim');
    show('splash2');
    typeRows();
  });
  at(7600, () => out('splash2'));
  at(8000, () => {
    sp.classList.remove('dim');
    sp.classList.add('lit', 'flash');
    show('splash3');
    audio.splashHit();
  });
  at(12200, finish);
  let done = false;
  function finish() {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    sp.style.transition = 'opacity 0.8s';
    sp.style.opacity = '0';
    setTimeout(() => {
      sp.classList.add('hidden');
      cancelAnimationFrame(raf);
    }, 800);
    audio.init();
    G._endSplash = null;
    // игра могла быть запущена поверх заставки (CI/отладка) — тогда меню не открываем
    if (G.state === 'splash') enterMenu();
  }
  G._endSplash = finish;
  const skip = () => {
    audio.init();
    if (G.state === 'splash' && performance.now() - startT > 350) finish();
  };
  const startT = performance.now();
  sp.addEventListener('click', skip);
  sp.addEventListener('touchstart', skip, { passive: true });
  window.addEventListener('keydown', function k() {
    skip();
    if (done) window.removeEventListener('keydown', k);
  });
}

// ======================= МУЛЬТИТАЧ УПРАВЛЕНИЕ ДЛЯ ТЕЛЕФОНА =======================
function useMedkitAction() {
  if (save.supplies.medkits > 0 && player.hp < player.maxHp) {
    save.supplies.medkits--;
    const heal = Math.round(60 * mods.mul('medkitHeal') * mods.mul('healing'));
    player.hp = Math.min(player.maxHp, player.hp + heal);
    audio.pickup('health');
    hud.notify(`+${heal} HP`, '#66ff66');
    bus.emit(EVENTS.MEDKIT, { heal });
    haptic(20);
  } else if (save.supplies.medkits <= 0) {
    hud.notify('Нет аптечек', '#f66');
  } else {
    hud.notify('Здоровье полное', '#8cf');
  }
}

function initTouchControls() {
  const joyZone = $('touchJoyZone');
  const joyBase = $('touchJoyBase');
  const joyStick = $('touchJoyStick');
  const sprintBadge = $('touchSprintBadge');
  const lookZone = $('touchLook');
  const btnFire = $('btnFire');
  const btnFireLeft = $('btnFireLeft');

  const updateJoystick = (clientX, clientY) => {
    const maxR = 52;
    const dx = clientX - touchState.joyOriginX;
    const dy = clientY - touchState.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(ang) * clamped : 0;
    if (joyStick) joyStick.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;
    const nx = kx / maxR;
    const ny = ky / maxR;
    const dead = 0.1;
    touchState.moveX = Math.abs(nx) < dead ? 0 : nx;
    touchState.moveZ = Math.abs(ny) < dead ? 0 : ny;
    touchState.autoSprint = !!(settings.touchAutoSprint && ny < -0.78 && dist >= maxR * 0.88);
    if (sprintBadge) sprintBadge.classList.toggle('on', touchState.autoSprint);
  };

  if (joyZone) {
    joyZone.addEventListener(
      'touchstart',
      (e) => {
        if (!touchState.enabled || G.state !== 'playing') return;
        e.preventDefault();
        audio.init();
        if (touchState.moveId !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        touchState.moveId = t.identifier;
        if (joyBase) {
          const r = joyBase.getBoundingClientRect();
          touchState.joyOriginX = r.left + r.width / 2;
          touchState.joyOriginY = r.top + r.height / 2;
        } else {
          touchState.joyOriginX = t.clientX;
          touchState.joyOriginY = t.clientY;
        }
        updateJoystick(t.clientX, t.clientY);
      },
      { passive: false },
    );

    const onJoyMove = (e) => {
      if (touchState.moveId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === touchState.moveId) {
          e.preventDefault();
          updateJoystick(t.clientX, t.clientY);
          break;
        }
      }
    };
    const onJoyEnd = (e) => {
      if (touchState.moveId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.moveId) {
          touchState.moveId = null;
          touchState.moveX = 0;
          touchState.moveZ = 0;
          touchState.autoSprint = false;
          if (joyStick) joyStick.style.transform = 'translate3d(0px, 0px, 0px)';
          if (sprintBadge) sprintBadge.classList.remove('on');
          break;
        }
      }
    };
    joyZone.addEventListener('touchmove', onJoyMove, { passive: false });
    joyZone.addEventListener('touchend', onJoyEnd, { passive: false });
    joyZone.addEventListener('touchcancel', onJoyEnd, { passive: false });
  }

  if (lookZone) {
    lookZone.addEventListener(
      'touchstart',
      (e) => {
        if (!touchState.enabled || G.state !== 'playing') return;
        e.preventDefault();
        audio.init();
        if (touchState.lookId !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        touchState.lookId = t.identifier;
        touchState.lookLastX = t.clientX;
        touchState.lookLastY = t.clientY;
      },
      { passive: false },
    );

    lookZone.addEventListener(
      'touchmove',
      (e) => {
        if (touchState.lookId === null || G.state !== 'playing') return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === touchState.lookId) {
            e.preventDefault();
            const dx = t.clientX - touchState.lookLastX;
            const dy = t.clientY - touchState.lookLastY;
            touchState.lookLastX = t.clientX;
            touchState.lookLastY = t.clientY;
            const k = 2.35 * (settings.touchSens ?? 1.0);
            mouse.dx += dx * k;
            mouse.dy += dy * k;
            break;
          }
        }
      },
      { passive: false },
    );

    const onLookEnd = (e) => {
      if (touchState.lookId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.lookId) {
          touchState.lookId = null;
          break;
        }
      }
    };
    lookZone.addEventListener('touchend', onLookEnd, { passive: false });
    lookZone.addEventListener('touchcancel', onLookEnd, { passive: false });
  }

  // Правая кнопка огня (поддерживает одновременную доводку прицела движением пальца!)
  if (btnFire) {
    btnFire.addEventListener(
      'touchstart',
      (e) => {
        if (!touchState.enabled || G.state !== 'playing') return;
        e.preventDefault();
        e.stopPropagation();
        audio.init();
        const t = e.changedTouches[0];
        if (!t) return;
        touchState.fireId = t.identifier;
        touchState.fireLastX = t.clientX;
        touchState.fireLastY = t.clientY;
        mouse.left = true;
        W.firedThisPress = false;
        btnFire.classList.add('active');
        haptic(10);
      },
      { passive: false },
    );

    btnFire.addEventListener(
      'touchmove',
      (e) => {
        if (touchState.fireId === null || G.state !== 'playing') return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === touchState.fireId) {
            e.preventDefault();
            const dx = t.clientX - touchState.fireLastX;
            const dy = t.clientY - touchState.fireLastY;
            touchState.fireLastX = t.clientX;
            touchState.fireLastY = t.clientY;
            const k = 2.05 * (settings.touchSens ?? 1.0);
            mouse.dx += dx * k;
            mouse.dy += dy * k;
            break;
          }
        }
      },
      { passive: false },
    );

    const onFireEnd = (e) => {
      if (touchState.fireId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.fireId) {
          touchState.fireId = null;
          btnFire.classList.remove('active');
          mouse.left = touchState.fireLeftId !== null;
          if (!mouse.left) W.firedThisPress = false;
          break;
        }
      }
    };
    btnFire.addEventListener('touchend', onFireEnd, { passive: false });
    btnFire.addEventListener('touchcancel', onFireEnd, { passive: false });
  }

  // Левая кнопка огня (удобно при стрельбе через прицел или в 3 пальца)
  if (btnFireLeft) {
    btnFireLeft.addEventListener(
      'touchstart',
      (e) => {
        if (!touchState.enabled || G.state !== 'playing') return;
        e.preventDefault();
        e.stopPropagation();
        audio.init();
        const t = e.changedTouches[0];
        if (!t) return;
        touchState.fireLeftId = t.identifier;
        mouse.left = true;
        W.firedThisPress = false;
        btnFireLeft.classList.add('active');
        haptic(10);
      },
      { passive: false },
    );

    const onFireLeftEnd = (e) => {
      if (touchState.fireLeftId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.fireLeftId) {
          touchState.fireLeftId = null;
          btnFireLeft.classList.remove('active');
          mouse.left = touchState.fireId !== null;
          if (!mouse.left) W.firedThisPress = false;
          break;
        }
      }
    };
    btnFireLeft.addEventListener('touchend', onFireLeftEnd, { passive: false });
    btnFireLeft.addEventListener('touchcancel', onFireLeftEnd, { passive: false });
  }

  // Тактические кнопки действий
  document.querySelectorAll('[data-tact]').forEach((btn) => {
    const act = btn.dataset.tact;
    const trigger = (e) => {
      if (!touchState.enabled) return;
      e.preventDefault();
      e.stopPropagation();
      audio.init();
      if (act === 'pause') {
        pauseGame();
        haptic(14);
        return;
      }
      if (act === 'inventory') {
        openInventory();
        haptic(12);
        return;
      }
      if (act === 'camera') {
        toggleCameraMode();
        haptic(12);
        return;
      }
      if (act === 'terminal') {
        if (terminal.opened) closeTerminal();
        else openTerminal();
        haptic(12);
        return;
      }
      if (G.state !== 'playing') return;
      haptic(10);
      switch (act) {
        case 'ads':
          if (W.def && W.def.cat !== 'melee') {
            touchState.adsToggle = !touchState.adsToggle;
            if (touchState.adsToggle) touchState.autoSprint = false;
          }
          break;
        case 'reload':
          startReload();
          break;
        case 'jump':
          touchState.jumpQueued = true;
          break;
        case 'crouch':
          touchState.crouchToggle = !touchState.crouchToggle;
          break;
        case 'knife':
          if (W.quick < 0 && W.swing < 0 && W.def?.cat !== 'melee') meleeAttack(WEAPON_MAP.knife, true);
          else if (W.def?.cat === 'melee' && W.cd <= 0) meleeAttack(W.def);
          break;
        case 'grenade':
          throwGrenade();
          break;
        case 'medkit':
          useMedkitAction();
          break;
        case 'swap':
          cycleWeapon(1);
          break;
        case 'inspect':
          if (W.inspect < 0 && W.reload <= 0 && W.switching <= 0 && !G.sprinting) {
            W.inspect = 0;
            W.inspectT = 3.0;
            mouse.left = mouse.right = false;
            audio.melee(null);
          }
          break;
      }
    };
    btn.addEventListener('touchstart', trigger, { passive: false });
    btn.addEventListener('click', (e) => {
      if (e.sourceCapabilities?.firesTouchEvents) return;
      trigger(e);
    });
  });

  // Прямое нажатие по слотам оружия 1–4, счётчику патронов, подбору трофеев и кнопкам передышки
  const slotsEl = $('hudSlots');
  if (slotsEl) {
    const onSlotTap = (e) => {
      if (!touchState.enabled || G.state !== 'playing') return;
      const item = e.target.closest('[data-slot]');
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      selectSlot(+item.dataset.slot);
      haptic(10);
    };
    slotsEl.addEventListener('touchstart', onSlotTap, { passive: false });
    slotsEl.addEventListener('click', onSlotTap);
  }

  const ammoBox = $('hudAmmoBox');
  if (ammoBox) {
    const onAmmoTap = (e) => {
      if (!touchState.enabled || G.state !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      startReload();
      haptic(10);
    };
    ammoBox.addEventListener('touchstart', onAmmoTap, { passive: false });
  }

  const useEl = $('usePrompt');
  if (useEl) {
    const onUseTap = (e) => {
      if (!touchState.enabled || G.state !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      G.useRequested = true;
      haptic(14);
    };
    useEl.addEventListener('touchstart', onUseTap, { passive: false });
    useEl.addEventListener('click', onUseTap);
  }

  const interEl = $('intermission');
  if (interEl) {
    const onInterTap = (e) => {
      const b = e.target.closest('[data-inter]');
      if (!b || G.state !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      haptic(12);
      if (b.dataset.inter === 'shop' && !waveState.active && waveState.intermission > 0) openGameShop();
      else if (b.dataset.inter === 'wardrobe' && !waveState.active && waveState.intermission > 0)
        openGameWardrobe();
      else if (b.dataset.inter === 'skip' && !waveState.active && waveState.intermission > 0)
        waveState.intermission = 0.01;
    };
    interEl.addEventListener('touchstart', onInterTap, { passive: false });
    interEl.addEventListener('click', onInterTap);
  }

  const rotEl = $('rotateHint');
  if (rotEl) {
    const dismissRot = () => {
      _rotateDismissed = true;
      rotEl.classList.add('hidden');
    };
    rotEl.addEventListener('click', dismissRot);
    rotEl.addEventListener('touchstart', dismissRot, { passive: true });
  }
}

// Системная кнопка «Назад» в Android APK
window.__onAndroidBack = () => {
  if (terminal.opened) {
    closeTerminal();
    return;
  }
  if (ui.stack.length > 1) {
    ui.back();
    return;
  }
  if (G.state === 'playing') {
    pauseGame();
    return;
  }
  if (G.state === 'paused' && ui.stack[0] === 'pause') {
    G.resume();
  }
};

// Сворачивание / разворачивание приложения: останавливаем всю музыку и звуки в фоне!
window.__onAppVisibility = (visible) => {
  if (!visible) {
    resetTouchInputs();
    keys.clear();
    mouse.left = mouse.right = false;
    audio.setAppPaused(true);
    if (IS_MOBILE_DEVICE && G.state === 'playing') {
      pauseGame();
    }
  } else {
    audio.setAppPaused(false);
  }
};
document.addEventListener('visibilitychange', () => window.__onAppVisibility(!document.hidden));
window.addEventListener('pagehide', () => window.__onAppVisibility(false));
window.addEventListener('pageshow', () => {
  if (!document.hidden) window.__onAppVisibility(true);
});

// ======================= ВВОД =======================
window.addEventListener('keydown', (e) => {
  audio.init();
  if (e.code === 'Tab') e.preventDefault();
  // Терминал открыт: только Escape закрывает. T/Tab игнорируются,
  // чтобы не перехватывать букву «t» при наборе команд (напр. toxic, butcher).
  if (terminal.opened) {
    if (e.code === 'Escape') {
      closeTerminal();
    }
    return;
  }
  if (e.code === 'F5') {
    e.preventDefault();
    if (!e.repeat && G.state !== 'loading' && G.state !== 'splash') toggleCameraMode();
    return;
  }
  if (G.state === 'playing') {
    if (!e.repeat && e.code === 'KeyP') {
      pauseGame();
      return;
    }
    keys.add(e.code);
    if (e.repeat) return;
    if (/^Digit[1-4]$/.test(e.code)) selectSlot(+e.code.slice(5) - 1);
    if (e.code === 'KeyQ') selectSlot(W.lastSlot);
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyE') G.useRequested = true;
    if (e.code === 'KeyG') throwGrenade();
    if (e.code === 'KeyV' && W.quick < 0 && W.swing < 0 && W.def?.cat !== 'melee')
      meleeAttack(WEAPON_MAP.knife, true);
    if (e.code === 'KeyI' && W.inspect < 0 && W.reload <= 0 && W.switching <= 0 && !G.sprinting) {
      W.inspect = 0;
      W.inspectT = 3.0;
      mouse.left = mouse.right = false;
      audio.melee(null);
    }
    if (e.code === 'KeyH') {
      useMedkitAction();
    }
    if (e.code === 'KeyB') {
      if (!waveState.active && waveState.intermission > 0) openGameShop();
      else hud.notify('Магазин доступен только между волнами', '#ffaa33');
    }
    if (e.code === 'KeyO') {
      if (!waveState.active && waveState.intermission > 0) openGameWardrobe();
      else hud.notify('Магазин одежды доступен между волнами или через Паузу [P]', '#ffaa33');
    }
    if (e.code === 'Enter' && !waveState.active && waveState.intermission > 0) waveState.intermission = 0.01;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'Tab') openInventory();
    if (e.code === 'KeyT') {
      if (terminal.opened) closeTerminal();
      else openTerminal();
    }
  } else if (!e.repeat && e.code === 'KeyP' && G.state === 'paused' && ui.stack[0] === 'pause') {
    G.resume();
  } else if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyT') {
    if (terminal.opened) {
      closeTerminal();
      return;
    } else if (ui.top() === 'inventory') ui.back();
    else if (e.code === 'Escape' && ui.stack.length > 1) ui.back();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  resetTouchInputs();
  mouse.left = mouse.right = false;
});
window.addEventListener('mousemove', (e) => {
  if (G.state === 'playing' && document.pointerLockElement) {
    mouse.dx += e.movementX;
    mouse.dy += e.movementY;
  }
});
window.addEventListener('mousedown', (e) => {
  if (isTouchMode()) return;
  audio.init();
  if (G.state === 'playing' && document.pointerLockElement !== $('game')) {
    lockPointer();
    return;
  }
  if (G.state !== 'playing' || !document.pointerLockElement) return;
  if (e.button === 0) {
    mouse.left = true;
    W.firedThisPress = false;
  }
  if (e.button === 2) mouse.right = true;
});
window.addEventListener('mouseup', (e) => {
  if (isTouchMode()) return;
  if (e.button === 0) {
    mouse.left = false;
    W.firedThisPress = false;
  }
  if (e.button === 2) mouse.right = false;
});
window.addEventListener(
  'wheel',
  (e) => {
    if (G.state === 'playing') cycleWeapon(e.deltaY > 0 ? 1 : -1);
  },
  { passive: true },
);
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', () => {
  if (renderer) renderer.setSize(innerWidth, innerHeight);
  postfx?.setSize(innerWidth, innerHeight);
  camera.aspect = viewCamera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  viewCamera.updateProjectionMatrix();
  updateRotateHint();
});

// ---- выбор карты ----
const MAP_INFO = {
  map_newyork: {
    size: '≈155 × 165 м',
    area: '≈13700 м² проходимой площади',
    tag: 'НОВАЯ · ОГРОМНАЯ',
    desc: 'Современный мегаполис: объёмные многоэтажки с окнами, балконами и крышами, перекрёстки, тротуары, машины и деревья. Самая большая карта.',
  },
  map_oldstreet: {
    size: '≈113 × 140 м',
    area: '≈640 м² проходимой площади',
    tag: 'НОВАЯ',
    desc: 'Старая кирпичная улица: объёмные дома с карнизами и окнами, узкие проходы для ближнего боя.',
  },
  map_postwar: {
    size: '≈150 × 160 м',
    area: '≈6400 м² проходимой площади',
    tag: 'БОЛЬШАЯ',
    desc: 'Разрушенный войной город: широкие улицы, кварталы, баррикады, брошенные машины и завалы. Цельный пол по всей карте.',
  },
  map_city: {
    size: '≈73 × 90 м',
    area: 'плоская',
    tag: 'КЛАССИКА',
    desc: 'Заброшенная городская улица: машины, мусор и тесные переулки для ближнего боя.',
  },
};
function updateMenuMapChip() {
  const m = MAPS.find((x) => x.id === MAP_ID) || MAPS[0];
  const el = $('menuMapName');
  if (el) el.textContent = m.name;
  const ico = document.querySelector('.map-chip-ico');
  if (ico) {
    ico.style.backgroundImage = `url(img/maps/${m.id}.jpg)`;
    ico.classList.add('thumb');
  }
}
function renderMapCards() {
  const box = $('mapCards');
  if (!box) return;
  box.innerHTML = MAPS.map((m) => {
    const inf = MAP_INFO[m.id] || {};
    const cur = m.id === MAP_ID;
    return `<button class="map-card${cur ? ' current' : ''}" data-action="pickMap" data-map="${m.id}">
      <div class="mc-art ${m.id}"><span class="mc-icon"><svg class="ic"><use href="#i-map"/></svg></span><img src="img/maps/${m.id}.jpg" alt="" onerror="this.remove()" /><span class="mc-tag">${inf.tag || ''}</span></div>
      <div class="mc-body"><div class="mc-name">${m.name}</div><div class="mc-sub">${m.sub}</div>
      <div class="mc-desc">${inf.desc || ''}</div>
      <div class="mc-meta"><span><svg class="ic"><use href="#i-ruler"/></svg>${inf.size || '—'}</span><span><svg class="ic"><use href="#i-layers"/></svg>${inf.area || '—'}</span></div>
      <div class="mc-state">${cur ? '<svg class="ic"><use href="#i-check"/></svg>ВЫБРАНА' : 'ВЫБРАТЬ<svg class="ic"><use href="#i-chevron-right"/></svg>'}</div></div></button>`;
  }).join('');
}
updateMenuMapChip();

// кнопки меню
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  audio.init();
  const a = b.dataset.action;
  switch (a) {
    case 'play':
      ui.open('difficulty');
      break;
    case 'maps':
      renderMapCards();
      ui.open('maps');
      break;
    case 'pickMap': {
      const id = b.dataset.map;
      if (id && id !== MAP_ID) {
        setActiveMap(id, true);
        const card = b.closest('.map-card');
        if (card) card.classList.add('loading');
        setTimeout(() => location.reload(), 350);
      } else ui.back?.();
      break;
    }
    case 'shop':
    case 'wardrobe':
    case 'bestiary':
    case 'settings':
    case 'graphics':
    case 'controls':
    case 'credits':
    case 'inventory':
      ui.open(a);
      break;
    case 'exit':
      if (window.native?.quit) window.native.quit();
      else window.close();
      break;
    case 'resume':
      G.resume();
      break;
    case 'quitToMenu':
      G.toMenu();
      break;
    case 'retry':
      G.startGame(G.diffKey);
      break;
  }
});
G.modelReport = () => {
  for (const w of WEAPONS) {
    const cm = customModels['weapon_' + w.id];
    if (cm)
      try {
        cloneCustomWeapon(cm, w.vmLen, 'weapon_' + w.id, w.cat === 'melee');
      } catch (e) {
        modelInfo['weapon_' + w.id].error = e.message;
      }
  }
  for (const t of Object.keys(ZOMBIE_TYPES)) {
    const cm = customModels['zombie_' + t];
    if (cm)
      try {
        const m = cloneCustomZombie(cm, 1.85, 'zombie_' + t, ZOMBIE_TYPES[t]);
        m.mixer?.update(0.5);
      } catch (e) {
        modelInfo['zombie_' + t].error = e.message;
      }
  }
  for (const o of PLAYER_OUTFITS) {
    const key = 'player_' + o.id;
    if (customModels[key]) {
      try {
        const pm = clonePlayerModel(o, 1.78);
        pm.setWeapon(WEAPON_MAP.ak47 || WEAPONS[0]);
        pm.update(0.25, { speed: 4.8, sprint: true, onGround: true, pitch: 0.1 });
        modelInfo[key].playerReady = pm.isCustom;
      } catch (e) {
        (modelInfo[key] ||= {}).error = e.message;
      }
    }
  }
  if (customModels.prop_grenade) {
    try {
      const gm = cloneGrenadeModel(0.22, true);
      modelInfo.prop_grenade.grenadeReady = gm.children.length > 0;
    } catch (e) {
      (modelInfo.prop_grenade ||= {}).error = e.message;
    }
  }
  return modelInfo;
};
G.debugSpawn = (type, x, z) => {
  const zb = new Zombie(type, new THREE.Vector3(x, 0, z), G);
  zb.spawnT = 0;
  zb.mesh.position.y = 0;
  if (world) {
    zb.resolve(G);
    zb.resolve(G);
  }
  zb.mesh.rotation.y = Math.atan2(player.pos.x - zb.pos.x, player.pos.z - zb.pos.z);
  for (const m of zb.model.hit) zombieMeshes.push(m);
  G.zombies.push(zb);
  if (zb.def?.boss) {
    G.boss = zb;
    showBossBar(zb);
  }
  if (G.inGame) updateHud(0);
  return zb;
};
G.terminalAudit = () => {
  const wasPlaying = G.state === 'playing';
  if (wasPlaying) openTerminal();
  const zBefore = G.zombies.length;
  terminal.execute('/zombie walker');
  const zAfter = G.zombies.length;
  const spawnedWhilePaused = G.state === 'paused' && zAfter === zBefore + 1;
  if (zAfter > zBefore) {
    const testZ = G.zombies.pop();
    testZ?.dispose(G);
  }
  selectSlot(1, true);
  terminal.execute('/set infinity ammo on');
  const infOn = G.infiniteAmmo === true && $('hudMag')?.textContent === '∞';
  const magFull = W.inv.glock?.mag;
  fireOnce();
  const infKeptMag = W.inv.glock?.mag === magFull;
  terminal.execute('/set infinity ammo off');
  const infOff = G.infiniteAmmo === false;
  fireOnce();
  const normalConsumed = W.inv.glock?.mag === magFull - 1;
  for (const t of effects?.tracers || []) {
    t.life = 0;
    t.mesh.visible = false;
  } // тестовые выстрелы не оставляют трассер в кадре
  W.inv.glock.mag = magFull;
  updateHud(0);
  if (terminal.opened) closeTerminal();
  return {
    termOk: spawnedWhilePaused && infOn && infKeptMag && infOff && normalConsumed,
    spawnedWhilePaused,
    infOn,
    infKeptMag,
    infOff,
    normalConsumed,
  };
};
G.cameraDir = (out, spread = 0) => cameraDir(out, spread);
G.debugDrop = (kind, x, z) => dropPickup(kind, { x, z }, 0);
G.debugFire = () => {
  const st = W.inv[W.def.id];
  if (st) st.mag = Math.max(1, st.mag);
  fireOnce();
  return true;
};
G.debugClearTracers = () => {
  for (const t of effects?.tracers || []) {
    t.life = 0;
    t.mesh.visible = false;
  }
  return true;
};
G.debugShoot = (x, y, z, dx, dy, dz, range = 200) => {
  ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize());
  ray.far = range;
  _shootTargets.length = 0;
  world.rayHits(ray, _shootTargets);
  _shootTargets.push(world.ground);
  for (const m of zombieMeshes) _shootTargets.push(m);
  return ray
    .intersectObjects(_shootTargets, false)
    .slice(0, 4)
    .map((h) => ({
      d: +h.distance.toFixed(2),
      part: h.object.userData.part ?? null,
      z: h.object.userData.zombie ? h.object.userData.zombie.def.id : null,
      kind: h.object.userData.rayNoGrid
        ? 'ground'
        : h.object.userData.part !== undefined
          ? 'zombie'
          : 'proxy',
    }));
};
G.notifySaveReset = () => {
  ui.updateMenuStats();
};

// ======================= ГЛАВНЫЙ ЦИКЛ =======================
let _shadowFrame = 0;
// тени отбрасывают только ближайшие зомби (skinned-меши в shadow-pass — самая дорогая часть кадра)
let _zShadowT = 0;
const _zShadowList = [];
function updateZombieShadows(dt) {
  _zShadowT -= dt;
  if (_zShadowT > 0) return;
  _zShadowT = 0.3;
  _zShadowList.length = 0;
  for (const z of G.zombies) {
    if (!z.model?.root) continue;
    if (!z._shadowMeshes) {
      z._shadowMeshes = [];
      z.model.root.traverse((o) => {
        if (o.isMesh && o.castShadow) z._shadowMeshes.push(o);
      });
    }
    z._camD = (z.pos.x - camera.position.x) ** 2 + (z.pos.z - camera.position.z) ** 2;
    _zShadowList.push(z);
  }
  _zShadowList.sort((a, b) => a._camD - b._camD);
  const maxCasters = settings.quality === 'ultra' ? 10 : settings.quality === 'high' ? 6 : 3;
  for (let i = 0; i < _zShadowList.length; i++) {
    const z = _zShadowList[i];
    const on = i < maxCasters && z._camD < 26 * 26;
    if (z._shadowOn === on) continue;
    z._shadowOn = on;
    for (const m of z._shadowMeshes) m.castShadow = on;
  }
}
let last = performance.now();
let fpsAcc = 0,
  fpsFrames = 0;
let _loopRunning = false;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = G.debugFreeze ? 0 : Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc > 0.5) {
    $('fps').textContent = `${Math.round(fpsFrames / fpsAcc)} FPS`;
    fpsAcc = 0;
    fpsFrames = 0;
  }
  if (G.state === 'playing' || G.state === 'menu') updateDynRes(dt);
  bus.emit(EVENTS.TICK, { dt, state: G.state });
  updateZombieShadows(dt);

  if (G.state === 'playing' || G.state === 'dead') {
    G.stats.time += G.state === 'playing' ? dt : 0;
    zombieMeshes.length = 0;
    for (const z of G.zombies)
      if (!z.dead && z.spawnT <= 0) for (const m of z.model.hit) zombieMeshes.push(m);
    if (G.state === 'playing') {
      updatePlayer(dt);
      updateWeapon(dt);
      updateWaves(dt);
    } else {
      // камера падает / падение персонажа
      G.deadT += dt;
      if (settings.cameraMode === 'third' && playerAvatar) {
        playerAvatar.root.visible = true;
        playerAvatar.update(dt, { dead: true, deadT: G.deadT });
        positionThirdPersonCamera(
          player.pos.x,
          player.feet + 1.15,
          player.pos.z,
          Math.max(-0.55, player.pitch - 0.18),
          player.yaw,
          0,
        );
      } else {
        player.eye = lerp(player.eye, 0.25, Math.min(1, dt * 3));
        camera.position.y = player.feet + player.eye;
        camera.rotation.z = lerp(camera.rotation.z, 1.2, Math.min(1, dt * 2));
      }
      viewHolder.position.y = lerp(viewHolder.position.y, -1, dt * 3);
      if (G.deadT > 3) {
        showGameOver();
        viewHolder.position.y = 0;
      }
    }
    flow.t -= dt;
    flow.age += dt;
    if (flow.t <= 0) {
      flow.t = 0.3;
      const N = world.N,
        cell =
          clamp(Math.floor(player.pos.z + HALF), 0, N - 1) * N +
          clamp(Math.floor(player.pos.x + HALF), 0, N - 1);
      if (cell !== flow.cell || flow.age > 2) computeFlow();
    }
    for (let i = G.zombies.length - 1; i >= 0; i--) {
      const z = G.zombies[i];
      if (!z.update(dt, G)) {
        z.dispose(G);
        G.zombies.splice(i, 1);
      }
    }
    updateProjectiles(dt);
    updatePickups(dt);
    updateHud(dt);
    world?.update(dt, camera.position);
    effects?.update(dt);
  } else if (G.state === 'menu' || G.state === 'splash') {
    if (G.state === 'menu') updateMenu(dt);
    else {
      camera.position.set(0, 6, 26);
      camera.lookAt(0, 2, 0);
    }
    world?.update(dt, camera.position);
    effects?.update(dt);
  } else if (G.state === 'gameover') {
    for (let i = G.zombies.length - 1; i >= 0; i--) {
      const z = G.zombies[i];
      if (!z.update(dt, G)) {
        z.dispose(G);
        G.zombies.splice(i, 1);
      }
    }
    world?.update(dt, camera.position);
    effects?.update(dt);
  }

  // тени и купол неба с Кровавой Луной следуют за камерой
  if (world) {
    if (world.skyGroup) world.skyGroup.position.set(camera.position.x, 0, camera.position.z);
    const ml = world.moonLight;
    const cx = Math.round(camera.position.x / 4) * 4,
      cz = Math.round(camera.position.z / 4) * 4;
    ml.position.set(cx + MOON_OFFSET.x, MOON_OFFSET.y, cz + MOON_OFFSET.z);
    ml.target.position.set(cx, 0, cz);
    ml.target.updateMatrixWorld();
  }

  if (renderer) {
    if (settings.shadows && (_shadowFrame = (_shadowFrame + 1) % 2) === 0)
      renderer.shadowMap.needsUpdate = true;
    // В виде от 3-го лица руки/оружие от 1-го лица НЕ рисуются на экране — оружие находится только в руках 3D-персонажа
    const drawView =
      !isThirdPersonView() &&
      settings.cameraMode !== 'third' &&
      (G.state === 'playing' ||
        G.state === 'dead' ||
        G.state === 'paused' ||
        G.state === 'shop' ||
        G.state === 'wardrobe');
    let done = false;
    if (postfx) {
      try {
        postfx.render(dt, {
          drawView,
          hurt: Math.min(0.6, hud.dmgFlash || 0),
          blur: settings.motionBlur && G.state === 'playing' ? (settings.motionBlurAmt ?? 0.7) : 0,
        });
        done = true;
      } catch (e) {
        console.warn('[postfx] сбой, прямой рендер:', e);
        postfx = null;
        G.postfx = null;
      }
    }
    if (!done) {
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(scene, camera);
      if (drawView) {
        renderer.clearDepth();
        renderer.render(viewScene, viewCamera);
      }
    }
    bus.emit('x:frame', { dt, state: G.state });
  }
}

// ======================= ПРОГРЕВ =======================
// Быстрый стартовый прогрев без блокировки экрана загрузки на 100%, + плавный фоновый догрев остальных пушек на ПК
const warmKeep = [];
function scheduleBackgroundWarmup() {
  if (IS_MOBILE_DEVICE) return;
  const rest = WEAPONS.filter((w) => !vmCache.has(w.id));
  let idx = 0;
  const step = () => {
    if (idx >= rest.length) return;
    if (G.state === 'splash' || G.state === 'menu') {
      const w = rest[idx++];
      if (!vmCache.has(w.id)) {
        try {
          vmCache.set(w.id, makeViewmodel(w));
        } catch (e) {
          /* ignore */
        }
      }
    }
    setTimeout(step, 90);
  };
  setTimeout(step, 400);
}
async function warmup() {
  const t0 = performance.now();
  try {
    G.warmViewmodels(false);
    camera.position.set(0, 6, 26);
    camera.lookAt(0, 2, 0);
    camera.updateMatrixWorld();
    const types = ['walker', 'runner', 'crawler', 'spitter'];
    const tmp = [];
    types.forEach((t, i) => {
      const a = (i / types.length) * Math.PI * 2;
      const z = new Zombie(t, new THREE.Vector3(Math.cos(a) * 7, 0, 12 + Math.sin(a) * 5), G);
      z.mesh.position.y = 0;
      z.spawnT = 0;
      tmp.push(z);
    });
    const pk = ['ammo', 'health', 'money', 'armor', 'grenade'].map((k, i) => {
      const m = buildPickup(k);
      m.position.set(i - 2, 0, 18);
      scene.add(m);
      return m;
    });
    renderer?.compile(scene, camera);
    for (const z of tmp) {
      scene.remove(z.mesh);
      warmKeep.push(z.model.mats);
    }
    for (const m of pk) scene.remove(m);
    scheduleBackgroundWarmup();
  } catch (e) {
    console.warn('warmup', e);
  }
  console.log(`Прогрев шейдеров: ${Math.round(performance.now() - t0)} мс`);
}

// ======================= УСТАНОВКА КОМПОНЕНТОВ (визуальный загрузочный экран) =======================
const INSTALL_STEPS = [
  {
    name: 'WebGL GPU',
    detail: 'Рендерер · 3D-сцена',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"/><polyline points="3.3 7 12 12 20.7 7"/><line x1="12" y1="22" x2="12" y2="12"/></svg>`,
  },
  {
    name: 'Web Audio',
    detail: 'Звуки · Саундтрек',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>`,
  },
  {
    name: 'Сектор 04',
    detail: 'Карта · Освещение',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="3" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="21"/><line x1="3" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="21" y2="12"/></svg>`,
  },
  {
    name: '3D-Арсенал',
    detail: 'Модели оружия .glb',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><line x1="12" y1="1" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="1" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="23" y2="12"/></svg>`,
  },
  {
    name: 'Орда мутантов',
    detail: '16 типов · Боссы',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.3"/><path d="M9.5 4.5a5.5 5.5 0 0 1 5 0"/><path d="M4.3 15.5a5.5 5.5 0 0 1 2.5-4.3"/><path d="M19.7 15.5a5.5 5.5 0 0 0-2.5-4.3"/><circle cx="12" cy="12" r="9.5" stroke-dasharray="4 3"/></svg>`,
  },
  {
    name: 'Шейдеры PBR',
    detail: 'Компиляция GPU',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  },
];
let _installTimers = [];
let _installRows = [];
let _installDone = false;
function _installClearTimers() {
  _installTimers.forEach(clearTimeout);
  _installTimers = [];
}
function _installSetPct(p) {
  const clamped = clamp(p, 0, 100);
  const bar = $('installBar'),
    pct = $('installPct');
  if (bar) bar.style.width = clamped + '%';
  if (pct) pct.textContent = Math.round(clamped) + '%';
}
function _installSetTelemetry(fileName, loadedCnt, totalCnt) {
  const ticker = $('loadFileTicker');
  const cnt = $('loadAssetCount');
  if (ticker && fileName) ticker.textContent = `${fileName}.glb`;
  if (cnt && totalCnt > 0) cnt.textContent = `3D-АССЕТЫ: ${loadedCnt} / ${totalCnt}`;
}
function _installAddRow(step) {
  const list = $('installList');
  if (!list) return null;
  const row = document.createElement('div');
  row.className = 'install-row';
  row.innerHTML =
    `<div class="ir-head">` +
    `<span class="ir-icon">${step.icon}</span>` +
    `<div class="ir-text"><span class="ir-name">${step.name}</span><span class="ir-detail">${step.detail}</span></div>` +
    `<span class="ir-state wait">ОЖИД.</span>` +
    `</div>` +
    `<div class="ir-bar"><div class="ir-fill"></div></div>`;
  list.appendChild(row);
  return row;
}
function startInstall() {
  _installClearTimers();
  _installRows = [];
  const list = $('installList');
  if (list) {
    list.innerHTML = '';
    for (const step of INSTALL_STEPS) _installRows.push(_installAddRow(step));
  }
  const status = $('installStatus');
  if (status) status.textContent = 'Подготовка среды…';
  _installSetPct(0);
  _installBeginStep(0, 'Инициализация графики WebGL…');
}
function _installBeginStep(idx, statusText) {
  const row = _installRows[idx];
  if (row && !row.classList.contains('done')) {
    row.classList.add('active');
    const fill = row.querySelector('.ir-fill');
    const st = row.querySelector('.ir-state');
    if (fill) fill.style.width = '55%';
    if (st) {
      st.classList.remove('wait');
      st.textContent = 'ЗАГРУЗКА';
    }
  }
  const status = $('installStatus');
  if (status && statusText) status.textContent = statusText;
}
function _installCompleteStep(idx, pct, nextStatus) {
  for (let k = 0; k <= idx; k++) {
    const row = _installRows[k];
    if (!row) continue;
    row.classList.remove('active');
    row.classList.add('done');
    const fill = row.querySelector('.ir-fill');
    const st = row.querySelector('.ir-state');
    if (fill) fill.style.width = '100%';
    if (st) {
      st.classList.remove('wait');
      st.textContent = 'ГОТОВО';
    }
  }
  _installSetPct(pct);
  if (idx + 1 < INSTALL_STEPS.length) _installBeginStep(idx + 1, nextStatus);
  else if (nextStatus) {
    const status = $('installStatus');
    if (status) status.textContent = nextStatus;
  }
}
function finishInstall() {
  if (_installDone) return;
  _installDone = true;
  _installClearTimers();
  const list = $('installList');
  if (list) {
    const have = list.querySelectorAll('.install-row').length;
    for (let k = have; k < INSTALL_STEPS.length; k++) _installAddRow(INSTALL_STEPS[k]);
    list.querySelectorAll('.install-row').forEach((row) => {
      row.classList.remove('active');
      row.classList.add('done');
      const fill = row.querySelector('.ir-fill');
      if (fill) fill.style.width = '100%';
      const state = row.querySelector('.ir-state');
      if (state) {
        state.classList.remove('wait');
        state.textContent = 'ГОТОВО';
      }
    });
  }
  _installSetPct(100);
  const status = $('installStatus');
  if (status) status.textContent = 'Готово к бою!';
  if (!_loopRunning) {
    _loopRunning = true;
    last = performance.now();
    requestAnimationFrame((t) => {
      last = t;
      loop(t);
    });
  }
  if (G.state === 'loading') runSplash();
  const ld = $('loading');
  if (ld) {
    ld.classList.add('fade-out');
    setTimeout(() => {
      window.__stopLoadingFx?.();
      ld.classList.add('hidden');
      ld.style.display = 'none';
    }, 340);
  }
}

// ======================= ЗАПУСК =======================
const nextFrame = () => new Promise((r) => setTimeout(r, 12));

const MAP_PROP_IDS = [
  'prop_barrel',
  'prop_barrel_bio',
  'prop_grenade',
  'prop_medkit',
  'prop_ammo_box',
  'prop_armor_vest',
];
async function boot() {
  // Страховочный таймер: даже при зависании внешних ресурсов экран загрузки гарантированно завершится
  const watchdog = setTimeout(() => {
    if (!_installDone) {
      console.warn('[boot] сработал страховочный таймер завершения загрузки');
      finishInstall();
    }
  }, 46000);

  try {
    startInstall();
    await nextFrame();

    try {
      createRenderer();
      hud.init();
      ui.init(G);
      window.ui = ui;
      window.terminal = terminal;
      try {
        initFeatures();
      } catch (e) {
        console.error('[boot] features:', e);
      }
      initTouchControls();
      G.applySettings('all');
    } catch (e) {
      console.error('[boot] renderer/ui:', e);
    }
    _installCompleteStep(0, 14, 'Запуск звукового движка…');
    await nextFrame();

    try {
      audio.init();
    } catch (e) {
      console.warn('[boot] audio:', e);
    }
    _installCompleteStep(1, 22, 'Загрузка 3D-карты, транспорта и окружения…');
    await nextFrame();

    let propsLoadedCnt = 0;
    try {
      if (renderer) {
        try {
          const pm = new THREE.PMREMGenerator(renderer);
          setModelEnvMap(pm.fromScene(new RoomEnvironment(), 0.04).texture); // оружие: студийные блики
          pm.dispose();
          setWorldEnvMap(buildCityEnvironment(renderer)); // город, машины, зомби: отражения ночного неба и огней
        } catch (e) {
          console.warn('[boot] envMap:', e);
        }
      }
      // готовая карта Sketchfab: если скачана — заменяет процедурный город, и тяжёлые здания/машины не нужны
      try {
        const st0 = $('installStatus');
        if (st0)
          st0.textContent = `Загрузка 3D-карты «${(MAPS.find((m) => m.id === MAP_ID) || MAPS[0]).name}»…`;
        await Promise.race([
          loadCustomModels([MAP_ID], (d, t, n) => _installSetTelemetry(n, d, t)),
          new Promise((r) => setTimeout(r, 30000)),
        ]);
        // запасной вариант: если выбранная карта не загрузилась — старая карта улицы
        if (!customModels[MAP_ID] && MAP_ID !== 'map_city') {
          console.warn('[boot] карта', MAP_ID, 'не загрузилась — map_city');
          setActiveMap('map_city');
          updateMenuMapChip();
          await Promise.race([
            loadCustomModels([MAP_ID], (d, t, n) => _installSetTelemetry(n, d, t)),
            new Promise((r) => setTimeout(r, 15000)),
          ]);
        }
      } catch (e) {
        console.warn('[boot] map:', e);
      }
      const propIds = customModels[MAP_ID] ? MAP_PROP_IDS : PROP_IDS;
      const propPromise = loadCustomModels(propIds, (done, total, name) => {
        propsLoadedCnt = done;
        const ratio = total > 0 ? done / total : 1;
        _installSetPct(22 + ratio * 22);
        _installSetTelemetry(
          name,
          done,
          total + WEAPONS.length + Object.keys(ZOMBIE_TYPES).length + PLAYER_OUTFITS.length,
        );
        const fill = _installRows[2]?.querySelector('.ir-fill');
        if (fill && !_installRows[2]?.classList.contains('done'))
          fill.style.width = Math.round(20 + ratio * 78) + '%';
        const st = $('installStatus');
        if (st) st.textContent = `Загрузка 3D-архитектуры и объектов карты (${done}/${total})…`;
      });
      await Promise.race([propPromise, new Promise((r) => setTimeout(() => r([]), 18000))]);
      const st = $('installStatus');
      if (st) st.textContent = 'Сборка кварталов, укрытий и освещения…';
      buildLevel();
    } catch (e) {
      console.error('[boot] buildLevel:', e);
    }
    _installCompleteStep(2, 46, 'Загрузка PBR-арсенала и персонажей…');
    await nextFrame();

    try {
      const ids = [
        ...WEAPONS.map((w) => 'weapon_' + w.id),
        ...Object.keys(ZOMBIE_TYPES).map((t) => 'zombie_' + t),
        ...PLAYER_OUTFITS.map((o) => 'player_' + o.id),
      ];
      const modelPromise = loadCustomModels(ids, (done, total, name) => {
        const ratio = total > 0 ? done / total : 1;
        _installSetPct(46 + ratio * 42);
        _installSetTelemetry(name, propsLoadedCnt + done, propsLoadedCnt + total);
        const st = $('installStatus');
        if (ratio < 0.62) {
          const fill = _installRows[3]?.querySelector('.ir-fill');
          if (fill) fill.style.width = Math.round(15 + (ratio / 0.62) * 85) + '%';
          if (st) st.textContent = `Загрузка 3D-арсенала PBR (${done}/${total})…`;
        } else {
          if (_installRows[3] && !_installRows[3].classList.contains('done')) {
            _installCompleteStep(3, 46 + ratio * 42, `Загрузка оперативников и мутантов (${done}/${total})…`);
          } else if (st) {
            st.textContent = `Загрузка оперативников и мутантов (${done}/${total})…`;
          }
          const fill = _installRows[4]?.querySelector('.ir-fill');
          if (fill && !_installRows[4]?.classList.contains('done')) {
            fill.style.width = Math.round(20 + ((ratio - 0.62) / 0.38) * 80) + '%';
          }
        }
      });
      let modelsDone = false;
      modelPromise
        .finally(() => {
          G.modelsLoaded = true;
        })
        .catch(() => {});
      modelPromise
        .then(() => {
          // модели, догрузившиеся после таймаута, тоже должны попасть в руки (иначе остаются процедурные пушки)
          if (modelsDone) return;
          modelsDone = true;
          vmCache.clear();
          if (W.def) buildViewmodel();
          if (playerAvatar || settings.cameraMode === 'third') ensurePlayerAvatar(true);
        })
        .catch(() => {});
      const loaded = await Promise.race([modelPromise, new Promise((r) => setTimeout(() => r([]), 30000))]);
      if (loaded.length) modelsDone = true;
      if (loaded.length) console.log('Пользовательские модели:', loaded.length);
      // Пересобрать кэш рук и оружия, чтобы гарантированно использовались загруженные .glb модели
      vmCache.clear();
      if (W.def) buildViewmodel();
      if (playerAvatar || settings.cameraMode === 'third') ensurePlayerAvatar(true);
    } catch (e) {
      console.warn('[boot] models:', e);
    }
    _installCompleteStep(4, 90, 'Компиляция шейдеров PBR…');
    await nextFrame();

    try {
      await warmup();
    } catch (e) {
      console.warn('[boot] warmup:', e);
    }
    _installCompleteStep(5, 98, 'Готовность периметра…');

    try {
      if (settings.fullscreen && window.native) setFullscreen(true);
    } catch (e) {
      /* ignore */
    }
  } catch (err) {
    console.error('[boot] непредвиденная ошибка:', err);
  } finally {
    clearTimeout(watchdog);
    finishInstall();
  }
}
boot();
