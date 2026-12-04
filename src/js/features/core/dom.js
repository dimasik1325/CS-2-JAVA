// =============================================================================
// DOM-утилиты для интерфейса новых систем
// -----------------------------------------------------------------------------
// Небольшой набор помощников, чтобы панели, тосты, вкладки и диалоги всех
// систем выглядели одинаково и следовали дизайн-системе из style.css.
// =============================================================================

export const $ = (id) => document.getElementById(id);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** SVG-иконка из спрайта Lucide, встроенного в index.html. */
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
}

/** Экранирование HTML. */
export function esc(s) {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

/**
 * Создание элемента: el('div', { class: 'x', onclick: fn, dataset: { id: 1 } }, [детиИлиТекст])
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class' || k === 'className') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sk.startsWith('--')) node.style.setProperty(sk, sv);
        else node.style[sk] = sv;
      }
    } else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return node;
}

/** Число с разделителями разрядов. */
export function fmt(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU');
}

/** Процент. */
export function pct(a, b) {
  return b ? Math.round((a / b) * 100) : 0;
}

/** Время 'М:СС' или 'Ч ч ММ мин'. */
export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h} ч ${String(m).padStart(2, '0')} мин`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Склонение: plural(5, ['убийство', 'убийства', 'убийств']). */
export function plural(n, forms) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

// -----------------------------------------------------------------------------
// Панели (модальные экраны в стиле игры)
// -----------------------------------------------------------------------------

/**
 * Создаёт модальную панель и добавляет её в body (один раз).
 * Возвращает { root, panel, body, footer, setTabs, setTitle }.
 */
export function createPanel({
  id,
  title,
  kicker = '',
  width = 'wide',
  footerHint = '',
  closeLabel = 'Готово',
}) {
  let root = $(id);
  if (root) return root._api;
  root = el('div', { id, class: 'screen panel-screen hidden fx-screen' });
  const panel = el('div', { class: `panel fx-panel ${width}` });
  const head = el('div', { class: 'fx-head' });
  const titleBox = el('div', { class: 'fx-title' });
  const kick = el('div', { class: 'fx-kicker', text: kicker });
  const h2 = el('h2', { text: title });
  titleBox.append(kick, h2);
  const tabs = el('div', { class: 'fx-tabs' });
  const close = el('button', {
    class: 'icon-btn fx-close',
    'data-back': true,
    title: 'Закрыть',
    html: icon('x'),
  });
  head.append(titleBox, tabs, close);
  const body = el('div', { class: 'fx-body' });
  const footer = el('div', { class: 'panel-footer' }, [
    el('span', { class: 'hint', text: footerHint }),
    el('button', { class: 'btn primary', 'data-back': true, text: closeLabel }),
  ]);
  panel.append(head, body, footer);
  root.appendChild(panel);
  document.body.appendChild(root);

  const api = {
    root,
    panel,
    body,
    footer,
    hint: footer.querySelector('.hint'),
    tabsEl: tabs,
    active: null,
    setTitle(t, k) {
      h2.textContent = t;
      if (k !== undefined) kick.textContent = k;
    },
    /** tabs: [{ id, label, icon, render(body) }] */
    setTabs(list, onChange) {
      tabs.innerHTML = '';
      for (const t of list) {
        const b = el('button', {
          class: 'fx-tab',
          dataset: { tab: t.id },
          html: `${t.icon ? icon(t.icon) : ''}<span>${esc(t.label)}</span>${t.badge ? `<i class="fx-badge">${esc(t.badge)}</i>` : ''}`,
          onclick: () => api.select(t.id),
        });
        tabs.appendChild(b);
      }
      api._tabs = list;
      api._onChange = onChange;
    },
    select(tabId) {
      const t = (api._tabs || []).find((x) => x.id === tabId) || (api._tabs || [])[0];
      if (!t) return;
      api.active = t.id;
      for (const b of tabs.children) b.classList.toggle('active', b.dataset.tab === t.id);
      body.innerHTML = '';
      body.scrollTop = 0;
      try {
        t.render(body);
      } catch (e) {
        body.appendChild(el('div', { class: 'fx-empty', text: 'Ошибка отображения: ' + e.message }));
        console.error(e);
      }
      api._onChange?.(t.id);
    },
    refresh() {
      if (api.active) api.select(api.active);
    },
  };
  root._api = api;
  return api;
}

// -----------------------------------------------------------------------------
// Тосты (всплывающие уведомления в углу экрана)
// -----------------------------------------------------------------------------

let toastBox = null;
const toastQueue = [];
let toastBusy = 0;

function ensureToastBox() {
  if (toastBox && document.body.contains(toastBox)) return toastBox;
  toastBox = el('div', { class: 'fx-toasts', 'aria-live': 'polite' });
  document.body.appendChild(toastBox);
  return toastBox;
}

/**
 * Показать тост.
 * @param {{title:string, text?:string, icon?:string, kind?:'info'|'gold'|'xp'|'warn'|'danger'|'ach', time?:number, progress?:number}} o
 */
export function toast(o) {
  if (typeof document === 'undefined') return;
  toastQueue.push(o);
  pumpToasts();
}

function pumpToasts() {
  const box = ensureToastBox();
  while (toastQueue.length && toastBusy < 3) {
    const o = toastQueue.shift();
    toastBusy++;
    const t = el('div', { class: `fx-toast ${o.kind || 'info'}` });
    t.innerHTML = `
      <div class="fx-toast-ico">${icon(o.icon || 'star')}</div>
      <div class="fx-toast-txt">
        <b>${esc(o.title)}</b>
        ${o.text ? `<span>${esc(o.text)}</span>` : ''}
        ${typeof o.progress === 'number' ? `<i class="fx-toast-bar"><i style="width:${Math.round(Math.min(1, Math.max(0, o.progress)) * 100)}%"></i></i>` : ''}
      </div>`;
    box.appendChild(t);
    requestAnimationFrame(() => t.classList.add('in'));
    const life = o.time ?? 3800;
    setTimeout(() => {
      t.classList.remove('in');
      t.classList.add('out');
      setTimeout(() => {
        t.remove();
        toastBusy--;
        pumpToasts();
      }, 380);
    }, life);
  }
}

// -----------------------------------------------------------------------------
// Диалоги подтверждения / ввода
// -----------------------------------------------------------------------------

/** Асинхронное подтверждение. Возвращает Promise<boolean>. */
export function confirmDialog(title, text, { ok = 'Подтвердить', cancel = 'Отмена', danger = false } = {}) {
  return new Promise((resolve) => {
    const wrap = el('div', { class: 'fx-dialog-wrap' });
    const box = el('div', { class: 'fx-dialog' });
    box.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p>`;
    const row = el('div', { class: 'fx-dialog-row' });
    const bc = el('button', { class: 'btn', text: cancel });
    const bo = el('button', { class: `btn ${danger ? 'danger' : 'primary'}`, text: ok });
    row.append(bc, bo);
    box.appendChild(row);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    const done = (v) => {
      wrap.remove();
      window.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (e) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        done(false);
      }
      if (e.code === 'Enter') {
        e.stopPropagation();
        done(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    bc.onclick = () => done(false);
    bo.onclick = () => done(true);
    wrap.onclick = (e) => {
      if (e.target === wrap) done(false);
    };
    bo.focus();
  });
}

/** Диалог с текстовым полем. Возвращает Promise<string|null>. */
export function promptDialog(title, text, value = '', { ok = 'OK', multiline = false } = {}) {
  return new Promise((resolve) => {
    const wrap = el('div', { class: 'fx-dialog-wrap' });
    const box = el('div', { class: 'fx-dialog' });
    box.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p>`;
    const input = multiline
      ? el('textarea', { class: 'fx-input', rows: 6 })
      : el('input', { class: 'fx-input', type: 'text' });
    input.value = value;
    box.appendChild(input);
    const row = el('div', { class: 'fx-dialog-row' });
    const bc = el('button', { class: 'btn', text: 'Отмена' });
    const bo = el('button', { class: 'btn primary', text: ok });
    row.append(bc, bo);
    box.appendChild(row);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    const done = (v) => {
      wrap.remove();
      resolve(v);
    };
    bc.onclick = () => done(null);
    bo.onclick = () => done(input.value);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') done(null);
      if (e.code === 'Enter' && !multiline) done(input.value);
    });
    setTimeout(() => {
      input.focus();
      input.select?.();
    }, 30);
  });
}

// -----------------------------------------------------------------------------
// Мелкие виджеты
// -----------------------------------------------------------------------------

/** Горизонтальная полоса прогресса. */
export function progressBar(value, max, cls = '') {
  const p = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return `<div class="fx-prog ${cls}"><i style="width:${(p * 100).toFixed(1)}%"></i></div>`;
}

/** Карточка-статистика: подпись + крупное значение. */
export function statCard(label, value, sub = '', cls = '') {
  return `<div class="fx-stat ${cls}"><span>${esc(label)}</span><b>${value}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
}

/** Переключатель (checkbox) с подписью. */
export function toggleRow(label, checked, onChange, hint = '') {
  const row = el('label', { class: 'fx-toggle-row' });
  const txt = el('div', { class: 'fx-toggle-txt' }, [
    el('b', { text: label }),
    hint ? el('small', { text: hint }) : null,
  ]);
  const cb = el('input', { type: 'checkbox' });
  cb.checked = !!checked;
  cb.addEventListener('change', () => onChange(cb.checked));
  row.append(txt, cb);
  return row;
}

/** Выпадающий список с подписью. */
export function selectRow(label, value, options, onChange, hint = '') {
  const row = el('div', { class: 'fx-toggle-row' });
  const txt = el('div', { class: 'fx-toggle-txt' }, [
    el('b', { text: label }),
    hint ? el('small', { text: hint }) : null,
  ]);
  const sel = el('select', { class: 'fx-select' });
  for (const [v, t] of options) {
    const o = el('option', { value: v, text: t });
    if (String(v) === String(value)) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => onChange(sel.value));
  row.append(txt, sel);
  return row;
}

/** Ползунок с подписью и значением. */
export function rangeRow(label, value, { min = 0, max = 1, step = 0.01, fmt: f = (v) => v } = {}, onChange) {
  const row = el('div', { class: 'fx-toggle-row' });
  const txt = el('div', { class: 'fx-toggle-txt' }, [el('b', { text: label })]);
  const box = el('div', { class: 'fx-range' });
  const input = el('input', { type: 'range', min, max, step });
  input.value = value;
  const val = el('span', { class: 'fx-range-val', text: f(+value) });
  const fill = () => input.style.setProperty('--fill', `${((+input.value - min) / (max - min || 1)) * 100}%`);
  fill();
  input.addEventListener('input', () => {
    val.textContent = f(+input.value);
    fill();
    onChange(+input.value);
  });
  box.append(input, val);
  row.append(txt, box);
  return row;
}

/** Простая столбчатая диаграмма на canvas. */
export function barChart(canvas, values, { color = '#c6f432', labels = [], max = null } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 300;
  const h = canvas.clientHeight || 120;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  if (!g) return; // контекст недоступен (WebGL-only/headless) — тихо пропускаем
  g.scale(dpr, dpr);
  g.clearRect(0, 0, w, h);
  const n = values.length;
  if (!n) return;
  const m = max ?? Math.max(1, ...values);
  const pad = 18;
  const bw = (w - pad) / n;
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(4 + ((h - pad - 4) * i) / 4) + 0.5;
    g.beginPath();
    g.moveTo(pad, y);
    g.lineTo(w, y);
    g.stroke();
  }
  for (let i = 0; i < n; i++) {
    const v = values[i];
    const bh = ((h - pad - 4) * v) / m;
    const x = pad + i * bw + bw * 0.18;
    const y = h - pad - bh;
    const grd = g.createLinearGradient(0, y, 0, h - pad);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(198,244,50,0.15)');
    g.fillStyle = grd;
    g.fillRect(x, y, bw * 0.64, bh);
    if (labels[i] !== undefined && (n <= 16 || i % Math.ceil(n / 12) === 0)) {
      g.fillStyle = 'rgba(185,193,204,0.8)';
      g.font = '10px "Fira Sans Condensed", sans-serif';
      g.textAlign = 'center';
      g.fillText(String(labels[i]), x + bw * 0.32, h - 5);
    }
  }
}

/** Линейный график на canvas (история забегов). */
export function lineChart(canvas, series, { colors = ['#c6f432', '#67c6ff'], labels = [] } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 300;
  const h = canvas.clientHeight || 140;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  if (!g) return; // контекст недоступен (WebGL-only/headless) — тихо пропускаем
  g.scale(dpr, dpr);
  g.clearRect(0, 0, w, h);
  const pad = 22;
  const all = series.flat();
  if (!all.length) return;
  const max = Math.max(1, ...all);
  g.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(6 + ((h - pad - 6) * i) / 4) + 0.5;
    g.beginPath();
    g.moveTo(pad, y);
    g.lineTo(w - 4, y);
    g.stroke();
  }
  series.forEach((vals, si) => {
    if (vals.length < 2) return;
    const step = (w - pad - 8) / (vals.length - 1);
    g.strokeStyle = colors[si % colors.length];
    g.lineWidth = 2;
    g.beginPath();
    vals.forEach((v, i) => {
      const x = pad + i * step;
      const y = h - pad - ((h - pad - 6) * v) / max;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
    g.fillStyle = colors[si % colors.length];
    vals.forEach((v, i) => {
      const x = pad + i * step;
      const y = h - pad - ((h - pad - 6) * v) / max;
      g.beginPath();
      g.arc(x, y, 2.4, 0, Math.PI * 2);
      g.fill();
    });
  });
  g.fillStyle = 'rgba(127,138,153,0.9)';
  g.font = '10px "Fira Sans Condensed", sans-serif';
  g.textAlign = 'left';
  g.fillText(String(Math.round(max)), 2, 12);
  g.fillText('0', 2, h - pad);
  if (labels.length) {
    g.textAlign = 'center';
    const step = (w - pad - 8) / Math.max(1, labels.length - 1);
    labels.forEach((l, i) => {
      if (labels.length > 12 && i % Math.ceil(labels.length / 10)) return;
      g.fillText(String(l), pad + i * step, h - 6);
    });
  }
}

/** Ограничение частоты вызовов. */
export function throttle(fn, ms) {
  let last = 0;
  let timer = null;
  return (...args) => {
    const now = performance.now();
    const left = ms - (now - last);
    if (left <= 0) {
      last = now;
      fn(...args);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = performance.now();
        fn(...args);
      }, left);
    }
  };
}

/** Безопасный вызов: ошибка не выходит наружу. */
export function safe(fn, label = '') {
  return (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      console.warn(`[fx] ${label}:`, e);
      return undefined;
    }
  };
}
