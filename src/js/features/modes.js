// =============================================================================
// Режимы игры: выбор, применение правил, цели
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { el, icon, toast, fmtTime } from './core/dom.js';
import { G, center, notify } from './core/game-api.js';
import { MODES, MODE_MAP, GUNGAME_LADDER } from './data/modes-data.js';
import { levelFromXp, progression } from './progression.js';

/** Доступен ли режим на уровне (чистая функция). */
export function isModeUnlocked(mode, level) {
  return level >= (mode?.unlock || 1);
}

/** Шаг лестницы по числу убийств. */
export function ladderStep(kills, perStep, len) {
  return Math.min(len - 1, Math.floor(kills / perStep));
}

export const modes = {
  current: 'survival',
  active: null,
  ladderKills: 0,
  ladderStep: 0,
  timeLeft: 0,
  completed: false,
  timerEl: null,
  ladderEl: null,

  get list() {
    return MODES;
  },

  level() {
    return levelFromXp(profile.data.xp).level;
  },

  select(id) {
    const m = MODE_MAP[id];
    if (!m) return false;
    if (!isModeUnlocked(m, this.level())) {
      toast({ kind: 'warn', icon: 'lock', title: 'Режим закрыт', text: `Откроется на уровне ${m.unlock}` });
      return false;
    }
    this.current = id;
    profile.data.settings.mode = id;
    profile.save();
    bus.emit('x:modeSelect', { mode: id });
    this.renderChip();
    return true;
  },

  apply(m) {
    mods.removePrefix('mode:');
    if (!m) return;
    for (const [ch, v] of Object.entries(m.mods || {})) mods.set(ch, `mode:${m.id}`, v);
    if (m.xpMult && m.xpMult !== 1) mods.set('xpGain', `mode:${m.id}`, m.xpMult);
    const r = m.rules || {};
    if (r.headOnly) {
      mods.set('damageDealt', 'mode:headonly', (c) => {
        const o = c?.opts || {};
        if (o.part === 'head') return 1.5;
        if (o.explosive || o.fire) return 0.5;
        if (o.weapon?.cat === 'melee') return 1;
        return 0.15;
      });
    }
    if (r.catDamage) {
      mods.set('damageDealt', 'mode:catdmg', (c) => r.catDamage[c?.opts?.weapon?.cat] || 1);
    }
  },

  onGameStart(e) {
    const m = MODE_MAP[this.current] || MODE_MAP.survival;
    if (!isModeUnlocked(m, this.level())) this.current = 'survival';
    this.active = MODE_MAP[this.current];
    e.mode = this.active.id;
    this.completed = false;
    this.ladderKills = 0;
    this.ladderStep = 0;
    this.timeLeft = this.active.rules?.timeLimit || 0;
    this.apply(this.active);
    if (typeof document !== 'undefined') document.body.dataset.mode = this.active.id;
    this.renderTimer();
    this.renderLadder();
  },

  /** Вызывается после того, как ядро выдало стартовое снаряжение. */
  afterStart() {
    const m = this.active;
    const g = G();
    if (!m || !g) return;
    const r = m.rules || {};
    if (r.ladder) this.giveLadderWeapon(0);
    else if (r.onlyCats && g.setLoadout) {
      const save = window.save;
      const map = window.WEAPON_MAP || {};
      const keep = (save?.loadout || []).filter((id) => id && r.onlyCats.includes(map[id]?.cat));
      if (!keep.some((id) => map[id]?.cat === 'pistol')) keep.push('glock');
      if (!keep.some((id) => map[id]?.cat === 'melee')) keep.unshift('knife');
      g.setLoadout(keep);
    }
    if (m.id !== 'survival') center(m.name.toUpperCase(), m.desc.split('.')[0]);
  },

  giveLadderWeapon(step) {
    const g = G();
    const id = GUNGAME_LADDER[step];
    if (!g?.setLoadout || !id) return;
    const map = window.WEAPON_MAP || {};
    const w = map[id];
    if (!w) return;
    g.setLoadout(w.cat === 'melee' ? [id] : ['knife', id], id);
    this.renderLadder();
  },

  onKill(e) {
    const m = this.active;
    if (!m?.rules?.ladder) return;
    // засчитываются только убийства текущим оружием лестницы
    const cur = GUNGAME_LADDER[this.ladderStep];
    if (e.weapon?.id !== cur && !(cur !== 'knife' && e.weapon?.cat === 'melee')) return;
    if (cur === 'knife' && e.weapon?.id === 'knife') {
      this.complete();
      this.ladderStep = GUNGAME_LADDER.length;
      this.renderLadder();
      const g = G();
      setTimeout(() => g?.endRun?.('ГОНКА ВЫИГРАНА'), 1200);
      return;
    }
    // удар ножом в гонке отбрасывает назад? — нет, ускоряет прогресс
    this.ladderKills += e.weapon?.cat === 'melee' && cur !== 'knife' ? 2 : 1;
    const step = ladderStep(this.ladderKills, m.rules.killsPerStep, GUNGAME_LADDER.length);
    if (step !== this.ladderStep) {
      this.ladderStep = step;
      this.giveLadderWeapon(step);
      const name = (window.WEAPON_MAP || {})[GUNGAME_LADDER[step]]?.name || GUNGAME_LADDER[step];
      notify(`Новое оружие: ${name}`, '#c6f432');
    }
    this.renderLadder();
  },

  onWaveEnd(e) {
    const m = this.active;
    if (!m || this.completed) return;
    if (m.goal?.wave && e.n >= m.goal.wave) this.complete();
    if (m.rules?.timeLimit) {
      const bonus = 150 + e.n * 25;
      G()?.addMoney?.(bonus);
    }
  },

  complete() {
    const m = this.active;
    if (!m || this.completed) return;
    this.completed = true;
    const p = profile.data;
    const firstTime = !p.career.byMode?.[m.id]?.completed;
    p.career.byMode = p.career.byMode || {};
    p.career.byMode[m.id] = p.career.byMode[m.id] || {};
    p.career.byMode[m.id].completed = (p.career.byMode[m.id].completed || 0) + 1;
    const credits = firstTime ? m.reward.credits : Math.round(m.reward.credits * 0.25);
    const xp = firstTime ? m.reward.xp : Math.round(m.reward.xp * 0.25);
    p.credits += credits;
    profile.save();
    progression.grant(xp, `Цель режима «${m.name}»`, { raw: true });
    toast({
      kind: 'gold',
      icon: m.icon,
      title: `Режим «${m.name}» пройден!`,
      text: `+${credits} кредитов · +${xp} XP${firstTime ? ' · первое прохождение' : ''}`,
      time: 5500,
    });
    bus.emit('x:modeComplete', { mode: m.id, first: firstTime });
  },

  tick(dt) {
    const m = this.active;
    if (!m?.rules?.timeLimit) return;
    this.timeLeft -= dt;
    this.renderTimer();
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      const g = G();
      this.complete();
      this.active = { ...m, rules: { ...m.rules, timeLimit: 0 } };
      g?.endRun?.('ВРЕМЯ ВЫШЛО');
    }
  },

  // ----------------------------- HUD -----------------------------
  renderTimer() {
    if (typeof document === 'undefined') return;
    const show = !!this.active?.rules?.timeLimit;
    if (!this.timerEl || !document.body.contains(this.timerEl)) {
      if (!show) return;
      this.timerEl = el('div', { class: 'fx-mode-timer' });
      document.getElementById('hud')?.appendChild(this.timerEl);
    }
    this.timerEl.classList.toggle('hidden', !show);
    if (!show) return;
    const t = Math.ceil(this.timeLeft);
    this.timerEl.innerHTML = `${icon('clock')}<b>${fmtTime(t)}</b>`;
    this.timerEl.classList.toggle('low', t <= 60);
  },

  renderLadder() {
    if (typeof document === 'undefined') return;
    const show = !!this.active?.rules?.ladder;
    if (!this.ladderEl || !document.body.contains(this.ladderEl)) {
      if (!show) return;
      this.ladderEl = el('div', { class: 'fx-ladder' });
      document.getElementById('hud')?.appendChild(this.ladderEl);
    }
    this.ladderEl.classList.toggle('hidden', !show);
    if (!show) return;
    const map = window.WEAPON_MAP || {};
    const step = Math.min(this.ladderStep, GUNGAME_LADDER.length - 1);
    const per = this.active.rules.killsPerStep;
    const into = this.ladderKills - step * per;
    const next = GUNGAME_LADDER[step + 1];
    this.ladderEl.innerHTML =
      `<small>Гонка вооружений · ${Math.min(step + 1, GUNGAME_LADDER.length)}/${GUNGAME_LADDER.length}</small>` +
      `<b>${map[GUNGAME_LADDER[step]]?.name || GUNGAME_LADDER[step]}</b>` +
      `<div class="fx-ladder-pips">${Array.from({ length: per }, (_, i) => `<i class="${i < into ? 'on' : ''}"></i>`).join('')}</div>` +
      (next ? `<span>Далее: ${map[next]?.name || next}</span>` : '<span>Финал: убейте зомби ножом</span>');
  },

  /** Плашка выбранного режима в главном меню. */
  renderChip() {
    if (typeof document === 'undefined') return;
    const m = MODE_MAP[this.current] || MODE_MAP.survival;
    let chip = document.getElementById('fxModeChip');
    if (!chip) {
      const mapChip = document.querySelector('.map-chip');
      if (!mapChip) return;
      chip = el('button', { id: 'fxModeChip', class: 'map-chip fx-mode-chip', 'data-fx': 'modes' });
      mapChip.parentNode.insertBefore(chip, mapChip);
    }
    chip.innerHTML = `<span class="map-chip-ico">${icon(m.icon)}</span><span class="map-chip-txt"><small>Режим</small><b>${m.name}</b></span>${icon('chevron-right', 'chev')}`;
    const kick = document.querySelector('#menu .hub-kicker');
    if (kick) kick.innerHTML = `<span class="live-dot"></span>Режим · ${m.name}`;
    const desc = document.querySelector('#menu .hub-desc');
    if (desc) desc.textContent = m.desc;
  },

  /** Запрет магазина в режимах с noShop. */
  shopAllowed() {
    return !this.active?.rules?.noShop || !G()?.inGame;
  },

  init() {
    const saved = profile.data.settings.mode;
    if (MODE_MAP[saved] && isModeUnlocked(MODE_MAP[saved], this.level())) this.current = saved;
    const o = { owner: 'modes' };
    bus.on(EVENTS.GAME_START, (e) => this.onGameStart(e), { owner: 'modes', prio: 1000 });
    bus.on(EVENTS.GAME_START, () => this.afterStart(), { owner: 'modes', prio: -100 });
    bus.on(EVENTS.KILL, (e) => this.onKill(e), o);
    bus.on(EVENTS.WAVE_END, (e) => this.onWaveEnd(e), o);
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
      },
      o,
    );
    bus.on(
      EVENTS.MENU,
      () => {
        this.active = null;
        mods.removePrefix('mode:');
        if (typeof document !== 'undefined') delete document.body.dataset.mode;
        this.renderTimer();
        this.renderLadder();
        this.renderChip();
      },
      o,
    );
    bus.on(
      EVENTS.GAME_OVER,
      (e) => {
        const m = this.active;
        if (!m) return;
        e.extra = e.extra || [];
        e.extra.unshift({ label: 'Режим', value: m.name });
        if (m.rules?.ladder)
          e.extra.push({
            label: 'Ступень гонки',
            value: `${Math.min(this.ladderStep + 1, GUNGAME_LADDER.length)}/${GUNGAME_LADDER.length}`,
          });
        if (this.completed) e.extra.push({ label: 'Цель режима', value: 'выполнена', accent: true });
      },
      { owner: 'modes', prio: 60 },
    );
    bus.on('x:levelUp', () => this.renderChip(), o);
    this.renderChip();
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.modes = modes;
}
