// =============================================================================
// Движок достижений
// -----------------------------------------------------------------------------
// Проверяет условия из data/achievements-data.js по событиям шины, выдаёт
// награды (опыт и кредиты) и показывает тост «Достижение получено».
// Карьерные достижения проверяются «лениво» — не чаще 4 раз в секунду, чтобы
// сотни проверок не нагружали кадр во время массовых убийств.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { ACHIEVEMENTS, ACH_MAP, TIER_REWARD } from './data/achievements-data.js';
import { getPath } from './data/catalog.js';
import { stats } from './stats.js';
import { progression, levelFromXp } from './progression.js';

/** Текущий прогресс карьерного достижения [value, goal]. */
export function careerProgress(a, career) {
  const v = Number(getPath(career, a.path)) || 0;
  return [Math.min(v, a.goal), a.goal];
}

/** Проверить одно достижение (чистая функция для тестов). */
export function evaluate(a, ctx) {
  try {
    if (a.kind === 'career') return (Number(getPath(ctx.profile.career, a.path)) || 0) >= a.goal;
    if (a.kind === 'meta') return !!a.check(ctx.profile, ctx.level, ctx);
    if (a.kind === 'run') return !!a.check(ctx.run, ctx.event || {});
  } catch (e) {
    return false;
  }
  return false;
}

export const achievements = {
  list: ACHIEVEMENTS,
  map: ACH_MAP,
  codexTotal: 0,
  eventTotal: 0,
  _careerDirty: true,
  _careerT: 0,
  _metaDirty: true,
  unlockedThisRun: [],

  isUnlocked(id) {
    return !!profile.data.achievements[id];
  },

  count() {
    return Object.keys(profile.data.achievements).length;
  },

  total() {
    return ACHIEVEMENTS.length;
  },

  /** Прогресс 0..1 для отображения. */
  progress(a) {
    if (this.isUnlocked(a.id)) return 1;
    if (a.kind === 'career') {
      const [v, g] = careerProgress(a, profile.data.career);
      return g ? v / g : 0;
    }
    return 0;
  },

  progressText(a) {
    if (a.kind !== 'career') return '';
    const [v, g] = careerProgress(a, profile.data.career);
    if (a.path === 'timePlayed') return `${Math.floor(v / 3600)} / ${Math.round(g / 3600)} ч`;
    return `${Math.floor(v).toLocaleString('ru-RU')} / ${g.toLocaleString('ru-RU')}`;
  },

  /** Выдать достижение. */
  unlock(id, { silent = false } = {}) {
    const a = ACH_MAP[id];
    if (!a || this.isUnlocked(id)) return false;
    const p = profile.data;
    p.achievements[id] = { t: Date.now() };
    const rw = TIER_REWARD[a.tier] || TIER_REWARD.bronze;
    p.credits += rw.credits;
    this.unlockedThisRun.push(id);
    profile.save();
    progression.grant(rw.xp, '', { silent: true });
    if (!silent) {
      toast({
        kind: 'ach',
        icon: a.icon || 'trophy',
        title: `Достижение: ${a.name}`,
        text: `${a.desc} · +${rw.xp} XP · +${rw.credits} кр.`,
        time: 5200,
      });
    }
    bus.emit('x:achievement', { id, ach: a, name: a.name });
    this._metaDirty = true;
    return true;
  },

  ctx(event) {
    const p = profile.data;
    return {
      profile: p,
      run: stats.run,
      event,
      level: levelFromXp(p.xp).level,
      codexTotal: this.codexTotal,
      eventTotal: this.eventTotal,
    };
  },

  /** Проверка «забеговых» достижений, привязанных к событию. */
  checkRun(on, event) {
    if (!stats.run.active && on !== 'modeComplete') return;
    const ctx = this.ctx(event);
    for (const a of ACHIEVEMENTS) {
      if (a.kind !== 'run' || a.on !== on || this.isUnlocked(a.id)) continue;
      if (evaluate(a, ctx)) this.unlock(a.id);
    }
  },

  checkCareer() {
    const ctx = this.ctx();
    for (const a of ACHIEVEMENTS) {
      if (a.kind !== 'career' || this.isUnlocked(a.id)) continue;
      if (evaluate(a, ctx)) this.unlock(a.id);
    }
    this._careerDirty = false;
  },

  checkMeta() {
    // несколько проходов: одно достижение может открыть другое («получить 50 достижений»)
    for (let pass = 0; pass < 3; pass++) {
      this._metaDirty = false;
      const ctx = this.ctx();
      for (const a of ACHIEVEMENTS) {
        if (a.kind !== 'meta' || this.isUnlocked(a.id)) continue;
        if (evaluate(a, ctx)) this.unlock(a.id);
      }
      if (!this._metaDirty) break;
    }
  },

  /** Ближайшие к выполнению (для главного меню и итогов забега). */
  nearest(n = 3) {
    return ACHIEVEMENTS.filter((a) => a.kind === 'career' && !a.hidden && !this.isUnlocked(a.id))
      .map((a) => ({ a, p: this.progress(a) }))
      .filter((x) => x.p > 0)
      .sort((x, y) => y.p - x.p)
      .slice(0, n);
  },

  init() {
    const o = { owner: 'achievements', prio: 10 };
    bus.on(
      EVENTS.GAME_START,
      () => {
        this.unlockedThisRun = [];
      },
      o,
    );
    bus.on(
      EVENTS.KILL,
      (e) => {
        this._careerDirty = true;
        this.checkRun('kill', e);
      },
      o,
    );
    bus.on(
      EVENTS.WAVE_END,
      (e) => {
        this._careerDirty = true;
        this.checkRun('waveEnd', e);
      },
      o,
    );
    bus.on(
      EVENTS.MONEY,
      (e) => {
        this._careerDirty = true;
        this.checkRun('money', e);
      },
      o,
    );
    bus.on('x:modeComplete', (e) => this.checkRun('modeComplete', { ...e, completed: true }), o);
    for (const ev of [EVENTS.GRENADE, EVENTS.MEDKIT, EVENTS.BARREL, EVENTS.PICKUP, 'x:airdrop', 'x:mine']) {
      bus.on(
        ev,
        () => {
          this._careerDirty = true;
        },
        o,
      );
    }
    for (const ev of [
      'x:levelUp',
      'x:prestige',
      'x:perk',
      'x:codex',
      'x:attachment',
      'x:challenge',
      'x:opComplete',
      'x:waveEventDone',
      'x:seasonTier',
      'x:bounty',
      'x:loginDay',
      'x:mastery',
      'x:cosmeticEquip',
      'x:photo',
      'x:radio',
      'x:baseBuild',
      'x:craft',
      'x:salvage',
      'x:mutatorRun',
      'x:sortieDone',
      'x:expeditionDone',
      'x:expeditionHire',
    ]) {
      bus.on(
        ev,
        () => {
          this._metaDirty = true;
        },
        o,
      );
    }
    bus.on(
      EVENTS.TICK,
      (e) => {
        this._careerT -= e.dt;
        if (this._careerT > 0) return;
        this._careerT = 0.25;
        if (this._careerDirty) this.checkCareer();
        if (this._metaDirty) this.checkMeta();
        if (e.state === 'playing') this.checkRun('tick', e);
      },
      o,
    );
    bus.on(
      EVENTS.MENU,
      () => {
        this.checkCareer();
        this.checkMeta();
      },
      o,
    );
    bus.on(
      EVENTS.GAME_OVER,
      (e) => {
        this.checkCareer();
        this.checkMeta();
        e.extra = e.extra || [];
        if (this.unlockedThisRun.length) {
          e.extra.push({ label: 'Новых достижений', value: `${this.unlockedThisRun.length}`, accent: true });
        }
      },
      { owner: 'achievements', prio: 4 },
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.achievements = achievements;
}
