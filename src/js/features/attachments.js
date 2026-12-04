// =============================================================================
// Обвесы: открытие, покупка, установка, применение эффектов
// =============================================================================

import { bus, mods, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { ATTACHMENTS, ATT_MAP, SLOTS, attachmentsFor, ownKey } from './data/attachments-data.js';

/** Требуемый уровень профиля для системы обвесов. */
export const UNLOCK_LEVEL = 3;

/** Состояние обвеса для оружия (чистая функция). */
export function attachmentState(att, weaponId, kills, owned, equipped) {
  if (owned[ownKey(weaponId, att.id)]) return equipped?.[att.slot] === att.id ? 'equipped' : 'owned';
  if (kills >= att.kills) return 'buyable';
  return 'locked';
}

export const attachments = {
  get data() {
    return profile.data.attachments;
  },

  killsWith(weaponId) {
    return profile.data.career.byWeapon?.[weaponId]?.kills || 0;
  },

  stateOf(weaponId, attId) {
    const a = ATT_MAP[attId];
    return attachmentState(
      a,
      weaponId,
      this.killsWith(weaponId),
      this.data.owned,
      this.data.equipped[weaponId],
    );
  },

  equippedFor(weaponId) {
    return this.data.equipped[weaponId] || {};
  },

  buy(weaponId, attId) {
    const a = ATT_MAP[attId];
    if (!a) return { ok: false, reason: 'Нет такого обвеса' };
    const st = this.stateOf(weaponId, attId);
    if (st === 'locked') return { ok: false, reason: `Нужно ${a.kills} убийств из этого оружия` };
    if (st !== 'buyable') return { ok: false, reason: 'Уже куплено' };
    const p = profile.data;
    if (p.credits < a.price) return { ok: false, reason: `Нужно ${a.price} кредитов` };
    p.credits -= a.price;
    this.data.owned[ownKey(weaponId, attId)] = true;
    profile.save();
    bus.emit('x:attachment', { weapon: weaponId, id: attId, action: 'buy' });
    this.equip(weaponId, attId);
    return { ok: true };
  },

  equip(weaponId, attId) {
    const a = ATT_MAP[attId];
    if (!a || !this.data.owned[ownKey(weaponId, attId)]) return false;
    const eq = (this.data.equipped[weaponId] = this.data.equipped[weaponId] || {});
    if (eq[a.slot] === attId) delete eq[a.slot];
    else eq[a.slot] = attId;
    profile.save();
    this.apply();
    bus.emit('x:attachment', { weapon: weaponId, id: attId, action: 'equip' });
    return true;
  },

  /** Суммарные множители установленного на оружие (для отображения и тестов). */
  totals(weaponId) {
    const out = {};
    const eq = this.equippedFor(weaponId);
    for (const id of Object.values(eq)) {
      const a = ATT_MAP[id];
      if (!a) continue;
      for (const [k, v] of Object.entries(a.fx)) out[k] = (out[k] || 1) * v;
    }
    return out;
  },

  hasSpecial(weaponId, special) {
    return Object.values(this.equippedFor(weaponId)).some((id) => ATT_MAP[id]?.special === special);
  },

  /** Зарегистрировать модификаторы: функция от контекста проверяет оружие. */
  apply() {
    mods.removePrefix('att:');
    const channels = ['recoil', 'spread', 'damageDealt', 'adsSpeed', 'reloadTime'];
    for (const ch of channels) {
      mods.set(ch, `att:${ch}`, (ctx) => {
        const w = ctx?.weapon || ctx?.opts?.weapon;
        if (!w?.id) return 1;
        return this.totals(w.id)[ch] || 1;
      });
    }
    // бронебойные: вдвое больше урона по бронированным
    mods.set('damageDealt', 'att:ap', (ctx) => {
      const w = ctx?.opts?.weapon;
      if (!w?.id || !ctx?.zombie?.def?.armor || ctx.opts.part === 'head') return 1;
      return this.hasSpecial(w.id, 'armorPierce') ? 2 : 1;
    });
  },

  onHit(e) {
    const w = e.weapon;
    const z = e.zombie;
    if (!w?.id || !z || z.dead || e.fire) return;
    if (this.hasSpecial(w.id, 'ignite') && Math.random() < 0.25 && !z.def?.fireImmune) {
      z.burn = Math.max(z.burn || 0, 2.5);
      z.burnDps = Math.max(z.burnDps || 0, 12);
    }
  },

  /** Уведомить, когда для оружия открылся новый обвес. */
  onKill(e) {
    const w = e.weapon;
    if (!w?.id || w.cat === 'melee') return;
    const k = this.killsWith(w.id);
    for (const a of attachmentsFor(w)) {
      if (k === a.kills && !this.data.owned[ownKey(w.id, a.id)]) {
        toast({
          kind: 'info',
          icon: 'sliders-horizontal',
          title: 'Обвес доступен',
          text: `${w.name}: ${a.name} (${a.price} кр.)`,
          time: 3200,
        });
      }
    }
  },

  init() {
    this.apply();
    const o = { owner: 'attachments', prio: 5 };
    bus.on(EVENTS.ZOMBIE_HIT, (e) => this.onHit(e), o);
    bus.on(EVENTS.KILL, (e) => this.onKill(e), { owner: 'attachments', prio: 1 });
  },
};

export { ATTACHMENTS, SLOTS, attachmentsFor };

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.attachments = attachments;
}
