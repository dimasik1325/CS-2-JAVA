// =============================================================================
// Режимы игры
// -----------------------------------------------------------------------------
// Каждый режим задаёт:
//   mods     — множители каналов (см. MOD_CHANNELS в core/bus.js);
//   rules    — особые правила, которые исполняет modes.js;
//   goal     — цель режима (волна), за выполнение — награда и событие
//              x:modeComplete { mode };
//   unlock   — уровень профиля, с которого режим доступен.
// =============================================================================

export const MODES = [
  {
    id: 'survival',
    name: 'Выживание',
    icon: 'shield',
    tag: 'Классика',
    desc: 'Бесконечные волны заражённых, боссы каждые 5 волн, Повелитель на 20-й. Покупайте оружие между волнами и держитесь до конца.',
    unlock: 1,
    goal: { wave: 10 },
    reward: { credits: 250, xp: 1500 },
    mods: {},
    rules: {},
    xpMult: 1,
  },
  {
    id: 'hardcore',
    name: 'Хардкор',
    icon: 'skull',
    tag: 'Для ветеранов',
    desc: 'Двойной входящий урон, заражённые быстрее, броня поглощает меньше. Зато деньги ×1,25 и опыт ×1,5.',
    unlock: 5,
    goal: { wave: 10 },
    reward: { credits: 600, xp: 4000 },
    mods: { damageTaken: 2, zombieSpeed: 1.12, moneyGain: 1.25 },
    rules: { noCrosshairHints: true },
    xpMult: 1.5,
  },
  {
    id: 'gungame',
    name: 'Гонка вооружений',
    icon: 'layers',
    tag: 'Динамика',
    desc: 'Оружие меняется само каждые 4 убийства: от пистолета до пулемёта. Магазин закрыт, решает только скорость реакции. Финал — нож.',
    unlock: 8,
    goal: { ladder: true },
    reward: { credits: 500, xp: 3000 },
    mods: { moneyGain: 0.5 },
    rules: { ladder: true, killsPerStep: 4, noShop: true },
    xpMult: 1.2,
  },
  {
    id: 'timeattack',
    name: 'На время',
    icon: 'clock',
    tag: '10 минут',
    desc: 'Десять минут, короткие передышки и бонус за каждую пройденную волну. Пройдите как можно больше волн, пока не истёк таймер.',
    unlock: 3,
    goal: { timer: true },
    reward: { credits: 350, xp: 2200 },
    mods: { intermission: 0.35, moneyGain: 1.15 },
    rules: { timeLimit: 600 },
    xpMult: 1.15,
  },
  {
    id: 'headhunter',
    name: 'Охотник за головами',
    icon: 'target',
    tag: 'Точность',
    desc: 'Попадания в тело почти не наносят урона, выстрелы в голову — полуторный. Взрывы и огонь ослаблены. Проверка настоящей меткости.',
    unlock: 10,
    goal: { wave: 8 },
    reward: { credits: 500, xp: 3200 },
    mods: {},
    rules: { headOnly: true },
    xpMult: 1.35,
  },
  {
    id: 'hordenight',
    name: 'Ночь орды',
    icon: 'users',
    tag: 'Массовка',
    desc: 'Вечная ночь и туман. Заражённых в 1,7 раза больше, но они слабее. Боеприпасы выпадают чаще. Идеально для пулемётов и гранат.',
    unlock: 12,
    goal: { wave: 10 },
    reward: { credits: 550, xp: 3500 },
    mods: { zombieCount: 1.7, zombieHp: 0.7, dropChance: 1.35, moneyGain: 0.85 },
    rules: { weather: 'fog', night: true },
    xpMult: 1.25,
  },
  {
    id: 'pistols',
    name: 'Только пистолеты',
    icon: 'crosshair',
    tag: 'Испытание',
    desc: 'В руках только пистолет и нож. Пистолеты наносят +30% урона, перезаряжаются быстрее. Магазин продаёт лишь пистолеты.',
    unlock: 6,
    goal: { wave: 8 },
    reward: { credits: 450, xp: 2800 },
    mods: { reloadTime: 0.85 },
    rules: { onlyCats: ['pistol', 'melee'], catDamage: { pistol: 1.3 } },
    xpMult: 1.3,
  },
  {
    id: 'lowgrav',
    name: 'Низкая гравитация',
    icon: 'mountain',
    tag: 'Весело',
    desc: 'Гравитация ослаблена втрое: высокие прыжки, долгие полёты и гранаты, улетающие за горизонт. Чистое веселье.',
    unlock: 4,
    goal: { wave: 6 },
    reward: { credits: 250, xp: 1600 },
    mods: { gravity: 0.38, moveSpeed: 1.08 },
    rules: {},
    xpMult: 1,
  },
  {
    id: 'ironman',
    name: 'Железный человек',
    icon: 'heart',
    tag: 'Без лечения',
    desc: 'Аптечки и лечение не работают, регенерации нет. Каждая царапина остаётся с вами до конца. Опыт ×1,75.',
    unlock: 15,
    goal: { wave: 8 },
    reward: { credits: 800, xp: 5000 },
    mods: { healing: 0, hpRegen: 0 },
    rules: { noHeal: true },
    xpMult: 1.75,
  },
];

export const MODE_MAP = Object.fromEntries(MODES.map((m) => [m.id, m]));

/** Лестница оружия для «Гонки вооружений» (id из weapons.js). */
export const GUNGAME_LADDER = [
  'glock',
  'm1911',
  'deagle',
  'revolver',
  'uzi',
  'mp5',
  'vector',
  'p90',
  'pump',
  'spas12',
  'aa12',
  'ak47',
  'm4a1',
  'scar',
  'm16',
  'awp',
  'barrett',
  'minigun',
  'm60',
  'knife',
];

/** Человекочитаемое описание цели режима. */
export function goalText(m) {
  if (m.goal?.ladder) return 'Пройти всю лестницу оружия';
  if (m.goal?.timer) return 'Продержаться до конца таймера';
  if (m.goal?.wave) return `Пережить ${m.goal.wave} волн`;
  return '—';
}

/** Список модификаторов для карточки режима. */
export function modsText(m) {
  const out = [];
  const pct = (v) => `${v >= 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}%`;
  const NAMES = {
    damageTaken: 'входящий урон',
    zombieSpeed: 'скорость зомби',
    moneyGain: 'деньги',
    intermission: 'передышка',
    zombieCount: 'число зомби',
    zombieHp: 'здоровье зомби',
    dropChance: 'выпадение предметов',
    reloadTime: 'время перезарядки',
    gravity: 'гравитация',
    moveSpeed: 'скорость бега',
  };
  for (const [k, v] of Object.entries(m.mods || {})) {
    if (k === 'healing' || k === 'hpRegen') continue;
    if (NAMES[k]) out.push(`${NAMES[k]} ${pct(v)}`);
  }
  if (m.rules?.noHeal) out.push('лечение отключено');
  if (m.rules?.headOnly) out.push('урон только в голову');
  if (m.rules?.ladder) out.push('оружие меняется само');
  if (m.rules?.timeLimit) out.push(`лимит ${Math.round(m.rules.timeLimit / 60)} мин`);
  if (m.rules?.onlyCats) out.push('только пистолеты');
  if (m.xpMult && m.xpMult !== 1) out.push(`опыт ×${String(m.xpMult).replace('.', ',')}`);
  return out;
}
