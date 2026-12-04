// =============================================================================
// Дерево навыков (перки)
// -----------------------------------------------------------------------------
// Три ветки по 10 навыков. Каждый навык имеет несколько уровней и ряд (row):
// чтобы открыть ряд k, нужно вложить в ветку не меньше 3·k очков.
// apply(level, api) регистрирует модификаторы через api.mul / api.add /
// api.on — perks.js снимает их при изменении уровня.
// =============================================================================

export const BRANCHES = [
  {
    id: 'assault',
    name: 'Штурмовик',
    icon: 'crosshair',
    color: '#ff7a45',
    desc: 'Огневая мощь, точность и урон по крупным целям.',
  },
  {
    id: 'survivor',
    name: 'Выживший',
    icon: 'heart',
    color: '#c6f432',
    desc: 'Здоровье, броня, регенерация и стойкость.',
  },
  {
    id: 'tactician',
    name: 'Тактик',
    icon: 'radio',
    color: '#67c6ff',
    desc: 'Экономика, снабжение, мобильность и опыт.',
  },
];

export const BRANCH_MAP = Object.fromEntries(BRANCHES.map((b) => [b.id, b]));
export const ROW_COST = 3; // очков в ветке на каждый следующий ряд

const pctTxt = (v) => `${Math.round(v * 100)}%`;

export const PERKS = [
  // ------------------------------- ШТУРМОВИК -------------------------------
  {
    id: 'firepower',
    branch: 'assault',
    row: 0,
    max: 5,
    name: 'Огневая мощь',
    icon: 'flame',
    per: 0.04,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону любым оружием`,
    apply: (l, api, p) => api.mul('damageDealt', 1 + p.per * l),
  },
  {
    id: 'steady',
    branch: 'assault',
    row: 0,
    max: 5,
    name: 'Твёрдая рука',
    icon: 'crosshair',
    per: 0.06,
    desc: (l, p) => `−${pctTxt(p.per * l)} к разбросу`,
    apply: (l, api, p) => api.mul('spread', 1 - p.per * l),
  },
  {
    id: 'quickhands',
    branch: 'assault',
    row: 1,
    max: 5,
    name: 'Быстрые руки',
    icon: 'rotate-ccw',
    per: 0.06,
    desc: (l, p) => `−${pctTxt(p.per * l)} ко времени перезарядки`,
    apply: (l, api, p) => api.mul('reloadTime', 1 - p.per * l),
  },
  {
    id: 'deadeye',
    branch: 'assault',
    row: 1,
    max: 5,
    name: 'Меткий глаз',
    icon: 'target',
    per: 0.08,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону в голову`,
    apply: (l, api, p) => api.mul('damageDealt', (c) => (c?.opts?.part === 'head' ? 1 + p.per * l : 1)),
  },
  {
    id: 'butcher',
    branch: 'assault',
    row: 1,
    max: 5,
    name: 'Мясник',
    icon: 'sword',
    per: 0.1,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону в ближнем бою`,
    apply: (l, api, p) =>
      api.mul('damageDealt', (c) => (c?.opts?.weapon?.cat === 'melee' ? 1 + p.per * l : 1)),
  },
  {
    id: 'demolition',
    branch: 'assault',
    row: 2,
    max: 5,
    name: 'Подрывник',
    icon: 'bomb',
    per: 0.1,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону взрывами`,
    apply: (l, api, p) => api.mul('damageDealt', (c) => (c?.opts?.explosive ? 1 + p.per * l : 1)),
  },
  {
    id: 'pyro',
    branch: 'assault',
    row: 2,
    max: 3,
    name: 'Пиротехник',
    icon: 'flame',
    per: 0.12,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону огнём`,
    apply: (l, api, p) => api.mul('damageDealt', (c) => (c?.opts?.fire ? 1 + p.per * l : 1)),
  },
  {
    id: 'executioner',
    branch: 'assault',
    row: 2,
    max: 3,
    name: 'Палач',
    icon: 'skull',
    per: 0.15,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону по зомби с HP ниже 30%`,
    apply: (l, api, p) =>
      api.mul('damageDealt', (c) => {
        const z = c?.zombie;
        return z && z.maxHp && z.hp / z.maxHp < 0.3 ? 1 + p.per * l : 1;
      }),
  },
  {
    id: 'bosshunter',
    branch: 'assault',
    row: 3,
    max: 5,
    name: 'Охотник на боссов',
    icon: 'crown',
    per: 0.08,
    desc: (l, p) => `+${pctTxt(p.per * l)} к урону по боссам`,
    apply: (l, api, p) => api.mul('damageDealt', (c) => (c?.zombie?.def?.boss ? 1 + p.per * l : 1)),
  },
  {
    id: 'berserk',
    branch: 'assault',
    row: 3,
    max: 1,
    name: 'Берсерк',
    icon: 'zap',
    per: 0.25,
    desc: () => 'Каждое 10-е убийство подряд даёт +25% урона на 6 секунд',
    apply: (l, api, p) => {
      let left = 0;
      api.on('kill', (e) => {
        if (e._streak && e._streak % 10 === 0) left = 6;
      });
      api.on('tick', (e) => {
        if (left > 0) left -= e.dt;
      });
      api.mul('damageDealt', () => (left > 0 ? 1 + p.per : 1));
    },
  },

  // ------------------------------- ВЫЖИВШИЙ -------------------------------
  {
    id: 'vitality',
    branch: 'survivor',
    row: 0,
    max: 5,
    name: 'Живучесть',
    icon: 'heart',
    per: 10,
    desc: (l, p) => `+${p.per * l} к максимуму здоровья`,
    apply: (l, api, p) => api.add('maxHp', p.per * l),
  },
  {
    id: 'marathon',
    branch: 'survivor',
    row: 0,
    max: 5,
    name: 'Марафонец',
    icon: 'gauge',
    per: 0.1,
    desc: (l, p) => `−${pctTxt(p.per * l)} к расходу выносливости`,
    apply: (l, api, p) => api.mul('staminaDrain', 1 - p.per * l),
  },
  {
    id: 'ironskin',
    branch: 'survivor',
    row: 1,
    max: 5,
    name: 'Железная кожа',
    icon: 'shield',
    per: 0.04,
    desc: (l, p) => `−${pctTxt(p.per * l)} ко входящему урону`,
    apply: (l, api, p) => api.mul('damageTaken', 1 - p.per * l),
  },
  {
    id: 'medic',
    branch: 'survivor',
    row: 1,
    max: 4,
    name: 'Полевой медик',
    icon: 'plus',
    per: 0.15,
    desc: (l, p) => `+${pctTxt(p.per * l)} к лечению аптечками`,
    apply: (l, api, p) => api.mul('medkitHeal', 1 + p.per * l),
  },
  {
    id: 'secondwind',
    branch: 'survivor',
    row: 1,
    max: 4,
    name: 'Второе дыхание',
    icon: 'refresh-cw',
    per: 0.15,
    desc: (l, p) => `+${pctTxt(p.per * l)} к восстановлению выносливости`,
    apply: (l, api, p) => api.mul('staminaRegen', 1 + p.per * l),
  },
  {
    id: 'regen',
    branch: 'survivor',
    row: 2,
    max: 3,
    name: 'Регенерация',
    icon: 'heart',
    per: 0.5,
    desc: (l, p) => `Восстановление ${(p.per * l).toFixed(1)} HP/с, если 5 с не получали урона`,
    apply: (l, api, p) => api.add('hpRegen', p.per * l),
  },
  {
    id: 'blastres',
    branch: 'survivor',
    row: 2,
    max: 4,
    name: 'Взрывостойкость',
    icon: 'shield',
    per: 0.15,
    desc: (l, p) => `−${pctTxt(p.per * l)} к урону от взрывов`,
    apply: (l, api, p) => api.mul('damageTaken', (c) => (c?.explosive ? 1 - p.per * l : 1)),
  },
  {
    id: 'adrenaline',
    branch: 'survivor',
    row: 2,
    max: 3,
    name: 'Адреналин',
    icon: 'zap',
    per: 0.08,
    desc: (l, p) => `+${pctTxt(p.per * l)} к скорости при здоровье ниже 35%`,
    apply: (l, api, p) =>
      api.mul('moveSpeed', () => {
        const pl = typeof window !== 'undefined' ? window.G?.player : null;
        return pl && pl.hp / (pl.maxHp || 100) < 0.35 ? 1 + p.per * l : 1;
      }),
  },
  {
    id: 'scavenger',
    branch: 'survivor',
    row: 3,
    max: 5,
    name: 'Мусорщик',
    icon: 'backpack',
    per: 0.08,
    desc: (l, p) => `+${pctTxt(p.per * l)} к шансу выпадения предметов`,
    apply: (l, api, p) => api.mul('dropChance', 1 + p.per * l),
  },
  {
    id: 'laststand',
    branch: 'survivor',
    row: 3,
    max: 1,
    name: 'Последний рубеж',
    icon: 'shield',
    desc: () => 'Раз за волну смертельный удар оставляет 1 HP и даёт 2 с неуязвимости',
    apply: (l, api) => {
      let used = false;
      let invuln = 0;
      api.on('waveStart', () => {
        used = false;
      });
      api.on('gameStart', () => {
        used = false;
        invuln = 0;
      });
      api.on('tick', (e) => {
        if (invuln > 0) invuln -= e.dt;
      });
      api.on('x:lethal', (e) => {
        if (used) return;
        used = true;
        invuln = 2;
        e.cancel = true;
        api.toast('Последний рубеж!', 'Смертельный удар отражён');
      });
      api.mul('damageTaken', () => (invuln > 0 ? 0 : 1));
    },
  },

  // ------------------------------- ТАКТИК -------------------------------
  {
    id: 'banker',
    branch: 'tactician',
    row: 0,
    max: 5,
    name: 'Банкир',
    icon: 'coins',
    per: 0.05,
    desc: (l, p) => `+${pctTxt(p.per * l)} к получаемым деньгам`,
    apply: (l, api, p) => api.mul('moneyGain', 1 + p.per * l),
  },
  {
    id: 'sprinter',
    branch: 'tactician',
    row: 0,
    max: 5,
    name: 'Спринтер',
    icon: 'gauge',
    per: 0.03,
    desc: (l, p) => `+${pctTxt(p.per * l)} к скорости передвижения`,
    apply: (l, api, p) => api.mul('moveSpeed', 1 + p.per * l),
  },
  {
    id: 'scholar',
    branch: 'tactician',
    row: 1,
    max: 5,
    name: 'Учёный',
    icon: 'star',
    per: 0.04,
    desc: (l, p) => `+${pctTxt(p.per * l)} к получаемому опыту`,
    apply: (l, api, p) => api.mul('xpGain', 1 + p.per * l),
  },
  {
    id: 'quartermaster',
    branch: 'tactician',
    row: 1,
    max: 4,
    name: 'Интендант',
    icon: 'coins',
    per: 250,
    desc: (l, p) => `+$${p.per * l} на старте забега`,
    apply: (l, api, p) => api.on('gameStart', () => api.addMoney(p.per * l)),
  },
  {
    id: 'grenadier',
    branch: 'tactician',
    row: 1,
    max: 2,
    name: 'Гренадер',
    icon: 'bomb',
    per: 1,
    desc: (l, p) => `+${p.per * l} граната на старте забега`,
    apply: (l, api, p) => api.on('gameStart', () => api.addSupply('grenades', p.per * l)),
  },
  {
    id: 'armorer',
    branch: 'tactician',
    row: 2,
    max: 4,
    name: 'Бронник',
    icon: 'shield',
    per: 25,
    desc: (l, p) => `Старт забега с ${p.per * l} ед. брони`,
    apply: (l, api, p) => api.on('gameStart', () => api.addArmor(p.per * l)),
  },
  {
    id: 'logistics',
    branch: 'tactician',
    row: 2,
    max: 3,
    name: 'Логистика',
    icon: 'clock',
    per: 0.15,
    desc: (l, p) => `+${pctTxt(p.per * l)} к длительности передышки между волнами`,
    apply: (l, api, p) => api.mul('intermission', 1 + p.per * l),
  },
  {
    id: 'medsupply',
    branch: 'tactician',
    row: 2,
    max: 2,
    name: 'Медснабжение',
    icon: 'plus',
    per: 1,
    desc: (l, p) => `+${p.per * l} аптечка на старте забега`,
    apply: (l, api, p) => api.on('gameStart', () => api.addSupply('medkits', p.per * l)),
  },
  {
    id: 'ammobelt',
    branch: 'tactician',
    row: 3,
    max: 3,
    name: 'Патронташ',
    icon: 'layers',
    per: 0.15,
    desc: (l, p) => `+${pctTxt(p.per * l)} к стартовому запасу патронов`,
    apply: (l, api, p) => api.on('gameStart', () => api.scaleReserve(1 + p.per * l)),
  },
  {
    id: 'supplyline',
    branch: 'tactician',
    row: 3,
    max: 1,
    name: 'Линия снабжения',
    icon: 'radio',
    desc: () => 'Грузы с воздуха прибывают чаще (каждые 4 волны вместо 5)',
    apply: (l, api) => api.flag('airdropEvery', 4),
  },
];

export const PERK_MAP = Object.fromEntries(PERKS.map((p) => [p.id, p]));

/** Стоимость сброса навыков в кредитах. */
export function respecCost(spent) {
  return Math.max(200, spent * 60);
}
