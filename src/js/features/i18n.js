// =============================================================================
// Локализация интерфейса
// -----------------------------------------------------------------------------
// Игра изначально написана на русском. Чтобы не переписывать каждую строку
// в ядре, переводчик работает поверх DOM: он находит текстовые узлы и
// атрибуты (title, placeholder, aria-label), совпадающие со строками словаря,
// и подменяет их. Исходный текст запоминается, поэтому обратное переключение
// на русский мгновенно. Новые элементы (панели, тосты, HUD) отслеживаются
// MutationObserver'ом; перевод пакетный — раз в кадр через rAF.
// =============================================================================

import { profile } from './core/store.js';
import { bus } from './core/bus.js';
import { EN, PATTERNS_EN } from './data/i18n-en.js';

export const LANGS = [
  { id: 'ru', name: 'Русский', native: 'Русский' },
  { id: 'en', name: 'English', native: 'English' },
];

const DICTS = { en: { map: EN, patterns: PATTERNS_EN } };
const ATTRS = ['title', 'placeholder', 'aria-label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'KBD', 'svg', 'SVG']);

/** Перевести строку (чистая функция): сохраняет пробелы по краям. */
export function translate(text, lang) {
  if (!text || lang === 'ru') return text;
  const d = DICTS[lang];
  if (!d) return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  let out = d.map[trimmed];
  if (out === undefined) {
    for (const [re, rep] of d.patterns) {
      if (re.test(trimmed)) {
        out = trimmed.replace(re, rep);
        // вложенный перевод захваченной части («Режим · Выживание»)
        const m = trimmed.match(re);
        if (m && m.length === 2 && d.map[m[1]]) out = out.replace(m[1], d.map[m[1]]);
        break;
      }
    }
  }
  if (out === undefined) return text;
  const lead = text.match(/^\s*/)[0];
  const tail = text.match(/\s*$/)[0];
  return lead + out + tail;
}

/** Доля строк словаря, переведённых для языка (для отладки и тестов). */
export function coverage(lang, strings) {
  if (lang === 'ru') return 1;
  let ok = 0;
  for (const s of strings) if (translate(s, lang) !== s) ok++;
  return strings.length ? ok / strings.length : 1;
}

export const i18n = {
  lang: 'ru',
  observer: null,
  pending: new Set(),
  raf: 0,
  /** Исходные тексты: узел -> строка. */
  orig: new WeakMap(),
  origAttr: new WeakMap(),

  t(text) {
    return translate(text, this.lang);
  },

  set(lang) {
    if (!LANGS.some((l) => l.id === lang)) lang = 'ru';
    const prev = this.lang;
    this.lang = lang;
    profile.data.settings.lang = lang;
    profile.save();
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    if (prev !== lang) this.retranslateAll();
    if (lang === 'ru') this.stopObserver();
    else this.startObserver();
    bus.emit('x:lang', { lang });
  },

  translateNode(node) {
    if (node.nodeType === 3) {
      const src = this.orig.has(node) ? this.orig.get(node) : node.nodeValue;
      if (!/[А-Яа-яЁё]/.test(src)) return;
      const tr = translate(src, this.lang);
      if (tr !== src || this.orig.has(node)) {
        if (!this.orig.has(node)) this.orig.set(node, src);
        if (node.nodeValue !== tr) node.nodeValue = tr;
      }
      return;
    }
    if (node.nodeType !== 1 || SKIP.has(node.nodeName)) return;
    if (node.closest?.('[data-no-i18n]')) return;
    for (const a of ATTRS) {
      if (!node.hasAttribute(a)) continue;
      let store = this.origAttr.get(node);
      const src = store?.[a] ?? node.getAttribute(a);
      if (!/[А-Яа-яЁё]/.test(src)) continue;
      const tr = translate(src, this.lang);
      if (tr !== src || store?.[a]) {
        if (!store) this.origAttr.set(node, (store = {}));
        store[a] = src;
        if (node.getAttribute(a) !== tr) node.setAttribute(a, tr);
      }
    }
    for (const c of node.childNodes) this.translateNode(c);
  },

  retranslateAll() {
    if (typeof document === 'undefined') return;
    this.translateNode(document.body);
  },

  flush() {
    this.raf = 0;
    const list = [...this.pending];
    this.pending.clear();
    this._busy = true;
    for (const n of list) if (n.isConnected) this.translateNode(n);
    this._busy = false;
  },

  schedule(node) {
    this.pending.add(node);
    if (!this.raf) this.raf = requestAnimationFrame(() => this.flush());
  },

  startObserver() {
    if (this.observer || typeof MutationObserver === 'undefined') return;
    this.observer = new MutationObserver((muts) => {
      if (this._busy) return;
      for (const m of muts) {
        if (m.type === 'characterData') {
          const n = m.target;
          // собственная запись переводчика — пропускаем
          if (this.orig.has(n) && n.nodeValue === translate(this.orig.get(n), this.lang)) continue;
          // узел изменён ядром: забываем старый оригинал
          this.orig.delete(n);
          this.schedule(n);
        } else if (m.type === 'attributes') {
          const st = this.origAttr.get(m.target);
          const a = m.attributeName;
          if (st?.[a] !== undefined && m.target.getAttribute(a) === translate(st[a], this.lang)) continue;
          if (st) delete st[a];
          this.schedule(m.target);
        } else {
          for (const n of m.addedNodes) this.schedule(n);
        }
      }
    });
    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
  },

  stopObserver() {
    this.observer?.disconnect();
    this.observer = null;
  },

  init() {
    const lang = profile.data.settings.lang || 'ru';
    this.lang = 'ru';
    if (lang !== 'ru') this.set(lang);
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.i18n = i18n;
}
