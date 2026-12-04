// =============================================================================
// Данные: мутаторы — модификаторы забега с бонусом к опыту и кредитам
// -----------------------------------------------------------------------------
// Мутаторы выбираются перед забегом (кроме операций). Сложные дают бонус к
// опыту и итоговым кредитам, весёлые/облегчающие — штраф. Итоговый множитель
// ограничен диапазоном [MIN_BONUS; MAX_BONUS].
//
// mods — каналы модификаторов (множители, кроме maxHp — прибавка);
// fn   — особые правила, которые нельзя выразить числом;
// unlock — уровень профиля, с которого мутатор доступен.
// =============================================================================

export const MAX_BONUS = 1.5; // +150%
export const MIN_BONUS = -0.6; // −60%

export const MUTATORS = [
  // ---------------------------------------------------------------- сложные
  {
    id: 'glass',
    name: 'Стеклянная пушка',
    icon: 'zap',
    group: 'hard',
    desc: 'Вы наносите в полтора раза больше урона, но и получаете вдвое больше.',
    mods: { damageTaken: 2, damageDealt: 1.5 },
    bonus: 0.15,
    unlock: 3,
  },
  {
    id: 'tank',
    name: 'Броня мертвецов',
    icon: 'shield',
    group: 'hard',
    desc: 'Здоровье заражённых +50%.',
    mods: { zombieHp: 1.5 },
    bonus: 0.25,
    unlock: 3,
  },
  {
    id: 'sprint',
    name: 'Спринтеры',
    icon: 'zap',
    group: 'hard',
    desc: 'Все заражённые двигаются на 25% быстрее.',
    mods: { zombieSpeed: 1.25 },
    bonus: 0.25,
    unlock: 5,
  },
  {
    id: 'horde',
    name: 'Орда',
    icon: 'users',
    group: 'hard',
    desc: 'В каждой волне на 40% больше заражённых.',
    mods: { zombieCount: 1.4 },
    bonus: 0.3,
    unlock: 5,
  },
  {
    id: 'poor',
    name: 'Скупердяй',
    icon: 'coins',
    group: 'hard',
    desc: 'Денег за убийства вдвое меньше. Каждый патрон на счету.',
    mods: { moneyGain: 0.5 },
    bonus: 0.15,
    unlock: 4,
  },
  {
    id: 'fragile',
    name: 'Хрупкость',
    icon: 'heart',
    group: 'hard',
    desc: 'Максимальное здоровье −40.',
    mods: { maxHp: -40 },
    bonus: 0.2,
    unlock: 6,
  },
  {
    id: 'recoil',
    name: 'Тяжёлая рука',
    icon: 'crosshair',
    group: 'hard',
    desc: 'Отдача +70%, разброс +30%.',
    mods: { recoil: 1.7, spread: 1.3 },
    bonus: 0.1,
    unlock: 4,
  },
  {
    id: 'rush',
    name: 'Без передышки',
    icon: 'clock',
    group: 'hard',
    desc: 'Перерыв между волнами сокращён почти втрое.',
    mods: { intermission: 0.35 },
    bonus: 0.15,
    unlock: 7,
  },
  {
    id: 'nodrop',
    name: 'Пустые карманы',
    icon: 'backpack',
    group: 'hard',
    desc: 'Заражённые почти ничего не роняют.',
    mods: { dropChance: 0.3 },
    bonus: 0.1,
    unlock: 6,
  },
  {
    id: 'rust',
    name: 'Ржавые магазины',
    icon: 'refresh-cw',
    group: 'hard',
    desc: 'Перезарядка на 40% дольше.',
    mods: { reloadTime: 1.4 },
    bonus: 0.1,
    unlock: 8,
  },
  {
    id: 'heads',
    name: 'Только в голову',
    icon: 'target',
    group: 'hard',
    desc: 'Попадания в тело наносят лишь 35% урона. Взрывы — 60%.',
    rule: 'heads',
    bonus: 0.25,
    unlock: 10,
  },
  {
    id: 'tired',
    name: 'Одышка',
    icon: 'gauge',
    group: 'hard',
    desc: 'Выносливость тратится вдвое быстрее и восстанавливается вдвое медленнее.',
    mods: { staminaDrain: 2, staminaRegen: 0.5 },
    bonus: 0.1,
    unlock: 8,
  },
  {
    id: 'noheal',
    name: 'Без регенерации',
    icon: 'cross',
    group: 'hard',
    desc: 'Лечение и регенерация на 60% слабее.',
    mods: { healing: 0.4 },
    rule: 'noregen',
    bonus: 0.2,
    unlock: 12,
  },
  {
    id: 'nightmare',
    name: 'Ночной кошмар',
    icon: 'skull',
    group: 'hard',
    desc: 'Заражённые сильнее, быстрее и многочисленнее. Только для самых упорных.',
    mods: { zombieHp: 1.25, zombieSpeed: 1.1, zombieCount: 1.2, damageTaken: 1.2 },
    bonus: 0.45,
    unlock: 15,
  },
  // ---------------------------------------------------------------- весёлые
  {
    id: 'moon',
    name: 'Лунная гравитация',
    icon: 'mountain',
    group: 'fun',
    desc: 'Прыжки в два с половиной раза выше. Просто потому что можно.',
    mods: { gravity: 0.4 },
    bonus: 0,
    unlock: 2,
  },
  {
    id: 'berserk',
    name: 'Берсерк',
    icon: 'sword',
    group: 'fun',
    desc: 'Урон в ближнем бою ×2,5, скорость бега +10%.',
    mods: { meleeDamage: 2.5, moveSpeed: 1.1 },
    bonus: 0,
    unlock: 2,
  },
  {
    id: 'boom',
    name: 'Пиротехник',
    icon: 'bomb',
    group: 'fun',
    desc: 'Гранаты мощнее вдвое, а собственные взрывы почти не ранят.',
    mods: { grenadeDamage: 2, explosionSelfDamage: 0.25 },
    bonus: -0.1,
    unlock: 4,
  },
  // ---------------------------------------------------------------- лёгкие
  {
    id: 'tourist',
    name: 'Турист',
    icon: 'map',
    group: 'easy',
    desc: 'Получаемый урон вдвое меньше. Для тех, кто пришёл посмотреть город.',
    mods: { damageTaken: 0.5 },
    bonus: -0.4,
    unlock: 1,
  },
  {
    id: 'rich',
    name: 'Золотая лихорадка',
    icon: 'coins',
    group: 'easy',
    desc: 'Денег за убийства вдвое больше.',
    mods: { moneyGain: 2 },
    bonus: -0.25,
    unlock: 1,
  },
  {
    id: 'slowmo',
    name: 'Вязкий воздух',
    icon: 'cloud-rain',
    group: 'easy',
    desc: 'Заражённые двигаются на 20% медленнее.',
    mods: { zombieSpeed: 0.8 },
    bonus: -0.25,
    unlock: 1,
  },
];

export const MUTATOR_MAP = Object.fromEntries(MUTATORS.map((m) => [m.id, m]));

export const MUTATOR_GROUPS = [
  { id: 'hard', name: 'Испытания', icon: 'skull', hint: 'Сложнее — значит выгоднее' },
  { id: 'fun', name: 'Забава', icon: 'star', hint: 'Меняют правила, почти не влияя на награды' },
  { id: 'easy', name: 'Облегчение', icon: 'heart', hint: 'Проще, но награды меньше' },
];

/** Пары взаимоисключающих мутаторов. */
export const EXCLUSIVE = [
  ['tourist', 'glass'],
  ['tourist', 'nightmare'],
  ['rich', 'poor'],
  ['slowmo', 'sprint'],
];

/** Совместимы ли мутаторы. */
export function conflictOf(id, selected) {
  for (const [a, b] of EXCLUSIVE) {
    if (id === a && selected.includes(b)) return b;
    if (id === b && selected.includes(a)) return a;
  }
  return null;
}

/** Итоговый бонус набора (чистая функция): сумма с ограничением. */
export function totalBonus(ids) {
  let b = 0;
  for (const id of ids || []) b += MUTATOR_MAP[id]?.bonus || 0;
  return Math.max(MIN_BONUS, Math.min(MAX_BONUS, Math.round(b * 100) / 100));
}

/** Строка бонуса: «+35%», «−40%», «±0%». */
export function bonusText(b) {
  const p = Math.round(b * 100);
  if (p > 0) return `+${p}%`;
  if (p < 0) return `−${-p}%`;
  return '±0%';
}

/** Доступен ли мутатор на уровне. */
export function isMutatorUnlocked(m, level) {
  return (level || 1) >= (m.unlock || 1);
}

/** Кредиты за забег с мутаторами (только при положительном бонусе). */
export function mutatorCredits(wave, bonus) {
  if (bonus <= 0 || wave < 3) return 0;
  return Math.round(wave * 12 * bonus) * 5;
}
