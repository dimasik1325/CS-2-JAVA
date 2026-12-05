// ============================================================
// ARENA STRIKE — bestiary, lore, tips, extended i18n content
// ============================================================

// ------------------------------------------------------------
// Enemy lore / codex entries
// ------------------------------------------------------------
export const BESTIARY = [
  {
    id: 'grunt',
    name: 'Грунт',
    class: 'Пехота',
    threat: 2,
    hp: 100,
    speed: 'Средняя',
    behavior: 'Атакует в ближнем бою, идёт напрямик. Основная масса волн.',
    weakness: null,
    weakTo: ['Любое оружие', 'Высокая точность'],
    strongAgainst: ['Беспорядочная стрельба'],
    drops: 'Патроны 18%, аптечки 18%',
    quote: '«Один из нас — недостаточно. Десять — уже проблема.»',
    firstWave: 1,
    tips: [
      'Стреляй в голову — множитель x1.8',
      'Используй укрытия, они идут напрямик',
      'Экономь патроны: с 30 в магазине хватит на 3 грунтов',
    ],
    color: '#66aa66',
  },
  {
    id: 'runner',
    name: 'Бегун',
    class: 'Штурмовик',
    threat: 3,
    hp: 60,
    speed: 'Очень высокая',
    behavior: 'Быстро сокращает дистанцию, бьёт часто, но слабо. Появляется с 2-й волны.',
    weakness: null,
    weakTo: ['Дробовик', 'Пистолет-пулемёт', 'Ловушки'],
    strongAgainst: ['Снайперка на длинной дистанции (пока бежит)'],
    drops: 'Патроны 15%',
    quote: '«Ты не успеешь перезарядиться.»',
    firstWave: 2,
    tips: [
      'Дробовик в упор мгновенно убивает',
      'Отступай и стреляй на бегу',
      'Скольжение ломает его тайминг',
    ],
    color: '#cccc44',
  },
  {
    id: 'tank',
    name: 'Тяжёлый',
    class: 'Танк',
    threat: 4,
    hp: 350,
    speed: 'Низкая',
    behavior: 'Медленный, берёт много урона, бьёт сильно. Идёт как таран.',
    weakness: 'Спина и голова',
    weakTo: ['Ракетница', 'Гранаты', 'Снайперка в голову'],
    strongAgainst: ['Пистолет', 'Оружие с низким уроном'],
    drops: 'Аптечки 40%, бонусы 15%',
    quote: '«Останови его — или он остановит тебя.»',
    firstWave: 4,
    tips: [
      'Не трать патроны в упор — бей в голову',
      'Взрывные бочки рядом — отличный урон',
      'Килстрик «Овердрайв» режет его за секунды',
    ],
    color: '#886644',
  },
  {
    id: 'sniper',
    name: 'Снайпер',
    class: 'Дальнобойный',
    threat: 5,
    hp: 80,
    speed: 'Средняя',
    behavior: 'Держит дистанцию ~30м, стреляет точными пулями с паузами.',
    weakness: 'Пока перезаряжается',
    weakTo: ['Рывок + ближний бой', 'Снайперка контр-выстрел'],
    strongAgainst: ['Открытая позиция без укрытий'],
    drops: 'Патроны для снайперки 25%',
    quote: '«Красная точка уже на тебе.»',
    firstWave: 5,
    tips: [
      'Видишь красный луч — немедленно за укрытие',
      'Рывок (Q) помогает закрыть дистанцию',
      'Первый выстрел делает паузу — используй её',
    ],
    color: '#aa4444',
  },
  {
    id: 'brute',
    name: 'Громила',
    class: 'Элита',
    threat: 6,
    hp: 700,
    speed: 'Очень низкая',
    behavior: 'Огромный, почти не отбрасывается, сносит укрытия одним ударом.',
    weakness: 'Голова (x2.2)',
    weakTo: ['Ракетница', 'Гранаты', 'Комбо-множитель'],
    strongAgainst: ['Одиночное оружие без урона по площади'],
    drops: 'Гарантированный бонус + аптечка',
    quote: '«Укрытие? Какое укрытие?»',
    firstWave: 7,
    tips: [
      'Не стой на его линии атаки',
      'Взрывные бочки на его пути',
      'Лучше убить снайперов сначала, потом заняться ним',
    ],
    color: '#aa2222',
  },
  {
    id: 'bomber',
    name: 'Камикадзе',
    class: 'Смертник',
    threat: 6,
    hp: 55,
    speed: 'Высокая',
    behavior: 'Бежит к тебе и взрывается. Детонация через 0.7с после сближения.',
    weakness: 'Убей на дистанции',
    weakTo: ['Любое оружие издалека', 'Дробовик'],
    strongAgainst: ['Паника в упор'],
    drops: 'Ничего (взрывается)',
    quote: '«Слышишь тиканье? Это не часы.»',
    firstWave: 6,
    tips: [
      'Слушай звук — он громче обычных шагов',
      'Не беги в него — отпрыгни вбок',
      'Дробовик останавливает на подлёте',
    ],
    color: '#ff6600',
  },
  {
    id: 'healer',
    name: 'Медик',
    class: 'Поддержка',
    threat: 5,
    hp: 130,
    speed: 'Средняя',
    behavior: 'Лечит союзников пульсами каждые 3 секунды в радиусе 12м.',
    weakness: 'Приоритетная цель',
    weakTo: ['Любое оружие — убивай первым'],
    strongAgainst: ['Игнорирование — враги не умирают'],
    drops: 'Аптечки 50%',
    quote: '«Он встанет. Они всегда встают.»',
    firstWave: 8,
    tips: [
      'Убивай МЕДИКА ПЕРВЫМ — иначе танк не умрёт',
      'Зелёное свечение выдаёт его',
      'Снайперка в голову — мгновенно',
    ],
    color: '#44ddaa',
  },
  {
    id: 'drone',
    name: 'Дрон',
    class: 'Летающий',
    threat: 4,
    hp: 70,
    speed: 'Высокая',
    behavior: 'Летает на высоте ~6м, стреляет ракетками, маневрирует.',
    weakness: 'Не успевает за быстрым поворотом',
    weakTo: ['ПП (высокий темп)', 'Винтовка'],
    strongAgainst: ['Медленное оружие, игнорирование'],
    drops: 'Патроны 20%',
    quote: '«Вверх не посмотришь — сверху прилетит.»',
    firstWave: 6,
    tips: [
      'Смотри вверх после каждой волны',
      'ADS помогает вести его в воздухе',
      'Двойной прыжок сближает, если он завис',
    ],
    color: '#44aaff',
  },
  {
    id: 'boss_warlord',
    name: 'Вождь',
    class: 'БОСС',
    threat: 10,
    hp: 3000,
    speed: 'Средняя',
    behavior: 'Мощные удары в ближнем бою, толкает укрытия. Появляется на 5/10/15... волнах.',
    weakness: 'Голова во время замаха',
    weakTo: ['Ракетница', 'Гранаты', 'Перки на урон'],
    strongAgainst: ['Медленное оружие без урона по площади'],
    drops: '3000 очков + 300 XP + гарантированный бонус',
    quote: '«Твой счёт обнулится. Мои — нет.»',
    firstWave: 5,
    tips: [
      'Килстрик «Ядерный удар» (15 серия) мгновенно убивает',
      'Не стой в упор — замах бьёт по площади',
      'Медик за спиной босса — сначала он',
    ],
    color: '#ff2266',
  },
  {
    id: 'boss_archon',
    name: 'Архонт',
    class: 'БОСС',
    threat: 10,
    hp: 2400,
    speed: 'Высокая',
    behavior: 'Дальний бой, призывает подмогу (гуны), телепортические рывки.',
    weakness: 'Пока призывает — стоит',
    weakTo: ['Снайперка', 'Ракетница', 'Высокий DPS'],
    strongAgainst: ['Затяжной бой — армия растёт'],
    drops: '3500 очков + 350 XP',
    quote: '«Я не один. Никогда.»',
    firstWave: 15,
    tips: [
      'Убивай призваных сразу, не копи',
      'Перезарядка после призыва — окно для DPS',
      'Сложность «Кошмар» умножает его HP x2',
    ],
    color: '#aa22ff',
  },
];

export function getBestiaryEntry(id) {
  return BESTIARY.find((b) => b.id === id) || null;
}

// ------------------------------------------------------------
// Loading-screen tips
// ------------------------------------------------------------
export const TIPS = [
  'Пробел — прыжок. Двойное нажатие — двойной прыжок.',
  'Q — рывок. Короткая неуязвимость, перезарядка 1.6с.',
  'Ctrl — приседание. Shift+Ctrl во время бега — скольжение.',
  'F — нож. Мгновенно убивает раненых, экономит патроны.',
  'G — граната. Кидай за укрытия и в толпу.',
  'Tab — пауза. M — включить/выключить миникарту.',
  'F1-F5 — активируют килстрики, когда полоска заполнена.',
  'Стреляй в красные бочки — взрыв наносит огромный урон.',
  'Медик (зелёный) лечит врагов — убивай его первым!',
  'Камикадзе взрывается при контакте — не подпускай близко.',
  'Комбо держится 2.5 секунды. Не теряй темп!',
  'Между волнами покупай перки — очки сгорают, если не потратить.',
  'Без урона за волну = +500 очков и достижение «Неприкасаемый».',
  'Хедшот даёт x1.5 к очкам и множитель урона.',
  'Снайпер (AWM) пробивает нескольких врагов насквозь.',
  'Дробовик бьёт 8 пулями — в упор это смертельно.',
  'MP5 идеален для быстрых целей, M249 — для толпы.',
  'RPG-7 наносит урон по площади — бей в кучу.',
  'Настроек → Прицел: 8 стилей и 8 цветов.',
  'Кодекс содержит 100 фич, статистику врагов и перки.',
  'Двойной урон (x2) складывается с килстриком «Овердрайв».',
  'Броня поглощает 70% урона, пока не кончится.',
  'Регенерация вне боя стартует через 5 секунд без урона.',
  'Скачанная карта «Подземелье Вармармы» — темнее и опаснее.',
  'Погода меняется сама: дождь снижает видимость, гроза слепит.',
  'Миникарта показывает боссов оранжевым, элитных — жёлтым.',
  'Килстрик «Радар» 15 сек показывает ВСЕХ врагов на карте.',
  'Скины оружия меняют цвет модели — золото за 2500 очков.',
  'Аим-ассист в настройках помогает с мышью на слабых ПК.',
  'Перки покупаются только между волнами — не пропусти окно.',
  'Джаггернаут даёт +50 HP, но не ускоряет перезарядку.',
  'Вампиризм возвращает 20% урона как здоровье.',
  'Скорая перезарядка на 30% быстрее — критично для снайперки.',
  'Сложность «Кошмар»: враги x2 HP, урон x1.8, очки x2.2.',
  'Рекорды сохраняются локально — таблица в меню.',
  'Достижения (20 шт) видны в Кодексе — серые ещё не получены.',
  'XP за уровень растёт: 100 + (ур-1)*75.',
  'Новое оружие открывается по уровням: MP5 с3, M249 с5, RPG с7.',
  'Лазер (крепление) уменьшает разброс бедрой стрельбы на 30%.',
  'Рукоятка снижает отдачу на 25% — ставь на AK и LMG.',
  'Расширенный магазин +40% патронов — для пулемёта обязательно.',
  'Глушитель делает тише, но -8% урона. Хорош для стелса-фанта.',
  'Экран статистики после смерти показывает точность и DPS.',
  'Пробей контейнеры (ящики) — иногда выпадают патроны.',
  'Дымовая граната (тип smoke) блокирует обзор ИИ.',
  'Режим «Полигон» в тренажёре тренирует хедшоты.',
  'Боты в практике реагируют на урон — не жди, пока подойдут.',
  'Миссии дня даютextra XP и очки за выполнение.',
  'Серия миссий (streak) увеличивает награду каждый день.',
  'Карьера-вызовы (100/500/1000 убийств) дают огромный XP.',
  'Звук шагов зависит от поверхности: металл, бетон, трава.',
  'Музыка генерируется процедурно — она никогда не повторяется.',
  'Экран загрузки показывает 100 фич — все реализованы.',
];

export function randomTip(rng = Math.random) {
  return TIPS[(rng() * TIPS.length) | 0];
}

// ------------------------------------------------------------
// Extended localization
// ------------------------------------------------------------
export const LOCALE = {
  ru: {
    // menus
    play: 'ИГРАТЬ', settings: 'НАСТРОЙКИ', codex: 'КОДЕКС', scores: 'РЕКОРДЫ',
    quit: 'ВЫХОД', resume: 'ПРОДОЛЖИТЬ', restart: 'ЗАНОВО', menu: 'В МЕНЮ',
    practice: 'ПОЛИГОН', missions: 'МИССИИ', loadout: 'СНАРЯЖЕНИЕ',
    bestiary: 'БЕСТИАРИЙ', statistics: 'СТАТИСТИКА', credits: 'КРЕДИТЫ',
    // hud
    wave: 'ВОЛНА', score: 'СЧЁТ', kills: 'УБИЙСТВ', level: 'УРОВЕНЬ',
    hp: 'ЗДОРОВЬЕ', armor: 'БРОНЯ', ammo: 'ПАТРОНЫ', stamina: 'ВЫНОСЛИВОСТЬ',
    enemies: 'ВРАГИ', combo: 'КОМБО', streak: 'СЕРИЯ', bonus: 'БОНУС',
    // states
    dead: 'ТЫ ПОГИБ', victory: 'ВОЛНА ОТБИТА', incoming: 'ПРИБЛИЖАЕТСЯ',
    paused: 'ПАУЗА', loading: 'ЗАГРУЗКА', intermission: 'ПЕРЕРЫВ',
    // actions
    buy: 'КУПИТЬ', sell: 'ПРОДАТЬ', equip: 'НАДЕТЬ', skip: 'ПРОПУСТИТЬ',
    claim: 'ЗАБРАТЬ', reroll: 'ОБНОВИТЬ', next: 'ДАЛЕЕ', back: 'НАЗАД',
    // shop
    perk: 'ПЕРК', attachment: 'КРЕПЛЕНИЕ', skin: 'СКИН', upgrade: 'АПГРЕЙД',
    locked: 'ЗАБЛОКИРОВАНО', owned: 'КУПЛЕНО', equipped: 'ВЫБРАНО',
    notEnough: 'НЕ ХВАТАЕТ ОЧКОВ', maxed: 'МАКСИМУМ',
    // settings labels
    sensitivity: 'Чувствительность', fov: 'Поле зрения', volume: 'Громкость',
    quality: 'Качество', crosshair: 'Прицел', language: 'Язык',
    shadows: 'Тени', resolutionScale: 'Масштаб разрешения',
    masterVolume: 'Общая громкость', musicVolume: 'Музыка', sfxVolume: 'Эффекты',
    invertY: 'Инверсия Y', showFps: 'FPS-счётчик', aimAssist: 'Аим-ассист',
    showMinimap: 'Миникарта', showKillfeed: 'Лента убийств',
    showDamageNumbers: 'Цифры урона', autoSprint: 'Автобег',
    // map select
    map: 'Карта', difficulty: 'Сложность',
    easy: 'Новобранец', normal: 'Солдат', hard: 'Ветеран', nightmare: 'Кошмар',
    // death screen
    stats: 'СТАТИСТИКА', accuracy: 'Точность', headshots: 'В ГОЛОВУ',
    distance: 'ДИСТАНЦИЯ', bestCombo: 'ЛУЧШЕЕ КОМБО', time: 'ВРЕМЯ',
    newRecord: 'НОВЫЙ РЕКОРД', yourScore: 'ТВОЙ СЧЁТ',
    // codex tabs
    weapons: 'Оружие', enemiesTab: 'Враги', perksTab: 'Перки',
    achievementsTab: 'Ачивки', streaksTab: 'Килстрики', featuresTab: '100 фич',
    // tutorial
    tutorialTitle: 'КАК ИГРАТЬ', tutorialStart: 'ПОНЯЛ, В БОЙ!',
    // misc
    new: 'НОВОЕ', bonusXP: 'БОНУСНЫЙ XP', coins: 'МОНЕТЫ',
    dayMissions: 'МИССИИ ДНЯ', claimAll: 'ЗАБРАТЬ ВСЁ',
    streakDays: 'ДНЕЙ ПОДРЯД', bestiaryHint: 'Убивай, чтобы открыть записи',
  },
  en: {
    play: 'PLAY', settings: 'SETTINGS', codex: 'CODEX', scores: 'SCORES',
    quit: 'QUIT', resume: 'RESUME', restart: 'RESTART', menu: 'MENU',
    practice: 'RANGE', missions: 'MISSIONS', loadout: 'LOADOUT',
    bestiary: 'BESTIARY', statistics: 'STATISTICS', credits: 'CREDITS',
    wave: 'WAVE', score: 'SCORE', kills: 'KILLS', level: 'LEVEL',
    hp: 'HEALTH', armor: 'ARMOR', ammo: 'AMMO', stamina: 'STAMINA',
    enemies: 'ENEMIES', combo: 'COMBO', streak: 'STREAK', bonus: 'BONUS',
    dead: 'YOU DIED', victory: 'WAVE CLEARED', incoming: 'INCOMING',
    paused: 'PAUSED', loading: 'LOADING', intermission: 'INTERMISSION',
    buy: 'BUY', sell: 'SELL', equip: 'EQUIP', skip: 'SKIP',
    claim: 'CLAIM', reroll: 'REROLL', next: 'NEXT', back: 'BACK',
    perk: 'PERK', attachment: 'ATTACHMENT', skin: 'SKIN', upgrade: 'UPGRADE',
    locked: 'LOCKED', owned: 'OWNED', equipped: 'EQUIPPED',
    notEnough: 'NOT ENOUGH SCORE', maxed: 'MAXED',
    sensitivity: 'Sensitivity', fov: 'Field of view', volume: 'Volume',
    quality: 'Quality', crosshair: 'Crosshair', language: 'Language',
    shadows: 'Shadows', resolutionScale: 'Resolution scale',
    masterVolume: 'Master volume', musicVolume: 'Music', sfxVolume: 'Effects',
    invertY: 'Invert Y', showFps: 'FPS counter', aimAssist: 'Aim assist',
    showMinimap: 'Minimap', showKillfeed: 'Killfeed',
    showDamageNumbers: 'Damage numbers', autoSprint: 'Auto sprint',
    map: 'Map', difficulty: 'Difficulty',
    easy: 'Rookie', normal: 'Soldier', hard: 'Veteran', nightmare: 'Nightmare',
    stats: 'STATISTICS', accuracy: 'Accuracy', headshots: 'HEADSHOTS',
    distance: 'DISTANCE', bestCombo: 'BEST COMBO', time: 'TIME',
    newRecord: 'NEW RECORD', yourScore: 'YOUR SCORE',
    weapons: 'Weapons', enemiesTab: 'Enemies', perksTab: 'Perks',
    achievementsTab: 'Achievements', streaksTab: 'Killstreaks', featuresTab: '100 Features',
    tutorialTitle: 'HOW TO PLAY', tutorialStart: 'GOT IT, LET\'S GO!',
    new: 'NEW', bonusXP: 'BONUS XP', coins: 'COINS',
    dayMissions: 'DAILY MISSIONS', claimAll: 'CLAIM ALL',
    streakDays: 'DAY STREAK', bestiaryHint: 'Kill to unlock entries',
  },
};

export function tr(lang, key) {
  return LOCALE[lang]?.[key] ?? LOCALE.ru[key] ?? key;
}

// ------------------------------------------------------------
// Enemy kill quotes / wave intro lines
// ------------------------------------------------------------
export const WAVE_INTROS = [
  (n) => `ВОЛНА ${n} — ДЕРЖИСЬ`,
  (n) => `ВОЛНА ${n} — ОНИ ИДУТ`,
  (n) => `ВОЛНА ${n} — БЕЗ ПОЩАДЫ`,
  (n) => `ВОЛНА ${n} — ВРЕМЯ ИСТЕКЛО`,
  (n) => `ВОЛНА ${n} — ПОКАЖИ ИМ`,
  (n) => `ВОЛНА ${n} — КРОВЬ НА АРЕНУ`,
];

export const BOSS_INTROS = [
  (n) => `⚠ БОСС-ВОЛНА ${n} ⚠`,
  (n) => `👑 ВОЛНА ${n} — БОСС`,
  (n) => `💀 ВОЛНА ${n} — ОН ЗДЕСЬ`,
];

export function waveIntro(wave, isBoss, rng = Math.random) {
  const arr = isBoss ? BOSS_INTROS : WAVE_INTROS;
  return arr[(rng() * arr.length) | 0](wave);
}

// ------------------------------------------------------------
// Achievement flavor text expansion
// ------------------------------------------------------------
export const ACHIEVEMENT_FLAVOR = {
  first_blood: 'Кровь пошла. Дальше будет хуже.',
  ten_kills: 'Разогрев завершён.',
  fifty_kills: 'Мясник с большой буквы.',
  hundred_kills: 'Сто. Ты монстр.',
  headhunter: 'Головы — твоя валюта.',
  double_kill: 'Два за один миг.',
  multi_kill: 'Четыре?! Серьёзно?',
  survive_5: 'Пять волн — ты умеешь.',
  survive_10: 'Десять. Ветеран арены.',
  untouchable: 'Ни единого царапины.',
  score_10k: 'Пять цифр на табло.',
  score_50k: 'Пятьдесят тысяч — рекорд.',
  level_5: 'Путь начался.',
  level_10: 'Десятый уровень. Серьёзно.',
  no_reload: 'Экономия патронов — искусство.',
  melee_only: 'Руки против мира.',
  grenade_kill: 'Осколки делают своё дело.',
  rocket_lock: 'Ракета в полёте.',
  boss_slayer: 'Короны к твоим ногам.',
  speed_demon: 'Демон скорости — 15 за 10 сек.',
};

// ------------------------------------------------------------
// Contextual help: shows hint when player struggles
// ------------------------------------------------------------
export class ContextualHelp {
  constructor() {
    this.hintsShown = new Set();
    this.cooldown = 0;
    this.queue = [];
  }

  // evaluate game state and push hints
  evaluate(state) {
    if (this.cooldown > 0) return null;
    const checks = [
      {
        id: 'low_hp',
        cond: () => state.hp < 30 && state.hp > 0 && !state.hasMedkit,
        text: 'HP низкое! Ищи зелёный ящик аптечки или отступи.',
        priority: 10,
      },
      {
        id: 'no_ammo',
        cond: () => state.ammo === 0 && state.reserve === 0,
        text: 'Патроны кончились — бери синий ящик или меняй оружие (1/2)!',
        priority: 9,
      },
      {
        id: 'boss',
        cond: () => state.bossAlive && !this.hintsShown.has('boss'),
        text: 'БОСС! Бей в голову, используй гранаты и укрытия.',
        priority: 8,
      },
      {
        id: 'healer',
        cond: () => state.healerAlive && !this.hintsShown.has('healer'),
        text: 'Медик лечит врагов — убей его ПЕРВЫМ (зелёный)!',
        priority: 7,
      },
      {
        id: 'bomber',
        cond: () => state.bomberNear && !this.hintsShown.has('bomber'),
        text: 'Камикадзе рядом! Отпрыгни вбок или застрель его!',
        priority: 8,
      },
      {
        id: 'streak_ready',
        cond: () => state.streakReady && !this.hintsShown.has('streak'),
        text: 'Килстрик готов! Нажми F1-F5 для активации.',
        priority: 6,
      },
      {
        id: 'shop_open',
        cond: () => state.inShop && !this.hintsShown.has('shop'),
        text: 'Магазин открыт — купи перк, потом «В БОЙ».',
        priority: 5,
      },
      {
        id: 'combo_high',
        cond: () => state.combo >= 15 && !this.hintsShown.has('combo'),
        text: 'Комбо x15! Не останавливайся — множитель растёт!',
        priority: 4,
      },
      {
        id: 'drowning',
        cond: () => state.enemies > 12 && !this.hintsShown.has('swarm'),
        text: 'Много врагов — используй взрывные бочки и гранаты.',
        priority: 6,
      },
      {
        id: 'idle',
        cond: () => state.idleTime > 12 && state.waveActive && !this.hintsShown.has('idle'),
        text: 'Ты стоишь — волна не отступит. Вперёд!',
        priority: 3,
      },
    ];

    const ready = checks
      .filter((c) => {
        try { return c.cond(); } catch (e) { return false; }
      })
      .sort((a, b) => b.priority - a.priority);

    if (!ready.length) return null;
    const hint = ready[0];
    this.hintsShown.add(hint.id === 'boss' ? 'boss' : hint.id);
    this.cooldown = 8;
    return hint;
  }

  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
  }

  reset() {
    this.hintsShown.clear();
    this.cooldown = 3;
    this.queue = [];
  }
}
