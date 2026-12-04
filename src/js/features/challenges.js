// =============================================================================
// Ежедневные и еженедельные испытания
// -----------------------------------------------------------------------------
// Набор испытаний генерируется детерминированно из даты (одинаков у всех
// игроков в один день) по шаблонам. Прогресс копится между забегами в
// течение дня/недели. Выполненное испытание нужно «забрать» — получить
// опыт и кредиты. Раз в день можно заменить одно испытание.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast, plural } from './core/dom.js';
import { Rng, dayKey, weekKey } from './core/rng.js';
import { ZOMBIES, ZOMBIE_MAP, CATEGORY_NAMES, DIFFICULTY_NAMES } from './data/catalog.js';
import { progression } from './progression.js';
import { stats } from './stats.js';

/**
 * Шаблоны испытаний.
 * gen(rng, scale) → { params, goal }; text(params, goal) → строка;
 * track: имя события и функция приращения (e, params, run) → число.
 */
export const TEMPLATES = [
  {
    id: 'kills',
    w: 4,
    gen: (r, s) => ({ params: {}, goal: Math.round((r.int(150, 300) * s) / 10) * 10 }),
    text: (p, g) => `Уничтожить ${g} зомби`,
    on: 'kill',
    inc: () => 1,
    icon: 'skull',
  },
  {
    id: 'headshots',
    w: 3,
    gen: (r, s) => ({ params: {}, goal: Math.round((r.int(40, 90) * s) / 5) * 5 }),
    text: (p, g) => `Сделать ${g} убийств в голову`,
    on: 'kill',
    inc: (e) => (e.head ? 1 : 0),
    icon: 'target',
  },
  {
    id: 'type',
    w: 4,
    gen: (r, s) => {
      const pool = ZOMBIES.filter((z) => !z.boss);
      const z = r.pick(pool);
      return { params: { type: z.id }, goal: Math.round((r.int(15, 40) * s) / (z.danger >= 3 ? 2 : 1)) };
    },
    text: (p, g) => `Убить ${g} × «${ZOMBIE_MAP[p.type]?.name || p.type}»`,
    on: 'kill',
    inc: (e, p) => (e.type === p.type ? 1 : 0),
    icon: 'skull',
  },
  {
    id: 'category',
    w: 4,
    gen: (r, s) => {
      const cat = r.pick(Object.keys(CATEGORY_NAMES));
      return { params: { cat }, goal: Math.round((r.int(50, 120) * s) / 10) * 10 };
    },
    text: (p, g) => `Убить ${g} зомби: ${CATEGORY_NAMES[p.cat]?.toLowerCase()}`,
    on: 'kill',
    inc: (e, p) => (e.weapon?.cat === p.cat ? 1 : 0),
    icon: 'crosshair',
  },
  {
    id: 'waves',
    w: 3,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(8, 15) * s) }),
    text: (p, g) => `Пройти ${g} волн (суммарно)`,
    on: 'waveEnd',
    inc: () => 1,
    icon: 'shield',
  },
  {
    id: 'reachwave',
    w: 2,
    gen: (r, s) => ({ params: {}, goal: Math.min(40, Math.round(r.int(8, 13) * Math.sqrt(s))) }),
    text: (p, g) => `Дойти до ${g}-й волны в одном забеге`,
    on: 'waveEnd',
    set: (e) => e.n,
    icon: 'trophy',
  },
  {
    id: 'money',
    w: 2,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(15, 35) * s) * 1000 }),
    text: (p, g) => `Заработать $${g.toLocaleString('ru-RU')}`,
    on: 'money',
    inc: (e) => Math.max(0, e.amount || 0),
    icon: 'coins',
  },
  {
    id: 'grenade_kills',
    w: 2,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(15, 30) * s) }),
    text: (p, g) => `Убить ${g} зомби взрывами`,
    on: 'kill',
    inc: (e) => (e.explosive ? 1 : 0),
    icon: 'bomb',
  },
  {
    id: 'melee',
    w: 2,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(25, 50) * s) }),
    text: (p, g) => `Убить ${g} зомби в ближнем бою`,
    on: 'kill',
    inc: (e) => (e.melee ? 1 : 0),
    icon: 'sword',
  },
  {
    id: 'boss',
    w: 1,
    gen: (r, s) => ({ params: {}, goal: Math.max(1, Math.round(s)) }),
    text: (p, g) => `Победить босса ${g > 1 ? g + ' раза' : ''}`.trim(),
    on: 'kill',
    inc: (e) => (e.boss ? 1 : 0),
    icon: 'crown',
  },
  {
    id: 'flawless',
    w: 2,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(3, 6) * s) }),
    text: (p, g) => `Пройти ${g} волн без получения урона`,
    on: 'waveEnd',
    inc: (e, p, run) => (run.waveDamage < 0.5 ? 1 : 0),
    icon: 'shield',
  },
  {
    id: 'difficulty',
    w: 1,
    gen: (r, s) => {
      const d = r.pick(['hard', 'nightmare']);
      return { params: { diff: d }, goal: Math.round((d === 'nightmare' ? 6 : 10) * Math.sqrt(s)) };
    },
    text: (p, g) => `Дойти до ${g}-й волны на сложности «${DIFFICULTY_NAMES[p.diff]}»`,
    on: 'waveEnd',
    set: (e, p, run) => (run.diffKey === p.diff ? e.n : 0),
    icon: 'gauge',
  },
  {
    id: 'longshot',
    w: 1,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(10, 20) * s) }),
    text: (p, g) => `Убить ${g} зомби с дистанции более 40 м`,
    on: 'kill',
    inc: (e) => ((e.distance || 0) > 40 ? 1 : 0),
    icon: 'ruler',
  },
  {
    id: 'pickups',
    w: 1,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(20, 40) * s) }),
    text: (p, g) => `Подобрать ${g} предметов`,
    on: 'pickup',
    inc: () => 1,
    icon: 'backpack',
  },
  {
    id: 'streak',
    w: 1,
    gen: (r, s) => ({ params: {}, goal: Math.min(60, Math.round(r.int(15, 25) * Math.sqrt(s))) }),
    text: (p, g) => `Набрать серию из ${g} убийств`,
    on: 'kill',
    set: (e, p, run) => run.streak,
    icon: 'zap',
  },
  {
    id: 'mode',
    w: 1,
    gen: (r, s) => {
      const m = r.pick(['hardcore', 'headhunter', 'pistols', 'hordenight', 'lowgrav']);
      return { params: { mode: m }, goal: Math.round(5 * Math.sqrt(s)) };
    },
    text: (p, g) => `Пройти ${g} волн в режиме «${MODE_LABELS[p.mode] || p.mode}»`,
    on: 'waveEnd',
    inc: (e, p, run) => (run.mode === p.mode ? 1 : 0),
    icon: 'gauge',
  },
  // --- мета-испытания (1.4): засчитываются и вне забега ---
  {
    id: 'salvage',
    w: 2,
    meta: true,
    gen: (r, s) => ({ params: {}, goal: Math.round((r.int(25, 50) * s) / 5) * 5 }),
    text: (p, g) => `Добыть ${g} ${plural(g, ['единицу', 'единицы', 'единиц'])} трофеев`,
    on: 'salvage',
    inc: (e) => Object.values(e.bag || {}).reduce((a, b) => a + (Number(b) || 0), 0),
    icon: 'backpack',
  },
  {
    id: 'craft',
    w: 2,
    meta: true,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(2, 3) * s) }),
    text: (p, g) => `Изготовить ${g} ${plural(g, ['предмет', 'предмета', 'предметов'])} в мастерской`,
    on: 'craft',
    inc: () => 1,
    icon: 'settings',
  },
  {
    id: 'mutator_runs',
    w: 1,
    meta: true,
    gen: (r, s) => ({ params: {}, goal: Math.round(r.int(1, 2) * s) }),
    text: (p, g) => `Завершить ${g} ${plural(g, ['забег', 'забега', 'забегов'])} с мутаторами`,
    on: 'mutatorRun',
    inc: () => 1,
    icon: 'skull',
  },
  {
    id: 'sortie',
    w: 1,
    meta: true,
    // в неделе — 3 вылазки из 7 дневных + недельная: выполнимо без ежедневного захода
    gen: (r, s) => ({ params: {}, goal: s > 1 ? 3 : 1 }),
    text: (p, g) => (g > 1 ? `Выполнить ${g} вылазки` : 'Выполнить вылазку дня или нашествие недели'),
    on: 'sortie',
    inc: () => 1,
    icon: 'clock',
  },
];

const MODE_LABELS = {
  hardcore: 'Хардкор',
  headhunter: 'Только в голову',
  pistols: 'Только пистолеты',
  hordenight: 'Ночь орды',
  lowgrav: 'Низкая гравитация',
};

export const TPL_MAP = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));

/** Награда за испытание. */
export function rewardFor(kind, rng) {
  if (kind === 'weekly') return { xp: rng.int(30, 45) * 100, credits: rng.int(6, 10) * 100 };
  return { xp: rng.int(6, 12) * 100, credits: rng.int(10, 25) * 10 };
}

/**
 * Сгенерировать набор испытаний для ключа даты (чистая функция).
 * @param {string} key 'YYYY-MM-DD' или 'YYYY-Www'
 * @param {'daily'|'weekly'} kind
 * @param {number} count
 */
export function generateSet(key, kind = 'daily', count = 3, salt = 0) {
  const rng = new Rng(`zs-${kind}-${key}-${salt}`);
  const scale = kind === 'weekly' ? 4 : 1;
  const used = new Set();
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < 50) {
    const t = rng.weighted(TEMPLATES);
    if (used.has(t.id)) continue;
    used.add(t.id);
    const { params, goal } = t.gen(rng, scale);
    out.push({
      id: `${kind}-${key}-${out.length}-${salt}`,
      tpl: t.id,
      params,
      goal: Math.max(1, goal),
      progress: 0,
      done: false,
      claimed: false,
      reward: rewardFor(kind, rng),
    });
  }
  return out;
}

/** Применить событие к испытанию (чистая функция). Возвращает true, если прогресс изменился. */
export function applyEvent(ch, on, e, run) {
  if (ch.done) return false;
  const t = TPL_MAP[ch.tpl];
  if (!t || t.on !== on) return false;
  const before = ch.progress;
  if (t.set) ch.progress = Math.max(ch.progress, Number(t.set(e, ch.params, run)) || 0);
  else ch.progress += Number(t.inc(e, ch.params, run)) || 0;
  ch.progress = Math.min(ch.goal, ch.progress);
  if (ch.progress >= ch.goal) ch.done = true;
  return ch.progress !== before;
}

export function describe(ch) {
  const t = TPL_MAP[ch.tpl];
  return t ? t.text(ch.params, ch.goal) : ch.tpl;
}

export function iconFor(ch) {
  return TPL_MAP[ch.tpl]?.icon || 'star';
}

export const challenges = {
  get state() {
    return profile.data.challenges;
  },

  /** Обновить наборы, если сменились день/неделя. */
  refresh(now = new Date()) {
    const c = profile.data.challenges;
    const dk = dayKey(now);
    const wk = weekKey(now);
    let changed = false;
    if (c.day !== dk) {
      c.day = dk;
      c.daily = generateSet(dk, 'daily', 3);
      c.rerollUsed = false;
      changed = true;
    }
    if (c.week !== wk) {
      c.week = wk;
      c.weekly = generateSet(wk, 'weekly', 3);
      changed = true;
    }
    if (changed) profile.save();
    return changed;
  },

  all() {
    this.refresh();
    const c = profile.data.challenges;
    return [
      ...c.daily.map((x) => ({ ...x, kind: 'daily' })),
      ...c.weekly.map((x) => ({ ...x, kind: 'weekly' })),
    ];
  },

  /** Заменить одно ежедневное испытание (раз в день). */
  reroll(index) {
    const c = profile.data.challenges;
    if (c.rerollUsed || !c.daily[index] || c.daily[index].done) return false;
    const salt = 1 + Math.floor(Math.random() * 1e6);
    const fresh = generateSet(c.day, 'daily', 6, salt).filter((x) => !c.daily.some((d) => d.tpl === x.tpl));
    if (!fresh.length) return false;
    c.daily[index] = fresh[0];
    c.rerollUsed = true;
    profile.save(0);
    return true;
  },

  /** Забрать награду. */
  claim(kind, index) {
    const c = profile.data.challenges;
    const list = kind === 'weekly' ? c.weekly : c.daily;
    const ch = list[index];
    if (!ch || !ch.done || ch.claimed) return false;
    ch.claimed = true;
    profile.data.credits += ch.reward.credits;
    const career = profile.data.career;
    if (kind === 'weekly') career.weeklyDone = (career.weeklyDone || 0) + 1;
    else career.dailyDone = (career.dailyDone || 0) + 1;
    profile.save(0);
    progression.grant(ch.reward.xp, 'Испытание', { silent: true });
    toast({
      kind: 'gold',
      icon: 'check',
      title: 'Награда получена',
      text: `+${ch.reward.xp} XP · +${ch.reward.credits} кредитов`,
    });
    bus.emit('x:challenge', { kind, ch });
    return true;
  },

  unclaimedCount() {
    return this.all().filter((x) => x.done && !x.claimed).length;
  },

  handle(on, e) {
    this.refresh();
    const c = profile.data.challenges;
    const run = stats.run;
    for (const [kind, list] of [
      ['daily', c.daily],
      ['weekly', c.weekly],
    ]) {
      for (const ch of list) {
        // боевые испытания — только в забеге, мета-испытания — всегда
        if (!run.active && !TPL_MAP[ch.tpl]?.meta) continue;
        const wasDone = ch.done;
        if (applyEvent(ch, on, e, run)) {
          profile.save();
          if (!wasDone && ch.done) {
            toast({
              kind: 'xp',
              icon: iconFor(ch),
              title: kind === 'weekly' ? 'Недельное испытание выполнено' : 'Испытание выполнено',
              text: `${describe(ch)} — заберите награду в профиле`,
              time: 4800,
            });
          }
        }
      }
    }
  },

  init() {
    this.refresh();
    const o = { owner: 'challenges', prio: 8 };
    bus.on(EVENTS.KILL, (e) => this.handle('kill', e), o);
    bus.on(EVENTS.WAVE_END, (e) => this.handle('waveEnd', e), o);
    bus.on(EVENTS.MONEY, (e) => this.handle('money', e), o);
    bus.on(EVENTS.PICKUP, (e) => this.handle('pickup', e), o);
    // мета-события 1.4 (обработчики с телом в скобках — не вернуть false)
    for (const [ev, on] of [
      ['x:salvage', 'salvage'],
      ['x:craft', 'craft'],
      ['x:mutatorRun', 'mutatorRun'],
      ['x:sortieDone', 'sortie'],
    ])
      bus.on(
        ev,
        (e) => {
          this.handle(on, e);
        },
        o,
      );
    // в фигурных скобках: refresh() возвращает boolean, а `false` прервал бы цепочку MENU
    bus.on(
      EVENTS.MENU,
      () => {
        this.refresh();
      },
      o,
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.challenges = challenges;
}
