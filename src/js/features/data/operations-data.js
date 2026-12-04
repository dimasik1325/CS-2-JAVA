// =============================================================================
// Данные: сюжетные операции (кампания)
// -----------------------------------------------------------------------------
// Операция — забег с последовательностью задач. Задачи выполняются по порядку;
// когда выполнена последняя, операция засчитывается и забег завершается.
//
// Типы задач (objective.type):
//   survive   { waves }                — пережить N волн с начала операции
//   kill      { count, zombie?, cat?, head?, melee?, explosive? } — убийства
//   defend    { time, radius, dist }   — удерживать зону (секунд внутри)
//   collect   { count, dist }          — подобрать ящики снабжения
//   boss      { boss: 'boss'|'overlord' } — уничтожить босса
//   flawless  { waves }                — пройти волны без урона
//   streak    { count }                — серия убийств без урона
//   airdrop   { }                      — вскрыть груз с воздуха (вызывается сразу)
//   extract   { time, radius, dist }   — добраться до точки эвакуации и удержать
//
// Звёзды (stars): 1-я — за выполнение, остальные — по условиям:
//   time { sec }   — уложиться во время
//   damage { max } — получить не больше урона
//   diff { min }   — сложность не ниже указанной
//   noMedkit { }   — не использовать аптечки
// =============================================================================

export const CHAPTERS = [
  {
    id: 'ch1',
    name: 'Глава I · Карантин',
    icon: 'biohazard',
    color: '#c6f432',
    desc: 'Первые сутки после прорыва. Город закрыт кордоном, связи нет, на улицах — те, кто ещё вчера был соседями.',
  },
  {
    id: 'ch2',
    name: 'Глава II · Тёмный город',
    icon: 'radio',
    color: '#67c6ff',
    desc: 'Электричества нет третью неделю. Ночью на улицы выходит то, что днём прячется в подземке.',
  },
  {
    id: 'ch3',
    name: 'Глава III · Рассвет',
    icon: 'crown',
    color: '#ffd56b',
    desc: 'Последний вертолёт уходит на рассвете. Чтобы он сел, кто-то должен расчистить посадочную площадку.',
  },
  {
    id: 'ch4',
    name: 'Глава IV · Возвращение',
    icon: 'flame',
    color: '#ff7a4a',
    desc: 'Прошло три месяца. Большая земля отправляет добровольцев обратно в сектор — за образцами, за пропавшими и за ответами.',
  },
];

export const CHAPTER_MAP = Object.fromEntries(CHAPTERS.map((c) => [c.id, c]));

export const OPERATIONS = [
  // ---------------------------------------------------------------- Глава I
  {
    id: 'op01',
    chapter: 'ch1',
    num: 1,
    name: 'Первый контакт',
    icon: 'crosshair',
    brief: [
      'Штаб потерял связь с патрулём «Сокол-3» на перекрёстке у старого театра. Последнее сообщение — «их слишком много».',
      'Задача простая: продержаться, пока группа эвакуации забирает выживших из соседнего квартала. Не геройствуй — просто не дай им пройти.',
    ],
    objectives: [
      { type: 'survive', waves: 2, text: 'Продержитесь 2 волны' },
      { type: 'kill', count: 25, text: 'Уничтожьте 25 заражённых' },
    ],
    stars: [
      { type: 'time', sec: 360 },
      { type: 'damage', max: 120 },
    ],
    reward: { xp: 1500, credits: 250 },
    recommended: 'easy',
  },
  {
    id: 'op02',
    chapter: 'ch1',
    num: 2,
    name: 'Снабжение',
    icon: 'backpack',
    brief: [
      'При эвакуации грузовик снабжения перевернулся, ящики с медикаментами разбросало по району.',
      'Без них полевой госпиталь не протянет и двух суток. Найди ящики — они подсвечены маячками — и вернись живым.',
    ],
    objectives: [
      { type: 'collect', count: 5, dist: [22, 60], text: 'Соберите 5 ящиков снабжения' },
      { type: 'survive', waves: 1, text: 'Отбейте волну у последнего ящика' },
    ],
    stars: [{ type: 'time', sec: 420 }, { type: 'noMedkit' }],
    reward: { xp: 1800, credits: 300 },
    recommended: 'easy',
  },
  {
    id: 'op03',
    chapter: 'ch1',
    num: 3,
    name: 'Рубеж',
    icon: 'shield',
    brief: [
      'Сапёры ставят заграждения на мосту. Им нужно полторы минуты тишины — и ни одного заражённого рядом с ними.',
      'Займи позицию в отмеченной зоне. Если выйдешь из неё — работа встанет.',
    ],
    objectives: [
      { type: 'defend', time: 90, radius: 7, dist: [14, 30], text: 'Удерживайте зону 90 секунд' },
      { type: 'kill', count: 40, text: 'Зачистите подходы: 40 заражённых' },
    ],
    stars: [
      { type: 'damage', max: 150 },
      { type: 'diff', min: 'normal' },
    ],
    reward: { xp: 2200, credits: 350 },
    recommended: 'normal',
  },
  {
    id: 'op04',
    chapter: 'ch1',
    num: 4,
    name: 'Чистильщик',
    icon: 'target',
    brief: [
      'Бегуны — самая опасная разновидность на открытых улицах. Они загоняют выживших в тупики быстрее, чем мы успеваем подъехать.',
      'Снайперская группа просит прикрытия и статистику: сколько бегунов можно положить одной точной очередью.',
    ],
    objectives: [
      { type: 'kill', count: 30, head: true, text: 'Убейте 30 заражённых в голову' },
      { type: 'kill', count: 10, zombie: 'runner', text: 'Уничтожьте 10 бегунов' },
    ],
    stars: [
      { type: 'time', sec: 480 },
      { type: 'damage', max: 100 },
    ],
    reward: { xp: 2400, credits: 400 },
    recommended: 'normal',
  },
  {
    id: 'op05',
    chapter: 'ch1',
    num: 5,
    name: 'Титан',
    icon: 'skull',
    brief: [
      'Разведка засекла нечто огромное в депо. Тепловизор показывает силуэт выше грузовика — и он идёт к кордону.',
      'Мы называем его Мутант-Титан. Пули калибра 5,45 он почти не замечает. Бей в голову, держи дистанцию, используй бочки.',
    ],
    startWave: 4,
    startMoney: 4500,
    objectives: [{ type: 'boss', boss: 'boss', text: 'Уничтожьте Мутанта-Титана' }],
    stars: [
      { type: 'damage', max: 200 },
      { type: 'diff', min: 'normal' },
    ],
    reward: { xp: 3500, credits: 600 },
    recommended: 'normal',
  },

  // ---------------------------------------------------------------- Глава II
  {
    id: 'op06',
    chapter: 'ch2',
    num: 6,
    name: 'Сигнал бедствия',
    icon: 'radio',
    brief: [
      'Транспортный борт сбросил контейнер с оружием и ушёл на юг — приземлиться ему не дали.',
      'Контейнер где-то в квартале. На дым сбегается всё живое и неживое. Успей первым.',
    ],
    startWave: 2,
    startMoney: 2000,
    objectives: [
      { type: 'airdrop', text: 'Вскройте сброшенный груз' },
      { type: 'survive', waves: 2, text: 'Продержитесь 2 волны' },
    ],
    stars: [
      { type: 'time', sec: 420 },
      { type: 'damage', max: 180 },
    ],
    reward: { xp: 3000, credits: 500 },
    recommended: 'normal',
  },
  {
    id: 'op07',
    chapter: 'ch2',
    num: 7,
    name: 'Без права на ошибку',
    icon: 'heart',
    brief: [
      'Медики не успевают. Каждая царапина в этой операции — заражение, каждая потеря крови — смерть.',
      'Заражённые бьют больнее обычного. Пройди волну, не получив ни одного удара, — это единственный способ доказать, что тактика работает.',
    ],
    startWave: 3,
    startMoney: 3000,
    mods: { damageTaken: 1.5 },
    objectives: [
      { type: 'flawless', waves: 1, text: 'Пройдите волну без получения урона' },
      { type: 'kill', count: 35, text: 'Уничтожьте 35 заражённых' },
    ],
    stars: [{ type: 'noMedkit' }, { type: 'diff', min: 'hard' }],
    reward: { xp: 3800, credits: 650 },
    recommended: 'normal',
  },
  {
    id: 'op08',
    chapter: 'ch2',
    num: 8,
    name: 'Тёмная зона',
    icon: 'eye',
    brief: [
      'Подстанция на окраине — последний шанс вернуть свет в больницу. Инженеру нужно две минуты на запуск генераторов.',
      'Ночью заражённые быстрее. Держи периметр и не позволяй им добраться до щитовой.',
    ],
    startWave: 4,
    startMoney: 4000,
    mods: { zombieSpeed: 1.15 },
    objectives: [
      { type: 'defend', time: 120, radius: 8, dist: [18, 40], text: 'Удерживайте подстанцию 2 минуты' },
      { type: 'kill', count: 8, zombie: 'brute', text: 'Уничтожьте 8 громил' },
    ],
    stars: [
      { type: 'damage', max: 220 },
      { type: 'time', sec: 600 },
    ],
    reward: { xp: 4200, credits: 700 },
    recommended: 'hard',
  },
  {
    id: 'op09',
    chapter: 'ch2',
    num: 9,
    name: 'Пистолеты наголо',
    icon: 'crosshair',
    brief: [
      'Склад боеприпасов сгорел. Остались только пистолеты и ножи, а заражённые не собираются ждать поставок.',
      'Покажи, на что способен боец с одним пистолетом. Магазин работает, но продаёт только короткоствол.',
    ],
    rules: { onlyCats: ['pistol', 'melee'] },
    startMoney: 1500,
    objectives: [
      { type: 'survive', waves: 4, text: 'Продержитесь 4 волны' },
      { type: 'kill', count: 20, melee: true, text: '20 убийств в ближнем бою' },
    ],
    stars: [
      { type: 'damage', max: 250 },
      { type: 'diff', min: 'normal' },
    ],
    reward: { xp: 4500, credits: 750 },
    recommended: 'normal',
  },

  // ---------------------------------------------------------------- Глава III
  {
    id: 'op10',
    chapter: 'ch3',
    num: 10,
    name: 'Мясорубка',
    icon: 'flame',
    brief: [
      'Орда идёт через центр. Если она дойдёт до площади, посадочную площадку уже не расчистить.',
      'Нужна серия — без остановок, без ранений. Чем дольше ты держишь темп, тем меньше их доходит до площади.',
    ],
    startWave: 6,
    startMoney: 7000,
    objectives: [
      { type: 'streak', count: 25, text: 'Серия из 25 убийств без урона' },
      { type: 'kill', count: 10, explosive: true, text: '10 убийств взрывами' },
      { type: 'survive', waves: 2, text: 'Продержитесь ещё 2 волны' },
    ],
    stars: [
      { type: 'damage', max: 300 },
      { type: 'diff', min: 'hard' },
    ],
    reward: { xp: 5500, credits: 900 },
    recommended: 'hard',
  },
  {
    id: 'op11',
    chapter: 'ch3',
    num: 11,
    name: 'Повелитель',
    icon: 'crown',
    brief: [
      'Мы нашли источник. Существо, которое учёные называют Циклопом-Повелителем, управляет ордой как единым организмом.',
      'Если убить его, заражённые потеряют координацию. Тебе дают весь арсенал, который у нас остался. Этого должно хватить.',
    ],
    startWave: 19,
    startMoney: 30000,
    objectives: [{ type: 'boss', boss: 'overlord', text: 'Уничтожьте Циклопа-Повелителя' }],
    stars: [
      { type: 'damage', max: 400 },
      { type: 'diff', min: 'normal' },
    ],
    reward: { xp: 9000, credits: 1500 },
    recommended: 'hard',
  },
  {
    id: 'op12',
    chapter: 'ch3',
    num: 12,
    name: 'Рассвет',
    icon: 'star',
    brief: [
      'Вертолёт будет через десять минут. Ему нужно топливо для обратного пути, расчищенная площадка и сигнальщик на месте.',
      'Собери канистры, удержи площадку и доберись до точки эвакуации. Это последний рейс. Больше не будет.',
    ],
    startWave: 8,
    startMoney: 9000,
    objectives: [
      { type: 'collect', count: 4, dist: [30, 80], text: 'Найдите 4 канистры топлива' },
      { type: 'defend', time: 100, radius: 9, dist: [20, 45], text: 'Удерживайте посадочную площадку' },
      { type: 'extract', time: 20, radius: 6, dist: [55, 120], text: 'Доберитесь до точки эвакуации' },
    ],
    stars: [
      { type: 'time', sec: 900 },
      { type: 'diff', min: 'hard' },
    ],
    reward: { xp: 12000, credits: 2500 },
    recommended: 'hard',
    final: true,
  },
  // ---------------------------------------------------------------- Глава IV
  {
    id: 'op13',
    chapter: 'ch4',
    num: 13,
    name: 'Обратный билет',
    icon: 'map-pin',
    brief: [
      'Три месяца назад мы улетали отсюда, не оглядываясь. Теперь лаборатории большой земли нужны свежие образцы — те, что Орлова вывезла, мутировали в пробирках.',
      'Высадка у старой таможни. Закрепись, собери пробы с убитых токсиков и продержись до прихода второй группы.',
    ],
    startWave: 10,
    startMoney: 7000,
    objectives: [
      { type: 'survive', waves: 1, text: 'Закрепитесь: продержитесь волну' },
      { type: 'kill', count: 4, zombie: 'toxic', text: 'Возьмите образцы: убейте 4 токсиков' },
      { type: 'collect', count: 3, dist: [25, 70], text: 'Найдите 3 контейнера для проб' },
    ],
    stars: [
      { type: 'time', sec: 720 },
      { type: 'damage', max: 250 },
    ],
    reward: { xp: 7000, credits: 1400 },
    recommended: 'hard',
  },
  {
    id: 'op14',
    chapter: 'ch4',
    num: 14,
    name: 'Последний пациент',
    icon: 'heart',
    brief: [
      'В подвале больницы №3 до сих пор работает автономный генератор. Тепловизор Сокола видит за стеной одну живую цель.',
      'Медсёстры из третьей больницы никуда не ушли. Удержи коридор, пока группа пробивается к подвалу. Аптечки не трать: их мы везём пациенту.',
    ],
    startWave: 8,
    startMoney: 6500,
    objectives: [
      { type: 'kill', count: 5, zombie: 'nurse', text: 'Расчистите коридор: 5 медсестёр' },
      { type: 'defend', time: 110, radius: 8, dist: [18, 40], text: 'Удерживайте вход в подвал' },
    ],
    stars: [{ type: 'noMedkit' }, { type: 'diff', min: 'hard' }],
    reward: { xp: 8000, credits: 1600 },
    recommended: 'hard',
  },
  {
    id: 'op15',
    chapter: 'ch4',
    num: 15,
    name: 'Пепел',
    icon: 'flame',
    brief: [
      'Промзона горит третий месяц. Горящие заражённые вышли за её пределы и идут к лагерю новой экспедиции.',
      'Огонь их не берёт, броня не спасает. Остановить их можно только числом попаданий и холодной головой.',
    ],
    startWave: 9,
    startMoney: 8000,
    mods: { zombieSpeed: 1.1 },
    objectives: [
      { type: 'kill', count: 6, zombie: 'burning', text: 'Остановите 6 горящих' },
      { type: 'streak', count: 20, text: 'Серия из 20 убийств без урона' },
      { type: 'survive', waves: 2, text: 'Продержитесь до рассвета: 2 волны' },
    ],
    stars: [
      { type: 'time', sec: 960 },
      { type: 'damage', max: 400 },
    ],
    reward: { xp: 10000, credits: 2000 },
    recommended: 'hard',
  },
  {
    id: 'op16',
    chapter: 'ch4',
    num: 16,
    name: 'Голос',
    icon: 'radio',
    brief: [
      'Пеленг «Неизвестного» впервые не прыгает по городу. Сигнал идёт из одной точки — с крыши НИИ, где мы когда-то включили ретранслятор.',
      'Что бы там ни было, оно ждёт. Поднимись, найди источник и уничтожь то, что его охраняет.',
    ],
    startWave: 19,
    startMoney: 14000,
    objectives: [
      { type: 'collect', count: 3, dist: [35, 90], text: 'Отследите сигнал: 3 радиомаяка' },
      { type: 'boss', boss: 'overlord', text: 'Уничтожьте Повелителя-стража' },
      { type: 'extract', time: 25, radius: 6, dist: [60, 120], text: 'Уходите к вертолёту' },
    ],
    stars: [
      { type: 'time', sec: 1200 },
      { type: 'diff', min: 'nightmare' },
    ],
    reward: { xp: 16000, credits: 3500 },
    recommended: 'nightmare',
    final: true,
    finalText: 'СИГНАЛ ЗАГЛУШЕН',
  },
];

export const OP_MAP = Object.fromEntries(OPERATIONS.map((o) => [o.id, o]));

export const DIFF_RANK = { easy: 0, normal: 1, hard: 2, nightmare: 3 };

/** Открыта ли операция (предыдущая выполнена). */
export function isOpUnlocked(op, state = {}) {
  const i = OPERATIONS.indexOf(op);
  if (i <= 0) return true;
  return !!state[OPERATIONS[i - 1].id]?.done;
}

/** Текст условия звезды. */
export function starText(s) {
  switch (s.type) {
    case 'time':
      return `Уложитесь в ${Math.floor(s.sec / 60)}:${String(s.sec % 60).padStart(2, '0')}`;
    case 'damage':
      return `Получите не больше ${s.max} урона`;
    case 'diff':
      return `Сложность не ниже «${{ easy: 'Лёгкая', normal: 'Нормальная', hard: 'Сложная', nightmare: 'Кошмар' }[s.min] || s.min}»`;
    case 'noMedkit':
      return 'Не используйте аптечки';
    default:
      return '';
  }
}

/** Проверка условия звезды по итогам операции (чистая функция). */
export function starMet(s, res) {
  switch (s.type) {
    case 'time':
      return res.time <= s.sec;
    case 'damage':
      return res.damage <= s.max;
    case 'diff':
      return (DIFF_RANK[res.diff] ?? 1) >= (DIFF_RANK[s.min] ?? 1);
    case 'noMedkit':
      return !res.medkits;
    default:
      return false;
  }
}

/** Сколько звёзд заработано (1 за выполнение + условия). */
export function starsFor(op, res) {
  if (!res.done) return 0;
  return 1 + op.stars.filter((s) => starMet(s, res)).length;
}

/** Награда за операцию: полная при первом выполнении, 25% при повторе + бонус за новые звёзды. */
export function opReward(op, stars, prevStars = 0, first = true) {
  const k = first ? 1 : 0.25;
  const newStars = Math.max(0, stars - prevStars);
  return {
    xp: Math.round(op.reward.xp * k + newStars * op.reward.xp * 0.2),
    credits: Math.round(op.reward.credits * k + newStars * 100),
  };
}

/** Подходит ли убийство под задачу kill. */
export function killMatches(obj, e) {
  if (obj.zombie && e.type !== obj.zombie) return false;
  if (obj.cat && e.weapon?.cat !== obj.cat) return false;
  if (obj.head && !e.head) return false;
  if (obj.melee && !e.melee) return false;
  if (obj.explosive && !e.explosive) return false;
  return true;
}

/** Всего звёзд в кампании. */
export function totalStars() {
  return OPERATIONS.reduce((s, o) => s + 1 + o.stars.length, 0);
}
