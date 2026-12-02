// Процедурный звук на Web Audio API + реальная музыка (MP3-плейлист)
import { settings } from './settings.js';

// ---------------- Реальная музыка: локальные MP3-треки ----------------
// Файлы скачаны и помещены в src/audio/ — музыка играет из локальных
// файлов (без стриминга по ссылкам, поэтому не «пропадает»).
// Плейлист для игры: играет по кругу, пока не вернёмся в главное меню.
const GAME_MUSIC_URLS = [
  'audio/game1.mp3', // KREZUS - Skins (Ultra Slowed + Reverb)
  'audio/game2.mp3', // prodArvee - DEATH TANK
  'audio/game3.mp3', // Proof nation - MONTAGEM PÂNICO - SUPER SLOWED
  'audio/game4.mp3', // sa!nted - web.exe
];
// Одна песня в главном меню: играет по кругу, пока не выйдем из игры.
const MENU_MUSIC_URLS = [
  'audio/menu.mp3', // SCHWVFTY - PINNACLE (Super Slowed)
];

// Плеер для реальных MP3: плейлист по кругу или одна песня по кругу.
// Использует HTMLAudioElement — реальная музыка не идёт через Web Audio
// (кросс-оригинальные MP3 без CORS нельзя осмысленно обрабатывать),
// громкость регулируется через el.volume по настройке musicVol.
class TrackPlayer {
  constructor(engine) {
    this.e = engine;
    this.el = null;
    this.list = [];
    this.idx = 0;
    this._gesture = null;
    this.onFail = null; // callback, если все MP3 не грузятся
    this._errCount = 0;
    this._resumeOnFg = false;
    this._fadeId = 0;
  }
  _ensure() {
    if (this.el) return this.el;
    const el = new Audio();
    el.preload = 'auto';
    el.addEventListener('ended', () => this._advance());
    el.addEventListener('error', () => this._onError());
    el.addEventListener('playing', () => { this._errCount = 0; }); // треки грузятся — сбрасываем счётчик
    this.el = el;
    this.el.volume = this._vol();
    return el;
  }
  _onError() {
    this._errCount++;
    console.warn('[music] ошибка загрузки MP3 (', this._errCount, '):', this.list[this.idx]);
    // если все треки не грузятся — отступаем на процедурную музыку
    const need = Math.max(2, this.list.length);
    if (this._errCount >= need && this.onFail) {
      this.onFail();
      return;
    }
    this._advance(true);
  }
  _vol() {
    return Math.max(0, Math.min(1, (settings.musicVol ?? 0.55) * 0.7));
  }
  setVolume(v) {
    if (this.el) this.el.volume = Math.max(0, Math.min(1, v));
  }
  // одна песня — цикл native
  playLoop(urls) {
    this.list = (urls && urls.length ? urls : [urls]).slice();
    this.idx = 0;
    this._load(this.list[0], true);
  }
  // плейлист: по кругу, пока не остановим
  playPlaylist(urls) {
    this.list = urls.slice();
    this.idx = 0;
    this._load(this.list[0], false);
  }
  _load(url, loop) {
    const el = this._ensure();
    el.loop = loop;
    // громкость НЕ сбрасываем на 0: при переключении режима fadeOut уже
    // дал 0 и fadeIn поднимет его; при переходе к следующей песне плеера
    // volume уже на нужном уровне — иначе 2-я+ песни играли бы на 0 (тишина).
    el.src = url;
    if (this.e._appPaused) {
      this._resumeOnFg = true;
      try { el.pause(); } catch (e) {}
      return;
    }
    const p = el.play();
    if (p && p.catch) p.catch(() => this._gestureRetry());
  }
  _advance() {
    if (this.list.length === 0) return;
    this.idx = (this.idx + 1) % this.list.length; // по кругу
    this._load(this.list[this.idx], this.list.length === 1);
  }
  // автоплей может быть заблокирован до жеста пользователя — ждем клика/тапа
  _gestureRetry() {
    if (this._gesture) return;
    const tryPlay = () => {
      if (this.e._appPaused) return;
      const el = this.el;
      if (el && el.paused && this.list.length) {
        const p = el.play();
        if (p && p.catch) p.catch(() => {});
      }
      this._gesture = null;
      window.removeEventListener('pointerdown', tryPlay);
      window.removeEventListener('touchstart', tryPlay);
      window.removeEventListener('keydown', tryPlay);
    };
    this._gesture = tryPlay;
    window.addEventListener('pointerdown', tryPlay);
    window.addEventListener('touchstart', tryPlay, { passive: true });
    window.addEventListener('keydown', tryPlay);
  }
  pauseForBackground() {
    this._fadeId++;
    if (!this.el) {
      if (this.list.length) this._resumeOnFg = true;
      return;
    }
    if (!this.el.paused || this.list.length) this._resumeOnFg = true;
    try { this.el.pause(); } catch (e) {}
  }
  resumeFromBackground() {
    if (!this.el || !this.list.length) { this._resumeOnFg = false; return; }
    if (this._resumeOnFg || this.el.paused) {
      this._resumeOnFg = false;
      this.el.volume = this._vol();
      const p = this.el.play();
      if (p && p.catch) p.catch(() => this._gestureRetry());
    }
  }
  fadeOut(cb) {
    const el = this.el;
    if (!el || el.volume <= 0.001 || this.e._appPaused) {
      if (el) el.volume = 0;
      cb && cb();
      return;
    }
    const fid = ++this._fadeId;
    const from = el.volume, t0 = performance.now(), dur = 450;
    const step = () => {
      if (fid !== this._fadeId) return;
      const k = Math.min(1, (performance.now() - t0) / dur);
      el.volume = from * (1 - k);
      if (k < 1) requestAnimationFrame(step);
      else cb && cb();
    };
    requestAnimationFrame(step);
  }
  fadeIn() {
    const el = this.el;
    if (!el) return;
    const to = this._vol(), from = el.volume;
    if (this.e._appPaused) { el.volume = to; return; }
    if (from >= to - 0.001) { el.volume = to; return; }
    const fid = ++this._fadeId;
    const t0 = performance.now(), dur = 600;
    const step = () => {
      if (fid !== this._fadeId || this.e._appPaused) return;
      const k = Math.min(1, (performance.now() - t0) / dur);
      el.volume = from + (to - from) * k;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  stop() {
    this._fadeId++;
    this._resumeOnFg = false;
    if (!this.el) return;
    try { this.el.pause(); } catch (e) {}
    this.list = [];
    this.idx = 0;
  }
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this._appPaused = false;
    this.listener = { x: 0, z: 0, yaw: 0 };
    this.loops = {};
    this.music = null;
  }

  init() {
    if (this.ctx) { if (!this._appPaused && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.connect(this.master);
    // реверб для атмосферы
    this.reverb = c.createConvolver();
    this.reverb.buffer = this._impulse(2.2, 2.5);
    this.revGain = c.createGain(); this.revGain.gain.value = 0.25;
    this.reverb.connect(this.revGain); this.revGain.connect(this.master);
    // шумовой буфер
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.ready = true;
    this.music = new Music(this);
    this.music.real.setVolume(settings.musicVol * 0.7);
    if (!this._appPaused && c.state === 'suspended') c.resume();
  }

  setAppPaused(paused) {
    this._appPaused = !!paused;
    if (this._appPaused) {
      this.stopAllLoops();
      if (this.music?.real) this.music.real.pauseForBackground();
      if (this.ctx && this.ctx.state === 'running') {
        try { this.ctx.suspend(); } catch (e) {}
      }
    } else {
      if (this.ctx && this.ctx.state === 'suspended') {
        try { this.ctx.resume(); } catch (e) {}
      }
      if (this.music?.track && this.ctx) {
        this.music.nextTime = this.ctx.currentTime + 0.05;
      }
      if (this.music && (this.music.mode === 'menu' || this.music.mode === 'game')) {
        this.music.real.resumeFromBackground();
      }
    }
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.masterVol;
    this.sfx.gain.value = settings.sfxVol;
    this.mus.gain.value = settings.musicVol * 0.7;
    if (this.music && this.music.real) this.music.real.setVolume(settings.musicVol * 0.7);
  }

  _impulse(dur, decay) {
    const c = this.ctx, len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // громкость/панорама источника относительно слушателя
  spatial(pos) {
    if (!pos) return { vol: 1, pan: 0 };
    const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z;
    const dist = Math.hypot(dx, dz);
    const vol = Math.max(0, 1 / (1 + dist * 0.09)) * (dist > 70 ? 0 : 1);
    // угол относительно направления взгляда
    const ang = Math.atan2(dx, dz);
    const fwd = this.listener.yaw + Math.PI; // камера смотрит в -Z при yaw=0
    let rel = ang - fwd;
    const pan = -Math.sin(rel) * Math.min(1, dist / 4);
    return { vol, pan: Math.max(-1, Math.min(1, pan)) };
  }

  _out(pos, gain = 1, rev = 0.3) {
    const c = this.ctx;
    const g = c.createGain();
    const s = this.spatial(pos);
    g.gain.value = gain * s.vol;
    let node = g;
    if (c.createStereoPanner) {
      const p = c.createStereoPanner(); p.pan.value = s.pan; g.connect(p); node = p;
    }
    node.connect(this.sfx);
    if (rev > 0) { const r = c.createGain(); r.gain.value = rev; node.connect(r); r.connect(this.reverb); }
    return { g, vol: s.vol };
  }

  _noise(dest, t, dur, type, freq, q = 1, vol = 1, freqEnd = null) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
    return src;
  }

  _tone(dest, t, dur, type, f0, f1, vol = 1, attack = 0.002) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  // ---------- оружие ----------
  shot(snd, pos) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g, vol } = this._out(pos, snd.v ?? 1, snd.rev ?? 0.35);
    if (vol <= 0.01) return;
    const k = 0.92 + Math.random() * 0.16;
    this._noise(g, t, snd.d, 'lowpass', snd.f * k, 0.7, 0.9);
    this._noise(g, t, snd.d * 0.35, 'highpass', 2500, 0.5, 0.35);
    this._tone(g, t, snd.d * 0.8, 'sine', snd.p * k, snd.p * 0.3, 0.9);
    if (snd.tail) this._noise(g, t + 0.02, snd.tail, 'lowpass', 600, 0.5, 0.25);
    if (snd.mech) this._tone(g, t + snd.mech, 0.05, 'square', 1800, 900, 0.08);
  }
  melee(pos) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, 0.5, 0.05);
    this._noise(g, t, 0.18, 'bandpass', 900, 1.2, 0.8, 3500);
  }
  meleeHit(pos, heavy = false) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, heavy ? 0.9 : 0.7, 0.1);
    this._tone(g, t, 0.15, 'sine', heavy ? 140 : 200, 50, 1);
    this._noise(g, t, 0.12, 'lowpass', 1400, 1, 0.8);
    this.splat(pos, 0.6);
  }
  splat(pos, v = 0.5) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, v, 0.05);
    this._noise(g, t, 0.15, 'bandpass', 500 + Math.random() * 400, 2, 1, 200);
  }
  hitmarker() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.25, 0);
    this._tone(g, t, 0.05, 'square', 2400, 2000, 0.4);
  }
  headshot() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.35, 0);
    this._tone(g, t, 0.08, 'triangle', 1500, 1500, 0.6);
    this._tone(g, t + 0.06, 0.12, 'triangle', 2200, 2200, 0.5);
  }
  reload(stage = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.45, 0.05);
    const f = [1200, 700, 1600][stage % 3];
    this._tone(g, t, 0.06, 'square', f, f * 0.5, 0.3);
    this._noise(g, t, 0.07, 'bandpass', f * 2, 3, 0.6);
  }
  // звуки фаз перезарядки: magout, magin, bolt, slide, shell, open, close, pump, rocket, cloth
  reloadFx(kind) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.5, 0.06);
    switch (kind) {
      case 'magout': // защёлка + выскальзывающий магазин
        this._tone(g, t, 0.03, 'square', 2400, 1800, 0.25);
        this._noise(g, t + 0.02, 0.16, 'bandpass', 1800, 2, 0.5, 700);
        break;
      case 'magin': // глухой удар магазина и щелчок защёлки
        this._noise(g, t, 0.06, 'lowpass', 900, 1, 0.9);
        this._tone(g, t, 0.05, 'triangle', 320, 160, 0.5);
        this._tone(g, t + 0.05, 0.025, 'square', 3200, 2600, 0.3);
        this._noise(g, t + 0.05, 0.03, 'highpass', 4000, 1, 0.5);
        break;
      case 'bolt': // затвор назад-вперёд
        this._noise(g, t, 0.07, 'bandpass', 2600, 3, 0.7, 1200);
        this._tone(g, t, 0.03, 'square', 1400, 900, 0.25);
        this._noise(g, t + 0.13, 0.08, 'bandpass', 1500, 3, 0.9, 3000);
        this._tone(g, t + 0.13, 0.04, 'square', 900, 1800, 0.3);
        break;
      case 'slide': // затворная рама пистолета
        this._noise(g, t, 0.05, 'bandpass', 3000, 3, 0.6, 1500);
        this._noise(g, t + 0.09, 0.05, 'bandpass', 2200, 3, 0.8, 4000);
        this._tone(g, t + 0.09, 0.03, 'square', 1600, 2400, 0.25);
        break;
      case 'shell': // патрон в трубчатый магазин
        this._noise(g, t, 0.05, 'bandpass', 1400, 2, 0.6);
        this._tone(g, t + 0.02, 0.04, 'triangle', 700, 500, 0.35);
        this._tone(g, t + 0.05, 0.02, 'square', 2600, 2200, 0.15);
        break;
      case 'open': // переломить ствол / открыть барабан
        this._tone(g, t, 0.05, 'square', 1800, 1100, 0.25);
        this._noise(g, t, 0.12, 'bandpass', 1200, 2, 0.5, 600);
        break;
      case 'close':
        this._noise(g, t, 0.05, 'lowpass', 1200, 1, 0.8);
        this._tone(g, t, 0.05, 'square', 1100, 1900, 0.3);
        break;
      case 'pump': // цевьё назад-вперёд
        this._noise(g, t, 0.09, 'bandpass', 900, 2, 0.9, 1600);
        this._tone(g, t, 0.06, 'sawtooth', 300, 200, 0.2);
        this._noise(g, t + 0.16, 0.09, 'bandpass', 1600, 2, 1.0, 800);
        this._tone(g, t + 0.16, 0.05, 'square', 600, 400, 0.25);
        break;
      case 'rocket':
        this._noise(g, t, 0.3, 'bandpass', 600, 1.5, 0.6, 1400);
        this._tone(g, t + 0.28, 0.07, 'triangle', 220, 120, 0.6);
        break;
      default: // cloth / рука
        this._noise(g, t, 0.14, 'lowpass', 700, 0.7, 0.35);
    }
  }
  empty() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.4, 0);
    this._tone(g, t, 0.04, 'square', 2600, 2000, 0.25);
  }
  switchWeapon() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.35, 0);
    this._noise(g, t, 0.12, 'bandpass', 2000, 2, 0.5, 900);
    this._tone(g, t + 0.08, 0.05, 'square', 900, 600, 0.2);
  }
  explosion(pos, big = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, 1.3 * big, 0.6);
    this._noise(g, t, 1.6 * big, 'lowpass', 1800, 0.6, 1, 80);
    this._tone(g, t, 0.9, 'sine', 90, 25, 1.2);
    this._noise(g, t, 0.25, 'highpass', 1500, 0.4, 0.6);
  }
  rocket(pos) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, 0.9, 0.3);
    this._noise(g, t, 0.9, 'bandpass', 600, 1, 0.9, 2600);
    this._tone(g, t, 0.2, 'sine', 120, 50, 0.8);
  }
  grenadeThrow() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.4, 0);
    this._tone(g, t, 0.05, 'square', 3000, 2500, 0.2);
    this._noise(g, t + 0.05, 0.25, 'bandpass', 700, 1, 0.5, 2000);
  }
  bounce(pos) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, 0.3, 0.1);
    this._tone(g, t, 0.06, 'triangle', 900, 600, 0.5);
  }
  startLoop(name, kind) {
    if (!this.ready || this.loops[name]) return;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = c.createBiquadFilter();
    const g = c.createGain(); g.gain.value = 0;
    if (kind === 'flame') { f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6; g.gain.linearRampToValueAtTime(0.8, c.currentTime + 0.1); }
    else if (kind === 'spin') { f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 6; g.gain.linearRampToValueAtTime(0.25, c.currentTime + 0.2); }
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start();
    this.loops[name] = { src, g, f };
  }
  stopLoop(name) {
    const l = this.loops[name];
    if (!l) return;
    const t = this.ctx.currentTime;
    l.g.gain.cancelScheduledValues(t);
    l.g.gain.setValueAtTime(l.g.gain.value, t);
    l.g.gain.linearRampToValueAtTime(0, t + 0.15);
    l.src.stop(t + 0.2);
    delete this.loops[name];
  }
  stopAllLoops() { for (const k of Object.keys(this.loops)) this.stopLoop(k); }

  // ---------- зомби ----------
  groan(pos, pitch = 1, len = 1) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const { g, vol } = this._out(pos, 0.55, 0.4);
    if (vol < 0.02) return;
    const dur = (0.6 + Math.random() * 0.8) * len;
    const base = (70 + Math.random() * 40) * pitch;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (0.7 + Math.random() * 0.5), t + dur);
    const lfo = c.createOscillator(); lfo.frequency.value = 5 + Math.random() * 6;
    const lg = c.createGain(); lg.gain.value = base * 0.08; lfo.connect(lg); lg.connect(o.frequency);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 500 + Math.random() * 300; f1.Q.value = 4;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1100 + Math.random() * 500; f2.Q.value = 6;
    const eg = c.createGain();
    eg.gain.setValueAtTime(0.0001, t);
    eg.gain.exponentialRampToValueAtTime(0.9, t + 0.12);
    eg.gain.setValueAtTime(0.9, t + dur * 0.6);
    eg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f1); o.connect(f2); f1.connect(eg); f2.connect(eg); eg.connect(g);
    this._noise(g, t, dur, 'bandpass', 800, 1, 0.15);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }
  zombieHurt(pos, pitch = 1) { this.groan(pos, pitch * 1.4, 0.4); }
  zombieDie(pos, pitch = 1) {
    if (!this.ready) return;
    this.groan(pos, pitch * 0.8, 1.4);
    this.splat(pos, 0.7);
  }
  scream(pos) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const { g } = this._out(pos, 0.8, 0.6);
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(500, t); o.frequency.linearRampToValueAtTime(900, t + 0.4); o.frequency.linearRampToValueAtTime(400, t + 1.4);
    const lfo = c.createOscillator(); lfo.frequency.value = 18; const lg = c.createGain(); lg.gain.value = 60; lfo.connect(lg); lg.connect(o.frequency);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 2;
    const eg = c.createGain(); eg.gain.setValueAtTime(0.0001, t); eg.gain.exponentialRampToValueAtTime(0.7, t + 0.05); eg.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o.connect(f); f.connect(eg); eg.connect(g);
    o.start(t); lfo.start(t); o.stop(t + 1.6); lfo.stop(t + 1.6);
  }
  // Скример зомби — ОЧЕНЬ громкий. Прямая линия в destination (обход
  // sfx/master/компрессора), чтобы был на максимальной громкости без
  // сброса по настройкам. Многослойный рычащий крик + шок-удар.
  jumpScare() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const bus = c.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.exponentialRampToValueAtTime(1.0, t + 0.01);
    bus.connect(c.destination);

    // шок-удар (низкий тёрм) — старт джамп-скара
    const tk = c.createOscillator(); tk.type = 'sine';
    tk.frequency.setValueAtTime(160, t); tk.frequency.exponentialRampToValueAtTime(45, t + 0.35);
    const gk = c.createGain(); gk.gain.setValueAtTime(0.0001, t); gk.gain.exponentialRampToValueAtTime(1.1, t + 0.01); gk.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    tk.connect(gk); gk.connect(bus); tk.start(t); tk.stop(t + 0.45);
    this._noise(bus, t, 0.18, 'lowpass', 900, 0.7, 0.8, 200);

    // низкий рык (основной объём)
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(95, t); o1.frequency.linearRampToValueAtTime(42, t + 1.2);
    const g1 = c.createGain(); g1.gain.setValueAtTime(0.0001, t); g1.gain.exponentialRampToValueAtTime(0.95, t + 0.05); g1.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o1.connect(g1); g1.connect(bus); o1.start(t); o1.stop(t + 1.7);
    this._noise(bus, t, 1.5, 'lowpass', 1200, 0.7, 0.5, 160);

    // высокий крик — ОЧЕНЬ громкий
    const o2 = c.createOscillator(); o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(540, t); o2.frequency.linearRampToValueAtTime(1020, t + 0.35); o2.frequency.linearRampToValueAtTime(360, t + 1.4);
    const lfo = c.createOscillator(); lfo.frequency.value = 22; const lg = c.createGain(); lg.gain.value = 95; lfo.connect(lg); lg.connect(o2.frequency);
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1750; f2.Q.value = 2;
    const g2 = c.createGain(); g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(1.25, t + 0.04); g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o2.connect(f2); f2.connect(g2); g2.connect(bus); o2.start(t); lfo.start(t); o2.stop(t + 1.6); lfo.stop(t + 1.6);

    // второй голос — для ширины и интенсивности
    const o3 = c.createOscillator(); o3.type = 'sawtooth';
    o3.frequency.setValueAtTime(430, t + 0.05); o3.frequency.linearRampToValueAtTime(840, t + 0.4); o3.frequency.linearRampToValueAtTime(300, t + 1.3);
    const f3 = c.createBiquadFilter(); f3.type = 'bandpass'; f3.frequency.value = 950; f3.Q.value = 1.5;
    const g3 = c.createGain(); g3.gain.setValueAtTime(0.0001, t + 0.05); g3.gain.exponentialRampToValueAtTime(0.85, t + 0.1); g3.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o3.connect(f3); f3.connect(g3); g3.connect(bus); o3.start(t + 0.05); o3.stop(t + 1.5);

    // резкий стоп-лифт линии через 1.65с
    setTimeout(() => {
      try {
        bus.gain.cancelScheduledValues(c.currentTime);
        bus.gain.setValueAtTime(bus.gain.value, c.currentTime);
        bus.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.15);
        setTimeout(() => { try { bus.disconnect(); } catch (e) {} }, 300);
      } catch (e) {}
    }, 1650);
  }
  roar(pos) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const { g } = this._out(pos, 1.2, 0.7);
    this._tone(g, t, 2.0, 'sawtooth', 70, 40, 0.8, 0.2);
    this._tone(g, t, 2.0, 'sawtooth', 73, 38, 0.6, 0.2);
    this._noise(g, t, 2.0, 'lowpass', 900, 1, 0.7, 200);
  }
  spit(pos) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, 0.6, 0.2);
    this._noise(g, t, 0.3, 'bandpass', 1500, 2, 0.9, 400);
  }
  zombieAttack(pos) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(pos, 0.6, 0.1);
    this._noise(g, t, 0.15, 'bandpass', 1200, 1, 0.7, 500);
  }

  // ---------- игрок / интерфейс ----------
  playerHurt() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.6, 0.05);
    this._tone(g, t, 0.25, 'sawtooth', 220, 110, 0.4);
    this._noise(g, t, 0.15, 'lowpass', 600, 1, 0.7);
  }
  heartbeat() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.7, 0);
    this._tone(g, t, 0.15, 'sine', 60, 40, 1);
    this._tone(g, t + 0.22, 0.15, 'sine', 55, 38, 0.8);
  }
  pickup(kind = 'ammo') {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.35, 0.1);
    const notes = kind === 'money' ? [1318, 1760] : kind === 'health' ? [523, 659, 784] : [880, 1175];
    notes.forEach((n, i) => this._tone(g, t + i * 0.06, 0.15, 'triangle', n, n, 0.6));
  }
  buy() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.45, 0.1);
    this._tone(g, t, 0.08, 'square', 1046, 1046, 0.25);
    this._tone(g, t + 0.08, 0.3, 'triangle', 1568, 1568, 0.5);
    this._noise(g, t, 0.1, 'highpass', 5000, 1, 0.3);
  }
  denied() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.4, 0);
    this._tone(g, t, 0.12, 'square', 220, 200, 0.3);
    this._tone(g, t + 0.13, 0.18, 'square', 160, 150, 0.3);
  }
  uiHover() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.12, 0);
    this._tone(g, t, 0.04, 'triangle', 1800, 1800, 0.4);
  }
  uiClick() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.3, 0.05);
    this._tone(g, t, 0.07, 'square', 600, 300, 0.35);
  }
  waveStart() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.6, 0.8);
    this._tone(g, t, 1.8, 'sawtooth', 110, 104, 0.4, 0.3);
    this._tone(g, t, 1.8, 'sawtooth', 164, 156, 0.3, 0.3);
    this._tone(g, t, 0.6, 'sine', 55, 30, 1);
  }
  waveClear() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 0.5, 0.6);
    [523, 659, 784, 1046].forEach((n, i) => this._tone(g, t + i * 0.12, 0.5, 'triangle', n, n, 0.5));
  }
  splashHit() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const { g } = this._out(null, 1, 0.9);
    this._tone(g, t, 2.5, 'sine', 50, 28, 1.2);
    this._noise(g, t, 2.5, 'lowpass', 1200, 0.5, 0.8, 60);
    this._tone(g, t, 3, 'sawtooth', 55, 52, 0.3, 0.4);
  }
}

// ---------------- Музыка: простой секвенсор ----------------
const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // midi -> Hz

const TRACKS = {
  menu: {
    bpm: 66, steps: 64,
    chords: [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 56]],
    arp: [69, 72, 76, 72, 71, 72, 69, 64],
    drums: false,
  },
  game: {
    bpm: 112, steps: 32,
    chords: [[45, 52, 57], [45, 52, 57], [41, 48, 53], [43, 50, 55]],
    bass: [33, 0, 33, 33, 0, 33, 36, 0, 33, 0, 33, 33, 0, 31, 32, 0],
    lead: [69, 0, 0, 72, 0, 0, 71, 0, 69, 0, 0, 0, 64, 0, 65, 0],
    drums: true,
  },
  boss: {
    bpm: 140, steps: 32,
    chords: [[40, 47, 52], [41, 48, 53], [40, 47, 52], [46, 53, 58]],
    bass: [28, 28, 0, 28, 29, 0, 28, 28, 0, 28, 31, 0, 29, 28, 0, 34],
    lead: [64, 0, 65, 0, 64, 0, 70, 0, 69, 0, 65, 0, 64, 0, 0, 0],
    drums: true, heavy: true,
  },
  gameover: {
    bpm: 50, steps: 32,
    chords: [[45, 48, 52], [44, 47, 52], [41, 45, 48], [40, 44, 47]],
    arp: [76, 0, 72, 0, 71, 0, 68, 0],
    drums: false,
  },
};

class Music {
  constructor(engine) {
    this.e = engine;
    this.track = null;
    this.step = 0;
    this.nextTime = 0;
    this.bus = null;
    this.trackName = null;
    this.mode = null; // 'menu' | 'game' | 'gameover' | null
    this._token = 0;
    this.real = new TrackPlayer(engine);
    this.timer = setInterval(() => this._tick(), 25);
  }
  // menu — одна песня по кругу; game — плейлист по кругу;
  // boss продолжает плейлист (не перезапускает); gameover — процедурный трек.
  play(name) {
    if (name === 'menu') {
      if (this.mode === 'menu') return;
      this._switchReal(false, MENU_MUSIC_URLS);
      return;
    }
    if (name === 'game' || name === 'boss') {
      if (this.mode === 'game') return; // волны/боссы не перезапускают плейлист
      this._switchReal(true, GAME_MUSIC_URLS);
      return;
    }
    if (name === 'gameover') {
      if (this.mode === 'gameover') return;
      this._switchProcedural('gameover');
      return;
    }
    if (!name || name === 'none') {
      this.stop();
      return;
    }
    const tr = TRACKS[name];
    if (!tr) { this.track = null; this.bus = null; this.mode = null; return; }
    this._switchProcedural(name);
  }
  // новый заход — всегда перезапускаем плейлист с первой песни
  startGameMusic() {
    this._switchReal(true, GAME_MUSIC_URLS);
  }
  _switchReal(playlist, urls) {
    this._killProceduralBus();
    this.mode = playlist ? 'game' : 'menu';
    this.track = null; this.bus = null;
    this.trackName = playlist ? 'game' : 'menu';
    // если MP3 не грузятся — отступить на процедурную музыку, чтобы
    // музыка никогда не «пропадала»
    this.real.onFail = () => this._fallbackProcedural(playlist);
    this.real._errCount = 0;
    const token = ++this._token;
    this.real.fadeOut(() => {
      if (token !== this._token) return; // устарел — уже переключились
      if (playlist) this.real.playPlaylist(urls);
      else this.real.playLoop(urls);
      this.real.fadeIn();
    });
  }
  // Отступ на процедурную музыку, если реальные MP3 недоступны
  _fallbackProcedural(playlist) {
    console.warn('[music] реальная музыка не загрузилась — включаю процедурную');
    this._token++;
    this.real.stop();
    this.real.onFail = null;
    this.mode = null;
    this._switchProcedural(playlist ? 'game' : 'menu');
  }
  _switchProcedural(name) {
    const token = ++this._token;
    this.real.fadeOut(() => { if (token === this._token) this.real.stop(); });
    this.mode = name;
    this.trackName = name;
    this._procStart(name);
  }
  _procStart(name) {
    const c = this.e.ctx;
    const tr = TRACKS[name];
    if (!tr) { this.track = null; this.bus = null; return; }
    this.track = tr;
    const t = c.currentTime;
    this.bus = c.createGain();
    this.bus.gain.setValueAtTime(0, t);
    this.bus.gain.linearRampToValueAtTime(1, t + 1.5);
    this.bus.connect(this.e.mus);
    const r = c.createGain(); r.gain.value = 0.35; this.bus.connect(r); r.connect(this.e.reverb);
    this.step = 0;
    this.nextTime = t + 0.1;
  }
  _killProceduralBus() {
    if (!this.bus) return;
    const c = this.e.ctx;
    const old = this.bus;
    const t = c.currentTime;
    old.gain.cancelScheduledValues(t);
    old.gain.setValueAtTime(old.gain.value, t);
    old.gain.linearRampToValueAtTime(0, t + 0.4);
    setTimeout(() => old.disconnect(), 600);
    this.bus = null;
  }
  stop() {
    this._token++;
    this._killProceduralBus();
    this.mode = null;
    this.track = null; this.bus = null;
    this.trackName = null;
    this.real.fadeOut(() => this.real.stop());
  }
  _tick() {
    if (this.e._appPaused) return;
    const c = this.e.ctx;
    if (!c || !this.track || !this.bus) return;
    const tr = this.track;
    const spb = 60 / tr.bpm / 4; // 16-е ноты
    while (this.nextTime < c.currentTime + 0.15) {
      this._schedule(this.step, this.nextTime, spb);
      this.nextTime += spb;
      this.step = (this.step + 1) % (tr.steps * 4);
    }
  }
  _schedule(s, t, spb) {
    const tr = this.track, b = this.bus, e = this.e;
    const bar = Math.floor(s / 16);
    const chord = tr.chords[bar % tr.chords.length];
    const inBar = s % 16;
    if (inBar === 0) this._pad(chord, t, spb * 16);
    if (tr.arp) {
      if (s % 2 === 0) {
        const n = tr.arp[(s / 2) % tr.arp.length];
        if (n) this._bell(N(n + (bar % 4 === 3 ? -2 : 0)), t, spb * 6, 0.12);
      }
    }
    if (tr.bass) {
      const n = tr.bass[inBar];
      if (n) this._bass(N(n + (chord[0] - tr.chords[0][0])), t, spb * 0.9);
    }
    if (tr.lead && bar % 2 === 1) {
      const n = tr.lead[inBar];
      if (n) this._bell(N(n), t, spb * 3, 0.08);
    }
    if (tr.drums) {
      const kick = tr.heavy ? [0, 3, 6, 8, 11, 14] : [0, 6, 8, 10];
      if (kick.includes(inBar)) this._kick(t);
      if (inBar === 4 || inBar === 12) this._snare(t);
      if (inBar % 2 === 0 || tr.heavy) this._hat(t, inBar % 4 === 2 ? 0.12 : 0.06);
    }
  }
  _pad(chord, t, dur) {
    const c = this.e.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 1;
    g.connect(f); f.connect(this.bus);
    for (const n of chord) {
      for (const det of [-7, 7]) {
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = N(n); o.detune.value = det;
        o.connect(g); o.start(t); o.stop(t + dur * 1.1);
      }
    }
  }
  _bell(freq, t, dur, vol) {
    const c = this.e.ctx;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.01;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = c.createGain(); g2.gain.value = 0.3;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.bus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  _bass(freq, t, dur) {
    const c = this.e.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(150, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.bus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _kick(t) {
    const c = this.e.ctx;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = c.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.35);
  }
  _snare(t) {
    this.e._noise(this.bus, t, 0.18, 'bandpass', 1800, 0.8, 0.35);
    this.e._tone(this.bus, t, 0.1, 'triangle', 220, 160, 0.2);
  }
  _hat(t, v) { this.e._noise(this.bus, t, 0.04, 'highpass', 7000, 1, v); }
}

export const audio = new AudioEngine();
if (typeof window !== 'undefined') window.audio = audio;
