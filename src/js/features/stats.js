// =============================================================================
// Статистика: текущий забег и карьера
// -----------------------------------------------------------------------------
// Единственный модуль, который пишет в profile.career. Остальные системы
// (достижения, испытания, профиль) только читают отсюда.
// Состояние забега `run` — общий объект для проверок условий достижений и
// испытаний внутри одного забега.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';

const HISTORY_MAX = 30;

/** Создать пустое состояние забега. */
export function newRun(diffKey = 'normal', mode = 'survival', map = '') {
  return {
    active: false,
    diffKey,
    mode,
    map,
    startedAt: Date.now(),
    time: 0,
    wave: 0,
    kills: 0,
    headshots: 0,
    shots: 0,
    hits: 0,
    money: 0,
    damageTaken: 0,
    medkits: 0,
    grenades: 0,
    pickups: 0,
    barrels: 0,
    waveKills: 0,
    waveDamage: 0,
    waveStart: 0,
    flawlessChain: 0,
    streak: 0,
    bestStreak: 0,
    waveStreakIntact: true,
    bossAlive: 0,
    bossSeen: false,
    hp: 100,
    catsUsed: new Set(),
    weaponsUsed: new Set(),
    zombiesKilled: {},
    burst: [], // времена последних убийств (для мульти-убийств)
    burstMax: 0,
    meleeKills: 0,
    explosiveKills: 0,
    fireKills: 0,
    longestShot: 0,
  };
}

export const stats = {
  run: newRun(),

  get career() {
    return profile.data.career;
  },

  /** Увеличить счётчик карьеры по пути 'byWeapon.ak47.kills'. */
  bump(path, by = 1) {
    const keys = path.split('.');
    let cur = profile.data.career;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {};
      cur = cur[k];
    }
    const last = keys[keys.length - 1];
    cur[last] = (cur[last] || 0) + by;
    return cur[last];
  },

  /** Записать максимум. */
  max(path, value) {
    const keys = path.split('.');
    let cur = profile.data.career;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {};
      cur = cur[k];
    }
    const last = keys[keys.length - 1];
    if (!(cur[last] >= value)) cur[last] = value;
    return cur[last];
  },

  weaponStat(id) {
    const bw = profile.data.career.byWeapon;
    if (!bw[id]) bw[id] = { kills: 0, shots: 0, hits: 0, headshots: 0 };
    return bw[id];
  },

  /** Сводка по карьере для профиля. */
  summary() {
    const c = profile.data.career;
    const acc = c.shots ? c.hits / c.shots : 0;
    const hsr = c.kills ? c.headshots / c.kills : 0;
    const kpm = c.timePlayed > 30 ? c.kills / (c.timePlayed / 60) : 0;
    let favWeapon = null;
    let favKills = 0;
    for (const [id, s] of Object.entries(c.byWeapon || {})) {
      if ((s.kills || 0) > favKills) {
        favKills = s.kills;
        favWeapon = id;
      }
    }
    let nemesis = null;
    let nemesisKills = 0;
    for (const [id, k] of Object.entries(c.byZombie || {})) {
      if (k > nemesisKills) {
        nemesisKills = k;
        nemesis = id;
      }
    }
    return { acc, hsr, kpm, favWeapon, favKills, nemesis, nemesisKills };
  },

  /** Обработчики событий (вынесены для тестов). */
  onGameStart(e) {
    const G = typeof window !== 'undefined' ? window.G : null;
    this.run = newRun(e.diffKey || 'normal', e.mode || 'survival', e.map || '');
    this.run.active = true;
    this.run.hp = G?.player?.hp ?? 100;
    this.bump('runs');
    this.bump(`byMode.${this.run.mode}.runs`);
    this.bump(`byMap.${this.run.map || 'unknown'}.runs`);
    this.bump(`byDifficulty.${this.run.diffKey}.runs`);
    profile.save();
  },

  onKill(e) {
    const r = this.run;
    if (!r.active) return;
    r.kills++;
    r.waveKills++;
    r.streak++;
    if (r.streak > r.bestStreak) r.bestStreak = r.streak;
    if (e.head) r.headshots++;
    if (e.melee) r.meleeKills++;
    if (e.explosive) r.explosiveKills++;
    if (e.fire) r.fireKills++;
    if (e.distance > r.longestShot) r.longestShot = e.distance;
    const wid = e.weapon?.id;
    if (wid) r.weaponsUsed.add(wid);
    if (e.weapon?.cat) r.catsUsed.add(e.weapon.cat);
    else if (e.explosive) r.catsUsed.add('explosive');
    r.zombiesKilled[e.type] = (r.zombiesKilled[e.type] || 0) + 1;
    const now = r.time;
    r.burst.push(now);
    while (r.burst.length && now - r.burst[0] > 0.5) r.burst.shift();
    if (r.burst.length > r.burstMax) r.burstMax = r.burst.length;

    // карьера
    this.bump('kills');
    if (e.head) this.bump('headshots');
    if (e.melee) this.bump('meleeKills');
    if (e.explosive) this.bump('explosiveKills');
    if (e.fire) this.bump('fireKills');
    if (e.boss && !e.overlord) this.bump('bossKills');
    if (e.overlord) this.bump('overlordKills');
    if (e.turret) this.bump('turretKills');
    if (e.type) this.bump(`byZombie.${e.type}`);
    if (wid) {
      const ws = this.weaponStat(wid);
      ws.kills++;
      if (e.head) ws.headshots++;
    }
    if (e.weapon?.cat) this.bump(`byCategory.${e.weapon.cat}`);
    this.max('longestStreak', r.streak);
    profile.save();
  },

  onShot(e) {
    const r = this.run;
    if (!r.active) return;
    r.shots++;
    this.bump('shots');
    if (e.weapon?.id) this.weaponStat(e.weapon.id).shots++;
  },

  onHit(e) {
    const r = this.run;
    if (!r.active || e.explosive || e.fire || e.turret) return;
    r.hits++;
    this.bump('hits');
    if (e.weapon?.id && WEAPON_IDS_OK(e.weapon.id)) this.weaponStat(e.weapon.id).hits++;
  },

  onDamaged(e) {
    const r = this.run;
    if (!r.active) return;
    r.damageTaken += e.amount || 0;
    r.waveDamage += e.amount || 0;
    r.hp = e.hp ?? r.hp;
    if ((e.amount || 0) > 0.5) {
      r.streak = 0;
      r.waveStreakIntact = false;
    }
    this.bump('damageTaken', e.amount || 0);
  },

  onWaveStart(e) {
    const r = this.run;
    r.wave = e.n;
    r.waveKills = 0;
    r.waveDamage = 0;
    r.waveStart = r.time;
    r.waveStreakIntact = true;
    if (e.boss) {
      r.bossSeen = false;
      r.bossAlive = 0;
    }
  },

  onWaveEnd(e) {
    const r = this.run;
    if (!r.active) return;
    const G = typeof window !== 'undefined' ? window.G : null;
    r.hp = G?.player?.hp ?? r.hp;
    if (r.waveDamage < 0.5) {
      r.flawlessChain++;
      this.bump('flawlessWaves');
    } else r.flawlessChain = 0;
    this.bump('wavesCleared');
    this.max('bestWave', e.n);
    this.max(`byMode.${r.mode}.bestWave`, e.n);
    this.max(`byMap.${r.map || 'unknown'}.bestWave`, e.n);
    this.max(`byDifficulty.${r.diffKey}.bestWave`, e.n);
    profile.save();
  },

  onTick(e) {
    const r = this.run;
    if (!r.active || e.state !== 'playing') return;
    r.time += e.dt;
    const c = profile.data.career;
    c.timePlayed = (c.timePlayed || 0) + e.dt;
    const G = typeof window !== 'undefined' ? window.G : null;
    if (G) {
      r.hp = G.player?.hp ?? r.hp;
      if (G.boss && !G.boss.dead) {
        r.bossSeen = true;
        r.bossAlive += e.dt;
      }
    }
  },

  onGameOver(e) {
    const r = this.run;
    if (!r.active) return;
    r.active = false;
    const s = e.stats || {};
    this.bump('deaths');
    this.max('bestScore', s.score || 0);
    this.max('bestKills', s.kills || 0);
    this.max(`byMode.${r.mode}.bestScore`, s.score || 0);
    const c = profile.data.career;
    c.history = c.history || [];
    c.history.push({
      t: Date.now(),
      wave: e.wave || r.wave,
      kills: s.kills || r.kills,
      headshots: s.headshots || r.headshots,
      score: s.score || 0,
      time: Math.round(s.time || r.time),
      acc: r.shots ? Math.round((r.hits / r.shots) * 100) : 0,
      diff: r.diffKey,
      mode: r.mode,
      map: r.map,
      money: s.money || r.money,
      streak: r.bestStreak,
    });
    while (c.history.length > HISTORY_MAX) c.history.shift();
    profile.save(0);
    e.extra = e.extra || [];
    if (r.bestStreak >= 5) e.extra.push({ label: 'Лучшая серия', value: `${r.bestStreak}` });
    if (r.longestShot > 1)
      e.extra.push({ label: 'Самый дальний выстрел', value: `${Math.round(r.longestShot)} м` });
  },

  init() {
    const o = { owner: 'stats', prio: 100 }; // раньше остальных: они читают уже обновлённые данные
    bus.on(EVENTS.GAME_START, (e) => this.onGameStart(e), o);
    bus.on(EVENTS.KILL, (e) => this.onKill(e), o);
    bus.on(EVENTS.SHOT, (e) => this.onShot(e), o);
    bus.on(EVENTS.ZOMBIE_HIT, (e) => this.onHit(e), o);
    bus.on(EVENTS.PLAYER_DAMAGED, (e) => this.onDamaged(e), o);
    bus.on(EVENTS.WAVE_START, (e) => this.onWaveStart(e), o);
    bus.on(EVENTS.WAVE_END, (e) => this.onWaveEnd(e), o);
    bus.on(EVENTS.TICK, (e) => this.onTick(e), o);
    bus.on(EVENTS.GAME_OVER, (e) => this.onGameOver(e), { owner: 'stats', prio: 50 });
    bus.on(
      EVENTS.MEDKIT,
      () => {
        this.run.medkits++;
        this.bump('medkits');
      },
      o,
    );
    bus.on(
      EVENTS.GRENADE,
      () => {
        this.run.grenades++;
        this.bump('grenades');
      },
      o,
    );
    bus.on(
      EVENTS.PICKUP,
      () => {
        this.run.pickups++;
        this.bump('pickups');
      },
      o,
    );
    bus.on(
      EVENTS.BARREL,
      () => {
        this.run.barrels++;
        this.bump('barrels');
      },
      o,
    );
    bus.on(
      EVENTS.MONEY,
      (e) => {
        if (!(e.amount > 0)) return;
        this.run.money += e.amount;
        this.bump('money', e.amount);
      },
      o,
    );
    bus.on('x:airdrop', () => this.bump('airdrops'), o);
    bus.on('x:mine', () => this.bump('minesPlaced'), o);
  },
};

// попадания по сущностям без id оружия (бочки, взрывы зомби) не считаем
function WEAPON_IDS_OK(id) {
  return typeof id === 'string' && id.length > 0;
}

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.stats = stats;
}
