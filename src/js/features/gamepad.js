// =============================================================================
// Поддержка геймпада (Xbox / PlayStation / любой стандартный)
// -----------------------------------------------------------------------------
// В бою:
//   Левый стик — движение (аналоговое), нажатие — бег
//   Правый стик — обзор (с кривой ускорения), нажатие — удар ножом
//   RT — огонь, LT — прицеливание, RB — граната, LB — аптечка
//   A — прыжок, B — присесть, X — перезарядка / подобрать, Y — смена оружия
//   D-pad: ↑ турель, ↓ мина, ← прошлое оружие, → начать волну
//   Start — пауза, Back/Select — инвентарь
// В меню:
//   D-pad / левый стик — перемещение фокуса между кнопками,
//   A — нажать, B — назад, LB/RB — переключение вкладок.
// Кнопки бою передаются ядру синтетическими событиями клавиатуры, поэтому
// поведение полностью совпадает с управлением с клавиатуры.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { G } from './core/game-api.js';

/** Стандартная раскладка W3C Gamepad API. */
export const BTN = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9,
  LS: 10,
  RS: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
};

/** Мёртвая зона с перенормировкой (чистая функция). */
export function applyDeadzone(x, y, dz) {
  const m = Math.hypot(x, y);
  if (m < dz) return [0, 0];
  const k = Math.min(1, (m - dz) / (1 - dz)) / m;
  return [x * k, y * k];
}

/** Кривая отклика стика обзора: точность в центре, скорость по краям. */
export function lookCurve(v) {
  const s = Math.sign(v);
  const a = Math.abs(v);
  return s * (a * a * 0.7 + a * 0.3);
}

const COMBAT_KEYS = {
  [BTN.X]: 'KeyR',
  [BTN.RB]: 'KeyG',
  [BTN.LB]: 'KeyH',
  [BTN.START]: 'KeyP',
  [BTN.BACK]: 'Tab',
  [BTN.LEFT]: 'KeyQ',
  [BTN.RIGHT]: 'Enter',
  [BTN.RS]: 'KeyV',
};

export const gamepad = {
  index: -1,
  prev: [],
  connected: false,
  slot: 0,
  repeatT: 0,
  focusEl: null,
  useHeld: 0,

  cfg() {
    return profile.data.settings.gamepad;
  },

  key(code, type = 'keydown') {
    window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  },

  pressed(gp, i) {
    const b = gp.buttons[i];
    return !!b && (b.pressed || b.value > 0.5);
  },

  justPressed(gp, i) {
    return this.pressed(gp, i) && !this.prev[i];
  },

  justReleased(gp, i) {
    return !this.pressed(gp, i) && this.prev[i];
  },

  rumble(gp, strong = 0.4, weak = 0.6, ms = 120) {
    if (!this.cfg().vibration) return;
    const act = gp?.vibrationActuator;
    act
      ?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })
      .catch?.(() => {});
  },

  current() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    if (this.index >= 0 && list[this.index]) return list[this.index];
    for (const gp of list) if (gp && gp.connected) return gp;
    return null;
  },

  // ------------------------------ Бой ------------------------------
  combat(gp, dt) {
    const g = G();
    const c = this.cfg();
    const [mx, my] = applyDeadzone(gp.axes[0] || 0, gp.axes[1] || 0, c.deadzone);
    const [lx, ly] = applyDeadzone(gp.axes[2] || 0, gp.axes[3] || 0, c.deadzone);
    g.pad = g.pad || {};
    g.pad.mx = mx;
    g.pad.mz = my;
    g.pad.sprint = this.pressed(gp, BTN.LS) || (g.pad.sprint && my < -0.5);
    g.pad.crouch = this.pressed(gp, BTN.B);
    g.pad.jump = this.pressed(gp, BTN.A);
    g.pad.active = true;
    const mouse = window.mouse;
    if (mouse) {
      const sp = 900 * c.sens * dt;
      mouse.dx += lookCurve(lx) * sp;
      mouse.dy += lookCurve(ly) * sp * (c.invertY ? -1 : 1);
      const fire = (gp.buttons[BTN.RT]?.value || 0) > 0.35;
      if (fire && !mouse.left && g.W) g.W.firedThisPress = false;
      mouse.left = fire;
      mouse.right = (gp.buttons[BTN.LT]?.value || 0) > 0.35;
    }
    for (const [btn, code] of Object.entries(COMBAT_KEYS)) {
      if (this.justPressed(gp, +btn)) this.key(code);
      if (this.justReleased(gp, +btn)) this.key(code, 'keyup');
    }
    // Y — следующий слот
    if (this.justPressed(gp, BTN.Y)) {
      const save = window.save;
      const lo = save?.loadout || [];
      for (let i = 1; i <= 4; i++) {
        const s = (this.slot + i) % 4;
        if (lo[s]) {
          this.slot = s;
          this.key(`Digit${s + 1}`);
          this.key(`Digit${s + 1}`, 'keyup');
          break;
        }
      }
    }
    // X также «использовать» (подобрать / вскрыть груз) при удержании
    if (this.pressed(gp, BTN.X)) {
      this.useHeld += dt;
      if (this.useHeld > 0.25 && this.useHeld - dt <= 0.25) this.key('KeyE');
    } else if (this.useHeld > 0) {
      if (this.useHeld > 0.25) this.key('KeyE', 'keyup');
      this.useHeld = 0;
    }
    if (this.justPressed(gp, BTN.UP)) bus.emit('x:action', { id: 'deployTurret' });
    if (this.justPressed(gp, BTN.DOWN)) bus.emit('x:action', { id: 'deployMine' });
  },

  releaseCombat() {
    const g = G();
    if (g?.pad?.active) {
      g.pad = { active: false, mx: 0, mz: 0 };
      if (window.mouse) window.mouse.left = window.mouse.right = false;
    }
  },

  // ------------------------------ Меню ------------------------------
  focusables() {
    const top = [...document.querySelectorAll('.screen:not(.hidden)')].pop();
    const root = top || document.body;
    return [
      ...root.querySelectorAll('button, [data-action], [data-fx], .wcard, .diff-card, input, select'),
    ].filter((e) => {
      if (e.disabled) return false;
      const r = e.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight;
    });
  },

  moveFocus(dx, dy) {
    const list = this.focusables();
    if (!list.length) return;
    const cur = list.includes(this.focusEl) ? this.focusEl : null;
    if (!cur) return this.setFocus(list[0]);
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    let best = null;
    let bs = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const r = e.getBoundingClientRect();
      const ex = r.left + r.width / 2 - ax;
      const ey = r.top + r.height / 2 - ay;
      const along = ex * dx + ey * dy;
      if (along <= 4) continue;
      const across = Math.abs(ex * dy - ey * dx);
      const score = along + across * 2.2;
      if (score < bs) {
        bs = score;
        best = e;
      }
    }
    if (best) this.setFocus(best);
  },

  setFocus(e) {
    this.focusEl?.classList.remove('fx-pad-focus');
    this.focusEl = e;
    e.classList.add('fx-pad-focus');
    e.focus?.({ preventScroll: false });
    e.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  },

  menu(gp, dt) {
    const [x, y] = applyDeadzone(gp.axes[0] || 0, gp.axes[1] || 0, 0.5);
    let dx = 0;
    let dy = 0;
    if (this.pressed(gp, BTN.LEFT) || x < -0.5) dx = -1;
    if (this.pressed(gp, BTN.RIGHT) || x > 0.5) dx = 1;
    if (this.pressed(gp, BTN.UP) || y < -0.5) dy = -1;
    if (this.pressed(gp, BTN.DOWN) || y > 0.5) dy = 1;
    if (dx || dy) {
      this.repeatT -= dt;
      if (this.repeatT <= 0) {
        this.moveFocus(dx, dy);
        this.repeatT = this.repeatT < -1 ? 0.12 : 0.28;
      }
    } else this.repeatT = 0;
    if (this.justPressed(gp, BTN.A)) {
      const f = this.focusEl;
      if (f && f.isConnected) {
        if (f.tagName === 'INPUT' && f.type === 'checkbox') {
          f.checked = !f.checked;
          f.dispatchEvent(new Event('change', { bubbles: true }));
        } else f.click();
      } else this.moveFocus(0, 1);
    }
    if (this.justPressed(gp, BTN.B)) {
      const back = [...document.querySelectorAll('.screen:not(.hidden) [data-back]')].pop();
      if (back) back.click();
      else this.key('Escape');
    }
    if (this.justPressed(gp, BTN.START) && G()?.state === 'paused') this.key('KeyP');
    // LB / RB — вкладки активной панели
    for (const [btn, dir] of [
      [BTN.LB, -1],
      [BTN.RB, 1],
    ]) {
      if (!this.justPressed(gp, btn)) continue;
      const tabs = [...document.querySelectorAll('.screen:not(.hidden) .fx-tab, .screen:not(.hidden) .tab')];
      const i = tabs.findIndex((t) => t.classList.contains('active'));
      const n = tabs[(i + dir + tabs.length) % tabs.length];
      n?.click();
    }
    // слайдеры: влево/вправо меняют значение
    const f = this.focusEl;
    if (f?.tagName === 'INPUT' && f.type === 'range' && dx && this.repeatT >= 0.27) {
      const st = +f.step || 0.01;
      f.value = String(+f.value + dx * st * 4);
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.dispatchEvent(new Event('change', { bubbles: true }));
    }
  },

  tick(dt, state) {
    if (!this.cfg().enabled) return;
    const gp = this.current();
    if (!gp) {
      this.releaseCombat();
      return;
    }
    if (state === 'playing') this.combat(gp, dt);
    else {
      this.releaseCombat();
      this.menu(gp, dt);
    }
    this.prev = gp.buttons.map((b) => b.pressed || b.value > 0.5);
  },

  init() {
    if (typeof window === 'undefined') return;
    window.addEventListener('gamepadconnected', (e) => {
      this.index = e.gamepad.index;
      this.connected = true;
      document.body.classList.add('pad');
      toast({
        kind: 'info',
        icon: 'gamepad-2',
        title: 'Геймпад подключён',
        text: e.gamepad.id.slice(0, 48),
        time: 2600,
      });
      this.rumble(e.gamepad, 0.3, 0.5, 200);
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.index = -1;
      this.connected = false;
      document.body.classList.remove('pad');
      this.releaseCombat();
      toast({ kind: 'warn', icon: 'gamepad-2', title: 'Геймпад отключён', time: 2200 });
    });
    // отклик вибрацией на урон, убийство босса, взрывы
    bus.on(
      EVENTS.PLAYER_DAMAGED,
      (e) => {
        const gp = this.connected && this.current();
        if (gp) this.rumble(gp, Math.min(1, (e.amount || 0) / 40), 0.4, 140);
      },
      { owner: 'gamepad' },
    );
    bus.on(
      EVENTS.KILL,
      (e) => {
        const gp = e.boss && this.connected && this.current();
        if (gp) this.rumble(gp, 1, 1, 500);
      },
      { owner: 'gamepad' },
    );
    // меню тоже опрашиваем: TICK генерируется ядром всегда
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (this.connected || this.index >= 0) this.tick(e.dt, e.state);
      },
      { owner: 'gamepad', prio: 200 },
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.gamepad = gamepad;
}
