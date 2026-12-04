// =============================================================================
// Трофеи и мастерская: добыча материалов с заражённых, крафт припасов и
// бустеров, обмен у Сэма
// -----------------------------------------------------------------------------
// Материалы копятся в рюкзаке забега (виджет под деньгами в HUD) и переносятся
// на склад убежища в конце забега. Бустеры крафтятся заранее и активируются
// перед забегом (не более BOOSTER_SLOTS); тратятся на старте забега.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, icon, toast, fmt } from './core/dom.js';
import { G, giveSupplies, saveData, notify } from './core/game-api.js';
import {
  MATERIALS,
  MATERIAL_MAP,
  MATERIAL_IDS,
  RECIPES,
  RECIPE_MAP,
  BOOSTER_STACK,
  BOOSTER_SLOTS,
  FAIL_KEEP,
  RUN_BAG_CAP,
  TRADE,
  emptyBag,
  rollLoot,
  addBag,
  hasBag,
  takeBag,
  bagTotal,
  discountBag,
  effectText,
} from './data/salvage-data.js';

const TAG = 'booster:';

/** Лимиты снаряжения ядра. */
const SUPPLY_CAP = { medkits: 5, grenades: 8, armor: 1 };

/** Короткая строка набора материалов: «Лом 3 · Хим 2». */
export function bagText(b, sep = ' · ') {
  return MATERIAL_IDS.filter((id) => b?.[id])
    .map((id) => `${MATERIAL_MAP[id].short} ${fmt(b[id])}`)
    .join(sep);
}

/** HTML-строка набора с цветными иконками. */
export function bagHtml(b, have = null) {
  return MATERIAL_IDS.filter((id) => b?.[id])
    .map((id) => {
      const m = MATERIAL_MAP[id];
      const lack = have && (have[id] || 0) < b[id];
      return `<span class="fx-mat ${lack ? 'lack' : ''}" style="--mc:${m.color}" title="${m.name}">${icon(m.icon)}<b>${fmt(b[id])}</b></span>`;
    })
    .join('');
}

export const salvage = {
  /** Рюкзак текущего забега. */
  run: emptyBag(),
  /** Множитель добычи в текущем забеге (бустер, объекты). */
  mult: 1,
  hudEl: null,
  _flash: 0,

  data() {
    return profile.data.materials;
  },

  boosters() {
    return profile.data.boosters;
  },

  // ------------------------------------------------------------------ добыча
  onKill(e) {
    if (!G()?.inGame) return;
    const type = e.type || e.zombie?.type || 'walker';
    const mult = this.mult * mods.mul('salvage', { type });
    // dropChance — общий канал шанса выпадения (радиовышка, события, «Пустые карманы»)
    const got = rollLoot(type, Math.random, mult, mods.mul('dropChance'));
    if (!got) return;
    addBag(this.run, got, 1, RUN_BAG_CAP);
    this._flash = 0.6;
    this.renderHud(got);
    if (e.boss || type === 'boss' || type === 'overlord') notify(`Трофеи: ${bagText(got)}`, '#ffd56b');
  },

  /** Перенести рюкзак на склад. */
  bank(k = 1) {
    const before = bagTotal(this.run);
    if (!before) return emptyBag();
    const moved = emptyBag();
    addBag(moved, this.run, k);
    addBag(this.data(), moved);
    const c = profile.data.career;
    c.salvaged = (c.salvaged || 0) + bagTotal(moved);
    this.run = emptyBag();
    profile.save();
    bus.emit('x:salvage', { bag: moved });
    return moved;
  },

  // ------------------------------------------------------------------ крафт
  /** Скидка мастерской (из убежища). */
  discount() {
    const sh = typeof window !== 'undefined' ? window.ZS?.safehouse : null;
    return sh?.discount?.() || 0;
  },

  workshopLevel() {
    const sh = typeof window !== 'undefined' ? window.ZS?.safehouse : null;
    return sh?.level?.('workshop') || 0;
  },

  costOf(recipeId) {
    const r = RECIPE_MAP[recipeId];
    return r ? discountBag(r.cost, this.discount()) : {};
  },

  /**
   * Проверка крафта.
   * @returns {{ok:boolean, reason?:string}}
   */
  canCraft(recipeId) {
    const r = RECIPE_MAP[recipeId];
    if (!r) return { ok: false, reason: 'Нет рецепта' };
    if (this.workshopLevel() < r.workshop) return { ok: false, reason: `Мастерская ${r.workshop} ур.` };
    if (!hasBag(this.data(), this.costOf(recipeId))) return { ok: false, reason: 'Не хватает материалов' };
    if (r.kind === 'booster' && (this.boosters().owned[r.id] || 0) >= BOOSTER_STACK)
      return { ok: false, reason: 'Склад бустеров полон' };
    if (r.kind === 'supply') {
      const s = saveData()?.supplies;
      if (!s) return { ok: false, reason: 'Снаряжение недоступно' };
      for (const [k, v] of Object.entries(r.give))
        if ((s[k] || 0) + v > SUPPLY_CAP[k]) return { ok: false, reason: 'Лимит снаряжения' };
    }
    return { ok: true };
  },

  craft(recipeId) {
    const chk = this.canCraft(recipeId);
    if (!chk.ok) {
      toast({ kind: 'warn', icon: 'lock', title: 'Нельзя изготовить', text: chk.reason });
      return false;
    }
    const r = RECIPE_MAP[recipeId];
    takeBag(this.data(), this.costOf(recipeId));
    if (r.kind === 'supply') giveSupplies(r.give);
    else this.boosters().owned[r.id] = (this.boosters().owned[r.id] || 0) + 1;
    const c = profile.data.career;
    c.crafted = (c.crafted || 0) + 1;
    profile.save();
    toast({ kind: 'good', icon: r.icon, title: 'Изготовлено', text: r.name });
    bus.emit('x:craft', { id: r.id, kind: r.kind });
    return true;
  },

  // ------------------------------------------------------------------ бустеры
  isActive(id) {
    return this.boosters().active.includes(id);
  },

  toggleBooster(id) {
    const b = this.boosters();
    const i = b.active.indexOf(id);
    if (i >= 0) {
      b.active.splice(i, 1);
    } else {
      if (!(b.owned[id] > 0)) return false;
      if (b.active.length >= BOOSTER_SLOTS) {
        toast({
          kind: 'warn',
          icon: 'lock',
          title: 'Все слоты заняты',
          text: `Можно взять не больше ${BOOSTER_SLOTS} бустеров`,
        });
        return false;
      }
      b.active.push(id);
    }
    profile.save();
    bus.emit('x:boosterToggle', { id, on: i < 0 });
    return true;
  },

  /** Применить активные бустеры к забегу (и списать их). */
  applyBoosters() {
    mods.removePrefix(TAG);
    this.mult = 1;
    const b = this.boosters();
    const used = [];
    for (const id of b.active) {
      const r = RECIPE_MAP[id];
      if (!r || !(b.owned[id] > 0)) continue;
      b.owned[id]--;
      used.push(r);
      for (const [ch, v] of Object.entries(r.effect)) {
        if (ch === 'salvage') this.mult *= v;
        else mods.set(ch, `${TAG}${id}`, v);
      }
    }
    // если бустер кончился — снимаем его с активных
    b.active = b.active.filter((id) => b.owned[id] > 0);
    if (used.length) {
      profile.save();
      notify(`Бустеры: ${used.map((r) => r.name).join(', ')}`, '#ffd56b');
    }
    this.usedThisRun = used;
    return used;
  },

  // ------------------------------------------------------------------ обмен
  swap(from, to, units = 1) {
    if (from === to || !MATERIAL_MAP[from] || !MATERIAL_MAP[to]) return false;
    const need = TRADE.swapRate * units;
    const d = this.data();
    if ((d[from] || 0) < need) return false;
    d[from] -= need;
    d[to] = (d[to] || 0) + units;
    profile.save();
    bus.emit('x:trade', { from, to, units });
    return true;
  },

  sell(mat, units) {
    const d = this.data();
    units = Math.min(units, d[mat] || 0);
    if (units <= 0) return 0;
    const cr = TRADE.sell[mat] * units;
    d[mat] -= units;
    profile.data.credits += cr;
    profile.save();
    bus.emit('x:trade', { sell: mat, units, credits: cr });
    return cr;
  },

  buy(mat, units) {
    const cost = TRADE.buy[mat] * units;
    if (units <= 0 || profile.data.credits < cost) return false;
    profile.data.credits -= cost;
    this.data()[mat] = (this.data()[mat] || 0) + units;
    profile.save();
    bus.emit('x:trade', { buy: mat, units, credits: -cost });
    return true;
  },

  // ------------------------------------------------------------------ HUD
  ensureHud() {
    if (typeof document === 'undefined') return null;
    if (this.hudEl && document.contains(this.hudEl)) return this.hudEl;
    const tr = document.querySelector('#hud .hud-tr');
    if (!tr) return null;
    this.hudEl = el('div', { class: 'fx-loot-hud', title: 'Трофеи забега' });
    const money = tr.querySelector('#hudMoney');
    if (money?.nextSibling) tr.insertBefore(this.hudEl, money.nextSibling);
    else tr.appendChild(this.hudEl);
    return this.hudEl;
  },

  renderHud(got = null) {
    const h = this.ensureHud();
    if (!h) return;
    const total = bagTotal(this.run);
    h.classList.toggle('hidden', !total);
    h.innerHTML = MATERIALS.map(
      (m) =>
        `<span class="fx-mat ${got?.[m.id] ? 'pop' : ''}" style="--mc:${m.color}">${icon(m.icon)}<b>${this.run[m.id] || 0}</b></span>`,
    ).join('');
  },

  // ------------------------------------------------------------------ init
  init() {
    const on = (ev, fn, opt = { owner: 'salvage' }) => bus.on(ev, (e) => void fn(e), opt);
    on(
      EVENTS.GAME_START,
      () => {
        this.run = emptyBag();
        this.applyBoosters();
        this.renderHud();
      },
      { owner: 'salvage', prio: 40 },
    );
    on(EVENTS.KILL, (e) => {
      if (G()?.inGame) this.onKill(e);
    });
    on(
      EVENTS.GAME_OVER,
      (e) => {
        const ops = typeof window !== 'undefined' ? window.ZS?.operations : null;
        const failed = !!(ops?.active && !ops?.result?.done);
        const moved = this.bank(failed ? FAIL_KEEP : 1);
        e.extra = e.extra || [];
        if (bagTotal(moved))
          e.extra.push({ label: failed ? 'Трофеи (50%)' : 'Трофеи', value: bagText(moved) });
        if (this.usedThisRun?.length)
          e.extra.push({ label: 'Бустеры', value: this.usedThisRun.map((r) => r.name).join(', ') });
        mods.removePrefix(TAG);
        this.usedThisRun = [];
      },
      { owner: 'salvage', prio: 3 },
    );
    on(EVENTS.MENU, () => {
      // выход в меню без экрана итогов (из паузы) — тоже сохраняем трофеи
      if (bagTotal(this.run)) this.bank(1);
      mods.removePrefix(TAG);
      this.renderHud();
    });
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.salvage = salvage;
}

export { MATERIALS, RECIPES, effectText };
