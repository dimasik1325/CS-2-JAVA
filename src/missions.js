// ============================================================
// ARENA STRIKE — missions / objectives / challenges
// Feature extension: daily-style challenges, side objectives
// ============================================================
import { play } from './audio.js';

// ------------------------------------------------------------
// Mission definitions
// ------------------------------------------------------------
export const MISSION_TYPES = {
  kill_count: { id: 'kill_count', name: 'Убийства', icon: '💀' },
  headshot_count: { id: 'headshot_count', name: 'Хедшоты', icon: '🎯' },
  wave_reach: { id: 'wave_reach', name: 'Дойти до волны', icon: '🌊' },
  no_damage_wave: { id: 'no_damage_wave', name: 'Волна без урона', icon: '🛡️' },
  melee_kills: { id: 'melee_kills', name: 'Убийства ножом', icon: '🗡️' },
  grenade_kills: { id: 'grenade_kills', name: 'Убийства гранатой', icon: '💣' },
  combo_reach: { id: 'combo_reach', name: 'Комбо xN', icon: '🔥' },
  score_reach: { id: 'score_reach', name: 'Набрать очки', icon: '💰' },
  kill_streak: { id: 'kill_streak', name: 'Серия убийств', icon: '⚡' },
  survive_time: { id: 'survive_time', name: 'Продержаться', icon: '⏱️' },
  boss_kill: { id: 'boss_kill', name: 'Убить босса', icon: '👑' },
  powerup_collect: { id: 'powerup_collect', name: 'Собрать бонусы', icon: '✨' },
  weapon_kill: { id: 'weapon_kill', name: 'Убийства оружием', icon: '🔫' },
  multi_kill: { id: 'multi_kill', name: 'Мульти-килл', icon: '✖️' },
  damage_dealt: { id: 'damage_dealt', name: 'Нанести урона', icon: '💥' },
  distance_run: { id: 'distance_run', name: 'Пробежка', icon: '🏃' },
  slide_kills: { id: 'slide_kills', name: 'Убийства в скольжении', icon: '🛝' },
  air_kills: { id: 'air_kills', name: 'Убийства в прыжке', icon: '🕊️' },
  dash_kills: { id: 'dash_kills', name: 'Убийства после рывка', icon: '💨' },
  sniper_kills: { id: 'sniper_kills', name: 'Снайперские убийства', icon: '🔭' },
};

// ------------------------------------------------------------
// Mission pool generator (deterministic per day seed)
// ------------------------------------------------------------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function daySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return y * 10000 + m * 100 + d;
}

const MISSION_TEMPLATES = [
  { type: 'kill_count', targets: [15, 25, 40, 60], xp: [80, 120, 180, 250], score: [200, 350, 500, 800] },
  { type: 'headshot_count', targets: [5, 10, 15], xp: [100, 160, 240], score: [250, 400, 650] },
  { type: 'wave_reach', targets: [3, 5, 8, 10], xp: [90, 140, 200, 300], score: [200, 350, 550, 900] },
  { type: 'no_damage_wave', targets: [1, 2], xp: [150, 280], score: [400, 750] },
  { type: 'melee_kills', targets: [3, 5, 8], xp: [120, 180, 260], score: [300, 450, 700] },
  { type: 'grenade_kills', targets: [2, 4, 6], xp: [110, 170, 240], score: [280, 420, 650] },
  { type: 'combo_reach', targets: [8, 12, 16], xp: [100, 160, 230], score: [250, 400, 600] },
  { type: 'score_reach', targets: [5000, 10000, 20000], xp: [120, 200, 320], score: [300, 500, 900] },
  { type: 'boss_kill', targets: [1, 2], xp: [250, 450], score: [700, 1200] },
  { type: 'powerup_collect', targets: [3, 5, 8], xp: [80, 130, 190], score: [200, 320, 500] },
  { type: 'multi_kill', targets: [3, 4, 5], xp: [140, 200, 300], score: [350, 550, 850] },
  { type: 'damage_dealt', targets: [2000, 4000, 8000], xp: [100, 160, 260], score: [250, 420, 700] },
  { type: 'distance_run', targets: [400, 800, 1500], xp: [70, 110, 170], score: [180, 300, 480] },
  { type: 'sniper_kills', targets: [4, 7, 10], xp: [130, 190, 270], score: [320, 480, 720] },
  { type: 'weapon_kill', targets: [10, 20], weapon: 'shotgun', xp: [110, 180], score: [280, 460] },
  { type: 'survive_time', targets: [60, 120, 180], xp: [90, 150, 220], score: [220, 380, 580] },
];

export class MissionSystem {
  constructor() {
    this.seed = daySeed();
    this.missions = [];
    this.progress = {}; // id -> current value
    this.completed = new Set();
    this.claimed = new Set();
    this.history = []; // past day completions
    this.streak = 0;
    this.lastDay = null;
    this.roll();
  }

  roll() {
    const rng = mulberry32(this.seed);
    this.missions = [];
    this.progress = {};
    const pool = [...MISSION_TEMPLATES];
    // pick 4 unique types
    for (let i = 0; i < 4 && pool.length; i++) {
      const idx = (rng() * pool.length) | 0;
      const tpl = pool.splice(idx, 1)[0];
      const ti = (rng() * tpl.targets.length) | 0;
      const id = `${tpl.type}_${i}`;
      const typeDef = MISSION_TYPES[tpl.type];
      this.missions.push({
        id,
        type: tpl.type,
        name: typeDef.name,
        icon: typeDef.icon,
        target: tpl.targets[ti],
        xp: tpl.xp[ti],
        score: tpl.score[ti],
        weapon: tpl.weapon || null,
        progress: 0,
        done: false,
        claimed: false,
      });
      this.progress[id] = 0;
    }
  }

  // call on run events
  notify(event, value = 1, meta = {}) {
    const results = [];
    for (const m of this.missions) {
      if (m.done) continue;
      let inc = 0;
      switch (m.type) {
        case 'kill_count':
          if (event === 'kill') inc = value;
          break;
        case 'headshot_count':
          if (event === 'kill' && meta.headshot) inc = value;
          break;
        case 'wave_reach':
          if (event === 'wave') {
            m.progress = Math.max(m.progress, value);
            if (m.progress >= m.target) {
              m.done = true;
              results.push(m);
            }
            continue;
          }
          break;
        case 'no_damage_wave':
          if (event === 'wave_clean') inc = value;
          break;
        case 'melee_kills':
          if (event === 'kill' && meta.weapon === 'melee') inc = value;
          break;
        case 'grenade_kills':
          if (event === 'kill' && meta.weapon === 'grenade') inc = value;
          break;
        case 'combo_reach':
          if (event === 'combo') {
            m.progress = Math.max(m.progress, value);
            if (m.progress >= m.target) {
              m.done = true;
              results.push(m);
            }
            continue;
          }
          break;
        case 'score_reach':
          if (event === 'score') {
            m.progress = Math.max(m.progress, value);
            if (m.progress >= m.target) {
              m.done = true;
              results.push(m);
            }
            continue;
          }
          break;
        case 'boss_kill':
          if (event === 'boss_kill') inc = value;
          break;
        case 'powerup_collect':
          if (event === 'powerup') inc = value;
          break;
        case 'multi_kill':
          if (event === 'multikill') {
            m.progress = Math.max(m.progress, value);
            if (m.progress >= m.target) {
              m.done = true;
              results.push(m);
            }
            continue;
          }
          break;
        case 'damage_dealt':
          if (event === 'damage') inc = value;
          break;
        case 'distance_run':
          if (event === 'distance') inc = value;
          break;
        case 'sniper_kills':
          if (event === 'kill' && meta.weapon === 'sniper') inc = value;
          break;
        case 'weapon_kill':
          if (event === 'kill' && meta.weapon === m.weapon) inc = value;
          break;
        case 'survive_time':
          if (event === 'time') inc = value;
          break;
        default:
          break;
      }
      if (inc > 0) {
        m.progress = Math.min(m.target, m.progress + inc);
        this.progress[m.id] = m.progress;
        if (m.progress >= m.target) {
          m.done = true;
          results.push(m);
        }
      }
    }
    return results; // newly completed — caller shows toast
  }

  claim(id) {
    const m = this.missions.find((x) => x.id === id);
    if (!m || !m.done || m.claimed) return null;
    m.claimed = true;
    this.claimed.add(id);
    return { xp: m.xp, score: m.score, mission: m };
  }

  allClaimed() {
    return this.missions.every((m) => m.claimed);
  }

  serialize() {
    return {
      seed: this.seed,
      missions: this.missions,
      streak: this.streak,
      lastDay: this.lastDay,
      history: this.history.slice(-30),
    };
  }

  deserialize(d) {
    if (!d) return;
    if (d.seed === daySeed() && Array.isArray(d.missions) && d.missions.length) {
      this.seed = d.seed;
      this.missions = d.missions;
      this.streak = d.streak || 0;
      this.lastDay = d.lastDay;
      this.history = d.history || [];
    } else if (d.lastDay !== daySeed()) {
      // new day — keep streak
      const prev = d.lastDay;
      const yesterday = new Date(Date.now() - 86400000);
      const ySeed = daySeed(yesterday);
      this.streak = (prev === ySeed && d.streak) ? (d.streak || 0) + 1 : 1;
      this.lastDay = daySeed();
      this.seed = daySeed();
      this.roll();
    }
  }
}

// ------------------------------------------------------------
// In-run side objectives (optional bonus per wave)
// ------------------------------------------------------------
export class WaveObjectives {
  constructor() {
    this.current = null;
    this.wave = 0;
  }

  rollForWave(wave, rng = Math.random) {
    this.wave = wave;
    const pool = [
      { id: 'clean', name: 'Отбить волну без урона', reward: 400, xp: 80 },
      { id: 'melee', name: 'Убить 2 врагов ножом', reward: 350, xp: 70, target: 2, counter: 0 },
      { id: 'head', name: '5 хедшотов', reward: 300, xp: 65, target: 5, counter: 0 },
      { id: 'combo', name: 'Комбо x10', reward: 450, xp: 90, target: 10, counter: 0 },
      { id: 'nobody', name: 'Не использовать аптечки', reward: 250, xp: 55 },
      { id: 'rush', name: 'Закончить за 45 сек', reward: 500, xp: 100, timeLimit: 45 },
      { id: 'shotgun', name: '5 убийств из дробовика', reward: 380, xp: 75, target: 5, counter: 0, weapon: 'shotgun' },
      { id: 'power', name: 'Собрать 2 бонуса', reward: 280, xp: 60, target: 2, counter: 0 },
    ];
    // scale: harder waves get better rewards
    const picks = [];
    const used = new Set();
    while (picks.length < 2 && used.size < pool.length) {
      const i = (rng() * pool.length) | 0;
      if (used.has(i)) continue;
      used.add(i);
      const o = { ...pool[i], progress: 0, done: false, failed: false };
      o.reward = Math.round(o.reward * (1 + wave * 0.08));
      o.xp = Math.round(o.xp * (1 + wave * 0.06));
      picks.push(o);
    }
    this.current = picks;
    return picks;
  }

  notify(event, value = 1, meta = {}) {
    if (!this.current) return [];
    const finished = [];
    for (const o of this.current) {
      if (o.done || o.failed) continue;
      switch (o.id) {
        case 'clean':
          if (event === 'damage_taken') o.failed = true;
          if (event === 'wave_clean') { o.done = true; finished.push(o); }
          break;
        case 'melee':
          if (event === 'kill' && meta.weapon === 'melee') {
            o.counter += value;
            o.progress = o.counter;
            if (o.counter >= o.target) { o.done = true; finished.push(o); }
          }
          break;
        case 'head':
          if (event === 'kill' && meta.headshot) {
            o.counter += value;
            o.progress = o.counter;
            if (o.counter >= o.target) { o.done = true; finished.push(o); }
          }
          break;
        case 'combo':
          if (event === 'combo') {
            o.progress = Math.max(o.progress, value);
            if (o.progress >= o.target) { o.done = true; finished.push(o); }
          }
          break;
        case 'nobody':
          if (event === 'medkit') o.failed = true;
          if (event === 'wave_clean') { o.done = true; finished.push(o); }
          break;
        case 'rush':
          if (event === 'time') {
            o.progress = value;
            if (value > o.timeLimit) o.failed = true;
          }
          if (event === 'wave_clean') {
            if (!o.failed) { o.done = true; finished.push(o); }
          }
          break;
        case 'shotgun':
          if (event === 'kill' && meta.weapon === 'shotgun') {
            o.counter += value;
            o.progress = o.counter;
            if (o.counter >= o.target) { o.done = true; finished.push(o); }
          }
          break;
        case 'power':
          if (event === 'powerup') {
            o.counter += value;
            o.progress = o.counter;
            if (o.counter >= o.target) { o.done = true; finished.push(o); }
          }
          break;
        default:
          break;
      }
    }
    return finished;
  }

  settle() {
    // at wave end: return rewards for done, clear failed
    if (!this.current) return { xp: 0, score: 0, details: [] };
    let xp = 0;
    let score = 0;
    const details = [];
    for (const o of this.current) {
      if (o.done) {
        xp += o.xp;
        score += o.reward;
        details.push({ ...o, success: true });
      } else {
        details.push({ ...o, success: false });
      }
    }
    this.current = null;
    return { xp, score, details };
  }

  isDone() {
    return !this.current || this.current.every((o) => o.done || o.failed);
  }
}

// ------------------------------------------------------------
// Career challenges (permanent, cross-run)
// ------------------------------------------------------------
export const CAREER_CHALLENGES = [
  { id: 'c_kills_100', name: '100 убийств', stat: 'kills', target: 100, xp: 500, score: 1500 },
  { id: 'c_kills_500', name: '500 убийств', stat: 'kills', target: 500, xp: 1200, score: 3500 },
  { id: 'c_kills_1000', name: '1000 убийств', stat: 'kills', target: 1000, xp: 2500, score: 7000 },
  { id: 'c_hs_100', name: '100 хедшотов', stat: 'headshots', target: 100, xp: 800, score: 2200 },
  { id: 'c_wave_10', name: 'Волна 10', stat: 'bestWave', target: 10, xp: 1000, score: 3000 },
  { id: 'c_wave_20', name: 'Волна 20', stat: 'bestWave', target: 20, xp: 2200, score: 6000 },
  { id: 'c_games_10', name: '10 партий', stat: 'gamesPlayed', target: 10, xp: 400, score: 1000 },
  { id: 'c_games_50', name: '50 партий', stat: 'gamesPlayed', target: 50, xp: 1500, score: 4000 },
  { id: 'c_score_25k', name: '25 000 за партию', stat: 'bestScore', target: 25000, xp: 1400, score: 4000 },
  { id: 'c_score_100k', name: '100 000 за партию', stat: 'bestScore', target: 100000, xp: 4000, score: 12000 },
  { id: 'c_deaths_1', name: 'Первая смерть', stat: 'deaths', target: 1, xp: 50, score: 100 },
  { id: 'c_deaths_20', name: '20 смертей', stat: 'deaths', target: 20, xp: 600, score: 1500 },
];

export class CareerSystem {
  constructor() {
    this.claimed = new Set();
  }

  evaluate(stats) {
    const ready = [];
    for (const c of CAREER_CHALLENGES) {
      if (this.claimed.has(c.id)) continue;
      const val = stats[c.stat] || 0;
      if (val >= c.target) ready.push(c);
    }
    return ready;
  }

  claim(id) {
    const c = CAREER_CHALLENGES.find((x) => x.id === id);
    if (!c || this.claimed.has(id)) return null;
    this.claimed.add(id);
    return c;
  }

  serialize() { return [...this.claimed]; }
  deserialize(arr) { if (Array.isArray(arr)) this.claimed = new Set(arr); }
}

// ------------------------------------------------------------
// Score events feed (for HUD ticker)
// ------------------------------------------------------------
export class EventFeed {
  constructor() {
    this.items = [];
  }

  push(text, color = '#dde', ttl = 4) {
    this.items.unshift({ text, color, t: ttl, born: performance.now() });
    if (this.items.length > 8) this.items.pop();
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      this.items[i].t -= dt;
      if (this.items[i].t <= 0) this.items.splice(i, 1);
    }
  }

  recent(count = 4) {
    return this.items.slice(0, count);
  }
}

// ------------------------------------------------------------
// Run summary builder for death screen / share
// ------------------------------------------------------------
export function buildRunSummary(session, player, enemiesKilled) {
  const s = session.score;
  const p = session.progression;
  return {
    score: s.score,
    wave: session.wave,
    kills: s.kills,
    headshots: s.headshots,
    bestMultikill: s.bestMultikill,
    bestCombo: s.bestCombo,
    damageDealt: Math.round(s.damageDealt),
    damageTaken: Math.round(s.damageTaken),
    distance: Math.round(player.stats.distance),
    jumps: player.stats.jumps,
    slides: player.stats.slides,
    dashes: player.stats.dashes,
    level: p.level,
    xp: p.xp,
    difficulty: session.difficulty,
    map: session.mapId,
    elapsed: Math.round(session.elapsed),
    perks: [...session.perkShop.owned],
    weaponsUnlocked: p.unlockedWeapons.size,
    date: new Date().toISOString(),
  };
}

// pretty text for clipboard share
export function summaryToText(sum) {
  const lines = [
    `ARENA STRIKE — ${sum.score} очков`,
    `Волна ${sum.wave} · Убийств ${sum.kills} · Хедшотов ${sum.headshots}`,
    `Лучшее комбо x${sum.bestCombo} · Мульти-килл x${sum.bestMultikill}`,
    `Урон ${sum.damageDealt} · Пробежка ${sum.distance}м`,
    `Уровень ${sum.level} · Сложность ${sum.difficulty}`,
    `Перки: ${sum.perks.join(', ') || '—'}`,
  ];
  return lines.join('\n');
}
