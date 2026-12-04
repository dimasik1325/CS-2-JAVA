// =============================================================================
// Убежище: постоянные объекты базы, их эффекты и пассивное производство
// -----------------------------------------------------------------------------
// Эффекты объектов регистрируются в каналах модификаторов с префиксом 'base:'
// и действуют всегда (меню, забег, операции). Снаряжение в начале забега
// выдаётся на GAME_START. Производство склада и теплицы копится в реальном
// времени (до 12 часов) и забирается кнопкой в панели убежища.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { giveSupplies, notify } from './core/game-api.js';
import {
  FACILITIES,
  FACILITY_MAP,
  MAX_FACILITY_LEVEL,
  canBuild,
  accrued,
  productionPerHour,
  baseScore,
  BASE_MAX_SCORE,
  PRODUCTION_CAP_H,
} from './data/safehouse-data.js';
import { bagTotal } from './data/salvage-data.js';

const TAG = 'base:';

export const safehouse = {
  data() {
    return profile.data.base;
  },

  level(id) {
    return this.data().levels[id] || 0;
  },

  score() {
    return baseScore(this.data().levels);
  },

  maxScore() {
    return BASE_MAX_SCORE;
  },

  /** Скидка мастерской. */
  discount() {
    let d = 0;
    const l = this.level('workshop');
    if (!l) return 0;
    for (const e of FACILITY_MAP.workshop.effects(l)) if (e.discount) d += e.discount;
    return Math.min(0.5, d);
  },

  check(id) {
    const p = profile.data;
    return canBuild(id, this.data().levels, p.credits, p.materials);
  },

  build(id) {
    const chk = this.check(id);
    if (!chk.ok) {
      toast({ kind: 'warn', icon: 'lock', title: 'Нельзя построить', text: chk.reason });
      return false;
    }
    const p = profile.data;
    const f = FACILITY_MAP[id];
    // сначала забираем накопленное по старым уровням, чтобы не потерять его
    this.collect(true);
    p.credits -= chk.cost.credits;
    for (const [k, v] of Object.entries(chk.cost))
      if (k !== 'credits') p.materials[k] = Math.max(0, (p.materials[k] || 0) - v);
    const lv = (this.data().levels[id] || 0) + 1;
    this.data().levels[id] = lv;
    this.data().built = (this.data().built || 0) + 1;
    profile.save();
    this.apply();
    toast({ kind: 'gold', icon: f.icon, title: `${f.name} · ${lv} ур.`, text: f.effectText(lv) });
    bus.emit('x:baseBuild', { id, level: lv, score: this.score() });
    return true;
  },

  /** Снять и заново применить эффекты по текущим уровням. */
  apply() {
    mods.removePrefix(TAG);
    for (const f of FACILITIES) {
      const l = this.level(f.id);
      if (!l) continue;
      let n = 0;
      for (const e of f.effects(l)) {
        if (e.mul) mods.set(e.mul, `${TAG}${f.id}:${n++}`, e.v);
        else if (e.add) mods.set(e.add, `${TAG}${f.id}:${n++}`, e.v);
      }
    }
  },

  /** Снаряжение, которое объекты выдают в начале забега. */
  startSupplies() {
    const out = {};
    for (const f of FACILITIES) {
      const l = this.level(f.id);
      if (!l) continue;
      for (const e of f.effects(l)) if (e.start) out[e.start] = (out[e.start] || 0) + e.v;
    }
    return out;
  },

  // ------------------------------------------------------------ производство
  perHour() {
    return productionPerHour(this.data().levels);
  },

  pending(now = Date.now()) {
    const d = this.data();
    if (!d.collected) d.collected = now;
    return accrued(d.levels, now - d.collected);
  },

  /** Доля заполнения хранилища производства (0..1). */
  fill(now = Date.now()) {
    const d = this.data();
    return Math.min(1, Math.max(0, (now - (d.collected || now)) / (PRODUCTION_CAP_H * 3600000)));
  },

  collect(silent = false) {
    const d = this.data();
    const now = Date.now();
    const got = this.pending(now);
    const sum = (got.credits || 0) + bagTotal(got);
    d.collected = now;
    if (!sum) {
      profile.save();
      return null;
    }
    const p = profile.data;
    p.credits += got.credits || 0;
    for (const k of ['scrap', 'chem', 'tech', 'bio'])
      if (got[k]) p.materials[k] = (p.materials[k] || 0) + got[k];
    profile.save();
    if (!silent) {
      const parts = [];
      if (got.credits) parts.push(`${got.credits} кр.`);
      for (const k of ['scrap', 'chem', 'tech', 'bio'])
        if (got[k])
          parts.push(
            `${k === 'scrap' ? 'лом' : k === 'chem' ? 'хим' : k === 'tech' ? 'тех' : 'био'} ${got[k]}`,
          );
      toast({ kind: 'good', icon: 'backpack', title: 'Склад убежища', text: parts.join(' · ') });
    }
    bus.emit('x:baseCollect', got);
    return got;
  },

  init() {
    const d = this.data();
    if (!d.collected) d.collected = Date.now();
    this.apply();
    const on = (ev, fn, opt = { owner: 'safehouse' }) => bus.on(ev, (e) => void fn(e), opt);
    on(
      EVENTS.GAME_START,
      () => {
        const s = this.startSupplies();
        if (!Object.keys(s).length) return;
        giveSupplies(s);
        const parts = [];
        if (s.medkits) parts.push(`аптечки +${s.medkits}`);
        if (s.grenades) parts.push(`гранаты +${s.grenades}`);
        if (s.armor) parts.push('бронежилет');
        notify(`Убежище: ${parts.join(', ')}`, '#7be08a');
      },
      { owner: 'safehouse', prio: 30 },
    );
    on('x:profileReplaced', () => this.apply());
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.safehouse = safehouse;
}

export { FACILITIES, MAX_FACILITY_LEVEL };
