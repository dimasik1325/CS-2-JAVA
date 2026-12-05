// ============================================================
// ARENA STRIKE — audio design: music system, SFX bank,
// footsteps per surface, ducking, reverb zones, radio filter
// ============================================================

// ------------------------------------------------------------
// SFX identifiers & metadata
// ------------------------------------------------------------
export const SFX = {
  // weapons
  gunshot_ak47: { cat: 'weapon', vol: 0.9, pitch: [0.95, 1.05] },
  gunshot_m4a1: { cat: 'weapon', vol: 0.85, pitch: [0.97, 1.03] },
  gunshot_mp5: { cat: 'weapon', vol: 0.8, pitch: [1.0, 1.1] },
  gunshot_awp: { cat: 'weapon', vol: 1.0, pitch: [0.9, 1.0] },
  gunshot_m249: { cat: 'weapon', vol: 0.95, pitch: [0.92, 1.02] },
  gunshot_pistol: { cat: 'weapon', vol: 0.7, pitch: [1.0, 1.1] },
  gunshot_shotgun: { cat: 'weapon', vol: 1.0, pitch: [0.85, 0.95] },
  dryfire: { cat: 'weapon', vol: 0.5, pitch: [1.0, 1.0] },
  reload_start: { cat: 'weapon', vol: 0.6, pitch: [0.95, 1.05] },
  reload_mag_out: { cat: 'weapon', vol: 0.55, pitch: [0.9, 1.1] },
  reload_mag_in: { cat: 'weapon', vol: 0.6, pitch: [0.9, 1.1] },
  reload_bolt: { cat: 'weapon', vol: 0.65, pitch: [0.95, 1.05] },
  weapon_swap: { cat: 'weapon', vol: 0.5, pitch: [0.95, 1.05] },
  weapon_pickup: { cat: 'ui', vol: 0.6, pitch: [0.95, 1.05] },
  knife_swing: { cat: 'weapon', vol: 0.6, pitch: [1.0, 1.2] },
  knife_hit: { cat: 'weapon', vol: 0.7, pitch: [0.9, 1.1] },
  grenade_pin: { cat: 'weapon', vol: 0.5, pitch: [1.0, 1.0] },
  grenade_throw: { cat: 'weapon', vol: 0.55, pitch: [0.95, 1.05] },
  explosion: { cat: 'world', vol: 1.0, pitch: [0.85, 0.95] },

  // impacts
  impact_flesh: { cat: 'impact', vol: 0.55, pitch: [0.9, 1.15] },
  impact_concrete: { cat: 'impact', vol: 0.5, pitch: [0.9, 1.2] },
  impact_metal: { cat: 'impact', vol: 0.55, pitch: [1.0, 1.3] },
  impact_wood: { cat: 'impact', vol: 0.5, pitch: [0.9, 1.1] },
  impact_glass: { cat: 'impact', vol: 0.6, pitch: [1.1, 1.4] },
  impact_dirt: { cat: 'impact', vol: 0.45, pitch: [0.85, 1.05] },

  // footsteps
  step_concrete: { cat: 'step', vol: 0.4, pitch: [0.9, 1.1] },
  step_metal: { cat: 'step', vol: 0.45, pitch: [1.0, 1.2] },
  step_wood: { cat: 'step', vol: 0.4, pitch: [0.9, 1.1] },
  step_grass: { cat: 'step', vol: 0.35, pitch: [0.85, 1.05] },
  step_water: { cat: 'step', vol: 0.5, pitch: [0.9, 1.1] },
  step_sprint: { cat: 'step', vol: 0.55, pitch: [1.0, 1.15] },
  step_land: { cat: 'step', vol: 0.6, pitch: [0.85, 1.0] },

  // player
  player_hurt: { cat: 'player', vol: 0.7, pitch: [0.9, 1.1] },
  player_death: { cat: 'player', vol: 0.85, pitch: [0.9, 1.0] },
  heal: { cat: 'player', vol: 0.6, pitch: [1.0, 1.1] },
  armor_pickup: { cat: 'player', vol: 0.55, pitch: [1.0, 1.05] },
  powerup: { cat: 'player', vol: 0.7, pitch: [1.0, 1.15] },

  // enemies
  enemy_alert: { cat: 'enemy', vol: 0.55, pitch: [0.9, 1.1] },
  enemy_die: { cat: 'enemy', vol: 0.65, pitch: [0.85, 1.05] },
  enemy_shoot: { cat: 'enemy', vol: 0.6, pitch: [0.95, 1.08] },
  enemy_melee: { cat: 'enemy', vol: 0.6, pitch: [0.9, 1.1] },
  boss_roar: { cat: 'enemy', vol: 1.0, pitch: [0.8, 0.95] },

  // ui
  ui_click: { cat: 'ui', vol: 0.45, pitch: [0.95, 1.05] },
  ui_hover: { cat: 'ui', vol: 0.3, pitch: [1.0, 1.1] },
  ui_buy: { cat: 'ui', vol: 0.6, pitch: [1.0, 1.1] },
  ui_error: { cat: 'ui', vol: 0.5, pitch: [0.9, 1.0] },
  ui_levelup: { cat: 'ui', vol: 0.7, pitch: [1.0, 1.1] },
  ui_achievement: { cat: 'ui', vol: 0.75, pitch: [1.0, 1.05] },
  ui_wave_start: { cat: 'ui', vol: 0.7, pitch: [0.95, 1.05] },
  ui_wave_clear: { cat: 'ui', vol: 0.7, pitch: [1.0, 1.1] },
  ui_countdown: { cat: 'ui', vol: 0.6, pitch: [1.0, 1.0] },
  ui_multikill: { cat: 'ui', vol: 0.7, pitch: [1.0 + 0, 1.0] },
  ui_streak: { cat: 'ui', vol: 0.7, pitch: [1.0, 1.1] },
  kill_confirm: { cat: 'ui', vol: 0.55, pitch: [1.0, 1.1] },
  headshot: { cat: 'ui', vol: 0.6, pitch: [1.1, 1.25] },

  // world
  door_open: { cat: 'world', vol: 0.6, pitch: [0.9, 1.1] },
  door_close: { cat: 'world', vol: 0.6, pitch: [0.9, 1.1] },
  lever: { cat: 'world', vol: 0.55, pitch: [0.95, 1.05] },
  switch_on: { cat: 'world', vol: 0.5, pitch: [1.0, 1.1] },
  switch_off: { cat: 'world', vol: 0.5, pitch: [0.9, 1.0] },
  thunder: { cat: 'world', vol: 0.9, pitch: [0.7, 0.9] },
  wind_gust: { cat: 'world', vol: 0.4, pitch: [0.8, 1.2] },
  rain_loop: { cat: 'world', vol: 0.35, pitch: [0.95, 1.05], loop: true },
  fire_crackle: { cat: 'world', vol: 0.3, pitch: [0.9, 1.1], loop: true },
  ambient_indoor: { cat: 'world', vol: 0.2, pitch: [0.95, 1.05], loop: true },
  ambient_outdoor: { cat: 'world', vol: 0.25, pitch: [0.95, 1.05], loop: true },
};

// ------------------------------------------------------------
// Music system: layered adaptive tracks
// ------------------------------------------------------------
export const MUSIC_LAYERS = {
  menu: {
    name: 'Меню',
    bpm: 100,
    intensity: 0.3,
    layers: ['pad', 'bass_soft', 'perc_light'],
  },
  combat_low: {
    name: 'Бой (низкая)',
    bpm: 120,
    intensity: 0.6,
    layers: ['pad', 'bass', 'drums', 'lead_sub'],
  },
  combat_high: {
    name: 'Бой (высокая)',
    bpm: 140,
    intensity: 1.0,
    layers: ['pad', 'bass', 'drums', 'lead', 'stabs'],
  },
  boss: {
    name: 'Босс',
    bpm: 150,
    intensity: 1.0,
    layers: ['pad_dark', 'bass_dist', 'drums_hard', 'choir', 'lead'],
  },
  victory: {
    name: 'Победа',
    bpm: 110,
    intensity: 0.5,
    layers: ['pad', 'strings', 'brass'],
  },
  defeat: {
    name: 'Поражение',
    bpm: 70,
    intensity: 0.2,
    layers: ['pad_dark', 'piano'],
  },
};

// intensity0..1 maps to combat layers
export function musicStateFor({ inCombat, wave, boss, hpRatio }) {
  if (boss) return MUSIC_LAYERS.boss;
  if (!inCombat) return hpRatio < 0.3 ? MUSIC_LAYERS.combat_low : MUSIC_LAYERS.menu;
  const intensity = Math.min(1, (wave || 1) / 10 + (1 - (hpRatio ?? 1)) * 0.4);
  return intensity > 0.7 ? MUSIC_LAYERS.combat_high : MUSIC_LAYERS.combat_low;
}

// ------------------------------------------------------------
// Ducking: lower music/sfx when important events play
// ------------------------------------------------------------
export class AudioDucker {
  constructor() {
    this.ducks = new Map(); // bus -> {amount, until}
    this.master = 1;
    this.music = 1;
    this.sfx = 1;
    this.voice = 1;
  }

  duck(bus = 'music', amount = 0.5, ms = 800) {
    this.ducks.set(bus, { amount, until: performance.now() + ms });
  }

  // returns multipliers to apply this frame
  frame() {
    const now = performance.now();
    const out = {
      master: this.master,
      music: this.music,
      sfx: this.sfx,
      voice: this.voice,
    };
    for (const [bus, d] of this.ducks) {
      if (now > d.until) {
        this.ducks.delete(bus);
        continue;
      }
      if (bus in out) out[bus] *= 1 - d.amount;
    }
    return out;
  }
}

// ------------------------------------------------------------
// Reverb zones: indoor hall, tunnel, open arena
// ------------------------------------------------------------
export const REVERB_ZONES = [
  { id: 'open', name: 'Открытое', decay: 0.3, mix: 0.08, predelay: 0.01 },
  { id: 'arena', name: 'Арена', decay: 0.6, mix: 0.15, predelay: 0.02 },
  { id: 'hall', name: 'Зал', decay: 1.2, mix: 0.28, predelay: 0.03 },
  { id: 'tunnel', name: 'Тоннель', decay: 1.8, mix: 0.35, predelay: 0.04 },
  { id: 'small', name: 'Комната', decay: 0.5, mix: 0.18, predelay: 0.015 },
];

export function zoneAt(pos, mapId) {
  if (mapId === 'dungeon') {
    // deep corridors -> tunnel/hall
    if (pos.y < 0) return REVERB_ZONES[3];
    if (Math.abs(pos.x) > 15 || Math.abs(pos.z) > 15) return REVERB_ZONES[2];
    return REVERB_ZONES[4];
  }
  return REVERB_ZONES[0];
}

// ------------------------------------------------------------
// Footstep scheduler with surface + gait
// ------------------------------------------------------------
export class FootstepScheduler {
  constructor() {
    this.distAcc = 0;
    this.sprintDist = 2.2;
    this.walkDist = 2.8;
    this.crouchDist = 3.4;
    this.lastSide = 0;
    this.airborne = false;
    this.wasAirborne = false;
  }

  // returns 'left'|'right'|null this frame
  update(dt, moveSpeed, surfaceId, crouching, sprinting, grounded) {
    if (!grounded) {
      this.wasAirborne = true;
      return null;
    }

    // landing
    if (this.wasAirborne) {
      this.wasAirborne = false;
      this.distAcc = 0;
      return 'land';
    }

    if (moveSpeed < 0.5) {
      this.distAcc = 0;
      return null;
    }

    const stride = crouching ? this.crouchDist : sprinting ? this.sprintDist : this.walkDist;
    this.distAcc += moveSpeed * dt;

    if (this.distAcc >= stride) {
      this.distAcc -= stride;
      this.lastSide = 1 - this.lastSide;
      return this.lastSide ? 'left' : 'right';
    }
    return null;
  }

  sfxId(side, surfaceId, sprinting) {
    if (side === 'land') return 'step_land';
    const base = {
      metal: 'step_metal',
      concrete: 'step_concrete',
      stone: 'step_concrete',
      wood: 'step_wood',
      grass: 'step_grass',
      water: 'step_water',
    }[surfaceId] || 'step_concrete';
    if (sprinting && side) return 'step_sprint';
    return base;
  }
}

// ------------------------------------------------------------
// Radio filter for commander voice lines
// ------------------------------------------------------------
export function applyRadioFilter(audioCtx, source) {
  // bandpass + noise-ish via highpass/lowpass chain
  const hp = audioCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 500;
  hp.Q.value = 0.7;

  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2800;
  lp.Q.value = 0.7;

  const peaking = audioCtx.createBiquadFilter();
  peaking.type = 'peaking';
  peaking.frequency.value = 1800;
  peaking.gain.value = 6;
  peaking.Q.value = 1;

  source.connect(hp);
  hp.connect(lp);
  lp.connect(peaking);
  return peaking; // connect output onward
}

// ------------------------------------------------------------
// Procedural synth: simple beeps/chimes without assets
// ------------------------------------------------------------
export function synthBeep(audioCtx, { freq = 440, dur = 0.1, type = 'square', vol = 0.3 } = {}) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(vol, audioCtx.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + dur + 0.05);
}

export function synthUiClick(audioCtx) {
  synthBeep(audioCtx, { freq: 880, dur: 0.05, type: 'square', vol: 0.15 });
}

export function synthError(audioCtx) {
  synthBeep(audioCtx, { freq: 220, dur: 0.15, type: 'sawtooth', vol: 0.2 });
}

export function synthLevelUp(audioCtx) {
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => {
    setTimeout(() => synthBeep(audioCtx, { freq: f, dur: 0.12, type: 'triangle', vol: 0.25 }), i * 70);
  });
}

// ------------------------------------------------------------
// Distance attenuation helper (pan + volume)
// ------------------------------------------------------------
export function attenuate(dist, maxDist = 50, refDist = 5) {
  if (dist <= refDist) return { vol: 1, pan: 0 };
  const v = Math.max(0, 1 - (dist - refDist) / (maxDist - refDist));
  return { vol: v * v, pan: 0 }; // pan computed by caller from angle
}

export function panFromAngle(angleRad) {
  // -PI..PI -> -1..1
  return Math.max(-1, Math.min(1, Math.sin(angleRad)));
}

// ------------------------------------------------------------
// Sound category bus volumes (user settings)
// ------------------------------------------------------------
export const BUS_DEFAULTS = {
  master: 0.8,
  music: 0.5,
  sfx: 0.85,
  ui: 0.7,
  voice: 0.9,
  ambient: 0.6,
};

// ------------------------------------------------------------
// Weapon sound profile (which sample + variations)
// ------------------------------------------------------------
export const WEAPON_SND = {
  ak47: { shot: 'gunshot_ak47', tail: 'reverb_rifle', shells: 1 },
  m4a1: { shot: 'gunshot_m4a1', tail: 'reverb_rifle', shells: 1 },
  mp5: { shot: 'gunshot_mp5', tail: 'reverb_smg', shells: 1 },
  vector: { shot: 'gunshot_mp5', tail: 'reverb_smg', shells: 1, pitch: 1.1 },
  awm: { shot: 'gunshot_awp', tail: 'reverb_sniper', shells: 1 },
  m24: { shot: 'gunshot_awp', tail: 'reverb_sniper', shells: 1, pitch: 1.05 },
  m249: { shot: 'gunshot_m249', tail: 'reverb_lmg', shells: 2 },
  m870: { shot: 'gunshot_shotgun', tail: 'reverb_shotgun', shells: 1 },
  sp12: { shot: 'gunshot_shotgun', tail: 'reverb_shotgun', shells: 1, pitch: 1.08 },
  glock: { shot: 'gunshot_pistol', tail: 'reverb_pistol', shells: 1 },
  usp: { shot: 'gunshot_pistol', tail: 'reverb_pistol', shells: 1, suppressed: true },
  desert_eagle: { shot: 'gunshot_pistol', tail: 'reverb_pistol', shells: 1, pitch: 0.85, vol: 1.1 },
};

// ------------------------------------------------------------
// Ambient track selector by map/time
// ------------------------------------------------------------
export function ambientFor(mapId, isNight, weather) {
  if (mapId === 'dungeon') return 'ambient_indoor';
  if (weather === 'rain' || weather === 'storm') return 'rain_loop';
  return isNight ? 'ambient_outdoor' : 'ambient_outdoor';
}

// ------------------------------------------------------------
// Music intensity smoother
// ------------------------------------------------------------
export class MusicIntensity {
  constructor() {
    this.current = 0.3;
    this.target = 0.3;
    this.rate = 0.5;
  }

  set(v) {
    this.target = Math.max(0, Math.min(1, v));
  }

  update(dt) {
    this.current += (this.target - this.current) * Math.min(1, dt * this.rate);
    return this.current;
  }

  // which layer set to use
  layerKey(inCombat, boss) {
    if (boss) return 'boss';
    if (!inCombat) return this.current < 0.4 ? 'menu' : 'combat_low';
    return this.current > 0.7 ? 'combat_high' : 'combat_low';
  }
}
