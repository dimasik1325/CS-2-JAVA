// ============================================================
// ARENA STRIKE — networking stubs: WebSocket lobby client,
// authoritative server protocol, prediction helpers, spectate
// (offline: local loopback simulation + protocol docs)
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Protocol message types (server <-> client)
// ------------------------------------------------------------
export const MSG = {
  // client -> server
  C_JOIN: 'c_join',
  C_READY: 'c_ready',
  C_INPUT: 'c_input',
  C_SHOOT: 'c_shoot',
  C_RELOAD: 'c_reload',
  C_SWAP: 'c_swap',
  C_USE: 'c_use',
  C_CHAT: 'c_chat',
  C_PING: 'c_ping',
  C_LEAVE: 'c_leave',
  C_SPECTATE: 'c_spectate',
  C_MAP_VOTE: 'c_map_vote',

  // server -> client
  S_WELCOME: 's_welcome',
  S_SNAPSHOT: 's_snapshot',
  S_EVENT: 's_event',
  S_PONG: 's_pong',
  S_ERROR: 's_error',
  S_CHAT: 's_chat',
  S_MAP_RESULT: 's_map_result',
  S_END: 's_end',
};

// ------------------------------------------------------------
// Input packet (sent at tick rate)
// ------------------------------------------------------------
export class InputPacket {
  constructor() {
    this.tick = 0;
    this.buttons = 0; // bitmask
    this.yaw = 0;
    this.pitch = 0;
    this.aimPos = null; // optional world point
  }

  static BUTTONS = {
    FORWARD: 1,
    BACK: 2,
    LEFT: 4,
    RIGHT: 8,
    JUMP: 16,
    CROUCH: 32,
    SPRINT: 64,
    FIRE: 128,
    ADS: 256,
    RELOAD: 512,
    MELEE: 1024,
    USE: 2048,
    WEAPON1: 4096,
    WEAPON2: 8192,
    KNIFE: 16384,
    GRENADE: 32768,
  };

  pack() {
    return {
      t: this.tick,
      b: this.buttons,
      y: +this.yaw.toFixed(4),
      p: +this.pitch.toFixed(4),
    };
  }

  static fromInput(input, tick, yaw = 0, pitch = 0) {
    const p = new InputPacket();
    p.tick = tick;
    p.yaw = yaw;
    p.pitch = pitch;
    const B = InputPacket.BUTTONS;
    if (input.forward) p.buttons |= B.FORWARD;
    if (input.back) p.buttons |= B.BACK;
    if (input.left) p.buttons |= B.LEFT;
    if (input.right) p.buttons |= B.RIGHT;
    if (input.jump) p.buttons |= B.JUMP;
    if (input.crouch) p.buttons |= B.CROUCH;
    if (input.sprint) p.buttons |= B.SPRINT;
    if (input.fire) p.buttons |= B.FIRE;
    if (input.ads) p.buttons |= B.ADS;
    if (input.reload) p.buttons |= B.RELOAD;
    return p;
  }

  toInput() {
    const B = InputPacket.BUTTONS;
    return {
      forward: !!(this.buttons & B.FORWARD),
      back: !!(this.buttons & B.BACK),
      left: !!(this.buttons & B.LEFT),
      right: !!(this.buttons & B.RIGHT),
      jump: !!(this.buttons & B.JUMP),
      crouch: !!(this.buttons & B.CROUCH),
      sprint: !!(this.buttons & B.SPRINT),
      fire: !!(this.buttons & B.FIRE),
      ads: !!(this.buttons & B.ADS),
      reload: !!(this.buttons & B.RELOAD),
    };
  }
}

// ------------------------------------------------------------
// Snapshot delta compression
// ------------------------------------------------------------
export class SnapshotCodec {
  constructor() {
    this.last = null;
  }

  // entities: [{id, x,y,z, ry, hp, state}]
  encode(entities, tick) {
    if (!this.last) {
      const snap = {
        tick,
        full: true,
        e: entities.map((e) => ({
          id: e.id,
          x: +e.x.toFixed(2),
          y: +e.y.toFixed(2),
          z: +e.z.toFixed(2),
          ry: +(e.ry || 0).toFixed(3),
          hp: Math.round(e.hp),
          st: e.state || 0,
        })),
      };
      this.last = new Map(entities.map((e) => [e.id, { ...e }]));
      return snap;
    }

    const delta = [];
    const seen = new Set();
    for (const e of entities) {
      seen.add(e.id);
      const prev = this.last.get(e.id);
      if (!prev) {
        delta.push({ id: e.id, x: +e.x.toFixed(2), y: +e.y.toFixed(2), z: +e.z.toFixed(2), ry: +(e.ry || 0).toFixed(3), hp: Math.round(e.hp), st: e.state || 0, spawn: true });
        continue;
      }
      const dx = Math.abs(e.x - prev.x);
      const dy = Math.abs(e.y - prev.y);
      const dz = Math.abs(e.z - prev.z);
      const dhp = Math.abs(e.hp - prev.hp);
      const dry = Math.abs((e.ry || 0) - (prev.ry || 0));
      if (dx > 0.05 || dy > 0.05 || dz > 0.05 || dhp > 0.5 || dry > 0.05 || e.state !== prev.state) {
        delta.push({
          id: e.id,
          x: +e.x.toFixed(2),
          y: +e.y.toFixed(2),
          z: +e.z.toFixed(2),
          ry: +(e.ry || 0).toFixed(3),
          hp: Math.round(e.hp),
          st: e.state || 0,
        });
      }
    }
    // removals
    const removed = [];
    for (const id of this.last.keys()) {
      if (!seen.has(id)) removed.push(id);
    }

    // update last
    this.last = new Map(entities.map((e) => [e.id, { ...e }]));

    return {
      tick,
      full: false,
      e: delta,
      r: removed.length ? removed : undefined,
    };
  }

  decode(snap, world) {
    if (!snap) return;
    if (snap.full) {
      for (const e of snap.e) world.applyEntity(e, true);
      return;
    }
    for (const e of snap.e) world.applyEntity(e, false);
    if (snap.r) {
      for (const id of snap.r) world.removeEntity(id);
    }
  }

  reset() {
    this.last = null;
  }
}

// ------------------------------------------------------------
// Client-side prediction: buffer local inputs, reconcile
// ------------------------------------------------------------
export class PredictionBuffer {
  constructor(maxSize = 64) {
    this.maxSize = maxSize;
    this.pending = []; // {packet, state}
    this.ackTick = 0;
    this.reconciliations = 0;
    this.errors = 0;
  }

  push(packet, state) {
    this.pending.push({ packet, state });
    if (this.pending.length > this.maxSize) this.pending.shift();
  }

  // server authoritative state at ackTick
  reconcile(authState, authTick) {
    this.ackTick = Math.max(this.ackTick, authTick);
    // drop acked
    while (this.pending.length && this.pending[0].packet.tick <= authTick) {
      this.pending.shift();
    }
    this.reconciliations++;
    // compare first pending vs auth
    if (this.pending.length) {
      const p = this.pending[0].state;
      const err = Math.hypot(p.x - authState.x, p.z - authState.z);
      if (err > 0.5) this.errors++;
      return err;
    }
    return 0;
  }

  get buffered() {
    return this.pending.length;
  }

  stats() {
    return {
      buffered: this.pending.length,
      reconciliations: this.reconciliations,
      errors: this.errors,
      ackTick: this.ackTick,
    };
  }
}

// ------------------------------------------------------------
// Entity interpolation (remote entities)
// ------------------------------------------------------------
export class Interpolator {
  constructor(delayMs = 100) {
    this.delayMs = delayMs;
    this.buffer = new Map(); // id -> [{t, state}]
    this.maxBuffer = 30;
  }

  push(id, state, serverTime = performance.now()) {
    if (!this.buffer.has(id)) this.buffer.set(id, []);
    const arr = this.buffer.get(id);
    arr.push({ t: serverTime, state: { ...state } });
    if (arr.length > this.maxBuffer) arr.shift();
  }

  // sample at (now - delay)
  sample(id, now = performance.now()) {
    const arr = this.buffer.get(id);
    if (!arr || !arr.length) return null;
    const renderT = now - this.delayMs;
    // find surrounding
    let a = arr[0];
    let b = arr[arr.length - 1];
    for (let i = 0; i < arr.length - 1; i++) {
      if (arr[i].t <= renderT && arr[i + 1].t >= renderT) {
        a = arr[i];
        b = arr[i + 1];
        break;
      }
    }
    if (renderT >= b.t) return { ...b.state, extrapolated: true };
    const span = b.t - a.t || 1;
    const t = THREE.MathUtils.clamp((renderT - a.t) / span, 0, 1);
    return {
      x: a.state.x + (b.state.x - a.state.x) * t,
      y: a.state.y + (b.state.y - a.state.y) * t,
      z: a.state.z + (b.state.z - a.state.z) * t,
      ry: a.state.ry + (b.state.ry - a.state.ry) * t,
      hp: b.state.hp,
      state: b.state.state,
      extrapolated: false,
    };
  }

  remove(id) {
    this.buffer.delete(id);
  }

  prune(maxAgeMs = 2000) {
    const now = performance.now();
    for (const [id, arr] of this.buffer) {
      while (arr.length && now - arr[0].t > maxAgeMs) arr.shift();
      if (!arr.length) this.buffer.delete(id);
    }
  }
}

// ------------------------------------------------------------
// Lag compensation: rewind hitboxes to client's view time
// ------------------------------------------------------------
export class LagCompensator {
  constructor(historyMs = 1000, tickRate = 20) {
    this.tickMs = 1000 / tickRate;
    this.history = new Map(); // entityId -> [{tick, boxes:[{x,y,z,r}]}]
    this.maxTicks = Math.ceil(historyMs / this.tickMs);
  }

  record(entityId, boxes, tick) {
    if (!this.history.has(entityId)) this.history.set(entityId, []);
    const arr = this.history.get(entityId);
    arr.push({ tick, boxes: boxes.map((b) => ({ ...b })) });
    while (arr.length > this.maxTicks) arr.shift();
  }

  // find boxes at given client delay (in ticks)
  rewind(entityId, delayTicks) {
    const arr = this.history.get(entityId);
    if (!arr || !arr.length) return null;
    const target = arr[arr.length - 1].tick - delayTicks;
    let best = arr[0];
    for (const rec of arr) {
      if (rec.tick <= target) best = rec;
    }
    return best.boxes;
  }

  clear() {
    this.history.clear();
  }
}

// ------------------------------------------------------------
// Simple WebSocket client wrapper (works with loopback)
// ------------------------------------------------------------
export class NetClient {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.connected = false;
    this.handlers = new Map();
    this.ping = 0;
    this.lastPingSent = 0;
    this.seq = 0;
    this.ack = 0;
    this.reconnectAttempts = 0;
    this.maxReconnects = 5;
  }

  connect() {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);
      } catch (e) {
        reject(e);
        return;
      }
      const timeout = setTimeout(() => reject(new Error('timeout')), 5000);
      this.ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        this.reconnectAttempts = 0;
        resolve(true);
      };
      this.ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this._dispatch(msg);
      };
      this.ws.onclose = () => {
        this.connected = false;
        this._maybeReconnect();
      };
      this.ws.onerror = (e) => {
        clearTimeout(timeout);
        reject(e);
      };
    });
  }

  _maybeReconnect() {
    if (this.reconnectAttempts >= this.maxReconnects) return;
    this.reconnectAttempts++;
    const delay = Math.min(5000, 500 * 2 ** this.reconnectAttempts);
    setTimeout(() => {
      this.connect().catch(() => {});
    }, delay);
  }

  send(type, payload = {}) {
    if (!this.connected) return false;
    this.seq++;
    this.ws.send(JSON.stringify({ type, seq: this.seq, ...payload }));
    return true;
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  _dispatch(msg) {
    if (msg.type === MSG.S_PONG) {
      this.ping = performance.now() - (msg.t || 0);
    }
    const list = this.handlers.get(msg.type);
    if (list) {
      for (const fn of list) {
        try { fn(msg); } catch (e) { /* ignore */ }
      }
    }
  }

  updatePing() {
    const now = performance.now();
    if (now - this.lastPingSent > 1000) {
      this.lastPingSent = now;
      this.send(MSG.C_PING, { t: now });
    }
  }

  close() {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    this.connected = false;
  }
}

// ------------------------------------------------------------
// Loopback server (in-process "network" for offline testing)
// ------------------------------------------------------------
export class LoopbackServer {
  constructor() {
    this.clients = new Map();
    this.state = { entities: [], tick: 0 };
    this.tickRate = 20;
    this.acc = 0;
    this.started = false;
    this.tickFn = null;
  }

  attach(client) {
    const id = `c${this.clients.size + 1}`;
    this.clients.set(id, client);
    client.send(MSG.S_WELCOME, {
      id,
      tickRate: this.tickRate,
      serverTime: performance.now(),
    });
    return id;
  }

  detach(id) {
    this.clients.delete(id);
  }

  broadcast(type, payload) {
    for (const c of this.clients.values()) {
      c.send(type, payload);
    }
  }

  update(dt) {
    if (!this.started) return;
    this.acc += dt;
    const step = 1 / this.tickRate;
    while (this.acc >= step) {
      this.acc -= step;
      this.state.tick++;
      if (this.tickFn) this.tickFn(this.state, step);
      this.broadcast(MSG.S_SNAPSHOT, {
        tick: this.state.tick,
        serverTime: performance.now(),
        entities: this.state.entities,
      });
    }
  }
}

// ------------------------------------------------------------
// Spectate: follow any alive entity
// ------------------------------------------------------------
export class SpectateController {
  constructor() {
    this.active = false;
    this.targetId = null;
    this.mode = 'free'; // free | chase | first
    this.freeCam = new THREE.Vector3(0, 15, 15);
    this.yaw = 0;
    this.pitch = -0.4;
  }

  enter(targetId = null) {
    this.active = true;
    this.targetId = targetId;
    return true;
  }

  exit() {
    this.active = false;
    this.targetId = null;
    return true;
  }

  cycleTarget(entities) {
    if (!entities.length) return null;
    const ids = entities.map((e) => e.id);
    const i = ids.indexOf(this.targetId);
    this.targetId = ids[(i + 1) % ids.length];
    return this.targetId;
  }

  // returns {pos, lookAt} for camera
  view(entities) {
    const target = entities.find((e) => e.id === this.targetId);
    if (this.mode === 'free' || !target) {
      const look = new THREE.Vector3(
        this.freeCam.x - Math.sin(this.yaw) * 10,
        this.freeCam.y + Math.sin(this.pitch) * 10,
        this.freeCam.z - Math.cos(this.yaw) * 10,
      );
      return { pos: this.freeCam.clone(), lookAt: look };
    }
    if (this.mode === 'first') {
      const pos = new THREE.Vector3(target.x, target.y + 1.6, target.z);
      const look = new THREE.Vector3(
        pos.x - Math.sin(target.ry || 0) * 10,
        pos.y,
        pos.z - Math.cos(target.ry || 0) * 10,
      );
      return { pos, lookAt: look };
    }
    // chase
    const pos = new THREE.Vector3(
      target.x + Math.sin(target.ry || 0) * 4,
      target.y + 2.5,
      target.z + Math.cos(target.ry || 0) * 4,
    );
    return { pos, lookAt: new THREE.Vector3(target.x, target.y + 1, target.z) };
  }
}

// ------------------------------------------------------------
// Anti-cheat heuristic flags (client-side sanity checks)
// ------------------------------------------------------------
export class SanityChecker {
  constructor() {
    this.flags = [];
    this.speedSamples = [];
    this.lastPos = null;
    this.lastT = 0;
  }

  checkPlayer(prev, curr, dt, maxSpeed = 12) {
    if (!prev || dt <= 0) {
      this.lastPos = { ...curr };
      return;
    }
    const dist = Math.hypot(curr.x - prev.x, curr.z - prev.z);
    const speed = dist / dt;
    this.speedSamples.push(speed);
    if (this.speedSamples.length > 30) this.speedSamples.shift();

    if (speed > maxSpeed * 1.8) {
      this.flags.push({ type: 'speed', value: speed, t: performance.now() });
    }
    if (curr.y < -50 || curr.y > 200) {
      this.flags.push({ type: 'position', value: curr.y, t: performance.now() });
    }
    // NaN
    if (!Number.isFinite(curr.x) || !Number.isFinite(curr.y) || !Number.isFinite(curr.z)) {
      this.flags.push({ type: 'nan', t: performance.now() });
    }

    // keep last 20 flags
    if (this.flags.length > 20) this.flags.shift();
  }

  avgSpeed() {
    if (!this.speedSamples.length) return 0;
    return this.speedSamples.reduce((a, b) => a + b, 0) / this.speedSamples.length;
  }

  report() {
    return {
      flags: this.flags.length,
      last: this.flags[this.flags.length - 1] || null,
      avgSpeed: +this.avgSpeed().toFixed(2),
    };
  }
}

// ------------------------------------------------------------
// Netgraph UI data
// ------------------------------------------------------------
export class NetGraph {
  constructor() {
    this.pings = [];
    this.losses = [];
    this.max = 60;
    this.tickRate = 20;
    this.interpMs = 100;
  }

  pushPing(ms) {
    this.pings.push(ms);
    if (this.pings.length > this.max) this.pings.shift();
  }

  pushLoss(pct) {
    this.losses.push(pct);
    if (this.losses.length > this.max) this.losses.shift();
  }

  avgPing() {
    if (!this.pings.length) return 0;
    return this.pings.reduce((a, b) => a + b, 0) / this.pings.length;
  }

  quality() {
    const p = this.avgPing();
    if (p < 30) return { label: 'Отлично', color: '#4f4', cls: 'good' };
    if (p < 60) return { label: 'Хорошо', color: '#8f8', cls: 'ok' };
    if (p < 100) return { label: 'Средне', color: '#ff4', cls: 'warn' };
    return { label: 'Плохо', color: '#f44', cls: 'bad' };
  }

  draw(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x, y, w, h);
    // ping line
    if (this.pings.length > 1) {
      ctx.strokeStyle = this.quality().color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const maxP = Math.max(120, ...this.pings);
      this.pings.forEach((p, i) => {
        const px = x + (i / (this.max - 1)) * w;
        const py = y + h - (p / maxP) * h;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '10px monospace';
    ctx.fillText(`${this.avgPing().toFixed(0)}ms`, x + 4, y + 12);
    ctx.restore();
  }
}
