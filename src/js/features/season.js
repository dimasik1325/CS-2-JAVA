// =============================================================================
// Сезонный пропуск
// -----------------------------------------------------------------------------
// Любой опыт, начисленный системой прогрессии (событие x:xp), дублируется в
// сезонный прогресс. Награды уровней пропуска не выдаются автоматически —
// их забирают в панели «Сезон» (так игрок видит, что получил). При смене
// сезона прогресс обнуляется, незабранные награды сгорают.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast, fmt } from './core/dom.js';
import { giveSupplies } from './core/game-api.js';
import {
  SEASON,
  SEASON_TIERS,
  SEASON_REWARDS,
  SEASON_BONUS_CREDITS,
  seasonTier,
  rewardLabel,
  rewardIcon,
  refreshSeason,
} from './data/season-data.js';

const BOOST_ID = 'season:boost';

export const season = {
  info: SEASON,

  data() {
    return profile.data.season;
  },

  /** Текущее состояние пропуска для интерфейса. */
  state() {
    const d = this.data();
    const t = seasonTier(d.xp);
    return {
      ...t,
      xp: d.xp,
      unclaimed: this.unclaimedCount(t.tier),
      boostRuns: d.boostRuns || 0,
      bonusClaimed: d.bonusClaimed || 0,
    };
  },

  isClaimed(tier) {
    return !!this.data().claimed[tier];
  },

  unclaimedCount(tier = seasonTier(this.data().xp).tier) {
    let n = 0;
    for (let i = 1; i <= tier; i++) if (!this.isClaimed(i)) n++;
    const bonus = seasonTier(this.data().xp).bonus - (this.data().bonusClaimed || 0);
    return n + Math.max(0, bonus);
  },

  /** Проверить, не начался ли новый сезон. */
  ensureSeason() {
    refreshSeason();
    const d = this.data();
    if (d.id === SEASON.id) return;
    const had = d.id && d.xp > 0;
    if (had) {
      const hist = (profile.data.career.seasons = profile.data.career.seasons || []);
      hist.push({ id: d.id, xp: d.xp, tier: seasonTier(d.xp).tier });
    }
    Object.assign(d, { id: SEASON.id, xp: 0, claimed: {}, premium: false, boostRuns: 0, bonusClaimed: 0 });
    profile.save();
    if (had) {
      toast({ kind: 'info', icon: 'star', title: 'Новый сезон', text: SEASON.name, time: 6000 });
    }
  },

  addXp(xp) {
    if (!(xp > 0)) return;
    const d = this.data();
    const before = seasonTier(d.xp).tier;
    d.xp += Math.round(xp);
    const after = seasonTier(d.xp).tier;
    if (after > before) {
      for (let t = before + 1; t <= after; t++) {
        const r = SEASON_REWARDS[t - 1];
        bus.emit('x:seasonTier', { tier: t, reward: r });
      }
      const r = SEASON_REWARDS[after - 1];
      toast({
        kind: 'xp',
        icon: 'star',
        title: `Сезонный пропуск · уровень ${after}`,
        text: r ? `Награда: ${rewardLabel(r)} — заберите в меню «Сезон»` : '',
        time: 4500,
      });
    }
    profile.save();
  },

  /** Выдать награду уровня. Возвращает true при успехе. */
  claim(tier) {
    const st = seasonTier(this.data().xp);
    if (tier < 1 || tier > st.tier || this.isClaimed(tier)) return false;
    const r = SEASON_REWARDS[tier - 1];
    if (!r) return false;
    this.grant(r);
    this.data().claimed[tier] = Date.now();
    profile.save(0);
    bus.emit('x:seasonClaim', { tier, reward: r });
    return true;
  },

  /** Забрать всё доступное (включая бонусные награды после 50 уровня). */
  claimAll() {
    const st = seasonTier(this.data().xp);
    let n = 0;
    for (let t = 1; t <= st.tier; t++) if (this.claim(t)) n++;
    n += this.claimBonus();
    if (n)
      toast({
        kind: 'gold',
        icon: 'trophy',
        title: 'Награды получены',
        text: `Забрано наград: ${n}`,
        time: 3500,
      });
    return n;
  },

  claimBonus() {
    const d = this.data();
    const st = seasonTier(d.xp);
    const k = st.bonus - (d.bonusClaimed || 0);
    if (k <= 0) return 0;
    d.bonusClaimed = st.bonus;
    profile.data.credits += k * SEASON_BONUS_CREDITS;
    profile.save(0);
    return k;
  },

  grant(r) {
    const p = profile.data;
    switch (r.type) {
      case 'credits':
        p.credits += r.n;
        break;
      case 'tokens':
        p.tokens += r.n;
        break;
      case 'title':
        p.cosmetics.titles[r.id] = Date.now();
        bus.emit('x:cosmetic', { kind: 'title', id: r.id });
        break;
      case 'banner':
        p.cosmetics.banners[r.id] = Date.now();
        bus.emit('x:cosmetic', { kind: 'banner', id: r.id });
        break;
      case 'boost':
        this.data().boostRuns = (this.data().boostRuns || 0) + r.runs;
        this.applyBoost();
        break;
      case 'supply':
        giveSupplies(r);
        break;
    }
  },

  applyBoost() {
    if ((this.data().boostRuns || 0) > 0) mods.set('xpGain', BOOST_ID, 1.5);
    else mods.remove('xpGain', BOOST_ID);
  },

  daysLeft() {
    const end = Date.parse(SEASON.end + 'T00:00:00Z');
    return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
  },

  rewardLabel,
  rewardIcon,
  tiers: SEASON_TIERS,
  rewards: SEASON_REWARDS,

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'season' }) => bus.on(ev, (e) => void fn(e), opt);
    this.ensureSeason();
    this.applyBoost();
    const o = { owner: 'season' };
    on('x:xp', (e) => this.addXp(e.xp), o);
    // бустер опыта расходуется по одному на забег
    on(
      EVENTS.GAME_OVER,
      (e) => {
        const d = this.data();
        if ((d.boostRuns || 0) > 0 && (e.wave || 0) >= 1) {
          d.boostRuns--;
          e.extra = e.extra || [];
          e.extra.push({ label: 'Бустер опыта ×1,5', value: `осталось ${d.boostRuns}` });
          profile.save();
        }
        const st = seasonTier(d.xp);
        e.extra = e.extra || [];
        e.extra.push({
          label: 'Сезонный пропуск',
          value:
            st.tier >= SEASON_TIERS
              ? `макс. · +${fmt(st.bonus)} бонус.`
              : `ур. ${st.tier} · ${Math.round(st.frac * 100)}%`,
        });
      },
      { owner: 'season', prio: -20 },
    );
    on(EVENTS.MENU, () => this.applyBoost(), o);
    on(
      'x:profileReplaced',
      () => {
        this.ensureSeason();
        this.applyBoost();
      },
      o,
    );
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.season = this;
    }
  },
};
