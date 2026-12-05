// ============================================================
// ARENA STRIKE — extra game modes: gun game, one in the
// chamber, infected, extraction, sniper duel, party modes
// ============================================================

// ------------------------------------------------------------
// Mode registry
// ------------------------------------------------------------
export const MODES = [
  {
    id: 'waves',
    name: 'Волны',
    icon: '🌊',
    desc: 'Классическое выживание против волн ИИ.',
    players: 1,
    scoreWin: null,
    featured: true,
  },
  {
    id: 'dm',
    name: 'Deathmatch',
    icon: '💀',
    desc: 'Каждый сам за себя. Ограничение по убийствам.',
    players: '1-8',
    scoreWin: 30,
    featured: true,
  },
  {
    id: 'tdm',
    name: 'Командный бой',
    icon: '⚔️',
    desc: 'Красные против синих. Счёт команд.',
    players: '2-8',
    scoreWin: 40,
    featured: true,
  },
  {
    id: 'gungame',
    name: 'Gun Game',
    icon: '🔫',
    desc: 'Каждое убийство — новое оружие. До ножа в финале.',
    players: '1-8',
    scoreWin: 15,
    featured: true,
  },
  {
    id: 'oitc',
    name: 'One in the Chamber',
    icon: '🎯',
    desc: 'Один патрон. Убил — получил патрон. 3 жизни.',
    players: '1-8',
    scoreWin: 10,
  },
  {
    id: 'infected',
    name: 'Заражённые',
    icon: '🧟',
    desc: 'Один игрок — заразный. Кусай остальных.',
    players: '2-8',
    scoreWin: null,
  },
  {
    id: 'sniper',
    name: 'Снайперский дуэль',
    icon: '🔭',
    desc: 'Только снайперки, только головы. До 15 фрагов.',
    players: 2,
    scoreWin: 15,
  },
  {
    id: 'knife',
    name: 'Ножевой дуэль',
    icon: '🔪',
    desc: 'Только ножи. Чистая механика движения.',
    players: 2,
    scoreWin: 12,
  },
  {
    id: 'pistol',
    name: 'Пистолетный раунд',
    icon: '🎯',
    desc: 'Только пистолеты. Точность решает.',
    players: '2-8',
    scoreWin: 20,
  },
  {
    id: 'extract',
    name: 'Эвакуация',
    icon: '🚁',
    desc: 'Собери контейнеры и доберись до точки вылета.',
    players: '1-4',
    scoreWin: null,
  },
  {
    id: 'king',
    name: 'Король холма',
    icon: '👑',
    desc: 'Удерживай зону. Каждая секунда на точке — очко.',
    players: '2-8',
    scoreWin: 100,
  },
  {
    id: 'prop',
    name: 'Проп-хант',
    icon: '🪑',
    desc: 'Спрячься как предмет. Ищи других.',
    players: '2-8',
    scoreWin: null,
  },
  {
    id: 'arms',
    name: 'Случайное оружие',
    icon: '🎲',
    desc: 'Каждые 30 секунд — новый рандомный ствол.',
    players: '1-8',
    scoreWin: 25,
  },
  {
    id: 'sniperonly_war',
    name: 'Снайперская война',
    icon: '🎯',
    desc: 'Все со снайперками, большие карты.',
    players: '2-8',
    scoreWin: 30,
  },
  {
    id: 'shotgun',
    name: 'Дробовики',
    icon: '💥',
    desc: 'Хаос на короткой дистанции.',
    players: '2-8',
    scoreWin: 25,
  },
  {
    id: 'lmg',
    name: 'Пулемёты',
    icon: '🔥',
    desc: 'Контроль огня и позиции.',
    players: '2-8',
    scoreWin: 30,
  },
  {
    id: 'pistolrush',
    name: 'Пистолетный раш',
    icon: '⚡',
    desc: 'Только пистолеты, только ближний бой.',
    players: '2-8',
    scoreWin: 25,
  },
  {
    id: 'knifeonly_war',
    name: 'Ножевая война',
    icon: '🗡️',
    desc: 'Все с ножами. Уважение к движению.',
    players: '2-8',
    scoreWin: 20,
  },
  {
    id: 'grenade',
    name: 'Гранатомётный',
    icon: '💣',
    desc: 'Только гранаты. Прячься за укрытиями.',
    players: '2-8',
    scoreWin: 15,
  },
  {
    id: 'classic',
    name: 'Классика',
    icon: '🎮',
    desc: 'Оружие как есть, без особых правил.',
    players: '1-8',
    scoreWin: 30,
  },
];

// ------------------------------------------------------------
// Gun Game weapon ladder
// ------------------------------------------------------------
export const GUN_GAME_LADDER = [
  'p2000', 'glock', 'usp', 'tec9', 'fiveseven', 'desert_eagle',
  'mac10', 'mp9', 'ump45', 'p90',
  'nova', 'mag7', 'xm1014',
  'galil', 'famas', 'm4a4', 'ak47',
  'ssg08', 'aug', 'sg556',
  'awp', 'scar20', 'g3sg1',
  'knife_default',
];

// ------------------------------------------------------------
// One in the Chamber rules
// ------------------------------------------------------------
export const OITC_RULES = {
  startAmmo: 1,
  reserve: 0,
  lives: 3,
  killAmmo: 1,
  meleeKill: true,
  weapon: 'glock',
  headshotBonus: true,
};

// ------------------------------------------------------------
// Infected rules
// ------------------------------------------------------------
export const INFECTED_RULES = {
  startInfected: 1,
  infectedHp: 300,
  infectedSpeed: 6.5,
  humanHp: 100,
  infectionRadius: 1.8,
  respawnAsInfected: true,
  roundTime: 180,
  lastHumanBonus: 500,
};

// ------------------------------------------------------------
// Extraction mode state
// ------------------------------------------------------------
export class ExtractionMode {
  constructor() {
    this.containers = [];
    this.extracted = [];
    this.extractPoint = null;
    this.timeLimit = 240;
    this.timeLeft = 240;
    this.active = false;
    this.carried = null;
  }

  start(map) {
    this.active = true;
    this.timeLeft = this.timeLimit;
    this.extracted = [];
    this.carried = null;
    // containers placed deterministically from map size
    this.containers = [];
    const spots = [
      [8, 0, 8], [-8, 0, 8], [8, 0, -8], [-8, 0, -8],
      [0, 0, 12], [12, 0, 0], [-12, 0, 0], [0, 0, -12],
    ];
    for (let i = 0; i < 4; i++) {
      const s = spots[i * 2];
      this.containers.push({
        id: i,
        pos: { x: s[0], y: 1, z: s[2] },
        opened: false,
      });
    }
    this.extractPoint = { x: 0, y: 1, z: 18 };
    return this;
  }

  update(dt) {
    if (!this.active) return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) this.active = false;
  }

  // player near container
  canOpen(playerPos, containerId) {
    const c = this.containers.find((x) => x.id === containerId);
    if (!c || c.opened) return false;
    return Math.hypot(playerPos.x - c.pos.x, playerPos.z - c.pos.z) < 2;
  }

  open(containerId) {
    const c = this.containers.find((x) => x.id === containerId);
    if (!c || c.opened) return false;
    c.opened = true;
    this.carried = c.id;
    return true;
  }

  // drop carried at pos
  drop(pos) {
    if (this.carried === null) return null;
    const c = this.containers.find((x) => x.id === this.carried);
    if (c) {
      c.opened = false;
      c.pos = { x: pos.x, y: 1, z: pos.z };
    }
    this.carried = null;
    return c;
  }

  // extract if carrying and near point
  tryExtract(playerPos) {
    if (this.carried === null) return false;
    if (!this.extractPoint) return false;
    const d = Math.hypot(
      playerPos.x - this.extractPoint.x,
      playerPos.z - this.extractPoint.z,
    );
    if (d < 3) {
      this.extracted.push(this.carried);
      this.carried = null;
      return true;
    }
    return false;
  }

  allExtracted() {
    return this.extracted.length >= this.containers.length;
  }

  score() {
    return this.extracted.length * 500;
  }
}

// ------------------------------------------------------------
// King of the Hill zone
// ------------------------------------------------------------
export class KotHZone {
  constructor(pos, radius = 6) {
    this.pos = pos.clone();
    this.radius = radius;
    this.owners = new Map(); // team -> time
    this.holders = new Set(); // entity ids inside
    this.score = { red: 0, blue: 0, free: 0 };
    this.tickRate = 1; // points per second
    this.t = 0;
  }

  update(dt, entities) {
    this.t += dt;
    this.holders.clear();
    for (const e of entities) {
      const d = Math.hypot(e.x - this.pos.x, e.z - this.pos.z);
      if (d < this.radius) this.holders.add(e);
    }

    if (this.t >= 1 / this.tickRate) {
      this.t = 0;
      // count by team
      let red = 0;
      let blue = 0;
      let solo = 0;
      for (const e of this.holders) {
        if (e.team === 'red') red++;
        else if (e.team === 'blue') blue++;
        else solo++;
      }
      if (red > 0 && blue === 0) this.score.red += red;
      else if (blue > 0 && red === 0) this.score.blue += blue;
      else if (solo > 0 && red === 0 && blue === 0) this.score.free += solo;
      // contested: no points
    }
    return this.holders.size;
  }

  leader() {
    const { red, blue, free } = this.score;
    if (red === blue) return free > red ? 'free' : 'draw';
    return red > blue ? 'red' : 'blue';
  }

  contains(pos) {
    return Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z) < this.radius;
  }
}

// ------------------------------------------------------------
// Arms race (random weapon rotation)
// ------------------------------------------------------------
export class ArmsRace {
  constructor(interval = 30) {
    this.interval = interval;
    this.timer = interval;
    this.weaponIndex = 0;
    this.history = [];
    this.onRotate = null;
  }

  update(dt) {
    if (!this.interval) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.interval;
      this.weaponIndex++;
      this.history.push({ t: performance.now(), index: this.weaponIndex });
      if (this.onRotate) this.onRotate(this.weaponIndex);
    }
  }

  currentWeapon(allWeapons) {
    if (!allWeapons.length) return null;
    return allWeapons[this.weaponIndex % allWeapons.length];
  }

  progress() {
    return 1 - this.timer / this.interval;
  }
}

// ------------------------------------------------------------
// Prop hunt: prop selection & scaling
// ------------------------------------------------------------
export const PROP_CATALOG = [
  { id: 'crate', name: 'Ящик', scale: 1, hp: 100 },
  { id: 'barrel', name: 'Бочка', scale: 1.1, hp: 80 },
  { id: 'chair', name: 'Стул', scale: 0.9, hp: 40 },
  { id: 'table', name: 'Стол', scale: 1, hp: 60 },
  { id: 'rock', name: 'Камень', scale: 1.2, hp: 150 },
  { id: 'tree', name: 'Дерево', scale: 1.4, hp: 90 },
  { id: 'box_metal', name: 'Металл. ящик', scale: 1, hp: 120 },
  { id: 'toolbox', name: 'Ящик инструментов', scale: 0.7, hp: 50 },
];

export class PropHunt {
  constructor() {
    this.phase = 'seek'; // seek | hide | round
    this.phaseTime = 0;
    this.hideTime = 30;
    this.seekTime = 150;
    this.props = []; // {entityId, propId, frozen}
    this.tagged = [];
  }

  start() {
    this.phase = 'hide';
    this.phaseTime = this.hideTime;
    this.props = [];
    this.tagged = [];
  }

  update(dt) {
    this.phaseTime -= dt;
    if (this.phaseTime <= 0) {
      if (this.phase === 'hide') {
        this.phase = 'seek';
        this.phaseTime = this.seekTime;
      } else {
        this.phase = 'round';
        this.phaseTime = 5;
      }
    }
  }

  canMove() {
    return this.phase !== 'hide' || true; // can move during hide to find spot
  }

  canShoot() {
    return this.phase === 'seek';
  }

  assignProp(entityId, propId) {
    const def = PROP_CATALOG.find((p) => p.id === propId) || PROP_CATALOG[0];
    this.props.push({ entityId, propId: def.id, frozen: false, hp: def.hp });
    return def;
  }

  tag(entityId) {
    if (!this.tagged.includes(entityId)) this.tagged.push(entityId);
    this.props = this.props.filter((p) => p.entityId !== entityId);
  }

  allTagged(totalSeekers) {
    return this.tagged.length >= totalSeekers;
  }

  phaseLabel() {
    if (this.phase === 'hide') return `Прячься: ${Math.ceil(this.phaseTime)}с`;
    if (this.phase === 'seek') return `Ищут: ${Math.ceil(this.phaseTime)}с`;
    return 'Раунд окончен';
  }
}

// ------------------------------------------------------------
// Sniper duel mode state
// ------------------------------------------------------------
export class SniperDuel {
  constructor(killsToWin = 15) {
    this.killsToWin = killsToWin;
    this.scores = new Map(); // id -> {kills, deaths, headshots}
    this.weapons = ['awp', 'ssg08', 'scar20'];
    this.mapSize = 'large';
    this.spawnDistanceMin = 15;
  }

  ensure(id) {
    if (!this.scores.has(id)) {
      this.scores.set(id, { kills: 0, deaths: 0, headshots: 0 });
    }
    return this.scores.get(id);
  }

  kill(killerId, victimId, headshot = false) {
    const k = this.ensure(killerId);
    const v = this.ensure(victimId);
    k.kills++;
    if (headshot) k.headshots++;
    v.deaths++;
    return k.kills >= this.killsToWin;
  }

  winner() {
    for (const [id, s] of this.scores) {
      if (s.kills >= this.killsToWin) return id;
    }
    return null;
  }

  table() {
    return [...this.scores.entries()]
      .map(([id, s]) => ({ id, ...s, kd: s.deaths ? (s.kills / s.deaths).toFixed(2) : String(s.kills) }))
      .sort((a, b) => b.kills - a.kills);
  }
}

// ------------------------------------------------------------
// Score streaks per mode
// ------------------------------------------------------------
export const MODE_STREAKS = {
  dm: [
    { at: 3, name: 'Разогрелся', effect: 'extra_score', value: 1.1 },
    { at: 5, name: 'Аннигилятор', effect: 'wallhack', value: 4 },
    { at: 10, name: 'Бог войны', effect: 'god_5s', value: 5 },
  ],
  tdm: [
    { at: 3, name: 'Командный перевес', effect: 'extra_score', value: 1.15 },
    { at: 5, name: 'Штурм', effect: 'radar', value: 5 },
  ],
  gungame: [
    { at: 5, name: 'Быстрые руки', effect: 'reload_speed', value: 1.3 },
  ],
  infected: [
    { at: 3, name: 'Носитель', effect: 'speed', value: 1.2 },
  ],
};

// ------------------------------------------------------------
// Mode factory helpers
// ------------------------------------------------------------
export function isTeamMode(modeId) {
  return modeId === 'tdm' || modeId === 'king';
}

export function isSoloMode(modeId) {
  return modeId === 'dm' || modeId === 'gungame' || modeId === 'oitc'
    || modeId === 'arms' || modeId === 'extract' || modeId === 'infected'
    || modeId === 'prop' || modeId === 'waves';
}

export function modeById(id) {
  return MODES.find((m) => m.id === id) || MODES[0];
}

export function allowedWeapons(modeId) {
  switch (modeId) {
    case 'sniper':
    case 'sniperonly_war':
      return ['awp', 'ssg08', 'scar20', 'm24'];
    case 'knife':
    case 'knifeonly_war':
      return [];
    case 'pistol':
    case 'pistolrush':
      return ['glock', 'usp', 'desert_eagle', 'p2000'];
    case 'shotgun':
      return ['m870', 'nova', 'sp12', 'xm1014'];
    case 'lmg':
      return ['m249', 'm60', 'p90'];
    case 'grenade':
      return [];
    case 'oitc':
      return ['glock'];
    default:
      return null; // all
  }
}

export function scoreLimit(modeId) {
  const m = modeById(modeId);
  return m.scoreWin;
}
