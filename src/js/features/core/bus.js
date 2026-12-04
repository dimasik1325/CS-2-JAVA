// =============================================================================
// Шина событий и система модификаторов
// -----------------------------------------------------------------------------
// Все новые игровые системы (прогрессия, достижения, перки, обвесы, режимы,
// серии убийств, погода…) общаются с ядром игры только через этот модуль.
// Ядро (game.js / zombies.js) в ключевых местах вызывает bus.emit(...) и
// mods.mul(...) / mods.add(...), а системы подписываются на события и
// регистрируют свои множители. Так ядро не знает о конкретных системах,
// а любую систему можно отключить, не трогая игровой цикл.
// =============================================================================

/**
 * Список событий, которые генерирует ядро. Используется для документации,
 * автодополнения и проверки опечаток в режиме разработки.
 */
export const EVENTS = Object.freeze({
  BOOT: 'boot', // все модели загружены, игра готова
  MENU: 'menu', // вход в главное меню
  GAME_START: 'gameStart', // начат новый забег { diffKey, mode }
  GAME_OVER: 'gameOver', // экран итогов { stats, wave, diffKey, mode }
  PLAYER_DEATH: 'playerDeath', // игрок погиб { wave }
  PLAYER_DAMAGED: 'playerDamaged', // { amount, src, hp }
  PLAYER_HEALED: 'playerHealed', // { amount, source }
  WAVE_START: 'waveStart', // { n, boss, overlord, count }
  WAVE_END: 'waveEnd', // { n, bonus, time, damageTaken }
  KILL: 'kill', // { zombie, type, head, weapon, boss, overlord, explosive, fire, pos, distance }
  ZOMBIE_HIT: 'zombieHit', // { zombie, damage, head, weapon, killed }
  SHOT: 'shot', // { weapon }
  RELOAD: 'reload', // { weapon, empty }
  PICKUP: 'pickup', // { kind }
  PURCHASE: 'purchase', // { kind, id, price }
  UPGRADE: 'upgrade', // { id, level, price }
  GRENADE: 'grenade', // { }
  MEDKIT: 'medkit', // { }
  MONEY: 'money', // { amount, total }
  TICK: 'tick', // каждый кадр { dt, state }
  PAUSE: 'pause',
  RESUME: 'resume',
  SETTINGS: 'settings', // { key }
  BARREL: 'barrel', // взрыв бочки { pos }
  MELEE: 'melee', // { weapon, hits }
  WEAPON_SWITCH: 'weaponSwitch', // { weapon }
  JUMP: 'jump',
  UI_OPEN: 'uiOpen', // { id }
});

const KNOWN = new Set(Object.values(EVENTS));

class EventBus {
  constructor() {
    /** @type {Map<string, Array<{fn: Function, prio: number, once: boolean, owner: string}>>} */
    this.handlers = new Map();
    this.counts = new Map();
    this.errors = [];
    this.strict = false;
    this.muted = new Set();
  }

  /**
   * Подписка на событие.
   * @param {string} name имя события
   * @param {Function} fn обработчик (payload) => void | boolean
   * @param {{prio?: number, owner?: string}} [opt] приоритет (больше — раньше) и владелец
   * @returns {() => void} функция отписки
   */
  on(name, fn, opt = {}) {
    if (typeof fn !== 'function') throw new TypeError(`bus.on(${name}): обработчик должен быть функцией`);
    if (this.strict && !KNOWN.has(name) && !name.startsWith('x:')) {
      console.warn(`[bus] неизвестное событие «${name}»`);
    }
    const list = this.handlers.get(name) || [];
    const entry = { fn, prio: opt.prio ?? 0, once: !!opt.once, owner: opt.owner || '' };
    list.push(entry);
    list.sort((a, b) => b.prio - a.prio);
    this.handlers.set(name, list);
    return () => this.off(name, fn);
  }

  once(name, fn, opt = {}) {
    return this.on(name, fn, { ...opt, once: true });
  }

  off(name, fn) {
    const list = this.handlers.get(name);
    if (!list) return;
    const i = list.findIndex((h) => h.fn === fn);
    if (i >= 0) list.splice(i, 1);
    if (!list.length) this.handlers.delete(name);
  }

  /** Удалить все подписки владельца (используется при отключении системы). */
  offOwner(owner) {
    for (const [name, list] of this.handlers) {
      const keep = list.filter((h) => h.owner !== owner);
      if (keep.length) this.handlers.set(name, keep);
      else this.handlers.delete(name);
    }
  }

  /**
   * Сгенерировать событие. Ошибка в одном обработчике не ломает остальные
   * и не роняет игровой цикл — она записывается в bus.errors.
   * Если обработчик вернул ровно `false`, дальнейшая цепочка прерывается.
   */
  emit(name, payload = {}) {
    this.counts.set(name, (this.counts.get(name) || 0) + 1);
    if (this.muted.has(name)) return payload;
    const list = this.handlers.get(name);
    if (!list || !list.length) return payload;
    const snapshot = list.slice();
    for (const h of snapshot) {
      if (h.once) this.off(name, h.fn);
      try {
        if (h.fn(payload) === false) break;
      } catch (e) {
        this.errors.push({ name, owner: h.owner, message: e?.message || String(e), t: Date.now() });
        if (this.errors.length > 50) this.errors.shift();
        console.warn(`[bus] ошибка обработчика «${name}» (${h.owner || 'anon'}):`, e);
      }
    }
    return payload;
  }

  /** Есть ли подписчики (позволяет ядру не собирать тяжёлый payload зря). */
  has(name) {
    const l = this.handlers.get(name);
    return !!(l && l.length);
  }

  mute(name, on = true) {
    if (on) this.muted.add(name);
    else this.muted.delete(name);
  }

  stats() {
    const out = {};
    for (const [k, v] of this.counts) out[k] = v;
    return {
      counts: out,
      handlers: [...this.handlers].map(([k, l]) => [k, l.length]),
      errors: this.errors.length,
    };
  }

  clear() {
    this.handlers.clear();
    this.counts.clear();
    this.errors.length = 0;
  }
}

// -----------------------------------------------------------------------------
// Модификаторы: именованные каналы, в которые системы кладут множители
// и прибавки. Ядро спрашивает итог через mods.mul(name, ctx) / mods.add(name, ctx).
// -----------------------------------------------------------------------------

/**
 * Документированные каналы модификаторов.
 * mul-каналы перемножаются (база 1), add-каналы суммируются (база 0).
 */
export const MOD_CHANNELS = Object.freeze({
  damageDealt: 'mul', // урон по зомби { zombie, opts }
  headshotDamage: 'mul', // доп. множитель урона в голову
  damageTaken: 'mul', // входящий урон игроку { amount, src }
  moveSpeed: 'mul', // скорость передвижения { sprint, crouch, weapon }
  staminaDrain: 'mul', // расход выносливости при беге
  staminaRegen: 'mul', // восстановление выносливости
  reloadTime: 'mul', // время перезарядки { weapon }
  spread: 'mul', // разброс { weapon }
  recoil: 'mul', // отдача { weapon }
  fireRate: 'mul', // скорострельность { weapon }
  moneyGain: 'mul', // получение денег { amount }
  xpGain: 'mul', // получение опыта
  maxHp: 'add', // прибавка к максимуму здоровья
  maxArmor: 'add', // прибавка к максимуму брони
  hpRegen: 'add', // регенерация HP в секунду
  pickupRange: 'mul', // радиус подбора
  medkitHeal: 'mul', // эффективность аптечки
  grenadeDamage: 'mul', // урон гранат
  explosionSelfDamage: 'mul', // урон себе от взрывов
  meleeDamage: 'mul', // урон ближнего боя
  zombieSpeed: 'mul', // скорость зомби (режимы/события)
  zombieHp: 'mul', // здоровье новых зомби
  zombieCount: 'mul', // численность волны
  dropChance: 'mul', // шанс выпадения предметов
  ammoReserve: 'mul', // запас патронов при старте
  adsSpeed: 'mul', // скорость прицеливания
  intermission: 'mul', // длительность передышки
});

class Modifiers {
  constructor() {
    /** @type {Map<string, Map<string, Function|number>>} */
    this.channels = new Map();
    this.cache = new Map();
    this.frame = 0;
  }

  /**
   * Зарегистрировать модификатор.
   * @param {string} channel имя канала
   * @param {string} id уникальный id источника (например 'perk:ironskin')
   * @param {number|((ctx:any)=>number)} value число или функция от контекста
   */
  set(channel, id, value) {
    let ch = this.channels.get(channel);
    if (!ch) this.channels.set(channel, (ch = new Map()));
    ch.set(id, value);
    this.cache.delete(channel);
  }

  remove(channel, id) {
    const ch = this.channels.get(channel);
    if (!ch) return;
    ch.delete(id);
    this.cache.delete(channel);
  }

  /** Удалить все модификаторы, id которых начинается с префикса. */
  removePrefix(prefix) {
    for (const [name, ch] of this.channels) {
      for (const id of [...ch.keys()]) if (id.startsWith(prefix)) ch.delete(id);
      this.cache.delete(name);
    }
  }

  /** Произведение множителей канала (1, если канал пуст). */
  mul(channel, ctx) {
    const ch = this.channels.get(channel);
    if (!ch || !ch.size) return 1;
    let r = 1;
    for (const v of ch.values()) {
      const x = typeof v === 'function' ? safeNum(v, ctx, 1) : v;
      r *= x;
    }
    return Number.isFinite(r) ? Math.max(0, r) : 1;
  }

  /** Сумма прибавок канала (0, если канал пуст). */
  add(channel, ctx) {
    const ch = this.channels.get(channel);
    if (!ch || !ch.size) return 0;
    let r = 0;
    for (const v of ch.values()) r += typeof v === 'function' ? safeNum(v, ctx, 0) : v;
    return Number.isFinite(r) ? r : 0;
  }

  list(channel) {
    const ch = this.channels.get(channel);
    return ch ? [...ch.keys()] : [];
  }

  dump() {
    const out = {};
    for (const [name, ch] of this.channels) {
      out[name] = {};
      for (const [id, v] of ch) out[name][id] = typeof v === 'function' ? 'fn' : v;
    }
    return out;
  }

  clear() {
    this.channels.clear();
    this.cache.clear();
  }
}

function safeNum(fn, ctx, def) {
  try {
    const v = fn(ctx);
    return typeof v === 'number' && Number.isFinite(v) ? v : def;
  } catch (e) {
    return def;
  }
}

export const bus = new EventBus();
export const mods = new Modifiers();

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.bus = bus;
  window.ZS.mods = mods;
}
