// =============================================================================
// Мутаторы: модификаторы обычного забега с бонусом к опыту и кредитам
// -----------------------------------------------------------------------------
// Выбранные мутаторы сохраняются в профиле и применяются на старте каждого
// забега, кроме операций (у них свои правила). Положительный бонус увеличивает
// опыт (канал xpGain) и даёт кредиты по итогам забега; отрицательный — уменьшает
// опыт. Лучшая волна с каждым набором мутаторов запоминается.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { G, notify } from './core/game-api.js';
import { levelFromXp } from './progression.js';
import {
  MUTATORS,
  MUTATOR_MAP,
  conflictOf,
  totalBonus,
  bonusText,
  isMutatorUnlocked,
  mutatorCredits,
} from './data/mutators-data.js';

const TAG = 'mut:';

/** Ключ набора мутаторов для таблицы лучших результатов. */
export function setKey(ids) {
  return [...(ids || [])].sort().join('+') || 'none';
}

export const mutators = {
  /** Мутаторы, действующие в текущем забеге. */
  active: [],
  bonus: 0,

  data() {
    return profile.data.mutators;
  },

  selected() {
    return this.data().selected.filter((id) => MUTATOR_MAP[id]);
  },

  level() {
    return levelFromXp(profile.data.xp).level;
  },

  isUnlocked(id) {
    const m = MUTATOR_MAP[id];
    return !!m && isMutatorUnlocked(m, this.level());
  },

  /** Бонус выбранного набора. */
  selectedBonus() {
    return totalBonus(this.selected());
  },

  toggle(id) {
    const m = MUTATOR_MAP[id];
    if (!m) return false;
    const sel = this.data().selected;
    const i = sel.indexOf(id);
    if (i >= 0) {
      sel.splice(i, 1);
    } else {
      if (!this.isUnlocked(id)) {
        toast({
          kind: 'warn',
          icon: 'lock',
          title: 'Мутатор закрыт',
          text: `Откроется на уровне ${m.unlock}`,
        });
        return false;
      }
      const c = conflictOf(id, sel);
      if (c) {
        toast({
          kind: 'warn',
          icon: 'x',
          title: 'Несовместимо',
          text: `«${m.name}» нельзя сочетать с «${MUTATOR_MAP[c].name}»`,
        });
        return false;
      }
      sel.push(id);
    }
    profile.save();
    bus.emit('x:mutators', { selected: [...sel], bonus: this.selectedBonus() });
    return true;
  },

  clear() {
    this.data().selected = [];
    profile.save();
    bus.emit('x:mutators', { selected: [], bonus: 0 });
  },

  /** Применить набор к текущему забегу. */
  apply(ids) {
    mods.removePrefix(TAG);
    this.active = [...ids];
    this.bonus = totalBonus(ids);
    for (const id of ids) {
      const m = MUTATOR_MAP[id];
      if (!m) continue;
      for (const [ch, v] of Object.entries(m.mods || {})) mods.set(ch, `${TAG}${id}:${ch}`, v);
      if (m.rule === 'heads') {
        mods.set('damageDealt', `${TAG}heads`, (c) => {
          const o = c?.opts || {};
          if (o.part === 'head') return 1;
          if (o.explosive || o.fire) return 0.6;
          if (o.weapon?.cat === 'melee') return 0.8;
          return 0.35;
        });
      }
      if (m.rule === 'noregen') mods.set('hpRegen', `${TAG}noregen`, -1000);
    }
    if (this.bonus) mods.set('xpGain', `${TAG}bonus`, 1 + this.bonus);
  },

  reset() {
    mods.removePrefix(TAG);
    this.active = [];
    this.bonus = 0;
  },

  /** Лучший результат с набором. */
  best(ids = this.selected()) {
    return this.data().best[setKey(ids)] || 0;
  },

  init() {
    const on = (ev, fn, opt = { owner: 'mutators' }) => bus.on(ev, (e) => void fn(e), opt);
    // после операций (prio 2000) — чтобы знать, операция ли это; до перков
    // (prio −10), которые считают maxHp
    on(
      EVENTS.GAME_START,
      (e) => {
        const ops = typeof window !== 'undefined' ? window.ZS?.operations : null;
        const sel = this.selected().filter((id) => this.isUnlocked(id));
        // в операциях — свои правила, в вылазках — свой набор (его применяет sorties.js)
        if (e.op || e.sortie || ops?.active || !sel.length) {
          this.reset();
          return;
        }
        this.apply(sel);
        notify(
          `Мутаторы: ${sel.length} · награды ${bonusText(this.bonus)}`,
          this.bonus >= 0 ? '#ffb547' : '#9aa8ff',
        );
      },
      { owner: 'mutators', prio: 500 },
    );
    on(
      EVENTS.GAME_OVER,
      (e) => {
        if (!this.active.length) return;
        const wave = e.wave || G()?.wave || 0;
        const d = this.data();
        const key = setKey(this.active);
        if (wave > (d.best[key] || 0)) d.best[key] = wave;
        d.runs = (d.runs || 0) + 1;
        const inSortie = typeof window !== 'undefined' && !!window.ZS?.sorties?.active;
        const cr = inSortie ? 0 : mutatorCredits(wave, this.bonus);
        if (cr) profile.data.credits += cr;
        profile.data.career.mutatorRuns = (profile.data.career.mutatorRuns || 0) + 1;
        if (this.bonus >= 1) d.extreme = Math.max(d.extreme || 0, wave);
        profile.save();
        e.extra = e.extra || [];
        e.extra.push({
          label: `Мутаторы (${this.active.length})`,
          value: `${bonusText(this.bonus)}${cr ? ` · +${cr} кр.` : ''}`,
          accent: this.bonus > 0,
        });
        bus.emit('x:mutatorRun', { ids: [...this.active], bonus: this.bonus, wave, credits: cr });
      },
      { owner: 'mutators', prio: 6 },
    );
    on(EVENTS.MENU, () => this.reset());
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.mutators = mutators;
}

export { MUTATORS };
