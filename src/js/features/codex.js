// =============================================================================
// Кодекс: открытие записей и записки выживших
// =============================================================================

import * as THREE from 'three';
import { bus, EVENTS } from './core/bus.js';
import { profile } from './core/store.js';
import { toast } from './core/dom.js';
import { G, playerPos, floorAt, notify } from './core/game-api.js';
import { ZOMBIES, MAP_NAMES } from './data/catalog.js';
import { NOTES, ZOMBIE_LORE, WEAPON_LORE, MAP_LORE, CODEX_SECTIONS } from './data/codex-data.js';
import { achievements } from './achievements.js';
import { PERSON_LORE, INTEL } from './data/codex-intel.js';
import { FIELD_REPORTS } from './data/codex-field.js';
import { LOCATION_MAP } from './data/expeditions-data.js';

export const NOTE_CHANCE = 0.015;
const NOTE_LIFE = 60;
const NOTE_RANGE = 1.6;

/** Ключ записи кодекса. */
export function codexKey(section, id) {
  return `${section}:${id}`;
}

/** Все возможные ключи (чистая функция). */
export function allCodexKeys(weaponIds) {
  const keys = [];
  for (const z of ZOMBIES) keys.push(codexKey('zombie', z.id));
  for (const id of weaponIds) keys.push(codexKey('weapon', id));
  for (const id of Object.keys(MAP_NAMES)) keys.push(codexKey('map', id));
  for (let i = 0; i < NOTES.length; i++) keys.push(codexKey('note', i));
  for (const id of Object.keys(PERSON_LORE)) keys.push(codexKey('person', id));
  for (const id of Object.keys(INTEL)) keys.push(codexKey('intel', id));
  for (const id of Object.keys(FIELD_REPORTS)) keys.push(codexKey('field', id));
  return keys;
}

export const codex = {
  notes: [],
  sections: CODEX_SECTIONS,

  weaponIds() {
    return Object.keys(WEAPON_LORE);
  },

  total() {
    return allCodexKeys(this.weaponIds()).length;
  },

  count(section = null) {
    const keys = Object.keys(profile.data.codex);
    return section ? keys.filter((k) => k.startsWith(section + ':')).length : keys.length;
  },

  has(section, id) {
    return !!profile.data.codex[codexKey(section, id)];
  },

  unlock(section, id, silent = false) {
    const key = codexKey(section, id);
    if (profile.data.codex[key]) return false;
    profile.data.codex[key] = Date.now();
    profile.save();
    if (!silent) {
      const title = this.titleOf(section, id);
      toast({
        kind: 'info',
        icon: CODEX_SECTIONS.find((s) => s.id === section)?.icon || 'layers',
        title: 'Новая запись кодекса',
        text: title,
        time: 3000,
      });
    }
    bus.emit('x:codex', { section, id, key, count: this.count(), total: this.total() });
    return true;
  },

  titleOf(section, id) {
    if (section === 'zombie') return ZOMBIES.find((z) => z.id === id)?.name || id;
    if (section === 'weapon') return (typeof window !== 'undefined' && window.WEAPON_MAP?.[id]?.name) || id;
    if (section === 'map') return MAP_LORE[id]?.name || MAP_NAMES[id] || id;
    if (section === 'note') return NOTES[id]?.title || `Записка ${+id + 1}`;
    if (section === 'person') return PERSON_LORE[id]?.name || id;
    if (section === 'intel') return INTEL[id]?.title || id;
    if (section === 'field') return FIELD_REPORTS[id]?.title || id;
    return id;
  },

  /** Содержимое записи для панели. */
  entry(section, id) {
    if (section === 'zombie') {
      const z = ZOMBIES.find((x) => x.id === id);
      const l = ZOMBIE_LORE[id] || { text: [], tips: [] };
      const kills = profile.data.career.byZombie?.[id] || 0;
      return {
        title: z?.name || id,
        kicker: `Угроза: ${l.threat || '—'}`,
        text: l.text,
        tips: l.tips,
        stat: `Уничтожено: ${kills}`,
      };
    }
    if (section === 'weapon') {
      const w = (typeof window !== 'undefined' && window.WEAPON_MAP?.[id]) || { name: id };
      const s = profile.data.career.byWeapon?.[id] || {};
      return {
        title: w.name,
        kicker: w.cat ? w.cat.toUpperCase() : '',
        text: [WEAPON_LORE[id] || ''],
        tips: [],
        stat: `Убийств: ${s.kills || 0} · Выстрелов: ${s.shots || 0}`,
      };
    }
    if (section === 'map') {
      const m = MAP_LORE[id] || { name: id, text: '' };
      const s = profile.data.career.byMap?.[id] || {};
      return {
        title: m.name,
        kicker: 'Район',
        text: [m.text],
        tips: [],
        stat: `Забегов: ${s.runs || 0} · Лучшая волна: ${s.bestWave || 0}`,
      };
    }
    if (section === 'person') {
      const l = PERSON_LORE[id] || { name: id, role: '', text: [], quote: '' };
      return { title: l.name, kicker: l.role, text: l.text, tips: l.quote ? [`«${l.quote}»`] : [], stat: '' };
    }
    if (section === 'field') {
      const l = FIELD_REPORTS[id] || { title: id, text: [], found: '' };
      const runs = (profile.data.expeditions?.log || []).filter((e) => e.loc === id && e.success).length;
      return {
        title: l.title,
        kicker: LOCATION_MAP[id]?.name || 'Полевой отчёт',
        text: l.text,
        tips: l.found ? [l.found] : [],
        stat: runs ? `Успешных экспедиций в журнале: ${runs}` : '',
      };
    }
    if (section === 'intel') {
      const l = INTEL[id] || { title: id, text: [] };
      const r = profile.data.operations?.[id] || {};
      return {
        title: l.title,
        kicker: 'Разведданные операции',
        text: l.text,
        tips: [],
        stat: r.done
          ? `Звёзд: ${r.stars || 0} · лучшее время: ${Math.floor((r.bestTime || 0) / 60)}:${String((r.bestTime || 0) % 60).padStart(2, '0')}`
          : '',
      };
    }
    const n = NOTES[id] || { title: '?', text: '' };
    return {
      title: n.title,
      kicker: `Записка ${+id + 1} из ${NOTES.length}`,
      text: [n.text],
      tips: [],
      stat: '',
    };
  },

  // ----------------------------- Записки в мире -----------------------------
  buildNoteMesh() {
    const grp = new THREE.Group();
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.36),
      new THREE.MeshStandardMaterial({
        color: 0xe9e1c8,
        emissive: 0x3a3424,
        emissiveIntensity: 0.6,
        side: THREE.DoubleSide,
        roughness: 0.95,
      }),
    );
    paper.rotation.x = -0.4;
    grp.add(paper);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.38, 24),
      new THREE.MeshBasicMaterial({
        color: 0xc6f432,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.38;
    grp.add(ring);
    grp.userData.ring = ring;
    return grp;
  },

  nextNoteIndex() {
    for (let i = 0; i < NOTES.length; i++) if (!this.has('note', i)) return i;
    return -1;
  },

  dropNote(pos) {
    const g = G();
    const idx = this.nextNoteIndex();
    if (!g?.scene || idx < 0 || this.notes.length >= 2) return;
    const m = this.buildNoteMesh();
    const y = floorAt(pos.x, pos.z);
    m.position.set(pos.x, y + 0.6, pos.z);
    g.scene.add(m);
    this.notes.push({ mesh: m, idx, life: NOTE_LIFE, t: 0, y });
  },

  clearNotes() {
    const g = G();
    for (const n of this.notes) g?.scene?.remove(n.mesh);
    this.notes = [];
  },

  tick(dt) {
    if (!this.notes.length) return;
    const p = playerPos();
    const g = G();
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      n.life -= dt;
      n.t += dt;
      n.mesh.rotation.y += dt * 1.4;
      n.mesh.position.y = n.y + 0.6 + Math.sin(n.t * 2.5) * 0.08;
      n.mesh.userData.ring.material.opacity = 0.35 + Math.sin(n.t * 4) * 0.2;
      n.mesh.visible = n.life > 6 || Math.sin(n.t * 18) > 0;
      let picked = false;
      if (p && !g?.playerDead && Math.hypot(p.x - n.mesh.position.x, p.z - n.mesh.position.z) < NOTE_RANGE) {
        picked = true;
        this.unlock('note', n.idx);
        notify(`Найдена записка: «${NOTES[n.idx].title}»`, '#e9e1c8');
        bus.emit(EVENTS.PICKUP, { kind: 'note' });
      }
      if (picked || n.life <= 0) {
        g?.scene?.remove(n.mesh);
        this.notes.splice(i, 1);
      }
    }
  },

  init() {
    achievements.codexTotal = this.total();
    const o = { owner: 'codex' };
    bus.on(
      EVENTS.KILL,
      (e) => {
        if (e.type) this.unlock('zombie', e.type);
        if (e.weapon?.id && WEAPON_LORE[e.weapon.id]) this.unlock('weapon', e.weapon.id);
        if (e.pos && Math.random() < NOTE_CHANCE * (e.boss ? 20 : 1)) this.dropNote(e.pos);
      },
      o,
    );
    bus.on(
      EVENTS.GAME_START,
      (e) => {
        this.clearNotes();
        if (e.map && MAP_NAMES[e.map]) this.unlock('map', e.map);
      },
      { owner: 'codex', prio: -20 },
    );
    bus.on(EVENTS.MENU, () => this.clearNotes(), o);
    bus.on(
      'x:radio',
      (e) => {
        if (PERSON_LORE[e.speaker]) this.unlock('person', e.speaker);
      },
      o,
    );
    bus.on(
      'x:opComplete',
      (e) => {
        if (INTEL[e.id]) this.unlock('intel', e.id);
      },
      o,
    );
    bus.on(
      'x:expeditionDone',
      (e) => {
        if (e.success && FIELD_REPORTS[e.loc]) this.unlock('field', e.loc);
      },
      o,
    );
    bus.on(
      EVENTS.TICK,
      (e) => {
        if (e.state === 'playing') this.tick(e.dt);
      },
      o,
    );
  },
};

if (typeof window !== 'undefined') {
  window.ZS = window.ZS || {};
  window.ZS.codex = codex;
}
