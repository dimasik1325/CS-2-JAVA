// ============================================================
// ARENA STRIKE — cosmetics: skins, finishes, charms, stickers,
// emotes, sprays, banners, kill-effects
// ============================================================

// ------------------------------------------------------------
// Weapon finishes (Feature #18)
// ------------------------------------------------------------
export const FINISHES = [
  { id: 'default', name: 'Заводское', rarity: 'common', price: 0, colors: { body: 0x2a2e33, accent: 0x111111 }, pattern: null },
  { id: 'sand', name: 'Пустыня', rarity: 'common', price: 200, colors: { body: 0xc2a878, accent: 0x6b5b3e }, pattern: null },
  { id: 'forest', name: 'Лес', rarity: 'common', price: 200, colors: { body: 0x4a5c3a, accent: 0x2a3320 }, pattern: null },
  { id: 'urban', name: 'Город', rarity: 'common', price: 250, colors: { body: 0x6a6f75, accent: 0x33363a }, pattern: null },
  { id: 'blue_print', name: 'Синяя печать', rarity: 'uncommon', price: 450, colors: { body: 0x2a4a7a, accent: 0x88bbff }, pattern: 'stripes' },
  { id: 'red_line', name: 'Красная линия', rarity: 'uncommon', price: 450, colors: { body: 0x333333, accent: 0xdd2233 }, pattern: 'line' },
  { id: 'digital', name: 'Цифровой', rarity: 'rare', price: 800, colors: { body: 0x3a4a3a, accent: 0x88aa66 }, pattern: 'digital' },
  { id: 'hex', name: 'Гекс', rarity: 'rare', price: 850, colors: { body: 0x2a2a3a, accent: 0x66ddaa }, pattern: 'hex' },
  { id: 'tiger', name: 'Тигр', rarity: 'epic', price: 1400, colors: { body: 0xcc7722, accent: 0x111111 }, pattern: 'tiger' },
  { id: 'dragon', name: 'Дракон', rarity: 'epic', price: 1600, colors: { body: 0x7a1a1a, accent: 0xffaa22 }, pattern: 'dragon' },
  { id: 'aurora', name: 'Аврора', rarity: 'legendary', price: 2800, colors: { body: 0x1a2a4a, accent: 0x44ffcc }, pattern: 'aurora', animated: true },
  { id: 'gold', name: 'Золото', rarity: 'legendary', price: 3500, colors: { body: 0xd4af37, accent: 0xfff0a0 }, pattern: 'shine' },
  { id: 'blood_moon', name: 'Кровавая луна', rarity: 'mythic', price: 5000, colors: { body: 0x3a0a0a, accent: 0xff2244 }, pattern: 'moon', animated: true },
  { id: 'void', name: 'Пустота', rarity: 'mythic', price: 6000, colors: { body: 0x0a0a12, accent: 0xaa44ff }, pattern: 'void', animated: true },
];

export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

export const RARITY_COLORS = {
  common: '#9aa0a6',
  uncommon: '#55cc66',
  rare: '#4488ff',
  epic: '#bb55ff',
  legendary: '#ffaa22',
  mythic: '#ff3355',
};

// ------------------------------------------------------------
// Knife finishes
// ------------------------------------------------------------
export const KNIFE_FINISHES = [
  { id: 'steel', name: 'Сталь', rarity: 'common', price: 0, color: 0xb0b4b8 },
  { id: 'black', name: 'Чёрный', rarity: 'common', price: 150, color: 0x1a1a1a },
  { id: 'blue', name: 'Сапфир', rarity: 'rare', price: 600, color: 0x2266dd },
  { id: 'ruby', name: 'Рубин', rarity: 'epic', price: 1200, color: 0xcc1133 },
  { id: 'emerald', name: 'Изумруд', rarity: 'epic', price: 1200, color: 0x11aa55 },
  { id: 'gold_knife', name: 'Золото', rarity: 'legendary', price: 2500, color: 0xd4af37 },
  { id: 'ice_knife', name: 'Лёд', rarity: 'legendary', price: 2600, color: 0xaaddff },
  { id: 'obsidian', name: 'Обсидиан', rarity: 'mythic', price: 4500, color: 0x1a0a2a },
];

// ------------------------------------------------------------
// Weapon charms (hang under magwell)
// ------------------------------------------------------------
export const CHARMS = [
  { id: 'none', name: 'Нет', price: 0, shape: null, color: 0xffffff },
  { id: 'skull', name: 'Череп', price: 300, shape: 'skull', color: 0xeeeeee },
  { id: 'heart', name: 'Сердце', price: 250, shape: 'heart', color: 0xff4466 },
  { id: 'star', name: 'Звезда', price: 200, shape: 'star', color: 0xffdd44 },
  { id: 'dice', name: 'Кубик', price: 280, shape: 'dice', color: 0xffffff },
  { id: 'key', name: 'Ключ', price: 320, shape: 'key', color: 0xccaa44 },
  { id: 'bolt', name: 'Молния', price: 260, shape: 'bolt', color: 0x44ddff },
  { id: 'bomb', name: 'Бомба', price: 400, shape: 'bomb', color: 0x333333 },
  { id: 'paw', name: 'Лапа', price: 350, shape: 'paw', color: 0xffaa66 },
  { id: 'crown', name: 'Корона', price: 500, shape: 'crown', color: 0xffcc22 },
];

// ------------------------------------------------------------
// Stickers (flat decals on weapon body)
// ------------------------------------------------------------
export const STICKERS = [
  { id: 'none', name: 'Нет', price: 0, glyph: '', color: '#fff' },
  { id: 'skull_s', name: 'Череп', price: 150, glyph: '💀', color: '#fff' },
  { id: 'flag', name: 'Флаг', price: 180, glyph: '🏳️', color: '#fff' },
  { id: 'flame', name: 'Пламя', price: 200, glyph: '🔥', color: '#fa3' },
  { id: 'target', name: 'Мишень', price: 170, glyph: '🎯', color: '#f44' },
  { id: 'lightning', name: 'Молния', price: 190, glyph: '⚡', color: '#ff0' },
  { id: 'star_s', name: 'Звезда', price: 160, glyph: '⭐', color: '#fd0' },
  { id: 'cat', name: 'Кот', price: 220, glyph: '🐱', color: '#fff' },
  { id: 'gg', name: 'GG', price: 140, glyph: 'GG', color: '#0f0' },
  { id: 'ace', name: 'Туз', price: 160, glyph: 'A♠', color: '#fff' },
];

// ------------------------------------------------------------
// Kill effects (visual on kill)
// ------------------------------------------------------------
export const KILL_EFFECTS = [
  { id: 'none', name: 'Нет', price: 0, color: null },
  { id: 'blood_splash', name: 'Кровь', price: 0, color: 0xaa1122 },
  { id: 'gold_burst', name: 'Золото', price: 500, color: 0xffcc22 },
  { id: 'confetti', name: 'Конфетти', price: 600, color: 0xff66aa },
  { id: 'lightning_strike', name: 'Молния', price: 800, color: 0x66aaff },
  { id: 'skull_puff', name: 'Череп', price: 700, color: 0xeeeeee },
  { id: 'freeze', name: 'Заморозка', price: 750, color: 0x88ddff },
  { id: 'ember', name: 'Угли', price: 650, color: 0xff6622 },
];

// ------------------------------------------------------------
// Player banners / nameplates
// ------------------------------------------------------------
export const BANNERS = [
  { id: 'default', name: 'Стандарт', price: 0, bg: 'linear-gradient(135deg,#1a2332,#0d1117)', icon: '🎯' },
  { id: 'flame', name: 'Пламя', price: 400, bg: 'linear-gradient(135deg,#3a1a0a,#1a0a05)', icon: '🔥' },
  { id: 'frost', name: 'Мороз', price: 400, bg: 'linear-gradient(135deg,#0a2a3a,#051520)', icon: '❄️' },
  { id: 'toxic', name: 'Токсик', price: 500, bg: 'linear-gradient(135deg,#1a3a0a,#0a1a05)', icon: '☣️' },
  { id: 'royal', name: 'Королевский', price: 700, bg: 'linear-gradient(135deg,#2a1a3a,#150a20)', icon: '👑' },
  { id: 'ocean', name: 'Океан', price: 450, bg: 'linear-gradient(135deg,#0a1a3a,#051020)', icon: '🌊' },
  { id: 'gold_banner', name: 'Золото', price: 1000, bg: 'linear-gradient(135deg,#3a3010,#1a1505)', icon: '✨' },
];

// ------------------------------------------------------------
// Emotes (quick radial menu)
// ------------------------------------------------------------
export const EMOTES = [
  { id: 'none', name: 'Нет', price: 0, anim: null },
  { id: 'wave', name: 'Привет', price: 100, anim: 'wave' },
  { id: 'point', name: 'Указать', price: 100, anim: 'point' },
  { id: 'thumbs', name: 'Класс', price: 150, anim: 'thumbs' },
  { id: 'laugh', name: 'Смех', price: 200, anim: 'laugh' },
  { id: 'salute', name: 'Салют', price: 250, anim: 'salute' },
  { id: 'dance', name: 'Танец', price: 400, anim: 'dance' },
  { id: 'taunt', name: 'Провокация', price: 350, anim: 'taunt' },
];

// ------------------------------------------------------------
// Sprays (wall decals)
// ------------------------------------------------------------
export const SPRAYS = [
  { id: 'none', name: 'Нет', price: 0, glyph: '', color: '#fff' },
  { id: 'skull_spray', name: 'Череп', price: 200, glyph: '💀', color: '#eee' },
  { id: 'star_spray', name: 'Звезда', price: 180, glyph: '⭐', color: '#fd0' },
  { id: 'heart_spray', name: 'Сердце', price: 180, glyph: '❤️', color: '#f44' },
  { id: 'flag_spray', name: 'Флаг', price: 220, glyph: '🚩', color: '#f44' },
  { id: 'gg_spray', name: 'GG', price: 200, glyph: 'GG', color: '#0f0' },
  { id: 'bomb_spray', name: 'Бомба', price: 240, glyph: '💣', color: '#333' },
  { id: 'crown_spray', name: 'Корона', price: 300, glyph: '👑', color: '#fd0' },
];

// ------------------------------------------------------------
// Operator models / skins (enemy & player look)
// ------------------------------------------------------------
export const OPERATOR_SKINS = [
  { id: 'default', name: 'Стандарт', price: 0, primary: 0x3a4450, accent: 0x222831 },
  { id: 'black_ops', name: 'Чёрный опер', price: 500, primary: 0x1a1a1e, accent: 0x333338 },
  { id: 'desert', name: 'Пустыня', price: 450, primary: 0xa08858, accent: 0x5a4a30 },
  { id: 'arctic', name: 'Арктика', price: 550, primary: 0xd0d8e0, accent: 0x607080 },
  { id: 'jungle', name: 'Джунгли', price: 500, primary: 0x3a5a30, accent: 0x1a2a15 },
  { id: 'neon', name: 'Неон', price: 900, primary: 0x1a1a2a, accent: 0x00ffcc },
  { id: 'crimson', name: 'Алый', price: 800, primary: 0x5a1a1a, accent: 0xff2244 },
  { id: 'gold_op', name: 'Золотой', price: 1500, primary: 0x8a7020, accent: 0xffdd44 },
];

// ------------------------------------------------------------
// Player titles (shown next to name)
// ------------------------------------------------------------
export const TITLES = [
  { id: 'none', name: '—', price: 0 },
  { id: 'recruit', name: 'Новобранец', price: 0 },
  { id: 'veteran', name: 'Ветеран', price: 500 },
  { id: 'sharpshooter', name: 'Меткий', price: 600 },
  { id: 'survivor', name: 'Выживший', price: 700 },
  { id: 'storm', name: 'Штормовик', price: 800 },
  { id: 'phantom', name: 'Фантом', price: 1000 },
  { id: 'legend', name: 'Легенда', price: 2000 },
];

// ------------------------------------------------------------
// Inventory store (owned cosmetics)
// ------------------------------------------------------------
export class CosmeticsInventory {
  constructor() {
    this.owned = new Set(['default', 'steel', 'none', 'blood_splash', 'default_banner'.replace('_banner', '')]);
    this.equipped = {
      weaponFinish: 'default',
      knifeFinish: 'steel',
      charm: 'none',
      sticker: 'none',
      killEffect: 'blood_splash',
      banner: 'default',
      emote: 'none',
      spray: 'none',
      operatorSkin: 'default',
      title: 'none',
    };
    this.load();
  }

  owns(id) {
    return this.owned.has(id);
  }

  buy(id, price) {
    if (this.owned.has(id)) return false;
    // price check is done by caller (wallet)
    this.owned.add(id);
    this.save();
    return true;
  }

  equip(slot, id) {
    if (!Object.prototype.hasOwnProperty.call(this.equipped, slot)) return false;
    if (!this.owned.has(id)) return false;
    this.equipped[slot] = id;
    this.save();
    return true;
  }

  get(slot) {
    return this.equipped[slot];
  }

  allCatalog() {
    return {
      weaponFinish: FINISHES,
      knifeFinish: KNIFE_FINISHES,
      charm: CHARMS,
      sticker: STICKERS,
      killEffect: KILL_EFFECTS,
      banner: BANNERS,
      emote: EMOTES,
      spray: SPRAYS,
      operatorSkin: OPERATOR_SKINS,
      title: TITLES,
    };
  }

  // apply finish colors to a material set
  applyWeaponFinish(matBody, matAccent) {
    const f = FINISHES.find((x) => x.id === this.equipped.weaponFinish) || FINISHES[0];
    if (matBody) {
      matBody.color.setHex(f.colors.body);
      if (f.colors.body !== undefined) matBody.metalness = 0.55;
      matBody.roughness = f.pattern === 'shine' ? 0.15 : 0.45;
      if (f.animated) {
        matBody.emissive.setHex(f.colors.accent);
        matBody.emissiveIntensity = 0.25;
      } else if (matBody.emissive) {
        matBody.emissiveIntensity = 0;
      }
    }
    if (matAccent) {
      matAccent.color.setHex(f.colors.accent);
      if (f.pattern === 'aurora' || f.pattern === 'void') {
        matAccent.emissive.setHex(f.colors.accent);
        matAccent.emissiveIntensity = 0.5;
      }
    }
    return f;
  }

  applyKnifeFinish(matBlade) {
    const f = KNIFE_FINISHES.find((x) => x.id === this.equipped.knifeFinish) || KNIFE_FINISHES[0];
    if (matBlade) {
      matBlade.color.setHex(f.color);
      matBlade.metalness = 0.9;
      matBlade.roughness = 0.2;
    }
    return f;
  }

  killEffectColor() {
    const e = KILL_EFFECTS.find((x) => x.id === this.equipped.killEffect);
    return e ? e.color : null;
  }

  save() {
    try {
      localStorage.setItem('arena_cosmetics', JSON.stringify({
        owned: [...this.owned],
        equipped: this.equipped,
      }));
    } catch (e) { /* ignore */ }
  }

  load() {
    try {
      const raw = localStorage.getItem('arena_cosmetics');
      if (!raw) return;
      const d = JSON.parse(raw);
      if (Array.isArray(d.owned)) this.owned = new Set(d.owned);
      if (d.equipped) Object.assign(this.equipped, d.equipped);
    } catch (e) { /* ignore */ }
  }
}

// ------------------------------------------------------------
// Loot crate (cosmetic random) — soft currency only
// ------------------------------------------------------------
export const CRATES = [
  { id: 'basic', name: 'Ящик новичка', price: 500, table: ['sand', 'forest', 'urban', 'blue_print', 'red_line', 'star', 'heart'] },
  { id: 'premium', name: 'Премиум-ящик', price: 1500, table: ['digital', 'hex', 'tiger', 'dragon', 'aurora', 'dice', 'key', 'bolt'] },
  { id: 'mythic', name: 'Мифический ящик', price: 4000, table: ['gold', 'blood_moon', 'void', 'crown', 'gold_knife', 'ice_knife'] },
];

export function openCrate(crate, rng = Math.random) {
  const table = crate.table;
  const id = table[(rng() * table.length) | 0];
  // find item across catalogs
  const all = [
    ...FINISHES, ...CHARMS, ...KNIFE_FINISHES, ...STICKERS,
  ];
  const item = all.find((x) => x.id === id);
  return { id, item, rare: item && item.rarity ? item.rarity : 'common' };
}

// ------------------------------------------------------------
// Rarity roll for crates (weighted)
// ------------------------------------------------------------
export function rollRarity(rng = Math.random) {
  const r = rng();
  if (r < 0.40) return 'common';
  if (r < 0.65) return 'uncommon';
  if (r < 0.82) return 'rare';
  if (r < 0.92) return 'epic';
  if (r < 0.98) return 'legendary';
  return 'mythic';
}
