// =============================================================================
// Мастерство оружия и камуфляжи
// -----------------------------------------------------------------------------
// Счётчики убийств берутся из статистики карьеры (career.byWeapon), поэтому
// мастерство «вспоминает» прогресс, набранный ещё до этого обновления.
// Камуфляж применяется к модели в руках при каждой смене оружия (событие
// WEAPON_SWITCH). Модели в руках кешируются ядром, поэтому для каждой сетки
// один раз создаётся копия материала, а исходный материал хранится в userData
// и не изменяется — его разделяют другие модели.
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { progression } from './progression.js';
import {
  CAMOS,
  CAMO_MAP,
  MASTERY_MAX,
  GOLD_HEADSHOTS,
  DIAMOND_GOLDS,
  DARK_DIAMONDS,
  CAT_ORDER,
  masteryLevel,
  masteryProgress,
  masteryReward,
} from './data/mastery-data.js';

const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };

function weaponList() {
  return (typeof window !== 'undefined' && window.WEAPONS) || [];
}
function weaponDef(id) {
  return (typeof window !== 'undefined' && window.WEAPON_MAP?.[id]) || null;
}

export const mastery = {
  /** Текущая модель в руках и её анимированный камуфляж. */
  view: null,
  animMats: [],
  animCamo: null,
  t: 0,

  rec(id) {
    const m = profile.data.mastery;
    if (!m[id]) m[id] = { camo: 'none', level: 0 };
    return m[id];
  },

  stat(id) {
    const bw = profile.data.career.byWeapon || {};
    return bw[id] || { kills: 0, headshots: 0, shots: 0, hits: 0 };
  },

  progress(id) {
    const w = weaponDef(id);
    return masteryProgress(this.stat(id).kills || 0, w?.cat);
  },

  level(id) {
    const w = weaponDef(id);
    return masteryLevel(this.stat(id).kills || 0, w?.cat);
  },

  hasGold(id) {
    const w = weaponDef(id);
    if (!w) return false;
    if (this.level(id) < MASTERY_MAX) return false;
    return w.cat === 'melee' || (this.stat(id).headshots || 0) >= GOLD_HEADSHOTS;
  },

  goldsIn(cat) {
    return weaponList().filter((w) => w.cat === cat && this.hasGold(w.id)).length;
  },

  hasDiamond(cat) {
    return this.goldsIn(cat) >= DIAMOND_GOLDS;
  },

  diamondCats() {
    return CAT_ORDER.filter((c) => this.hasDiamond(c)).length;
  },

  hasDark() {
    return this.diamondCats() >= DARK_DIAMONDS;
  },

  /** Открыт ли камуфляж для оружия. */
  camoUnlocked(id, camoId) {
    const c = CAMO_MAP[camoId];
    const w = weaponDef(id);
    if (!c || !w) return false;
    const r = c.req || {};
    if (r.level) return this.level(id) >= r.level;
    if (r.gold) return this.hasGold(id);
    if (r.diamond) return this.hasGold(id) && this.hasDiamond(w.cat);
    if (r.dark) return this.hasGold(id) && this.hasDark();
    return true;
  },

  unlockedCamos(id) {
    return CAMOS.filter((c) => this.camoUnlocked(id, c.id));
  },

  camoOf(id) {
    const r = profile.data.mastery[id];
    const c = r?.camo || 'none';
    return this.camoUnlocked(id, c) ? c : 'none';
  },

  setCamo(id, camoId) {
    if (!this.camoUnlocked(id, camoId)) return false;
    this.rec(id).camo = camoId;
    profile.save();
    const g = typeof window !== 'undefined' ? window.G : null;
    if (g?.W?.def?.id === id && g.W.view) this.applyTo(g.W.view, id);
    bus.emit('x:camo', { weapon: id, camo: camoId });
    return true;
  },

  /** Сводка по категориям для интерфейса. */
  summary() {
    const out = {};
    for (const cat of CAT_ORDER) {
      const ws = weaponList().filter((w) => w.cat === cat);
      out[cat] = {
        total: ws.length,
        maxed: ws.filter((w) => this.level(w.id) >= MASTERY_MAX).length,
        gold: ws.filter((w) => this.hasGold(w.id)).length,
        diamond: this.hasDiamond(cat),
      };
    }
    return out;
  },

  totalLevels() {
    return weaponList().reduce((s, w) => s + this.level(w.id), 0);
  },

  // ---------------------------------------------------------------- события
  onKill(e) {
    const w = e.weapon;
    if (!w?.id || e.turret) return;
    const r = this.rec(w.id);
    const lv = this.level(w.id);
    if (lv > (r.level || 0)) {
      for (let l = (r.level || 0) + 1; l <= lv; l++) this.levelUp(w, l);
      r.level = lv;
      profile.save();
    }
    if (!r.gold && this.hasGold(w.id)) {
      r.gold = Date.now();
      profile.save();
      toast({
        kind: 'gold',
        icon: 'crown',
        title: `${w.name}: камуфляж «Золото»`,
        text: this.hasDiamond(w.cat)
          ? 'Открыт и «Алмаз» для этой категории!'
          : `Золото в категории: ${this.goldsIn(w.cat)}/${DIAMOND_GOLDS}`,
        time: 5500,
      });
      bus.emit('x:mastery', { weapon: w.id, gold: true });
    }
  },

  levelUp(w, level) {
    const rw = masteryReward(level);
    const camo = CAMOS.find((c) => c.req?.level === level);
    progression.grant(rw.xp, `Мастерство: ${w.name}`, { raw: true, silent: true });
    if (rw.credits) profile.data.credits += rw.credits;
    toast({
      kind: 'xp',
      icon: 'medal',
      title: `${w.name} · мастерство ${level}`,
      text: `+${rw.xp} XP${rw.credits ? ` · +${rw.credits} кредитов` : ''}${camo ? ` · камуфляж «${camo.name}»` : ''}`,
      time: 3800,
    });
    bus.emit('x:mastery', { weapon: w.id, level });
  },

  // ------------------------------------------------------------ окраска
  /** Применить камуфляж к модели в руках (pivot). Первый ребёнок pivot — само оружие. */
  applyTo(view, id) {
    if (!view) return;
    const target = view.children?.[0] || view;
    const camo = CAMO_MAP[this.camoOf(id)] || CAMO_MAP.none;
    this.view = view;
    this.animMats = [];
    this.animCamo = camo.anim ? camo : null;
    target.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (o.userData.noCamo) return;
      const base = o.userData.camoBase || (o.userData.camoBase = o.material);
      if (camo.id === 'none') {
        o.material = base;
        return;
      }
      const list = Array.isArray(base) ? base : [base];
      const clones = o.userData.camoMat || (o.userData.camoMat = list.map((m) => m.clone()));
      for (let i = 0; i < list.length; i++) this.paint(clones[i], list[i], camo);
      o.material = Array.isArray(base) ? clones : clones[0];
      if (camo.anim) this.animMats.push(...clones);
    });
  },

  /** Перекрасить копию материала по исходнику. */
  paint(m, src, camo) {
    if (!m || !src) return;
    if (src.color && m.color) {
      m.color.copy(src.color);
      _c.setHex(camo.tint ?? 0xffffff);
      m.color.lerp(_c, camo.mix ?? 0.5);
    }
    if ('metalness' in m && camo.metal != null) m.metalness = camo.metal;
    else if ('metalness' in m) m.metalness = src.metalness;
    if ('roughness' in m && camo.rough != null) m.roughness = camo.rough;
    else if ('roughness' in m) m.roughness = src.roughness;
    if (m.emissive) {
      if (camo.emissive) {
        m.emissive.setHex(camo.emissive);
        m.emissiveIntensity = camo.glow ?? 0.2;
      } else if (src.emissive) {
        m.emissive.copy(src.emissive);
        m.emissiveIntensity = src.emissiveIntensity ?? 1;
      }
    }
    m.needsUpdate = true;
  },

  /** Анимация живых камуфляжей. */
  animate(dt) {
    const c = this.animCamo;
    if (!c || !this.animMats.length) return;
    this.t += dt;
    const t = this.t;
    for (const m of this.animMats) {
      if (!m.emissive) continue;
      if (c.anim === 'pulse') m.emissiveIntensity = (c.glow || 0.2) * (0.6 + 0.4 * Math.sin(t * 3));
      else if (c.anim === 'shimmer')
        m.emissiveIntensity = (c.glow || 0.1) * (0.5 + 0.5 * Math.abs(Math.sin(t * 5.3) * Math.sin(t * 1.7)));
      else if (c.anim === 'hue') {
        _c.setHex(c.emissive);
        _c.getHSL(_hsl);
        m.emissive.setHSL((_hsl.h + t * 0.08) % 1, _hsl.s, _hsl.l);
      }
    }
  },

  init() {
    // обработчик никогда не возвращает значение: `false` прервал бы цепочку шины
    const on = (ev, fn, opt = { owner: 'mastery' }) => bus.on(ev, (e) => void fn(e), opt);
    const o = { owner: 'mastery' };
    // после статистики (она увеличивает счётчик убийств оружия)
    on(EVENTS.KILL, (e) => this.onKill(e), { owner: 'mastery', prio: -40 });
    on(
      EVENTS.WEAPON_SWITCH,
      (e) => {
        if (e.view && e.weapon) this.applyTo(e.view, e.weapon.id);
      },
      o,
    );
    on('x:frame', (e) => this.animate(e.dt || 0.016), o);
    // при первом запуске — синхронизировать уровни без наград за старый прогресс
    for (const w of weaponList()) {
      const lv = this.level(w.id);
      if (lv > 0 && !(profile.data.mastery[w.id]?.level >= lv)) this.rec(w.id).level = lv;
      if (this.hasGold(w.id) && !profile.data.mastery[w.id]?.gold) this.rec(w.id).gold = 1;
    }
    if (typeof window !== 'undefined') {
      window.ZS = window.ZS || {};
      window.ZS.mastery = this;
    }
  },
};
