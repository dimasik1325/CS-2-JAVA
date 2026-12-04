// =============================================================================
// Детерминированный генератор случайных чисел и хеширование
// -----------------------------------------------------------------------------
// Нужен там, где результат должен совпадать у всех игроков и между запусками:
// ежедневные/еженедельные испытания, расписание событий, погода дня.
// =============================================================================

/** 32-битный хеш строки (FNV-1a). */
export function hashString(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Генератор Mulberry32: быстрый, качественный для игровых задач. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  constructor(seed = Date.now()) {
    this.seed = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    this.next = mulberry32(this.seed);
  }

  /** Число в [0, 1). */
  float() {
    return this.next();
  }

  /** Число в [min, max). */
  range(min, max) {
    return min + (max - min) * this.next();
  }

  /** Целое в [min, max] включительно. */
  int(min, max) {
    return Math.floor(min + (max - min + 1) * this.next());
  }

  bool(p = 0.5) {
    return this.next() < p;
  }

  pick(arr) {
    if (!arr || !arr.length) return undefined;
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Выбор с весами: items = [{ w: 3, ... }, ...] или weightFn. */
  weighted(items, weightFn = (x) => x.w ?? 1) {
    let total = 0;
    for (const it of items) total += Math.max(0, weightFn(it));
    if (total <= 0) return items[0];
    let r = this.next() * total;
    for (const it of items) {
      r -= Math.max(0, weightFn(it));
      if (r < 0) return it;
    }
    return items[items.length - 1];
  }

  /** Перемешивание Фишера–Йетса (возвращает новую копию). */
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** n уникальных элементов. */
  sample(arr, n) {
    return this.shuffle(arr).slice(0, Math.max(0, Math.min(n, arr.length)));
  }

  /** Нормальное распределение (Бокс–Мюллер). */
  gauss(mean = 0, sd = 1) {
    const u = 1 - this.next();
    const v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}

// -----------------------------------------------------------------------------
// Календарные ключи (локальная дата игрока)
// -----------------------------------------------------------------------------

/** 'YYYY-MM-DD' для даты. */
export function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** Номер недели ISO-8601: 'YYYY-Www'. */
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Миллисекунды до следующей полуночи (для таймера «обновление через…»). */
export function msToMidnight(d = new Date()) {
  const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  return n - d;
}

/** Миллисекунды до следующего понедельника 00:00. */
export function msToNextWeek(d = new Date()) {
  const day = d.getDay() || 7;
  const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (8 - day), 0, 0, 0, 0);
  return n - d;
}

/** Формат длительности 'Ч:ММ:СС' / 'Д д Ч ч'. */
export function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} д ${h} ч`;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
