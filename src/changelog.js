// ============================================================
// ARENA STRIKE — version changelog, build info, feature flags,
// migration, telemetry opt-in, credits runtime
// ============================================================

export const BUILD_INFO = {
  version: '1.1.0',
  codename: 'Deep Strike',
  buildDate: '2026-12-04',
  gitBranch: 'arena/d528320f-cs-2-java',
  engine: 'three.js r170',
  renderer: 'WebGL2',
  platform: 'desktop',
};

// ------------------------------------------------------------
// Changelog entries (newest first)
// ------------------------------------------------------------
export const CHANGELOG = [
  {
    version: '1.1.0',
    date: '2026-12-04',
    title: 'Deep Strike',
    sections: [
      {
        type: 'new',
        items: [
          'Карта «Заброшенный подземелье» (dungeon.glb)',
          '100 новых возможностей (см. FEATURES в config.js)',
          'Система навигации: NavGrid, FlowField, Steering',
          'Миссии, карьера, ежедневные контракты',
          'Экономика: кошелёк, коллекция, пресеты лоадаута',
          'Статистика: боевой журнал, история матчей, вехи',
          'Тренировочная зона и практика с ботами',
          'Лор: бестиария, подсказки, локализация ru/en',
          'Графика: качество, цветокоррекция, камера-эффекты',
          'Окружение: день/ночь, погод, частицы, опасные зоны',
          'Консоль разработчика и режим фотосъёмки',
          'Реплей-рекордер и демонстрационный режим',
          'Косметика: финиши, наклейки, обаяния, баннеры',
          'Кампания: главы, операции, разведданные',
          'Дополнительные режимы: Gun Game, OITC, заражённые',
          'Сетевой слой: протокол, предсказание, компенсация лага',
          'Редактор уровней с экспортом JSON',
          'Туториалы, тренер-метки, освоение механик',
          'Бенчмарки и регрессионные проверки',
        ],
      },
      {
        type: 'improved',
        items: [
          'Освещение подземелья и туман арены',
          'Скрытие устаревших HTML-экранов интерфейса',
          'Производительность: пулы, инстансы, LOD',
          'Звук: адаптивная музыка, фильтр радио',
          'Интерфейс: миникарта, фид убийств, подсказки',
        ],
      },
      {
        type: 'fixed',
        items: [
          'Оверлей загрузки перекрывал 3D-сцену',
          'THREE is not defined в PickupManager',
          'MeshoptDecoder для сжатых GLB',
          'Китайские иероглифы в русских текстах lore.js',
          'Кап dt в 0.1s для стабильного боя',
        ],
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-11-20',
    title: 'Arena Strike',
    sections: [
      {
        type: 'new',
        items: [
          'Первая играбельная сборка .exe',
          'Арена, 8 видов оружия, враги и волны',
          'Магазин, перки, достижения, рекорды',
          'Звуковые эффекты и базовая музыка',
          'Миникарта и HUD',
        ],
      },
    ],
  },
];

// ------------------------------------------------------------
// Feature flags (runtime toggles for QA)
// ------------------------------------------------------------
export class FeatureFlags {
  constructor() {
    this.flags = new Map();
    this.load();
    // defaults
    this.setDefaults({
      experimental_gpu_particles: false,
      debug_navmesh: false,
      debug_hitboxes: false,
      enable_replay: true,
      enable_photo_mode: true,
      enable_editor: true,
      enable_console: true,
      enable_netgraph: false,
      adaptive_quality: true,
      telemetry: false,
      streamer_mode: false,
      hardcore_ui: false,
    });
  }

  setDefaults(defaults) {
    for (const [k, v] of Object.entries(defaults)) {
      if (!this.flags.has(k)) this.flags.set(k, v);
    }
    this.save();
  }

  set(key, value) {
    this.flags.set(key, !!value);
    this.save();
    return this.get(key);
  }

  get(key) {
    return this.flags.has(key) ? this.flags.get(key) : false;
  }

  toggle(key) {
    return this.set(key, !this.get(key));
  }

  all() {
    return Object.fromEntries(this.flags);
  }

  // parse ?flags=a:1,b:0 or hash
  applyFromUrl() {
    try {
      const params = new URLSearchParams(location.search);
      const f = params.get('flags');
      if (f) {
        for (const pair of f.split(',')) {
          const [k, v] = pair.split(':');
          if (k) this.set(k.trim(), v === '1' || v === 'true');
        }
      }
    } catch (e) { /* ignore */ }
  }

  save() {
    try {
      localStorage.setItem('arena_flags', JSON.stringify(this.all()));
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      const raw = localStorage.getItem('arena_flags');
      if (raw) {
        const d = JSON.parse(raw);
        for (const [k, v] of Object.entries(d)) this.flags.set(k, v);
      }
    } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------
// Save data migration (v1 -> v2 -> ...)
// ------------------------------------------------------------
export const SAVE_VERSION = 3;

export function migrateSave(data) {
  if (!data || typeof data !== 'object') return data;
  let d = { ...data };
  let v = d.version || 1;

  if (v < 2) {
    // v2: rename score -> sessionScore if present
    if (d.score !== undefined && d.sessionScore === undefined) {
      d.sessionScore = d.score;
      delete d.score;
    }
    v = 2;
  }

  if (v < 3) {
    // v3: add cosmetics & campaign defaults
    if (!d.cosmetics) d.cosmetics = null;
    if (!d.campaign) d.campaign = null;
    if (!d.flags) d.flags = null;
    v = 3;
  }

  d.version = SAVE_VERSION;
  return d;
}

export function saveIsNewer(local, remote) {
  const lv = (local && local.version) || 1;
  const rv = (remote && remote.version) || 1;
  if (rv !== lv) return rv > lv;
  const lt = (local && local.updatedAt) || 0;
  const rt = (remote && remote.updatedAt) || 0;
  return rt > lt;
}

// ------------------------------------------------------------
// Telemetry (local-only, opt-in, anonymized counters)
// ------------------------------------------------------------
export class Telemetry {
  constructor() {
    this.enabled = false;
    this.counters = new Map();
    this.sessionStart = performance.now();
    this.events = [];
    this.maxEvents = 200;
    this.load();
  }

  enable(on = true) {
    this.enabled = on;
    this.save();
  }

  count(name, n = 1) {
    if (!this.enabled) return;
    this.counters.set(name, (this.counters.get(name) || 0) + n);
  }

  event(name, data = {}) {
    if (!this.enabled) return;
    // never include PII — only gameplay numbers
    this.events.push({
      name,
      t: Math.round(performance.now() - this.sessionStart),
      ...sanitize(data),
    });
    if (this.events.length > this.maxEvents) this.events.shift();
    this.count(name);
  }

  report() {
    return {
      enabled: this.enabled,
      sessionSec: Math.round((performance.now() - this.sessionStart) / 1000),
      counters: Object.fromEntries(this.counters),
      events: this.events.length,
    };
  }

  export() {
    return JSON.stringify({
      counters: Object.fromEntries(this.counters),
      events: this.events,
      report: this.report(),
    }, null, 2);
  }

  clear() {
    this.counters.clear();
    this.events = [];
  }

  save() {
    try {
      localStorage.setItem('arena_telemetry', JSON.stringify({
        enabled: this.enabled,
        counters: Object.fromEntries(this.counters),
      }));
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      const raw = localStorage.getItem('arena_telemetry');
      if (raw) {
        const d = JSON.parse(raw);
        this.enabled = !!d.enabled;
        if (d.counters) this.counters = new Map(Object.entries(d.counters));
      }
    } catch (e) { /* ignore */ }
  }
}

function sanitize(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
      out[k] = typeof v === 'string' ? v.slice(0, 64) : v;
    }
  }
  return out;
}

// ------------------------------------------------------------
// Credits (runtime data — no external fetch)
// ------------------------------------------------------------
export const CREDITS = [
  {
    role: 'Игра',
    items: ['Arena Strike — dimasik1325'],
  },
  {
    role: '3D модели',
    items: [
      'AK-47 pack — DuqueCD7 (Sketchfab, CC-BY 4.0)',
      'FP Shotgun — Andrei Milin (CC-BY 4.0)',
      'FP Sniper — WillyG99 (CC-BY 4.0)',
      'FP Pistol — Martin Trafas (CC-BY 4.0)',
      'Soldier — SpatialNeglect (CC-BY 4.0)',
      'Alien — JonnyMANSON (CC-BY 4.0)',
      'Карта dungeon — mrdoob/three.js (MIT)',
      'Техника и пропы — DPILS contributors',
    ],
  },
  {
    role: 'Ассеты и инструменты',
    items: [
      'three.js — MIT License',
      'esbuild — MIT License',
      'Zig Compiler — MIT License',
      'Mixamo — Adobe (анимации персонажей)',
    ],
  },
  {
    role: 'Особая благодарность',
    items: ['Тестерам арены', 'Сообществу Sketchfab', 'Открытому исходному коду'],
  },
];

// ------------------------------------------------------------
// What's-new modal helper
// ------------------------------------------------------------
export function unseenChangelog(lastSeenVersion) {
  const out = [];
  for (const entry of CHANGELOG) {
    if (entry.version === lastSeenVersion) break;
    out.push(entry);
  }
  return out;
}

export function latestVersion() {
  return CHANGELOG[0] ? CHANGELOG[0].version : BUILD_INFO.version;
}

// ------------------------------------------------------------
// Legal / licenses text blocks
// ------------------------------------------------------------
export const LICENSE_NOTICES = [
  'Arena Strike распространяется как есть, без гарантий.',
  'Модели сторонних авторов используются по лицензиям CC-BY / MIT (см. кредиты).',
  'Данные сохранений хранятся только локально в вашем браузере.',
  'Телеметрия выключена по умолчанию и не покидает устройство.',
];

// ------------------------------------------------------------
// Patch notes as plain text (for release / share)
// ------------------------------------------------------------
export function changelogToText(version) {
  const entry = CHANGELOG.find((c) => c.version === version) || CHANGELOG[0];
  const lines = [`Arena Strike ${entry.version} — ${entry.title}`, entry.date, ''];
  const labels = { new: 'НОВОЕ', improved: 'УЛУЧШЕНО', fixed: 'ИСПРАВЛЕНО' };
  for (const sec of entry.sections) {
    lines.push(`== ${labels[sec.type] || sec.type} ==`);
    for (const item of sec.items) lines.push(`- ${item}`);
    lines.push('');
  }
  return lines.join('\n');
}
