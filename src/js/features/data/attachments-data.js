// =============================================================================
// Обвесы оружия
// -----------------------------------------------------------------------------
// У каждого огнестрельного оружия пять слотов. Обвес открывается убийствами
// из этого оружия (kills) и покупается за кредиты (price). Эффекты задаются
// множителями каналов модификаторов и действуют только для «своего» оружия.
// =============================================================================

export const SLOTS = [
  { id: 'muzzle', name: 'Дуло', icon: 'flame' },
  { id: 'optic', name: 'Прицел', icon: 'eye' },
  { id: 'grip', name: 'Рукоять', icon: 'hand' },
  { id: 'mag', name: 'Магазин', icon: 'layers' },
  { id: 'ammo', name: 'Патроны', icon: 'zap' },
];

export const SLOT_MAP = Object.fromEntries(SLOTS.map((s) => [s.id, s]));

const GUNS = ['pistol', 'smg', 'shotgun', 'rifle', 'heavy'];
const NO_EXPLOSIVE = ['rpg', 'm32', 'flamethrower'];

export const ATTACHMENTS = [
  // ---------------------------- Дуло ----------------------------
  {
    id: 'suppressor',
    slot: 'muzzle',
    name: 'Глушитель',
    cats: ['pistol', 'smg', 'rifle'],
    kills: 25,
    price: 150,
    fx: { recoil: 0.9, damageDealt: 0.95, spread: 0.95 },
    desc: 'Меньше отдачи и разброса, чуть меньше урона.',
  },
  {
    id: 'compensator',
    slot: 'muzzle',
    name: 'Компенсатор',
    cats: ['pistol', 'smg', 'rifle', 'heavy'],
    kills: 60,
    price: 250,
    fx: { recoil: 0.75 },
    desc: 'Значительно снижает подброс ствола.',
  },
  {
    id: 'flashhider',
    slot: 'muzzle',
    name: 'Пламегаситель',
    cats: ['smg', 'rifle', 'heavy'],
    kills: 40,
    price: 180,
    fx: { recoil: 0.88, spread: 0.92 },
    desc: 'Скрывает вспышку и немного стабилизирует оружие.',
  },
  {
    id: 'choke',
    slot: 'muzzle',
    name: 'Дульный чок',
    cats: ['shotgun'],
    kills: 30,
    price: 200,
    fx: { spread: 0.72 },
    desc: 'Кучнее сноп дроби — дальше эффективная дистанция.',
  },
  {
    id: 'brake',
    slot: 'muzzle',
    name: 'Дульный тормоз',
    cats: ['rifle', 'heavy', 'shotgun'],
    kills: 120,
    price: 400,
    fx: { recoil: 0.65, spread: 1.05 },
    desc: 'Отдача почти исчезает, разброс немного растёт.',
  },
  // ---------------------------- Прицел ----------------------------
  {
    id: 'reddot',
    slot: 'optic',
    name: 'Коллиматор',
    cats: GUNS,
    kills: 15,
    price: 100,
    fx: { adsSpeed: 1.2, spread: 0.95 },
    desc: 'Быстрое прицеливание и точная красная точка.',
  },
  {
    id: 'holo',
    slot: 'optic',
    name: 'Голографический',
    cats: GUNS,
    kills: 50,
    price: 220,
    fx: { adsSpeed: 1.15, spread: 0.9 },
    desc: 'Широкое поле зрения и стабильная марка.',
  },
  {
    id: 'acog',
    slot: 'optic',
    name: 'ACOG 4×',
    cats: ['rifle', 'heavy'],
    kills: 90,
    price: 350,
    fx: { spread: 0.75, adsSpeed: 0.9 },
    desc: 'Точность на дальних дистанциях, медленнее прицеливание.',
  },
  {
    id: 'thermal',
    slot: 'optic',
    name: 'Тепловизор',
    cats: ['rifle', 'heavy', 'smg'],
    kills: 250,
    price: 900,
    fx: { damageDealt: 1.06, spread: 0.85, adsSpeed: 0.92 },
    desc: 'Видно каждое тёплое тело. +6% урона за счёт попаданий в уязвимые места.',
  },
  // ---------------------------- Рукоять ----------------------------
  {
    id: 'vertical',
    slot: 'grip',
    name: 'Вертикальная рукоять',
    cats: ['smg', 'rifle', 'heavy', 'shotgun'],
    kills: 20,
    price: 120,
    fx: { recoil: 0.82 },
    desc: 'Надёжный хват — меньше отдачи.',
  },
  {
    id: 'angled',
    slot: 'grip',
    name: 'Угловая рукоять',
    cats: ['smg', 'rifle', 'shotgun'],
    kills: 45,
    price: 200,
    fx: { adsSpeed: 1.25, recoil: 0.92 },
    desc: 'Быстрый вскид оружия.',
  },
  {
    id: 'laser',
    slot: 'grip',
    name: 'ЛЦУ',
    cats: GUNS,
    kills: 35,
    price: 180,
    fx: { spread: 0.85 },
    desc: 'Лазерный целеуказатель — точнее стрельба от бедра.',
  },
  {
    id: 'stippling',
    slot: 'grip',
    name: 'Насечка рукояти',
    cats: ['pistol'],
    kills: 20,
    price: 90,
    fx: { recoil: 0.85, adsSpeed: 1.1 },
    desc: 'Пистолет не скользит в мокрой ладони.',
  },
  // ---------------------------- Магазин ----------------------------
  {
    id: 'fastmag',
    slot: 'mag',
    name: 'Быстрый магазин',
    cats: GUNS,
    kills: 30,
    price: 160,
    fx: { reloadTime: 0.82 },
    desc: 'Перезарядка на 18% быстрее.',
    exclude: NO_EXPLOSIVE,
  },
  {
    id: 'dualmag',
    slot: 'mag',
    name: 'Спаренный магазин',
    cats: ['smg', 'rifle'],
    kills: 80,
    price: 300,
    fx: { reloadTime: 0.7, recoil: 1.04 },
    desc: 'Перезарядка на 30% быстрее, немного тяжелее.',
  },
  {
    id: 'speedloader',
    slot: 'mag',
    name: 'Скорозарядник',
    cats: ['pistol', 'shotgun'],
    kills: 40,
    price: 220,
    fx: { reloadTime: 0.72 },
    desc: 'Для револьверов и дробовиков: быстрая зарядка.',
  },
  // ---------------------------- Патроны ----------------------------
  {
    id: 'hollow',
    slot: 'ammo',
    name: 'Экспансивные',
    cats: ['pistol', 'smg', 'rifle'],
    kills: 70,
    price: 300,
    fx: { damageDealt: 1.1 },
    desc: '+10% урона по незащищённым целям.',
  },
  {
    id: 'ap',
    slot: 'ammo',
    name: 'Бронебойные',
    cats: ['rifle', 'heavy', 'smg'],
    kills: 100,
    price: 380,
    fx: { damageDealt: 1.08 },
    special: 'armorPierce',
    desc: '+8% урона и вдвое больше урона по бронированным.',
  },
  {
    id: 'incendiary',
    slot: 'ammo',
    name: 'Зажигательные',
    cats: ['shotgun', 'rifle', 'smg'],
    kills: 150,
    price: 450,
    fx: { damageDealt: 1.05 },
    special: 'ignite',
    desc: 'Каждое попадание может поджечь цель.',
  },
  {
    id: 'slug',
    slot: 'ammo',
    name: 'Пулевые',
    cats: ['shotgun'],
    kills: 60,
    price: 260,
    fx: { spread: 0.45, damageDealt: 1.15 },
    desc: 'Одна тяжёлая пуля вместо дроби: точность и урон.',
  },
];

export const ATT_MAP = Object.fromEntries(ATTACHMENTS.map((a) => [a.id, a]));

/** Обвесы, доступные для оружия (чистая функция). */
export function attachmentsFor(weapon) {
  if (!weapon || weapon.cat === 'melee') return [];
  return ATTACHMENTS.filter((a) => a.cats.includes(weapon.cat) && !(a.exclude || []).includes(weapon.id));
}

/** Ключ владения 'ak47:suppressor'. */
export const ownKey = (weaponId, attId) => `${weaponId}:${attId}`;

/** Текст эффектов обвеса. */
export function fxText(a) {
  const NAMES = {
    recoil: 'отдача',
    spread: 'разброс',
    damageDealt: 'урон',
    adsSpeed: 'скорость прицеливания',
    reloadTime: 'время перезарядки',
  };
  const good = { recoil: -1, spread: -1, damageDealt: 1, adsSpeed: 1, reloadTime: -1 };
  return Object.entries(a.fx).map(([k, v]) => {
    const d = Math.round((v - 1) * 100);
    const positive = Math.sign(d) === good[k];
    return { label: NAMES[k] || k, value: `${d > 0 ? '+' : ''}${d}%`, positive };
  });
}
