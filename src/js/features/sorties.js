// =============================================================================
// Вылазки: ежедневное и еженедельное испытание
// -----------------------------------------------------------------------------
// Запуск вылазки из панели «Операции» → вкладка «Вылазки». На старте забега
// вылазка подменяет выбранные игроком мутаторы своим набором (через систему
// мутаторов), режим — всегда «Выживание». В конце забега записывается лучшая
// волна; при первом достижении цели выдаётся награда (кредиты, опыт, материалы).
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { dayKey, weekKey, msToMidnight, msToNextWeek } from './core/rng.js';
import { G, notify } from './core/game-api.js';
import { progression } from './progression.js';
import { modes } from './modes.js';
import { mutators } from './mutators.js';
import {
  SORTIE_KINDS,
  SORTIE_HISTORY,
  makeSortie,
  sortieMats,
  sortieRulesText,
  dailyStreak,
  prevDay,
} from './data/sorties-data.js';
import { bagText } from './salvage.js';

export const sorties = {
  /** Вылазка, ожидающая старта забега. */
  pending: null,
  /** Вылазка текущего забега. */
  active: null,

  data() {
    return profile.data.sorties;
  },

  keyOf(kind, d = new Date()) {
    return kind === 'weekly' ? weekKey(d) : dayKey(d);
  },

  /** Условия текущей вылазки вида kind. */
  current(kind) {
    return makeSortie(kind, this.keyOf(kind));
  },

  /** Запись прогресса по вылазке. */
  record(s) {
    return this.data().history[s.id] || null;
  },

  msLeft(kind) {
    return kind === 'weekly' ? msToNextWeek() : msToMidnight();
  },

  streak() {
    const h = {};
    for (const [id, r] of Object.entries(this.data().history)) {
      if (id.startsWith('daily:')) h[id.slice(6)] = r;
    }
    return dailyStreak(h, dayKey(), prevDay);
  },

  /** Запустить вылазку. */
  launch(kind) {
    const s = this.current(kind);
    const g = G();
    if (!s || !g?.startGame) return false;
    // операции не должны перехватить этот старт
    const ops = typeof window !== 'undefined' ? window.ZS?.operations : null;
    if (ops) ops.pending = null;
    this.pending = s;
    g.startGame(s.diff);
    return true;
  },

  onGameStartEarly(e) {
    if (!this.pending) {
      this.active = null;
      return;
    }
    this.active = this.pending;
    this.pending = null;
    this.prevMode = modes.current;
    modes.current = 'survival';
    e.mode = 'survival';
    e.sortie = this.active.id;
  },

  onGameStart() {
    const s = this.active;
    if (!s) return;
    // мутаторы вылазки вместо выбранных игроком
    mutators.apply(s.mutators);
    const d = this.data();
    const r = (d.history[s.id] = d.history[s.id] || { best: 0, done: false, attempts: 0, t: Date.now() });
    r.attempts++;
    profile.save();
    notify(`${SORTIE_KINDS[s.kind].name}: «${s.name}» · цель — волна ${s.goal}`, SORTIE_KINDS[s.kind].color);
    bus.emit('x:sortieStart', { id: s.id, kind: s.kind });
  },

  onWaveEnd(e) {
    const s = this.active;
    if (!s) return;
    const r = this.data().history[s.id];
    if (!r || r.done) return;
    if ((e.n || 0) >= s.goal) {
      this.complete(s, e.n);
    }
  },

  complete(s, wave) {
    const d = this.data();
    const r = d.history[s.id];
    if (!r || r.done) return false;
    r.done = true;
    r.doneAt = Date.now();
    r.best = Math.max(r.best || 0, wave);
    const mats = sortieMats(s);
    profile.data.credits += s.reward.credits;
    for (const [k, v] of Object.entries(mats))
      profile.data.materials[k] = (profile.data.materials[k] || 0) + v;
    d.done = (d.done || 0) + 1;
    if (s.kind === 'weekly') d.weeklyDone = (d.weeklyDone || 0) + 1;
    profile.save();
    progression.grant(s.reward.xp, 'sortie');
    toast({
      kind: 'gold',
      icon: SORTIE_KINDS[s.kind].icon,
      title: `${SORTIE_KINDS[s.kind].name} выполнена!`,
      text: `+${s.reward.credits} кр. · ${bagText(mats)}`,
      time: 5000,
    });
    const streak = this.streak();
    d.bestStreak = Math.max(d.bestStreak || 0, streak);
    profile.save();
    bus.emit('x:sortieDone', { id: s.id, kind: s.kind, wave, streak });
    return true;
  },

  onGameOver(e) {
    const s = this.active;
    if (!s) return;
    const d = this.data();
    const r = d.history[s.id];
    const wave = e.wave || G()?.wave || 0;
    if (r) r.best = Math.max(r.best || 0, wave);
    this.trim();
    profile.save();
    e.extra = e.extra || [];
    e.extra.push({
      label: SORTIE_KINDS[s.kind].name,
      value: r?.done ? `выполнена · лучшая волна ${r.best}` : `волна ${wave} из ${s.goal}`,
      accent: !!r?.done,
    });
  },

  cleanup() {
    if (this.active && this.prevMode) modes.current = this.prevMode;
    this.active = null;
    this.prevMode = null;
  },

  /** Оставить только последние записи истории. */
  trim() {
    const h = this.data().history;
    const ids = Object.keys(h).sort((a, b) => (h[b].t || 0) - (h[a].t || 0));
    for (const id of ids.slice(SORTIE_HISTORY)) delete h[id];
  },

  rulesText: sortieRulesText,

  init() {
    const on = (ev, fn, opt = { owner: 'sorties' }) => bus.on(ev, (e) => void fn(e), opt);
    // раньше операций (2000) — вылазка сбрасывает их ожидание
    on(EVENTS.GAME_START, (e) => this.onGameStartEarly(e), { owner: 'sorties', prio: 2100 });
    // после мутаторов (500): применяем набор вылазки поверх
    on(EVENTS.GAME_START, () => this.onGameStart(), { owner: 'sorties', prio: 450 });
    on(EVENTS.WAVE_END, (e) => this.onWaveEnd(e));
    on(EVENTS.GAME_OVER, (e) => this.onGameOver(e), { owner: 'sorties', prio: 7 });
    on(EVENTS.MENU, () => this.cleanup());
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.sorties = sorties;
}
