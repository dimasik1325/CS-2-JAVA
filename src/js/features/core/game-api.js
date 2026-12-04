// =============================================================================
// Безопасный доступ к ядру игры
// -----------------------------------------------------------------------------
// Ядро (game.js) публикует объект window.G. Системам нужен небольшой набор
// возможностей: позиция игрока, список зомби, сцена, деньги, предметы,
// уведомления HUD. Этот модуль собирает их в одном месте с проверками,
// чтобы системы не падали, если ядро ещё не загружено (меню, тесты).
// =============================================================================

export function G() {
  return typeof window !== 'undefined' ? window.G || null : null;
}

/** Идёт ли сейчас бой (не меню, не пауза, игрок жив). */
export function inCombat() {
  const g = G();
  return !!(g && g.inGame && g.state === 'playing' && !g.playerDead);
}

export function player() {
  return G()?.player || null;
}

export function playerPos() {
  return G()?.player?.pos || null;
}

/** Направление взгляда игрока в плоскости XZ. */
export function playerForward() {
  const p = player();
  if (!p) return { x: 0, z: -1 };
  return { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
}

export function zombies() {
  return G()?.zombies || [];
}

/** Живые зомби (без вылезающих из-под земли). */
export function liveZombies() {
  return zombies().filter((z) => !z.dead && !(z.spawnT > 0));
}

/** Ближайший живой зомби к точке в радиусе r. */
export function nearestZombie(pos, r = Infinity, filter = null) {
  let best = null;
  let bd = r * r;
  for (const z of zombies()) {
    if (z.dead || z.spawnT > 0) continue;
    if (filter && !filter(z)) continue;
    const dx = z.pos.x - pos.x;
    const dz = z.pos.z - pos.z;
    const d = dx * dx + dz * dz;
    if (d < bd) {
      bd = d;
      best = z;
    }
  }
  return best;
}

export function floorAt(x, z) {
  const g = G();
  if (g?.floorAt) return g.floorAt(x, z);
  return 0;
}

export function addMoney(v) {
  const g = G();
  if (g?.addMoney) g.addMoney(v);
  else if (typeof window !== 'undefined' && window.save) window.save.money += Math.round(v);
}

export function notify(text, color = '#c6f432') {
  G()?.hud?.notify?.(text, color);
}

export function center(text, sub = '') {
  G()?.hud?.center?.(text, sub);
}

export function scene() {
  return G()?.scene || null;
}

export function effects() {
  return G()?.effects || null;
}

export function saveData() {
  return typeof window !== 'undefined' ? window.save || null : null;
}

/** Нанести урон зомби от имени игрока (турели, авиаудары, мины). */
/** Сохранить кошелёк/снаряжение ядра (zs_save_v1) после изменений вне забега. */
export function persistSave() {
  if (typeof window !== 'undefined' && typeof window.persistSave === 'function') window.persistSave();
}

/** Выдать снаряжение с учётом лимитов ядра (аптечки ≤5, гранаты ≤8, броня 0/1). */
export function giveSupplies({ grenades = 0, medkits = 0, armor = 0 } = {}) {
  const s = saveData()?.supplies;
  if (!s) return false;
  if (grenades) s.grenades = Math.min(8, (s.grenades || 0) + grenades);
  if (medkits) s.medkits = Math.min(5, (s.medkits || 0) + medkits);
  if (armor) s.armor = 1;
  persistSave();
  return true;
}

export function damageZombie(z, amount, opts = {}) {
  const g = G();
  if (!g || !z || z.dead) return false;
  return z.damage(amount, g, opts);
}

/** Взрыв ядра (визуальные эффекты, урон зомби и игроку). */
export function explode(pos, radius, dmg, opts = {}) {
  const g = G();
  if (!g?.explode) return;
  g.explode(pos, radius, dmg, opts);
}

/** Проекция мировой точки на экран (в пикселях CSS); null, если позади камеры. */
export function worldToScreen(v, out = { x: 0, y: 0 }) {
  const g = G();
  const cam = g?.camera;
  if (!cam || typeof v?.clone !== 'function') return null;
  const p = v.clone().project(cam);
  if (p.z > 1 || p.z < -1) return null;
  out.x = (p.x * 0.5 + 0.5) * innerWidth;
  out.y = (-p.y * 0.5 + 0.5) * innerHeight;
  return out;
}

export function isMobile() {
  return typeof document !== 'undefined' && document.body.classList.contains('touch');
}
