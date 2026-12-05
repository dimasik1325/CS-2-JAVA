// ============================================================
// ARENA STRIKE — loadout / customization / progression shop
// Features: weapon unlocks, attachments purchase, skins,
//           class presets, meta economy
// ============================================================
import { WEAPONS, ATTACHMENTS, SKINS, PERKS, STORAGE_KEYS } from './config.js';
import { play } from './audio.js';

// ------------------------------------------------------------
// Meta currency earned across runs
// =================================================------------
export class Wallet {
  constructor() {
    this.coins = 0;
    this.lifetimeEarned = 0;
    this.lifetimeSpent = 0;
  }

  earn(amount) {
    if (amount <= 0) return false;
    this.coins += amount;
    this.lifetimeEarned += amount;
    return true;
  }

  spend(amount) {
    if (amount <= 0 || this.coins < amount) return false;
    this.coins -= amount;
    this.lifetimeSpent += amount;
    return true;
  }

  canAfford(amount) {
    return this.coins >= amount;
  }

  serialize() {
    return {
      coins: this.coins,
      earned: this.lifetimeEarned,
      spent: this.lifetimeSpent,
    };
  }

  deserialize(d) {
    if (!d) return;
    this.coins = d.coins || 0;
    this.lifetimeEarned = d.earned || 0;
    this.lifetimeSpent = d.spent || 0;
  }
}

// ------------------------------------------------------------
// Owned content (attachments, skins per weapon, presets)
// =============================================================
export class Collection {
  constructor() {
    this.ownedAttachments = new Set(); // global unlock: "ak47:reddot"
    this.ownedSkins = new Set(['ak47:classic', 'pistol:classic', 'shotgun:classic', 'sniper:classic']);
    this.presets = []; // saved loadouts
    this.maxPresets = 6;
    this.favoriteWeapon = 'ak47';
    this.stats = {
      headshotPurchases: 0,
      attachmentPurchases: 0,
      skinPurchases: 0,
      presetSaves: 0,
    };
  }

  attachKey(weaponId, attachId) {
    return `${weaponId}:${attachId}`;
  }

  skinKey(weaponId, skinId) {
    return `${weaponId}:${skinId}`;
  }

  ownsAttachment(weaponId, attachId) {
    return this.ownedAttachments.has(this.attachKey(weaponId, attachId));
  }

  ownsSkin(weaponId, skinId) {
    return this.ownedSkins.has(this.skinKey(weaponId, skinId));
  }

  buyAttachment(weaponId, attachId, wallet) {
    const def = ATTACHMENTS[attachId];
    const wdef = WEAPONS[weaponId];
    if (!def || !wdef) return { ok: false, reason: 'bad' };
    if (!wdef.attachments || !wdef.attachments.includes(attachId)) {
      return { ok: false, reason: 'incompatible' };
    }
    const key = this.attachKey(weaponId, attachId);
    if (this.ownedAttachments.has(key)) return { ok: false, reason: 'owned' };
    if (!wallet.canAfford(def.price)) return { ok: false, reason: 'money' };
    wallet.spend(def.price);
    this.ownedAttachments.add(key);
    this.stats.attachmentPurchases++;
    play('buy');
    return { ok: true, key, price: def.price };
  }

  buySkin(weaponId, skinId, wallet) {
    const def = SKINS[skinId];
    if (!def) return { ok: false, reason: 'bad' };
    const key = this.skinKey(weaponId, skinId);
    if (this.ownedSkins.has(key)) return { ok: false, reason: 'owned' };
    if (!wallet.canAfford(def.price)) return { ok: false, reason: 'money' };
    wallet.spend(def.price);
    this.ownedSkins.add(key);
    this.stats.skinPurchases++;
    play('buy');
    return { ok: true, key, price: def.price };
  }

  listAttachmentsFor(weaponId) {
    const wdef = WEAPONS[weaponId];
    if (!wdef) return [];
    return (wdef.attachments || []).map((id) => ({
      ...ATTACHMENTS[id],
      owned: this.ownsAttachment(weaponId, id),
      weapon: weaponId,
    }));
  }

  listSkinsFor(weaponId) {
    return Object.values(SKINS).map((s) => ({
      ...s,
      owned: this.ownsSkin(weaponId, s.id),
      weapon: weaponId,
    }));
  }

  serialize() {
    return {
      att: [...this.ownedAttachments],
      skins: [...this.ownedSkins],
      presets: this.presets,
      fav: this.favoriteWeapon,
      stats: { ...this.stats },
    };
  }

  deserialize(d) {
    if (!d) return;
    if (d.att) this.ownedAttachments = new Set(d.att);
    if (d.skins) this.ownedSkins = new Set(d.skins);
    if (Array.isArray(d.presets)) this.presets = d.presets;
    if (d.fav) this.favoriteWeapon = d.fav;
    if (d.stats) Object.assign(this.stats, d.stats);
  }
}

// ------------------------------------------------------------
// Loadout preset
// =================================================------------
export class LoadoutPreset {
  constructor(data = {}) {
    this.name = data.name || 'Пресет';
    this.primary = data.primary || 'ak47';
    this.secondary = data.secondary || 'pistol';
    this.attachments = data.attachments || {}; // weaponId -> [attachIds]
    this.skins = data.skins || {};           // weaponId -> skinId
    this.perkOrder = data.perkOrder || [];   // preferred buy order
    this.startingPerks = data.startingPerks || [];
    this.icon = data.icon || '⚙️';
  }

  validate(collection, unlockedWeapons) {
    const issues = [];
    if (!WEAPONS[this.primary]) issues.push('bad primary');
    else if (!unlockedWeapons.has(this.primary)) issues.push('primary locked');
    if (!WEAPONS[this.secondary]) issues.push('bad secondary');
    else if (!unlockedWeapons.has(this.secondary)) issues.push('secondary locked');
    for (const [wid, atts] of Object.entries(this.attachments)) {
      for (const a of atts) {
        if (!collection.ownsAttachment(wid, a)) issues.push(`missing ${wid}:${a}`);
      }
    }
    for (const [wid, skin] of Object.entries(this.skins)) {
      if (!collection.ownsSkin(wid, skin)) issues.push(`missing skin ${wid}:${skin}`);
    }
    return { ok: issues.length === 0, issues };
  }

  serialize() {
    return {
      name: this.name,
      primary: this.primary,
      secondary: this.secondary,
      attachments: this.attachments,
      skins: this.skins,
      perkOrder: this.perkOrder,
      startingPerks: this.startingPerks,
      icon: this.icon,
    };
  }
}

// ------------------------------------------------------------
// Loadout manager: build weapon runtimes from preset
// =================================================------------
export class LoadoutManager {
  constructor() {
    this.wallet = new Wallet();
    this.collection = new Collection();
    this.activePresetIndex = 0;
    this.presets = this._defaultPresets();
    this.weaponXp = {};        // weaponId -> xp
    this.weaponMastery = {};   // weaponId -> mastery level 0..5
    this.masteryThresholds = [0, 100, 300, 700, 1500, 3000];
    this.headshotMultBonus = 0; // purchased permanent upgrades
    this.extraMagBonus = 0;
    this.extraNadeBonus = 0;
    this.sprintSpeedBonus = 0;
    this.perkDiscount = 0;
    this.upgradesOwned = new Set();
  }

  _defaultPresets() {
    return [
      new LoadoutPreset({
        name: 'Штурмовик', icon: '🔫',
        primary: 'ak47', secondary: 'pistol',
        attachments: { ak47: ['reddot'] },
        perkOrder: ['bulletstorm', 'deadeye', 'overkill'],
      }),
      new LoadoutPreset({
        name: 'Снайпер', icon: '🔭',
        primary: 'sniper', secondary: 'pistol',
        attachments: { sniper: ['scope'] },
        perkOrder: ['steadyaim', 'deadeye', 'adroitness'],
      }),
      new LoadoutPreset({
        name: 'Штурм Дробовик', icon: '💥',
        primary: 'shotgun', secondary: 'revolver',
        perkOrder: ['vampire', 'juggernaut', 'marathon'],
      }),
      new LoadoutPreset({
        name: 'Пулемётчик', icon: '🛡️',
        primary: 'lmg', secondary: 'pistol',
        attachments: { lmg: ['grip'] },
        perkOrder: ['ironhide', 'juggernaut', 'bulletstorm'],
      }),
    ];
  }

  get activePreset() {
    return this.presets[this.activePresetIndex] || this.presets[0];
  }

  // apply preset onto WeaponSystem
  applyToWeapons(weapons) {
    const p = this.activePreset;
    weapons.equipLoadout(p.primary, p.secondary);

    // attachments
    for (const [wid, atts] of Object.entries(p.attachments)) {
      const rt = weapons.ensureRuntime(wid);
      for (const a of atts) {
        if (this.collection.ownsAttachment(wid, a)) rt.attach(a);
      }
    }
    // skins
    for (const [wid, skin] of Object.entries(p.skins)) {
      const rt = weapons.ensureRuntime(wid);
      if (this.collection.ownsSkin(wid, skin)) rt.setSkin(skin);
    }

    // permanent bonuses
    for (const rt of Object.values(weapons.runtimes)) {
      if (this.extraMagBonus > 0) {
        // mag bonus applied via attachment-like flag
        rt.permanentMagBonus = this.extraMagBonus;
      }
      if (this.extraNadeBonus > 0) {
        rt.maxGrenades = 3 + this.extraNadeBonus;
        rt.grenades = rt.maxGrenades;
      }
    }
    return weapons;
  }

  // weapon XP from kills
  addWeaponXp(weaponId, amount) {
    if (!amount || amount <= 0) return null;
    this.weaponXp[weaponId] = (this.weaponXp[weaponId] || 0) + amount;
    const events = [];
    let lvl = this.weaponMastery[weaponId] || 0;
    while (lvl < 5 && this.weaponXp[weaponId] >= this.masteryThresholds[lvl + 1]) {
      lvl++;
      this.weaponMastery[weaponId] = lvl;
      events.push({ weapon: weaponId, mastery: lvl });
    }
    return events.length ? events : null;
  }

  masteryProgress(weaponId) {
    const lvl = this.weaponMastery[weaponId] || 0;
    const xp = this.weaponXp[weaponId] || 0;
    if (lvl >= 5) return { lvl, xp, next: null, frac: 1 };
    const prev = this.masteryThresholds[lvl];
    const next = this.masteryThresholds[lvl + 1];
    return {
      lvl,
      xp,
      next,
      frac: (xp - prev) / (next - prev),
    };
  }

  masteryTitle(weaponId) {
    const titles = ['Новобранец', 'Стрелок', 'Ветеран', 'Мастер', 'Элита', 'Легенда'];
    return titles[this.weaponMastery[weaponId] || 0];
  }

  // permanent upgrades shop
  static UPGRADES = [
    { id: 'up_hs', name: 'Меткий глаз', desc: '+10% урона в голову навсегда', price: 3000, stat: 'headshotMultBonus', value: 0.1 },
    { id: 'up_mag', name: 'Карманы', desc: '+10% магазин навсегда', price: 2500, stat: 'extraMagBonus', value: 0.1 },
    { id: 'up_nade', name: 'Гранатница', desc: '+1 граната навсегда', price: 2000, stat: 'extraNadeBonus', value: 1 },
    { id: 'up_sprint', name: 'Лёгкие ботинки', desc: '+8% скорость бега', price: 2800, stat: 'sprintSpeedBonus', value: 0.08 },
    { id: 'up_perk', name: 'Скидка в магазине', desc: 'Перки на 10% дешевле', price: 3500, stat: 'perkDiscount', value: 0.10 },
    { id: 'up_start', name: 'Стартовый припас', desc: '+25 HP в начале партии', price: 1500, stat: 'startHpBonus', value: 25 },
    { id: 'up_armor', name: 'Бронежилет', desc: '+25 брони в начале', price: 2200, stat: 'startArmor', value: 25 },
    { id: 'up_score', name: 'Мотивация', desc: '+5% очков навсегда', price: 4000, stat: 'scoreMulBonus', value: 0.05 },
  ];

  buyUpgrade(id, wallet) {
    const up = LoadoutManager.UPGRADES.find((u) => u.id === id);
    if (!up) return { ok: false, reason: 'bad' };
    if (this.upgradesOwned.has(id)) return { ok: false, reason: 'owned' };
    if (!wallet.canAfford(up.price)) return { ok: false, reason: 'money' };
    wallet.spend(up.price);
    this.upgradesOwned.add(id);
    this[up.stat] = (this[up.stat] || 0) + up.value;
    play('buy');
    return { ok: true, upgrade: up };
  }

  // suggested next unlock purchase
  suggestPurchase(wallet) {
    // cheapest unowned attachment for owned weapons
    let best = null;
    for (const wdef of Object.values(WEAPONS)) {
      for (const aId of wdef.attachments || []) {
        if (this.collection.ownsAttachment(wdef.id, aId)) continue;
        const def = ATTACHMENTS[aId];
        if (!def) continue;
        if (!best || def.price < best.price) {
          best = { kind: 'attachment', weapon: wdef.id, attach: aId, ...def };
        }
      }
    }
    for (const s of Object.values(SKINS)) {
      if (s.price === 0) continue;
      // any weapon skin
      if (!best || s.price < best.price) {
        // check not owned for primary
        const wid = this.activePreset.primary;
        if (!this.collection.ownsSkin(wid, s.id)) {
          best = { kind: 'skin', weapon: wid, skin: s.id, ...s };
        }
      }
    }
    for (const up of LoadoutManager.UPGRADES) {
      if (this.upgradesOwned.has(up.id)) continue;
      if (!best || up.price < best.price) {
        best = { kind: 'upgrade', ...up };
      }
    }
    if (best) best.affordable = wallet.canAfford(best.price);
    return best;
  }

  buySuggestion(wallet) {
    const s = this.suggestPurchase(wallet);
    if (!s) return { ok: false, reason: 'nothing' };
    if (!s.affordable) return { ok: false, reason: 'money' };
    if (s.kind === 'attachment') {
      return this.collection.buyAttachment(s.weapon, s.attach, wallet);
    }
    if (s.kind === 'skin') {
      return this.collection.buySkin(s.weapon, s.skin, wallet);
    }
    if (s.kind === 'upgrade') {
      return this.buyUpgrade(s.id, wallet);
    }
    return { ok: false };
  }

  // preset management
  savePreset(index, data) {
    if (index < 0 || index >= this.presets.length) {
      if (this.presets.length >= this.maxPresets) return { ok: false, reason: 'full' };
      this.presets.push(new LoadoutPreset(data));
      this.collection.stats.presetSaves++;
      return { ok: true, index: this.presets.length - 1 };
    }
    this.presets[index] = new LoadoutPreset({ ...this.presets[index].serialize(), ...data });
    this.collection.stats.presetSaves++;
    return { ok: true, index };
  }

  deletePreset(index) {
    if (index < 0 || index >= this.presets.length) return false;
    if (this.presets.length <= 1) return false;
    this.presets.splice(index, 1);
    if (this.activePresetIndex >= this.presets.length) {
      this.activePresetIndex = this.presets.length - 1;
    }
    return true;
  }

  renamePreset(index, name) {
    if (index < 0 || index >= this.presets.length) return false;
    this.presets[index].name = name.slice(0, 24);
    return true;
  }

  serialize() {
    return {
      wallet: this.wallet.serialize(),
      collection: this.collection.serialize(),
      active: this.activePresetIndex,
      presets: this.presets.map((p) => p.serialize()),
      wxp: { ...this.weaponXp },
      wm: { ...this.weaponMastery },
      upgrades: [...this.upgradesOwned],
      bonus: {
        hs: this.headshotMultBonus,
        mag: this.extraMagBonus,
        nade: this.extraNadeBonus,
        sprint: this.sprintSpeedBonus,
        perk: this.perkDiscount,
        score: this.scoreMulBonus || 0,
        startHp: this.startHpBonus || 0,
        startArmor: this.startArmor || 0,
      },
    };
  }

  deserialize(d) {
    if (!d) return;
    this.wallet.deserialize(d.wallet);
    this.collection.deserialize(d.collection);
    this.activePresetIndex = d.active || 0;
    if (Array.isArray(d.presets) && d.presets.length) {
      this.presets = d.presets.map((p) => new LoadoutPreset(p));
    }
    if (d.wxp) this.weaponXp = d.wxp;
    if (d.wm) this.weaponMastery = d.wm;
    if (d.upgrades) {
      this.upgradesOwned = new Set(d.upgrades);
      // re-apply stat bonuses
      for (const id of d.upgrades) {
        const up = LoadoutManager.UPGRADES.find((u) => u.id === id);
        if (up && this[up.stat] === undefined) this[up.stat] = up.value;
      }
    }
    if (d.bonus) {
      this.headshotMultBonus = d.bonus.hs || 0;
      this.extraMagBonus = d.bonus.mag || 0;
      this.extraNadeBonus = d.bonus.nade || 0;
      this.sprintSpeedBonus = d.bonus.sprint || 0;
      this.perkDiscount = d.bonus.perk || 0;
      this.scoreMulBonus = d.bonus.score || 0;
      this.startHpBonus = d.bonus.startHp || 0;
      this.startArmor = d.bonus.startArmor || 0;
    }
  }
}

// ------------------------------------------------------------
// Kill → economy rewards
// ------------------------------------------------------------
export function economyForKill(enemy, { headshot = false, difficulty = 'normal' } = {}) {
  const diffMul = { easy: 0.7, normal: 1, hard: 1.4, nightmare: 2 }[difficulty] || 1;
  let coins = Math.max(1, Math.round((enemy.scoreValue / 100) * diffMul));
  if (headshot) coins += 1;
  if (enemy.isBoss) coins += 25;
  if (enemy.elite) coins += 5;
  const weaponXp = Math.max(1, Math.round(enemy.xpValue / 2));
  return { coins, weaponXp };
}

export function economyForWave(wave, { noDamage = false, difficulty = 'normal' } = {}) {
  const diffMul = { easy: 0.7, normal: 1, hard: 1.4, nightmare: 2 }[difficulty] || 1;
  let coins = Math.round((20 + wave * 8) * diffMul);
  if (noDamage) coins += 30;
  return { coins };
}

// ------------------------------------------------------------
// Persistence
// ============================================================
export function saveLoadout(lm) {
  try {
    localStorage.setItem(STORAGE_KEYS.progress + '_loadout', JSON.stringify(lm.serialize()));
    return true;
  } catch (e) {
    return false;
  }
}

export function loadLoadout() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.progress + '_loadout');
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return null;
}

// ------------------------------------------------------------
// UI helper data: catalog for loadout screen
// ------------------------------------------------------------
export function buildCatalog(lm) {
  const weapons = Object.values(WEAPONS).map((w) => ({
    ...w,
    mastery: lm.masteryProgress(w.id),
    masteryTitle: lm.masteryTitle(w.id),
    attachments: lm.collection.listAttachmentsFor(w.id),
    skins: lm.collection.listSkinsFor(w.id),
  }));
  const upgrades = LoadoutManager.UPGRADES.map((u) => ({
    ...u,
    owned: lm.upgradesOwned.has(u.id),
  }));
  const presets = lm.presets.map((p, i) => ({
    ...p.serialize(),
    index: i,
    active: i === lm.activePresetIndex,
    valid: p.validate(lm.collection, new Set(Object.keys(WEAPONS))).ok,
  }));
  return {
    coins: lm.wallet.coins,
    weapons,
    upgrades,
    presets,
    suggestion: lm.suggestPurchase(lm.wallet),
    stats: lm.collection.stats,
  };
}
