// =============================================================================
// Постоянное хранилище профиля (мета-прогрессия)
// -----------------------------------------------------------------------------
// Обычное сохранение игры (zs_save_v1) сбрасывается в начале каждого забега.
// Мета-прогрессия — опыт, звания, достижения, испытания, навыки, обвесы,
// статистика карьеры — хранится отдельно и переживает забеги.
// Хранилище версионировано: при изменении структуры добавляется миграция.
// =============================================================================

export const PROFILE_KEY = 'zs_profile_v1';
export const PROFILE_VERSION = 3;

/** Значения профиля по умолчанию. */
export function defaultProfile() {
  return {
    version: PROFILE_VERSION,
    created: Date.now(),
    name: 'Оперативник',
    xp: 0,
    level: 1,
    prestige: 0,
    tokens: 0, // очки навыков
    credits: 0, // постоянная валюта (за испытания и достижения)
    achievements: {}, // id -> { t: время получения }
    achProgress: {}, // id -> число
    challenges: { day: '', daily: [], week: '', weekly: [] },
    perks: {}, // id -> уровень
    attachments: { owned: {}, equipped: {} }, // owned: 'ak47:suppressor' -> true; equipped: ak47 -> { muzzle: 'suppressor' }
    codex: {}, // id -> время находки
    career: {
      runs: 0,
      kills: 0,
      headshots: 0,
      shots: 0,
      hits: 0,
      deaths: 0,
      bossKills: 0,
      overlordKills: 0,
      grenades: 0,
      medkits: 0,
      money: 0,
      timePlayed: 0,
      wavesCleared: 0,
      bestWave: 0,
      bestScore: 0,
      bestKills: 0,
      damageTaken: 0,
      barrels: 0,
      pickups: 0,
      meleeKills: 0,
      explosiveKills: 0,
      fireKills: 0,
      longestStreak: 0,
      airdrops: 0,
      minesPlaced: 0,
      turretKills: 0,
      dailyDone: 0,
      weeklyDone: 0,
      flawlessWaves: 0,
      byWeapon: {}, // id -> { kills, shots, hits, headshots }
      byCategory: {}, // cat -> kills
      byDifficulty: {}, // diff -> { runs, bestWave }
      byZombie: {}, // type -> kills
      byMode: {}, // mode -> { runs, bestWave, bestScore }
      byMap: {}, // map -> { runs, bestWave }
      history: [], // последние 30 забегов
    },
    settings: {
      lang: 'ru',
      damageNumbers: true,
      tutorialDone: false,
      colorblind: 'none',
      uiScale: 1,
      reducedMotion: false,
      subtitles: false,
      highContrast: false,
      weather: 'auto',
      ambience: true,
      perfOverlay: false,
      crosshair: null,
      keybinds: {},
      gamepad: { enabled: true, invertY: false, sens: 1, deadzone: 0.15, vibration: true },
      mode: 'survival',
    },
  };
}

/** Миграции: ключ — версия, ИЗ которой мигрируем. */
const MIGRATIONS = {
  1: (p) => {
    p.codex = p.codex || {};
    p.credits = p.credits || 0;
    return p;
  },
  2: (p) => {
    p.attachments = p.attachments || { owned: {}, equipped: {} };
    if (p.settings && !p.settings.gamepad) {
      p.settings.gamepad = { enabled: true, invertY: false, sens: 1, deadzone: 0.15, vibration: true };
    }
    return p;
  },
};

/** Глубокое слияние значений по умолчанию с загруженным объектом. */
export function deepMerge(def, src) {
  if (src === undefined || src === null) return structuredCloneSafe(def);
  if (Array.isArray(def)) return Array.isArray(src) ? src : structuredCloneSafe(def);
  if (typeof def !== 'object' || def === null) return typeof src === typeof def ? src : def;
  if (typeof src !== 'object') return structuredCloneSafe(def);
  const out = {};
  for (const k of Object.keys(def)) out[k] = deepMerge(def[k], src[k]);
  for (const k of Object.keys(src)) if (!(k in out)) out[k] = src[k];
  return out;
}

function structuredCloneSafe(v) {
  if (typeof structuredClone === 'function') return structuredClone(v);
  return JSON.parse(JSON.stringify(v));
}

/** Применить миграции к сырому объекту профиля. */
export function migrate(raw) {
  let p = raw && typeof raw === 'object' ? raw : {};
  let v = p.version || 1;
  while (v < PROFILE_VERSION) {
    const m = MIGRATIONS[v];
    if (m) p = m(p) || p;
    v++;
  }
  p.version = PROFILE_VERSION;
  return deepMerge(defaultProfile(), p);
}

/** Абстракция над localStorage (в тестах подменяется на память). */
export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    get size() {
      return m.size;
    },
  };
}

export class ProfileStore {
  constructor(storage, key = PROFILE_KEY) {
    this.storage = storage;
    this.key = key;
    this.listeners = new Set();
    this.dirty = false;
    this.saveTimer = null;
    this.data = this.load();
  }

  load() {
    try {
      const raw = this.storage?.getItem(this.key);
      if (!raw) return defaultProfile();
      return migrate(JSON.parse(raw));
    } catch (e) {
      console.warn('[profile] повреждённый профиль, создан новый', e);
      return defaultProfile();
    }
  }

  /** Немедленная запись. */
  flush() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirty = false;
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.data));
    } catch (e) {
      console.warn('[profile] не удалось сохранить', e);
    }
  }

  /** Отложенная запись (группирует частые изменения в бою). */
  save(delay = 600) {
    this.dirty = true;
    for (const fn of this.listeners) {
      try {
        fn(this.data);
      } catch (e) {
        /* слушатель не должен ломать сохранение */
      }
    }
    if (this.saveTimer) return;
    if (delay <= 0) return this.flush();
    this.saveTimer = setTimeout(() => this.flush(), delay);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  reset() {
    this.data = defaultProfile();
    this.flush();
    for (const fn of this.listeners) fn(this.data);
  }

  /** Экспорт профиля в строку (для резервной копии). */
  export() {
    const json = JSON.stringify({
      app: 'zombies-shooter',
      kind: 'profile',
      exported: Date.now(),
      data: this.data,
    });
    return encodeBase64(json);
  }

  /** Импорт профиля из строки, созданной export(). */
  import(str) {
    const json = decodeBase64(String(str || '').trim());
    const obj = JSON.parse(json);
    if (!obj || obj.app !== 'zombies-shooter' || obj.kind !== 'profile' || !obj.data) {
      throw new Error('Это не файл профиля Zombies Shooter');
    }
    this.data = migrate(obj.data);
    this.flush();
    for (const fn of this.listeners) fn(this.data);
    return this.data;
  }
}

export function encodeBase64(str) {
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }
  return Buffer.from(str, 'utf8').toString('base64');
}

export function decodeBase64(b64) {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

const hasLS = (() => {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage;
  } catch (e) {
    return false;
  }
})();

/** Единый профиль приложения. */
export const profile = new ProfileStore(hasLS ? localStorage : memoryStorage());

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.profile = profile;
  window.addEventListener('beforeunload', () => {
    if (profile.dirty) profile.flush();
  });
}
