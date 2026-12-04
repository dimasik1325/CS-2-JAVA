// =============================================================================
// Контракты (охота за головами)
// -----------------------------------------------------------------------------
// Три контракта (простой, средний, сложный) обновляются раз в REFRESH_HOURS
// часов. Выполненный контракт нужно «сдать» в панели — награда начисляется
// при сдаче, а на его месте сразу появляется новый того же уровня. Невыгодный
// контракт можно заменить за кредиты. Отключается в «Дополнительно».
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { Rng } from './core/rng.js';
import { progression } from './progression.js';
import { streaks } from './streaks.js';
import {
  TIERS,
  TIER_ORDER,
  TEMPLATE_MAP,
  REROLL_COST,
  REFRESH_HOURS,
  CLIENTS,
  makeBounty,
  bountyText,
  bountyKillMatches,
} from './data/bounties-data.js';

const DIFF_RANK = { easy: 0, normal: 1, hard: 2, nightmare: 3 };

export const bounties = {
  rng: new Rng((Date.now() ^ 0x2f6b) >>> 0),
  run: { medkits: 0, damage: 0, diff: 'normal', active: false },

  data() {
    const b = profile.data.bounties;
    if (!Array.isArray(b.list)) b.list = [];
    return b;
  },

  enabled() {
    return profile.data.settings.bountiesOn !== false;
  },

  list() {
    return this.data().list;
  },

  tpl(b) {
    return TEMPLATE_MAP[b.tpl];
  },

  client(b) {
    const id = this.tpl(b)?.client;
    return CLIENTS.find((c) => c.id === id) || CLIENTS[0];
  },

  text: bountyText,

  /** Время до планового обновления, мс. */
  msToRefresh() {
    const d = this.data();
    return Math.max(0, (d.refreshed || 0) + REFRESH_HOURS * 3600e3 - Date.now());
  },

  /** Заполнить недостающие слоты и обновить по таймеру. */
  ensure() {
    const d = this.data();
    const now = Date.now();
    const expired = !d.refreshed || now - d.refreshed > REFRESH_HOURS * 3600e3;
    if (expired) {
      // невыполненные контракты заменяются, выполненные (но не сданные) остаются
      d.list = d.list.filter((b) => b.done && !b.claimed);
      d.refreshed = now;
    }
    for (const tier of TIER_ORDER) {
      if (!d.list.some((b) => b.tier === tier && !b.claimed)) {
        const exclude = d.list.map((b) => b.tpl);
        d.list.push(makeBounty(this.rng, tier, exclude));
      }
    }
    d.list = d.list.filter((b) => !b.claimed);
    d.list.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
    profile.save();
  },

  reroll(uid) {
    const d = this.data();
    const i = d.list.findIndex((b) => b.uid === uid);
    if (i < 0 || d.list[i].done) return false;
    if (profile.data.credits < REROLL_COST) return false;
    profile.data.credits -= REROLL_COST;
    const old = d.list[i];
    d.list[i] = makeBounty(this.rng, old.tier, [old.tpl, ...d.list.map((b) => b.tpl)]);
    d.rerolls = (d.rerolls || 0) + 1;
    profile.save(0);
    bus.emit('x:bountyReroll', { tier: old.tier });
    return true;
  },

  claim(uid) {
    const d = this.data();
    const b = d.list.find((x) => x.uid === uid);
    if (!b || !b.done || b.claimed) return false;
    b.claimed = true;
    d.done = (d.done || 0) + 1;
    d.credits = (d.credits || 0) + b.credits;
    profile.data.credits += b.credits;
    profile.data.career.bountiesDone = (profile.data.career.bountiesDone || 0) + 1;
    progression.grant(b.xp, `Контракт: ${bountyText(b)}`, { raw: true });
    toast({
      kind: 'gold',
      icon: 'coins',
      title: 'Контракт сдан',
      text: `${bountyText(b)} · +${b.credits} кредитов`,
      time: 3500,
    });
    bus.emit('x:bounty', { tier: b.tier, tpl: b.tpl });
    this.ensure();
    return true;
  },

  readyCount() {
    return this.list().filter((b) => b.done && !b.claimed).length;
  },

  // -------------------------------------------------------------- прогресс
  bump(pred, n = 1, mode = 'add') {
    if (!this.enabled()) return;
    let changed = false;
    for (const b of this.list()) {
      if (b.done || b.claimed) continue;
      const t = this.tpl(b);
      if (!t || !pred(t, b)) continue;
      const before = b.progress;
      b.progress = mode === 'max' ? Math.max(b.progress, n) : b.progress + n;
      b.progress = Math.min(b.goal, b.progress);
      if (b.progress !== before) changed = true;
      if (b.progress >= b.goal) this.complete(b);
    }
    if (changed) profile.save();
  },

  complete(b) {
    b.done = true;
    toast({
      kind: 'gold',
      icon: 'target',
      title: `Контракт выполнен · ${TIERS[b.tier].name}`,
      text: `${bountyText(b)} — сдайте в меню «Сезон → Контракты»`,
      time: 4500,
    });
    bus.emit('x:bountyDone', { tier: b.tier, tpl: b.tpl });
  },

  onGameStart(e) {
    this.run = { medkits: 0, damage: 0, waveDamage: 0, diff: e.diffKey || 'normal', active: true };
    // контракты «за один забег» начинаются заново
    for (const b of this.list()) if (!b.done && this.tpl(b)?.run) b.progress = 0;
  },

  onKill(e) {
    if (e.turret) return;
    this.bump((t, b) => t.kind === 'kill' && bountyKillMatches(b, e));
    if (e.boss) this.bump((t) => t.kind === 'boss');
    this.bump((t) => t.kind === 'streak', streaks.count || 0, 'max');
  },

  onWaveEnd(e) {
    const n = e.n || 0;
    this.bump((t) => t.kind === 'wave', n, 'max');
    if (!this.run.medkits) this.bump((t) => t.kind === 'wave_nomed', n, 'max');
    if (this.run.waveDamage < 0.5) this.bump((t) => t.kind === 'flawless');
    if ((DIFF_RANK[this.run.diff] || 0) >= 2) this.bump((t) => t.kind === 'wave_diff');
    this.run.waveDamage = 0;
  },

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'bounties' }) => bus.on(ev, (e) => void fn(e), opt);
    this.ensure();
    const o = { owner: 'bounties' };
    on(EVENTS.GAME_START, (e) => this.onGameStart(e), o);
    on(EVENTS.KILL, (e) => this.onKill(e), { owner: 'bounties', prio: -45 });
    on(EVENTS.WAVE_START, () => (this.run.waveDamage = 0), o);
    on(EVENTS.WAVE_END, (e) => this.onWaveEnd(e), { owner: 'bounties', prio: -10 });
    on(
      EVENTS.PLAYER_DAMAGED,
      (e) => {
        this.run.damage += e.amount || 0;
        this.run.waveDamage = (this.run.waveDamage || 0) + (e.amount || 0);
      },
      o,
    );
    on(EVENTS.MEDKIT, () => this.run.medkits++, o);
    on(EVENTS.MONEY, (e) => e.amount > 0 && this.bump((t) => t.kind === 'money', Math.round(e.amount)), o);
    on(EVENTS.PICKUP, (e) => e.kind !== 'cache' && this.bump((t) => t.kind === 'pickup'), o);
    on(EVENTS.BARREL, () => this.bump((t) => t.kind === 'barrel'), o);
    on(EVENTS.GRENADE, () => this.bump((t) => t.kind === 'grenade'), o);
    on('x:airdrop', () => this.bump((t) => t.kind === 'airdrop'), o);
    on('x:waveEventDone', () => this.bump((t) => t.kind === 'event'), o);
    on(EVENTS.MENU, () => this.ensure(), o);
    on(
      EVENTS.GAME_OVER,
      (e) => {
        this.run.active = false;
        const ready = this.readyCount();
        if (ready && this.enabled()) {
          e.extra = e.extra || [];
          e.extra.push({ label: 'Контракты', value: `готово к сдаче: ${ready}`, accent: true });
        }
      },
      { owner: 'bounties', prio: -30 },
    );
    on('x:profileReplaced', () => this.ensure(), o);
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.bounties = this;
    }
  },
};
