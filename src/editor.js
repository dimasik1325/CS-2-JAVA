// ============================================================
// ARENA STRIKE — level editor: paint tiles, place props, wave
// scripting, test-play, import/export JSON maps
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Tile types
// ------------------------------------------------------------
export const TILES = [
  { id: 'floor', name: 'Пол', solid: false, color: 0x555560 },
  { id: 'wall', name: 'Стена', solid: true, color: 0x333340 },
  { id: 'crate', name: 'Ящик', solid: true, color: 0x886644, half: true },
  { id: 'spawn_p', name: 'Спавн игрока', solid: false, color: 0x44ff88 },
  { id: 'spawn_e', name: 'Спавн врага', solid: false, color: 0xff4444 },
  { id: 'health', name: 'Аптечка', solid: false, color: 0xff66aa },
  { id: 'ammo', name: 'Патроны', solid: false, color: 0xffcc44 },
  { id: 'lava', name: 'Лава', solid: false, color: 0xff4400, damage: 15 },
  { id: 'water', name: 'Вода', solid: false, color: 0x3366aa },
  { id: 'ice', name: 'Лёд', solid: false, color: 0xaaeeff, slippery: true },
  { id: 'grate', name: 'Решётка', solid: false, color: 0x666677 },
  { id: 'light', name: 'Свет', solid: false, color: 0xffffaa },
  { id: 'trigger', name: 'Триггер', solid: false, color: 0xff00ff },
  { id: 'boss', name: 'Точка босса', solid: false, color: 0xaa00ff },
];

// ------------------------------------------------------------
// Map document
// ------------------------------------------------------------
export class MapDocument {
  constructor(w = 32, h = 32) {
    this.w = w;
    this.h = h;
    this.name = 'Новая карта';
    this.tiles = new Array(w * h).fill('floor');
    this.props = []; // {type, x, z, rot, scale}
    this.waves = []; // {n, count, types, delay}
    this.meta = {
      author: 'player',
      version: 1,
      ambience: 'arena',
      fog: 0.012,
      sky: 0x152238,
    };
    this.history = [];
    this.historyIdx = -1;
    this.maxHistory = 50;
    this.dirty = false;
  }

  idx(x, z) {
    return z * this.w + x;
  }

  inBounds(x, z) {
    return x >= 0 && z >= 0 && x < this.w && z < this.h;
  }

  get(x, z) {
    if (!this.inBounds(x, z)) return null;
    return this.tiles[this.idx(x, z)];
  }

  set(x, z, tileId, record = true) {
    if (!this.inBounds(x, z)) return false;
    if (record) this._snapshot();
    this.tiles[this.idx(x, z)] = tileId;
    this.dirty = true;
    return true;
  }

  fillRect(x0, z0, x1, z1, tileId) {
    this._snapshot();
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
        if (this.inBounds(x, z)) {
          this.tiles[this.idx(x, z)] = tileId;
        }
      }
    }
    this.dirty = true;
  }

  border(tileId = 'wall') {
    this._snapshot();
    for (let x = 0; x < this.w; x++) {
      this.tiles[this.idx(x, 0)] = tileId;
      this.tiles[this.idx(x, this.h - 1)] = tileId;
    }
    for (let z = 0; z < this.h; z++) {
      this.tiles[this.idx(0, z)] = tileId;
      this.tiles[this.idx(this.w - 1, z)] = tileId;
    }
    this.dirty = true;
  }

  addProp(type, x, z, rot = 0, scale = 1) {
    const p = { id: Math.random().toString(36).slice(2), type, x, z, rot, scale };
    this.props.push(p);
    this.dirty = true;
    return p;
  }

  removeProp(id) {
    this.props = this.props.filter((p) => p.id !== id);
    this.dirty = true;
  }

  addWave(n, count, types, delay = 3) {
    this.waves.push({ n, count, types: types || ['grunt'], delay });
    this.waves.sort((a, b) => a.n - b.n);
    this.dirty = true;
  }

  _snapshot() {
    const snap = {
      tiles: this.tiles.slice(),
      props: this.props.map((p) => ({ ...p })),
      waves: this.waves.map((w) => ({ ...w })),
    };
    this.history = this.history.slice(0, this.historyIdx + 1);
    this.history.push(snap);
    if (this.history.length > this.maxHistory) this.history.shift();
    this.historyIdx = this.history.length - 1;
  }

  undo() {
    if (this.historyIdx <= 0) return false;
    this.historyIdx--;
    this._restore(this.history[this.historyIdx]);
    return true;
  }

  redo() {
    if (this.historyIdx >= this.history.length - 1) return false;
    this.historyIdx++;
    this._restore(this.history[this.historyIdx]);
    return true;
  }

  _restore(snap) {
    this.tiles = snap.tiles.slice();
    this.props = snap.props.map((p) => ({ ...p }));
    this.waves = snap.waves.map((w) => ({ ...w }));
    this.dirty = true;
  }

  // validation
  validate() {
    const errors = [];
    const warnings = [];
    let playerSpawns = 0;
    let enemySpawns = 0;
    let reachable = false;

    for (let z = 0; z < this.h; z++) {
      for (let x = 0; x < this.w; x++) {
        const t = this.get(x, z);
        if (t === 'spawn_p') {
          playerSpawns++;
          reachable = true;
        }
        if (t === 'spawn_e') enemySpawns++;
      }
    }

    if (playerSpawns === 0) errors.push('Нет спавна игрока');
    if (enemySpawns === 0) warnings.push('Нет спавнов врагов');
    if (!reachable) errors.push('Игрок недостижим');
    if (this.waves.length === 0) warnings.push('Волны не настроены');
    if (this.props.length > 500) warnings.push('Много пропов (>500) — может тормозить');

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      stats: {
        playerSpawns,
        enemySpawns,
        props: this.props.length,
        waves: this.waves.length,
        nonFloor: this.tiles.filter((t) => t !== 'floor').length,
      },
    };
  }

  serialize() {
    return JSON.stringify({
      name: this.name,
      w: this.w,
      h: this.h,
      tiles: this.tiles,
      props: this.props,
      waves: this.waves,
      meta: this.meta,
    });
  }

  static deserialize(json) {
    try {
      const d = typeof json === 'string' ? JSON.parse(json) : json;
      const doc = new MapDocument(d.w, d.h);
      doc.name = d.name || 'Импорт';
      if (Array.isArray(d.tiles) && d.tiles.length === d.w * d.h) {
        doc.tiles = d.tiles;
      }
      doc.props = d.props || [];
      doc.waves = d.waves || [];
      doc.meta = d.meta || doc.meta;
      doc.dirty = false;
      return doc;
    } catch (e) {
      return null;
    }
  }
}

// ------------------------------------------------------------
// Editor camera (top-down orthographic-style)
// ------------------------------------------------------------
export class EditorCamera {
  constructor() {
    this.pos = new THREE.Vector3(16, 24, 16);
    this.target = new THREE.Vector3(16, 0, 16);
    this.zoom = 1;
    this.yaw = 0;
    this.pitch = -1.1;
    this.panSpeed = 18;
    this.minZoom = 0.4;
    this.maxZoom = 3;
  }

  move(dx, dz, dt) {
    const s = this.panSpeed * dt / this.zoom;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    this.target.x += (fx * dz + rx * dx) * s;
    this.target.z += (fz * dz + rz * dx) * s;
    this.pos.x = this.target.x;
    this.pos.z = this.target.z;
    this.pos.y = this.target.y + 24 / this.zoom;
  }

  zoomBy(factor) {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    this.pos.y = this.target.y + 24 / this.zoom;
  }

  // screen ray -> ground plane y=0
  pickGround(ndcX, ndcY, camera) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    ray.ray.intersectPlane(plane, out);
    return out;
  }

  apply(camera) {
    camera.position.copy(this.pos);
    camera.lookAt(this.target);
    camera.zoom = this.zoom;
    camera.updateProjectionMatrix();
  }
}

// ------------------------------------------------------------
// Editor tools
// ------------------------------------------------------------
export const TOOLS = [
  { id: 'paint', name: 'Кисть', icon: '🖌️', shortcut: 'B' },
  { id: 'erase', name: 'Ластик', icon: '🧹', shortcut: 'E' },
  { id: 'fill', name: 'Заливка', icon: '🪣', shortcut: 'F' },
  { id: 'rect', name: 'Прямоугольник', icon: '▭', shortcut: 'R' },
  { id: 'prop', name: 'Проп', icon: '📦', shortcut: 'P' },
  { id: 'select', name: 'Выбор', icon: '🖱️', shortcut: 'V' },
  { id: 'wave', name: 'Волны', icon: '🌊', shortcut: 'W' },
  { id: 'pan', name: 'Панорама', icon: '✋', shortcut: 'H' },
];

// ------------------------------------------------------------
// Wave script editor helper
// ------------------------------------------------------------
export class WaveScript {
  constructor() {
    this.waves = [];
  }

  set(doc) {
    this.waves = doc.waves;
  }

  autoGenerate(maxWave = 10) {
    this.waves = [];
    for (let n = 1; n <= maxWave; n++) {
      const count = 3 + Math.floor(n * 1.5);
      const types = ['grunt'];
      if (n >= 3) types.push('scout');
      if (n >= 5) types.push('heavy');
      if (n >= 7) types.push('sniper');
      if (n % 5 === 0) types.push('boss');
      this.waves.push({ n, count, types, delay: 3 });
    }
    return this.waves;
  }

  difficultyCurve() {
    return this.waves.map((w) => ({
      n: w.n,
      count: w.count,
      types: w.types.length,
      score: w.count * (1 + w.types.length * 0.3) * (w.types.includes('boss') ? 3 : 1),
    }));
  }
}

// ------------------------------------------------------------
// Mini playtest runner (instant)
// ------------------------------------------------------------
export class PlaytestSession {
  constructor(doc) {
    this.doc = doc;
    this.state = 'idle'; // idle | running | done
    this.time = 0;
    this.kills = 0;
    this.wave = 0;
    this.errors = [];
    this.playerHp = 100;
  }

  start() {
    const v = this.doc.validate();
    if (!v.ok) {
      this.errors = v.errors;
      return false;
    }
    this.state = 'running';
    this.time = 0;
    this.kills = 0;
    this.wave = 0;
    this.playerHp = 100;
    this.errors = [];
    return true;
  }

  stop() {
    this.state = 'done';
    return this.summary();
  }

  update(dt) {
    if (this.state !== 'running') return;
    this.time += dt;
    // auto wave advance simulation
    if (this.doc.waves.length) {
      const w = this.doc.waves[this.wave];
      if (w && this.time > (w.delay || 3) + 15) {
        this.kills += w.count;
        this.wave++;
        if (this.wave >= this.doc.waves.length) {
          this.state = 'done';
        }
      }
    }
  }

  summary() {
    return {
      time: +this.time.toFixed(1),
      waves: this.wave,
      kills: this.kills,
      errors: this.errors,
      ok: this.errors.length === 0,
    };
  }
}

// ------------------------------------------------------------
// Import/export helpers
// ------------------------------------------------------------
export function downloadMap(doc) {
  const blob = new Blob([doc.serialize()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${doc.name.replace(/\s+/g, '_')}.asmap.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function uploadMap() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        resolve(MapDocument.deserialize(reader.result));
      };
      reader.readAsText(file);
    };
    input.click();
  });
}

// ------------------------------------------------------------
// Editor UI state
// ------------------------------------------------------------
export class EditorState {
  constructor() {
    this.open = false;
    this.tool = 'paint';
    this.tile = 'wall';
    this.propType = 'crate';
    this.brushSize = 1;
    this.showGrid = true;
    this.snap = true;
    this.doc = new MapDocument(32, 32);
    this.sel = null; // {x,z} or prop id
    this.rectStart = null;
    this.hover = null;
    this.statsVisible = true;
  }

  setTool(id) {
    this.tool = id;
  }

  setTile(id) {
    this.tile = id;
    if (this.tool === 'erase') this.tool = 'paint';
  }

  // apply tool at grid cell
  applyAt(x, z) {
    const d = this.doc;
    switch (this.tool) {
      case 'paint':
        for (let dz = 0; dz < this.brushSize; dz++) {
          for (let dx = 0; dx < this.brushSize; dx++) {
            d.set(x + dx, z + dz, this.tile);
          }
        }
        return true;
      case 'erase':
        for (let dz = 0; dz < this.brushSize; dz++) {
          for (let dx = 0; dx < this.brushSize; dx++) {
            d.set(x + dx, z + dz, 'floor');
          }
        }
        return true;
      case 'fill':
        floodFill(d, x, z, this.tile);
        return true;
      case 'rect':
        return true; // handled by mouse up
      case 'prop':
        d.addProp(this.propType, x + 0.5, z + 0.5);
        return true;
      case 'select':
        this.sel = { x, z, tile: d.get(x, z) };
        return true;
      default:
        return false;
    }
  }

  completeRect(x1, z1, x2, z2) {
    this.doc.fillRect(x1, z1, x2, z2, this.tool === 'rect' && this.tile === 'erase' ? 'floor' : this.tile);
    this.rectStart = null;
  }

  undo() {
    return this.doc.undo();
  }

  redo() {
    return this.doc.redo();
  }

  newMap(w = 32, h = 32) {
    this.doc = new MapDocument(w, h);
    this.doc.border('wall');
    this.doc.set((w / 2) | 0, (h / 2) | 0, 'spawn_p');
    this.sel = null;
  }
}

// simple flood fill
function floodFill(doc, x, z, newTile) {
  const target = doc.get(x, z);
  if (!target || target === newTile) return;
  const stack = [[x, z]];
  const seen = new Set();
  while (stack.length) {
    const [cx, cz] = stack.pop();
    const key = `${cx},${cz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (doc.get(cx, cz) !== target) continue;
    doc.set(cx, cz, newTile, false);
    stack.push([cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]);
  }
  doc.dirty = true;
}
