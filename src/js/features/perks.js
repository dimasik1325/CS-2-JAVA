// =============================================================================
// Навыки (перки): покупка, сброс, применение модификаторов
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { PERKS, PERK_MAP, BRANCHES, ROW_COST, respecCost } from './data/perks-data.js';

/** Очков вложено в ветку. */
export function branchPoints(levels, branch) {
  let s = 0;
  for (const p of PERKS) if (p.branch === branch) s += levels[p.id] || 0;
  return s;
}

/** Всего вложено очков. */
export function totalPoints(levels) {
  return Object.values(levels || {}).reduce((a, b) => a + (b || 0), 0);
}

/**
 * Можно ли повысить навык (чистая функция для тестов).
 * @returns {{ok: boolean, reason?: string}}
 */
export function canUpgrade(levels, tokens, perkId) {
  const p = PERK_MAP[perkId];
  if (!p) return { ok: false, reason: 'Нет такого навыка' };
  const cur = levels[perkId] || 0;
  if (cur >= p.max) return { ok: false, reason: 'Максимальный уровень' };
  if (tokens < 1) return { ok: false, reason: 'Нет очков навыков' };
  const need = p.row * ROW_COST;
  const have = branchPoints(levels, p.branch);
  if (have < need) return { ok: false, reason: `Нужно ${need} очк. в ветке «${branchName(p.branch)}»` };
  return { ok: true };
}

function branchName(id) {
  return BRANCHES.find((b) => b.id === id)?.name || id;
}

export const perks = {
  flags: {},
  _offs: [],
  _lastHurt: 0,
  _regenAcc: 0,

  get levels() {
    return profile.data.perks;
  },

  level(id) {
    return profile.data.perks[id] || 0;
  },

  upgrade(id) {
    const p = profile.data;
    const chk = canUpgrade(p.perks, p.tokens, id);
    if (!chk.ok) return chk;
    p.perks[id] = (p.perks[id] || 0) + 1;
    p.tokens -= 1;
    profile.save(0);
    this.applyAll();
    bus.emit('x:perk', { id, level: p.perks[id] });
    return { ok: true };
  },

  respec() {
    const p = profile.data;
    const spent = totalPoints(p.perks);
    if (!spent) return { ok: false, reason: 'Навыки ещё не изучены' };
    const cost = respecCost(spent);
    if (p.credits < cost) return { ok: false, reason: `Нужно ${cost} кредитов` };
    p.credits -= cost;
    p.tokens += spent;
    p.perks = {};
    profile.save(0);
    this.applyAll();
    toast({
      kind: 'info',
      icon: 'refresh-cw',
      title: 'Навыки сброшены',
      text: `Возвращено ${spent} очк. навыков`,
    });
    return { ok: true };
  },

  /** API, через которое данные навыков регистрируют эффекты. */
  makeApi(perkId) {
    const self = this;
    const tag = `perk:${perkId}`;
    let n = 0;
    return {
      mul(channel, v) {
        mods.set(channel, `${tag}:${n++}`, v);
      },
      add(channel, v) {
        mods.set(channel, `${tag}:${n++}`, v);
      },
      on(ev, fn) {
        self._offs.push(bus.on(ev, fn, { owner: tag }));
      },
      flag(name, v) {
        self.flags[name] = v;
      },
      toast(title, text) {
        toast({ kind: 'gold', icon: 'shield', title, text });
      },
      addMoney(v) {
        const G = window.G;
        if (G?.addMoney) G.addMoney(v);
        else if (window.save) window.save.money += v;
      },
      addSupply(kind, v) {
        const s = window.save?.supplies;
        if (s) s[kind] = (s[kind] || 0) + v;
      },
      addArmor(v) {
        const pl = window.G?.player;
        if (pl) pl.armor = Math.min(100, (pl.armor || 0) + v);
      },
      scaleReserve(k) {
        const W = window.G?.W;
        if (!W?.inv) return;
        for (const st of Object.values(W.inv))
          if (st && typeof st.reserve === 'number') st.reserve = Math.round(st.reserve * k);
      },
    };
  },

  /** Снять все эффекты и применить заново по текущим уровням. */
  applyAll() {
    mods.removePrefix('perk:');
    for (const off of this._offs) off();
    this._offs = [];
    this.flags = {};
    for (const p of PERKS) {
      const l = profile.data.perks[p.id] || 0;
      if (l <= 0) continue;
      try {
        p.apply(l, this.makeApi(p.id), p);
      } catch (e) {
        console.warn('[perks] ошибка применения', p.id, e);
      }
    }
  },

  /** Встроенные механики, не требующие правок ядра: макс. HP и регенерация. */
  initRuntime() {
    bus.on(
      EVENTS.GAME_START,
      () => {
        const pl = window.G?.player;
        if (!pl) return;
        pl.maxHp = 100 + mods.add('maxHp');
        pl.hp = pl.maxHp;
        this._lastHurt = 0;
      },
      { owner: 'perks-rt', prio: -10 },
    );
    bus.on(
      EVENTS.PLAYER_DAMAGED,
      () => {
        this._lastHurt = 0;
      },
      { owner: 'perks-rt' },
    );
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state !== 'playing') return;
        this._lastHurt += e.dt;
        const regen = mods.add('hpRegen');
        if (regen <= 0 || this._lastHurt < 5) return;
        const pl = window.G?.player;
        if (!pl || window.G.playerDead || pl.hp >= pl.maxHp) return;
        pl.hp = Math.min(pl.maxHp, pl.hp + regen * e.dt);
      },
      { owner: 'perks-rt' },
    );
  },

  init() {
    this.applyAll();
    this.initRuntime();
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.perks = perks;
}
