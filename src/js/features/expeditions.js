// =============================================================================
// Экспедиции: выжившие из убежища ходят в районы города за материалами
// -----------------------------------------------------------------------------
// Нанять выжившего → собрать отряд (до 3) → отправить в район → через
// реальное время забрать добычу. Исход вычисляется по сиду отправки
// (resolveMission), поэтому его нельзя «перебросить» перезапуском.
// Все методы, зависящие от времени, принимают `now` — для тестов.
// =============================================================================

import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { safehouse } from './safehouse.js';
import { bagText } from './salvage.js';
import { BOOSTER_STACK, RECIPE_MAP } from './data/salvage-data.js';
import {
  SURVIVOR_MAP,
  LOCATION_MAP,
  INJURY_HOURS,
  LOG_SIZE,
  rosterCap,
  missionSlots,
  survivorLevel,
  previewMission,
  resolveMission,
  canSend,
  storyFor,
} from './data/expeditions-data.js';

const HOUR = 3600 * 1000;

export const expeditions = {
  data() {
    return profile.data.expeditions;
  },

  /** Открыты ли экспедиции (нужна радиовышка). */
  available() {
    return safehouse.level('tower') > 0;
  },

  cap() {
    return rosterCap(safehouse.level('tower'));
  },

  slots() {
    return missionSlots(safehouse.level('hq'));
  },

  roster() {
    return Object.keys(this.data().roster);
  },

  /** Сведения о выжившем: данные + уровень + состояние. */
  member(id, now = Date.now()) {
    const s = SURVIVOR_MAP[id];
    const r = this.data().roster[id];
    if (!s || !r) return null;
    const L = survivorLevel(r.xp);
    return {
      ...s,
      lv: L.lv,
      xp: L.xp,
      need: L.need,
      missions: r.missions || 0,
      injured: (r.injuredUntil || 0) > now,
      injuredUntil: r.injuredUntil || 0,
      busy: this.isBusy(id, now),
    };
  },

  /** Выживший в пути или ранен. */
  isBusy(id, now = Date.now()) {
    const r = this.data().roster[id];
    if (!r) return true;
    if ((r.injuredUntil || 0) > now) return true;
    return this.data().active.some((m) => m.crew.includes(id));
  },

  recruit(id) {
    const s = SURVIVOR_MAP[id];
    const d = this.data();
    if (!s || d.roster[id]) return false;
    if (!this.available() || this.roster().length >= this.cap()) return false;
    if (profile.data.credits < s.cost) return false;
    profile.data.credits -= s.cost;
    d.roster[id] = { xp: 0, missions: 0, injuredUntil: 0, hired: Date.now() };
    d.hired = (d.hired || 0) + 1;
    profile.save();
    bus.emit('x:expeditionHire', { id });
    return true;
  },

  /** Уволить (без возврата кредитов). Нельзя, пока выживший в пути. */
  dismiss(id) {
    const d = this.data();
    if (!d.roster[id] || d.active.some((m) => m.crew.includes(id))) return false;
    delete d.roster[id];
    profile.save();
    return true;
  },

  crewOf(ids) {
    return ids.map((id) => ({
      id,
      role: SURVIVOR_MAP[id]?.role,
      lv: survivorLevel(this.data().roster[id]?.xp).lv,
    }));
  },

  preview(locId, ids) {
    const loc = LOCATION_MAP[locId];
    return loc ? previewMission(loc, this.crewOf(ids)) : null;
  },

  check(locId, ids, now = Date.now()) {
    if (!this.available()) return { ok: false, reason: 'Постройте радиовышку' };
    const unknown = ids.find((id) => !this.data().roster[id]);
    if (unknown) return { ok: false, reason: 'Выживший не в отряде' };
    return canSend(LOCATION_MAP[locId], ids, {
      hq: safehouse.level('hq'),
      slotsUsed: this.data().active.length,
      slots: this.slots(),
      busy: (id) => this.isBusy(id, now),
    });
  },

  send(locId, ids, now = Date.now()) {
    if (!this.check(locId, ids, now).ok) return null;
    const d = this.data();
    const pv = this.preview(locId, ids);
    const m = {
      uid: d.nextUid++,
      loc: locId,
      crew: [...ids],
      // уровни фиксируются в момент отправки — исход не зависит от прокачки в пути
      lv: ids.map((id) => survivorLevel(d.roster[id].xp).lv),
      start: now,
      end: now + pv.ms,
      seed: `${locId}:${now}:${d.nextUid}:${Math.floor(Math.random() * 1e9)}`,
      notified: false,
    };
    d.active.push(m);
    d.sent = (d.sent || 0) + 1;
    profile.save();
    bus.emit('x:expeditionSend', { uid: m.uid, loc: locId, crew: m.crew });
    return m;
  },

  ready(now = Date.now()) {
    return this.data().active.filter((m) => m.end <= now);
  },

  /** Забрать результат экспедиции. */
  collect(uid, now = Date.now()) {
    const d = this.data();
    const i = d.active.findIndex((m) => m.uid === uid);
    if (i < 0) return null;
    const m = d.active[i];
    if (m.end > now) return null;
    const loc = LOCATION_MAP[m.loc];
    d.active.splice(i, 1);
    if (!loc) {
      profile.save();
      return null;
    }
    const crew = m.crew.map((id, k) => ({ id, role: SURVIVOR_MAP[id]?.role, lv: m.lv?.[k] || 1 }));
    const res = resolveMission(loc, crew, m.seed);
    const p = profile.data;
    p.credits += res.credits;
    for (const [k, v] of Object.entries(res.mats)) p.materials[k] = (p.materials[k] || 0) + v;
    if (res.rare && RECIPE_MAP[res.rare]) {
      const owned = p.boosters.owned;
      if ((owned[res.rare] || 0) < BOOSTER_STACK) owned[res.rare] = (owned[res.rare] || 0) + 1;
      else p.credits += 150; // склад бустеров полон — Сэм выкупает находку
      d.rare = (d.rare || 0) + 1;
    }
    const ups = [];
    for (const id of m.crew) {
      const r = d.roster[id];
      if (!r) continue; // уволен, пока был в пути (на будущее)
      const before = survivorLevel(r.xp).lv;
      r.xp = (r.xp || 0) + res.xp;
      r.missions = (r.missions || 0) + 1;
      const after = survivorLevel(r.xp).lv;
      if (after > before) ups.push({ id, lv: after });
      if (res.injured.includes(id)) r.injuredUntil = now + INJURY_HOURS * HOUR;
    }
    if (res.success) d.done = (d.done || 0) + 1;
    else d.failed = (d.failed || 0) + 1;
    if (res.success && loc.danger >= 5) d.deadly = (d.deadly || 0) + 1;
    d.log.unshift({
      t: now,
      loc: m.loc,
      crew: m.crew,
      success: res.success,
      credits: res.credits,
      mats: res.mats,
      rare: res.rare,
      injured: res.injured,
      story: storyFor(
        res,
        m.crew.map((id) => SURVIVOR_MAP[id]?.name || id),
        loc.name,
        m.seed,
      ),
    });
    d.log.length = Math.min(d.log.length, LOG_SIZE);
    profile.save();
    toast({
      kind: res.success ? 'gold' : 'warn',
      icon: res.success ? 'map-pin' : 'heart',
      title: res.success ? `Экспедиция вернулась: ${loc.name}` : `Экспедиция сорвалась: ${loc.name}`,
      text:
        `+${res.credits} кр. · ${bagText(res.mats) || 'без добычи'}` +
        (res.rare ? ` · находка: ${RECIPE_MAP[res.rare]?.name || res.rare}` : '') +
        (res.injured.length ? ` · ранены: ${res.injured.length}` : ''),
      time: 5000,
    });
    for (const u of ups) bus.emit('x:survivorLevel', u);
    bus.emit('x:expeditionDone', { uid, loc: m.loc, ...res });
    return res;
  },

  collectAll(now = Date.now()) {
    const out = [];
    for (const m of this.ready(now)) {
      const r = this.collect(m.uid, now);
      if (r) out.push(r);
    }
    return out;
  },

  /** Отозвать отряд: без добычи, без опыта. */
  recall(uid) {
    const d = this.data();
    const i = d.active.findIndex((m) => m.uid === uid);
    if (i < 0) return false;
    d.active.splice(i, 1);
    profile.save();
    bus.emit('x:expeditionRecall', { uid });
    return true;
  },

  /** Сообщить о вернувшихся экспедициях (один раз на каждую). */
  announce(now = Date.now()) {
    let n = 0;
    for (const m of this.ready(now)) {
      if (m.notified) continue;
      m.notified = true;
      n++;
    }
    if (n) {
      profile.save();
      toast({
        kind: 'info',
        icon: 'map-pin',
        title: n > 1 ? `Вернулись экспедиции: ${n}` : 'Экспедиция вернулась',
        text: 'Заберите добычу в убежище → «Экспедиции»',
        time: 4500,
      });
    }
    return n;
  },

  /** Наивысший уровень среди выживших. */
  topLevel() {
    let best = 0;
    for (const r of Object.values(this.data().roster)) best = Math.max(best, survivorLevel(r.xp).lv);
    return best;
  },

  init() {
    const o = { owner: 'expeditions' };
    bus.on(
      EVENTS.MENU,
      () => {
        this.announce();
      },
      o,
    );
    if (typeof window !== 'undefined' && typeof setInterval === 'function') {
      // раз в минуту в меню — проверить вернувшихся
      this._timer = setInterval(() => {
        const g = globalThis.G;
        if (!g?.inGame) this.announce();
      }, 60000);
      this._timer?.unref?.();
    }
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.expeditions = expeditions;
}
