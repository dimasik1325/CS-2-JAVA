// ============================================================
// ARENA STRIKE — interactive tutorials, onboarding, coach
// marks, contextual lessons, mastery checks
// ============================================================

// ------------------------------------------------------------
// Lesson definitions (step-by-step)
// ------------------------------------------------------------
export const LESSONS = [
  {
    id: 'basic_move',
    name: 'Передвижение',
    icon: '🚶',
    steps: [
      { id: 's1', text: 'Нажми W, чтобы идти вперёд', check: (st) => st.movedFwd, timeout: 15 },
      { id: 's2', text: 'Нажми S — шаг назад', check: (st) => st.movedBack, timeout: 10 },
      { id: 's3', text: 'Поверни мышью — осмотрись', check: (st) => st.turned, timeout: 10 },
      { id: 's4', text: 'Нажми Space — прыжок', check: (st) => st.jumped, timeout: 10 },
      { id: 's5', text: 'Зажми Shift — спринт, Ctrl — присесть', check: (st) => st.sprinted && st.crouched, timeout: 15 },
    ],
    reward: { xp: 100, money: 50 },
  },
  {
    id: 'basic_shoot',
    name: 'Стрельба',
    icon: '🔫',
    steps: [
      { id: 's1', text: 'ЛКМ — выстрел', check: (st) => st.fired, timeout: 10 },
      { id: 's2', text: 'ПКМ — прицел (ADS)', check: (st) => st.ads, timeout: 10 },
      { id: 's3', text: 'R — перезарядка', check: (st) => st.reloaded, timeout: 15 },
      { id: 's4', text: '1 / 2 — смена оружия', check: (st) => st.switched, timeout: 10 },
      { id: 's5', text: 'Попади в мишень 3 раза', check: (st) => st.hits >= 3, timeout: 20 },
    ],
    reward: { xp: 150, money: 75 },
  },
  {
    id: 'basic_nade',
    name: 'Гранаты',
    icon: '💣',
    steps: [
      { id: 's1', text: 'G — бросить гранату', check: (st) => st.grenade, timeout: 10 },
      { id: 's2', text: 'Подожди взрыва', check: (st) => st.exploded, timeout: 8 },
      { id: 's3', text: 'Убей врага гранатой', check: (st) => st.nadeKill, timeout: 30 },
    ],
    reward: { xp: 200, money: 100 },
  },
  {
    id: 'basic_melee',
    name: 'Ближний бой',
    icon: '🔪',
    steps: [
      { id: 's1', text: 'F — удар ножом', check: (st) => st.melee, timeout: 10 },
      { id: 's2', text: 'Убей врага ножом', check: (st) => st.meleeKill, timeout: 30 },
    ],
    reward: { xp: 180, money: 90 },
  },
  {
    id: 'basic_shop',
    name: 'Магазин',
    icon: '🛒',
    steps: [
      { id: 's1', text: 'Открой магазин (B между волнами)', check: (st) => st.openedShop, timeout: 20 },
      { id: 's2', text: 'Купи любое улучшение', check: (st) => st.bought, timeout: 20 },
      { id: 's3', text: 'Продолжи волну', check: (st) => st.nextWave, timeout: 30 },
    ],
    reward: { xp: 150, money: 150 },
  },
  {
    id: 'advanced_slide',
    name: 'Слайд и бхоп',
    icon: '🏃',
    steps: [
      { id: 's1', text: 'В спринте нажми Ctrl — слайд', check: (st) => st.slid, timeout: 15 },
      { id: 's2', text: 'Приземляясь жми Space — бхоп', check: (st) => st.bhop, timeout: 20 },
      { id: 's3', text: 'Соедини слайд и прыжок', check: (st) => st.slideJump, timeout: 20 },
    ],
    reward: { xp: 300, money: 200 },
  },
  {
    id: 'advanced_headshot',
    name: 'Хедшоты',
    icon: '🎯',
    steps: [
      { id: 's1', text: 'Нанеси 5 хедшотов', check: (st) => st.headshots >= 5, timeout: 60 },
      { id: 's2', text: 'Серия из 3 хедшотов подряд', check: (st) => st.hsStreak >= 3, timeout: 40 },
    ],
    reward: { xp: 350, money: 250 },
  },
  {
    id: 'advanced_streaks',
    name: 'Серии убийств',
    icon: '🔥',
    steps: [
      { id: 's1', text: 'Набери серию x3', check: (st) => st.streak >= 3, timeout: 30 },
      { id: 's2', text: 'Набери серию x5', check: (st) => st.streak >= 5, timeout: 40 },
      { id: 's3', text: 'Активируй бонус серии', check: (st) => st.streakUsed, timeout: 30 },
    ],
    reward: { xp: 400, money: 300 },
  },
];

// ------------------------------------------------------------
// Tutorial runner
// ------------------------------------------------------------
export class TutorialRunner {
  constructor() {
    this.activeLesson = null;
    this.stepIdx = 0;
    this.stepTime = 0;
    this.totalTime = 0;
    this.state = {};
    this.completed = new Set();
    this.failures = 0;
    this.paused = false;
    this.hintsShown = 0;
    this.onStepDone = null;
    this.onLessonDone = null;
    this.onFail = null;
  }

  available() {
    return LESSONS.filter((l) => !this.completed.has(l.id));
  }

  start(lessonId) {
    const lesson = LESSONS.find((l) => l.id === lessonId);
    if (!lesson || this.completed.has(lessonId)) return false;
    this.activeLesson = lesson;
    this.stepIdx = 0;
    this.stepTime = 0;
    this.totalTime = 0;
    this.state = {};
    this.failures = 0;
    this.paused = false;
    return true;
  }

  stop(failed = false) {
    const lesson = this.activeLesson;
    this.activeLesson = null;
    this.stepIdx = 0;
    if (failed) this.failures++;
    return lesson;
  }

  // call every frame with input/event state flags
  update(dt, flags = {}) {
    if (!this.activeLesson || this.paused) return null;

    Object.assign(this.state, flags);
    this.stepTime += dt;
    this.totalTime += dt;

    const step = this.activeLesson.steps[this.stepIdx];
    if (!step) return null;

    // timeout
    if (step.timeout && this.stepTime > step.timeout) {
      // reset step time, give hint
      this.stepTime = 0;
      this.hintsShown++;
      if (this.hintsShown > 3) {
        // fail lesson
        const l = this.stop(true);
        if (this.onFail) this.onFail(l, 'timeout');
        return { type: 'fail', reason: 'timeout', lesson: l };
      }
      return { type: 'hint', text: step.text, lesson: this.activeLesson };
    }

    let ok = false;
    try {
      ok = !!step.check(this.state);
    } catch (e) {
      ok = false;
    }

    if (ok) {
      const lesson = this.activeLesson;
      const nextIdx = this.stepIdx + 1;
      if (this.onStepDone) this.onStepDone(lesson, step, nextIdx);

      if (nextIdx >= lesson.steps.length) {
        this.completed.add(lesson.id);
        this.activeLesson = null;
        this.stepIdx = 0;
        if (this.onLessonDone) this.onLessonDone(lesson, this.totalTime);
        return { type: 'complete', lesson, time: this.totalTime, reward: lesson.reward };
      }

      this.stepIdx = nextIdx;
      this.stepTime = 0;
      const next = lesson.steps[this.stepIdx];
      return { type: 'step', text: next.text, lesson, index: this.stepIdx };
    }

    return { type: 'progress', lesson: this.activeLesson, step, index: this.stepIdx };
  }

  currentText() {
    if (!this.activeLesson) return null;
    const step = this.activeLesson.steps[this.stepIdx];
    if (!step) return null;
    return {
      lesson: this.activeLesson.name,
      icon: this.activeLesson.icon,
      text: step.text,
      progress: `${this.stepIdx + 1}/${this.activeLesson.steps.length}`,
      timeLeft: step.timeout ? Math.max(0, step.timeout - this.stepTime) : null,
    };
  }

  resetAll() {
    this.completed.clear();
    this.activeLesson = null;
    this.failures = 0;
  }

  serialize() {
    return {
      completed: [...this.completed],
      failures: this.failures,
    };
  }

  load(data) {
    if (!data) return;
    this.completed = new Set(data.completed || []);
    this.failures = data.failures || 0;
  }
}

// ------------------------------------------------------------
// Coach marks (one-time UI callouts)
// ------------------------------------------------------------
export const COACH_MARKS = [
  { id: 'cm_shop', target: '#btn-shop', title: 'Магазин', text: 'Здесь покупай оружие и перки между волнами', once: true, key: 'cm_shop' },
  { id: 'cm_minimap', target: '#minimap', title: 'Миникарта', text: 'Красные точки — враги. Смотри на углы.', once: true, key: 'cm_minimap' },
  { id: 'cm_streak', target: '#streak-bar', title: 'Серии', text: 'Собирай фраги — активируй бонус клавишей F', once: true, key: 'cm_streak' },
  { id: 'cm_weapon', target: '#weapon-panel', title: 'Оружие', text: '1/2 — слоты, 3 — нож, R — перезарядка', once: true, key: 'cm_weapon' },
  { id: 'cm_wave', target: '#wave-banner', title: 'Волна', text: 'Каждая волна сложнее. Готовься в паузе.', once: true, key: 'cm_wave' },
];

export class CoachMarkManager {
  constructor() {
    this.queue = [];
    this.shown = new Set();
    this.active = null;
    this.load();
  }

  enqueue(id) {
    const mark = COACH_MARKS.find((m) => m.id === id);
    if (!mark) return false;
    if (mark.once && (this.shown.has(mark.key) || this.isDone(mark.key))) return false;
    if (!this.queue.find((q) => q.id === id)) this.queue.push(mark);
    return true;
  }

  next() {
    if (this.active) return this.active;
    while (this.queue.length) {
      const m = this.queue.shift();
      if (m.once && this.shown.has(m.key)) continue;
      this.active = m;
      return m;
    }
    return null;
  }

  dismiss() {
    if (!this.active) return null;
    const m = this.active;
    this.active = null;
    this.shown.add(m.key);
    this.save();
    return m;
  }

  isDone(key) {
    try {
      return localStorage.getItem(`arena_cm_${key}`) === '1';
    } catch (e) {
      return false;
    }
  }

  save() {
    try {
      for (const k of this.shown) {
        localStorage.setItem(`arena_cm_${k}`, '1');
      }
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      for (const m of COACH_MARKS) {
        if (localStorage.getItem(`arena_cm_${m.key}`) === '1') {
          this.shown.add(m.key);
        }
      }
    } catch (e) { /* ignore */ }
  }

  reset() {
    this.shown.clear();
    this.queue = [];
    this.active = null;
    try {
      for (const m of COACH_MARKS) {
        localStorage.removeItem(`arena_cm_${m.key}`);
      }
    } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------
// Contextual tips by situation
// ------------------------------------------------------------
export const SITUATION_TIPS = {
  low_hp: [
    'HP ниже 30% — отступи и найди аптечку.',
    'Не геройствуй: пережди волну из укрытия.',
    'Купи броню в магазине после этой волны.',
  ],
  many_enemies: [
    'Врагов много — используй гранату.',
    'Оттяни их к узкому проходу.',
    'Серия убийств даст бонус — не останавливайся.',
  ],
  boss: [
    'Босс! Целись в голову для максимального урона.',
    'Не стой на месте — босс бьёт по площади.',
    'Используй колонны как укрытие от снарядов.',
  ],
  low_ammo: [
    'Патроны кончаются — смени оружие (2).',
    'Перезарядись за укрытием, не на открытом.',
    'Купи патроны у торговца.',
  ],
  wave_start: [
    'Новая волна: проверь углы на миникарте.',
    'Поставь мину у главного входа.',
    'Спринт в начале — займёшь позицию первым.',
  ],
  night: [
    'Темно — включай фонарь на оружии.',
    'Слушай шаги: звук важнее зрения.',
    'Держись у источников света.',
  ],
};

export class TipManager {
  constructor() {
    this.cooldown = 0;
    this.interval = 25;
    this.lastCategory = null;
    this.shownCount = 0;
    this.enabled = true;
    this.queue = [];
  }

  // request a tip for category
  request(category) {
    if (!this.enabled) return null;
    if (this.cooldown > 0) return null;
    const list = SITUATION_TIPS[category];
    if (!list || !list.length) return null;
    // avoid same category twice in a row
    let pick = list[(Math.random() * list.length) | 0];
    if (category === this.lastCategory && list.length > 1) {
      pick = list[(list.indexOf(pick) + 1) % list.length];
    }
    this.lastCategory = category;
    this.cooldown = this.interval;
    this.shownCount++;
    return { category, text: pick };
  }

  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
  }

  // auto situation detection from game state
  autoCheck(state) {
    if (!state || state.inMenu) return null;
    if (state.bossAlive) return this.request('boss');
    if (state.hpRatio !== undefined && state.hpRatio < 0.3) return this.request('low_hp');
    if (state.ammoRatio !== undefined && state.ammoRatio < 0.2) return this.request('low_ammo');
    if (state.enemyCount >= 8) return this.request('many_enemies');
    if (state.waveStart) return this.request('wave_start');
    if (state.isNight) return this.request('night');
    return null;
  }
}

// ------------------------------------------------------------
// Mastery checks: prove the player learned a mechanic
// ------------------------------------------------------------
export const MASTERY_CHECKS = [
  { id: 'm_slide_dist', name: 'Слайд на 8м', test: (s) => (s.maxSlideDist || 0) >= 8 },
  { id: 'm_bhop3', name: 'Три бхопа подряд', test: (s) => (s.bhopChain || 0) >= 3 },
  { id: 'm_nade_bank', name: 'Граната от стены', test: (s) => !!s.nadeBankKill },
  { id: 'm_180_flick', name: 'Разворот 180° + кил', test: (s) => !!s.flick180 },
  { id: 'm_noscope', name: 'Ноускоп', test: (s) => !!s.noscopeKill },
  { id: 'm_collateral', name: 'Два в одном выстреле', test: (s) => (s.collateral || 0) >= 2 },
  { id: 'm_airshot', name: 'Враг в воздухе', test: (s) => !!s.airshot },
  { id: 'm_wallbang', name: 'Сквозь стену', test: (s) => !!s.wallbang },
  { id: 'm_melee_range', name: 'Нож с 3м', test: (s) => !!s.longMelee },
  { id: 'm_dropshot', name: 'Дропшот', test: (s) => !!s.dropshot },
];

export class MasteryTracker {
  constructor() {
    this.unlocked = new Set();
    this.session = {};
    this.load();
  }

  // update live session counters
  bump(key, n = 1) {
    this.session[key] = (this.session[key] || 0) + n;
  }

  set(key, v) {
    this.session[key] = v;
  }

  // evaluate all checks against session snapshot
  evaluate() {
    const newOnes = [];
    for (const c of MASTERY_CHECKS) {
      if (this.unlocked.has(c.id)) continue;
      let ok = false;
      try {
        ok = !!c.test(this.session);
      } catch (e) {
        ok = false;
      }
      if (ok) {
        this.unlocked.add(c.id);
        newOnes.push(c);
      }
    }
    if (newOnes.length) this.save();
    return newOnes;
  }

  // called on kill to test kill-related
  onKill(info) {
    if (info.headshot) this.bump('headshots');
    if (info.noscope) this.session.noscopeKill = true;
    if (info.collateral) this.session.collateral = (this.session.collateral || 0) + 1;
    if (info.airshot) this.session.airshot = true;
    if (info.wallbang) this.session.wallbang = true;
    if (info.melee && info.distance > 2.5) this.session.longMelee = true;
    if (info.dropshot) this.session.dropshot = true;
    return this.evaluate();
  }

  progress() {
    return {
      unlocked: this.unlocked.size,
      total: MASTERY_CHECKS.length,
      pct: ((this.unlocked.size / MASTERY_CHECKS.length) * 100).toFixed(0),
    };
  }

  resetSession() {
    this.session = {};
  }

  save() {
    try {
      localStorage.setItem('arena_mastery', JSON.stringify([...this.unlocked]));
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      const raw = localStorage.getItem('arena_mastery');
      if (raw) this.unlocked = new Set(JSON.parse(raw));
    } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------
// Onboarding flow for first launch
// ------------------------------------------------------------
export class Onboarding {
  constructor() {
    this.step = 0;
    this.done = false;
    this.startedAt = 0;
    this.steps = [
      { id: 'welcome', title: 'Добро пожаловать в Arena Strike', text: 'Быстрый шутер с волнами врагов, магазином и прогрессом.' },
      { id: 'controls', title: 'Управление', text: 'WASD — движение, мышь — прицел, ЛКМ — огонь, R — перезарядка, B — магазин.' },
      { id: 'waves', title: 'Волны', text: 'Каждая волна злее предыдущей. Между ними — магазин и пауза.' },
      { id: 'streaks', title: 'Серии и бонусы', text: 'Серия убийств открывает бонусы: F1–F5 или кнопки на экране.' },
      { id: 'progress', title: 'Прогресс', text: 'Опыт, уровни, достижения и косметика сохраняются локально.' },
      { id: 'go', title: 'В бой!', text: 'Удачи, новичок. Арена ждёт.' },
    ];
    this.load();
  }

  start() {
    if (this.done) return false;
    this.step = 0;
    this.startedAt = performance.now();
    return true;
  }

  next() {
    this.step++;
    if (this.step >= this.steps.length) {
      this.done = true;
      this.save();
      return null;
    }
    return this.steps[this.step];
  }

  current() {
    if (this.done || this.step >= this.steps.length) return null;
    return this.steps[this.step];
  }

  skip() {
    this.done = true;
    this.save();
  }

  save() {
    try {
      localStorage.setItem('arena_onboarding', JSON.stringify({ done: this.done, step: this.step }));
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      const raw = localStorage.getItem('arena_onboarding');
      if (raw) {
        const d = JSON.parse(raw);
        this.done = !!d.done;
        this.step = d.step || 0;
      }
    } catch (e) { /* ignore */ }
  }
}
