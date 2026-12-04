// Настройки игры и сохранение прогресса (localStorage)

export const GRAPHICS_PRESETS = {
  low: {
    resScale: 0.6,
    shadows: false,
    shadowRes: 512,
    antialias: false,
    viewDist: 70,
    particles: 0.35,
    bloodDecals: false,
    dynLights: false,
    maxZombies: 18,
    postfx: false,
    bloom: false,
    ao: false,
    motionBlur: false,
  },
  medium: {
    resScale: 0.85,
    shadows: true,
    shadowRes: 1024,
    antialias: false,
    viewDist: 100,
    particles: 0.65,
    bloodDecals: true,
    dynLights: true,
    maxZombies: 24,
    postfx: true,
    bloom: true,
    ao: false,
    motionBlur: false,
  },
  high: {
    resScale: 1.0,
    shadows: true,
    shadowRes: 2048,
    antialias: true,
    viewDist: 140,
    particles: 1.0,
    bloodDecals: true,
    dynLights: true,
    maxZombies: 30,
    postfx: true,
    bloom: true,
    ao: false,
    motionBlur: true,
  },
  ultra: {
    resScale: 1.25,
    shadows: true,
    shadowRes: 4096,
    antialias: true,
    viewDist: 180,
    particles: 1.5,
    bloodDecals: true,
    dynLights: true,
    maxZombies: 36,
    postfx: true,
    bloom: true,
    ao: true,
    motionBlur: true,
  },
};

export const IS_MOBILE_DEVICE =
  typeof window !== 'undefined' &&
  (!!window.androidNative ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    ((navigator.maxTouchPoints || 0) > 0 &&
      Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 920));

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
  cameraMode: 'first', // 'first' | 'third'
  quality: INITIAL_QUALITY,
  ...GRAPHICS_PRESETS[INITIAL_QUALITY],
  brightness: 1.0,
  resolution: 'auto', // ширина кадра в px или 'auto'
  motionBlurAmt: 0.7,
  showFps: false,
  dynRes: true,
  fullscreen: true,
};

export function isTouchMode() {
  if (settings.touchControls === 'on') return true;
  if (settings.touchControls === 'off') return false;
  return IS_MOBILE_DEVICE;
}

export const DIFFICULTY = {
  easy: { name: 'Лёгкая', zHp: 0.7, zDmg: 0.6, zSpeed: 0.9, count: 0.8, money: 1.0 },
  normal: { name: 'Нормальная', zHp: 1.0, zDmg: 1.0, zSpeed: 1.0, count: 1.0, money: 1.0 },
  hard: { name: 'Сложная', zHp: 1.35, zDmg: 1.4, zSpeed: 1.1, count: 1.25, money: 1.3 },
  nightmare: { name: 'Кошмар', zHp: 1.8, zDmg: 2.0, zSpeed: 1.2, count: 1.5, money: 1.7 },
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
// новые графические опции (v1.2.5) у старых сохранений берём из их пресета (на «Низком» пост-обработка не включится сама)
try {
  const raw = JSON.parse(localStorage.getItem('zs_settings_v1') || '{}');
  const P = GRAPHICS_PRESETS[settings.quality] || (settings.resScale <= 0.7 ? GRAPHICS_PRESETS.low : null);
  if (P) for (const k of ['postfx', 'bloom', 'ao', 'motionBlur']) if (!(k in raw)) settings[k] = P[k];
} catch (e) {
  /* нет storage */
}
export function saveSettings() {
  localStorage.setItem('zs_settings_v1', JSON.stringify(settings));
}
export function resetSettings() {
  Object.assign(settings, structuredClone(DEFAULTS));
  saveSettings();
}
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
export function persist() {
  localStorage.setItem('zs_save_v1', JSON.stringify(save));
}
export function resetSave() {
  Object.assign(save, structuredClone(SAVE_DEFAULTS));
  persist();
}

export const PLAYER_OUTFITS = [
  {
    id: 'ksk',
    name: 'Оперативник KSK',
    cat: 'Штурмовой отряд',
    price: 0,
    desc: 'Армейский камуфляж «Флектарн», тактический шлем и полевой ранец бойца спецназначения. Базовый комплект зачистки.',
    palette: {
      cloth: 0x4b5838,
      vest: 0x2f3824,
      pants: 0x38422b,
      helmet: 0x3b462e,
      skin: 0xd2a684,
      visor: 0x1b221a,
    },
  },
  {
    id: 'swat',
    name: 'Штурмовик SWAT',
    cat: 'Городской спецназ',
    price: 500,
    desc: 'Тёмно-синяя городская форма спецподразделения с усиленным бронежилетом, наколенниками и штурмовой балаклавой.',
    palette: {
      cloth: 0x1e2838,
      vest: 0x12161f,
      pants: 0x18202c,
      helmet: 0x151a24,
      skin: 0xc89e7e,
      visor: 0x22364a,
    },
  },
  {
    id: 'specops',
    name: 'Агент Разведки',
    cat: 'Ночные операции',
    price: 1200,
    desc: 'Облегчённый стелс-комбинезон секретного подразделения с тактическими очками ночного видения и разгрузкой.',
    palette: {
      cloth: 0x2b2d35,
      vest: 0x1b1d24,
      pants: 0x20222a,
      helmet: 0x24343f,
      skin: 0xdcb294,
      visor: 0x2ce89a,
    },
  },
  {
    id: 'hazmat',
    name: 'Ликвидатор РХБЗ',
    cat: 'Биозащита',
    price: 2200,
    desc: 'Герметичный оранжевый скафандр биозащиты с панорамным забралом и баллонами дыхательной смеси для красной зоны.',
    palette: {
      cloth: 0xd45b18,
      vest: 0x3a322c,
      pants: 0xb84a12,
      helmet: 0xe07020,
      skin: 0xc89e7e,
      visor: 0x38d4ff,
    },
  },
];
export const OUTFIT_MAP = Object.fromEntries(PLAYER_OUTFITS.map((o) => [o.id, o]));

const WARDROBE_DEFAULTS = {
  owned: ['ksk'],
  equipped: 'ksk',
};
export const wardrobe = load('zs_wardrobe_v1', WARDROBE_DEFAULTS);
if (!Array.isArray(wardrobe.owned) || !wardrobe.owned.includes('ksk')) {
  wardrobe.owned = ['ksk', ...(Array.isArray(wardrobe.owned) ? wardrobe.owned : [])];
}
if (!OUTFIT_MAP[wardrobe.equipped] || !wardrobe.owned.includes(wardrobe.equipped)) {
  wardrobe.equipped = 'ksk';
}
export function persistWardrobe() {
  localStorage.setItem('zs_wardrobe_v1', JSON.stringify(wardrobe));
}
export function resetWardrobe() {
  Object.assign(wardrobe, structuredClone(WARDROBE_DEFAULTS));
  persistWardrobe();
}
