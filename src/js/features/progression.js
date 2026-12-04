// =============================================================================
// Прогрессия: опыт, звания, престиж
// -----------------------------------------------------------------------------
// Опыт начисляется за убийства, выстрелы в голову, пройденные волны, боссов,
// испытания и достижения. 60 уровней званий, после 60-го — престиж (до 10),
// который сбрасывает уровень, но даёт постоянный бонус к опыту и эмблему.
// Каждый уровень даёт очко навыков, ключевые уровни — кредиты и обвесы.
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';

export const MAX_LEVEL = 60;
export const MAX_PRESTIGE = 10;

/** Названия званий (по группам из 5 уровней, с ранговыми номерами I–V). */
export const RANK_GROUPS = [
  { name: 'Рекрут', color: '#9aa3ad', icon: 'user' },
  { name: 'Рядовой', color: '#b9c1cc', icon: 'shield' },
  { name: 'Ефрейтор', color: '#cfd6df', icon: 'shield' },
  { name: 'Младший сержант', color: '#9fd11a', icon: 'medal' },
  { name: 'Сержант', color: '#b5e22a', icon: 'medal' },
  { name: 'Старшина', color: '#c6f432', icon: 'medal' },
  { name: 'Прапорщик', color: '#67c6ff', icon: 'star' },
  { name: 'Лейтенант', color: '#4fb0ff', icon: 'star' },
  { name: 'Капитан', color: '#ffd56b', icon: 'star' },
  { name: 'Майор', color: '#ffb23e', icon: 'crown' },
  { name: 'Полковник', color: '#ff8a3d', icon: 'crown' },
  { name: 'Генерал', color: '#ff4a3d', icon: 'crown' },
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export const roman = (n) => ROMAN[n - 1] || String(n);

/** Опыт, необходимый для перехода С уровня level на level+1. */
export function xpToNext(level) {
  if (level >= MAX_LEVEL) return Infinity;
  // плавный рост: 800 на первом уровне, ~11 000 к 59-му
  return Math.round((800 + level * 120 + level * level * 1.6) / 10) * 10;
}

/** Суммарный опыт для достижения уровня level (с 1-го). */
export function totalXpForLevel(level) {
  let s = 0;
  for (let l = 1; l < Math.min(level, MAX_LEVEL); l++) s += xpToNext(l);
  return s;
}

/** Уровень и прогресс внутри уровня для суммарного опыта. */
export function levelFromXp(xp) {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL) {
    const need = xpToNext(level);
    if (rest < need) break;
    rest -= need;
    level++;
  }
  const need = xpToNext(level);
  return { level, into: rest, need, frac: Number.isFinite(need) ? rest / need : 1 };
}

/** Звание для уровня. */
export function rankFor(level) {
  const lv = Math.max(1, Math.min(MAX_LEVEL, level));
  const gi = Math.min(RANK_GROUPS.length - 1, Math.floor((lv - 1) / 5));
  const g = RANK_GROUPS[gi];
  const sub = ((lv - 1) % 5) + 1;
  return {
    level: lv,
    group: gi,
    name: `${g.name} ${roman(sub)}`,
    short: g.name,
    color: g.color,
    icon: g.icon,
  };
}

/** Бонус к опыту за престиж: +5% за каждый. */
export function prestigeBonus(prestige) {
  return 1 + 0.05 * Math.max(0, Math.min(MAX_PRESTIGE, prestige));
}

/**
 * Награды за уровни. Каждый уровень — 1 очко навыков; на кратных 5 — кредиты;
 * на определённых — открытие обвесов (см. attachments.js UNLOCK_LEVEL).
 */
export function rewardsForLevel(level) {
  const r = { tokens: 1, credits: 0, items: [] };
  if (level % 5 === 0) r.credits = 250 + level * 25;
  if (level % 10 === 0) r.tokens += 1;
  if (level === MAX_LEVEL) r.credits += 5000;
  return r;
}

/** Таблица опыта за события. */
export const XP_TABLE = {
  kill: 10,
  headshot: 6,
  melee: 8,
  explosive: 4,
  fire: 3,
  longShot: 6, // дальше 40 м
  boss: 600,
  overlord: 2500,
  waveBase: 80,
  wavePerN: 18,
  flawlessWave: 120, // волна без урона
  barrel: 5,
  airdrop: 40,
  streak5: 25,
  streak10: 60,
  streak25: 200,
  diffMult: { easy: 0.75, normal: 1, hard: 1.35, nightmare: 1.8 },
};

/** Опыт за убийство с учётом обстоятельств (чистая функция, тестируется). */
export function xpForKill(e, diffKey = 'normal') {
  const base = e.boss
    ? e.overlord
      ? XP_TABLE.overlord
      : XP_TABLE.boss
    : XP_TABLE.kill + (e.score || 0) * 0.05;
  let xp = base;
  if (e.head) xp += XP_TABLE.headshot;
  if (e.melee) xp += XP_TABLE.melee;
  if (e.explosive) xp += XP_TABLE.explosive;
  if (e.fire) xp += XP_TABLE.fire;
  if ((e.distance || 0) > 40) xp += XP_TABLE.longShot;
  return Math.round(xp * (XP_TABLE.diffMult[diffKey] ?? 1));
}

/** Опыт за пройденную волну. */
export function xpForWave(n, flawless, diffKey = 'normal') {
  const xp = XP_TABLE.waveBase + XP_TABLE.wavePerN * n + (flawless ? XP_TABLE.flawlessWave : 0);
  return Math.round(xp * (XP_TABLE.diffMult[diffKey] ?? 1));
}

// -----------------------------------------------------------------------------
// Состояние и начисление
// -----------------------------------------------------------------------------

export const progression = {
  runXp: 0,
  runLevels: 0,
  diffKey: 'normal',
  pending: 0,
  pendingT: 0,
  hudEl: null,
  _waveDamage: 0,
  _lastLevel: 1,

  get data() {
    return profile.data;
  },

  /** Текущий уровень/прогресс. */
  state() {
    const p = profile.data;
    const lv = levelFromXp(p.xp);
    return { ...lv, prestige: p.prestige, rank: rankFor(lv.level), tokens: p.tokens, credits: p.credits };
  },

  /**
   * Начислить опыт. Возвращает фактически начисленное значение.
   * @param {number} amount базовое количество
   * @param {string} reason причина (для всплывающей подписи)
   * @param {{silent?: boolean, raw?: boolean}} [opt]
   */
  grant(amount, reason = '', opt = {}) {
    if (!(amount > 0)) return 0;
    const p = profile.data;
    const mult = opt.raw ? 1 : prestigeBonus(p.prestige) * mods.mul('xpGain', { reason });
    const xp = Math.max(1, Math.round(amount * mult));
    const before = levelFromXp(p.xp).level;
    p.xp += xp;
    this.runXp += xp;
    const after = levelFromXp(p.xp);
    if (after.level > before) {
      for (let l = before + 1; l <= after.level; l++) this.onLevelUp(l);
    }
    p.level = after.level;
    profile.save();
    if (!opt.silent) this.popup(xp, reason);
    bus.emit('x:xp', { xp, reason });
    return xp;
  },

  onLevelUp(level) {
    const p = profile.data;
    const r = rewardsForLevel(level);
    p.tokens += r.tokens;
    p.credits += r.credits;
    this.runLevels++;
    const rk = rankFor(level);
    toast({
      kind: 'xp',
      icon: rk.icon,
      title: `Новое звание: ${rk.name}`,
      text: `Уровень ${level} · +${r.tokens} очк. навыков${r.credits ? ` · +${r.credits} кредитов` : ''}`,
      time: 5200,
    });
    bus.emit('x:levelUp', { level, rank: rk, rewards: r });
  },

  /** Престиж: доступен на максимальном уровне. */
  canPrestige() {
    const p = profile.data;
    return levelFromXp(p.xp).level >= MAX_LEVEL && p.prestige < MAX_PRESTIGE;
  },

  prestige() {
    if (!this.canPrestige()) return false;
    const p = profile.data;
    p.prestige += 1;
    p.xp = 0;
    p.level = 1;
    p.tokens += 3;
    p.credits += 2000;
    profile.save(0);
    toast({
      kind: 'gold',
      icon: 'crown',
      title: `Престиж ${roman(p.prestige)}!`,
      text: '+5% опыта навсегда, +3 очка навыков',
      time: 6000,
    });
    bus.emit('x:prestige', { prestige: p.prestige });
    return true;
  },

  /** Небольшая плашка «+XP» над прицелом (накапливается за 0,6 с). */
  popup(xp, reason) {
    if (typeof document === 'undefined') return;
    this.pending += xp;
    this.pendingReason = reason || this.pendingReason;
    this.pendingT = 0.6;
    if (!this.hudEl || !document.body.contains(this.hudEl)) {
      this.hudEl = document.createElement('div');
      this.hudEl.className = 'fx-xp-pop';
      document.getElementById('hud')?.appendChild(this.hudEl);
    }
    this.hudEl.innerHTML = `<b>+${this.pending} XP</b>${this.pendingReason ? `<span>${this.pendingReason}</span>` : ''}`;
    this.hudEl.classList.remove('show');
    void this.hudEl.offsetWidth;
    this.hudEl.classList.add('show');
  },

  tick(dt) {
    if (this.pendingT > 0) {
      this.pendingT -= dt;
      if (this.pendingT <= 0) {
        this.pending = 0;
        this.pendingReason = '';
      }
    }
    this.updateHudBar();
  },

  /** Тонкая полоса опыта под HUD волны. */
  updateHudBar() {
    if (typeof document === 'undefined') return;
    let bar = document.getElementById('fxXpBar');
    if (!bar) {
      const tl = document.querySelector('.hud-tl');
      if (!tl) return;
      bar = document.createElement('div');
      bar.id = 'fxXpBar';
      bar.className = 'fx-xpbar';
      bar.innerHTML = '<span class="fx-xpbar-lv"></span><div class="fx-xpbar-track"><i></i></div>';
      tl.appendChild(bar);
    }
    const st = this.state();
    const key = `${st.level}|${st.into}`;
    if (bar._k === key) return;
    bar._k = key;
    bar.querySelector('.fx-xpbar-lv').textContent =
      `${st.prestige ? 'P' + st.prestige + ' · ' : ''}УР ${st.level}`;
    bar.querySelector('i').style.width = `${(st.frac * 100).toFixed(1)}%`;
  },

  init() {
    bus.on(
      EVENTS.GAME_START,
      (e) => {
        this.runXp = 0;
        this.runLevels = 0;
        this.diffKey = e.diffKey || 'normal';
        this._waveDamage = 0;
      },
      { owner: 'progression' },
    );

    bus.on(
      EVENTS.KILL,
      (e) => {
        const xp = xpForKill(e, this.diffKey);
        const reason = e.boss
          ? e.overlord
            ? 'Повелитель повержен'
            : 'Босс повержен'
          : e.head
            ? 'В голову'
            : '';
        this.grant(xp, reason);
      },
      { owner: 'progression' },
    );

    bus.on(
      EVENTS.PLAYER_DAMAGED,
      (e) => {
        this._waveDamage += e.amount || 0;
      },
      { owner: 'progression' },
    );

    bus.on(
      EVENTS.WAVE_START,
      () => {
        this._waveDamage = 0;
      },
      { owner: 'progression' },
    );

    bus.on(
      EVENTS.WAVE_END,
      (e) => {
        const flawless = this._waveDamage < 0.5;
        this.grant(
          xpForWave(e.n, flawless, this.diffKey),
          flawless ? `Волна ${e.n} без урона` : `Волна ${e.n} пройдена`,
        );
      },
      { owner: 'progression' },
    );

    bus.on(EVENTS.BARREL, () => this.grant(XP_TABLE.barrel, '', { silent: true }), { owner: 'progression' });

    bus.on(
      'x:streak',
      (e) => {
        if (e.count === 5) this.grant(XP_TABLE.streak5, 'Серия ×5');
        if (e.count === 10) this.grant(XP_TABLE.streak10, 'Серия ×10');
        if (e.count === 25) this.grant(XP_TABLE.streak25, 'Серия ×25');
      },
      { owner: 'progression' },
    );

    bus.on('x:airdrop', () => this.grant(XP_TABLE.airdrop, 'Груз подобран'), { owner: 'progression' });

    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
      },
      { owner: 'progression' },
    );

    bus.on(
      EVENTS.GAME_OVER,
      (e) => {
        e.extra = e.extra || [];
        const st = this.state();
        e.extra.push({ label: 'Получено опыта', value: `+${this.runXp.toLocaleString('ru-RU')} XP` });
        if (this.runLevels)
          e.extra.push({ label: 'Новых уровней', value: `${this.runLevels}`, accent: true });
        e.extra.push({ label: 'Звание', value: `${st.rank.name} (ур. ${st.level})` });
      },
      { owner: 'progression', prio: 5 },
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.progression = progression;
}
