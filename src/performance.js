// ============================================================
// ARENA STRIKE — performance: batching, pooling, LOD, culling,
// memory budget, asset streaming, render graph helpers
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Generic object pool
// ------------------------------------------------------------
export class Pool {
  constructor(factory, reset, initial = 0) {
    this.factory = factory;
    this.reset = reset;
    this.free = [];
    this.active = [];
    for (let i = 0; i < initial; i++) this.free.push(factory());
  }

  acquire() {
    const obj = this.free.pop() || this.factory();
    this.active.push(obj);
    return obj;
  }

  release(obj) {
    const i = this.active.indexOf(obj);
    if (i >= 0) {
      this.active.splice(i, 1);
      if (this.reset) this.reset(obj);
      this.free.push(obj);
    }
  }

  releaseAll() {
    while (this.active.length) {
      const obj = this.active.pop();
      if (this.reset) this.reset(obj);
      this.free.push(obj);
    }
  }

  get size() {
    return this.active.length + this.free.length;
  }

  stats() {
    return { active: this.active.length, free: this.free.length, total: this.size };
  }
}

// ------------------------------------------------------------
// Instanced mesh helper for repeated world props
// ------------------------------------------------------------
export class InstancedProp {
  constructor(geometry, material, capacity = 256) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._color = new THREE.Color();
    this.hasColor = material.vertexColors !== true;
  }

  add(pos, rotY = 0, scale = 1, colorHex = null) {
    if (this.mesh.count >= this.capacity) return -1;
    const i = this.mesh.count++;
    this._v.copy(pos);
    this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this._s.setScalar(scale);
    this._m.compose(this._v, this._q, this._s);
    this.mesh.setMatrixAt(i, this._m);
    if (colorHex !== null && this.mesh.instanceColor !== null || colorHex !== null) {
      if (!this.mesh.instanceColor) {
        this.mesh.instanceColor = new THREE.InstancedBufferAttribute(
          new Float32Array(this.capacity * 3).fill(1), 3,
        );
      }
      this._color.setHex(colorHex);
      this.mesh.setColorAt(i, this._color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return i;
  }

  clear() {
    this.mesh.count = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  finalize() {
    this.mesh.count = Math.min(this.mesh.count, this.capacity);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }
}

// ------------------------------------------------------------
// LOD manager: swap detail by camera distance
// ------------------------------------------------------------
export class LodItem {
  constructor(object3d, levels) {
    // levels: [{dist, obj}] sorted asc by dist; last = highest detail
    this.object = object3d;
    this.levels = levels;
    this.current = -1;
    for (const l of levels) l.obj.visible = false;
  }

  update(camPos) {
    const d = this.object.position.distanceTo(camPos);
    let idx = 0;
    for (let i = 0; i < this.levels.length; i++) {
      if (d >= this.levels[i].dist) idx = i;
    }
    if (idx !== this.current) {
      if (this.current >= 0) this.levels[this.current].obj.visible = false;
      this.levels[idx].obj.visible = true;
      this.current = idx;
    }
  }
}

export class LodManager {
  constructor() {
    this.items = [];
  }

  add(object3d, levels) {
    const item = new LodItem(object3d, levels);
    this.items.push(item);
    return item;
  }

  update(camPos) {
    for (const it of this.items) it.update(camPos);
  }

  clear() {
    this.items = [];
  }
}

// ------------------------------------------------------------
// Frustum-based object culling (for logic, not just render)
// ------------------------------------------------------------
export class LogicCuller {
  constructor(camera, margin = 8) {
    this.camera = camera;
    this.margin = margin;
    this.frustum = new THREE.Frustum();
    this._m = new THREE.Matrix4();
    this.sphere = new THREE.Sphere(new THREE.Vector3(), 12);
  }

  refresh() {
    this._m.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(this._m);
  }

  visible(pos, radius = 6) {
    this.sphere.center.copy(pos);
    this.sphere.radius = radius + this.margin;
    return this.frustum.intersectsSphere(this.sphere);
  }
}

// ------------------------------------------------------------
// Render stats / budget
// ------------------------------------------------------------
export class RenderBudget {
  constructor() {
    this.maxLights = 16;
    this.maxShadowLights = 2;
    this.maxParticles = 4000;
    this.maxDecals = 64;
    this.activeLights = 0;
    this.activeParticles = 0;
    this.activeDecals = 0;
    this.triangles = 0;
    this.drawCalls = 0;
    this.frameMs = 0;
    this.history = [];
    this.historyMax = 120;
  }

  beginFrame() {
    this.activeLights = 0;
    this.activeParticles = 0;
    this.activeDecals = 0;
  }

  endFrame(renderer) {
    if (renderer && renderer.info) {
      this.triangles = renderer.info.render.triangles;
      this.drawCalls = renderer.info.render.calls;
    }
    this.history.push({
      t: performance.now(),
      lights: this.activeLights,
      particles: this.activeParticles,
      tris: this.triangles,
      draws: this.drawCalls,
    });
    if (this.history.length > this.historyMax) this.history.shift();
  }

  canAddLight() {
    return this.activeLights < this.maxLights;
  }

  tryLight() {
    if (this.activeLights >= this.maxLights) return false;
    this.activeLights++;
    return true;
  }

  tryParticles(n) {
    if (this.activeParticles + n > this.maxParticles) return false;
    this.activeParticles += n;
    return true;
  }

  avgFps() {
    if (this.history.length < 2) return 0;
    const a = this.history[0].t;
    const b = this.history[this.history.length - 1].t;
    if (b <= a) return 0;
    return (this.history.length - 1) / ((b - a) / 1000);
  }

  report() {
    return {
      lights: `${this.activeLights}/${this.maxLights}`,
      particles: this.activeParticles,
      triangles: this.triangles,
      drawCalls: this.drawCalls,
      fps: this.avgFps().toFixed(0),
    };
  }
}

// ------------------------------------------------------------
// Texture memory tracker (approx)
// ------------------------------------------------------------
export class TextureBudget {
  constructor(maxMB = 512) {
    this.maxMB = maxMB;
    this.items = new Map(); // id -> {w,h,format}
  }

  estimateMB(tex) {
    if (!tex || !tex.image) return 0;
    const w = tex.image.width || 0;
    const h = tex.image.height || 0;
    const bpp = 4; // assume RGBA8
    return (w * h * bpp) / (1024 * 1024);
  }

  track(id, tex) {
    const mb = this.estimateMB(tex);
    this.items.set(id, { mb, w: tex?.image?.width || 0, h: tex?.image?.height || 0 });
    return this.usedMB();
  }

  untrack(id) {
    this.items.delete(id);
    return this.usedMB();
  }

  usedMB() {
    let n = 0;
    for (const v of this.items.values()) n += v.mb;
    return n;
  }

  remainingMB() {
    return Math.max(0, this.maxMB - this.usedMB());
  }

  canAllocate(w, h, bpp = 4) {
    const mb = (w * h * bpp) / (1024 * 1024);
    return this.usedMB() + mb <= this.maxMB;
  }

  report() {
    return {
      used: this.usedMB().toFixed(1),
      max: this.maxMB,
      items: this.items.size,
    };
  }
}

// ------------------------------------------------------------
// Draw-call reducer: merge static world chunks
// ------------------------------------------------------------
export function chunkKey(x, z, size = 16) {
  return `${Math.floor(x / size)}_${Math.floor(z / size)}`;
}

export class StaticMerger {
  constructor() {
    this.chunks = new Map(); // key -> [mesh]
  }

  add(mesh) {
    const pos = mesh.position;
    const k = chunkKey(pos.x, pos.z);
    if (!this.chunks.has(k)) this.chunks.set(k, []);
    this.chunks.get(k).push(mesh);
  }

  // returns list of chunks with >1 mesh (candidates for merge)
  candidates() {
    const out = [];
    for (const [k, list] of this.chunks) {
      if (list.length > 1) out.push({ key: k, count: list.length, meshes: list });
    }
    out.sort((a, b) => b.count - a.count);
    return out;
  }

  stats() {
    let total = 0;
    let chunks = 0;
    for (const list of this.chunks.values()) {
      chunks++;
      total += list.length;
    }
    return { chunks, meshes: total, avgPerChunk: chunks ? (total / chunks).toFixed(1) : 0 };
  }
}

// ------------------------------------------------------------
// Adaptive quality scaler (runtime resolution scale)
// ------------------------------------------------------------
export class AdaptiveScale {
  constructor({ min = 0.5, max = 1.0, targetMs = 16.6 } = {}) {
    this.min = min;
    this.max = max;
    this.targetMs = targetMs;
    this.scale = max;
    this.cooldown = 0;
    this.samples = [];
    this.maxSamples = 30;
  }

  // frameMs = CPU+GPU frame time estimate
  push(frameMs) {
    this.samples.push(frameMs);
    if (this.samples.length > this.maxSamples) this.samples.shift();
    this.cooldown -= 1;
    if (this.cooldown > 0 || this.samples.length < this.maxSamples) return this.scale;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    if (avg > this.targetMs * 1.35 && this.scale > this.min) {
      this.scale = Math.max(this.min, this.scale - 0.05);
      this.cooldown = 30;
      this.samples = [];
      return this.scale;
    }
    if (avg < this.targetMs * 0.7 && this.scale < this.max) {
      this.scale = Math.min(this.max, this.scale + 0.025);
      this.cooldown = 60;
      this.samples = [];
      return this.scale;
    }
    return this.scale;
  }
}

// ------------------------------------------------------------
// GC pressure helper: count live scene objects
// ------------------------------------------------------------
export function countSceneObjects(root) {
  let n = 0;
  let meshes = 0;
  let lights = 0;
  let points = 0;
  let lines = 0;
  root.traverse((o) => {
    n++;
    if (o.isMesh) meshes++;
    else if (o.isLight) lights++;
    else if (o.isPoints) points++;
    else if (o.isLine || o.isLineSegments) lines++;
  });
  return { total: n, meshes, lights, points, lines };
}

// ------------------------------------------------------------
// Geometry cache (share geometries across instances)
// ------------------------------------------------------------
export class GeometryCache {
  constructor() {
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key, factory) {
    if (this.map.has(key)) {
      this.hits++;
      return this.map.get(key);
    }
    this.misses++;
    const g = factory();
    this.map.set(key, g);
    return g;
  }

  disposeAll() {
    for (const g of this.map.values()) {
      if (g && g.dispose) g.dispose();
    }
    this.map.clear();
    this.hits = 0;
    this.misses = 0;
  }

  report() {
    return {
      size: this.map.size,
      hitRate: this.hits + this.misses
        ? ((this.hits / (this.hits + this.misses)) * 100).toFixed(1) + '%'
        : 'n/a',
    };
  }
}

// ------------------------------------------------------------
// Shadow map budget: pick which lights cast shadows
// ------------------------------------------------------------
export class ShadowBudget {
  constructor(max = 2) {
    this.max = max;
    this.lights = [];
  }

  register(light, priority = 0) {
    this.lights.push({ light, priority, requested: false });
    this._apply();
  }

  unregister(light) {
    this.lights = this.lights.filter((l) => l.light !== light);
    this._apply();
  }

  setMax(n) {
    this.max = n;
    this._apply();
  }

  _apply() {
    const sorted = this.lights.slice().sort((a, b) => b.priority - a.priority);
    sorted.forEach((l, i) => {
      const on = i < this.max;
      if (l.light.castShadow !== on) {
        l.light.castShadow = on;
        if (on && l.light.shadow) {
          l.light.shadow.needsUpdate = true;
        }
      }
    });
  }

  activeCount() {
    return this.lights.filter((l) => l.light.castShadow).length;
  }
}

// ------------------------------------------------------------
// Async task queue with frame slicing (avoid hitches)
// ------------------------------------------------------------
export class FrameSlicer {
  constructor(budgetMs = 4) {
    this.tasks = [];
    this.budgetMs = budgetMs;
    this.running = false;
  }

  push(fn) {
    return new Promise((resolve, reject) => {
      this.tasks.push({ fn, resolve, reject });
      if (!this.running) this._pump();
    });
  }

  _pump() {
    this.running = true;
    const tick = () => {
      const start = performance.now();
      while (this.tasks.length && performance.now() - start < this.budgetMs) {
        const t = this.tasks.shift();
        try {
          t.resolve(t.fn());
        } catch (e) {
          t.reject(e);
        }
      }
      if (this.tasks.length) {
        requestAnimationFrame(tick);
      } else {
        this.running = false;
      }
    };
    requestAnimationFrame(tick);
  }

  get pending() {
    return this.tasks.length;
  }
}

// ------------------------------------------------------------
// Main loop timer breakdown
// ------------------------------------------------------------
export class FrameTimer {
  constructor() {
    this.marks = new Map();
    this.lastStart = 0;
    this.current = null;
  }

  begin(name) {
    this.current = name;
    this.marks.set(name, { start: performance.now(), end: 0, duration: 0 });
  }

  end(name = this.current) {
    const m = this.marks.get(name);
    if (m) {
      m.end = performance.now();
      m.duration = m.end - m.start;
    }
    this.current = null;
    return m ? m.duration : 0;
  }

  duration(name) {
    const m = this.marks.get(name);
    return m ? m.duration : 0;
  }

  summary() {
    const out = {};
    for (const [k, v] of this.marks) out[k] = +v.duration.toFixed(2);
    return out;
  }
}
