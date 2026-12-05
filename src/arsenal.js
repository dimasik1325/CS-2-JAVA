// ============================================================
// ARENA STRIKE — extended arsenal data: attachments, ammo
// types, ballistics tables, weapon lore, blueprints
// ============================================================

// ------------------------------------------------------------
// Attachment slots & items (Feature #16)
// ------------------------------------------------------------
export const ATTACHMENT_SLOTS = [
  { id: 'sight', name: 'Оптика' },
  { id: 'muzzle', name: 'Дуло' },
  { id: 'under', name: 'Цевьё' },
  { id: 'mag', name: 'Магазин' },
  { id: 'stock', name: 'Приклад' },
  { id: 'grip', name: 'Рукоять' },
];

export const ATTACHMENTS = [
  // --- sights ---
  { id: 'red_dot', slot: 'sight', name: 'Красная точка', price: 300, stats: { adsSpeed: 0.05, accuracy: 2 }, desc: 'Быстрый прицел, чистая точка.' },
  { id: 'holo', slot: 'sight', name: 'Голограмма', price: 450, stats: { adsSpeed: 0.02, accuracy: 3, fov: 1 }, desc: 'Широкое поле зрения.' },
  { id: 'acog', slot: 'sight', name: 'ACOG ×4', price: 600, stats: { zoom: 4, accuracy: 6, adsSpeed: -0.08 }, desc: 'Дальний бой, медленный прицел.' },
  { id: 'scope8', slot: 'sight', name: 'Оптика ×8', price: 900, stats: { zoom: 8, accuracy: 10, adsSpeed: -0.15, stability: 4 }, desc: 'Снайперская классика.' },
  { id: 'iron', slot: 'sight', name: 'Стандартные целики', price: 0, stats: {}, desc: 'Заводской вариант.' },
  // --- muzzle ---
  { id: 'comp', slot: 'muzzle', name: 'Компенсатор', price: 350, stats: { recoil: -8, loudness: 5 }, desc: 'Меньше отдача, громче выстрел.' },
  { id: 'flash', slot: 'muzzle', name: 'Пламегаситель', price: 300, stats: { flash: -70, loudness: -5 }, desc: 'Нет вспышки, тише.' },
  { id: 'supp', slot: 'muzzle', name: 'Глушитель', price: 700, stats: { loudness: -40, damage: -2, recoil: -3 }, desc: 'Тихо, но чуть меньше урон.' },
  { id: 'brake', slot: 'muzzle', name: 'Дульный тормоз', price: 400, stats: { recoil: -12, spread: 3 }, desc: 'Сильное гашение отдачи.' },
  // --- under ---
  { id: 'laser', slot: 'under', name: 'Лазер', price: 250, stats: { hipAccuracy: 8, visible: true }, desc: 'Точность с бедра + лазер виден.' },
  { id: 'flashlight', slot: 'under', name: 'Фонарь', price: 200, stats: { light: true, visible: true }, desc: 'Освещает коридоры.' },
  { id: 'foregrip', slot: 'under', name: 'Цевьё-рукоять', price: 350, stats: { recoil: -6, adsSpeed: -0.02 }, desc: 'Контроль вертикали.' },
  { id: 'bipod', slot: 'under', name: 'Сошкой', price: 400, stats: { stability: 12, mobility: -4 }, desc: 'Идеально из упора.' },
  // --- mag ---
  { id: 'ext_mag', slot: 'mag', name: 'Увеличенный магазин', price: 400, stats: { magSize: 15, reloadSpeed: -10 }, desc: '+15 патронов, чуть дольше перезарядка.' },
  { id: 'fast_mag', slot: 'mag', name: 'Быстрый магазин', price: 350, stats: { reloadSpeed: 20 }, desc: 'Быстрая перезарядка.' },
  { id: 'drum', slot: 'mag', name: 'Барабанный', price: 750, stats: { magSize: 30, reloadSpeed: -25, mobility: -3 }, desc: 'Много патронов, тяжело.' },
  // --- stock ---
  { id: 'light_stock', slot: 'stock', name: 'Лёгкий приклад', price: 300, stats: { mobility: 5, recoil: 4 }, desc: 'Быстрее двигаться, сильнее отдача.' },
  { id: 'heavy_stock', slot: 'stock', name: 'Тяжёлый приклад', price: 350, stats: { recoil: -10, adsSpeed: -0.05, stability: 5 }, desc: 'Стабильнее, медленнее.' },
  { id: 'folding', slot: 'stock', name: 'Складной', price: 320, stats: { mobility: 7, accuracy: -3 }, desc: 'Динамика в ущерб точности.' },
  // --- grip ---
  { id: 'angled', slot: 'grip', name: 'Наклонная рукоять', price: 280, stats: { adsSpeed: 6, recoil: -3 }, desc: 'Быстрее поднимать.' },
  { id: 'vertical', slot: 'grip', name: 'Вертикальная', price: 300, stats: { recoil: -7 }, desc: 'Контроль отдачи.' },
  { id: 'rubber', slot: 'grip', name: 'Резиновая', price: 260, stats: { stability: 4, reloadSpeed: 5 }, desc: 'Удобный хват.' },
];

// ------------------------------------------------------------
// Ammo types (Feature #101 — special ammo)
// ------------------------------------------------------------
export const AMMO_TYPES = [
  { id: 'standard', name: 'Стандарт', price: 0, mult: { damage: 1, armorPen: 1, speed: 1, spread: 1 }, desc: 'Обычные патроны.' },
  { id: 'ap', name: 'Бронебойные', price: 200, mult: { damage: 0.95, armorPen: 1.6, speed: 1.1, spread: 1 }, desc: 'Пробивают броню врагов.' },
  { id: 'hp', name: 'Экспансивные', price: 180, mult: { damage: 1.15, armorPen: 0.7, speed: 0.9, spread: 1.15 }, desc: 'Больше урона, легче рикошет.' },
  { id: 'match', name: 'Снайперские', price: 350, mult: { damage: 1.1, armorPen: 1.2, speed: 1.35, spread: 0.75 }, desc: 'Высокая скорость, минимальный разброс.' },
  { id: 'tracer', name: 'Трассирующие', price: 150, mult: { damage: 1, armorPen: 1, speed: 1, spread: 1 }, tracer: true, desc: 'Видимая трасса (уровень видимости врагу +).' },
  { id: 'incendiary', name: 'Зажигательные', price: 400, mult: { damage: 0.85, armorPen: 0.9, speed: 0.95, spread: 1.1 }, burn: 3, desc: 'Поджигают цель на 3 сек.' },
  { id: 'subsonic', name: 'Дозвуковые', price: 250, mult: { damage: 0.9, armorPen: 0.9, speed: 0.55, spread: 1.05 }, quiet: true, desc: 'Почти бесшумные с глушителем.' },
];

// ------------------------------------------------------------
// Ballistics: drop & damage falloff per 100m
// ------------------------------------------------------------
export const BALLISTICS = {
  // velocity m/s, gravity drop factor, falloff start/end m, minMult
  pistol: { velocity: 380, drop: 9.8, falloffStart: 25, falloffEnd: 60, minMult: 0.55 },
  smg: { velocity: 400, drop: 9.8, falloffStart: 30, falloffEnd: 70, minMult: 0.5 },
  rifle: { velocity: 750, drop: 9.8, falloffStart: 50, falloffEnd: 120, minMult: 0.65 },
  dmr: { velocity: 850, drop: 9.6, falloffStart: 80, falloffEnd: 180, minMult: 0.75 },
  sniper: { velocity: 950, drop: 9.4, falloffStart: 120, falloffEnd: 300, minMult: 0.8 },
  shotgun: { velocity: 420, drop: 12, falloffStart: 8, falloffEnd: 35, minMult: 0.2 },
  lmg: { velocity: 700, drop: 10, falloffStart: 45, falloffEnd: 110, minMult: 0.6 },
};

export function ballisticsFor(classId) {
  return BALLISTICS[classId] || BALLISTICS.rifle;
}

// damage multiplier by distance
export function falloffMult(b, dist) {
  if (dist <= b.falloffStart) return 1;
  if (dist >= b.falloffEnd) return b.minMult;
  const t = (dist - b.falloffStart) / (b.falloffEnd - b.falloffStart);
  return 1 + (b.minMult - 1) * t;
}

// vertical drop in meters after time t
export function dropAt(b, dist) {
  const t = dist / b.velocity;
  return 0.5 * b.drop * t * t;
}

// ------------------------------------------------------------
// Weapon lore / flavor
// ------------------------------------------------------------
export const WEAPON_LORE = {
  ak47: '«Калаш». Простая, злая, вечная. В любой песчаной буре — она первый голос.',
  m4a1: 'Молчаливый профессионал. Точный, послушный, без лишних слов.',
  mp5: 'Идеал для узких коридоров: тишина, темп, контроль.',
  vector: 'Диабло скорострельности. Звук — как шелест, урон — как лавина.',
  m249: 'Полевой пулемёт. Не целится — убеждает.',
  awm: 'Один выстрел — одно решение. Тяжёлая, но справедливая.',
  m24: 'Снайперская классика: консервативная, но безупречная на дистанции.',
  scar: 'Штурмовая винтовка для тех, кто идёт первым.',
  uzi: 'Крошечный шторм. В метре от врага — царство темпа.',
  famas: 'Французский двухтактный ритм. Быстрый отсекающий огонь.',
  m870: 'Дробовик, который спорит с пространством — и побеждает.',
  sp12: 'Двенадцать калибров убеждений. Близко — не спорь.',
  deagle: 'Пистолет-легенда. Отдача как вопрос: «Ты серьёзно?»',
  glock: 'Служебный верный. Всегда под рукой, всегда готов.',
  usp: 'Тихий титан пистолетного класса.',
  desert_eagle: 'Хромированная артиллерия в ладони.',
};

// ------------------------------------------------------------
// Blueprints: craft finishes from parts
// ------------------------------------------------------------
export const BLUEPRINTS = [
  { id: 'bp_digital', result: 'digital', parts: { scrap: 20, crystal: 2 }, station: 'workbench', time: 30 },
  { id: 'bp_hex', result: 'hex', parts: { scrap: 18, crystal: 3 }, station: 'workbench', time: 30 },
  { id: 'bp_tiger', result: 'tiger', parts: { scrap: 30, crystal: 4, cloth: 5 }, station: 'workbench', time: 45 },
  { id: 'bp_dragon', result: 'dragon', parts: { scrap: 35, crystal: 6, cloth: 4 }, station: 'workbench', time: 60 },
  { id: 'bp_aurora', result: 'aurora', parts: { scrap: 40, crystal: 10 }, station: 'workbench', time: 90 },
  { id: 'bp_gold', result: 'gold', parts: { scrap: 50, crystal: 8, gold: 5 }, station: 'forge', time: 120 },
  { id: 'bp_blood', result: 'blood_moon', parts: { scrap: 60, crystal: 12, gold: 3 }, station: 'forge', time: 150 },
  { id: 'bp_void', result: 'void', parts: { scrap: 80, crystal: 16, gold: 8 }, station: 'forge', time: 180 },
];

export const MATERIALS = {
  scrap: { name: 'Лом', icon: '🔩' },
  crystal: { name: 'Кристалл', icon: '💎' },
  cloth: { name: 'Ткань', icon: '🧵' },
  gold: { name: 'Золото', icon: '🪙' },
};

// ------------------------------------------------------------
// Attachment stat aggregation
// ------------------------------------------------------------
export function aggregateAttachments(attachIds) {
  const out = {
    adsSpeed: 0, accuracy: 0, zoom: 0, recoil: 0, spread: 0,
    hipAccuracy: 0, magSize: 0, reloadSpeed: 0, mobility: 0,
    stability: 0, damage: 0, loudness: 0, flash: 0, armorPen: 0,
  };
  for (const id of attachIds || []) {
    const a = ATTACHMENTS.find((x) => x.id === id);
    if (!a) continue;
    for (const [k, v] of Object.entries(a.stats || {})) {
      if (typeof v === 'number' && k in out) out[k] += v;
    }
  }
  return out;
}

// ------------------------------------------------------------
// Weapon stat compare helper for UI
// ------------------------------------------------------------
export function compareWeapons(a, b) {
  const keys = ['damage', 'rpm', 'magSize', 'reloadTime', 'range', 'mobility', 'stability', 'accuracy'];
  const rows = [];
  for (const k of keys) {
    const va = a[k] ?? 0;
    const vb = b[k] ?? 0;
    rows.push({
      key: k,
      a: va,
      b: vb,
      better: va === vb ? 0 : va > vb ? 1 : -1, // for damage higher better; mobility higher better too
    });
  }
  return rows;
}

// ------------------------------------------------------------
// Attachment UI build data
// ------------------------------------------------------------
export function attachmentsForSlot(slot) {
  return ATTACHMENTS.filter((a) => a.slot === slot);
}

export function describeAttachment(id) {
  const a = ATTACHMENTS.find((x) => x.id === id);
  if (!a) return null;
  const parts = [];
  for (const [k, v] of Object.entries(a.stats || {})) {
    if (typeof v !== 'number' || v === 0) continue;
    const label = ATTACH_STAT_LABELS[k] || k;
    parts.push(`${label} ${v > 0 ? '+' : ''}${v}${ATTACH_STAT_SUFFIX[k] || ''}`);
  }
  return { ...a, statLines: parts };
}

const ATTACH_STAT_LABELS = {
  adsSpeed: 'Скор. прицела',
  accuracy: 'Точность',
  zoom: 'Зум',
  recoil: 'Отдача',
  spread: 'Разброс',
  hipAccuracy: 'С бедра',
  magSize: 'Магазин',
  reloadSpeed: 'Перезарядка',
  mobility: 'Мобильность',
  stability: 'Стабильность',
  damage: 'Урон',
  loudness: 'Шум',
  flash: 'Вспышка',
  armorPen: 'Пробитие',
};

const ATTACH_STAT_SUFFIX = {
  adsSpeed: '%',
  accuracy: '',
  zoom: 'x',
  recoil: '%',
  spread: '%',
  hipAccuracy: '',
  magSize: '',
  reloadSpeed: '%',
  mobility: '%',
  stability: '',
  damage: '%',
  loudness: '%',
  flash: '%',
  armorPen: '%',
};

// ------------------------------------------------------------
// Preset loadout builders (meta configurations)
// ------------------------------------------------------------
export const META_PRESETS = [
  {
    id: 'rush',
    name: 'Раш',
    desc: 'Быстрый темп, ближняя дистанция',
    weapons: { primary: 'mp5', secondary: 'glock', knife: 'knife_default' },
    attachments: { primary: ['red_dot', 'flash', 'laser', 'fast_mag', 'light_stock', 'angled'] },
    perks: ['quickswitch', 'lightweight'],
  },
  {
    id: 'anchor',
    name: 'Якорь',
    desc: 'Контроль точки, средняя дистанция',
    weapons: { primary: 'm4a1', secondary: 'usp', knife: 'knife_bayonet' },
    attachments: { primary: ['holo', 'comp', 'foregrip', 'ext_mag', 'heavy_stock', 'vertical'] },
    perks: ['scavenger', 'toughskin'],
  },
  {
    id: 'sniper',
    name: 'Снайпер',
    desc: 'Дальний контроль коридоров',
    weapons: { primary: 'awm', secondary: 'desert_eagle', knife: 'knife_karambit' },
    attachments: { primary: ['scope8', 'brake', 'bipod', 'fast_mag', 'heavy_stock', 'rubber'] },
    perks: ['stability', 'ghost'],
  },
  {
    id: 'support',
    name: 'Поддержка',
    desc: 'Пулемёт + гранаты, зона контроля',
    weapons: { primary: 'm249', secondary: 'usp', knife: 'knife_default' },
    attachments: { primary: ['holo', 'brake', 'bipod', 'drum', 'heavy_stock', 'vertical'] },
    perks: ['explosive', 'scavenger'],
  },
  {
    id: 'shotgun',
    name: 'Штурм',
    desc: 'Дробовик в упор',
    weapons: { primary: 'm870', secondary: 'glock', knife: 'knife_bayonet' },
    attachments: { primary: ['iron', 'flash', 'laser', 'fast_mag', 'light_stock', 'angled'] },
    perks: ['quickswitch', 'vampire'],
  },
];

// ------------------------------------------------------------
// Weapon blueprint unlock via usage
// ------------------------------------------------------------
export const WEAPON_MASTERY = {
  kills: 100, // kills to unlock gold finish for that weapon
  headshots: 25,
  wins: 5,
};

export function masteryProgress(stats) {
  const kills = Math.min(1, (stats.kills || 0) / WEAPON_MASTERY.kills);
  const hs = Math.min(1, (stats.headshots || 0) / WEAPON_MASTERY.headshots);
  const wins = Math.min(1, (stats.wins || 0) / WEAPON_MASTERY.wins);
  const total = (kills + hs + wins) / 3;
  return { kills, headshots: hs, wins, total, complete: total >= 1 };
}
