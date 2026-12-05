// ============================================================
// ARENA STRIKE — procedural audio engine (Feature #59)
// All sounds are synthesized with WebAudio — zero asset files.
// ============================================================
// Feature map:
//   #59 AUDIO_SYNTH      — this engine
//   #60 SND_HEADSHOT     — ping on headshot
//   #61 SND_RELOAD       — magazine / bolt sounds
//   #62 SND_FOOTSTEPS    — surface-aware steps
//   #63 MUSIC            — generative ambient loop

let ctx = null;
let masterGain = null;
let musicGain = null;
let sfxGain = null;
let musicTimer = null;
let noiseBuffer = null;
let currentSurface = 'metal';
let lastStep = 0;

export function initAudio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  masterGain = ctx.createGain();
  masterGain.gain.value = 0.8;
  masterGain.connect(ctx.destination);

  musicGain = ctx.createGain();
  musicGain.gain.value = 0.4;
  musicGain.connect(masterGain);

  sfxGain = ctx.createGain();
  sfxGain.gain.value = 0.9;
  sfxGain.connect(masterGain);

  // shared white-noise buffer (2s)
  const len = ctx.sampleRate * 2;
  noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

  return ctx;
}

export function resumeAudio() {
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

export function setVolumes({ master = 0.8, music = 0.4, sfx = 0.9 } = {}) {
  if (!ctx) return;
  masterGain.gain.value = master;
  musicGain.gain.value = music;
  sfxGain.gain.value = sfx;
}

// ---------- helpers ----------
function env(gainNode, t0, peak, attack, decay, sustain = 0, hold = 0, release = 0) {
  const g = gainNode.gain;
  g.cancelScheduledValues(t0);
  g.setValueAtTime(0.0001, t0);
  g.linearRampToValueAtTime(peak, t0 + attack);
  if (hold > 0) g.setValueAtTime(peak, t0 + attack + hold);
  g.linearRampToValueAtTime(Math.max(sustain, 0.0001), t0 + attack + hold + decay);
  if (release > 0) g.linearRampToValueAtTime(0.0001, t0 + attack + hold + decay + release);
}

function noiseSrc(dur) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer;
  s.loop = dur > 1.9;
  return s;
}

function osc(type, freq) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  return o;
}

function filter(type, freq, q = 1) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

// ---------- weapon sounds ----------
// Feature #59: one synthesized voice per weapon class
const WEAPON_VOICES = {
  pistol(t0) {
    // sharp crack: noise burst + short sine thump
    const n = noiseSrc(0.15);
    const nf = filter('bandpass', 1800, 1.2);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.55, 0.002, 0.08, 0, 0, 0.05);
    n.start(t0); n.stop(t0 + 0.2);

    const o = osc('square', 220);
    const og = ctx.createGain();
    o.connect(og); og.connect(sfxGain);
    o.frequency.setValueAtTime(220, t0);
    o.frequency.exponentialRampToValueAtTime(60, t0 + 0.1);
    env(og, t0, 0.4, 0.002, 0.1);
    o.start(t0); o.stop(t0 + 0.15);
  },
  smg(t0) {
    const n = noiseSrc(0.1);
    const nf = filter('highpass', 900, 0.8);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.4, 0.002, 0.05, 0, 0, 0.03);
    n.start(t0); n.stop(t0 + 0.12);

    const o = osc('sawtooth', 340);
    const og = ctx.createGain();
    const lp = filter('lowpass', 2200, 1);
    o.connect(lp); lp.connect(og); og.connect(sfxGain);
    o.frequency.setValueAtTime(340, t0);
    o.frequency.exponentialRampToValueAtTime(90, t0 + 0.07);
    env(og, t0, 0.3, 0.002, 0.06);
    o.start(t0); o.stop(t0 + 0.1);
  },
  rifle(t0) {
    const n = noiseSrc(0.18);
    const nf = filter('bandpass', 1200, 0.9);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.6, 0.003, 0.1, 0, 0, 0.06);
    n.start(t0); n.stop(t0 + 0.22);

    const o = osc('square', 160);
    const og = ctx.createGain();
    o.connect(og); og.connect(sfxGain);
    o.frequency.setValueAtTime(160, t0);
    o.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
    env(og, t0, 0.5, 0.003, 0.12);
    o.start(t0); o.stop(t0 + 0.18);
  },
  lmg(t0) {
    // deeper, longer body
    const n = noiseSrc(0.22);
    const nf = filter('lowpass', 2600, 0.7);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.55, 0.004, 0.14, 0, 0, 0.07);
    n.start(t0); n.stop(t0 + 0.26);

    const o = osc('sawtooth', 110);
    const og = ctx.createGain();
    o.connect(og); og.connect(sfxGain);
    o.frequency.setValueAtTime(110, t0);
    o.frequency.exponentialRampToValueAtTime(40, t0 + 0.15);
    env(og, t0, 0.5, 0.004, 0.15);
    o.start(t0); o.stop(t0 + 0.22);
  },
  shotgun(t0) {
    // big boom: full-spectrum noise + sub thump
    const n = noiseSrc(0.4);
    const nf = filter('lowpass', 4000, 0.5);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.9, 0.004, 0.25, 0, 0, 0.15);
    n.start(t0); n.stop(t0 + 0.45);

    const o = osc('sine', 70);
    const og = ctx.createGain();
    o.connect(og); og.connect(sfxGain);
    o.frequency.setValueAtTime(70, t0);
    o.frequency.exponentialRampToValueAtTime(30, t0 + 0.3);
    env(og, t0, 0.8, 0.005, 0.3);
    o.start(t0); o.stop(t0 + 0.4);
  },
  sniper(t0) {
    // crack + long tail
    const n = noiseSrc(0.5);
    const nf = filter('highpass', 400, 0.6);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 1.0, 0.002, 0.08, 0.15, 0.05, 0.35);
    n.start(t0); n.stop(t0 + 0.55);

    const o = osc('sawtooth', 90);
    const og = ctx.createGain();
    const lp = filter('lowpass', 800, 1);
    o.connect(lp); lp.connect(og); og.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(35, t0 + 0.4);
    env(og, t0, 0.6, 0.003, 0.4);
    o.start(t0); o.stop(t0 + 0.5);
  },
  revolver(t0) {
    WEAPON_VOICES.pistol(t0);
    const n = noiseSrc(0.3);
    const nf = filter('bandpass', 700, 0.8);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0 + 0.02, 0.5, 0.005, 0.2);
    n.start(t0 + 0.02); n.stop(t0 + 0.35);
  },
  rocket(t0) {
    // launch whoosh
    const n = noiseSrc(0.6);
    const nf = filter('bandpass', 500, 2);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    nf.frequency.setValueAtTime(200, t0);
    nf.frequency.exponentialRampToValueAtTime(1600, t0 + 0.5);
    env(ng, t0, 0.7, 0.05, 0.45);
    n.start(t0); n.stop(t0 + 0.65);

    const o = osc('sawtooth', 80);
    const og = ctx.createGain();
    o.connect(og); og.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(200, t0 + 0.4);
    env(og, t0, 0.35, 0.05, 0.4);
    o.start(t0); o.stop(t0 + 0.6);
  },
  explosion(t0, size = 1) {
    const n = noiseSrc(1.2);
    const nf = filter('lowpass', 900 * size, 0.5);
    const ng = ctx.createGain();
    n.connect(nf); nf.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 1.0, 0.01, 0.7, 0, 0, 0.4);
    n.start(t0); n.stop(t0 + 1.3);

    const o = osc('sine', 55);
    const og = ctx.createGain();
    o.connect(og); og.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(25, t0 + 0.8);
    env(og, t0, 0.9, 0.01, 0.8);
    o.start(t0); o.stop(t0 + 1.0);
  },
};

// ---------- UI / feedback sounds ----------
const UI_VOICES = {
  click() {
    const t0 = ctx.currentTime;
    const o = osc('square', 900);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    env(g, t0, 0.15, 0.005, 0.05);
    o.start(t0); o.stop(t0 + 0.08);
  },
  hit(t0) {
    const o = osc('square', 700);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    env(g, t0, 0.25, 0.003, 0.06);
    o.start(t0); o.stop(t0 + 0.09);
  },
  headshot(t0) {
    // Feature #60: bright double-ping
    const o = osc('sine', 1400);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    o.frequency.setValueAtTime(1400, t0);
    o.frequency.exponentialRampToValueAtTime(2200, t0 + 0.08);
    env(g, t0, 0.35, 0.004, 0.12);
    o.start(t0); o.stop(t0 + 0.18);

    const o2 = osc('sine', 2100);
    const g2 = ctx.createGain();
    o2.connect(g2); g2.connect(sfxGain);
    env(g2, t0 + 0.07, 0.28, 0.004, 0.15);
    o2.start(t0 + 0.07); o2.stop(t0 + 0.28);
  },
  kill() {
    const t0 = ctx.currentTime;
    const notes = [523, 659, 784];
    notes.forEach((f, i) => {
      const o = osc('triangle', f);
      const g = ctx.createGain();
      o.connect(g); g.connect(sfxGain);
      env(g, t0 + i * 0.06, 0.3, 0.01, 0.15);
      o.start(t0 + i * 0.06); o.stop(t0 + i * 0.06 + 0.2);
    });
  },
  multikill(n) {
    const t0 = ctx.currentTime;
    const base = 440 * Math.pow(1.122, Math.min(n, 10));
    const o = osc('sawtooth', base);
    const g = ctx.createGain();
    const lp = filter('lowpass', 3000, 1);
    o.connect(lp); lp.connect(g); g.connect(sfxGain);
    env(g, t0, 0.4, 0.01, 0.3);
    o.start(t0); o.stop(t0 + 0.4);

    const o2 = osc('sine', base * 2);
    const g2 = ctx.createGain();
    o2.connect(g2); g2.connect(sfxGain);
    env(g2, t0 + 0.05, 0.25, 0.01, 0.25);
    o2.start(t0 + 0.05); o2.stop(t0 + 0.4);
  },
  reload_start() {
    // Feature #61: mag-out click
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.1);
    const f = filter('bandpass', 2500, 4);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    env(g, t0, 0.4, 0.002, 0.06);
    n.start(t0); n.stop(t0 + 0.1);
  },
  reload_end() {
    // mag-in + bolt
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.08);
    const f = filter('bandpass', 1800, 3);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    env(g, t0, 0.5, 0.002, 0.05);
    n.start(t0); n.stop(t0 + 0.09);

    const n2 = noiseSrc(0.12);
    const f2 = filter('bandpass', 900, 2);
    const g2 = ctx.createGain();
    n2.connect(f2); f2.connect(g2); g2.connect(sfxGain);
    env(g2, t0 + 0.1, 0.45, 0.004, 0.08);
    n2.start(t0 + 0.1); n2.stop(t0 + 0.25);
  },
  dryfire() {
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.05);
    const f = filter('bandpass', 3500, 6);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    env(g, t0, 0.3, 0.001, 0.03);
    n.start(t0); n.stop(t0 + 0.06);
  },
  hurt() {
    const t0 = ctx.currentTime;
    const o = osc('sawtooth', 180);
    const g = ctx.createGain();
    const lp = filter('lowpass', 600, 1);
    o.connect(lp); lp.connect(g); g.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(90, t0 + 0.25);
    env(g, t0, 0.5, 0.01, 0.25);
    o.start(t0); o.stop(t0 + 0.35);
  },
  death() {
    const t0 = ctx.currentTime;
    const o = osc('sawtooth', 140);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(35, t0 + 1.2);
    env(g, t0, 0.6, 0.05, 1.2);
    o.start(t0); o.stop(t0 + 1.5);

    const n = noiseSrc(1.0);
    const f = filter('lowpass', 400, 0.7);
    const ng = ctx.createGain();
    n.connect(f); f.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.3, 0.1, 0.9);
    n.start(t0); n.stop(t0 + 1.1);
  },
  wave_start() {
    const t0 = ctx.currentTime;
    [220, 277, 330].forEach((f, i) => {
      const o = osc('sawtooth', f);
      const g = ctx.createGain();
      const lp = filter('lowpass', 2000, 1);
      o.connect(lp); lp.connect(g); g.connect(sfxGain);
      env(g, t0 + i * 0.15, 0.35, 0.05, 0.4);
      o.start(t0 + i * 0.15); o.stop(t0 + i * 0.15 + 0.6);
    });
  },
  wave_clear() {
    const t0 = ctx.currentTime;
    [392, 494, 587, 784].forEach((f, i) => {
      const o = osc('triangle', f);
      const g = ctx.createGain();
      o.connect(g); g.connect(sfxGain);
      env(g, t0 + i * 0.1, 0.3, 0.02, 0.3);
      o.start(t0 + i * 0.1); o.stop(t0 + i * 0.1 + 0.4);
    });
  },
  powerup() {
    const t0 = ctx.currentTime;
    const o = osc('sine', 600);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(1400, t0 + 0.3);
    env(g, t0, 0.3, 0.02, 0.3);
    o.start(t0); o.stop(t0 + 0.4);
  },
  pickup() {
    const t0 = ctx.currentTime;
    const o = osc('triangle', 880);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    o.frequency.exponentialRampToValueAtTime(1320, t0 + 0.1);
    env(g, t0, 0.25, 0.01, 0.12);
    o.start(t0); o.stop(t0 + 0.18);
  },
  achievement() {
    const t0 = ctx.currentTime;
    [659, 784, 988, 1319].forEach((f, i) => {
      const o = osc('triangle', f);
      const g = ctx.createGain();
      o.connect(g); g.connect(sfxGain);
      env(g, t0 + i * 0.09, 0.3, 0.01, 0.25);
      o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + 0.35);
    });
  },
  levelup() {
    const t0 = ctx.currentTime;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      const o = osc('square', f);
      const g = ctx.createGain();
      const lp = filter('lowpass', 4000, 1);
      o.connect(lp); lp.connect(g); g.connect(sfxGain);
      env(g, t0 + i * 0.08, 0.2, 0.01, 0.2);
      o.start(t0 + i * 0.08); o.stop(t0 + i * 0.08 + 0.3);
    });
  },
  explosion() {
    WEAPON_VOICES.explosion(ctx.currentTime);
  },
  lightning() {
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.8);
    const f = filter('highpass', 300, 0.5);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    env(g, t0, 0.7, 0.01, 0.6);
    n.start(t0); n.stop(t0 + 0.9);
  },
  dash() {
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.25);
    const f = filter('bandpass', 600, 1.5);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    f.frequency.exponentialRampToValueAtTime(2400, t0 + 0.2);
    env(g, t0, 0.4, 0.02, 0.2);
    n.start(t0); n.stop(t0 + 0.3);
  },
  grenade_throw() {
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.15);
    const f = filter('bandpass', 1200, 2);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    env(g, t0, 0.3, 0.02, 0.12);
    n.start(t0); n.stop(t0 + 0.2);
  },
  melee_swing() {
    const t0 = ctx.currentTime;
    const n = noiseSrc(0.15);
    const f = filter('bandpass', 800, 1);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    f.frequency.exponentialRampToValueAtTime(300, t0 + 0.12);
    env(g, t0, 0.35, 0.03, 0.12);
    n.start(t0); n.stop(t0 + 0.18);
  },
  melee_hit() {
    const t0 = ctx.currentTime;
    const o = osc('sine', 120);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    env(g, t0, 0.6, 0.002, 0.1);
    o.start(t0); o.stop(t0 + 0.15);

    const n = noiseSrc(0.08);
    const f = filter('lowpass', 1500, 1);
    const ng = ctx.createGain();
    n.connect(f); f.connect(ng); ng.connect(sfxGain);
    env(ng, t0, 0.4, 0.002, 0.06);
    n.start(t0); n.stop(t0 + 0.1);
  },
  footstep() {
    // Feature #62: surface-aware step
    const t0 = ctx.currentTime;
    const surf = {
      metal: { freq: 2200, q: 3, gain: 0.18, type: 'bandpass' },
      concrete: { freq: 900, q: 1, gain: 0.22, type: 'lowpass' },
      grass: { freq: 1600, q: 0.6, gain: 0.12, type: 'bandpass' },
      water: { freq: 3000, q: 0.5, gain: 0.2, type: 'lowpass' },
      wood: { freq: 700, q: 2, gain: 0.2, type: 'bandpass' },
    }[currentSurface] || { freq: 1000, q: 1, gain: 0.18, type: 'lowpass' };
    const n = noiseSrc(0.09);
    const f = filter(surf.type, surf.freq, surf.q);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(sfxGain);
    env(g, t0, surf.gain, 0.004, 0.06);
    n.start(t0); n.stop(t0 + 0.1);
  },
  empty_click() {
    UI_VOICES.dryfire();
  },
  error() {
    const t0 = ctx.currentTime;
    const o = osc('square', 220);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    env(g, t0, 0.2, 0.01, 0.15);
    o.start(t0); o.stop(t0 + 0.2);
  },
  buy() {
    const t0 = ctx.currentTime;
    const o = osc('triangle', 1047);
    const g = ctx.createGain();
    o.connect(g); g.connect(sfxGain);
    env(g, t0, 0.3, 0.01, 0.2);
    o.start(t0); o.stop(t0 + 0.25);
  },
};

// ---------- Feature #63: generative music ----------
// A dark ambient loop: slow bass drone + occasional arpeggio
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17]; // minor pentatonic-ish
const ROOT = 55; // A1

function startMusic() {
  if (!ctx || musicTimer) return;
  let step = 0;

  const drone = osc('sawtooth', ROOT);
  const drone2 = osc('sawtooth', ROOT * 1.005);
  const droneLp = filter('lowpass', 180, 2);
  const droneG = ctx.createGain();
  drone.connect(droneLp); drone2.connect(droneLp);
  droneLp.connect(droneG); droneG.connect(musicGain);
  droneG.gain.value = 0.12;
  drone.start(); drone2.start();

  // slow LFO on filter
  const lfo = osc('sine', 0.07);
  const lfoG = ctx.createGain();
  lfoG.gain.value = 60;
  lfo.connect(lfoG); lfoG.connect(droneLp.frequency);
  lfo.start();

  const beat = () => {
    if (!ctx) return;
    step++;
    const t0 = ctx.currentTime;

    // pad chord every 8 steps
    if (step % 8 === 1) {
      const chord = [0, 7, 12].map((s) => ROOT * 2 * Math.pow(2, s / 12));
      chord.forEach((f) => {
        const o = osc('triangle', f);
        const g = ctx.createGain();
        const lp = filter('lowpass', 700, 1);
        o.connect(lp); lp.connect(g); g.connect(musicGain);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.06, t0 + 2.5);
        g.gain.linearRampToValueAtTime(0.0001, t0 + 7.5);
        o.start(t0); o.stop(t0 + 8);
      });
    }

    // sparse arpeggio notes
    if (Math.random() < 0.35) {
      const deg = SCALE[(Math.random() * SCALE.length) | 0];
      const f = ROOT * 4 * Math.pow(2, deg / 12);
      const o = osc('triangle', f);
      const g = ctx.createGain();
      o.connect(g); g.connect(musicGain);
      env(g, t0, 0.05, 0.05, 1.5);
      o.start(t0); o.stop(t0 + 2);
    }

    // soft kick every 4
    if (step % 4 === 0) {
      const o = osc('sine', 90);
      const g = ctx.createGain();
      o.connect(g); g.connect(musicGain);
      o.frequency.exponentialRampToValueAtTime(40, t0 + 0.15);
      env(g, t0, 0.2, 0.005, 0.15);
      o.start(t0); o.stop(t0 + 0.25);
    }

    // hi-hat noise every step (very quiet)
    const n = noiseSrc(0.05);
    const f = filter('highpass', 8000, 1);
    const g = ctx.createGain();
    n.connect(f); f.connect(g); g.connect(musicGain);
    env(g, t0, step % 2 === 0 ? 0.03 : 0.015, 0.002, 0.04);
    n.start(t0); n.stop(t0 + 0.08);
  };

  musicTimer = setInterval(beat, 500); // 120 BPM half-time feel
}

function stopMusic() {
  if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}

// ---------- public API ----------
export function playWeapon(kind) {
  if (!ctx) return;
  const fn = WEAPON_VOICES[kind] || WEAPON_VOICES.rifle;
  fn(ctx.currentTime);
}

export function playExplosion(size = 1) {
  if (!ctx) return;
  WEAPON_VOICES.explosion(ctx.currentTime, size);
}

export function play(name, opts = {}) {
  if (!ctx) return;
  if (name.startsWith('weapon:')) {
    playWeapon(name.slice(7));
    return;
  }
  const fn = UI_VOICES[name];
  if (fn) fn(opts);
}

export function setSurface(s) { currentSurface = s; }

export function footstep() {
  if (!ctx) return;
  const now = performance.now();
  if (now - lastStep < 280) return;
  lastStep = now;
  UI_VOICES.footstep();
}

export function startMusicLoop() { startMusic(); }
export function stopMusicLoop() { stopMusic(); }

export function duckMusic(amount) {
  if (!musicGain) return;
  const t = ctx.currentTime;
  musicGain.gain.cancelScheduledValues(t);
  musicGain.gain.setValueAtTime(musicGain.gain.value, t);
  musicGain.gain.linearRampToValueAtTime(0.4 * (1 - amount), t + 0.1);
  musicGain.gain.linearRampToValueAtTime(0.4, t + 1.2);
}

// 3D-ish: attenuate by distance, simple stereo pan
export function playAt(name, distance, pan = 0) {
  if (!ctx) return;
  const vol = Math.max(0.05, 1 - distance / 50);
  if (vol < 0.05) return;
  // For simplicity route through sfxGain with temporary boost factor
  const old = sfxGain.gain.value;
  sfxGain.gain.value = old * vol;
  play(name);
  sfxGain.gain.value = old;
}

export function getAudioState() {
  return {
    ready: !!ctx,
    state: ctx ? ctx.state : 'none',
    music: !!musicTimer,
  };
}
