// =============================================================================
// Данные: сезонный пропуск, звания-подписи и баннеры профиля
// -----------------------------------------------------------------------------
// Сезон длится три месяца. Весь опыт, который получает игрок (убийства, волны,
// испытания, операции), одновременно идёт в сезонный прогресс. На каждом из 50
// уровней пропуска лежит награда, которую нужно забрать в панели «Сезон».
// После 50-го уровня каждые SEASON_BONUS_XP опыта дают бонусные кредиты.
// =============================================================================

/**
 * Расписание сезонов. Каждый длится три месяца; после последнего записанного
 * сезона расписание продолжается автоматически по кругу тем (зима → весна →
 * лето → осень) с увеличением номера.
 */
export const SEASONS = [
  {
    id: 's1-2026',
    num: 1,
    theme: 'winter',
    name: 'Сезон 1 · Мёртвый сезон',
    short: 'Мёртвый сезон',
    start: '2026-11-01',
    end: '2027-02-01',
    desc: 'Зима пришла раньше срока. Снег скрывает следы, туман — силуэты. Выживают те, кто не останавливается.',
  },
  {
    id: 's2-2027',
    num: 2,
    theme: 'spring',
    name: 'Сезон 2 · Оттепель',
    short: 'Оттепель',
    start: '2027-02-01',
    end: '2027-05-01',
    desc: 'Снег сошёл и обнажил то, что зима прятала три месяца. Реки вышли из берегов, и вместе с водой в город пришли новые орды.',
  },
  {
    id: 's3-2027',
    num: 3,
    theme: 'summer',
    name: 'Сезон 3 · Пыльное лето',
    short: 'Пыльное лето',
    start: '2027-05-01',
    end: '2027-08-01',
    desc: 'Сорок градусов в тени, а тени почти не осталось. Пыльные бури приходят без предупреждения — и в них слышно шарканье тысяч ног.',
  },
  {
    id: 's4-2027',
    num: 4,
    theme: 'autumn',
    name: 'Сезон 4 · Листопад',
    short: 'Листопад',
    start: '2027-08-01',
    end: '2027-11-01',
    desc: 'Год с начала вспышки. Город засыпан листьями, а под ними — то, что не успело дойти до зимы. Время собирать урожай.',
  },
];

/** Темы сезонов: уникальные награды { уровень: награда } заменяют базовую дорожку. */
export const SEASON_THEMES = {
  winter: {
    name: 'Мёртвый сезон',
    color: '#9fd8ff',
    unique: {
      42: { type: 'title', id: 'winter' },
      49: { type: 'title', id: 'legend' },
      50: { type: 'banner', id: 'deadseason' },
    },
  },
  spring: {
    name: 'Оттепель',
    color: '#7be08a',
    unique: {
      42: { type: 'title', id: 'floodwalker' },
      49: { type: 'title', id: 'thaw' },
      50: { type: 'banner', id: 'thaw' },
    },
  },
  summer: {
    name: 'Пыльное лето',
    color: '#ffb547',
    unique: {
      42: { type: 'title', id: 'dustrunner' },
      49: { type: 'title', id: 'scorched' },
      50: { type: 'banner', id: 'heat' },
    },
  },
  autumn: {
    name: 'Листопад',
    color: '#ff7a4a',
    unique: {
      42: { type: 'title', id: 'leafcutter' },
      49: { type: 'title', id: 'harvest' },
      50: { type: 'banner', id: 'fall' },
    },
  },
};

const THEME_ORDER = ['winter', 'spring', 'summer', 'autumn'];

/** Сдвиг даты 'YYYY-MM-DD' на n месяцев (UTC). */
export function addMonths(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** Сезон с номером num (из расписания или сгенерированный по кругу тем). */
export function seasonByNum(num) {
  const known = SEASONS.find((x) => x.num === num);
  if (known) return known;
  const last = SEASONS[SEASONS.length - 1];
  const k = num - last.num;
  const theme = THEME_ORDER[(THEME_ORDER.indexOf(last.theme) + k) % THEME_ORDER.length];
  const start = addMonths(last.end, (k - 1) * 3);
  const end = addMonths(start, 3);
  const name = SEASON_THEMES[theme].name;
  return {
    id: `s${num}-${start.slice(0, 4)}`,
    num,
    theme,
    name: `Сезон ${num} · ${name}`,
    short: name,
    start,
    end,
    desc: 'Карантин продолжается. Новый сезон — новые награды для тех, кто ещё держится.',
  };
}

/** Сезон, идущий в момент ms (чистая функция). До первого сезона — первый. */
export function seasonAt(ms) {
  for (let n = 1; n < 400; n++) {
    const s = seasonByNum(n);
    if (ms < Date.parse(s.end + 'T00:00:00Z')) return s;
  }
  return seasonByNum(400);
}

/** Текущий сезон. Объект живой: при смене сезона обновляется на месте. */
export const SEASON = { ...seasonAt(Date.now()) };

export const SEASON_TIERS = 50;
export const SEASON_TIER_XP = 3000;
export const SEASON_BONUS_XP = 6000;
export const SEASON_BONUS_CREDITS = 300;

// ---------------------------------------------------------------- Подписи
// Подпись — короткий титул под позывным в профиле и в главном меню.
export const TITLES = [
  { id: 'rookie', name: 'Новобранец', source: 'default' },
  { id: 'survivor', name: 'Выживший', source: 'season' },
  { id: 'scavenger', name: 'Мародёр', source: 'season' },
  { id: 'medic', name: 'Полевой медик', source: 'season' },
  { id: 'sniper', name: 'Глаз орла', source: 'season' },
  { id: 'demolisher', name: 'Подрывник', source: 'season' },
  { id: 'butcher', name: 'Мясник', source: 'season' },
  { id: 'ghost', name: 'Призрак', source: 'season' },
  { id: 'stormer', name: 'Штурмовик', source: 'season' },
  { id: 'winter', name: 'Зимний волк', source: 'season' },
  { id: 'nightwalker', name: 'Ночной охотник', source: 'season' },
  { id: 'titanslayer', name: 'Убийца титанов', source: 'season' },
  { id: 'legend', name: 'Легенда карантина', source: 'season' },
  { id: 'deadseason', name: 'Хозяин мёртвого сезона', source: 'season' },
  { id: 'operator', name: 'Оперативник', source: 'operations' },
  { id: 'savior', name: 'Спаситель города', source: 'operations' },
  { id: 'veteran', name: 'Ветеран', source: 'level' },
  { id: 'elite', name: 'Элита', source: 'level' },
  { id: 'prestige', name: 'Престиж', source: 'prestige' },
  { id: 'hunter', name: 'Охотник за головами', source: 'bounties' },
  { id: 'floodwalker', name: 'Бродяга половодья', source: 'season' },
  { id: 'thaw', name: 'Вестник оттепели', source: 'season' },
  { id: 'dustrunner', name: 'Пыльный бегун', source: 'season' },
  { id: 'scorched', name: 'Повелитель зноя', source: 'season' },
  { id: 'leafcutter', name: 'Жнец листопада', source: 'season' },
  { id: 'harvest', name: 'Хозяин урожая', source: 'season' },
  { id: 'architect', name: 'Архитектор', source: 'base' },
  { id: 'madman', name: 'Безумец', source: 'mutators' },
];
export const TITLE_MAP = Object.fromEntries(TITLES.map((t) => [t.id, t]));

// ---------------------------------------------------------------- Баннеры
// Баннер — фон шапки профиля. CSS-градиент применяется через переменную --banner.
export const BANNERS = [
  {
    id: 'default',
    name: 'Графит',
    css: 'linear-gradient(120deg, rgba(198,244,50,.10), rgba(255,255,255,.02) 60%)',
    source: 'default',
  },
  {
    id: 'frost',
    name: 'Иней',
    css: 'linear-gradient(120deg, rgba(158,240,255,.22), rgba(40,70,110,.25) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'ember',
    name: 'Угли',
    css: 'linear-gradient(120deg, rgba(255,106,60,.28), rgba(120,20,10,.25) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'toxic',
    name: 'Токсин',
    css: 'linear-gradient(120deg, rgba(120,255,60,.26), rgba(20,80,10,.28) 60%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'night',
    name: 'Полночь',
    css: 'linear-gradient(120deg, rgba(110,90,255,.30), rgba(20,16,60,.40) 60%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'blood',
    name: 'Кровавая луна',
    css: 'radial-gradient(120% 160% at 0% 0%, rgba(255,40,40,.35), rgba(40,0,0,.4) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'gold',
    name: 'Золото',
    css: 'linear-gradient(120deg, rgba(255,213,107,.32), rgba(120,80,10,.25) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'aurora',
    name: 'Северное сияние',
    css: 'linear-gradient(100deg, rgba(60,255,180,.22), rgba(80,120,255,.22) 45%, rgba(200,80,255,.20) 80%)',
    source: 'season',
  },
  {
    id: 'urban',
    name: 'Мегаполис',
    css: 'repeating-linear-gradient(135deg, rgba(255,255,255,.05) 0 2px, transparent 2px 12px), linear-gradient(120deg, rgba(103,198,255,.18), rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'hazard',
    name: 'Опасная зона',
    css: 'repeating-linear-gradient(135deg, rgba(255,200,40,.16) 0 14px, rgba(0,0,0,.2) 14px 28px)',
    source: 'season',
  },
  {
    id: 'deadseason',
    name: 'Мёртвый сезон',
    css: 'radial-gradient(90% 140% at 100% 0%, rgba(158,240,255,.30), transparent 60%), radial-gradient(90% 140% at 0% 100%, rgba(255,74,61,.22), transparent 60%), rgba(255,255,255,.02)',
    source: 'season',
  },
  {
    id: 'campaign',
    name: 'Рассвет',
    css: 'linear-gradient(180deg, rgba(255,170,80,.28), rgba(255,90,120,.18) 50%, rgba(40,30,80,.3))',
    source: 'operations',
  },
  {
    id: 'thaw',
    name: 'Оттепель',
    css: 'linear-gradient(120deg, rgba(123,224,138,.22), rgba(103,198,255,.10) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'heat',
    name: 'Зной',
    css: 'linear-gradient(120deg, rgba(255,181,71,.26), rgba(255,122,74,.12) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'fall',
    name: 'Листопад',
    css: 'linear-gradient(120deg, rgba(255,122,74,.24), rgba(198,120,40,.12) 55%, rgba(255,255,255,.02))',
    source: 'season',
  },
  {
    id: 'citadel',
    name: 'Цитадель',
    css: 'repeating-linear-gradient(135deg, rgba(198,244,50,.08) 0 10px, rgba(255,255,255,.02) 10px 20px)',
    source: 'base',
  },
  {
    id: 'epilogue',
    name: 'Наконец-то тихо',
    css: 'linear-gradient(120deg, rgba(154,168,255,.22), rgba(0,0,0,.2) 60%)',
    source: 'operations',
  },
];
export const BANNER_MAP = Object.fromEntries(BANNERS.map((b) => [b.id, b]));

// ---------------------------------------------------------------- Награды
// Типы: credits { n }, tokens { n }, title { id }, banner { id },
//       boost { runs } (опыт ×1,5 на N забегов), supply { grenades, medkits, armor }
const R = {
  credits: (n) => ({ type: 'credits', n }),
  tokens: (n) => ({ type: 'tokens', n }),
  title: (id) => ({ type: 'title', id }),
  banner: (id) => ({ type: 'banner', id }),
  boost: (runs) => ({ type: 'boost', runs }),
  supply: (o) => ({ type: 'supply', ...o }),
};

/** Базовая дорожка наград (индекс 0 — уровень 1). Уникальные награды темы заменяют свои уровни. */
export const BASE_REWARDS = [
  R.credits(150), // 1
  R.supply({ grenades: 2 }),
  R.title('survivor'),
  R.credits(200),
  R.banner('frost'), // 5
  R.boost(1),
  R.credits(250),
  R.supply({ medkits: 2 }),
  R.title('scavenger'),
  R.tokens(1), // 10
  R.credits(300),
  R.supply({ armor: 1 }),
  R.banner('urban'),
  R.boost(2),
  R.title('medic'), // 15
  R.credits(350),
  R.supply({ grenades: 3, medkits: 1 }),
  R.banner('toxic'),
  R.credits(400),
  R.tokens(1), // 20
  R.title('sniper'),
  R.boost(2),
  R.banner('ember'),
  R.credits(450),
  R.title('demolisher'), // 25
  R.supply({ grenades: 4, armor: 1 }),
  R.credits(500),
  R.banner('hazard'),
  R.boost(3),
  R.tokens(2), // 30
  R.title('butcher'),
  R.credits(550),
  R.banner('night'),
  R.supply({ medkits: 3, armor: 1 }),
  R.title('ghost'), // 35
  R.credits(600),
  R.boost(3),
  R.banner('blood'),
  R.title('stormer'),
  R.tokens(2), // 40
  R.credits(700),
  R.title('winter'),
  R.banner('aurora'),
  R.boost(4),
  R.title('nightwalker'), // 45
  R.credits(800),
  R.banner('gold'),
  R.title('titanslayer'),
  R.title('legend'),
  R.banner('deadseason'), // 50
];

/** Дорожка наград для сезона (чистая функция). */
export function rewardsFor(season) {
  const out = BASE_REWARDS.map((r) => ({ ...r }));
  const th = SEASON_THEMES[season?.theme];
  if (th) for (const [tier, r] of Object.entries(th.unique)) out[+tier - 1] = { ...r };
  return out;
}

/** Награды текущего сезона (массив обновляется на месте при смене сезона). */
export const SEASON_REWARDS = rewardsFor(SEASON);

/**
 * Обновить SEASON и SEASON_REWARDS под момент ms.
 * @returns {boolean} сменился ли сезон
 */
export function refreshSeason(ms = Date.now()) {
  const s = seasonAt(ms);
  if (s.id === SEASON.id) return false;
  for (const k of Object.keys(SEASON)) delete SEASON[k];
  Object.assign(SEASON, s);
  SEASON_REWARDS.splice(0, SEASON_REWARDS.length, ...rewardsFor(s));
  return true;
}

/** Уровень пропуска по накопленному сезонному опыту (чистая функция). */
export function seasonTier(xp) {
  const t = Math.floor(Math.max(0, xp) / SEASON_TIER_XP);
  const tier = Math.min(SEASON_TIERS, t);
  const into = tier >= SEASON_TIERS ? 0 : xp - tier * SEASON_TIER_XP;
  const bonus = Math.max(0, Math.floor((xp - SEASON_TIERS * SEASON_TIER_XP) / SEASON_BONUS_XP));
  return { tier, into, need: SEASON_TIER_XP, frac: tier >= SEASON_TIERS ? 1 : into / SEASON_TIER_XP, bonus };
}

/** Текст награды. */
export function rewardLabel(r) {
  switch (r.type) {
    case 'credits':
      return `${r.n} кредитов`;
    case 'tokens':
      return `${r.n} очк. навыков`;
    case 'title':
      return `Подпись «${TITLE_MAP[r.id]?.name || r.id}»`;
    case 'banner':
      return `Баннер «${BANNER_MAP[r.id]?.name || r.id}»`;
    case 'boost':
      return `Опыт ×1,5 · ${r.runs} забег${r.runs === 1 ? '' : r.runs < 5 ? 'а' : 'ов'}`;
    case 'supply': {
      const parts = [];
      if (r.grenades) parts.push(`гранаты ×${r.grenades}`);
      if (r.medkits) parts.push(`аптечки ×${r.medkits}`);
      if (r.armor) parts.push('бронежилет');
      return `Снаряжение: ${parts.join(', ')}`;
    }
    default:
      return '';
  }
}

/** Иконка награды. */
export function rewardIcon(r) {
  return (
    { credits: 'coins', tokens: 'star', title: 'medal', banner: 'layers', boost: 'zap', supply: 'backpack' }[
      r.type
    ] || 'star'
  );
}

/** Сколько дней осталось до конца сезона. */
export function seasonDaysLeft(now = Date.now()) {
  const end = Date.parse(SEASON.end + 'T00:00:00Z');
  return Math.max(0, Math.ceil((end - now) / 86400000));
}

/** Идёт ли сезон сейчас. */
export function seasonActive(now = Date.now()) {
  const s = Date.parse(SEASON.start + 'T00:00:00Z');
  const e = Date.parse(SEASON.end + 'T00:00:00Z');
  return now >= s && now < e;
}
