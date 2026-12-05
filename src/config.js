// ============================================================
// ARENA STRIKE — central configuration, content & feature flags
// ============================================================
// Feature #1..#100 live here as data; every entry is implemented
// somewhere in src/. See FEATURES at the bottom of this file.

export const VERSION = '2.0.0';
export const GAME_TITLE = 'ARENA STRIKE';

// ---------- Feature #93/#94: crosshair styles & colors ----------
export const CROSSHAIR_STYLES = [
  'cross', 'dot', 'circle', 'chevron', 't-shape', 'brackets', 'x', 'hybrid',
];
export const CROSSHAIR_COLORS = [
  '#00ff88', '#00ccff', '#ffcc00', '#ff3355', '#ffffff', '#aa66ff', '#ff8800', '#333333',
];

// ---------- Feature #67..#69: settings schema ----------
export const DEFAULT_SETTINGS = {
  sensitivity: 1.0,
  fov: 75,
  invertY: false,
  masterVolume: 0.8,
  musicVolume: 0.4,
  sfxVolume: 0.9,
  quality: 'high',            // low | medium | high | ultra
  resolutionScale: 1.0,
  shadows: true,
  vsyncHint: true,
  showFps: false,             // Feature #90
  crosshairStyle: 'cross',    // Feature #93
  crosshairColor: '#00ff88',  // Feature #94
  crosshairSize: 1.0,
  hitmarkerSound: true,       // Feature #95
  aimAssist: 0.0,             // Feature #92, 0..1
  autoSprint: false,
  showDamageNumbers: true,    // Feature #29
  showMinimap: true,          // Feature #38
  showKillfeed: true,         // Feature #30
  language: 'ru',             // Feature #100 codex locale
};

// ---------- Feature #73: storage keys ----------
export const STORAGE_KEYS = {
  settings: 'arena_strike_settings_v2',
  highscores: 'arena_strike_highscores_v2',
  progress: 'arena_strike_progress_v2',
  achievements: 'arena_strike_ach_v2',
};

// ============================================================
// WEAPONS — Features #17..#27, #75..#78
// ============================================================
// damage: per bullet; headshotMult; rpm: rounds/min; auto: full-auto flag
// mag/reserve; spread (rad base); recoil {h,v}; range; pellets (shotgun)
// adsZoom; penetrable (bullet goes through enemies, #77); tracers (#79)
export const WEAPONS = {
  pistol: {
    id: 'pistol', name: 'P2000', slot: 'secondary', category: 'pistol',
    model: 'fp_pistol', damage: 26, headshotMult: 2.0, rpm: 400, auto: false,
    mag: 12, reserve: 84, reload: 1.4, spread: 0.014, moveSpread: 0.03,
    recoil: { h: 0.010, v: 0.016 }, range: 60, pellets: 1, adsZoom: 1.12,
    penetrable: true, tracers: true, kick: 0.035, drawTime: 0.22,
    sound: 'pistol', skin: 'classic', // Feature #27
    attachments: ['laser', 'extmag'], // Feature #21..#26
    unlockLevel: 0, scoreCost: 0,
  },
  ak47: {
    id: 'ak47', name: 'AK-47', slot: 'primary', category: 'rifle',
    model: 'fp_ak47', damage: 30, headshotMult: 1.8, rpm: 600, auto: true,
    mag: 30, reserve: 120, reload: 2.3, spread: 0.017, moveSpread: 0.05,
    recoil: { h: 0.014, v: 0.020 }, range: 80, pellets: 1, adsZoom: 1.35,
    penetrable: true, tracers: true, kick: 0.055, drawTime: 0.35,
    sound: 'rifle', skin: 'classic',
    attachments: ['reddot', 'silencer', 'grip', 'extmag'],
    unlockLevel: 0, scoreCost: 0,
  },
  shotgun: {
    id: 'shotgun', name: 'M1014', slot: 'primary', category: 'shotgun',
    model: 'fp_shotgun', damage: 13, headshotMult: 1.5, rpm: 90, auto: false,
    mag: 6, reserve: 36, reload: 3.0, spread: 0.055, moveSpread: 0.07,
    recoil: { h: 0.02, v: 0.055 }, range: 28, pellets: 8, adsZoom: 1.2,
    penetrable: false, tracers: false, kick: 0.14, drawTime: 0.4,
    sound: 'shotgun', skin: 'classic',
    attachments: ['laser', 'extmag'],
    unlockLevel: 0, scoreCost: 0,
  },
  sniper: {
    id: 'sniper', name: 'AWM', slot: 'primary', category: 'sniper',
    model: 'fp_sniper', damage: 105, headshotMult: 2.2, rpm: 45, auto: false,
    mag: 5, reserve: 25, reload: 3.2, spread: 0.003, moveSpread: 0.10,
    recoil: { h: 0.01, v: 0.07 }, range: 200, pellets: 1, adsZoom: 3.2,
    penetrable: true, tracers: true, kick: 0.16, drawTime: 0.5,
    sound: 'sniper', skin: 'classic',
    attachments: ['scope', 'silencer'],
    unlockLevel: 0, scoreCost: 0,
  },
  // ---------- Feature #17: SMG ----------
  smg: {
    id: 'smg', name: 'MP5', slot: 'primary', category: 'smg',
    model: 'fp_ak47', damage: 19, headshotMult: 1.6, rpm: 800, auto: true,
    mag: 32, reserve: 160, reload: 1.9, spread: 0.020, moveSpread: 0.035,
    recoil: { h: 0.010, v: 0.012 }, range: 45, pellets: 1, adsZoom: 1.2,
    penetrable: false, tracers: true, kick: 0.03, drawTime: 0.25,
    sound: 'smg', skin: 'classic',
    attachments: ['reddot', 'silencer', 'extmag', 'laser'],
    unlockLevel: 3, scoreCost: 1500,
    colorHint: 0x445566,
  },
  // ---------- Feature #18: LMG ----------
  lmg: {
    id: 'lmg', name: 'M249', slot: 'primary', category: 'lmg',
    model: 'fp_ak47', damage: 24, headshotMult: 1.6, rpm: 700, auto: true,
    mag: 75, reserve: 150, reload: 4.5, spread: 0.030, moveSpread: 0.09,
    recoil: { h: 0.016, v: 0.022 }, range: 70, pellets: 1, adsZoom: 1.25,
    penetrable: true, tracers: true, kick: 0.06, drawTime: 0.6,
    sound: 'lmg', skin: 'classic',
    attachments: ['grip', 'extmag', 'reddot'],
    unlockLevel: 5, scoreCost: 3000,
    colorHint: 0x665533,
  },
  // ---------- Feature #19: Revolver ----------
  revolver: {
    id: 'revolver', name: 'Desert Eagle', slot: 'secondary', category: 'pistol',
    model: 'fp_pistol', damage: 55, headshotMult: 2.5, rpm: 150, auto: false,
    mag: 7, reserve: 42, reload: 2.4, spread: 0.010, moveSpread: 0.045,
    recoil: { h: 0.02, v: 0.05 }, range: 70, pellets: 1, adsZoom: 1.25,
    penetrable: true, tracers: true, kick: 0.12, drawTime: 0.4,
    sound: 'revolver', skin: 'classic',
    attachments: ['laser'],
    unlockLevel: 2, scoreCost: 800,
    colorHint: 0x884422,
  },
  // ---------- Feature #20: Rocket launcher ----------
  rocket: {
    id: 'rocket', name: 'RPG-7', slot: 'primary', category: 'heavy',
    model: 'fp_sniper', damage: 120, splash: 60, splashRadius: 6,
    headshotMult: 1.0, rpm: 30, auto: false,
    mag: 1, reserve: 6, reload: 3.4, spread: 0.006, moveSpread: 0.05,
    recoil: { h: 0.01, v: 0.06 }, range: 150, pellets: 1, adsZoom: 1.4,
    penetrable: false, tracers: true, kick: 0.18, drawTime: 0.65,
    sound: 'rocket', skin: 'classic', projectile: 'rocket',
    attachments: [],
    unlockLevel: 7, scoreCost: 5000,
    colorHint: 0x556644,
  },
};

// ---------- Feature #21..#26: attachments ----------
export const ATTACHMENTS = {
  reddot: {
    id: 'reddot', name: 'Красная точка', slot: 'sight',
    adsZoomBonus: 0.05, spreadMul: 0.9, desc: 'Уменьшает разброс на 10%',
    price: 500,
  },
  scope: {
    id: 'scope', name: 'Оптика 4x', slot: 'sight',
    adsZoomBonus: 0.8, spreadMul: 0.6, desc: 'Сильное увеличение при прицеливании',
    price: 1200,
  },
  silencer: {
    id: 'silencer', name: 'Софт-айланс', slot: 'muzzle',
    adsZoomBonus: 0, spreadMul: 0.95, damageMul: 0.92,
    noiseMul: 0.4, desc: 'Тише, но чуть меньше урон',
    price: 800,
  },
  grip: {
    id: 'grip', name: 'Рукоятка', slot: 'under',
    adsZoomBonus: 0, spreadMul: 0.8, recoilMul: 0.75,
    desc: 'Снижает отдачу на 25%',
    price: 600,
  },
  extmag: {
    id: 'extmag', name: 'Расширенный магазин', slot: 'mag',
    adsZoomBonus: 0, spreadMul: 1.0, magBonus: 0.4,
    desc: '+40% к магазину',
    price: 700,
  },
  laser: {
    id: 'laser', name: 'Лазерный целеуказатель', slot: 'rail',
    adsZoomBonus: 0, spreadMul: 0.85, hipSpreadMul: 0.7,
    desc: 'Точнее стрельба без прицела',
    price: 550,
  },
};

// ---------- Feature #27: weapon skins ----------
export const SKINS = {
  classic: { id: 'classic', name: 'Заводской', tint: 0xffffff, price: 0 },
  gold: { id: 'gold', name: 'Золото', tint: 0xffcc33, price: 2500 },
  arctic: { id: 'arctic', name: 'Арктика', tint: 0xbfe8ff, price: 1800 },
  red: { id: 'red', name: 'Кровь', tint: 0xff4444, price: 1500 },
  purple: { id: 'purple', name: 'Некрополис', tint: 0xaa44ff, price: 2200 },
  camo: { id: 'camo', name: 'Камуфляж', tint: 0x668844, price: 1200 },
};

// ============================================================
// ENEMY TYPES — Features #43..#48
// ============================================================
export const ENEMY_TYPES = {
  grunt: {
    id: 'grunt', name: 'Грунт', hp: 100, speed: 4.0, damage: 8,
    score: 100, color: 0x66aa66, scale: 1.0, attackRange: 2.2,
    attackCd: 1.0, ranged: false, model: 'soldier',
    xp: 10, minWave: 1, weight: 10,
  },
  runner: {
    id: 'runner', name: 'Бегун', hp: 60, speed: 7.5, damage: 6,
    score: 150, color: 0xcccc44, scale: 0.9, attackRange: 1.8,
    attackCd: 0.7, ranged: false, model: 'soldier',
    xp: 14, minWave: 2, weight: 8,
  },
  tank: {
    id: 'tank', name: 'Тяжёлый', hp: 350, speed: 2.4, damage: 18,
    score: 400, color: 0x886644, scale: 1.35, attackRange: 2.8,
    attackCd: 1.6, ranged: false, model: 'soldier',
    xp: 40, minWave: 4, weight: 5,
  },
  // ---------- Feature #43: sniper enemy ----------
  sniper: {
    id: 'sniper', name: 'Снайпер', hp: 80, speed: 3.0, damage: 30,
    score: 350, color: 0xaa4444, scale: 1.0, attackRange: 45,
    attackCd: 2.6, ranged: true, projectileSpeed: 60, model: 'soldier',
    xp: 35, minWave: 5, weight: 4, keepDistance: 30,
  },
  // ---------- Feature #44: brute ----------
  brute: {
    id: 'brute', name: 'Громила', hp: 700, speed: 1.8, damage: 30,
    score: 700, color: 0xaa2222, scale: 1.7, attackRange: 3.4,
    attackCd: 2.0, ranged: false, model: 'alien',
    xp: 80, minWave: 7, weight: 3, knockResist: 0.8,
  },
  // ---------- Feature #45: bomber ----------
  bomber: {
    id: 'bomber', name: 'Камикадзе', hp: 55, speed: 6.2, damage: 45,
    score: 250, color: 0xff6600, scale: 0.95, attackRange: 2.0,
    attackCd: 99, ranged: false, model: 'alien', suicide: true,
    xp: 25, minWave: 6, weight: 5, explodeRadius: 5,
  },
  // ---------- Feature #46: healer ----------
  healer: {
    id: 'healer', name: 'Медик', hp: 130, speed: 3.6, damage: 4,
    score: 300, color: 0x44ddaa, scale: 1.0, attackRange: 18,
    attackCd: 3.0, ranged: true, healPulse: 40, model: 'soldier',
    xp: 30, minWave: 8, weight: 3, support: true, healRadius: 12,
  },
  // ---------- Feature #47: drone ----------
  drone: {
    id: 'drone', name: 'Дрон', hp: 70, speed: 5.5, damage: 10,
    score: 280, color: 0x44aaff, scale: 0.7, attackRange: 25,
    attackCd: 1.4, ranged: true, projectileSpeed: 40, flying: true,
    model: 'alien', xp: 28, minWave: 6, weight: 4, hoverHeight: 6,
  },
  // Bosses (Feature #41)
  boss_warlord: {
    id: 'boss_warlord', name: 'Вождь', hp: 3000, speed: 3.2, damage: 25,
    score: 3000, color: 0xff2266, scale: 2.2, attackRange: 4.0,
    attackCd: 1.2, ranged: false, model: 'alien',
    xp: 300, minWave: 10, weight: 0, boss: true,
  },
  boss_archon: {
    id: 'boss_archon', name: 'Архонт', hp: 2400, speed: 3.8, damage: 20,
    score: 3500, color: 0xaa22ff, scale: 1.9, attackRange: 35,
    attackCd: 0.9, ranged: true, projectileSpeed: 50, model: 'alien',
    xp: 350, minWave: 15, weight: 0, boss: true, summon: 'grunt',
  },
};

// ============================================================
// PERKS — Feature #14
// ============================================================
export const PERKS = [
  { id: 'vampire', name: ' Вампиризм', desc: '20% урона возвращается как HP', price: 1000, tier: 1 },
  { id: 'quickhands', name: ' Скорая перезарядка', desc: '-30% времени перезарядки', price: 900, tier: 1 },
  { id: 'juggernaut', name: ' Джаггернаут', desc: '+50 макс. HP', price: 1200, tier: 1 },
  { id: 'deadeye', name: ' Меткий глаз', desc: '+25% урона в голову', price: 1500, tier: 2 },
  { id: 'marathon', name: ' Марафон', desc: '+30% скорость бега', price: 1100, tier: 1 },
  { id: 'bulletstorm', name: ' Пулемётный шквал', desc: '+25% скорострельности', price: 1600, tier: 2 },
  { id: 'ironhide', name: ' Железная кожа', desc: '-20% входящего урона', price: 1400, tier: 2 },
  { id: 'scavenger', name: ' Скоробей', desc: '+50% патронов из подборов', price: 1000, tier: 1 },
  { id: 'steadyaim', name: ' Рука камень', desc: '-35% разброса', price: 1300, tier: 2 },
  { id: 'combatspeed', name: ' Боевой рывок', desc: '-15% отдачи', price: 1200, tier: 2 },
  { id: 'regeneration', name: ' Регенерация', desc: 'HP восстанавливается вне боя', price: 1800, tier: 3 },
  { id: 'overkill', name: ' Перекал', desc: '+15% всего урона', price: 2200, tier: 3 },
  { id: 'adroitness', name: ' Проворство', desc: '+20% скорость ADS', price: 1100, tier: 1 },
  { id: 'lifeline', name: ' Линия жизни', desc: 'Аптечка лечит на 50% больше', price: 900, tier: 1 },
  { id: 'executioner', name: ' Палач', desc: '+50% урона по низкому HP', price: 1700, tier: 3 },
];

// ============================================================
// ACHIEVEMENTS — Feature #36
// ============================================================
export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'Первая кровь', desc: 'Убить первого врага', icon: '🩸', condition: (s) => s.kills >= 1 },
  { id: 'ten_kills', name: 'Десятка', desc: '10 убийств за игру', icon: '🔟', condition: (s) => s.kills >= 10 },
  { id: 'fifty_kills', name: 'Мясник', desc: '50 убийств за игру', icon: '🔪', condition: (s) => s.kills >= 50 },
  { id: 'hundred_kills', name: 'Стоун', desc: '100 убийств за игру', icon: '💯', condition: (s) => s.kills >= 100 },
  { id: 'headhunter', name: 'Охотник за головами', desc: '10 хедшотов', icon: '🎯', condition: (s) => s.headshots >= 10 },
  { id: 'double_kill', name: 'Двойное убийство', desc: '2 убийства за 1 сек', icon: '✌️', condition: (s) => s.bestMultikill >= 2 },
  { id: 'multi_kill', name: 'Мульти-килл', desc: '4+ убийства за 1 сек', icon: '⚡', condition: (s) => s.bestMultikill >= 4 },
  { id: 'survive_5', name: 'Выживший', desc: 'Продержаться 5 волн', icon: '🛡️', condition: (s) => s.wave >= 5 },
  { id: 'survive_10', name: 'Ветеран', desc: '10 волн', icon: '⚔️', condition: (s) => s.wave >= 10 },
  { id: 'untouchable', name: 'Неприкасаемый', desc: 'Волна без урона', icon: '✨', condition: (s) => s.noDamageWave },
  { id: 'score_10k', name: 'Богатый', desc: '10 000 очков', icon: '💰', condition: (s) => s.score >= 10000 },
  { id: 'score_50k', name: 'Магнат', desc: '50 000 очков', icon: '🏆', condition: (s) => s.score >= 50000 },
  { id: 'level_5', name: 'Продвижение', desc: 'Достичь 5 уровня', icon: '📈', condition: (s) => s.level >= 5 },
  { id: 'level_10', name: 'Опытный', desc: 'Достичь 10 уровня', icon: '⭐', condition: (s) => s.level >= 10 },
  { id: 'no_reload', name: 'Экономия', desc: 'Убить 10 без перезарядки', icon: '🔋', condition: (s) => s.killsNoReload >= 10 },
  { id: 'melee_only', name: 'Руки', desc: '5 убийств ножом', icon: '🗡️', condition: (s) => s.meleeKills >= 5 },
  { id: 'grenade_kill', name: ' Гранатомётчик', desc: 'Убийство гранатой', icon: '💣', condition: (s) => s.nadeKills >= 1 },
  { id: 'rocket_kill', name: 'Ракетчик', desc: 'Убийство ракетой', icon: '🚀', condition: (s) => s.rocketKills >= 1 },
  { id: 'boss_slayer', name: 'Убийца боссов', desc: 'Убить босса', icon: '👑', condition: (s) => s.bossKills >= 1 },
  { id: 'speed_demon', name: 'Демон скорости', desc: '15 убийств за 10 сек', icon: '🏃', condition: (s) => s.fastBurst >= 15 },
];

// ============================================================
// MAPS — Feature #1 (downloaded dungeon) + #2 (map selector)
// ============================================================
export const MAPS = {
  arena: {
    id: 'arena', name: 'Стальной Двор', desc: 'Классическая арена на открытом воздухе',
    outdoor: true, fogColor: 0x152238, fogDensity: 0.010,
    sunColor: 0xfff2dd, sunIntensity: 1.15, ambient: 0x556677,
    spawnCount: 40, propDensity: 1.0, size: 110,
  },
  dungeon: {
    id: 'dungeon', name: 'Подземелье Вармармы', desc: 'Тёмные катакомбы, скачанная карта',
    outdoor: false, fogColor: 0x141a28, fogDensity: 0.012,
    sunColor: 0x8899cc, sunIntensity: 0.35, ambient: 0x222233,
    spawnCount: 30, propDensity: 0.4, size: 78,
    glb: 'dungeon', // loaded from assets/maps/dungeon.glb
  },
};

// ============================================================
// KILLSTREAKS — Feature #31
// ============================================================
export const KILLSTREAKS = [
  { at: 3, id: 'radar', name: 'Радар', desc: 'Враги видны на миникарте 15 сек', icon: '📡' },
  { at: 5, id: 'airdrop', name: 'Сброс припасов', desc: 'Полная аптечка + патроны', icon: '📦' },
  { at: 7, id: 'overdrive', name: 'Овердрайв', desc: 'Двойной урон на 10 сек', icon: '🔥' },
  { at: 10, name: 'Reaper', id: 'reaper', desc: 'Медленное время на 5 сек', icon: '💀' },
  { at: 15, id: 'nuke', name: 'Ядерный удар', desc: 'Убить всех на карте', icon: '☢️' },
];

// ============================================================
// POWER-UPS — Features #54..#57
// ============================================================
export const POWERUPS = {
  dbl_damage: { id: 'dbl_damage', name: 'x2 Урон', color: 0xff3333, duration: 12, icon: '💥' },
  speed: { id: 'speed', name: 'Скорость', color: 0x33ff99, duration: 10, icon: '⚡' },
  armor: { id: 'armor', name: 'Броня', color: 0x3399ff, duration: 20, icon: '🛡️' },
  infinite: { id: 'infinite', name: 'Бесконечные патроны', color: 0xffcc00, duration: 8, icon: '🔁' },
  regen: { id: 'regen', name: 'Регенерация', color: 0xff66cc, duration: 12, icon: '❤️' },
  slowmo: { id: 'slowmo', name: 'Замедление', color: 0xaa66ff, duration: 6, icon: '⏱️' },
};

// ============================================================
// WEATHER / ATMOSPHERE — Features #28..#29 (atmosphere)
// ============================================================
export const WEATHER = {
  clear: { id: 'clear', name: 'Ясно', fogMul: 1.0, sunMul: 1.0, particles: 0 },
  rain: { id: 'rain', name: 'Дождь', fogMul: 1.6, sunMul: 0.55, particles: 1 },
  fog: { id: 'fog', name: 'Туман', fogMul: 3.0, sunMul: 0.7, particles: 0 },
  storm: { id: 'storm', name: 'Гроза', fogMul: 2.2, sunMul: 0.35, particles: 1 },
};

// ============================================================
// FEATURE REGISTER — Feature #list documentation (1..100)
// Every entry maps to an implementation tag in the codebase.
// ============================================================
export const FEATURES = [
  // --- Map & world (1-10) ---
  { id: 1, name: 'Скачанная карта (dungeon.glb)', tag: 'MAP_DUNGEON', module: 'world' },
  { id: 2, name: 'Выбор карты в меню', tag: 'MAP_SELECT', module: 'ui' },
  { id: 3, name: 'Второй источник света / факелы', tag: 'TORCHES', module: 'world' },
  { id: 4, name: 'Динамическая погода', tag: 'WEATHER', module: 'world' },
  { id: 5, name: 'Дождь (частицы)', tag: 'RAIN', module: 'effects' },
  { id: 6, name: 'Гроза: молнии', tag: 'LIGHTNING', module: 'effects' },
  { id: 7, name: 'Туман по карте', tag: 'FOG', module: 'world' },
  { id: 8, name: 'Смена дня/ночи (вариант)', tag: 'DAYNIGHT', module: 'world' },
  { id: 9, name: 'Декоративные пропсы (cargo, авто, цветы)', tag: 'PROPS', module: 'world' },
  { id: 10, name: 'Разрушаемые ящики', tag: 'CRATES', module: 'world' },
  // --- Player movement (11-16) ---
  { id: 11, name: 'Спринт', tag: 'SPRINT', module: 'player' },
  { id: 12, name: 'Стамина', tag: 'STAMINA', module: 'player' },
  { id: 13, name: 'Приседание', tag: 'CROUCH', module: 'player' },
  { id: 14, name: 'Скольжение', tag: 'SLIDE', module: 'player' },
  { id: 15, name: 'Двойной прыжок', tag: 'DBL_JUMP', module: 'player' },
  { id: 16, name: 'Рывок (dash)', tag: 'DASH', module: 'player' },
  // --- Weapons (17-27) ---
  { id: 17, name: 'Пистолет-пулемёт MP5', tag: 'W_SMG', module: 'config' },
  { id: 18, name: 'Пулемёт M249', tag: 'W_LMG', module: 'config' },
  { id: 19, name: 'Револьвер Desert Eagle', tag: 'W_REVOLVER', module: 'config' },
  { id: 20, name: 'Ракетница RPG-7', tag: 'W_ROCKET', module: 'config' },
  { id: 21, name: 'Крепление: прицел', tag: 'ATT_SIGHT', module: 'weapons' },
  { id: 22, name: 'Крепление: глушитель', tag: 'ATT_SILENCER', module: 'weapons' },
  { id: 23, name: 'Крепление: рукоятка', tag: 'ATT_GRIP', module: 'weapons' },
  { id: 24, name: 'Крепление: расширенный магазин', tag: 'ATT_EXTMAG', module: 'weapons' },
  { id: 25, name: 'Крепление: лазер', tag: 'ATT_LASER', module: 'weapons' },
  { id: 26, name: 'Скины оружия (6 шт)', tag: 'SKINS', module: 'config' },
  { id: 27, name: 'Отдача по паттернам', tag: 'RECOIL_PATTERN', module: 'weapons' },
  // --- Combat feel (28-35) ---
  { id: 28, name: 'Плавающие цифры урона', tag: 'DMG_NUMBERS', module: 'ui' },
  { id: 29, name: 'Хитмаркер в голову', tag: 'HEAD_MARKER', module: 'ui' },
  { id: 30, name: 'Лента убийств (killfeed)', tag: 'KILLFEED', module: 'ui' },
  { id: 31, name: 'Мульти-килл сообщения', tag: 'MULTIKILL', module: 'ui' },
  { id: 32, name: 'Бонус за голову', tag: 'HEAD_BONUS', module: 'game' },
  { id: 33, name: 'Килстрики (5 шт)', tag: 'KILLSTREAK', module: 'game' },
  { id: 34, name: 'Перки (15 шт)', tag: 'PERKS', module: 'game' },
  { id: 35, name: 'XP и уровни', tag: 'XP_LEVEL', module: 'game' },
  // --- Meta (36-42) ---
  { id: 36, name: 'Достижения (20 шт)', tag: 'ACHIEVEMENTS', module: 'game' },
  { id: 37, name: 'Таблица рекордов', tag: 'HIGHSCORES', module: 'game' },
  { id: 38, name: 'Миникарта', tag: 'MINIMAP', module: 'ui' },
  { id: 39, name: 'Компас', tag: 'COMPASS', module: 'ui' },
  { id: 40, name: 'Счётчик волны', tag: 'WAVE_UI', module: 'ui' },
  { id: 41, name: 'Босс-волны', tag: 'BOSSES', module: 'enemies' },
  { id: 42, name: 'Элитные враги (модификаторы)', tag: 'ELITES', module: 'enemies' },
  // --- Enemies (43-48) ---
  { id: 43, name: 'Враг-снайпер', tag: 'E_SNIPER', module: 'config' },
  { id: 44, name: 'Громила (brute)', tag: 'E_BRUTE', module: 'config' },
  { id: 45, name: 'Камикадзе (bomber)', tag: 'E_BOMBER', module: 'config' },
  { id: 46, name: 'Медик-целитель', tag: 'E_HEALER', module: 'config' },
  { id: 47, name: 'Летающий дрон', tag: 'E_DRONE', module: 'config' },
  { id: 48, name: 'Полоса HP над врагом', tag: 'E_HPBAR', module: 'ui' },
  // --- Pickups & interact (49-53) ---
  { id: 49, name: 'Подбор патронов', tag: 'AMMO_PICKUP', module: 'game' },
  { id: 50, name: 'Подбор аптечки', tag: 'MED_PICKUP', module: 'game' },
  { id: 51, name: 'Взрывные бочки', tag: 'BARRELS', module: 'world' },
  { id: 52, name: 'Авто-реген HP вне боя', tag: 'REGEN', module: 'player' },
  { id: 53, name: 'Система брони', tag: 'ARMOR', module: 'player' },
  // --- Powerups (54-58) ---
  { id: 54, name: 'Двойной урон', tag: 'PU_DMG', module: 'config' },
  { id: 55, name: 'Ускорение', tag: 'PU_SPEED', module: 'config' },
  { id: 56, name: 'Неуязвимость/броня', tag: 'PU_ARMOR', module: 'config' },
  { id: 57, name: 'Бесконечные патроны', tag: 'PU_INF', module: 'config' },
  { id: 58, name: 'Замедление времени', tag: 'PU_SLOWMO', module: 'config' },
  // --- Audio & juice (59-66) ---
  { id: 59, name: 'Процедурный звуковой движок', tag: 'AUDIO_SYNTH', module: 'audio' },
  { id: 60, name: 'Звук хедшота', tag: 'SND_HEADSHOT', module: 'audio' },
  { id: 61, name: 'Звук перезарядки', tag: 'SND_RELOAD', module: 'audio' },
  { id: 62, name: 'Шаги', tag: 'SND_FOOTSTEPS', module: 'audio' },
  { id: 63, name: 'Эмбиент/музыка', tag: 'MUSIC', module: 'audio' },
  { id: 64, name: 'Тряска экрана', tag: 'SCREEN_SHAKE', module: 'effects' },
  { id: 65, name: 'Вспышка огня', tag: 'MUZZLE_SMOKE', module: 'effects' },
  { id: 66, name: 'Гильзы и дырки от пуль', tag: 'SHELLS_DECALS', module: 'effects' },
  // --- Settings/UI (67-74) ---
  { id: 67, name: 'Настройка FOV', tag: 'SET_FOV', module: 'ui' },
  { id: 68, name: 'Чувствительность мыши', tag: 'SET_SENS', module: 'ui' },
  { id: 69, name: 'Инверсия Y', tag: 'SET_INVY', module: 'ui' },
  { id: 70, name: 'Пресеты качества', tag: 'SET_QUALITY', module: 'ui' },
  { id: 71, name: 'Масштаб разрешения', tag: 'SET_RESSCALE', module: 'ui' },
  { id: 72, name: 'Громкость (3 канала)', tag: 'SET_VOLUME', module: 'ui' },
  { id: 73, name: 'Сохранение настроек', tag: 'SET_PERSIST', module: 'ui' },
  { id: 74, name: 'Пауза с меню', tag: 'PAUSE', module: 'ui' },
  // --- Gunplay depth (75-81) ---
  { id: 75, name: 'Разные уровни ADS по оружию', tag: 'ADS_ZOOM', module: 'weapons' },
  { id: 76, name: 'Блум разброса при стрельбе', tag: 'SPREAD_BLOOM', module: 'weapons' },
  { id: 77, name: 'Пробивание пуль', tag: 'PENETRATION', module: 'weapons' },
  { id: 78, name: 'Взрывной урон (splash)', tag: 'SPLASH', module: 'weapons' },
  { id: 79, name: 'Трассеры', tag: 'TRACERS', module: 'effects' },
  { id: 80, name: 'Лазер при ношении (видно)', tag: 'LASER_BEAM', module: 'weapons' },
  { id: 81, name: 'Автоперезарядка при пустом магазине', tag: 'AUTO_RELOAD', module: 'weapons' },
  // --- Modes & systems (82-89) ---
  { id: 82, name: 'Режим выживания (волны)', tag: 'MODE_WAVES', module: 'game' },
  { id: 83, name: 'Бонусы между волнами (магазин перков)', tag: 'WAVE_SHOP', module: 'ui' },
  { id: 84, name: 'Уровень сложности', tag: 'DIFFICULTY', module: 'game' },
  { id: 85, name: 'Аим-ассист (опция)', tag: 'AIM_ASSIST', module: 'player' },
  { id: 86, name: 'Счёт с множителем комбо', tag: 'COMBO', module: 'game' },
  { id: 87, name: 'Автосохранение прогресса', tag: 'AUTOSAVE', module: 'game' },
  { id: 88, name: 'Кодекс оружия/врагов', tag: 'CODEX', module: 'ui' },
  { id: 89, name: 'FPS-счётчик', tag: 'FPS_COUNTER', module: 'ui' },
  // --- Polish (90-100) ---
  { id: 90, name: 'Стили прицела (8)', tag: 'XH_STYLES', module: 'config' },
  { id: 91, name: 'Цвета прицела (8)', tag: 'XH_COLORS', module: 'config' },
  { id: 92, name: 'Скины оружия применяемы', tag: 'SKIN_APPLY', module: 'weapons' },
  { id: 93, name: 'Нож (ближний бой)', tag: 'MELEE', module: 'weapons' },
  { id: 94, name: 'Гранаты (фраг/светошумовая)', tag: 'GRENADES', module: 'weapons' },
  { id: 95, name: 'Дымовая завеса', tag: 'SMOKE', module: 'effects' },
  { id: 96, name: 'Разрушаемые ящики-контейнеры', tag: 'BREAKABLE', module: 'world' },
  { id: 97, name: 'Подсказки туториала', tag: 'TUTORIAL', module: 'ui' },
  { id: 98, name: 'Экран статистики после смерти', tag: 'STATS_SCREEN', module: 'ui' },
  { id: 99, name: 'Кредиты/атрибуция', tag: 'CREDITS', module: 'ui' },
  { id: 100, name: 'Локализация RU/EN интерфейса', tag: 'I18N', module: 'ui' },
];

// Difficulty presets — Feature #84
export const DIFFICULTIES = {
  easy: { id: 'easy', name: 'Новобранец', hpMul: 0.7, dmgMul: 0.6, spawnMul: 0.8, scoreMul: 0.8 },
  normal: { id: 'normal', name: 'Солдат', hpMul: 1.0, dmgMul: 1.0, spawnMul: 1.0, scoreMul: 1.0 },
  hard: { id: 'hard', name: 'Ветеран', hpMul: 1.4, dmgMul: 1.3, spawnMul: 1.3, scoreMul: 1.5 },
  nightmare: { id: 'nightmare', name: 'Кошмар', hpMul: 2.0, dmgMul: 1.8, spawnMul: 1.6, scoreMul: 2.2 },
};

// I18N — Feature #100
export const I18N = {
  ru: {
    play: 'ИГРАТЬ', settings: 'НАСТРОЙКИ', codex: 'КОДЕКС', scores: 'РЕКОРДЫ',
    quit: 'ВЫХОД', resume: 'ПРОДОЛЖИТЬ', restart: 'ЗАНОВО', menu: 'В МЕНЮ',
    wave: 'ВОЛНА', score: 'СЧЁТ', kills: 'УБИЙСТВ', level: 'УРОВЕНЬ',
    hp: 'ЗДОРОВЬЕ', armor: 'БРОНЯ', ammo: 'ПАТРОНЫ', stamina: 'ВЫНОСЛИВОСТЬ',
    dead: 'ТЫ ПОГИБ', stats: 'СТАТИСТИКА', next: 'ДАЛЕЕ', buy: 'КУПИТЬ',
    perk: 'ПЕРК', selected: 'ВЫБРАН', locked: 'ЗАБЛОКИРОВАНО',
    sensitivity: 'Чувствительность', fov: 'Поле зрения', volume: 'Громкость',
    quality: 'Качество', crosshair: 'Прицел', language: 'Язык',
    map: 'Карта', difficulty: 'Сложность', enemies: 'ВРАГИ',
    boss: 'БОСС', victory: 'ВОЛНА ОТБИТА', incoming: 'ПРИБЛИЖАЕТСЯ',
    pressPlay: 'Нажми, чтобы играть', lockedWeapon: 'Откроется на ур.',
    attachments: 'АПГРЕЙДЫ', skins: 'СКИНЫ', tutorial: 'Подсказка',
  },
  en: {
    play: 'PLAY', settings: 'SETTINGS', codex: 'CODEX', scores: 'SCORES',
    quit: 'QUIT', resume: 'RESUME', restart: 'RESTART', menu: 'MENU',
    wave: 'WAVE', score: 'SCORE', kills: 'KILLS', level: 'LEVEL',
    hp: 'HEALTH', armor: 'ARMOR', ammo: 'AMMO', stamina: 'STAMINA',
    dead: 'YOU DIED', stats: 'STATISTICS', next: 'NEXT', buy: 'BUY',
    perk: 'PERK', selected: 'EQUIPPED', locked: 'LOCKED',
    sensitivity: 'Sensitivity', fov: 'Field of view', volume: 'Volume',
    quality: 'Quality', crosshair: 'Crosshair', language: 'Language',
    map: 'Map', difficulty: 'Difficulty', enemies: 'ENEMIES',
    boss: 'BOSS', victory: 'WAVE CLEARED', incoming: 'INCOMING',
    pressPlay: 'Press to play', lockedWeapon: 'Unlocks at lvl',
    attachments: 'UPGRADES', skins: 'SKINS', tutorial: 'Hint',
  },
};

export function t(lang, key) {
  return (I18N[lang] && I18N[lang][key]) || I18N.ru[key] || key;
}
