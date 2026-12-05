// ============================================================
// ARENA STRIKE — benchmarks: weapon DPS lab, AI stress tests,
// scene complexity probes, automated scorecards, regression
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Weapon DPS calculator (full reload cycle included)
// ------------------------------------------------------------
export function computeDps(w) {
  if (!w) return 0;
  const mag = w.magSize || 30;
  const rpm = w.rpm || 600;
  const damage = w.damage || 20;
  const hsMult = w.headshotMult || 2;
  const reload = w.reloadTime || 2;
  const shotTime = 60 / rpm;

  const timeToEmpty = mag * shotTime;
  const cycle = timeToEmpty + reload;
  const bodyDps = (mag * damage) / cycle;
  const hsDps = (mag * damage * hsMult) / cycle;
  const burstDps = damage / shotTime; // while firing
  const sustain = bodyDps;

  return {
    body: +bodyDps.toFixed(1),
    head: +hsDps.toFixed(1),
    burst: +burstDps.toFixed(1),
    sustain: +sustain.toFixed(1),
    cycle: +cycle.toFixed(2),
    ttkBody100: +(100 / bodyDps).toFixed(2),
    ttkHead100: +(100 / hsDps).toFixed(2),
    ttkBody150: +(150 / bodyDps).toFixed(2),
    ttkBody200: +(200 / bodyDps).toFixed(2),
  };
}

// ------------------------------------------------------------
// Comparative lab: run all weapons through same target model
// ------------------------------------------------------------
export function weaponLab(weapons) {
  const rows = (weapons || []).map((w) => {
    const d = computeDps(w);
    return {
      id: w.id,
      name: w.name,
      class: w.class,
      ...d,
      rating: d.sustain * (w.accuracy || 1) * (w.mobility || 1) / 100,
    };
  });
  rows.sort((a, b) => b.rating - a.rating);
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

// ------------------------------------------------------------
// TTK chart data for UI (bar chart)
// ------------------------------------------------------------
export function ttkChart(weapons, targetHp = 100) {
  return (weapons || []).map((w) => {
    const d = computeDps(w);
    return {
      id: w.id,
      name: w.name,
      body: d.ttkBody100,
      head: d.ttkHead100,
      targetHp,
    };
  });
}

// ------------------------------------------------------------
// AI stress test: spawn N enemies, measure tick cost
// ------------------------------------------------------------
export class AiStressTest {
  constructor() {
    this.running = false;
    this.waves = [10, 25, 50, 100, 200];
    this.idx = 0;
    this.results = [];
    this.spawnCount = 0;
    this.measureMs = 0;
    this.samples = [];
  }

  start() {
    this.running = true;
    this.idx = 0;
    this.results = [];
    return this.waves[0];
  }

  // call each frame while running with measured AI update ms
  sample(aiMs, entityCount) {
    if (!this.running) return null;
    this.samples.push(aiMs);
    if (this.samples.length < 30) return null;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    const max = Math.max(...this.samples);
    const target = this.waves[this.idx];
    this.results.push({
      entities: entityCount || target,
      avgMs: +avg.toFixed(2),
      maxMs: +max.toFixed(2),
      budgetOk: avg < 4,
    });
    this.samples = [];
    this.idx++;
    if (this.idx >= this.waves.length) {
      this.running = false;
      return { done: true, results: this.results };
    }
    return { spawnNext: this.waves[this.idx] };
  }

  report() {
    return {
      runs: this.results.length,
      passed: this.results.filter((r) => r.budgetOk).length,
      failed: this.results.filter((r) => !r.budgetOk).length,
      results: this.results,
    };
  }
}

// ------------------------------------------------------------
// Scene complexity probe
// ------------------------------------------------------------
export function sceneComplexity(root) {
  const stats = {
    objects: 0,
    meshes: 0,
    vertices: 0,
    triangles: 0,
    materials: new Set(),
    textures: new Set(),
    lights: 0,
    shadows: 0,
    transparent: 0,
    maxDepth: 0,
  };

  const walk = (o, depth) => {
    stats.objects++;
    stats.maxDepth = Math.max(stats.maxDepth, depth);
    if (o.isMesh) {
      stats.meshes++;
      const g = o.geometry;
      if (g) {
        const pos = g.attributes && g.attributes.position;
        if (pos) stats.vertices += pos.count;
        if (g.index) stats.triangles += g.index.count / 3;
        else if (pos) stats.triangles += pos.count / 3;
      }
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          stats.materials.add(m.uuid);
          if (m.transparent) stats.transparent++;
          if (m.map) stats.textures.add(m.map.uuid);
        }
      }
    }
    if (o.isLight) {
      stats.lights++;
      if (o.castShadow) stats.shadows++;
    }
    for (const c of o.children) walk(c, depth + 1);
  };

  walk(root, 0);
  stats.materials = stats.materials.size;
  stats.textures = stats.textures.size;
  stats.vertices = Math.round(stats.vertices);
  stats.triangles = Math.round(stats.triangles);
  return stats;
}

// ------------------------------------------------------------
// Frame budget scorecard
// ------------------------------------------------------------
export function frameScorecard(frameMs, targetMs = 16.6) {
  const fps = 1000 / Math.max(0.001, frameMs);
  let grade = 'F';
  if (frameMs <= targetMs * 0.7) grade = 'S';
  else if (frameMs <= targetMs) grade = 'A';
  else if (frameMs <= targetMs * 1.5) grade = 'B';
  else if (frameMs <= targetMs * 2.5) grade = 'C';
  else if (frameMs <= targetMs * 4) grade = 'D';

  return {
    frameMs: +frameMs.toFixed(2),
    fps: +fps.toFixed(1),
    grade,
    headroom: +((1 - frameMs / targetMs) * 100).toFixed(0),
    pass: frameMs <= targetMs,
  };
}

// ------------------------------------------------------------
// Regression suite: run known measurements, compare
// ------------------------------------------------------------
export class RegressionSuite {
  constructor() {
    this.baselines = new Map(); // key -> expected value
    this.tolerance = 0.15; // 15%
    this.results = [];
  }

  setBaseline(key, value) {
    this.baselines.set(key, value);
  }

  check(key, actual) {
    const base = this.baselines.get(key);
    if (base === undefined) {
      this.results.push({ key, actual, status: 'new', base: null });
      this.baselines.set(key, actual);
      return { status: 'new', actual };
    }
    const drift = base === 0 ? (actual === 0 ? 0 : 1) : (actual - base) / base;
    const status = Math.abs(drift) > this.tolerance ? 'fail' : 'pass';
    this.results.push({
      key,
      base,
      actual,
      drift: +(drift * 100).toFixed(1),
      status,
    });
    return { status, drift, base, actual };
  }

  summary() {
    const fails = this.results.filter((r) => r.status === 'fail');
    return {
      total: this.results.length,
      pass: this.results.filter((r) => r.status === 'pass').length,
      fail: fails.length,
      new: this.results.filter((r) => r.status === 'new').length,
      ok: fails.length === 0,
      fails,
    };
  }

  serialize() {
    return JSON.stringify(Object.fromEntries(this.baselines), null, 2);
  }

  load(json) {
    try {
      const d = typeof json === 'string' ? JSON.parse(json) : json;
      for (const [k, v] of Object.entries(d)) this.baselines.set(k, v);
    } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------
// Auto-benchmark runner (uses requestAnimationFrame timing)
// ------------------------------------------------------------
export class AutoBenchmark {
  constructor() {
    this.samples = [];
    this.maxSamples = 180;
    this.running = false;
    this.label = '';
  }

  start(label = 'bench') {
    this.samples = [];
    this.label = label;
    this.running = true;
  }

  sample(ms) {
    if (!this.running) return null;
    this.samples.push(ms);
    if (this.samples.length < this.maxSamples) return null;
    this.running = false;
    return this.result();
  }

  result() {
    if (!this.samples.length) return null;
    const sorted = this.samples.slice().sort((a, b) => a - b);
    const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const p50 = sorted[(sorted.length * 0.5) | 0];
    const p95 = sorted[(sorted.length * 0.95) | 0];
    const p99 = sorted[Math.min(sorted.length - 1, (sorted.length * 0.99) | 0)];
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const fps = 1000 / avg;
    return {
      label: this.label,
      n: sorted.length,
      avg: +avg.toFixed(2),
      p50: +p50.toFixed(2),
      p95: +p95.toFixed(2),
      p99: +p99.toFixed(2),
      min: +min.toFixed(2),
      max: +max.toFixed(2),
      fps: +fps.toFixed(1),
      score: frameScorecard(avg),
    };
  }
}

// ------------------------------------------------------------
// Memory snapshot (approximate, performance.memory if avail)
// ------------------------------------------------------------
export function memorySnapshot() {
  const perf = performance;
  if (perf && perf.memory) {
    const m = perf.memory;
    return {
      usedMB: +(m.usedJSHeapSize / 1048576).toFixed(1),
      totalMB: +(m.totalJSHeapSize / 1048576).toFixed(1),
      limitMB: +(m.jsHeapSizeLimit / 1048576).toFixed(1),
      pct: +((m.usedJSHeapSize / m.jsHeapSizeLimit) * 100).toFixed(1),
      supported: true,
    };
  }
  return { supported: false, usedMB: 0, totalMB: 0, limitMB: 0, pct: 0 };
}

// ------------------------------------------------------------
// Particle budget test
// ------------------------------------------------------------
export function particleStressCurve() {
  // theoretical particle throughput estimate
  const counts = [500, 1000, 2000, 4000, 8000, 16000];
  return counts.map((n) => {
    // rough cost model: ~0.0008ms per particle CPU + GPU bound
    const cpuMs = n * 0.0008;
    const gpuMs = n * 0.0003;
    const total = cpuMs + gpuMs;
    return {
      particles: n,
      cpuMs: +cpuMs.toFixed(2),
      gpuMs: +gpuMs.toFixed(2),
      totalMs: +total.toFixed(2),
      ok: total < 4,
      grade: frameScorecard(total, 4).grade,
    };
  });
}

// ------------------------------------------------------------
// Network simulation bench (prediction error distribution)
// ------------------------------------------------------------
export function netQualityFromPing(pingMs, jitterMs, lossPct) {
  let score = 100;
  score -= Math.min(50, pingMs * 0.4);
  score -= Math.min(20, jitterMs * 0.5);
  score -= Math.min(30, lossPct * 3);
  score = Math.max(0, Math.round(score));
  let grade = 'F';
  if (score >= 90) grade = 'S';
  else if (score >= 75) grade = 'A';
  else if (score >= 60) grade = 'B';
  else if (score >= 40) grade = 'C';
  else if (score >= 20) grade = 'D';
  return { score, grade, pingMs, jitterMs, lossPct };
}

// ------------------------------------------------------------
// Export scorecard as share text
// ------------------------------------------------------------
export function shareBenchmark(results) {
  const lines = ['ARENA STRIKE — Бенчмарк'];
  for (const r of results) {
    if (r.avg !== undefined) {
      lines.push(`${r.label}: ${r.avg}ms (p95 ${r.p95}) ≈ ${r.fps} FPS [${r.score.grade}]`);
    } else if (r.frameMs !== undefined) {
      lines.push(`${r.key || 'frame'}: ${r.frameMs}ms [${r.grade}]`);
    }
  }
  return lines.join('\n');
}
