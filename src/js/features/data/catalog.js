// =============================================================================
// Каталог сущностей игры для систем мета-прогрессии
// -----------------------------------------------------------------------------
// Данные о зомби продублированы здесь в «лёгком» виде (без three.js), чтобы
// модули достижений/испытаний/статистики можно было тестировать в Node.js.
// Тест tests/catalog.test.mjs сверяет этот список с zombies.js.
// =============================================================================

export const ZOMBIES = [
  { id: 'walker', name: 'Ходок', plural: 'ходоков', danger: 1 },
  { id: 'runner', name: 'Бегун', plural: 'бегунов', danger: 2 },
  { id: 'crawler', name: 'Ползун', plural: 'ползунов', danger: 1 },
  { id: 'spitter', name: 'Плевун', plural: 'плевунов', danger: 2 },
  { id: 'bloater', name: 'Взрывун', plural: 'взрывунов', danger: 3 },
  { id: 'armored', name: 'Бронированный', plural: 'бронированных', danger: 3 },
  { id: 'brute', name: 'Громила', plural: 'громил', danger: 4 },
  { id: 'leaper', name: 'Прыгун', plural: 'прыгунов', danger: 3 },
  { id: 'screamer', name: 'Крикун', plural: 'крикунов', danger: 2 },
  { id: 'toxic', name: 'Токсик', plural: 'токсиков', danger: 3 },
  { id: 'police', name: 'Полицейский', plural: 'полицейских', danger: 2 },
  { id: 'skeleton', name: 'Скелет', plural: 'скелетов', danger: 2 },
  { id: 'nurse', name: 'Медсестра', plural: 'медсестёр', danger: 2 },
  { id: 'burning', name: 'Горящий', plural: 'горящих', danger: 3 },
  { id: 'butcher', name: 'Мясник', plural: 'мясников', danger: 4 },
  { id: 'boss', name: 'Мутант-Титан', plural: 'Мутантов-Титанов', danger: 8, boss: true },
  { id: 'overlord', name: 'Циклоп-Повелитель', plural: 'Циклопов-Повелителей', danger: 10, boss: true },
];

export const ZOMBIE_MAP = Object.fromEntries(ZOMBIES.map((z) => [z.id, z]));

export const CATEGORY_NAMES = {
  melee: 'Ближний бой',
  pistol: 'Пистолеты',
  smg: 'Пистолеты-пулемёты',
  shotgun: 'Дробовики',
  rifle: 'Винтовки',
  heavy: 'Тяжёлое оружие',
};

export const CATEGORY_ICONS = {
  melee: 'sword',
  pistol: 'crosshair',
  smg: 'zap',
  shotgun: 'flame',
  rifle: 'target',
  heavy: 'bomb',
};

export const DIFFICULTY_NAMES = {
  easy: 'Лёгкая',
  normal: 'Нормальная',
  hard: 'Сложная',
  nightmare: 'Кошмар',
};

export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard', 'nightmare'];

export const MAP_NAMES = {
  map_newyork: 'Мегаполис',
  map_oldstreet: 'Старая улица',
  map_postwar: 'Послевоенный город',
  map_city: 'Заброшенная улица',
};

/** Достаёт значение по пути 'byZombie.runner' из объекта. */
export function getPath(obj, path) {
  let cur = obj;
  for (const k of String(path).split('.')) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[k];
  }
  return cur;
}
