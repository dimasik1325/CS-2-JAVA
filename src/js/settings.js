// Настройки игры и сохранение прогресса (localStorage)

export const GRAPHICS_PRESETS = {
  low:    { resScale: 0.6,  shadows: false, shadowRes: 512,  antialias: false, viewDist: 70,  particles: 0.35, bloodDecals: false, dynLights: false, maxZombies: 18 },
  medium: { resScale: 0.85, shadows: true,  shadowRes: 1024, antialias: false, viewDist: 100, particles: 0.65, bloodDecals: true,  dynLights: true,  maxZombies: 24 },
  high:   { resScale: 1.0,  shadows: true,  shadowRes: 2048, antialias: true,  viewDist: 140, particles: 1.0,  bloodDecals: true,  dynLights: true,  maxZombies: 30 },
  ultra:  { resScale: 1.25, shadows: true,  shadowRes: 4096, antialias: true,  viewDist: 180, particles: 1.5,  bloodDecals: true,  dynLights: true,  maxZombies: 36 },
};

export const IS_MOBILE_DEVICE = typeof window !== 'undefined' && (
  !!window.androidNative ||
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
  ((navigator.maxTouchPoints || 0) > 0 && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 920)
);

const INITIAL_QUALITY = IS_MOBILE_DEVICE ? 'medium' : 'high';

const DEFAULTS = {
  // звук
  masterVol: 0.8,
  musicVol: 0.55,
  sfxVol: 0.85,
  // управление / геймплей
  sensitivity: 1.0,
  touchControls: 'auto', // 'auto' | 'on' | 'off'
  touchSens: 1.0,
  touchAutoSprint: true,
  fov: 75,
  invertY: false,
  difficulty: 'normal',
  crosshairColor: '#3dff7a',
  showHitmarkers: true,
  cameraShake: true,
  // графика
  quality: INITIAL_QUALITY,
  ...GRAPHICS_PRESETS[INITIAL_QUALITY],
  brightness: 1.0,
  showFps: false,
  fullscreen: true,
};

export function isTouchMode() {
  if (settings.touchControls === 'on') return true;
  if (settings.touchControls === 'off') return false;
  return IS_MOBILE_DEVICE;
}

export const DIFFICULTY = {
  easy:      { name: 'Лёгкая',   zHp: 0.7, zDmg: 0.6, zSpeed: 0.9,  count: 0.8, money: 1.0 },
  normal:    { name: 'Нормальная', zHp: 1.0, zDmg: 1.0, zSpeed: 1.0, count: 1.0, money: 1.0 },
  hard:      { name: 'Сложная',  zHp: 1.35, zDmg: 1.4, zSpeed: 1.1, count: 1.25, money: 1.3 },
  nightmare: { name: 'Кошмар',   zHp: 1.8, zDmg: 2.0, zSpeed: 1.2,  count: 1.5, money: 1.7 },
};

function load(key, def) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(def);
    return Object.assign(structuredClone(def), JSON.parse(raw));
  } catch (e) {
    return structuredClone(def);
  }
}

export const settings = load('zs_settings_v1', DEFAULTS);
export function saveSettings() { localStorage.setItem('zs_settings_v1', JSON.stringify(settings)); }
export function resetSettings() { Object.assign(settings, structuredClone(DEFAULTS)); saveSettings(); }
export function applyPreset(name) {
  const p = GRAPHICS_PRESETS[name];
  if (!p) return;
  settings.quality = name;
  Object.assign(settings, p);
}

const SAVE_DEFAULTS = {
  money: 750,
  owned: ['knife', 'glock'],
  loadout: ['knife', 'glock', null, null],
  upgrades: {},
  supplies: { medkits: 1, grenades: 2, armor: 0 },
  best: { wave: 0, kills: 0, score: 0 },
  totalKills: 0,
};
export const save = load('zs_save_v1', SAVE_DEFAULTS);
export function persist() { localStorage.setItem('zs_save_v1', JSON.stringify(save)); }
export function resetSave() { Object.assign(save, structuredClone(SAVE_DEFAULTS)); persist(); }
