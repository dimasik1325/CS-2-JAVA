// ============================================================
// ARENA STRIKE — analytics: run history, damage log, charts
// ============================================================
import { STORAGE_KEYS } from './config.js';

// ------------------------------------------------------------
// Rolling damage / event log for the current run
// ------------------------------------------------------------
export class CombatLog {
  constructor(max = 300) {
    this.max = max;
    this.entries = [];
    this.counters = {
      shotsFired: 0,
      shotsHit: 0,
      shotsHead: 0,
      shotsKilled: 0,
      damageDealt: 0,
      damageTaken: 0,
      healingReceived: 0,
      bulletsDodged: 0,
      barrelsExploded: 0,
      cratesBroken: 0,
      powerupsTaken: 0,
      medkitsTaken: 0,
      ammoTaken: 0,
      grenadesThrown: 0,
      grenadesKilled: 0,
      meleeSwings: 0,
      meleeHits: 0,
      dashesUsed: 0,
      slidesUsed: 0,
      jumpsUsed: 0,
      wallTime: 0,
      timeInCombat: 0,
      timeAds: 0,
      timeSprint: 0,
      timeAir: 0,
      distanceWalked: 0,
      distanceSprinted: 0,
      longestKillstreak: 0,
      currentKillstreak: 0,
      bossDamage: 0,
      eliteDamage: 0,
      crits: 0,
      missed: 0,
      penetrated: 0,
    };
    this.timeline = []; // {t, event, data}
    this.dpsWindow = []; // {t, dmg} last 5s
    this.peakDps = 0;
    this.damageByWeapon = {};
    this.damageByPart = { head: 0, body: 0 };
    this.deathsByCause = {};
  }

  log(event, data = {}) {
    const t = performance.now() / 1000;
    this.entries.push({ t, event, ...data });
    if (this.entries.length > this.max) this.entries.shift();
    this.timeline.push({ t, event, ...data });
    if (this.timeline.length > 2000) this.timeline.shift();
  }

  count(key, n = 1) {
    if (key in this.counters) this.counters[key] += n;
  }

  addDamage(amount, { weapon = 'unknown', part = 'body', target = 'grunt', killed = false } = {}) {
    this.counters.damageDealt += amount;
    if (part === 'head') {
      this.counters.shotsHead++;
      this.damageByPart.head += amount;
    } else {
      this.damageByPart.body += amount;
    }
    this.damageByWeapon[weapon] = (this.damageByWeapon[weapon] || 0) + amount;
    if (target === 'boss') this.counters.bossDamage += amount;
    if (String(target).includes('elite')) this.counters.eliteDamage += amount;
    if (killed) this.counters.shotsKilled++;

    const now = performance.now() / 1000;
    this.dpsWindow.push({ t: now, dmg: amount });
    // prune >5s
    while (this.dpsWindow.length && now - this.dpsWindow[0].t > 5) this.dpsWindow.shift();
    const dps = this.dpsWindow.reduce((a, b) => a + b.dmg, 0) / 5;
    if (dps > this.peakDps) this.peakDps = dps;

    this.log('damage', { amount, weapon, part, target, killed });
  }

  addTaken(amount, cause = 'unknown') {
    this.counters.damageTaken += amount;
    this.deathsByCause[cause] = (this.deathsByCause[cause] || 0) + amount;
    this.log('taken', { amount, cause });
  }

  accuracy() {
    const { shotsFired, shotsHit } = this.counters;
    if (!shotsFired) return 0;
    return shotsHit / shotsFired;
  }

  headshotRate() {
    const { shotsHit, shotsHead } = this.counters;
    if (!shotsHit) return 0;
    return shotsHead / shotsHit;
  }

  currentDps() {
    const now = performance.now() / 1000;
    while (this.dpsWindow.length && now - this.dpsWindow[0].t > 5) this.dpsWindow.shift();
    return this.dpsWindow.reduce((a, b) => a + b.dmg, 0) / 5;
  }

  snapshot() {
    return {
      ...this.counters,
      accuracy: Math.round(this.accuracy() * 1000) / 10,
      headshotRate: Math.round(this.headshotRate() * 1000) / 10,
      peakDps: Math.round(this.peakDps),
      currentDps: Math.round(this.currentDps()),
      damageByWeapon: { ...this.damageByWeapon },
      damageByPart: { ...this.damageByPart },
      topWeapon: Object.entries(this.damageByWeapon).sort((a, b) => b[1] - a[1])[0] || null,
      events: this.entries.length,
    };
  }

  reset() {
    this.entries = [];
    this.timeline = [];
    this.dpsWindow = [];
    this.peakDps = 0;
    this.damageByWeapon = {};
    this.damageByPart = { head: 0, body: 0 };
    this.deathsByCause = {};
    for (const k of Object.keys(this.counters)) {
      if (typeof this.counters[k] === 'number') this.counters[k] = 0;
    }
  }
}

// ------------------------------------------------------------
// Persistent run history (last N runs) for charts
// ------------------------------------------------------------
export class RunHistory {
  constructor(limit = 40) {
    this.limit = limit;
    this.runs = [];
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.progress + '_runs');
      if (raw) this.runs = JSON.parse(raw) || [];
    } catch (e) {
      this.runs = [];
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEYS.progress + '_runs', JSON.stringify(this.runs.slice(-this.limit)));
    } catch (e) { /* ignore */ }
  }

  push(run) {
    this.runs.push({
      ...run,
      date: run.date || new Date().toISOString(),
    });
    if (this.runs.length > this.limit) this.runs.shift();
    this.save();
    return this.runs.length;
  }

  // aggregate stats
  totals() {
    const t = {
      runs: this.runs.length,
      totalScore: 0,
      totalKills: 0,
      totalWaves: 0,
      totalHeadshots: 0,
      totalDamage: 0,
      totalDeaths: 0,
      totalWins: 0,
      bestScore: 0,
      bestWave: 0,
      avgScore: 0,
      avgWave: 0,
      avgKills: 0,
      avgAccuracy: 0,
      avgHeadshotPct: 0,
      favoriteMap: null,
      favoriteDifficulty: null,
      playtime: 0,
    };
    if (!this.runs.length) return t;
    const mapCount = {};
    const diffCount = {};
    let accSum = 0;
    let hsSum = 0;
    let accN = 0;
    for (const r of this.runs) {
      t.totalScore += r.score || 0;
      t.totalKills += r.kills || 0;
      t.totalWaves += r.wave || 0;
      t.totalHeadshots += r.headshots || 0;
      t.totalDamage += r.damageDealt || 0;
      t.totalDeaths += r.died ? 1 : 0;
      t.totalWins += r.died ? 0 : 1;
      t.playtime += r.elapsed || 0;
      t.bestScore = Math.max(t.bestScore, r.score || 0);
      t.bestWave = Math.max(t.bestWave, r.wave || 0);
      if (r.accuracy != null) { accSum += r.accuracy; accN++; }
      if (r.headshotPct != null) hsSum += r.headshotPct;
      if (r.map) mapCount[r.map] = (mapCount[r.map] || 0) + 1;
      if (r.difficulty) diffCount[r.difficulty] = (diffCount[r.difficulty] || 0) + 1;
    }
    t.avgScore = Math.round(t.totalScore / t.runs.length);
    t.avgWave = Math.round((t.totalWaves / t.runs.length) * 10) / 10;
    t.avgKills = Math.round((t.totalKills / t.runs.length) * 10) / 10;
    t.avgAccuracy = accN ? Math.round((accSum / accN) * 10) / 10 : 0;
    t.avgHeadshotPct = Math.round((hsSum / t.runs.length) * 10) / 10;
    t.favoriteMap = Object.entries(mapCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    t.favoriteDifficulty = Object.entries(diffCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return t;
  }

  // last N scores for sparkline
  scoreSeries(n = 20) {
    return this.runs.slice(-n).map((r) => r.score || 0);
  }

  waveSeries(n = 20) {
    return this.runs.slice(-n).map((r) => r.wave || 0);
  }

  // streak of runs reaching wave >= X
  waveStreak(minWave) {
    let s = 0;
    for (let i = this.runs.length - 1; i >= 0; i--) {
      if ((this.runs[i].wave || 0) >= minWave) s++;
      else break;
    }
    return s;
  }

  clear() {
    this.runs = [];
    this.save();
  }
}

// ------------------------------------------------------------
// Per-frame performance ring buffer for graphs
// ------------------------------------------------------------
export class FrameSampler {
  constructor(seconds = 30) {
    this.seconds = seconds;
    this.samples = []; // {t, fps, ms, enemies, particles, drawCalls}
    this.max = seconds * 4; // 4 Hz sampling
  }

  sample(data) {
    this.samples.push({ t: performance.now() / 1000, ...data });
    while (this.samples.length > this.max) this.samples.shift();
  }

  series(key) {
    return this.samples.map((s) => s[key] || 0);
  }

  stats(key) {
    const vals = this.series(key);
    if (!vals.length) return { min: 0, max: 0, avg: 0 };
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { min: Math.round(min), max: Math.round(max), avg: Math.round(avg * 10) / 10 };
  }
}

// ------------------------------------------------------------
// Score breakdown for end screen
// ------------------------------------------------------------
export function scoreBreakdown(session, log) {
  const s = session.score;
  const c = log ? log.counters : {};
  return [
    { label: 'Убийства', value: s.kills * 100, detail: `${s.kills} × 100` },
    { label: 'Бонусы за голову', value: Math.round(s.damageDealt * 0.02), detail: '2% от урона' },
    { label: 'Урон', value: Math.round(s.damageDealt * 0.15), detail: `${Math.round(s.damageDealt)} урона` },
    { label: 'Комбо-множитель', value: Math.round(s.bestCombo * 50), detail: `x${s.bestCombo} лучшее` },
    { label: 'Мульти-киллы', value: s.bestMultikill * 75, detail: `x${s.bestMultikill}` },
    { label: 'Волны', value: session.wave * 200, detail: `${session.wave} волн` },
    { label: 'Без урона (волны)', value: c.noDamageWaves ? c.noDamageWaves * 500 : 0, detail: '500 за волну' },
    { label: 'Хедшоты', value: s.headshots * 40, detail: `${s.headshots} × 40` },
    { label: 'Точность', value: log ? Math.round(log.accuracy() * 500) : 0, detail: log ? `${(log.accuracy() * 100).toFixed(1)}%` : '' },
  ];
}

// ------------------------------------------------------------
// Share card text
// ------------------------------------------------------------
export function buildShareText(run, history) {
  const t = history.totals();
  const lines = [
    `🎮 ARENA STRIKE`,
    `Счёт: ${run.score} · Волна: ${run.wave} · Киллы: ${run.kills}`,
    `Хедшоты: ${run.headshots} · Точность: ${run.accuracy ?? '—'}%`,
    `Сложность: ${run.difficulty} · Карта: ${run.map}`,
    `За всё время: ${t.runs} партий · Рекорд ${t.bestScore}`,
  ];
  return lines.join('\n');
}

// ------------------------------------------------------------
// Milestone detector — fires once per threshold per run
// ------------------------------------------------------------
export class Milestones {
  constructor() {
    this.fired = new Set();
    this.defs = [
      { id: 'm10', test: (s) => s.kills >= 10, text: '10 убийств!', icon: '🔟' },
      { id: 'm25', test: (s) => s.kills >= 25, text: '25 убийств!', icon: '⚔️' },
      { id: 'm50', test: (s) => s.kills >= 50, text: '50 убийств!', icon: '💀' },
      { id: 'm100', test: (s) => s.kills >= 100, text: '100 УБИЙСТВ!', icon: '🔥' },
      { id: 'w3', test: (s) => s.wave >= 3, text: 'Волна 3', icon: '🌊' },
      { id: 'w5', test: (s) => s.wave >= 5, text: 'Волна 5', icon: '🌊' },
      { id: 'w10', test: (s) => s.wave >= 10, text: 'ДЕСЯТАЯ ВОЛНА!', icon: '🏯' },
      { id: 'w15', test: (s) => s.wave >= 15, text: 'Волна 15', icon: '🏯' },
      { id: 'w20', test: (s) => s.wave >= 20, text: 'ДВАДЦАТАЯ ВОЛНА!', icon: '🏔️' },
      { id: 's5k', test: (s) => s.score >= 5000, text: '5 000 очков', icon: '💰' },
      { id: 's10k', test: (s) => s.score >= 10000, text: '10 000 очков!', icon: '💰' },
      { id: 's25k', test: (s) => s.score >= 25000, text: '25 000 очков!', icon: '🏆' },
      { id: 's50k', test: (s) => s.score >= 50000, text: '50 000 ОЧКОВ!', icon: '👑' },
      { id: 'hs10', test: (s) => s.headshots >= 10, text: '10 хедшотов', icon: '🎯' },
      { id: 'hs25', test: (s) => s.headshots >= 25, text: '25 хедшотов!', icon: '🎯' },
      { id: 'combo10', test: (s) => s.bestCombo >= 10, text: 'Комбо x10!', icon: '🔥' },
      { id: 'combo20', test: (s) => s.bestCombo >= 20, text: 'КОМБО x20!', icon: '🔥' },
      { id: 'mk4', test: (s) => s.bestMultikill >= 4, text: 'QUAD KILL!', icon: '✖️' },
      { id: 'lvl5', test: (s) => s.level >= 5, text: 'Уровень 5', icon: '⭐' },
      { id: 'lvl10', test: (s) => s.level >= 10, text: 'Уровень 10!', icon: '⭐' },
      { id: 'dmg5k', test: (s) => s.damageDealt >= 5000, text: '5 000 урона', icon: '💥' },
      { id: 'dmg10k', test: (s) => s.damageDealt >= 10000, text: '10 000 УРОНА!', icon: '💥' },
    ];
  }

  check(state) {
    const out = [];
    for (const d of this.defs) {
      if (this.fired.has(d.id)) continue;
      try {
        if (d.test(state)) {
          this.fired.add(d.id);
          out.push(d);
        }
      } catch (e) { /* ignore */ }
    }
    return out;
  }

  reset() {
    this.fired.clear();
  }
}

// ------------------------------------------------------------
// Simple HTML/CSS bar chart renderer for stats screens
// ------------------------------------------------------------
export function renderBarChart(container, data, opts = {}) {
  const {
    maxValue = null,
    color = '#4488ff',
    labelWidth = 120,
    barHeight = 18,
    gap = 6,
    format = (v) => String(v),
  } = opts;

  container.innerHTML = '';
  const max = maxValue || Math.max(1, ...data.map((d) => d.value));
  for (const d of data) {
    const row = document.createElement('div');
    row.style.cssText = `display:flex;align-items:center;gap:8px;margin-bottom:${gap}px;`;

    const label = document.createElement('div');
    label.textContent = d.label;
    label.style.cssText = `width:${labelWidth}px;font-size:12px;color:#889;text-align:right;flex-shrink:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;

    const track = document.createElement('div');
    track.style.cssText = `flex:1;height:${barHeight}px;background:rgba(255,255,255,0.06);border-radius:${barHeight / 2}px;overflow:hidden;position:relative;`;

    const fill = document.createElement('div');
    const frac = Math.max(0.02, Math.min(1, d.value / max));
    fill.style.cssText = `height:100%;width:${frac * 100}%;background:${d.color || color};border-radius:${barHeight / 2}px;transition:width .4s;min-width:2px;`;
    track.appendChild(fill);

    const val = document.createElement('div');
    val.textContent = format(d.value);
    val.style.cssText = 'width:64px;font-size:12px;color:#ccd;font-family:monospace;flex-shrink:0;';

    row.append(label, track, val);
    container.appendChild(row);
  }
}

// sparkline as inline SVG
export function sparklineSvg(values, w = 160, h = 40, color = '#44ff88') {
  if (!values.length) return '';
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / Math.max(1, values.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = values[values.length - 1];
  const lx = w;
  const ly = h - ((last - min) / range) * (h - 4) - 2;
  return `
    <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <polyline fill="none" stroke="${color}" stroke-width="2"
        points="${pts.join(' ')}" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${lx - 1}" cy="${ly.toFixed(1)}" r="3" fill="${color}"/>
    </svg>`;
}
