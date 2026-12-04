// =============================================================================
// Метки на радаре
// -----------------------------------------------------------------------------
// Ядро рисует радар (ui.radar) и в конце вызывает window.ZS.radarHook(ctx, v),
// где v = { player, yaw, R, range, c, s } — те же параметры проекции, что и у
// точек зомби. Здесь дорисовываются объекты новых систем:
//   • зона операции (удержание/эвакуация) — кольцо в масштабе радара;
//   • тайники операции — жёлтые ромбы;
//   • грузовой контейнер — пульсирующий квадрат;
//   • турели и мины игрока — маленькие треугольники/точки.
// Объекты за краем радара прижимаются к окружности стрелкой-указателем.
// =============================================================================

import { bus } from './core/bus.js';
import { profile } from './core/store.js';

/** Проекция мировой точки на радар (чистая функция). */
export function radarProject(x, z, v) {
  const dx = x - v.player.x;
  const dz = z - v.player.z;
  const rx = dx * v.c - dz * v.s;
  const ry = dx * v.s + dz * v.c;
  const k = v.R / v.range;
  let px = rx * k;
  let py = ry * k;
  const len = Math.hypot(px, py);
  const edge = len > v.R - 6;
  if (edge) {
    px *= (v.R - 6) / len;
    py *= (v.R - 6) / len;
  }
  return { x: px, y: py, edge, angle: Math.atan2(py, px), scale: k };
}

export const minimap = {
  t: 0,

  enabled() {
    return profile.data.settings.radarMarks !== false;
  },

  /** Стрелка у края радара. */
  edgeArrow(ctx, p, color) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-3, -4);
    ctx.lineTo(-3, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  draw(ctx, v) {
    if (!this.enabled()) return;
    this.t = performance.now() / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 5);
    const ops = window.ZS?.operations;
    // зона операции
    const zone = ops?.zone;
    if (zone?.pos) {
      const p = radarProject(zone.pos.x, zone.pos.z, v);
      const col = zone.color === 0x67c6ff ? '103,198,255' : '198,244,50';
      if (p.edge) this.edgeArrow(ctx, p, `rgba(${col},0.95)`);
      else {
        const r = Math.max(3, zone.radius * p.scale);
        ctx.strokeStyle = `rgba(${col},${0.6 + 0.4 * pulse})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(${col},${zone.inside ? 0.28 : 0.12})`;
        ctx.fill();
      }
    }
    // тайники
    for (const c of ops?.caches || []) {
      if (c.taken || !c.mesh) continue;
      const p = radarProject(c.mesh.position.x, c.mesh.position.z, v);
      if (p.edge) {
        this.edgeArrow(ctx, p, '#ffc94a');
        continue;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffc94a';
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
    }
    // грузовой контейнер
    const crate = window.ZS?.airdrop?.crate;
    if (crate?.mesh) {
      const pos = crate.landed ? crate.mesh.position : crate.land || crate.mesh.position;
      const p = radarProject(pos.x, pos.z, v);
      if (p.edge) this.edgeArrow(ctx, p, '#ff6a3d');
      else {
        const s = 4 + pulse * 1.5;
        ctx.strokeStyle = '#ff6a3d';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(p.x - s, p.y - s, s * 2, s * 2);
        ctx.fillStyle = 'rgba(255,106,61,0.35)';
        ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2);
      }
    }
    // турели и мины
    const dep = window.ZS?.deployables;
    for (const t of dep?.turrets || []) {
      const m = t.root || t.mesh;
      if (!m) continue;
      const p = radarProject(m.position.x, m.position.z, v);
      if (p.edge) continue;
      ctx.fillStyle = '#67c6ff';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x + 3.5, p.y + 3);
      ctx.lineTo(p.x - 3.5, p.y + 3);
      ctx.closePath();
      ctx.fill();
    }
    for (const mine of dep?.mines || []) {
      const m = mine.root || mine.mesh;
      if (!m) continue;
      const p = radarProject(m.position.x, m.position.z, v);
      if (p.edge) continue;
      ctx.fillStyle = 'rgba(255,201,74,0.9)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  init() {
    if (typeof window === 'undefined') return;
    window.ZS = window.ZS || {};
    window.ZS.radarHook = (ctx, v) => this.draw(ctx, v);
    window.ZS.minimap = this;
    bus.on('x:profileReplaced', () => {}, { owner: 'minimap' });
  },
};
