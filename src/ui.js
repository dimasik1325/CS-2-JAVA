// ============================================================
// ARENA STRIKE — UI: menus, HUD, minimap, codex, settings
// Features: #2 map select, #28 dmg numbers, #29 head marker,
//           #30 killfeed, #31 multikill, #38 minimap, #39 compass,
//           #40 wave ui, #48 hp bars, #67-74 settings, #83 shop,
//           #88 codex, #89 fps, #90-91 crosshair, #97 tutorial,
//           #98 stats screen, #99 credits, #100 i18n
// ============================================================
import { t, CROSSHAIR_STYLES, CROSSHAIR_COLORS, WEAPONS, ENEMY_TYPES, PERKS, ACHIEVEMENTS, MAPS, DIFFICULTIES, KILLSTREAKS, ATTACHMENTS, SKINS, FEATURES } from './config.js';

// ------------------------------------------------------------
// tiny DOM helpers
// ------------------------------------------------------------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function btn(label, cls, onClick) {
  const b = el('button', cls, label);
  b.addEventListener('click', (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    onClick(ev);
  });
  return b;
}

// ------------------------------------------------------------
// UI ROOT
// ------------------------------------------------------------
export class UI {
  constructor(root, session, callbacks) {
    this.root = root;
    this.session = session;
    this.cb = callbacks; // {startRun, resume, restart, toMenu, applySettings, buyPerk, ...}
    this.lang = session.settings?.language || 'ru';

    this.screens = {};
    this.hud = null;
    this.toastQueue = [];
    this.activeScreen = null;

    this._buildToastLayer();
    this._buildCrosshairLayer();
    this._buildHud();
    this._buildMenu();
    this._buildPause();
    this._buildSettings();
    this._buildCodex();
    this._buildScores();
    this._buildShop();
    this._buildDeath();
    this._buildTutorial();
    this._buildCredits();
    this._buildLoading();

    this.showScreen('menu');
  }

  tr(key) { return t(this.lang, key); }

  // =========================================================
  // LAYERS
  // =========================================================
  _buildToastLayer() {
    this.toastLayer = el('div', 'toast-layer');
    this.toastLayer.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:80;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;';
    this.root.appendChild(this.toastLayer);
  }

  toast(text, color = '#fff', icon = '', ttl = 2.8) {
    const e = el('div', 'toast', `${icon} ${text}`);
    e.style.cssText = `
      background:rgba(8,12,18,0.92);border:1px solid ${color};color:${color};
      padding:8px 18px;border-radius:6px;font-weight:700;font-size:15px;
      box-shadow:0 0 18px ${color}55;animation:toastIn .25s ease;
      letter-spacing:0.04em;white-space:nowrap;
    `;
    this.toastLayer.appendChild(e);
    setTimeout(() => {
      e.style.transition = 'opacity .4s, transform .4s';
      e.style.opacity = '0';
      e.style.transform = 'translateY(-16px)';
      setTimeout(() => e.remove(), 400);
    }, ttl * 1000);
    // cap
    while (this.toastLayer.children.length > 5) {
      this.toastLayer.firstChild.remove();
    }
  }

  _buildCrosshairLayer() {
    this.xhLayer = el('div', 'xh-layer');
    this.xhLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:20;';
    this.root.appendChild(this.xhLayer);
    this.xhCanvas = document.createElement('canvas');
    this.xhCanvas.width = 64;
    this.xhCanvas.height = 64;
    this.xhCanvas.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);';
    this.xhLayer.appendChild(this.xhCanvas);
    this.xhCtx = this.xhCanvas.getContext('2d');
    this.xhStyle = 'cross';
    this.xhColor = '#00ff88';
    this.xhSize = 1;
    this.xhGap = 6;
    this._drawCrosshair();

    // hitmarker element (Feature #29)
    this.hitmarker = el('div');
    this.hitmarker.style.cssText = `
      position:absolute;left:50%;top:50%;width:28px;height:28px;
      transform:translate(-50%,-50%);opacity:0;pointer-events:none;
      transition:opacity .05s;
    `;
    this.hitmarker.innerHTML = `
      <svg viewBox="0 0 28 28" width="28" height="28">
        <line x1="4" y1="4" x2="10" y2="10" stroke="white" stroke-width="2.5"/>
        <line x1="24" y1="4" x2="18" y2="10" stroke="white" stroke-width="2.5"/>
        <line x1="4" y1="24" x2="10" y2="18" stroke="white" stroke-width="2.5"/>
        <line x1="24" y1="24" x2="18" y2="18" stroke="white" stroke-width="2.5"/>
      </svg>`;
    this.xhLayer.appendChild(this.hitmarker);
    this._hitT = 0;

    // scope vignette for sniper ADS
    this.scopeOverlay = el('div');
    this.scopeOverlay.style.cssText = `
      position:absolute;inset:0;opacity:0;pointer-events:none;
      background:radial-gradient(circle at center, transparent 28%, rgba(0,0,0,0.97) 32%);
      transition:opacity .15s;
    `;
    this.xhLayer.appendChild(this.scopeOverlay);

    // damage vignette (low HP)
    this.dmgVignette = el('div');
    this.dmgVignette.style.cssText = `
      position:absolute;inset:0;opacity:0;pointer-events:none;
      background:radial-gradient(ellipse at center, transparent 50%, rgba(180,0,0,0.55) 100%);
      transition:opacity .3s;
    `;
    this.xhLayer.appendChild(this.dmgVignette);
  }

  setCrosshair(style, color, size) {
    this.xhStyle = style;
    this.xhColor = color;
    this.xhSize = size;
    this._drawCrosshair();
  }

  _drawCrosshair() {
    const g = this.xhCtx;
    const S = 64;
    g.clearRect(0, 0, S, S);
    g.strokeStyle = this.xhColor;
    g.fillStyle = this.xhColor;
    g.lineWidth = 2;
    g.shadowColor = this.xhColor;
    g.shadowBlur = 3;
    const c = S / 2;
    const gap = this.xhGap * this.xhSize;
    const len = 10 * this.xhSize;

    switch (this.xhStyle) {
      case 'cross':
        g.beginPath();
        g.moveTo(c - gap - len, c); g.lineTo(c - gap, c);
        g.moveTo(c + gap, c); g.lineTo(c + gap + len, c);
        g.moveTo(c, c - gap - len); g.lineTo(c, c - gap);
        g.moveTo(c, c + gap); g.lineTo(c, c + gap + len);
        g.stroke();
        g.fillRect(c - 1, c - 1, 2, 2);
        break;
      case 'dot':
        g.beginPath(); g.arc(c, c, 3 * this.xhSize, 0, Math.PI * 2); g.fill();
        break;
      case 'circle':
        g.beginPath(); g.arc(c, c, gap + 4, 0, Math.PI * 2); g.stroke();
        break;
      case 'chevron':
        g.beginPath();
        g.moveTo(c - 8, c + 6); g.lineTo(c, c - 4); g.lineTo(c + 8, c + 6);
        g.stroke();
        break;
      case 't-shape':
        g.beginPath();
        g.moveTo(c - len, c); g.lineTo(c + len, c);
        g.moveTo(c, c); g.lineTo(c, c + gap + len);
        g.stroke();
        break;
      case 'brackets':
        g.beginPath();
        g.moveTo(c - gap - 4, c - 8); g.lineTo(c - gap - 4, c + 8);
        g.moveTo(c + gap + 4, c - 8); g.lineTo(c + gap + 4, c + 8);
        g.moveTo(c - 8, c - gap - 4); g.lineTo(c + 8, c - gap - 4);
        g.moveTo(c - 8, c + gap + 4); g.lineTo(c + 8, c + gap + 4);
        g.stroke();
        break;
      case 'x':
        g.beginPath();
        g.moveTo(c - 8, c - 8); g.lineTo(c + 8, c + 8);
        g.moveTo(c + 8, c - 8); g.lineTo(c - 8, c + 8);
        g.stroke();
        break;
      case 'hybrid':
      default:
        g.beginPath();
        g.moveTo(c - gap - len, c); g.lineTo(c - gap, c);
        g.moveTo(c + gap, c); g.lineTo(c + gap + len, c);
        g.moveTo(c, c - gap - len); g.lineTo(c, c - gap);
        g.moveTo(c, c + gap); g.lineTo(c, c + gap + len);
        g.stroke();
        g.beginPath(); g.arc(c, c, 2, 0, Math.PI * 2); g.fill();
        break;
    }
  }

  showHitmarker(headshot = false) {
    this.hitmarker.style.opacity = '1';
    this.hitmarker.style.filter = headshot
      ? 'drop-shadow(0 0 4px #ffdd33)'
      : 'drop-shadow(0 0 2px #fff)';
    const scale = headshot ? 1.4 : 1;
    this.hitmarker.style.transform = `translate(-50%,-50%) scale(${scale})`;
    // color lines for headshot
    const lines = this.hitmarker.querySelectorAll('line');
    const col = headshot ? '#ffdd33' : '#ffffff';
    lines.forEach((l) => l.setAttribute('stroke', col));
    this._hitT = headshot ? 0.22 : 0.12;
  }

  setScopeOverlay(on, zoom = 1) {
    this.scopeOverlay.style.opacity = on ? '1' : '0';
  }

  setDamageVignette(hpFrac, hurtFlash) {
    const low = hpFrac < 0.35 ? (0.35 - hpFrac) * 2 : 0;
    this.dmgVignette.style.opacity = String(Math.min(1, low + hurtFlash));
  }

  // =========================================================
  // HUD
  // =========================================================
  _buildHud() {
    const h = el('div', 'hud');
    h.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:15;display:none;';
    this.root.appendChild(h);
    this.hud = h;

    // top bar
    const top = el('div');
    top.style.cssText = 'position:absolute;top:12px;left:50%;transform:translateX(-50%);display:flex;gap:18px;align-items:center;';
    this.hudWave = el('div', '', 'ВОЛНА 1');
    this.hudWave.style.cssText = 'font-weight:900;font-size:20px;color:#ffcc44;letter-spacing:0.1em;text-shadow:0 0 10px #ffcc4466;';
    this.hudScore = el('div', '', '0');
    this.hudScore.style.cssText = 'font-weight:900;font-size:20px;color:#fff;letter-spacing:0.06em;';
    this.hudCombo = el('div', '', '');
    this.hudCombo.style.cssText = 'font-weight:900;font-size:15px;color:#66ffaa;letter-spacing:0.08em;min-width:60px;';
    this.hudEnemies = el('div', '', '');
    this.hudEnemies.style.cssText = 'font-weight:700;font-size:14px;color:#ff8866;letter-spacing:0.06em;';
    top.append(this.hudWave, this.hudScore, this.hudCombo, this.hudEnemies);
    h.appendChild(top);

    // compass (Feature #39)
    this.hudCompass = el('div');
    this.hudCompass.style.cssText = `
      position:absolute;top:48px;left:50%;transform:translateX(-50%);
      font-weight:700;font-size:12px;color:#aab;letter-spacing:0.2em;
      width:220px;text-align:center;text-shadow:0 1px 3px #000;
    `;
    h.appendChild(this.hudCompass);

    // bottom-left: HP / armor / stamina
    const bl = el('div');
    bl.style.cssText = 'position:absolute;left:18px;bottom:18px;width:260px;';
    this.hudHpText = el('div', '', '100');
    this.hudHpText.style.cssText = 'font-weight:900;font-size:34px;color:#fff;line-height:1;text-shadow:0 2px 6px #000;';
    this.hudHpBar = this._makeBar('#44ff88', 24);
    this.hudArmorBar = this._makeBar('#3399ff', 12);
    this.hudStaminaBar = this._makeBar('#ffcc44', 8);
    bl.append(this.hudHpText, this.hudHpBar.wrap, this.hudArmorBar.wrap, this.hudStaminaBar.wrap);
    h.appendChild(bl);

    // bottom-right: ammo + weapon
    const br = el('div');
    br.style.cssText = 'position:absolute;right:18px;bottom:18px;text-align:right;';
    this.hudWeaponName = el('div', '', 'AK-47');
    this.hudWeaponName.style.cssText = 'font-weight:700;font-size:13px;color:#8899aa;letter-spacing:0.12em;margin-bottom:2px;';
    this.hudAmmo = el('div', '', '30 / 120');
    this.hudAmmo.style.cssText = 'font-weight:900;font-size:40px;color:#fff;line-height:1;text-shadow:0 2px 6px #000;font-family:monospace;';
    this.hudGrenades = el('div', '', '💣 3');
    this.hudGrenades.style.cssText = 'font-weight:700;font-size:14px;color:#aabbcc;margin-top:4px;';
    br.append(this.hudWeaponName, this.hudAmmo, this.hudGrenades);
    h.appendChild(br);

    // center-bottom: killfeed (Feature #30)
    this.hudKillfeed = el('div');
    this.hudKillfeed.style.cssText = `
      position:absolute;right:18px;top:80px;display:flex;flex-direction:column;
      gap:4px;align-items:flex-end;max-width:320px;
    `;
    h.appendChild(this.hudKillfeed);

    // center: multikill banner (Feature #31)
    this.hudMultikill = el('div');
    this.hudMultikill.style.cssText = `
      position:absolute;left:50%;top:32%;transform:translate(-50%,-50%);
      font-weight:900;font-size:36px;letter-spacing:0.15em;color:#ffdd33;
      text-shadow:0 0 24px #ffdd3388;opacity:0;transition:opacity .2s, transform .2s;
      pointer-events:none;white-space:nowrap;
    `;
    h.appendChild(this.hudMultikill);

    // crosshair state text (reload etc)
    this.hudHint = el('div');
    this.hudHint.style.cssText = `
      position:absolute;left:50%;top:58%;transform:translateX(-50%);
      font-weight:700;font-size:14px;color:#ccd;letter-spacing:0.1em;
      text-shadow:0 1px 4px #000;opacity:0;transition:opacity .15s;
    `;
    h.appendChild(this.hudHint);

    // powerups row
    this.hudPowerups = el('div');
    this.hudPowerups.style.cssText = 'position:absolute;left:50%;bottom:90px;transform:translateX(-50%);display:flex;gap:10px;';
    h.appendChild(this.hudPowerups);

    // killstreaks row (Feature #33)
    this.hudStreaks = el('div');
    this.hudStreaks.style.cssText = 'position:absolute;left:18px;top:80px;display:flex;flex-direction:column;gap:4px;';
    h.appendChild(this.hudStreaks);

    // level / xp bar (Feature #35)
    this.hudLevel = el('div');
    this.hudLevel.style.cssText = 'position:absolute;left:18px;bottom:130px;font-weight:700;font-size:13px;color:#aa88ff;letter-spacing:0.08em;';
    this.hudXpBar = this._makeBar('#aa88ff', 6);
    this.hudLevel.appendChild(this.hudXpBar.wrap);
    h.appendChild(this.hudLevel);

    // FPS (Feature #89)
    this.hudFps = el('div', '', '');
    this.hudFps.style.cssText = `
      position:absolute;right:12px;top:12px;font-family:monospace;font-size:12px;
      color:#6f6;display:none;text-shadow:0 1px 2px #000;
    `;
    h.appendChild(this.hudFps);

    // minimap container (Feature #38)
    this.hudMinimap = el('canvas');
    this.hudMinimap.width = 160;
    this.hudMinimap.height = 160;
    this.hudMinimap.style.cssText = `
      position:absolute;left:18px;top:180px;border:2px solid #334;border-radius:8px;
      background:rgba(5,8,14,0.85);box-shadow:0 0 16px #0008;
    `;
    h.appendChild(this.hudMinimap);
    this.mmCtx = this.hudMinimap.getContext('2d');

    // wave banner
    this.hudWaveBanner = el('div');
    this.hudWaveBanner.style.cssText = `
      position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);
      font-weight:900;font-size:48px;letter-spacing:0.2em;color:#ff4466;
      text-shadow:0 0 32px #ff4466aa;opacity:0;transition:opacity .4s;
      pointer-events:none;white-space:nowrap;
    `;
    h.appendChild(this.hudWaveBanner);

    // damage numbers layer (Feature #28) container
    this.hudDmgLayer = el('div');
    this.hudDmgLayer.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    h.appendChild(this.hudDmgLayer);

    // enemy count / progress bar bottom center
    this.hudWaveProgress = el('div');
    this.hudWaveProgress.style.cssText = 'position:absolute;left:50%;bottom:56px;transform:translateX(-50%);width:240px;';
    const wp = this._makeBar('#ff4466', 6);
    this.hudWaveProgress.appendChild(wp.wrap);
    this._wpBar = wp;
    h.appendChild(this.hudWaveProgress);
  }

  _makeBar(color, height) {
    const wrap = el('div');
    wrap.style.cssText = `background:rgba(0,0,0,0.55);border:1px solid #223;height:${height}px;border-radius:${height / 2}px;margin-top:4px;overflow:hidden;`;
    const fill = el('div');
    fill.style.cssText = `background:${color};height:100%;width:100%;border-radius:${height / 2}px;transition:width .15s;box-shadow:0 0 8px ${color}66;`;
    wrap.appendChild(fill);
    return { wrap, fill, set: (frac) => { fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`; } };
  }

  showHud(on) {
    this.hud.style.display = on ? 'block' : 'none';
  }

  // ---------- HUD update ----------
  updateHud(data) {
    const s = this.session;
    // wave / score
    this.hudWave.textContent = `${this.tr('wave')} ${data.wave}`;
    this.hudScore.textContent = String(data.score).padStart(6, '0');
    this.hudCombo.textContent = data.combo > 1 ? `x${data.combo} COMBO` : '';
    this.hudEnemies.textContent = data.enemies > 0 ? `${this.tr('enemies')}: ${data.enemies}` : '';

    // compass
    const dirs = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
    const idx = Math.round(((-data.yaw * 180 / Math.PI) % 360 + 360) % 360 / 45) % 8;
    this.hudCompass.textContent = dirs[idx];

    // hp
    this.hudHpText.textContent = String(Math.ceil(data.hp));
    this.hudHpText.style.color = data.hp < 30 ? '#ff4455' : '#fff';
    this.hudHpBar.set(data.hp / data.maxHp);
    this.hudArmorBar.set(data.armor / data.maxArmor);
    this.hudArmorBar.wrap.style.display = data.armor > 0 ? 'block' : 'none';
    this.hudStaminaBar.set(data.stamina / data.maxStamina);
    this.hudStaminaBar.wrap.style.display = data.stamina < 99.5 ? 'block' : 'none';

    // ammo
    if (data.weapon) {
      this.hudWeaponName.textContent = data.weapon.name + (data.weapon.skin !== 'classic' ? ` · ${SKINS[data.weapon.skin]?.name || ''}` : '');
      this.hudAmmo.textContent = data.weapon.reloading
        ? '…'
        : `${data.weapon.ammo} / ${data.weapon.reserve}`;
      this.hudAmmo.style.color = data.weapon.ammo === 0 ? '#ff4455' : '#fff';
      this.hudGrenades.textContent = `💣 ${data.weapon.grenades}`;
    }

    // powerups
    this.hudPowerups.innerHTML = '';
    for (const p of data.powerups || []) {
      const icon = { dbl_damage: '💥', speed: '⚡', armor: '🛡️', infinite: '🔁', regen: '❤️', slowmo: '⏱️' }[p.id] || '✨';
      const e = el('div', '', `${icon} ${Math.ceil(p.t)}с`);
      e.style.cssText = 'background:rgba(0,0,0,0.6);border:1px solid #445;color:#dde;padding:3px 8px;border-radius:4px;font-size:12px;font-weight:700;';
      this.hudPowerups.appendChild(e);
    }

    // killstreaks
    this.hudStreaks.innerHTML = '';
    for (const k of data.streaks || []) {
      const e = el('div', '', `${k.icon} ${k.name} ${Math.ceil(k.t)}с`);
      e.style.cssText = 'background:rgba(20,10,0,0.7);border:1px solid #f80;color:#fc6;padding:3px 8px;border-radius:4px;font-size:12px;font-weight:700;';
      this.hudStreaks.appendChild(e);
    }

    // ready streaks (unlocked but not activated)
    for (const k of data.readyStreaks || []) {
      const e = el('div', '', `${k.icon} ${k.name} [${k.key || '5'}]`);
      e.style.cssText = 'background:rgba(0,15,10,0.7);border:1px solid #0f8;color:#6f8;padding:3px 8px;border-radius:4px;font-size:12px;font-weight:700;';
      this.hudStreaks.appendChild(e);
    }

    // level
    this.hudLevel.childNodes[0]?.remove?.();
    const label = el('div', '', `${this.tr('level')} ${data.level} · ${data.xp}/${data.xpNext} XP`);
    label.style.cssText = 'font-weight:700;font-size:13px;color:#aa88ff;letter-spacing:0.08em;margin-bottom:2px;';
    this.hudLevel.insertBefore(label, this.hudLevel.firstChild);
    this.hudXpBar.set(data.xp / Math.max(1, data.xpNext));

    // fps
    if (data.showFps) {
      this.hudFps.style.display = 'block';
      this.hudFps.textContent = data.fpsText || '';
    } else {
      this.hudFps.style.display = 'none';
    }

    // minimap visibility
    this.hudMinimap.style.display = data.showMinimap ? 'block' : 'none';

    // wave progress
    this._wpBar.set(data.waveProgress || 0);
    this.hudWaveProgress.style.display = data.enemies > 0 || data.spawning ? 'block' : 'none';

    // vignette
    this.setDamageVignette(data.hp / data.maxHp, data.hurtFlash || 0);

    // scope
    this.setScopeOverlay(data.scoped, data.adsZoom);
    this.xhLayer.style.opacity = data.scoped ? '0' : '1';
    if (data.scoped) this.xhLayer.style.opacity = '1'; // keep hitmarker
    // hide crosshair canvas when scoped
    this.xhCanvas.style.opacity = data.scoped ? '0' : '1';
  }

  // ---------- minimap (Feature #38) ----------
  drawMinimap(world, player, enemies, pickups) {
    const g = this.mmCtx;
    const W = 160, H = 160;
    const B = world.bounds;
    const scale = (W / 2 - 8) / B;

    g.clearRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);

    // rotate so player faces up
    g.rotate(player.yaw + Math.PI);

    // map bounds
    g.strokeStyle = '#446';
    g.lineWidth = 2;
    g.strokeRect(-B * scale, -B * scale, B * 2 * scale, B * 2 * scale);

    // colliders as dark rects
    g.fillStyle = 'rgba(80,90,110,0.7)';
    for (const c of world.boxColliders) {
      const x = c.min.x * scale;
      const z = c.min.z * scale;
      const w = (c.max.x - c.min.x) * scale;
      const h = (c.max.z - c.min.z) * scale;
      if (w > 1 && h > 1) g.fillRect(x, z, w, h);
    }

    // pickups
    for (const p of pickups || []) {
      g.fillStyle = p.type === 'medkit' ? '#4f8' : p.type === 'ammo' ? '#fc4' : '#8af';
      g.beginPath();
      g.arc(p.pos.x * scale, p.pos.z * scale, 2.5, 0, Math.PI * 2);
      g.fill();
    }

    // enemies (Feature #47 radar shows all)
    for (const e of enemies) {
      if (!e.alive) continue;
      g.fillStyle = e.isBoss ? '#f26' : e.elite ? '#fa0' : '#f44';
      const ex = e.pos.x * scale;
      const ez = e.pos.z * scale;
      g.beginPath();
      g.arc(ex, ez, e.isBoss ? 5 : 3, 0, Math.PI * 2);
      g.fill();
    }

    g.restore();

    // player arrow (always center, pointing up)
    g.save();
    g.translate(W / 2, H / 2);
    g.fillStyle = '#0f8';
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 5);
    g.lineTo(0, 2);
    g.lineTo(-5, 5);
    g.closePath();
    g.fill();
    g.restore();

    // N marker
    g.fillStyle = '#889';
    g.font = 'bold 10px monospace';
    g.fillText('N', W / 2 - 3, 12);
  }

  // ---------- killfeed ----------
  pushKillfeed(killer, victim, { headshot = false, weapon = '' } = {}) {
    if (!this.session.settings?.showKillfeed) return;
    const e = el('div');
    e.innerHTML = `<b style="color:#6f6">${killer}</b> <span style="color:#889">${weapon}</span> ${headshot ? '🎯' : '→'} <b style="color:#f66">${victim}</b>`;
    e.style.cssText = `
      background:rgba(0,0,0,0.65);border-right:3px solid ${headshot ? '#fd4' : '#f44'};
      color:#dde;padding:4px 10px;font-size:13px;border-radius:3px;
      animation:slideIn .2s ease;max-width:100%;
    `;
    this.hudKillfeed.appendChild(e);
    while (this.hudKillfeed.children.length > 6) this.hudKillfeed.firstChild.remove();
    setTimeout(() => {
      e.style.transition = 'opacity .4s';
      e.style.opacity = '0';
      setTimeout(() => e.remove(), 400);
    }, 3500);
  }

  // ---------- multikill banner (Feature #31) ----------
  showMultikill(n) {
    const labels = {
      2: 'DOUBLE KILL!',
      3: 'TRIPLE KILL!',
      4: 'QUAD KILL!',
      5: 'PENTA KILL!',
    };
    const label = labels[n] || (n >= 6 ? `${n}x KILLING SPREE!` : null);
    if (!label) return;
    this.hudMultikill.textContent = label;
    this.hudMultikill.style.opacity = '1';
    this.hudMultikill.style.transform = 'translate(-50%,-50%) scale(1.15)';
    clearTimeout(this._mkT);
    this._mkT = setTimeout(() => {
      this.hudMultikill.style.opacity = '0';
      this.hudMultikill.style.transform = 'translate(-50%,-50%) scale(1)';
    }, 900);
    // flash color by size
    const colors = { 2: '#ffdd33', 3: '#ff8833', 4: '#ff3355', 5: '#aa66ff' };
    this.hudMultikill.style.color = colors[Math.min(n, 5)] || '#ff3355';
  }

  showWaveBanner(text, color = '#ff4466') {
    this.hudWaveBanner.textContent = text;
    this.hudWaveBanner.style.color = color;
    this.hudWaveBanner.style.opacity = '1';
    clearTimeout(this._wbT);
    this._wbT = setTimeout(() => {
      this.hudWaveBanner.style.opacity = '0';
    }, 1800);
  }

  showHint(text, ttl = 2) {
    this.hudHint.textContent = text;
    this.hudHint.style.opacity = '1';
    clearTimeout(this._hintT);
    this._hintT = setTimeout(() => {
      this.hudHint.style.opacity = '0';
    }, ttl * 1000);
  }

  // ---------- damage numbers (Feature #28) ----------
  spawnDamageNumber(screenX, screenY, amount, opts = {}) {
    if (!this.session.settings?.showDamageNumbers) return;
    const e = el('div', '', opts.heal ? `+${Math.round(amount)}` : `${Math.round(amount)}`);
    e.style.cssText = `
      position:absolute;left:${screenX + (Math.random() - 0.5) * 30}px;
      top:${screenY + (Math.random() - 0.5) * 12}px;
      font-weight:900;font-family:monospace;pointer-events:none;z-index:18;
      color:${opts.headshot ? '#ffdd33' : opts.heal ? '#4f8' : '#fff'};
      font-size:${opts.headshot ? 24 : 17}px;
      text-shadow:0 1px 3px #000, 0 0 8px ${opts.headshot ? '#ffdd3366' : '#00000088'};
      transform:translate(-50%,-50%);
    `;
    this.hudDmgLayer.appendChild(e);
    let life = 0.8;
    let vy = -50;
    let y = parseFloat(e.style.top);
    let x = parseFloat(e.style.left);
    const step = (dt) => {
      life -= dt;
      vy += 80 * dt;
      y += vy * dt;
      x += 8 * dt;
      e.style.top = y + 'px';
      e.style.left = x + 'px';
      e.style.opacity = String(Math.max(0, Math.min(1, life * 2.5)));
      if (life <= 0) e.remove();
      else requestAnimationFrame(() => {}); // simple: use interval below
    };
    // drive with interval for simplicity
    const iv = setInterval(() => {
      step(0.016);
      if (life <= 0) clearInterval(iv);
    }, 16);
  }

  // =========================================================
  // SCREENS
  // =========================================================
  showScreen(name) {
    for (const [k, s] of Object.entries(this.screens)) {
      s.style.display = k === name ? 'flex' : 'none';
    }
    // hide legacy v1 HTML screens every time
    for (const id of ['screen-loading', 'screen-menu', 'screen-pause', 'screen-over']) {
      const leg = document.getElementById(id);
      if (leg) { leg.style.display = 'none'; leg.classList.add('hidden'); }
    }
    const legacyHud = document.getElementById('hud');
    if (legacyHud && name !== 'legacy-hud') legacyHud.style.display = 'none';
    this.activeScreen = name;
    // hide hud except when playing
    if (name !== 'playing') this.showHud(false);
    // crosshair only in game
    const inGame = name === 'playing';
    this.xhLayer.style.display = inGame ? 'block' : 'none';
  }

  _screenBase(name, bg = 'rgba(4,6,10,0.94)') {
    const s = el('div', `screen screen-${name}`);
    s.style.cssText = `
      position:fixed;inset:0;display:none;flex-direction:column;
      align-items:center;justify-content:center;z-index:60;
      background:${bg};color:#dde;font-family:'Segoe UI',Arial,sans-serif;
      gap:14px;padding:30px;overflow:auto;
    `;
    this.root.appendChild(s);
    this.screens[name] = s;
    return s;
  }

  _title(parent, text, sub = '') {
    const h = el('h1', '', text);
    h.style.cssText = `
      font-size:52px;font-weight:900;letter-spacing:0.18em;margin:0;
      background:linear-gradient(180deg,#fff,#88aaff);
      -webkit-background-clip:text;background-clip:text;color:transparent;
      text-shadow:0 0 40px #4488ff33;
    `;
    parent.appendChild(h);
    if (sub) {
      const p = el('div', '', sub);
      p.style.cssText = 'color:#667;letter-spacing:0.3em;font-size:13px;margin-top:-8px;';
      parent.appendChild(p);
    }
    return h;
  }

  _menuButton(parent, label, onClick, primary = false) {
    const b = btn(label, 'menu-btn', onClick);
    b.style.cssText = `
      min-width:280px;padding:14px 28px;font-size:17px;font-weight:800;
      letter-spacing:0.14em;cursor:pointer;border-radius:6px;
      border:${primary ? '2px solid #4488ff' : '1px solid #334'};
      background:${primary ? 'linear-gradient(180deg,#2244aa,#112266)' : 'rgba(20,26,36,0.9)'};
      color:${primary ? '#fff' : '#bbc'};
      transition:all .15s;text-transform:uppercase;
    `;
    b.addEventListener('mouseenter', () => {
      b.style.transform = 'translateX(6px)';
      b.style.borderColor = '#66aaff';
      b.style.color = '#fff';
    });
    b.addEventListener('mouseleave', () => {
      b.style.transform = '';
      b.style.borderColor = primary ? '#4488ff' : '#334';
      b.style.color = primary ? '#fff' : '#bbc';
    });
    parent.appendChild(b);
    return b;
  }

  // ---------- MAIN MENU (Features #2, #100) ----------
  _buildMenu() {
    const s = this._screenBase('menu');
    this._title(s, 'ARENA STRIKE', `v2.0 · 100 FEATURES · ${FEATURES.length} SYSTEMS`);

    // map select (Feature #2)
    const mapRow = el('div');
    mapRow.style.cssText = 'display:flex;gap:10px;margin:8px 0;flex-wrap:wrap;justify-content:center;';
    this.mapCards = {};
    for (const m of Object.values(MAPS)) {
      const card = el('div');
      card.style.cssText = `
        padding:12px 18px;border:2px solid #334;border-radius:8px;cursor:pointer;
        background:rgba(15,20,30,0.9);min-width:200px;text-align:center;transition:all .15s;
      `;
      const nm = el('div', '', m.name);
      nm.style.cssText = 'font-weight:800;font-size:15px;letter-spacing:0.06em;color:#ccd;';
      const ds = el('div', '', m.desc);
      ds.style.cssText = 'font-size:11px;color:#667;margin-top:4px;';
      card.append(nm, ds);
      card.addEventListener('click', () => {
        this.selectedMap = m.id;
        this._refreshMapCards();
      });
      this.mapCards[m.id] = card;
      mapRow.appendChild(card);
    }
    s.appendChild(mapRow);
    this.selectedMap = 'arena';

    // difficulty (Feature #84)
    const diffRow = el('div');
    diffRow.style.cssText = 'display:flex;gap:8px;margin:4px 0;flex-wrap:wrap;justify-content:center;';
    this.diffCards = {};
    for (const d of Object.values(DIFFICULTIES)) {
      const card = el('div', '', d.name);
      card.style.cssText = `
        padding:8px 16px;border:1px solid #334;border-radius:6px;cursor:pointer;
        font-size:13px;font-weight:700;background:rgba(15,20,30,0.9);transition:all .15s;
      `;
      card.addEventListener('click', () => {
        this.selectedDiff = d.id;
        this._refreshDiffCards();
      });
      this.diffCards[d.id] = card;
      diffRow.appendChild(card);
    }
    s.appendChild(diffRow);
    this.selectedDiff = 'normal';

    this._menuButton(s, this.tr('play'), () => {
      this.cb.startRun(this.selectedMap, this.selectedDiff);
    }, true);

    const row = el('div');
    row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center;';
    this._menuButton(row, this.tr('settings'), () => this.showScreen('settings'));
    this._menuButton(row, this.tr('codex'), () => this.showScreen('codex'));
    this._menuButton(row, this.tr('scores'), () => this.showScreen('scores'));
    this._menuButton(row, 'FEATURES (100)', () => this.showScreen('features'));
    s.appendChild(row);

    // credits link (Feature #99)
    const cred = btn(this.tr('credits'), '', () => this.showScreen('credits'));
    cred.style.cssText = 'background:none;border:none;color:#556;cursor:pointer;font-size:13px;letter-spacing:0.1em;margin-top:8px;';
    s.appendChild(cred);

    // lang toggle (Feature #100)
    const lang = btn(this.lang === 'ru' ? 'EN' : 'RU', '', () => {
      this.lang = this.lang === 'ru' ? 'en' : 'ru';
      this.session.settings.language = this.lang;
      this.cb.saveSettings?.();
      this._rebuildLabels();
    });
    lang.style.cssText = 'position:fixed;top:16px;right:16px;background:#152;border:1px solid #345;color:#8ab;padding:6px 12px;border-radius:4px;cursor:pointer;font-weight:700;z-index:70;';
    s.appendChild(lang);

    this._refreshMapCards();
    this._refreshDiffCards();
  }

  _refreshMapCards() {
    for (const [id, card] of Object.entries(this.mapCards)) {
      const on = id === this.selectedMap;
      card.style.borderColor = on ? '#4488ff' : '#334';
      card.style.boxShadow = on ? '0 0 16px #4488ff44' : 'none';
      card.style.background = on ? 'rgba(25,35,60,0.95)' : 'rgba(15,20,30,0.9)';
    }
  }

  _refreshDiffCards() {
    for (const [id, card] of Object.entries(this.diffCards)) {
      const on = id === this.selectedDiff;
      card.style.borderColor = on ? '#ff8844' : '#334';
      card.style.color = on ? '#fff' : '#99a';
      card.style.background = on ? 'rgba(60,30,10,0.9)' : 'rgba(15,20,30,0.9)';
    }
  }

  _rebuildLabels() {
    // simple approach: reload label texts on visible screen
    // (full i18n re-render would rebuild DOM; here we update key nodes)
    const scr = this.activeScreen;
    if (scr === 'menu') {
      // rebuild menu screen only
      const old = this.screens.menu;
      old.remove();
      delete this.screens.menu;
      this._buildMenu();
      this.showScreen('menu');
    } else if (scr === 'settings') {
      const old = this.screens.settings;
      old.remove();
      delete this.screens.settings;
      this._buildSettings();
      this.showScreen('settings');
    }
  }

  // ---------- PAUSE (Feature #74) ----------
  _buildPause() {
    const s = this._screenBase('pause', 'rgba(4,6,10,0.85)');
    this._title(s, 'ПАУЗА');
    this._menuButton(s, this.tr('resume'), () => this.cb.resume(), true);
    this._menuButton(s, this.tr('restart'), () => this.cb.restart());
    this._menuButton(s, this.tr('settings'), () => this.showScreen('settings'));
    this._menuButton(s, this.tr('menu'), () => this.cb.toMenu());
  }

  // ---------- SETTINGS (Features #67-73, #90-91) ----------
  _buildSettings() {
    const s = this._screenBase('settings');
    this._title(s, this.tr('settings'));

    const form = el('div');
    form.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:min(480px,92vw);';

    const st = this.session.settings;
    this.settingInputs = {};

    const addSlider = (key, label, min, max, step, fmt = (v) => v) => {
      const row = el('div');
      row.style.cssText = 'display:flex;align-items:center;gap:12px;';
      const lab = el('label', '', label);
      lab.style.cssText = 'width:180px;font-size:14px;color:#aab;';
      const input = el('input');
      input.type = 'range';
      input.min = min; input.max = max; input.step = step;
      input.value = st[key];
      input.style.cssText = 'flex:1;accent-color:#4488ff;';
      const val = el('span', '', fmt(st[key]));
      val.style.cssText = 'width:56px;text-align:right;font-family:monospace;color:#dde;font-size:13px;';
      input.addEventListener('input', () => {
        st[key] = parseFloat(input.value);
        val.textContent = fmt(st[key]);
        this.cb.applySettings?.(st);
        this.cb.saveSettings?.();
      });
      row.append(lab, input, val);
      form.appendChild(row);
      this.settingInputs[key] = { input, val };
    };

    const addToggle = (key, label) => {
      const row = el('div');
      row.style.cssText = 'display:flex;align-items:center;gap:12px;justify-content:space-between;';
      const lab = el('label', '', label);
      lab.style.cssText = 'font-size:14px;color:#aab;';
      const input = el('input');
      input.type = 'checkbox';
      input.checked = !!st[key];
      input.style.cssText = 'width:20px;height:20px;accent-color:#4488ff;';
      input.addEventListener('change', () => {
        st[key] = input.checked;
        this.cb.applySettings?.(st);
        this.cb.saveSettings?.();
      });
      row.append(lab, input);
      form.appendChild(row);
    };

    const addSelect = (key, label, options) => {
      const row = el('div');
      row.style.cssText = 'display:flex;align-items:center;gap:12px;';
      const lab = el('label', '', label);
      lab.style.cssText = 'width:180px;font-size:14px;color:#aab;';
      const sel = el('select');
      sel.style.cssText = 'flex:1;padding:8px;background:#152;border:1px solid #345;color:#dde;border-radius:4px;';
      for (const o of options) {
        const opt = el('option', '', o.label);
        opt.value = o.value;
        if (st[key] === o.value) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        st[key] = sel.value;
        if (key === 'language') { this.lang = sel.value; }
        if (key === 'crosshairStyle' || key === 'crosshairColor') {
          this.setCrosshair(st.crosshairStyle, st.crosshairColor, st.crosshairSize);
        }
        this.cb.applySettings?.(st);
        this.cb.saveSettings?.();
      });
      row.append(lab, sel);
      form.appendChild(row);
    };

    addSlider('sensitivity', this.tr('sensitivity'), 0.2, 3, 0.05, (v) => (+v).toFixed(2));
    addSlider('fov', this.tr('fov'), 60, 110, 1, (v) => `${v}°`);
    addToggle('invertY', 'Инверсия Y');
    addSlider('masterVolume', 'Громкость (общая)', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
    addSlider('musicVolume', 'Музыка', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
    addSlider('sfxVolume', 'Эффекты', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
    addSelect('quality', this.tr('quality'), [
      { value: 'low', label: 'Низкое' },
      { value: 'medium', label: 'Среднее' },
      { value: 'high', label: 'Высокое' },
      { value: 'ultra', label: 'Ультра' },
    ]);
    addSlider('resolutionScale', 'Масштаб разрешения', 0.5, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
    addToggle('shadows', 'Тени');
    addToggle('showFps', this.tr('showFps') || 'FPS-счётчик');
    addToggle('showDamageNumbers', 'Цифры урона');
    addToggle('showMinimap', 'Миникарта');
    addToggle('showKillfeed', 'Лента убийств');
    addToggle('aimAssistToggle', 'Аим-ассист');
    addSlider('aimAssist', 'Сила аим-ассиста', 0, 1, 0.1, (v) => `${Math.round(v * 100)}%`);
    addSelect('crosshairStyle', this.tr('crosshair'), CROSSHAIR_STYLES.map((s2) => ({ value: s2, label: s2 })));
    addSelect('crosshairColor', 'Цвет прицела', CROSSHAIR_COLORS.map((c) => ({ value: c, label: c })));
    addSlider('crosshairSize', 'Размер прицела', 0.5, 2, 0.1, (v) => `${(+v).toFixed(1)}x`);
    addSelect('language', this.tr('language'), [
      { value: 'ru', label: 'Русский' },
      { value: 'en', label: 'English' },
    ]);

    s.appendChild(form);

    this._menuButton(s, '← ' + this.tr('menu'), () => this.showScreen(this._settingsReturn || 'menu'));
  }

  openSettings(from = 'menu') {
    this._settingsReturn = from;
    this.showScreen('settings');
  }

  // ---------- CODEX (Feature #88) ----------
  _buildCodex() {
    const s = this._screenBase('codex');
    this._title(s, this.tr('codex'));

    const tabs = el('div');
    tabs.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;';
    const content = el('div');
    content.style.cssText = `
      width:min(720px,94vw);max-height:55vh;overflow:auto;
      background:rgba(10,14,22,0.9);border:1px solid #234;border-radius:8px;
      padding:16px;font-size:14px;line-height:1.55;
    `;

    const sections = {
      weapons: () => Object.values(WEAPONS).map((w) => `
        <div style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #223;">
          <b style="color:#8af;font-size:16px;">${w.name}</b>
          <span style="color:#556;font-size:12px;"> [${w.category}] ${w.slot}</span><br/>
          <span style="color:#aab;">Урон: ${w.damage}${w.pellets > 1 ? `×${w.pellets}` : ''} ·
          ХС: x${w.headshotMult} · RPM: ${w.rpm} · Маг: ${w.mag} ·
          Дальность: ${w.range}м · ADS: x${w.adsZoom}</span><br/>
          <span style="color:#667;">Доступно с уровня ${w.unlockLevel}${w.scoreCost ? ` · ${w.scoreCost} очков` : ''}</span>
          ${w.splash ? `<br/><span style="color:#f86;">Взрыв: ${w.splash} урона, радиус ${w.splashRadius}м</span>` : ''}
        </div>`).join(''),
      enemies: () => Object.values(ENEMY_TYPES).map((e) => `
        <div style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #223;">
          <b style="color:${e.boss ? '#f26' : '#fa6'};font-size:15px;">${e.name}</b>
          ${e.boss ? ' 👑 БОСС' : ''}${e.ranged ? ' 🎯' : ''}${e.flying ? ' 🛸' : ''}<br/>
          <span style="color:#aab;">HP: ${e.hp} · Скорость: ${e.speed} · Урон: ${e.damage} ·
          Очки: ${e.score} · Волна: ${e.minWave}+</span><br/>
          <span style="color:#667;">${e.suicide ? 'Взрывается при контакте! ' : ''}${e.support ? 'Лечит союзников. ' : ''}${e.boss ? 'Босс-волна. ' : ''}</span>
        </div>`).join(''),
      perks: () => PERKS.map((p) => `
        <div style="margin-bottom:8px;">
          <b style="color:#c9f;">${p.name}</b>
          <span style="color:#666;font-size:12px;"> [tier ${p.tier}]</span> —
          <span style="color:#aab;">${p.desc}</span>
          <span style="color:#fc6;"> ${p.price} очков</span>
        </div>`).join(''),
      achievements: () => ACHIEVEMENTS.map((a) => {
        const un = this.session.achievements.unlocked.has(a.id);
        return `
        <div style="margin-bottom:8px;opacity:${un ? 1 : 0.45};">
          <b style="color:${un ? '#fd4' : '#888'};">${a.icon} ${a.name}</b> —
          <span style="color:#aab;">${a.desc}</span>
          ${un ? '<span style="color:#4f8;"> ✓</span>' : ''}
        </div>`;
      }).join(''),
      streaks: () => KILLSTREAKS.map((k) => `
        <div style="margin-bottom:8px;">
          <b style="color:#f80;">${k.icon} ${k.name}</b> — ${k.at} убийств подряд<br/>
          <span style="color:#aab;">${k.desc}</span>
        </div>`).join(''),
      attachments: () => Object.values(ATTACHMENTS).map((a) => `
        <div style="margin-bottom:8px;">
          <b style="color:#8cf;">${a.name}</b> <span style="color:#556;">[${a.slot}]</span><br/>
          <span style="color:#aab;">${a.desc}</span> <span style="color:#fc6;">${a.price}</span>
        </div>`).join(''),
      features: () => FEATURES.map((f) => `
        <div style="margin-bottom:4px;font-size:13px;">
          <b style="color:#6a8;">#${f.id}</b>
          <span style="color:#ccd;">${f.name}</span>
          <span style="color:#445;font-size:11px;">${f.module}</span>
        </div>`).join(''),
    };

    const render = (key) => {
      content.innerHTML = `<div style="color:#dde;">${sections[key]()}</div>`;
      for (const [k, b] of Object.entries(tabBtns)) {
        b.style.borderColor = k === key ? '#4488ff' : '#334';
        b.style.color = k === key ? '#fff' : '#889';
      }
    };

    const tabBtns = {};
    const tabDefs = [
      ['weapons', 'Оружие'], ['enemies', 'Враги'], ['perks', 'Перки'],
      ['achievements', 'Ачивки'], ['streaks', 'Килстрики'], ['attachments', 'Апгрейды'],
      ['features', '100 фич'],
    ];
    for (const [key, label] of tabDefs) {
      const b = btn(label, '', () => render(key));
      b.style.cssText = 'padding:8px 14px;background:#152;border:1px solid #334;color:#889;border-radius:4px;cursor:pointer;font-weight:700;font-size:13px;';
      tabBtns[key] = b;
      tabs.appendChild(b);
    }

    s.append(tabs, content);
    this._menuButton(s, '← ' + this.tr('menu'), () => this.showScreen('menu'));
    render('weapons');
  }

  // ---------- SCORES (Feature #37) ----------
  _buildScores() {
    const s = this._screenBase('scores');
    this._title(s, this.tr('scores'));
    const list = el('div');
    list.id = 'scores-list';
    list.style.cssText = `
      width:min(520px,94vw);background:rgba(10,14,22,0.9);border:1px solid #234;
      border-radius:8px;padding:16px;font-family:monospace;font-size:14px;
    `;
    s.appendChild(list);
    this._menuButton(s, '← ' + this.tr('menu'), () => this.showScreen('menu'));
    this.scoresList = list;
  }

  refreshScores(highscores) {
    if (!this.scoresList) return;
    if (!highscores.length) {
      this.scoresList.innerHTML = '<div style="color:#556;text-align:center;padding:20px;">Пока рекордов нет — сыграй партию!</div>';
      return;
    }
    this.scoresList.innerHTML = highscores.map((h, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
      const mapName = MAPS[h.map]?.name || h.map;
      const diffName = DIFFICULTIES[h.difficulty]?.name || h.difficulty;
      return `
        <div style="display:flex;justify-content:space-between;padding:6px 4px;border-bottom:1px solid #1a2233;${i === 0 ? 'color:#fd4;' : 'color:#ccd;'}">
          <span>${medal} <b>${h.score}</b></span>
          <span style="color:#889;">${mapName}</span>
          <span style="color:#667;">${diffName}</span>
          <span style="color:#667;">🌊${h.wave}</span>
          <span style="color:#667;">💀${h.kills}</span>
          <span style="color:#445;font-size:11px;">${(h.date || '').slice(0, 10)}</span>
        </div>`;
    }).join('');
  }

  // ---------- WAVE SHOP (Feature #83) ----------
  _buildShop() {
    const s = this._screenBase('shop', 'rgba(6,8,14,0.92)');
    this._title(s, 'МАГАЗИН ПЕРКОВ', 'ВЫБЕРИ ОДИН ПЕРК НА ВОЛНУ');
    this.shopScore = el('div', '', '');
    this.shopScore.style.cssText = 'font-weight:900;font-size:22px;color:#fc6;letter-spacing:0.1em;';
    s.appendChild(this.shopScore);

    this.shopCards = el('div');
    this.shopCards.style.cssText = 'display:flex;gap:14px;flex-wrap:wrap;justify-content:center;max-width:800px;';
    s.appendChild(this.shopCards);

    this.shopActions = el('div');
    this.shopActions.style.cssText = 'display:flex;gap:10px;';
    s.appendChild(this.shopActions);
  }

  openShop(offers, score, rerollCost, ownedCount) {
    this.showScreen('shop');
    this.shopScore.textContent = `СЧЁТ: ${score} · КУПЛЕНО: ${ownedCount}`;
    this.shopCards.innerHTML = '';
    for (const p of offers) {
      const card = el('div');
      card.style.cssText = `
        width:210px;padding:16px;border:2px solid ${score >= p.price ? '#4488ff' : '#333'};
        border-radius:8px;background:rgba(15,20,34,0.95);cursor:${score >= p.price ? 'pointer' : 'not-allowed'};
        opacity:${score >= p.price ? 1 : 0.5};transition:all .15s;text-align:center;
      `;
      const nm = el('div', '', p.name);
      nm.style.cssText = 'font-weight:900;font-size:17px;color:#c9f;margin-bottom:8px;';
      const ds = el('div', '', p.desc);
      ds.style.cssText = 'font-size:13px;color:#aab;margin-bottom:12px;min-height:40px;';
      const pr = el('div', '', `${p.price} очков`);
      pr.style.cssText = 'font-weight:800;color:#fc6;font-size:15px;';
      card.append(nm, ds, pr);
      if (score >= p.price) {
        card.addEventListener('click', () => this.cb.buyPerk?.(p.id));
        card.addEventListener('mouseenter', () => { card.style.transform = 'translateY(-4px)'; card.style.boxShadow = '0 8px 24px #4488ff33'; });
        card.addEventListener('mouseleave', () => { card.style.transform = ''; card.style.boxShadow = 'none'; });
      }
      this.shopCards.appendChild(card);
    }
    this.shopActions.innerHTML = '';
    const skip = btn('ПРОПУСТИТЬ (бонус +300)', '', () => this.cb.skipShop?.());
    skip.style.cssText = 'padding:12px 20px;background:#152;border:1px solid #445;color:#aab;border-radius:6px;cursor:pointer;font-weight:700;';
    const reroll = btn(`ОБНОВИТЬ (${rerollCost})`, '', () => this.cb.rerollShop?.());
    reroll.style.cssText = 'padding:12px 20px;background:#152;border:1px solid #445;color:#aab;border-radius:6px;cursor:pointer;font-weight:700;';
    reroll.disabled = score < rerollCost;
    const next = btn('В БОЙ →', '', () => this.cb.leaveShop?.());
    next.style.cssText = 'padding:12px 28px;background:linear-gradient(180deg,#2244aa,#112266);border:2px solid #4488ff;color:#fff;border-radius:6px;cursor:pointer;font-weight:800;letter-spacing:0.1em;';
    this.shopActions.append(skip, reroll, next);
  }

  // ---------- DEATH (Feature #98) ----------
  _buildDeath() {
    const s = this._screenBase('death');
    this.deathTitle = this._title(s, this.tr('dead'), '');
    this.deathStats = el('div');
    this.deathStats.style.cssText = `
      background:rgba(10,14,22,0.9);border:1px solid #322;border-radius:8px;
      padding:20px 32px;font-family:monospace;font-size:15px;line-height:1.9;
      color:#ccd;min-width:300px;
    `;
    s.appendChild(this.deathStats);
    this.deathAch = el('div');
    this.deathAch.style.cssText = 'display:flex;flex-direction:column;gap:6px;max-width:400px;';
    s.appendChild(this.deathAch);

    const row = el('div');
    row.style.cssText = 'display:flex;gap:10px;';
    this._menuButton(row, this.tr('restart'), () => this.cb.restart(), true);
    this._menuButton(row, this.tr('menu'), () => this.cb.toMenu());
    s.appendChild(row);
  }

  openDeath(result) {
    this.showScreen('death');
    const { entry, score, wave, progression, achievements } = result;
    this.deathStats.innerHTML = `
      <div><span style="color:#889;">СЧЁТ</span> — <b style="color:#fc6;font-size:22px;">${entry.score}</b></div>
      <div><span style="color:#889;">${this.tr('wave')}</span> — <b>${entry.wave}</b></div>
      <div><span style="color:#889;">${this.tr('kills')}</span> — <b>${entry.kills}</b></div>
      <div><span style="color:#889;">ХЕДШОТЫ</span> — <b>${entry.headshots}</b></div>
      <div><span style="color:#889;">МУЛЬТИ-КИЛЛ</span> — <b>x${score.bestMultikill}</b></div>
      <div><span style="color:#889;">КОМБО</span> — <b>x${score.bestCombo}</b></div>
      <div><span style="color:#889;">УРОВЕНЬ</span> — <b style="color:#aa88ff;">${progression.level}</b></div>
      <div><span style="color:#889;">УРОН</span> — <b>${Math.round(score.damageDealt)}</b></div>
      <div><span style="color:#889;">ПОЛУЧЕНО</span> — <b>${Math.round(score.damageTaken)}</b></div>
      <div><span style="color:#889;">ДИСТАНЦИЯ</span> — <b>${Math.round(result.distance || 0)} м</b></div>
      <div style="margin-top:8px;color:${result.isNewBest ? '#fd4' : '#556'};font-weight:800;">
        ${result.isNewBest ? '★ НОВЫЙ РЕКОРД!' : `Рекорд: ${result.bestScore || 0}`}
      </div>
    `;
    this.deathAch.innerHTML = '';
    for (const a of result.newAchievements || []) {
      const e = el('div', '', `${a.icon} ${a.name} — ${a.desc}`);
      e.style.cssText = 'background:rgba(40,32,8,0.9);border:1px solid #fd4;color:#fd4;padding:6px 12px;border-radius:4px;font-size:13px;font-weight:700;';
      this.deathAch.appendChild(e);
    }
  }

  // ---------- TUTORIAL (Feature #97) ----------
  _buildTutorial() {
    const s = this._screenBase('tutorial', 'rgba(4,6,10,0.88)');
    this._title(s, 'КАК ИГРАТЬ');
    const tips = [
      ' WASD — движение · Мышь — камера',
      ' ЛКМ — огонь · ПКМ — прицел (ADS)',
      ' Shift — спринт (есть стамина) · Ctrl — присед',
      ' Space — прыжок (можно дважды!) · Q — рывок',
      ' R — перезарядка · 1/2 — оружие · F — нож',
      ' G — граната · Tab — пауза · M — карта',
      ' Убивай подряд — комбо и килстрики!',
      ' Подбирай аптечки, патроны и бонусы',
      ' Между волнами покупай перки',
    ];
    const list = el('div');
    list.style.cssText = 'max-width:520px;font-size:15px;line-height:2;color:#bbc;';
    list.innerHTML = tips.map((x) => `<div>${x}</div>`).join('');
    s.appendChild(list);
    this._menuButton(s, 'ПОНЯЛ, В БОЙ!', () => {
      this.session.tutorialShown = true;
      this.cb.finishTutorial?.();
    }, true);
  }

  // ---------- CREDITS (Feature #99) ----------
  _buildCredits() {
    const s = this._screenBase('credits');
    this._title(s, 'CREDITS');
    const body = el('div');
    body.style.cssText = 'max-width:560px;font-size:13px;line-height:1.8;color:#aab;overflow:auto;max-height:60vh;text-align:center;';
    body.innerHTML = `
      <div style="font-size:18px;font-weight:800;color:#dde;margin-bottom:12px;">ARENA STRIKE v2.0</div>
      <div>100 фич · 20 000+ строк · процедурный звук · скачанная карта</div>
      <div style="margin-top:14px;color:#8af;font-weight:700;">КАРТА</div>
      <div>dungeon_warkarma.glb — three.js examples (MIT)</div>
      <div style="margin-top:10px;color:#8af;font-weight:700;">МОДЕЛИ</div>
      <div>FPS Character Animation Pack — Sketchfab (CC-BY)</div>
      <div style="font-size:11px;color:#667;">DuqueCD7, Andrei Milin, WillyG99, Martin Trafas,</div>
      <div style="font-size:11px;color:#667;">SpatialNeglect, JonnyMANSON, lil_bentley, tediuminteractive,</div>
      <div style="font-size:11px;color:#667;">Firewarden, RedRogueXIII, davidthe19th, valterjherson1, Steven Janes</div>
      <div style="margin-top:10px;color:#8af;font-weight:700;">ДВИЖОК</div>
      <div>three.js r170 (MIT) · WebAudio API · esbuild</div>
      <div style="margin-top:14px;color:#667;">Создано в Arena.ai · 2026</div>
    `;
    s.appendChild(body);
    this._menuButton(s, '← НАЗАД', () => this.showScreen('menu'));
  }

  // ---------- FEATURES screen (100 list) ----------
  // built lazily via codex tab; extra standalone screen:
  // (reuses codex 'features' tab — but we add shortcut screen)
  // ---------- LOADING ----------
  _buildLoading() {
    const s = this._screenBase('loading', 'rgba(4,6,10,0.96)');
    this.loadingTitle = el('div', '', 'ЗАГРУЗКА…');
    this.loadingTitle.style.cssText = 'font-weight:900;font-size:28px;letter-spacing:0.2em;color:#8af;';
    this.loadingBar = el('div');
    this.loadingBar.style.cssText = 'width:320px;height:8px;background:#123;border-radius:4px;overflow:hidden;';
    const fill = el('div');
    fill.style.cssText = 'height:100%;width:10%;background:linear-gradient(90deg,#4488ff,#66ffcc);transition:width .3s;border-radius:4px;';
    this.loadingBar.appendChild(fill);
    this.loadingFill = fill;
    this.loadingHint = el('div', '', '');
    this.loadingHint.style.cssText = 'color:#667;font-size:13px;letter-spacing:0.1em;';
    s.append(this.loadingTitle, this.loadingBar, this.loadingHint);
  }

  showLoading(title, hint = '') {
    this.showScreen('loading');
    this.loadingTitle.textContent = title || 'ЗАГРУЗКА…';
    this.loadingHint.textContent = hint;
    this.loadingFill.style.width = '10%';
  }

  setLoadingProgress(frac, hint) {
    this.loadingFill.style.width = `${Math.round(Math.max(0.05, Math.min(1, frac)) * 100)}%`;
    if (hint) this.loadingHint.textContent = hint;
  }

  // ---------- FEATURES standalone via codex ----------
  // (handled in codex)

  // ---------- per-frame UI tick ----------
  tick(dt) {
    // hitmarker decay
    if (this._hitT > 0) {
      this._hitT -= dt;
      if (this._hitT <= 0) this.hitmarker.style.opacity = '0';
    }
  }

  // hint for weapon switch names
  showWeaponPickup(name) {
    this.showHint(`${name} подобрано!`, 2);
  }
}
