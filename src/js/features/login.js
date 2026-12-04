// =============================================================================
// Ежедневные награды за вход
// -----------------------------------------------------------------------------
// Семидневный цикл. Каждый день, когда игрок открывает игру, становится
// доступна награда следующего дня цикла. Пропуск одного дня прощается
// («страховка»), пропуск двух и больше — серия начинается заново, но
// накопленное число входов (total) сохраняется и даёт ежемесячные бонусы.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { dayKey } from './core/rng.js';
import { giveSupplies } from './core/game-api.js';

/** Награды 7-дневного цикла. Неделя (week) увеличивает кредиты. */
export const LOGIN_CYCLE = [
  { day: 1, credits: 150, label: '150 кредитов', icon: 'coins' },
  { day: 2, credits: 100, grenades: 2, label: '100 кредитов · гранаты ×2', icon: 'bomb' },
  { day: 3, credits: 250, label: '250 кредитов', icon: 'coins' },
  { day: 4, credits: 150, medkits: 2, label: '150 кредитов · аптечки ×2', icon: 'cross' },
  { day: 5, credits: 200, tokens: 1, label: '200 кредитов · очко навыков', icon: 'star' },
  { day: 6, credits: 350, armor: 1, label: '350 кредитов · бронежилет', icon: 'shield' },
  {
    day: 7,
    credits: 600,
    boost: 1,
    seasonXp: 1500,
    label: '600 кредитов · бустер · 1500 оп. сезона',
    icon: 'crown',
    big: true,
  },
];

/** Бонусы за общее число дней входа. */
export const LOGIN_MILESTONES = [
  { total: 7, credits: 500, text: 'Неделя с нами' },
  { total: 14, credits: 1000, text: 'Две недели' },
  { total: 30, credits: 2500, tokens: 2, text: 'Месяц в строю' },
  { total: 60, credits: 4000, tokens: 2, text: 'Два месяца' },
  { total: 100, credits: 7500, tokens: 3, text: 'Сотня дней' },
  { total: 365, credits: 20000, tokens: 5, text: 'Год выживания' },
];

/** Разница в днях между двумя ключами YYYY-MM-DD (чистая функция). */
export function daysBetween(a, b) {
  if (!a || !b) return Infinity;
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  const ta = Date.UTC(pa[0], pa[1] - 1, pa[2]);
  const tb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((tb - ta) / 86400000);
}

/**
 * Следующее состояние серии при входе в день `today` (чистая функция).
 * Возвращает { streak, day, total, fresh } — fresh=true, если сегодня новый день.
 */
export function nextLoginState(st, today) {
  const gap = daysBetween(st.last, today);
  if (gap === 0) return { streak: st.streak, day: st.day, total: st.total, fresh: false };
  const keep = gap === 1 || gap === 2; // один пропущенный день прощается
  const streak = keep ? st.streak + 1 : 1;
  const day = keep ? (st.day % 7) + 1 : 1;
  return { streak, day, total: st.total + 1, fresh: true };
}

/** Множитель кредитов по номеру недели серии: +10% за неделю, максимум +50%. */
export function weekMult(streak) {
  const week = Math.floor((Math.max(1, streak) - 1) / 7);
  return 1 + Math.min(5, week) * 0.1;
}

export const login = {
  cycle: LOGIN_CYCLE,
  milestones: LOGIN_MILESTONES,

  data() {
    return profile.data.login;
  },

  today() {
    return dayKey();
  },

  /** Доступна ли награда сегодня. */
  canClaim() {
    const d = this.data();
    return d.last === this.today() && d.claimed !== this.today();
  },

  /** Отметить вход (вызывается при запуске и при возврате в меню). */
  touch() {
    const d = this.data();
    const t = this.today();
    const n = nextLoginState(d, t);
    if (!n.fresh) return false;
    Object.assign(d, { last: t, streak: n.streak, day: n.day, total: n.total });
    profile.save();
    bus.emit('x:loginDay', { day: n.day, streak: n.streak, total: n.total });
    return true;
  },

  reward(day = this.data().day) {
    return LOGIN_CYCLE[(Math.max(1, day) - 1) % 7];
  },

  claim() {
    if (!this.canClaim()) return null;
    const d = this.data();
    const r = this.reward();
    const k = weekMult(d.streak);
    const credits = Math.round(r.credits * k);
    profile.data.credits += credits;
    if (r.tokens) profile.data.tokens += r.tokens;
    if (r.grenades || r.medkits || r.armor) giveSupplies(r);
    if (r.boost) {
      const s = profile.data.season;
      s.boostRuns = (s.boostRuns || 0) + r.boost;
      window.ZS?.season?.applyBoost?.();
    }
    if (r.seasonXp) window.ZS?.season?.addXp?.(r.seasonXp);
    d.claimed = this.today();
    const ms = LOGIN_MILESTONES.find((m) => m.total === d.total);
    if (ms) {
      profile.data.credits += ms.credits;
      if (ms.tokens) profile.data.tokens += ms.tokens;
    }
    profile.save(0);
    toast({
      kind: 'gold',
      icon: r.icon,
      title: `Награда дня ${r.day}`,
      text: `+${credits} кредитов${k > 1 ? ` (бонус серии ×${k.toFixed(1)})` : ''}${r.label.includes('·') ? ' · ' + r.label.split(' · ').slice(1).join(' · ') : ''}`,
      time: 4000,
    });
    if (ms)
      toast({
        kind: 'gold',
        icon: 'trophy',
        title: `${ms.text}: ${ms.total} дней входа`,
        text: `+${ms.credits} кредитов${ms.tokens ? ` · +${ms.tokens} очк. навыков` : ''}`,
        time: 5000,
      });
    bus.emit('x:loginClaim', { day: r.day, credits, streak: d.streak });
    return { ...r, credits };
  },

  nextMilestone() {
    const t = this.data().total;
    return LOGIN_MILESTONES.find((m) => m.total > t) || null;
  },

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'login' }) => bus.on(ev, (e) => void fn(e), opt);
    this.touch();
    on(EVENTS.MENU, () => this.touch(), { owner: 'login', prio: -120 });
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.login = this;
    }
  },
};
