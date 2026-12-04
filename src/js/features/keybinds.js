// =============================================================================
// Дополнительные клавиши (переназначаемые)
// -----------------------------------------------------------------------------
// Управляет клавишами новых систем. Каждое действие генерирует событие
//   bus.emit('x:action', { id })
// на которое подписываются системы (турели, мины, оверлей и т. д.).
// Назначения хранятся в профиле и редактируются в панели настроек:
// нажмите на клавишу действия, затем новую клавишу (Esc — отмена).
// Клавиши ядра (WASD, R, G, H, E, …) защищены от переназначения.
// =============================================================================

import { bus } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { G } from './core/game-api.js';

export const ACTIONS = [
  { id: 'deployTurret', name: 'Поставить автотурель', def: 'KeyZ', combat: true },
  { id: 'deployMine', name: 'Положить мину', def: 'KeyX', combat: true },
  { id: 'perfOverlay', name: 'Оверлей производительности', def: 'F3', combat: false },
  { id: 'quickStats', name: 'Сводка забега (удерживать)', def: 'KeyN', combat: true, hold: true },
  { id: 'help', name: 'Подсказка по клавишам', def: 'F1', combat: false },
];

/** Клавиши ядра, которые нельзя занимать. */
export const RESERVED = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyR',
  'KeyE',
  'KeyG',
  'KeyH',
  'KeyQ',
  'KeyV',
  'KeyI',
  'KeyB',
  'KeyO',
  'KeyP',
  'KeyT',
  'KeyC',
  'Space',
  'ShiftLeft',
  'ControlLeft',
  'Tab',
  'Escape',
  'Enter',
  'F5',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
]);

/** Красивое имя клавиши: 'KeyZ' → 'Z'. */
export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  const MAP = {
    Space: 'Пробел',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    CapsLock: 'Caps',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
  };
  return MAP[code] || code;
}

/** Проверка назначения (чистая функция). */
export function validateBind(code, actionId, binds) {
  if (!code) return { ok: false, reason: 'Пустая клавиша' };
  if (RESERVED.has(code)) return { ok: false, reason: `${keyLabel(code)} занята основным управлением` };
  for (const [id, c] of Object.entries(binds)) {
    if (id !== actionId && c === code) {
      const a = ACTIONS.find((x) => x.id === id);
      return { ok: false, reason: `${keyLabel(code)} уже назначена: ${a?.name || id}`, conflict: id };
    }
  }
  return { ok: true };
}

export const keybinds = {
  capture: null,
  held: new Set(),

  binds() {
    const saved = profile.data.settings.keybinds || {};
    const out = {};
    for (const a of ACTIONS) out[a.id] = saved[a.id] || a.def;
    return out;
  },

  codeFor(id) {
    return this.binds()[id];
  },

  set(id, code) {
    const b = this.binds();
    const v = validateBind(code, id, b);
    if (!v.ok) return v;
    profile.data.settings.keybinds = { ...profile.data.settings.keybinds, [id]: code };
    profile.save();
    bus.emit('x:keybind', { id, code });
    return v;
  },

  reset() {
    profile.data.settings.keybinds = {};
    profile.save();
    bus.emit('x:keybind', { id: '*' });
  },

  /** Ожидание следующей клавиши для действия. */
  startCapture(id, onDone) {
    this.capture = { id, onDone };
  },

  onKeyDown(e) {
    if (this.capture) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const { id, onDone } = this.capture;
      this.capture = null;
      if (e.code === 'Escape') return onDone?.({ ok: false, cancelled: true });
      const r = this.set(id, e.code);
      if (!r.ok) toast({ kind: 'warn', icon: 'keyboard', title: 'Нельзя назначить', text: r.reason });
      onDone?.(r);
      return;
    }
    if (e.repeat) return;
    if (window.terminal?.opened) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const b = this.binds();
    const state = G()?.state;
    for (const a of ACTIONS) {
      if (b[a.id] !== e.code) continue;
      if (a.combat && state !== 'playing') continue;
      if (e.code.startsWith('F')) e.preventDefault();
      if (a.hold) this.held.add(a.id);
      bus.emit('x:action', { id: a.id, down: true });
    }
  },

  onKeyUp(e) {
    const b = this.binds();
    for (const a of ACTIONS) {
      if (!a.hold || b[a.id] !== e.code || !this.held.has(a.id)) continue;
      this.held.delete(a.id);
      bus.emit('x:action', { id: a.id, down: false });
    }
  },

  init() {
    if (typeof window === 'undefined') return;
    // capture-фаза: при переназначении клавиша не должна дойти до ядра
    window.addEventListener('keydown', (e) => this.onKeyDown(e), true);
    window.addEventListener('keyup', (e) => this.onKeyUp(e), true);
    window.addEventListener('blur', () => {
      for (const id of this.held) bus.emit('x:action', { id, down: false });
      this.held.clear();
    });
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.keybinds = keybinds;
}
