# Архитектура Zombies Shooter

Документ описывает, как устроен код игры: ядро, слой игровых систем, шина событий,
модификаторы, профиль игрока, интерфейс и инструменты проверки. Справочник по контенту
(оружие, заражённые, операции, достижения и т. д.) генерируется из данных —
см. [REFERENCE.md](REFERENCE.md).

## Оглавление

1. [Общая схема](#общая-схема)
2. [Ядро игры](#ядро-игры)
3. [Слой игровых систем](#слой-игровых-систем)
4. [Шина событий](#шина-событий)
5. [Модификаторы](#модификаторы)
6. [Профиль игрока и сохранения](#профиль-игрока-и-сохранения)
7. [Интерфейс систем](#интерфейс-систем)
8. [Список систем](#список-систем)
9. [Как добавить новую систему](#как-добавить-новую-систему)
10. [Как добавить контент](#как-добавить-контент)
11. [Системы реального времени](#системы-реального-времени)
12. [Тесты и проверки](#тесты-и-проверки)
13. [Сборка и CI](#сборка-и-ci)
14. [Частые ошибки](#частые-ошибки)

---

## Общая схема

```
┌─────────────────────────── Electron / браузер / Android WebView ───────────────────────────┐
│ index.html ── style.css + features.css                                                      │
│     │                                                                                       │
│     ├── js/game.js ─────────── игровой цикл, игрок, стрельба, волны, магазин, сохранение   │
│     │     ├── js/weapons.js    40 видов оружия (WEAPONS, WEAPON_MAP)                         │
│     │     ├── js/zombies.js    17 видов заражённых, ИИ, урон, спавн                           │
│     │     ├── js/models.js     загрузка .glb, процедурные модели, анимации                   │
│     │     ├── js/world.js / mapworld.js   карты, коллизии, пропсы                            │
│     │     ├── js/audio.js      синтез звука и музыки (Web Audio)                             │
│     │     ├── js/effects.js / postfx.js   частицы, кровь, постобработка                      │
│     │     └── js/ui.js         HUD, меню, радар, экраны                                      │
│     │                                                                                       │
│     └── js/features/index.js ── initFeatures(): все игровые системы                         │
│           ├── core/   bus · store · rng · dom · game-api                                    │
│           ├── data/   чистые данные и чистые функции (тестируются в Node)                   │
│           ├── *.js    системы: прогрессия, достижения, операции, сезон, убежище …           │
│           └── ui/     панели: Карьера, Режимы, Операции, Сезон, Убежище, Настройки          │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

Главный принцип: **ядро не знает о системах**. Ядро в ключевых точках вызывает
`bus.emit(...)` и спрашивает множители у `mods.mul(...)` / `mods.add(...)`. Системы
подписываются на события и регистрируют модификаторы. Любую систему можно убрать из
списка `SYSTEMS` в `features/index.js` — игра продолжит работать.

## Ядро игры

| Файл | Ответственность |
|---|---|
| `src/js/game.js` | Объект `G`, игровой цикл, игрок (`G.player`), оружие (`G.W`), волны (`G.waveState`), магазин, деньги (`save.money`), снаряжение (`save.supplies`), `G.startGame(diffKey)`, `G.endRun(reason)` |
| `src/js/zombies.js` | Класс заражённого, `pickZombieType(wave)` (поле `minWave` и `weight`), урон `damage(amount, G, opts)` |
| `src/js/weapons.js` | Определения оружия: категория (`melee`, `pistol`, `smg`, `shotgun`, `rifle`, `heavy`), урон, темп, разброс, отдача |
| `src/js/ui.js` | HUD, навигация экранов (`ui.open(id)`, `ui.back()`), радар (хук `ZS.radarHook`) |
| `src/js/settings.js` | Настройки ядра и сохранение `zs_save_v1` |

Глобальные объекты, доступные системам: `window.G`, `window.save`, `window.WEAPONS`,
`window.WEAPON_MAP`, `window.persistSave()`, `window.ui`. Системы обращаются к ним только
через `features/core/game-api.js`, чтобы код можно было запускать в Node без браузера.

### Точки интеграции в ядре

| Где | Что делает ядро |
|---|---|
| Начало забега | `bus.emit(EVENTS.GAME_START, { diffKey, mode, map })` |
| Убийство | `bus.emit(EVENTS.KILL, { zombie, type, head, weapon, boss, explosive, fire, melee, distance, score, pos })` |
| Волна | `WAVE_START { n, boss, overlord, count }`, `WAVE_END { n }` |
| Урон игроку | `mods.mul('damageTaken', …)` и `PLAYER_DAMAGED { amount, hp, src }` |
| Урон заражённому | `mods.mul('damageDealt', { opts, zombie })`, `mods.mul('headshotDamage')` |
| Деньги | `mods.mul('moneyGain')` и `MONEY { amount }` |
| Конец забега | `GAME_OVER { stats, wave, diffKey, mode, reason, extra[] }` — системы дописывают строки в `extra` |
| Каждый кадр | `TICK { dt, state }` |

## Слой игровых систем

Каталог `src/js/features/`. Каждая система — объект с методом `init()`, который
вызывается один раз из `initFeatures()`. Порядок в массиве `SYSTEMS` важен:

* `stats` раньше `achievements` (достижения читают статистику забега);
* `modes` и `operations` раньше `safehouse`, `salvage`, `mutators` и `weather`;
* на `GAME_START` порядок задаётся приоритетами: `sorties` (2100) → `operations` (2000) → `modes` (1000) →
  `mutators` (500) → `sorties` (450, применяет свой набор мутаторов поверх выбора игрока);
* интерфейсные системы (`keybinds`, `gamepad`, `accessibility`, `tutorial`) — в конце.

Ошибка в `init()` одной системы не ломает остальные: имя попадает в `ZS.failed`, игрок
видит уведомление «Часть систем не запустилась».

### Слои внутри features

| Слой | Правила |
|---|---|
| `data/*.js` | Только данные и **чистые функции**. Без DOM, без `window`, без шины. Тестируются в Node напрямую. |
| `core/*.js` | Шина, модификаторы, профиль, генераторы случайных чисел, DOM-утилиты, доступ к ядру. |
| `*.js` (системы) | Состояние и логика. Подписываются на шину, пишут профиль, регистрируют модификаторы. DOM — только через `core/dom.js` и только если `document` существует. |
| `ui/*.js` | Панели. Читают состояние систем и вызывают их методы; собственной логики минимум. |

## Шина событий

`core/bus.js` экспортирует `bus`, `mods` и `EVENTS`.

```js
import { bus, EVENTS } from './core/bus.js';

const off = bus.on(EVENTS.KILL, (e) => { /* … */ }, { prio: 10, owner: 'mySystem' });
bus.once(EVENTS.MENU, () => { /* … */ });
bus.emit('x:mySystemEvent', { value: 1 });
bus.offOwner('mySystem'); // снять все подписки владельца
```

* **Приоритет** (`prio`): чем больше число, тем раньше вызывается обработчик. По умолчанию 0.
* **Прерывание цепочки**: если обработчик возвращает **ровно `false`**, остальные
  обработчики этого события не вызываются. Это сделано для редких случаев (например,
  туториал перехватывает клавишу), но легко сработать случайно — см. [Частые ошибки](#частые-ошибки).
* **События систем** называются с префиксом `x:` (`x:levelUp`, `x:opComplete`,
  `x:baseBuild`, `x:craft`, `x:mutatorRun` и т. д.).
* `bus.handlers` — `Map` с подписками, `bus.counts` — сколько раз вызывалось событие,
  `bus.errors` — пойманные исключения обработчиков (исключение в обработчике не ломает цепочку).

### Основные события ядра

| Событие | Данные |
|---|---|
| `BOOT` | модели загружены |
| `MENU` | вход в главное меню |
| `GAME_START` | `{ diffKey, mode, map, op? }` |
| `GAME_OVER` | `{ stats, wave, diffKey, mode, reason, record, extra[] }` |
| `PLAYER_DEATH` | `{ wave }` |
| `PLAYER_DAMAGED` | `{ amount, hp, silent, src }` |
| `WAVE_START` / `WAVE_END` | `{ n, boss, overlord, count }` / `{ n }` |
| `KILL` | см. выше |
| `ZOMBIE_HIT` | `{ zombie, damage, head, weapon, killed }` |
| `MONEY` | `{ amount }` |
| `PICKUP` | `{ kind }` |
| `GRENADE`, `MEDKIT`, `BARREL`, `MELEE`, `JUMP`, `RELOAD`, `SHOT`, `WEAPON_SWITCH` | действия игрока |
| `TICK` | `{ dt, state }` каждый кадр |
| `UI_OPEN` | `{ id }` открыта панель |

### События систем (выборка)

| Событие | Кто генерирует | Данные |
|---|---|---|
| `x:xp`, `x:levelUp`, `x:prestige` | progression | опыт, уровень |
| `x:achievement` | achievements | `{ id }` |
| `x:challenge` | challenges | испытание выполнено |
| `x:streak` | streaks | `{ count, tier }` |
| `x:waveEvent`, `x:waveEventDone` | events | `{ id, wave, name }` |
| `x:opStart`, `x:opObjective`, `x:opComplete`, `x:opFail` | operations | `{ id, stars, first, time }` |
| `x:seasonTier`, `x:seasonClaim` | season | уровень пропуска |
| `x:loginDay`, `x:loginClaim` | login | день серии |
| `x:bounty`, `x:bountyDone`, `x:bountyReroll` | bounties | контракт |
| `x:mastery`, `x:camo` | mastery | оружие, камуфляж |
| `x:radio` | radio | `{ speaker, trigger }` |
| `x:photo`, `x:photoMode` | photo | снимок, режим |
| `x:baseBuild`, `x:baseCollect` | safehouse | объект и уровень, собранное |
| `x:salvage`, `x:craft`, `x:trade`, `x:boosterToggle` | salvage | трофеи, крафт |
| `x:mutators`, `x:mutatorRun` | mutators | выбор, итог забега |
| `x:sortieStart`, `x:sortieDone` | sorties | старт вылазки, цель достигнута (`{ id, kind, wave, streak }`) |
| `x:expeditionHire`, `x:expeditionSend`, `x:expeditionDone`, `x:expeditionRecall`, `x:survivorLevel` | expeditions | найм, отправка, возвращение (`{ success, mats, credits, rare, injured, xp }`), отзыв, новый уровень выжившего |
| `x:profileReplaced` | store | профиль импортирован/сброшен |

## Модификаторы

`mods` — реестр множителей и прибавок по **каналам**. Источник регистрирует значение под
уникальным id; ядро спрашивает итог.

```js
mods.set('reloadTime', 'base:armory:0', 0.94);         // множитель
mods.set('maxHp', 'perk:vitality', 15);                 // прибавка (для каналов add)
mods.set('damageDealt', 'mut:heads', (ctx) => (ctx.opts.part === 'head' ? 1 : 0.35)); // функция
mods.mul('reloadTime');      // произведение всех множителей канала
mods.add('maxHp');           // сумма прибавок
mods.removePrefix('mut:');   // снять все модификаторы источника
```

Соглашения по префиксам id: `perk:`, `attach:`, `mode:`, `op:`, `event:`, `buff:`,
`season:`, `base:`, `booster:`, `mut:`. Система снимает свои модификаторы по префиксу при
выходе в меню или при пересчёте.

### Каналы, которые читает ядро

| Канал | Тип | Где используется |
|---|---|---|
| `damageDealt` | × | урон по заражённым (`ctx: { opts, zombie }`) |
| `headshotDamage` | × | дополнительный множитель за попадание в голову |
| `meleeDamage` | × | урон холодным оружием |
| `grenadeDamage` | × | урон гранат |
| `explosionSelfDamage` | × | урон игроку от собственных взрывов |
| `damageTaken` | × | входящий урон |
| `reloadTime` | × | время перезарядки |
| `spread` / `recoil` | × | разброс / отдача |
| `fireRate` | × | темп стрельбы |
| `adsSpeed` | × | скорость прицеливания |
| `moveSpeed` | × | скорость движения |
| `staminaDrain` / `staminaRegen` | × | выносливость |
| `gravity` | × | гравитация (прыжки) |
| `healing` / `medkitHeal` | × | лечение |
| `moneyGain` | × | деньги за убийства |
| `xpGain` | × | опыт (`progression.grant`) |
| `dropChance` | × | выпадение предметов |
| `intermission` | × | длительность передышки между волнами |
| `zombieHp` / `zombieSpeed` / `zombieCount` | × | параметры заражённых и волн |
| `hpRegen` | + | регенерация HP/с после 5 с без урона (считается в `perks.js`) |
| `maxHp` | + | прибавка к максимальному здоровью (на старте забега) |
| `salvage` | × | множитель трофеев (`salvage.js`) |

## Профиль игрока и сохранения

Два независимых сохранения:

| Ключ localStorage | Владелец | Содержимое |
|---|---|---|
| `zs_save_v1` | ядро (`settings.js`, `game.js`) | деньги, купленное оружие, улучшения, снаряжение, настройки графики |
| профиль систем | `features/core/store.js` | опыт, уровни, достижения, кредиты, операции, сезон, убежище, материалы, мутаторы, статистика карьеры |

`store.js`:

* `defaultProfile()` — значения по умолчанию;
* `migrate(raw)` — последовательные миграции по `PROFILE_VERSION`, затем `deepMerge` со
  значениями по умолчанию. **Новые поля не требуют миграции** — достаточно добавить их в
  `defaultProfile()`;
* `profile.data` — текущий профиль, `profile.save()` — отложенная запись;
* экспорт/импорт профиля в панели настроек генерирует `x:profileReplaced`.

Деньги ядра (`save.money`) — это кошелёк забега и магазина. **Кредиты** (`profile.data.credits`)
— постоянная валюта систем (испытания, достижения, контракты, убежище).

## Интерфейс систем

`core/dom.js`:

| Функция | Назначение |
|---|---|
| `el(tag, attrs, children)` | создание элемента (`class`, `html`, `text`, `style`, `dataset`, `on*`) |
| `icon(name)` | SVG из спрайта `index.html` (`<symbol id="i-…">`) |
| `esc`, `fmt`, `fmtTime` | экранирование, форматирование чисел и времени |
| `toast({ kind, icon, title, text, time })` | всплывающее уведомление |
| `progressBar(value, max, cls)` | HTML полоски прогресса |
| `createPanel({ id, title, kicker, width })` | полноэкранная панель с вкладками: `setTabs`, `select`, `refresh`, `active`, `root` |
| `confirmDialog(title, text, opts)` | модальное подтверждение (Promise) |
| `barChart`, `lineChart` | графики на canvas (статистика) |

Панели открываются через `ui/open.js` → `openPanel(api, tab)`, который использует навигацию
ядра (`ui.open`), поэтому кнопка «Назад» и Esc работают одинаково везде. Кнопки в главном
меню создаются в `injectMenu()` (`features/index.js`) и вызывают действия через атрибут
`data-fx` → таблица `ACTIONS`.

Локализация: интерфейс написан по-русски; `i18n.js` заменяет текстовые узлы по словарю
`data/i18n-en.js` (точные строки + шаблоны `PATTERNS_EN` для строк с числами).

## Список систем

| Система | Файл | Кратко |
|---|---|---|
| Статистика | `stats.js` | статистика забега и карьеры |
| Прогрессия | `progression.js` | опыт, уровни, звания, престиж, очки навыков |
| Достижения | `achievements.js` | проверка условий `run`/`career`/`meta` |
| Испытания | `challenges.js` | ежедневные и еженедельные задания |
| Навыки | `perks.js` | дерево навыков, регенерация, макс. HP |
| Обвесы | `attachments.js` | модули оружия |
| Серии | `streaks.js` | серии убийств без урона |
| Баффы, груз, установки | `buffs.js`, `airdrop.js`, `deployables.js` | временные усиления, сброс с воздуха, турели и мины |
| Режимы | `modes.js` | Выживание, Хардкор, Гонка вооружений и др. |
| Операции | `operations.js` | сюжетная кампания: 4 главы, 16 операций |
| Убежище | `safehouse.js` | 9 объектов базы, пассивное производство |
| Трофеи и мастерская | `salvage.js` | материалы с заражённых, крафт, бустеры, обмен |
| Мутаторы | `mutators.js` | модификаторы забега с бонусом к наградам |
| Вылазки | `sorties.js` | вылазка дня и нашествие недели: фиксированные мутаторы и цель |
| Экспедиции | `expeditions.js` | выжившие из убежища ходят в районы за материалами (реальное время) |
| События волн | `events.js` | особые волны (туман, золотая лихорадка…) |
| Сезон | `season.js` | сезонный пропуск, расписание сезонов |
| Оформление | `cosmetics.js` | подписи и баннеры профиля |
| Ежедневный вход | `login.js` | серия входов и награды |
| Рекорды | `records.js` | таблица лучших забегов |
| Мастерство | `mastery.js` | уровни владения оружием и камуфляжи |
| Контракты | `bounties.js` | задания с наградой от фракций |
| Радиоэфир | `radio.js` | реплики персонажей по событиям |
| Фоторежим | `photo.js` | свободная камера и фильтры |
| Мини-карта | `minimap.js` | метки на радаре |
| Погода | `weather.js` | дождь, туман, снег |
| Кодекс | `codex.js` | досье, записки, позывные, разведданные |
| Прочее | `damage-numbers.js`, `killfeed.js`, `perf.js`, `i18n.js`, `keybinds.js`, `gamepad.js`, `accessibility.js`, `tutorial.js` | интерфейс и удобство |

## Как добавить новую систему

1. Создайте `src/js/features/my-system.js`:

   ```js
   import { bus, mods, EVENTS } from './core/bus.js';
   import { profile } from './core/store.js';

   export const mySystem = {
     init() {
       // обёртка гарантирует, что обработчик не вернёт false и не прервёт цепочку
       const on = (ev, fn, opt = { owner: 'mySystem' }) => bus.on(ev, (e) => void fn(e), opt);
       on(EVENTS.GAME_START, () => mods.set('moveSpeed', 'my:boost', 1.05));
       on(EVENTS.MENU, () => mods.removePrefix('my:'));
     },
   };
   ```

2. Если нужны сохраняемые данные — добавьте поле в `defaultProfile()` (`core/store.js`).
3. Зарегистрируйте систему в массиве `SYSTEMS` в `features/index.js` (с учётом порядка).
4. Вынесите данные и чистые функции в `data/my-system-data.js` и покройте их тестом в `tests/`.
5. Для интерфейса — панель в `ui/` на основе `createPanel`, кнопка в `injectMenu()` и
   действие в `ACTIONS`.
6. Строки интерфейса — в `data/i18n-en.js`.
7. Запустите `npm test` и `npm run docs`.

## Как добавить контент

| Что | Где | Примечание |
|---|---|---|
| Операция | `data/operations-data.js` → `OPERATIONS` | Типы задач и звёзд описаны в шапке файла. Учтите `minWave` заражённых для задач `kill { zombie }`. Разведданные — `data/codex-intel.js` → `INTEL`. |
| Событие волны | `data/events-data.js` | `mods`, `add`, `xp`, `minWave`, `weight` |
| Выживший / район | `data/expeditions-data.js` → `SURVIVORS`, `LOCATIONS` | Выживший: `role` из `ROLES`, `cost`, `bio`. Район: `hours`, `danger` 1–5, `minHq`, веса `mats`, `amount`, `credits`, `rare: { chance, booster }` (id бустера из `RECIPES`). Районы упорядочены по `minHq` — это проверяет тест. |
| Мутатор | `data/mutators-data.js` → `MUTATORS` | `mods` (каналы), `rule`, `bonus`, `unlock`, `group`. Несовместимые пары — `EXCLUSIVE`. |
| Объект убежища | `data/safehouse-data.js` → `FACILITIES` | `cost(level)`, `effects(level)` (`mul`, `add`, `start`, `produce`, `discount`), `effectText(level)`, 5 строк `flavor` |
| Рецепт | `data/salvage-data.js` → `RECIPES` | `kind: 'supply'` (`give`) или `'booster'` (`effect`), `workshop` — требуемый уровень мастерской |
| Добыча | `data/salvage-data.js` → `LOOT_TABLE` | шанс и броски `[материал, вес, мин, макс]` для каждого типа заражённых |
| Сезон | `data/season-data.js` → `SEASONS` | id, номер, тема, даты. Уникальные награды темы — `SEASON_THEMES`. |
| Достижение | `data/achievements-data.js` | `run(...)`, `career(...)`, `meta(...)` и лестницы `ladder(...)` |
| Реплика радио | `data/radio-data.js` | по триггерам; `{ s: позывной, t: текст }` |
| Запись кодекса | `data/codex-data.js`, `data/codex-intel.js` | записки, досье, позывные, разведданные |
| Подпись / баннер | `data/season-data.js` → `TITLES` / `BANNERS` | для не сезонных — правило открытия в `cosmetics.js` → `RULES` |

## Системы реального времени

Часть систем живёт по настоящим часам, а не по игровому времени: производство убежища
(`safehouse`), экспедиции (`expeditions`), вылазки и испытания (`sorties`, `challenges`),
ежедневный вход (`login`), сезон (`season`). Общие правила для них:

* **Ключи периода** — `dayKey()` / `weekKey()` из `core/rng.js` (локальное время игрока,
  неделя по ISO-8601). Всё, что «одинаково у всех в этот день», выводится из ключа через
  ``new Rng(`…:${key}`)``: набор испытаний, условия вылазки.
* **Исход фиксируется в момент действия.** Экспедиция при отправке получает `seed` и
  «замороженные» уровни отряда; `resolveMission(loc, crew, seed)` — чистая функция, поэтому
  перезапуск игры или прокачка выживших в пути исход не меняют.
* **Время — параметр.** Методы, зависящие от часов, принимают `now = Date.now()`
  (`expeditions.send/collect/ready/announce`, `safehouse.accrued`). Тесты передают
  фиксированную дату вместо подмены `Date`.
* **Предел накопления.** Пассивный доход ограничен (`PRODUCTION_CAP_H` = 12 ч), чтобы
  долгое отсутствие не ломало экономику.
* **Уведомления — один раз.** Вернувшаяся экспедиция помечается `notified`, чтобы тост не
  повторялся при каждом заходе в меню; проверка — на `MENU` и раз в минуту вне забега.
* **Таймеры интерфейса** обновляют только текст (`[data-end]`) раз в секунду и сами
  останавливаются, когда вкладка закрыта; перерисовка панели — лишь при смене состояния.

Вылазка встраивается в старт забега через приоритеты `GAME_START` (см. «Слой игровых
систем»): она переключает режим на «Выживание», помечает событие `e.sortie`, после чего
`mutators` пропускает выбор игрока, а `sorties` применяет свой набор. Кредиты мутаторов в
вылазке не начисляются — награда только за цель.

## Тесты и проверки

```bash
npm test        # node:test — данные, ядро систем, интеграция всех систем без браузера
npm run docs    # пересобрать docs/REFERENCE.md из данных
```

* `tests/three-loader.mjs` — хук резолвинга, который подставляет `three` из `src/lib/three`;
  поэтому тесты не требуют `npm install`.
* `tests/setup.mjs` — заглушки `localStorage`, `window`, `addEventListener`.
* `tests/data.test.mjs` — чистые функции данных (операции, события, контракты, вход, рекорды…).
* `tests/core.test.mjs` — шина, модификаторы, миграции профиля, генератор случайных чисел.
* `tests/base.test.mjs` — убежище, трофеи, мастерская, мутаторы.
* `tests/expeditions.test.mjs` — экспедиции: прогноз, исход по сиду, ограничения, уровни,
  истории журнала, полевые отчёты кодекса.
* `tests/content.test.mjs` — иконки из данных есть в спрайте `index.html`; вылазки на год
  вперёд; мета-испытания.
* `tests/i18n.test.mjs` — у видимых строк контента есть английский перевод, в словаре нет
  дублей, шаблоны с функциями переводят вложенные части.
* `tests/fps-rig.test.mjs` — FPS-риг модели (руки и клипы как вид от 1-го лица): сопоставление
  клипов idle/aim/fire/walk/run/equip/reload и переходы состояний, синхронизация перезарядки.
* `tests/systems.test.mjs` — интеграция: все системы проживают забег, операцию, постройку в
  убежище, крафт, мутаторы; проверяется, что цепочки `KILL` и `MENU` не прерываются и в
  консоли нет ошибок.

Форматирование — Prettier 3 (`.prettierrc.json`: ширина 110, одинарные кавычки):

```bash
npx prettier@3 --write "src/js/**/*.js" "src/*.css" "tests/*.mjs" "tools/*.mjs"
```

## Сборка и CI

Workflow `.github/workflows/build-windows.yml`:

1. **fetch-models** — докачивает модели Sketchfab (коммит бота с `[skip ci]`);
2. **build-android** и **build** — сборка APK и `ZombiesShooter.exe`, дымовой тест с
   автоскриншотами (`ZS_SHOTS`), проверки загрузки моделей (`MAT-CHECK`, `TP-CHECK`, `GFX`);
3. **release** — публикация в GitHub Releases.

Сообщение коммита с `[models-only]` пропускает сборку и релиз.

## Частые ошибки

* **Обработчик вернул `false`.** Конструкции вида `bus.on(EV, () => this.refresh())`
  опасны: если `refresh()` вернёт `false`, цепочка события оборвётся и остальные системы
  его не получат (так однажды ломалось завершение операций при выходе в меню). Используйте
  тело в фигурных скобках или обёртку `void`.
* **Геттеры на `G`.** Не определяйте свойства-геттеры на `window.G` для полей, которые
  присваивает `game.js`, — это ломает загрузку.
* **`save.money` — постоянный кошелёк.** Не ограничивайте его `Math.max` в конце забега.
* **Снаряжение** выдавайте через `giveSupplies()` из `game-api.js`: там учтены лимиты ядра
  (аптечки ≤ 5, гранаты ≤ 8, броня 0/1) и сохранение.
* **Задачи `kill { zombie }`** в операциях невыполнимы, если стартовая волна меньше
  `minWave` нужного типа — проверяйте `zombies.js`.
* **Регенерация** считается только в `perks.js` (после 5 с без урона). Не дублируйте её в ядре.
