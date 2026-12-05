// ============================================================
// ARENA STRIKE — "multiplayer": local bot lobbies, netcode
// simulation, lobby UI data, killcam-lite, ping system
// (offline stand-in for online modes — Feature #76/#77)
// ============================================================
import * as THREE from 'three';

// ------------------------------------------------------------
// Network simulation (artificial latency/jitter for bots)
// ------------------------------------------------------------
export class NetSim {
  constructor() {
    this.enabled = false;
    this.baseLatency = 0; // ms
    this.jitter = 0;
    this.loss = 0; // 0..1
    this.queue = [];
    this.tickRate = 20;
    this.tickAcc = 0;
  }

  configure({ latency = 0, jitter = 0, loss = 0, enabled = true } = {}) {
    this.baseLatency = latency;
    this.jitter = jitter;
    this.loss = loss;
    this.enabled = enabled;
  }

  // schedule an event to fire after simulated RTT/2
  send(payload, deliver) {
    if (!this.enabled) {
      deliver(payload);
      return;
    }
    if (Math.random() < this.loss) return; // dropped
    const delay = (this.baseLatency + (Math.random() * 2 - 1) * this.jitter) / 1000 / 2;
    this.queue.push({
      t: performance.now() + Math.max(0, delay) * 1000,
      payload,
      deliver,
    });
  }

  update() {
    if (!this.enabled) return;
    const now = performance.now();
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i];
      if (now >= q.t) {
        this.queue.splice(i, 1);
        try { q.deliver(q.payload); } catch (e) { /* ignore */ }
      }
    }
  }

  pingSample() {
    return this.baseLatency + (Math.random() * 2 - 1) * this.jitter;
  }
}

// ------------------------------------------------------------
// Lobby: team composition, ready check, map vote
// ------------------------------------------------------------
export const MAP_POOL = [
  { id: 'arena', name: 'Арена', size: 'Средняя', mode: 'DM / TDM' },
  { id: 'dungeon', name: 'Заброшенный подземелье', size: 'Большая', mode: 'TDM / Осада' },
];

export class Lobby {
  constructor() {
    this.players = [];
    this.mapVotes = new Map();
    this.state = 'open'; // open | ready | starting | closed
    this.countdown = 0;
    this.hostId = 0;
    this.maxPlayers = 8;
    this.teams = { red: [], blue: [] };
    this.settings = {
      friendlyFire: false,
      maxScore: 30,
      timeLimit: 300,
      botsFill: true,
    };
    this.roundId = 0;
  }

  addBot(name, skill = 0.5) {
    const id = this.players.length;
    const p = {
      id,
      name,
      isBot: true,
      skill,
      team: id % 2 === 0 ? 'red' : 'blue',
      ready: false,
      kills: 0,
      deaths: 0,
      ping: 0,
      loadout: randomLoadout(),
      skin: (Math.random() * 4) | 0,
    };
    this.players.push(p);
    this.teams[p.team].push(p);
    return p;
  }

  addHuman(name) {
    const id = this.players.length;
    const p = {
      id,
      name,
      isBot: false,
      skill: 1,
      team: this.teams.red.length <= this.teams.blue.length ? 'red' : 'blue',
      ready: false,
      kills: 0,
      deaths: 0,
      ping: 0,
      loadout: null,
      skin: 0,
    };
    this.players.push(p);
    this.teams[p.team].push(p);
    this.hostId = p.id;
    return p;
  }

  fillBots(n = 7) {
    const names = [
      'SPECTRE', 'Viper', 'Кобра', 'Ghost', 'Raven', 'Шторм',
      'Frost', 'Blaze', 'Hawk', 'Wolf', 'Кобра-2', 'Nomad',
    ];
    while (this.players.length < n && this.players.length < this.maxPlayers) {
      const name = names[(this.players.length * 3) % names.length]
        + (this.players.length > names.length ? this.players.length : '');
      this.addBot(name, 0.3 + Math.random() * 0.6);
    }
  }

  voteMap(playerId, mapId) {
    if (!MAP_POOL.find((m) => m.id === mapId)) return false;
    // one vote per player — remove old
    for (const [pid, mid] of this.mapVotes) {
      if (pid === playerId) this.mapVotes.delete(pid);
    }
    this.mapVotes.set(playerId, mapId);
    return true;
  }

  mapVoteResult() {
    const tally = new Map();
    for (const mid of this.mapVotes.values()) {
      tally.set(mid, (tally.get(mid) || 0) + 1);
    }
    let best = MAP_POOL[0].id;
    let bestN = -1;
    for (const [mid, n] of tally) {
      if (n > bestN) {
        bestN = n;
        best = mid;
      }
    }
    return best;
  }

  setReady(playerId, ready = true) {
    const p = this.players.find((x) => x.id === playerId);
    if (p) p.ready = ready;
    return this.allReady();
  }

  allReady() {
    return this.players.length >= 2 && this.players.every((p) => p.ready);
  }

  startCountdown(seconds = 5) {
    this.state = 'starting';
    this.countdown = seconds;
  }

  update(dt) {
    if (this.state === 'starting') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.state = 'closed';
        this.roundId++;
        return true; // go!
      }
    }
    return false;
  }

  scoreboard() {
    return this.players
      .slice()
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((p) => ({
        name: p.name,
        team: p.team,
        kills: p.kills,
        deaths: p.deaths,
        kd: p.deaths ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2),
        bot: p.isBot,
        ping: p.ping,
      }));
  }

  teamScore() {
    return {
      red: this.teams.red.reduce((s, p) => s + p.kills, 0),
      blue: this.teams.blue.reduce((s, p) => s + p.kills, 0),
    };
  }

  reset() {
    this.players = [];
    this.teams = { red: [], blue: [] };
    this.mapVotes.clear();
    this.state = 'open';
    this.countdown = 0;
    this.roundId = 0;
  }
}

function randomLoadout() {
  const primaries = ['ak47', 'm4a1', 'mp5', 'awm', 'm249', 'vector'];
  const secondaries = ['glock', 'usp', 'desert_eagle', 'usp'];
  const knives = ['knife_default', 'knife_bayonet', 'knife_karambit'];
  return {
    primary: primaries[(Math.random() * primaries.length) | 0],
    secondary: secondaries[(Math.random() * secondaries.length) | 0],
    knife: knives[(Math.random() * knives.length) | 0],
    perks: ['quickswitch', 'scavenger'].slice(0, 1 + ((Math.random() * 2) | 0)),
  };
}

// ------------------------------------------------------------
// Bot roster for deathmatch / team modes
// ------------------------------------------------------------
const BOT_NAMES = [
  'SPECTRE', 'Viper', 'Кобра', 'Ghost', 'Raven', 'Шторм',
  'Frost', 'Blaze', 'Hawk', 'Wolf', 'Nomad', 'Titan',
  'Sable', 'Ion', 'Rift', 'Клык', 'Шакал', 'Дух',
  'Cipher', 'Nova', 'Bolt', 'Ash', 'Ворон', 'Шквал',
];

const BOT_COLORS = [
  0xff4444, 0x44aaff, 0xffaa22, 0x66ff66,
  0xff66ff, 0x44ffff, 0xffffff, 0xff8800,
];

export class BotRoster {
  constructor() {
    this.used = new Set();
  }

  claimName(preferred) {
    if (preferred && !this.used.has(preferred)) {
      this.used.add(preferred);
      return preferred;
    }
    for (const n of BOT_NAMES) {
      if (!this.used.has(n)) {
        this.used.add(n);
        return n;
      }
    }
    const n = `Bot-${this.used.size + 1}`;
    this.used.add(n);
    return n;
  }

  release(name) {
    this.used.delete(name);
  }

  clear() {
    this.used.clear();
  }

  colorFor(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
    return BOT_COLORS[Math.abs(h) % BOT_COLORS.length];
  }
}

// ------------------------------------------------------------
// Killcam-lite: store last killer info + camera path
// ------------------------------------------------------------
export class KillCam {
  constructor() {
    this.active = false;
    this.timer = 0;
    this.duration = 2.5;
    this.killer = null;
    this.victimPos = new THREE.Vector3();
    this.killerPos = new THREE.Vector3();
    this.reason = '';
    this._savedCam = null;
  }

  trigger({ killer, victimPos, killerPos, reason = 'shot' }) {
    this.active = true;
    this.timer = 0;
    this.killer = killer ? { ...killer } : null;
    this.victimPos.copy(victimPos || new THREE.Vector3());
    this.killerPos.copy(killerPos || new THREE.Vector3());
    this.reason = reason;
    return true;
  }

  // returns true while overlay should show
  update(dt, camera) {
    if (!this.active) return false;
    this.timer += dt;
    const t = Math.min(1, this.timer / this.duration);

    if (camera && this.killer) {
      // slow orbit around victim body looking toward killer
      const center = this.victimPos;
      const dir = this.killerPos.clone().sub(center);
      const dist = Math.max(3, dir.length());
      const angle = t * 0.8;
      const camPos = center.clone().add(new THREE.Vector3(
        Math.cos(angle) * dist * 0.45,
        2.2 + t * 0.5,
        Math.sin(angle) * dist * 0.45,
      ));
      camera.position.lerp(camPos, 0.15);
      camera.lookAt(
        center.x,
        center.y + 1,
        center.z,
      );
    }

    if (this.timer >= this.duration) {
      this.active = false;
      return false;
    }
    return true;
  }

  hudText() {
    if (!this.active || !this.killer) return '';
    const t = Math.min(1, this.timer / this.duration);
    const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    return {
      text: `Вас убил ${this.killer.name} (${this.reason})`,
      alpha,
      progress: t,
    };
  }
}

// ------------------------------------------------------------
// Ping / spot system (tactical marker on map)
// ------------------------------------------------------------
export class SpotSystem {
  constructor() {
    this.spots = [];
    this.life = 6;
    this.maxSpots = 5;
  }

  ping(pos, ownerId = 0, kind = 'enemy') {
    // one spot per owner — replace
    this.spots = this.spots.filter((s) => s.owner !== ownerId);
    this.spots.push({
      pos: pos.clone(),
      owner: ownerId,
      kind,
      age: 0,
      id: Math.random().toString(36).slice(2),
    });
    if (this.spots.length > this.maxSpots) this.spots.shift();
    return this.spots[this.spots.length - 1];
  }

  update(dt) {
    for (let i = this.spots.length - 1; i >= 0; i--) {
      this.spots[i].age += dt;
      if (this.spots[i].age > this.life) this.spots.splice(i, 1);
    }
  }

  activeSpots() {
    return this.spots;
  }

  drawOnMinimap(ctx, worldToMap) {
    for (const s of this.spots) {
      const { x, y } = worldToMap(s.pos.x, s.pos.z);
      const fade = 1 - s.age / this.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.strokeStyle = s.kind === 'enemy' ? '#ff4444' : '#44ff88';
      ctx.lineWidth = 2;
      const r = 6 + Math.sin(s.age * 8) * 2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      // arrow down
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(x, y - r - 4);
      ctx.lineTo(x - 4, y - r - 10);
      ctx.lineTo(x + 4, y - r - 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

// ------------------------------------------------------------
// Post-match: medal awards (beyond missions)
// ------------------------------------------------------------
export const MEDALS = [
  { id: 'sharpshooter', name: 'Снайпер', icon: '🎯', test: (s) => s.headshots >= 10, desc: '10 хедшотов' },
  { id: 'unstoppable', name: 'Неудержимый', icon: '🔥', test: (s) => s.bestStreak >= 10, desc: 'Серия 10+' },
  { id: 'survivor', name: 'Выживший', icon: '❤️', test: (s) => s.hpLeft >= 90 && s.wave >= 5, desc: '5 волн с 90% HP' },
  { id: 'speedrunner', name: 'Скоростной', icon: '⚡', test: (s) => s.waveTime && s.waveTime < 20 && s.wave >= 3, desc: 'Волна < 20с' },
  { id: 'pacific', name: 'Мирный', icon: '☮️', test: (s) => s.wave >= 3 && s.damageTaken === 0, desc: '3 волны без урона' },
  { id: 'grenadier', name: 'Гренадёр', icon: '💣', test: (s) => (s.grenadeKills || 0) >= 5, desc: '5 убийств гранатой' },
  { id: 'melee_only', name: 'Ближний бой', icon: '🔪', test: (s) => (s.meleeKills || 0) >= 8, desc: '8 убийств ножом' },
  { id: 'pistolero', name: 'Пистолетчик', icon: '🔫', test: (s) => (s.pistolKills || 0) >= 10, desc: '10 убийств пистолетом' },
  { id: 'untouchable', name: 'Неприкасаемый', icon: '✨', test: (s) => s.perfectWaves >= 1, desc: 'Волна без смертей' },
  { id: 'wealthy', name: 'Богач', icon: '💰', test: (s) => (s.money || 0) >= 5000, desc: '5000$ за прогресс' },
];

export function evaluateMedals(stats) {
  return MEDALS.filter((m) => {
    try {
      return m.test(stats || {});
    } catch (e) {
      return false;
    }
  });
}

// ------------------------------------------------------------
// Team-colored nameplates data
// ------------------------------------------------------------
export function teamColor(team) {
  return team === 'red' ? 0xff5555 : team === 'blue' ? 0x5599ff : 0xffcc33;
}

export function teamColorCss(team) {
  return team === 'red' ? '#ff5555' : team === 'blue' ? '#5599ff' : '#ffcc33';
}
