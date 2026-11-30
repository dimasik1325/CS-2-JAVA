// Арсенал: 39 видов оружия (7 ближнего боя + 1 throwable снежок + 31 огнестрельное/тяжёлое)
// dmg — урон за попадание (за дробину), rate — выстрелов/ударов в секунду
// spread — разброс (рад), pellets — количество дробин, pierce — сколько целей пробивает

export const CATEGORIES = {
  melee:   'Ближний бой',
  pistol:  'Пистолеты',
  smg:     'Пистолеты-пулемёты',
  shotgun: 'Дробовики',
  rifle:   'Винтовки',
  heavy:   'Тяжёлое',
};

const S = (f, d, p, v = 1, extra = {}) => ({ f, d, p, v, ...extra }); // параметры звука выстрела

export const WEAPONS = [
  // ------------------ БЛИЖНИЙ БОЙ (5) ------------------
  { id: 'knife', name: 'Боевой нож', cat: 'melee', price: 0, dmg: 40, rate: 2.6, range: 2.3, arc: 0.9, knock: 1,
    desc: 'Надёжный армейский нож. Быстрые удары, всегда под рукой.', color: 0x9aa3ad },
  { id: 'bat', name: 'Бита с гвоздями', cat: 'melee', price: 600, dmg: 65, rate: 1.5, range: 2.7, arc: 1.2, knock: 4,
    desc: 'Деревянная бита, утыканная гвоздями. Отбрасывает зомби.', color: 0x8b5a2b },
  { id: 'machete', name: 'Мачете', cat: 'melee', price: 1300, dmg: 80, rate: 1.9, range: 2.6, arc: 1.1, knock: 1.5,
    desc: 'Широкое лезвие для расчистки пути сквозь толпу.', color: 0xb8c2cc },
  { id: 'axe', name: 'Пожарный топор', cat: 'melee', price: 2200, dmg: 150, rate: 1.0, range: 2.9, arc: 1.0, knock: 3,
    desc: 'Тяжёлый топор. Медленный, но раскалывает черепа с одного удара.', color: 0xc0262b },
  { id: 'katana', name: 'Катана', cat: 'melee', price: 3800, dmg: 120, rate: 2.3, range: 3.1, arc: 1.6, knock: 1.5,
    desc: 'Острейший клинок. Широкий режущий удар задевает несколько целей.', color: 0xe6edf3 },
  { id: 'sledgehammer', name: 'Кувалда', cat: 'melee', price: 3000, dmg: 190, rate: 0.75, range: 2.9, arc: 1.3, knock: 7,
    desc: 'Тяжеленная кувалда. Сносит толпу и отбрасывает зомби далеко назад.', color: 0x5a5f66 },
  { id: 'chainsaw', name: 'Бензопила', cat: 'melee', price: 5200, dmg: 34, rate: 8, range: 2.5, arc: 1.2, knock: 0.6,
    desc: 'Держите кнопку — пила режет без остановки, задевая до трёх зомби.', color: 0xd9861a },

  // ------------------ ПИСТОЛЕТЫ (3) ------------------
  { id: 'glock', name: 'Glock-17', cat: 'pistol', price: 0, dmg: 24, rate: 6.5, auto: false, mag: 17, reserve: 136, reload: 1.3,
    spread: 0.012, range: 80, recoil: 0.015, ammoPrice: 60, sound: S(2600, 0.18, 180, 0.8),
    desc: 'Стандартный пистолет. Точный и с большим магазином.', color: 0x2b2d31 },
  { id: 'deagle', name: 'Desert Eagle', cat: 'pistol', price: 1600, dmg: 78, rate: 2.6, auto: false, mag: 7, reserve: 56, reload: 1.6,
    spread: 0.01, range: 100, recoil: 0.05, pierce: 2, headMult: 2.5, ammoPrice: 90, sound: S(1500, 0.35, 120, 1.1, { tail: 0.4 }),
    desc: 'Мощный калибр .50 AE. Пробивает двоих зомби насквозь.', color: 0xb0b4ba },
  { id: 'revolver', name: 'Revolver .357', cat: 'pistol', price: 2400, dmg: 105, rate: 1.9, auto: false, mag: 6, reserve: 48, reload: 2.2,
    spread: 0.006, range: 110, recoil: 0.06, pierce: 3, headMult: 3, ammoPrice: 100, sound: S(1300, 0.4, 100, 1.15, { tail: 0.5 }),
    desc: 'Магнум. Медленный, но каждый выстрел — смертелен.', color: 0x6d7178 },

  { id: 'm9', name: 'Beretta M9', cat: 'pistol', price: 700, dmg: 30, rate: 7, auto: false, mag: 15, reserve: 120, reload: 1.3,
    spread: 0.01, range: 85, recoil: 0.016, ammoPrice: 60, sound: S(2500, 0.18, 170, 0.8),
    desc: 'Армейский пистолет. Мощнее Glock, быстрая перезарядка.', color: 0x1f2124 },

  // ------------------ ПИСТОЛЕТЫ-ПУЛЕМЁТЫ (4) ------------------
  { id: 'uzi', name: 'UZI', cat: 'smg', price: 1800, dmg: 17, rate: 15, auto: true, mag: 32, reserve: 256, reload: 1.5,
    spread: 0.035, range: 60, recoil: 0.012, ammoPrice: 80, sound: S(3000, 0.12, 200, 0.7),
    desc: 'Компактный ПП с бешеной скорострельностью.', color: 0x222428 },
  { id: 'mp5', name: 'MP5', cat: 'smg', price: 2700, dmg: 21, rate: 13, auto: true, mag: 30, reserve: 240, reload: 1.7,
    spread: 0.02, range: 75, recoil: 0.01, ammoPrice: 90, sound: S(2700, 0.14, 180, 0.75),
    desc: 'Легенда спецназа. Отличная точность для ПП.', color: 0x1d1f22 },
  { id: 'p90', name: 'P90', cat: 'smg', price: 3900, dmg: 22, rate: 15.5, auto: true, mag: 50, reserve: 300, reload: 2.0,
    spread: 0.024, range: 75, recoil: 0.009, ammoPrice: 110, sound: S(2900, 0.13, 190, 0.75),
    desc: 'Магазин на 50 патронов. Идеален против толп.', color: 0x3a3f2c },
  { id: 'vector', name: 'KRISS Vector', cat: 'smg', price: 4800, dmg: 24, rate: 18, auto: true, mag: 33, reserve: 264, reload: 1.8,
    spread: 0.018, range: 70, recoil: 0.007, ammoPrice: 120, sound: S(2800, 0.12, 190, 0.75),
    desc: 'Почти нет отдачи и огромная скорострельность.', color: 0x2b2b2b },

  // ------------------ ДРОБОВИКИ (4) ------------------
  { id: 'pump', name: 'Remington 870', cat: 'shotgun', price: 2500, dmg: 18, pellets: 9, rate: 1.25, auto: false, mag: 6, reserve: 48, reload: 2.4,
    spread: 0.075, range: 35, recoil: 0.07, knock: 2, ammoPrice: 100, sound: S(900, 0.45, 90, 1.25, { tail: 0.5, mech: 0.35 }),
    desc: 'Помповое ружьё. Разносит зомби в клочья вблизи.', color: 0x4a3324 },
  { id: 'dbarrel', name: 'Двустволка', cat: 'shotgun', price: 2000, dmg: 20, pellets: 11, rate: 4, auto: false, mag: 2, reserve: 40, reload: 2.0,
    spread: 0.09, range: 30, recoil: 0.09, knock: 3, ammoPrice: 80, sound: S(800, 0.5, 80, 1.35, { tail: 0.6 }),
    desc: 'Два ствола — два громких аргумента.', color: 0x5c3b22 },
  { id: 'aa12', name: 'AA-12', cat: 'shotgun', price: 6500, dmg: 15, pellets: 8, rate: 5, auto: true, mag: 20, reserve: 100, reload: 2.8,
    spread: 0.085, range: 32, recoil: 0.05, knock: 1.5, ammoPrice: 160, sound: S(950, 0.35, 95, 1.15, { tail: 0.4 }),
    desc: 'Автоматический дробовик. Абсолютное опустошение.', color: 0x2e3330 },
  { id: 'spas12', name: 'SPAS-12', cat: 'shotgun', price: 4200, dmg: 19, pellets: 10, rate: 2.2, auto: false, mag: 8, reserve: 64, reload: 2.6,
    spread: 0.07, range: 36, recoil: 0.07, knock: 2.2, ammoPrice: 120, sound: S(880, 0.45, 90, 1.25, { tail: 0.5, mech: 0.3 }),
    desc: 'Полуавтоматический боевой дробовик на 8 патронов.', color: 0x26282a },

  // ------------------ ВИНТОВКИ (5) ------------------
  { id: 'ak47', name: 'AK-47', cat: 'rifle', price: 4000, dmg: 36, rate: 10, auto: true, mag: 30, reserve: 210, reload: 2.3,
    spread: 0.022, range: 110, recoil: 0.018, pierce: 2, ammoPrice: 120, sound: S(1900, 0.25, 140, 0.95, { tail: 0.3 }),
    desc: 'Калашников. Мощный, надёжный, пробивает насквозь.', color: 0x6b3e1e },
  { id: 'm4a1', name: 'M4A1', cat: 'rifle', price: 4600, dmg: 31, rate: 12, auto: true, mag: 30, reserve: 240, reload: 2.0,
    spread: 0.014, range: 120, recoil: 0.013, ammoPrice: 120, zoom: 50, sound: S(2200, 0.22, 150, 0.9, { tail: 0.3 }),
    desc: 'Точная штурмовая винтовка с коллиматором.', color: 0x2a2c2f },
  { id: 'awp', name: 'AWP', cat: 'rifle', price: 7500, dmg: 300, rate: 0.85, auto: false, mag: 5, reserve: 30, reload: 3.2,
    spread: 0.0, hipSpread: 0.06, range: 250, recoil: 0.12, pierce: 6, headMult: 3, zoom: 18, scope: true, ammoPrice: 200,
    sound: S(1100, 0.6, 80, 1.4, { tail: 0.9, mech: 0.5 }),
    desc: 'Снайперская винтовка. Прицел ×4, пробивает 6 целей.', color: 0x3d4a2e },
  { id: 'scar', name: 'FN SCAR-H', cat: 'rifle', price: 5600, dmg: 46, rate: 9, auto: true, mag: 20, reserve: 180, reload: 2.2,
    spread: 0.016, range: 130, recoil: 0.02, pierce: 3, ammoPrice: 140, zoom: 50, sound: S(1700, 0.26, 130, 1.0, { tail: 0.35 }),
    desc: 'Боевая винтовка калибра 7.62. Пробивает троих.', color: 0x8a7a5a },
  { id: 'barrett', name: 'Barrett M82', cat: 'rifle', price: 10500, dmg: 520, rate: 1.1, auto: false, mag: 10, reserve: 40, reload: 3.6,
    spread: 0.0, hipSpread: 0.08, range: 300, recoil: 0.16, pierce: 10, headMult: 3, zoom: 15, scope: true, ammoPrice: 300,
    sound: S(900, 0.7, 70, 1.5, { tail: 1.0 }),
    desc: 'Крупнокалиберная снайперская винтовка .50 BMG. Прошивает 10 зомби.', color: 0x3a3a34 },

  // ------------------ ТЯЖЁЛОЕ (4) ------------------
  { id: 'minigun', name: 'Миниган M134', cat: 'heavy', price: 13000, dmg: 24, rate: 26, auto: true, mag: 250, reserve: 750, reload: 4.5,
    spread: 0.04, range: 90, recoil: 0.006, spinup: 0.55, moveMult: 0.7, ammoPrice: 350, sound: S(2000, 0.12, 130, 0.65),
    desc: 'Шестиствольная смерть. Нужна раскрутка стволов.', color: 0x404448 },
  { id: 'rpg', name: 'РПГ-7', cat: 'heavy', price: 11000, dmg: 380, rate: 0.9, auto: false, mag: 1, reserve: 10, reload: 2.6,
    projectile: 'rocket', radius: 7, range: 200, recoil: 0.1, ammoPrice: 400, sound: S(700, 0.5, 70, 1.1),
    desc: 'Реактивный гранатомёт. Взрыв уничтожает целые орды.', color: 0x4b5a32 },
  { id: 'm32', name: 'Гранатомёт M32', cat: 'heavy', price: 9500, dmg: 230, rate: 1.7, auto: false, mag: 6, reserve: 30, reload: 3.4,
    projectile: 'rocket', radius: 5, range: 150, recoil: 0.07, ammoPrice: 320, sound: S(600, 0.35, 80, 0.9),
    desc: 'Барабанный гранатомёт: шесть взрывов подряд.', color: 0x3f4433 },
  { id: 'flamethrower', name: 'Огнемёт', cat: 'heavy', price: 9000, dmg: 9, rate: 20, auto: true, mag: 120, reserve: 360, reload: 3.0,
    projectile: 'flame', range: 11, recoil: 0.0, burn: 12, ammoPrice: 250,
    desc: 'Поджигает всё на пути. Горящие зомби получают урон со временем.', color: 0xa33a1b },

  // ------------------ НОВОЕ ОБУРЕНИЕ (10 огнестрельных + снежок) ------------------
  { id: 'm1911', name: 'Colt M1911', cat: 'pistol', price: 1100, dmg: 42, rate: 6, auto: false, mag: 7, reserve: 91, reload: 1.4,
    spread: 0.01, range: 90, recoil: 0.03, headMult: 2.2, ammoPrice: 70, sound: S(2400, 0.2, 160, 0.9, { tail: 0.3 }),
    desc: 'Классический .45 ACP. Мощный, с отличной точностью.', color: 0x2a2a2c },
  { id: 'cz75', name: 'CZ 75', cat: 'pistol', price: 1500, dmg: 34, rate: 8, auto: true, mag: 15, reserve: 135, reload: 1.3,
    spread: 0.01, range: 85, recoil: 0.014, ammoPrice: 65, sound: S(2600, 0.16, 170, 0.8),
    desc: 'Чешский пистолет с полным автоматическим огнём.', color: 0x222326 },
  { id: 'mp7', name: 'HK MP7', cat: 'smg', price: 3400, dmg: 18, rate: 16, auto: true, mag: 30, reserve: 270, reload: 1.6,
    spread: 0.025, range: 65, recoil: 0.008, ammoPrice: 95, sound: S(3100, 0.1, 210, 0.7),
    desc: 'Компактный ППД. Быстрый огонь, малая отдача.', color: 0x2c2e30 },
  { id: 'm16', name: 'M16A4', cat: 'rifle', price: 5200, dmg: 30, rate: 11, auto: true, mag: 30, reserve: 270, reload: 2.1,
    spread: 0.015, range: 115, recoil: 0.014, pierce: 2, ammoPrice: 125, zoom: 50, sound: S(2100, 0.2, 150, 0.9, { tail: 0.3 }),
    desc: 'Американская штурмовая винтовка. Точная и надёжная.', color: 0x3a3a2a },
  { id: 'sks', name: 'SKS', cat: 'rifle', price: 4200, dmg: 40, rate: 8, auto: false, mag: 10, reserve: 90, reload: 2.2,
    spread: 0.018, range: 120, recoil: 0.028, pierce: 2, ammoPrice: 130, zoom: 50, sound: S(1800, 0.28, 130, 1.0, { tail: 0.4 }),
    desc: 'Советская полуавтоматическая винтовка. Пробивателная.', color: 0x5a4a2a },
  { id: 'mosin', name: 'Мосин-Нагант', cat: 'rifle', price: 4800, dmg: 90, rate: 2.5, auto: false, mag: 5, reserve: 45, reload: 2.8,
    spread: 0.008, range: 180, recoil: 0.1, pierce: 4, headMult: 2.5, ammoPrice: 160, zoom: 18, scope: true, sound: S(1100, 0.55, 85, 1.3, { tail: 0.8 }),
    desc: 'Снайперская виновка .7,62×54. Мощный одиночный выстрел.', color: 0x6b5a3a },
  { id: 'dragunov', name: 'SVD Драгунов', cat: 'rifle', price: 7800, dmg: 75, rate: 3, auto: false, mag: 10, reserve: 90, reload: 2.6,
    spread: 0.01, range: 200, recoil: 0.08, pierce: 4, headMult: 2.5, ammoPrice: 180, zoom: 15, scope: true, sound: S(1000, 0.6, 80, 1.35, { tail: 0.9 }),
    desc: 'Снайперская виновка SVD. Пробивает четверых.', color: 0x4a4a3a },
  { id: 'm60', name: 'M60', cat: 'heavy', price: 10000, dmg: 28, rate: 22, auto: true, mag: 100, reserve: 600, reload: 4.0,
    spread: 0.045, range: 95, recoil: 0.01, spinup: 0.5, moveMult: 0.75, ammoPrice: 300, sound: S(1900, 0.14, 140, 0.7),
    desc: 'Старый добрый пулемёт. Огонь, накрывающий площадь.', color: 0x404038 },
  { id: 'saiga12', name: 'Saiga-12', cat: 'shotgun', price: 5800, dmg: 16, pellets: 8, rate: 4.5, auto: true, mag: 8, reserve: 80, reload: 2.5,
    spread: 0.08, range: 34, recoil: 0.06, knock: 1.5, ammoPrice: 150, sound: S(950, 0.35, 95, 1.1, { tail: 0.4 }),
    desc: 'Калашниковский дробовик. Автоматический огонь вблизи.', color: 0x3a3a2a },
  { id: 'm1014', name: 'Benelli M1014', cat: 'shotgun', price: 6200, dmg: 17, pellets: 9, rate: 3, auto: true, mag: 8, reserve: 72, reload: 2.4,
    spread: 0.07, range: 36, recoil: 0.06, knock: 2, ammoPrice: 160, sound: S(920, 0.4, 90, 1.2, { tail: 0.45 }),
    desc: 'Полуавтоматический тактический дробовик на 8 патронов.', color: 0x2a2a28 },
  { id: 'snowball', name: 'Снежок', cat: 'melee', price: 0, dmg: 55, rate: 1.8, range: 2.2, arc: 1.0, knock: 3, throwable: true, headMult: 2,
    mag: 10, reserve: 60, reload: 1.2, ammoPrice: 30, sound: S(600, 0.3, 60, 0.7, { tail: 0.3, whoosh: true }),
    desc: 'Бесплатный снежок. Катите по зомби — хруст ледяной градой.', color: 0xf0f5ff },
  { id: 'm2', name: 'M2 «Ma Deuce» .50', cat: 'heavy', price: 18000, dmg: 65, rate: 14, auto: true, mag: 150, reserve: 600, reload: 5.0,
    spread: 0.035, range: 130, recoil: 0.014, spinup: 0.6, moveMult: 0.6, ammoPrice: 450, sound: S(1500, 0.2, 110, 0.6, { tail: 0.5 }),
    desc: 'Тяжёлый пулемёт .50 BMG «Ma Deuce». Пробивая броню, накрывает площадь огнём.', color: 0x4a4a42 },
];

export const WEAPON_MAP = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

// длина .glb модели в руках (в метрах вида от первого лица)
const VM_LEN = { knife: 0.32, bat: 0.8, machete: 0.6, axe: 0.75, katana: 0.95, glock: 0.24, deagle: 0.3, revolver: 0.32,
  uzi: 0.36, mp5: 0.6, p90: 0.55, pump: 0.95, dbarrel: 0.95, aa12: 0.9, ak47: 0.9, m4a1: 0.88, awp: 1.15, minigun: 1.0, rpg: 1.0, flamethrower: 0.85,
  sledgehammer: 0.85, chainsaw: 0.85, m9: 0.25, vector: 0.5, spas12: 0.95, scar: 0.92, barrett: 1.3, m32: 0.75,
  m1911: 0.27, cz75: 0.27, mp7: 0.5, m16: 0.92, sks: 0.95, mosin: 1.1, dragunov: 1.15, m60: 1.1, saiga12: 0.9, m1014: 0.95, snowball: 0.4, m2: 1.3 };
for (const w of WEAPONS) w.vmLen = VM_LEN[w.id] || 0.6;

// улучшение урона: +12% за уровень, максимум 5 уровней
export const UPGRADE_MAX = 5;
export function upgradeCost(w, level) { return Math.round((300 + w.price * 0.35) * (level + 1) / 50) * 50; }
export function upgradeMult(level) { return 1 + 0.12 * (level || 0); }

// нормализованные характеристики для шкал магазина
export function statBars(w) {
  const dps = w.dmg * (w.pellets || 1) * w.rate;
  return {
    damage: Math.min(1, (w.projectile === 'rocket' ? 380 : w.dmg * (w.pellets || 1)) / 220),
    rate: Math.min(1, w.rate / 20),
    accuracy: w.cat === 'melee' ? 1 : w.projectile ? 0.5 : Math.max(0.05, 1 - (w.spread || 0) / 0.1),
    range: Math.min(1, (w.range || 3) / 150),
    dps: Math.min(1, dps / 600),
  };
}

export const SUPPLIES = [
  { id: 'medkit', name: 'Аптечка', price: 400, desc: 'Восстанавливает 60 HP. Клавиша H.', max: 5 },
  { id: 'armor', name: 'Бронежилет', price: 900, desc: '100 единиц брони, поглощает 60% урона.', max: 1 },
  { id: 'grenade', name: 'Граната (x2)', price: 500, desc: 'Осколочная граната. Клавиша G.', max: 8 },
  { id: 'ammo', name: 'Ящик боеприпасов', price: 700, desc: 'Пополняет патроны всем оружиям из снаряжения.', max: 99 },
];
