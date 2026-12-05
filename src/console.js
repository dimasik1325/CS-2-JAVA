// ============================================================
// ARENA STRIKE — console, replay, photo mode, demos
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// In-game developer console (Feature #40 / #41)
// ------------------------------------------------------------
export class Console {
  constructor(game) {
    this.game = game;
    this.history = [];
    this.historyIdx = -1;
    this.open = false;
    this.lines = [];
    this.maxLines = 100;
    this.el = null;
    this.inputEl = null;
    this.bodyEl = null;
    this.commands = {};
    this._buildUi();
    this._registerDefaults();
  }

  _buildUi() {
    if (this.el) return;
    this.el = document.createElement('div');
    this.el.id = 'console';
    this.el.style.cssText = `
      position:fixed;left:0;right:0;bottom:0;height:40%;max-height:40%;
      background:rgba(4,8,14,0.92);color:#9fef9f;font:12px/1.4 monospace;
      z-index:9000;display:none;flex-direction:column;
      border-top:2px solid #2a6;
    `;
    this.bodyEl = document.createElement('div');
    this.bodyEl.style.cssText = 'flex:1;overflow-y:auto;padding:6px 10px;white-space:pre-wrap;';
    this.inputEl = document.createElement('input');
    this.inputEl.type = 'text';
    this.inputEl.spellcheck = false;
    this.inputEl.placeholder = 'Команда... (/help)';
    this.inputEl.style.cssText = `
      background:#0a1210;color:#9fef9f;border:none;border-top:1px solid #2a6;
      padding:8px 10px;font:13px monospace;outline:none;
    `;
    this.el.appendChild(this.bodyEl);
    this.el.appendChild(this.inputEl);
    document.body.appendChild(this.el);

    this.inputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const cmd = this.inputEl.value.trim();
        this.inputEl.value = '';
        if (cmd) {
          this.history.push(cmd);
          this.historyIdx = this.history.length;
          this.exec(cmd);
        }
      } else if (e.key === 'ArrowUp') {
        if (this.historyIdx > 0) {
          this.historyIdx--;
          this.inputEl.value = this.history[this.historyIdx] || '';
        }
        e.preventDefault();
      } else if (e.key === 'ArrowDown') {
        if (this.historyIdx < this.history.length - 1) {
          this.historyIdx++;
          this.inputEl.value = this.history[this.historyIdx] || '';
        } else {
          this.historyIdx = this.history.length;
          this.inputEl.value = '';
        }
        e.preventDefault();
      } else if (e.key === 'Escape') {
        this.toggle(false);
      }
    });
  }

  toggle(force) {
    this.open = force !== undefined ? force : !this.open;
    this.el.style.display = this.open ? 'flex' : 'none';
    if (this.open) this.inputEl.focus();
  }

  log(msg, cls = '') {
    const line = { msg: String(msg), cls, t: Date.now() };
    this.lines.push(line);
    if (this.lines.length > this.maxLines) this.lines.shift();
    this._render();
  }

  _render() {
    if (!this.bodyEl) return;
    this.bodyEl.innerHTML = this.lines.map((l) => {
      const color = l.cls === 'err' ? '#ff7b7b' : l.cls === 'cmd' ? '#7bcbff' : '#9fef9f';
      return `<div style="color:${color}">${this._esc(l.msg)}</div>`;
    }).join('');
    this.bodyEl.scrollTop = this.bodyEl.scrollHeight;
  }

  _esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  on(name, fn) {
    this.commands[name.toLowerCase()] = fn;
  }

  exec(raw) {
    this.log(`> ${raw}`, 'cmd');
    const parts = raw.replace(/^\//, '').trim().split(/\s+/);
    const name = (parts[0] || '').toLowerCase();
    const args = parts.slice(1);
    const fn = this.commands[name];
    if (!fn) {
      this.log(`Неизвестная команда: ${name}. /help`, 'err');
      return;
    }
    try {
      const r = fn(args, this.game);
      if (r !== undefined) this.log(String(r));
    } catch (e) {
      this.log(`Ошибка: ${e.message}`, 'err');
    }
  }

  _registerDefaults() {
    const g = this.game;
    this.on('help', () => [
      'help — эта справка',
      'god — toggle godmode',
      'noclip — toggle noclip',
      'spawn <type> — спавн врага',
      'kill — убить всех врагов',
      'hp <n> — установить HP',
      'ammo <n> — патроны',
      'map <id> — смена карты',
      'weather <id> — погода',
      'wave <n> — номер волны',
      'score <n> — очки',
      'give <streak|perk|weapon> — выдать',
      'speed <x> — множитель скорости',
      'fov <n> — FOV',
      'timescale <x> — время',
      'pos — координаты',
      'look <x> <y> <z> — посмотреть на точку',
      'quality <p> — пресет качества',
      'fps — показать статистику',
      'clear — очистить консоль',
    ].join('\n'));

    this.on('god', () => {
      const next = !(g.state().debug.god);
      g.setGod(next);
      return `god=${next}`;
    });
    this.on('noclip', () => {
      const next = !(g.state().debug.noclip);
      g.setGod(next);
      g.state().debug.noclip = next;
      return `noclip=${next}`;
    });
    this.on('spawn', (a) => {
      const t = a[0] || 'scout';
      g.spawn(t);
      return `spawned ${t}`;
    });
    this.on('kill', () => { g.killAll(); return 'all dead'; });
    this.on('hp', (a) => {
      const n = parseInt(a[0], 10) || 100;
      g.heal(9999);
      const s = g.state();
      if (s.player) s.player.hp = n;
      return `hp=${n}`;
    });
    this.on('ammo', (a) => {
      const n = parseInt(a[0], 10) || 999;
      const w = g.state().weapons?.current;
      if (w) { w.reserve = n; w.mag = w.magSize || n; }
      return `ammo=${n}`;
    });
    this.on('map', (a) => {
      g.loadMap(a[0] || 'arena');
      return `map=${a[0] || 'arena'}`;
    });
    this.on('weather', (a) => {
      g.weather(a[0] || 'clear');
      return `weather=${a[0] || 'clear'}`;
    });
    this.on('wave', (a) => {
      const n = parseInt(a[0], 10) || 1;
      const s = g.state();
      if (s.progression) s.progression.wave = n;
      return `wave=${n}`;
    });
    this.on('score', (a) => {
      const n = parseInt(a[0], 10) || 0;
      const s = g.state();
      if (s.session) s.session.score = n;
      return `score=${n}`;
    });
    this.on('give', (a) => {
      const what = a[0] || 'streak';
      if (what === 'streak') { g.grantStreak('double'); return 'double damage'; }
      if (what === 'perk') { g.buyPerk('magnet'); return 'magnet'; }
      if (what === 'weapon') { g.state().weapons?.equipLoadout?.({ primary: { id: 'awm' } }); return 'awm'; }
      return 'use: streak|perk|weapon';
    });
    this.on('speed', (a) => {
      const n = parseFloat(a[0]) || 1;
      const p = g.state().player;
      if (p) p.speedMul = n;
      return `speedMul=${n}`;
    });
    this.on('fov', (a) => {
      const n = parseInt(a[0], 10) || 75;
      g.state().settings.fov = n;
      return `fov=${n}`;
    });
    this.on('timescale', (a) => {
      const n = parseFloat(a[0]) || 1;
      g.state().debug.timeScale = n;
      return `timeScale=${n}`;
    });
    this.on('pos', () => {
      const s = g.state();
      return s.player ? `pos=${s.player.pos.x.toFixed(1)},${s.player.pos.y.toFixed(1)},${s.player.pos.z.toFixed(1)}` : 'no player';
    });
    this.on('look', (a) => {
      const x = parseFloat(a[0]) || 0;
      const y = parseFloat(a[1]) || 1.6;
      const z = parseFloat(a[2]) || 0;
      g.look(x, y, z);
      return `look-> ${x},${y},${z}`;
    });
    this.on('quality', (a) => {
      g.setSetting('quality', a[0] || 'medium');
      return `quality=${a[0] || 'medium'}`;
    });
    this.on('fps', () => {
      const d = g.state().debug;
      return `fps=${d.fps?.toFixed?.(0) ?? d.fps} drawT=${d.drawTimeMs?.toFixed?.(1)}`;
    });
    this.on('clear', () => { this.lines = []; this._render(); return ''; });
    this.on('list', () => Object.keys(this.commands).join(', '));
  }
}

// ------------------------------------------------------------
// Replay recorder (input + snapshots)
// ------------------------------------------------------------
export class ReplayRecorder {
  constructor(game) {
    this.game = game;
    this.frames = [];
    this.recording = false;
    this.t = 0;
    this.maxFrames = 60 * 60 * 5; // 5 min at 60
    this.sampleEvery = 2; // record every 2nd tick
    this.tickCounter = 0;
  }

  start() {
    this.frames = [];
    this.t = 0;
    this.tickCounter = 0;
    this.recording = true;
    return true;
  }

  stop() {
    this.recording = false;
    return this.frames.length;
  }

  clear() {
    this.frames = [];
  }

  record(input) {
    if (!this.recording) return;
    this.tickCounter++;
    if (this.tickCounter % this.sampleEvery !== 0) return;
    if (this.frames.length >= this.maxFrames) return;

    const s = this.game.state();
    const p = s.player;
    this.t += 1 / 30;
    this.frames.push({
      t: +this.t.toFixed(3),
      // compressed input bitmask
      i: this._packInput(input),
      px: p ? +p.pos.x.toFixed(2) : 0,
      py: p ? +p.pos.y.toFixed(2) : 0,
      pz: p ? +p.pos.z.toFixed(2) : 0,
      ry: p ? +p.rotY.toFixed(3) : 0,
      hp: p ? Math.round(p.hp) : 0,
      sc: s.session ? s.session.score : 0,
      wv: s.progression ? s.progression.wave : 0,
      kills: s.enemies ? s.enemies.length : 0,
    });
  }

  _packInput(input) {
    if (!input) return 0;
    let m = 0;
    if (input.forward) m |= 1;
    if (input.back) m |= 2;
    if (input.left) m |= 4;
    if (input.right) m |= 8;
    if (input.jump) m |= 16;
    if (input.crouch) m |= 32;
    if (input.sprint) m |= 64;
    if (input.fire) m |= 128;
    if (input.ads) m |= 256;
    if (input.reload) m |= 512;
    return m;
  }

  stats() {
    return {
      frames: this.frames.length,
      seconds: this.t,
      recording: this.recording,
      bytes: this.frames.length * 24,
    };
  }

  toShareText() {
    return `Replay ${this.frames.length} frames / ${this.t.toFixed(1)}s`;
  }
}

// ------------------------------------------------------------
// Replay playback (drives fake input + camera path)
// ------------------------------------------------------------
export class ReplayPlayer {
  constructor(game, recorder) {
    this.game = game;
    this.rec = recorder;
    this.playing = false;
    this.idx = 0;
    this.speed = 1;
    this.finished = false;
  }

  start() {
    if (!this.rec.frames.length) return false;
    this.idx = 0;
    this.playing = true;
    this.finished = false;
    this.game.setGod(true);
    this.game.skipDraw(false);
    return true;
  }

  stop() {
    this.playing = false;
  }

  // returns synthetic input for current frame
  tick(dt) {
    if (!this.playing) return null;
    const frames = this.rec.frames;
    if (this.idx >= frames.length - 1) {
      this.playing = false;
      this.finished = true;
      return null;
    }
    const f = frames[this.idx];
    this.idx++;
    // teleport player to recorded pose
    const s = this.game.state();
    if (s.player) {
      s.player.pos.set(f.px, f.py, f.pz);
      s.player.rotY = f.ry;
    }
    return this._unpack(f.i);
  }

  _unpack(m) {
    return {
      forward: !!(m & 1),
      back: !!(m & 2),
      left: !!(m & 4),
      right: !!(m & 8),
      jump: !!(m & 16),
      crouch: !!(m & 32),
      sprint: !!(m & 64),
      fire: !!(m & 128),
      ads: !!(m & 256),
      reload: !!(m & 512),
    };
  }

  progress() {
    const n = this.rec.frames.length;
    return n ? this.idx / n : 0;
  }
}

// ------------------------------------------------------------
// Photo mode (pause + free camera + filters)
// ------------------------------------------------------------
export class PhotoMode {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.savedSettings = null;
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3(0, 1.5, -10);
    this.speed = 8;
    this.sens = 0.0025;
    this.yaw = 0;
    this.pitch = 0;
    this.filters = ['none', 'noir', 'vintage', 'cyber', 'warm', 'cold', 'sepia'];
    this.filter = 'none';
    this.handles = null;
  }

  enter() {
    if (this.active) return false;
    this.active = true;
    const cam = this.game.state().camera;
    if (cam) {
      this.pos.copy(cam.position);
      cam.getWorldDirection(this.target);
      this.target.add(cam.position);
      this.yaw = Math.atan2(
        -(this.target.x - this.pos.x),
        -(this.target.z - this.pos.z),
      );
      this.pitch = Math.atan2(
        this.target.y - this.pos.y,
        Math.hypot(this.target.x - this.pos.x, this.target.z - this.pos.z),
      );
    }
    this.savedSettings = { paused: this.game.state().paused };
    this.game.togglePause(true);
    this._applyFilter(this.filter);
    return true;
  }

  exit() {
    if (!this.active) return false;
    this.active = false;
    this._applyFilter('none');
    if (this.game && this.game.ui) {
      this.game.ui.toast('Фото-режим выключен');
    }
    this.game.togglePause(false);
    return true;
  }

  toggle() {
    return this.active ? this.exit() : this.enter();
  }

  move(dx, dy, dz) {
    // orientation relative
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.pos.addScaledVector(forward, dz * this.speed * 0.016);
    this.pos.addScaledVector(right, dx * this.speed * 0.016);
    this.pos.y += dy * this.speed * 0.016;
  }

  look(dx, dy) {
    this.yaw -= dx * this.sens;
    this.pitch += dy * this.sens;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
  }

  cycleFilter(dir = 1) {
    const i = this.filters.indexOf(this.filter);
    this.filters[(i + dir + this.filters.length) % this.filters.length];
    const next = this.filters[(i + dir + this.filters.length) % this.filters.length];
    this.filter = next;
    this._applyFilter(next);
    return next;
  }

  _applyFilter(id) {
    // implemented via body-level CSS filter on canvas (cheap)
    const canvas = this.game.renderer ? this.game.renderer.domElement : document.querySelector('canvas');
    if (!canvas) return;
    const map = {
      none: 'none',
      noir: 'grayscale(1) contrast(1.25)',
      vintage: 'sepia(0.55) saturate(0.8) contrast(1.05)',
      cyber: 'saturate(1.6) hue-rotate(-15deg) contrast(1.2)',
      warm: 'sepia(0.25) saturate(1.3) brightness(1.05)',
      cold: 'saturate(0.9) hue-rotate(15deg) brightness(0.98)',
      sepia: 'sepia(0.85)',
    };
    canvas.style.filter = map[id] || 'none';
  }

  // called each frame while active — camera free-flight
  update(dt, input) {
    if (!this.active) return;
    const cam = this.game.state().camera;
    if (!cam) return;

    const f = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const spd = (input.sprint ? 3 : 1) * this.speed;
    if (input.forward) this.pos.addScaledVector(f, spd * dt);
    if (input.back) this.pos.addScaledVector(f, -spd * dt);
    if (input.left) this.pos.addScaledVector(r, -spd * dt);
    if (input.right) this.pos.addScaledVector(r, spd * dt);
    if (input.jump) this.pos.y += spd * dt;
    if (input.crouch) this.pos.y -= spd * dt;

    cam.position.copy(this.pos);
    cam.lookAt(
      this.pos.x + f.x,
      this.pos.y + f.y,
      this.pos.z + f.z,
    );
  }

  hudText() {
    return `ФОТО-РЕЖИМ [F2] фильтр: ${this.filter} | WASD+QE полёт | ESC выход`;
  }
}

// ------------------------------------------------------------
// Demo mode — automated bot vs bot showcase (attract mode)
// ------------------------------------------------------------
export class DemoMode {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.timer = 0;
    this.actionTimer = 0;
    this.camAngle = 0;
    this.cinematic = true;
  }

  enter() {
    this.active = true;
    this.timer = 0;
    this.actionTimer = 0;
    this.camAngle = 0;
    this.game.setGod(true);
    this.game.killAll();
    // spawn showcase enemies
    for (let i = 0; i < 5; i++) {
      const types = ['scout', 'grunt', 'heavy', 'sniper', 'boss'];
      this.game.spawn(types[i % types.length]);
    }
    return true;
  }

  exit() {
    this.active = false;
    this.game.setGod(false);
    this.game.killAll();
    return true;
  }

  update(dt) {
    if (!this.active) return false;
    this.timer += dt;
    this.actionTimer += dt;

    // auto fire periodically
    if (this.actionTimer > 1.2) {
      this.actionTimer = 0;
      this.game.fireOnce();
      // occasionally reload / swap
      if (Math.random() < 0.3) {
        const w = this.game.state().weapons;
        if (w && w.switchSlot) w.switchSlot(Math.random() < 0.5 ? 0 : 1);
      }
    }

    // orbit camera
    this.camAngle += dt * 0.25;
    const s = this.game.state();
    const cam = s.camera;
    const p = s.player;
    if (cam && p) {
      const r = 12;
      const cx = p.pos.x + Math.cos(this.camAngle) * r;
      const cz = p.pos.z + Math.sin(this.camAngle) * r;
      cam.position.set(cx, p.pos.y + 4, cz);
      cam.lookAt(p.pos.x, p.pos.y + 1.4, p.pos.z);
    }

    // despawn & respawn showcase
    if (this.timer > 20) {
      this.timer = 0;
      this.game.killAll();
      for (let i = 0; i < 4; i++) {
        this.game.spawn(['scout', 'grunt', 'heavy', 'sniper'][i % 4]);
      }
    }
    return true;
  }

  // returns true if attract-mode should skip main input
  shouldIgnoreInput() {
    return this.active && this.cinematic;
  }
}

// ------------------------------------------------------------
// Screenshot helper (canvas -> download)
// ------------------------------------------------------------
export function captureScreenshot(game, filename = 'arena-strike.png') {
  try {
    const canvas = game.renderer && game.renderer.domElement;
    if (!canvas) return null;
    // preserve drawing buffer may be false — render once then toDataURL
    if (game.renderFrame) game.renderFrame();
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    return filename;
  } catch (e) {
    return null;
  }
}

// ------------------------------------------------------------
// URL hash state: #map=dungeon&w=5&d=hard — deep links
// ------------------------------------------------------------
export class UrlState {
  constructor() {
    this.params = new Map();
    this._read();
    window.addEventListener('hashchange', () => this._read());
  }

  _read() {
    const h = location.hash.replace(/^#/, '');
    this.params.clear();
    for (const pair of h.split('&')) {
      if (!pair) continue;
      const [k, v] = pair.split('=');
      this.params.set(decodeURIComponent(k), decodeURIComponent(v || ''));
    }
  }

  get(k, def = null) {
    return this.params.has(k) ? this.params.get(k) : def;
  }

  set(k, v) {
    this.params.set(k, String(v));
    this._write();
  }

  delete(k) {
    this.params.delete(k);
    this._write();
  }

  _write() {
    const parts = [];
    for (const [k, v] of this.params) {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
    }
    const hash = parts.length ? `#${parts.join('&')}` : '';
    history.replaceState(null, '', location.pathname + location.search + hash);
  }

  applyToGame(game) {
    const map = this.get('map');
    if (map) game.loadMap(map);
    const w = this.get('w');
    if (w) {
      const s = game.state();
      if (s.progression) s.progression.wave = parseInt(w, 10) || 1;
    }
    const d = this.get('d');
    if (d && s0(game).session) s0(game).session.difficulty = d;
    const god = this.get('god');
    if (god === '1') game.setGod(true);
  }
}

function s0(game) {
  return game.state();
}
