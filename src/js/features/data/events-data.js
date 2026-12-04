// =============================================================================
// Данные: события волн (мутаторы)
// -----------------------------------------------------------------------------
// Начиная с 3-й волны с некоторой вероятностью волна получает особое событие:
// временные правила, которые меняют темп боя и награды. Каждое событие —
// набор модификаторов (mods) на одну волну + множитель опыта и денег.
// Поле `weight` — относительная частота, `minWave` — с какой волны доступно,
// `exclusive` — нельзя сочетать с волной босса.
// =============================================================================

export const EVENT_CHANCE_BASE = 0.22; // шанс события на волне
export const EVENT_CHANCE_PER_WAVE = 0.012; // прибавка за каждую волну
export const EVENT_CHANCE_MAX = 0.55;
export const EVENT_MIN_WAVE = 3;
export const EVENT_COOLDOWN = 1; // минимум обычных волн между событиями

export const WAVE_EVENTS = [
  {
    id: 'goldrush',
    name: 'Золотая лихорадка',
    icon: 'coins',
    color: '#ffd56b',
    desc: 'Каждый заражённый несёт наличные. Деньги ×2, предметы выпадают чаще.',
    weight: 10,
    minWave: 3,
    mods: { moneyGain: 2, dropChance: 1.5 },
    xp: 1,
  },
  {
    id: 'sprint',
    name: 'Бег мертвецов',
    icon: 'zap',
    color: '#ff6a5c',
    desc: 'Заражённые бегут на 30% быстрее, но их меньше. Опыт ×1,4.',
    weight: 9,
    minWave: 4,
    mods: { zombieSpeed: 1.3, zombieCount: 0.8 },
    xp: 1.4,
  },
  {
    id: 'armored',
    name: 'Бронированная орда',
    icon: 'shield',
    color: '#9fb4c8',
    desc: 'Здоровье заражённых +45%. Попадания в голову наносят на 25% больше урона.',
    weight: 8,
    minWave: 5,
    mods: { zombieHp: 1.45, headshotDamage: 1.25 },
    xp: 1.5,
  },
  {
    id: 'swarm',
    name: 'Рой',
    icon: 'users',
    color: '#c6f432',
    desc: 'Заражённых в полтора раза больше, но каждый слабее. Опыт ×1,3.',
    weight: 9,
    minWave: 3,
    mods: { zombieCount: 1.5, zombieHp: 0.7 },
    xp: 1.3,
  },
  {
    id: 'headhunt',
    name: 'Точный расчёт',
    icon: 'target',
    color: '#67c6ff',
    desc: 'Урон в голову ×1,6, по телу ×0,75. Отличный момент для снайперов.',
    weight: 7,
    minWave: 4,
    mods: { headshotDamage: 1.6 },
    fn: {
      // по телу (не взрывы и не огонь) урон снижен
      damageDealt: (c) => {
        const o = c?.opts || {};
        return o.part === 'head' || o.explosive || o.fire ? 1 : 0.75;
      },
    },
    xp: 1.25,
  },
  {
    id: 'adrenaline',
    name: 'Адреналин',
    icon: 'heart',
    color: '#ff8fb1',
    desc: 'Скорость бега +15%, перезарядка на 20% быстрее, выносливость тратится вдвое медленнее.',
    weight: 8,
    minWave: 3,
    mods: { moveSpeed: 1.15, reloadTime: 0.8, staminaDrain: 0.5 },
    xp: 0.9,
  },
  {
    id: 'glass',
    name: 'Стеклянная пушка',
    icon: 'crosshair',
    color: '#ffb23e',
    desc: 'Вы наносите на 50% больше урона, но и получаете на 50% больше.',
    weight: 6,
    minWave: 6,
    mods: { damageDealt: 1.5, damageTaken: 1.5 },
    xp: 1.5,
  },
  {
    id: 'scarcity',
    name: 'Дефицит',
    icon: 'backpack',
    color: '#b9c1cc',
    desc: 'Предметы почти не выпадают, но опыт за волну ×1,6.',
    weight: 6,
    minWave: 5,
    mods: { dropChance: 0.3 },
    xp: 1.6,
  },
  {
    id: 'heavy',
    name: 'Тяжёлая артиллерия',
    icon: 'bomb',
    color: '#ff7a3c',
    desc: 'Взрывы наносят вдвое больше урона и почти не ранят вас.',
    weight: 6,
    minWave: 5,
    mods: { grenadeDamage: 2, explosionSelfDamage: 0.25 },
    xp: 1,
  },
  {
    id: 'brawl',
    name: 'Рукопашная',
    icon: 'sword',
    color: '#e05a4f',
    desc: 'Урон в ближнем бою ×2,5, огнестрельное оружие наносит на 20% меньше урона.',
    weight: 5,
    minWave: 4,
    mods: { meleeDamage: 2.5, damageDealt: 0.8 },
    xp: 1.3,
  },
  {
    id: 'regen',
    name: 'Полевой госпиталь',
    icon: 'cross',
    color: '#66ff99',
    desc: 'Здоровье восстанавливается само (3 HP/с вне боя), лечение +50%.',
    weight: 6,
    minWave: 3,
    mods: { healing: 1.5 },
    add: { hpRegen: 3 },
    xp: 0.85,
  },
  {
    id: 'lowgrav',
    name: 'Аномалия',
    icon: 'mountain',
    color: '#a58bff',
    desc: 'Гравитация ослабла: прыжки втрое выше, падения не опасны.',
    weight: 4,
    minWave: 6,
    mods: { gravity: 0.38 },
    xp: 1.1,
  },
  {
    id: 'fury',
    name: 'Ярость',
    icon: 'flame',
    color: '#ff4a3d',
    desc: 'Скорострельность +25% и отдача −30%. Заражённые бьют на 25% больнее.',
    weight: 6,
    minWave: 5,
    mods: { fireRate: 1.25, recoil: 0.7, damageTaken: 1.25 },
    xp: 1.2,
  },
  {
    id: 'blitz',
    name: 'Блиц',
    icon: 'clock',
    color: '#ffd56b',
    desc: 'Волна идёт быстрее: заражённые на 15% быстрее, перерыв после волны короче. Опыт ×1,35.',
    weight: 5,
    minWave: 7,
    mods: { zombieSpeed: 1.15, intermission: 0.5 },
    xp: 1.35,
  },
  {
    id: 'titans',
    name: 'Ночь титанов',
    icon: 'skull',
    color: '#ff5a4e',
    desc: 'Заражённых вдвое меньше, но они вдвое крепче и дают втрое больше денег.',
    weight: 4,
    minWave: 8,
    mods: { zombieCount: 0.5, zombieHp: 2, moneyGain: 3 },
    xp: 1.5,
    exclusive: true,
  },
];

export const EVENT_MAP = Object.fromEntries(WAVE_EVENTS.map((e) => [e.id, e]));

/** Шанс события на волне n (чистая функция). */
export function eventChance(n, sinceLast = 99) {
  if (n < EVENT_MIN_WAVE || sinceLast <= EVENT_COOLDOWN) return 0;
  return Math.min(EVENT_CHANCE_MAX, EVENT_CHANCE_BASE + (n - EVENT_MIN_WAVE) * EVENT_CHANCE_PER_WAVE);
}

/** Доступные события для волны (с учётом босса). */
export function eventsFor(n, boss = false) {
  return WAVE_EVENTS.filter((e) => n >= e.minWave && !(boss && e.exclusive));
}

/** Текстовое описание модификаторов события (для подсказок). */
export function eventModsText(ev) {
  const NAMES = {
    moneyGain: 'деньги',
    dropChance: 'выпадение',
    zombieSpeed: 'скорость зомби',
    zombieCount: 'число зомби',
    zombieHp: 'здоровье зомби',
    headshotDamage: 'урон в голову',
    damageDealt: 'урон',
    moveSpeed: 'скорость',
    reloadTime: 'перезарядка',
    staminaDrain: 'расход выносливости',
    damageTaken: 'получаемый урон',
    grenadeDamage: 'урон взрывов',
    explosionSelfDamage: 'урон себе от взрывов',
    meleeDamage: 'ближний бой',
    healing: 'лечение',
    gravity: 'гравитация',
    fireRate: 'скорострельность',
    recoil: 'отдача',
    intermission: 'перерыв',
  };
  const out = [];
  for (const [k, v] of Object.entries(ev.mods || {})) {
    const pct = Math.round((v - 1) * 100);
    out.push(`${NAMES[k] || k} ${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%`);
  }
  for (const [k, v] of Object.entries(ev.add || {})) {
    if (k === 'hpRegen') out.push(`регенерация +${v} HP/с`);
  }
  if (ev.fn?.damageDealt && ev.id === 'headhunt') out.push('урон по телу −25%');
  if (ev.xp && ev.xp !== 1) out.push(`опыт ×${String(ev.xp).replace('.', ',')}`);
  return out;
}
