// =============================================================================
// Оформление профиля: подписи (титулы) и баннеры
// -----------------------------------------------------------------------------
// Часть подписей и баннеров выдаёт сезонный пропуск, остальные открываются за
// уровень, престиж, операции и контракты. Выбранная подпись показывается в
// карточке профиля в меню, баннер — фоном этой карточки и шапки «Карьеры».
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { TITLES, TITLE_MAP, BANNERS, BANNER_MAP } from './data/season-data.js';

/** Условия открытия не сезонных предметов: (profile) => boolean. */
const RULES = {
  title: {
    rookie: () => true,
    veteran: (p) => (p.level || 1) >= 30 || p.prestige > 0,
    elite: (p) => (p.level || 1) >= 60 || p.prestige > 0,
    prestige: (p) => p.prestige > 0,
    operator: (p) => (p.career.opsCompleted || 0) >= 6,
    savior: (p) => !!p.operations?.op12?.done,
    hunter: (p) => (p.bounties?.done || 0) >= 25,
    architect: (p) => (p.base?.levels?.hq || 0) >= 5,
    madman: (p) => (p.mutators?.extreme || 0) >= 10,
  },
  banner: {
    default: () => true,
    campaign: (p) => !!p.operations?.op12?.done,
    epilogue: (p) => !!p.operations?.op16?.done,
    citadel: (p) => Object.values(p.base?.levels || {}).reduce((s, v) => s + (v || 0), 0) >= 45,
  },
};

/** Подсказка, как открыть предмет. */
export function unlockHint(kind, id) {
  const item = kind === 'title' ? TITLE_MAP[id] : BANNER_MAP[id];
  if (!item) return '';
  if (item.source === 'season') return 'Награда сезонного пропуска';
  const H = {
    veteran: 'Достигните 30 уровня',
    elite: 'Достигните 60 уровня',
    prestige: 'Получите престиж',
    operator: 'Выполните 6 операций',
    savior: 'Пройдите финальную операцию',
    campaign: 'Пройдите финальную операцию',
    hunter: 'Выполните 25 контрактов',
    architect: 'Улучшите Штаб убежища до 5 уровня',
    madman: 'Дойдите до 10 волны с бонусом мутаторов от +100%',
    epilogue: 'Пройдите главу IV «Возвращение»',
    citadel: 'Улучшите все объекты убежища до 5 уровня',
  };
  return H[id] || '';
}

export const cosmetics = {
  titles: TITLES,
  banners: BANNERS,

  data() {
    return profile.data.cosmetics;
  },

  owns(kind, id) {
    const d = this.data();
    const bag = kind === 'title' ? d.titles : d.banners;
    if (bag[id]) return true;
    const rule = RULES[kind]?.[id];
    return !!(rule && rule(profile.data));
  },

  list(kind) {
    const src = kind === 'title' ? TITLES : BANNERS;
    return src.map((it) => ({
      ...it,
      owned: this.owns(kind, it.id),
      equipped: this.equipped(kind) === it.id,
    }));
  },

  equipped(kind) {
    const d = this.data();
    const id = kind === 'title' ? d.title : d.banner;
    if (id && this.owns(kind, id)) return id;
    return kind === 'title' ? 'rookie' : 'default';
  },

  equip(kind, id) {
    if (!this.owns(kind, id)) return false;
    const d = this.data();
    if (kind === 'title') d.title = id;
    else d.banner = id;
    profile.save();
    this.apply();
    bus.emit('x:cosmeticEquip', { kind, id });
    return true;
  },

  titleName() {
    return TITLE_MAP[this.equipped('title')]?.name || '';
  },

  bannerCss() {
    return BANNER_MAP[this.equipped('banner')]?.css || BANNERS[0].css;
  },

  /** Применить баннер к элементам интерфейса через CSS-переменную. */
  apply() {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--fx-banner', this.bannerCss());
  },

  /** Проверить предметы, открытые по условиям, и сообщить о новых. */
  check() {
    const d = this.data();
    const seen = (d.seen = d.seen || {});
    for (const kind of ['title', 'banner']) {
      for (const id of Object.keys(RULES[kind])) {
        const key = `${kind}:${id}`;
        if (seen[key]) continue;
        if (RULES[kind][id](profile.data)) {
          seen[key] = Date.now();
          if (id === 'rookie' || id === 'default') continue;
          const name = kind === 'title' ? TITLE_MAP[id]?.name : BANNER_MAP[id]?.name;
          toast({
            kind: 'gold',
            icon: kind === 'title' ? 'medal' : 'layers',
            title: kind === 'title' ? 'Новая подпись' : 'Новый баннер',
            text: `«${name}» — выберите в разделе «Сезон → Оформление»`,
            time: 4500,
          });
        }
      }
    }
    profile.save();
  },

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'cosmetics' }) => bus.on(ev, (e) => void fn(e), opt);
    this.apply();
    const o = { owner: 'cosmetics' };
    for (const ev of ['x:levelUp', 'x:prestige', 'x:opComplete', 'x:bounty']) on(ev, () => this.check(), o);
    on(EVENTS.MENU, () => this.check(), { owner: 'cosmetics', prio: -150 });
    on('x:profileReplaced', () => this.apply(), o);
    // молча отметить уже доступные предметы при первом запуске
    const d = this.data();
    if (!d.seen) {
      d.seen = {};
      for (const kind of ['title', 'banner'])
        for (const id of Object.keys(RULES[kind]))
          if (RULES[kind][id](profile.data)) d.seen[`${kind}:${id}`] = 1;
    }
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.cosmetics = this;
    }
  },
};
