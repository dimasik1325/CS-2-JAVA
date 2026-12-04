// Интерфейс: экраны меню, настройки, графика, магазин, бестиарий, HUD
import * as THREE from 'three';
import {
  settings,
  saveSettings,
  resetSettings,
  applyPreset,
  GRAPHICS_PRESETS,
  DIFFICULTY,
  save,
  persist,
  resetSave,
  PLAYER_OUTFITS,
  OUTFIT_MAP,
  wardrobe,
  persistWardrobe,
  resetWardrobe,
} from './settings.js';
import {
  WEAPONS,
  WEAPON_MAP,
  CATEGORIES,
  statBars,
  upgradeCost,
  upgradeMult,
  UPGRADE_MAX,
  SUPPLIES,
} from './weapons.js';
import { ZOMBIE_TYPES } from './zombies.js';
import {
  buildWeapon,
  buildZombie,
  customModels,
  loadCustomModels,
  cloneCustomWeapon,
  clonePlayerModel,
  cloneGrenadeModel,
} from './models.js';
import { audio } from './audio.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('ru-RU');

// ---- 3D-превью оружия: модель гарантированно помещается в рамку при любом угле поворота ----
function previewPoints(root, max = 1400) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverseVisible((o) => {
    if (o.isMesh && o.geometry?.attributes?.position) meshes.push(o);
  });
  let total = 0;
  for (const m of meshes) total += m.geometry.attributes.position.count;
  const step = Math.max(1, Math.floor(total / max));
  const pts = [];
  for (const m of meshes) {
    const pa = m.geometry.attributes.position;
    for (let i = 0; i < pa.count; i += step)
      pts.push(m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
  }
  return pts;
}
// подогнать масштаб: проекция модели (вращается вокруг Y) занимает не больше `fill` кадра
function fitPreview(group, camera, fill = 0.84) {
  const pts = previewPoints(group);
  if (!pts.length) return null;
  const box = new THREE.Box3().setFromPoints(pts);
  const c = box.getCenter(new THREE.Vector3());
  const D = camera.position.z;
  const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)),
    th = tv * camera.aspect;
  const ANG = 24,
    cs = [],
    sn = [];
  for (let a = 0; a < ANG; a++) {
    cs.push(Math.cos((a / ANG) * Math.PI * 2));
    sn.push(Math.sin((a / ANG) * Math.PI * 2));
  }
  const fits = (k) => {
    for (let a = 0; a < ANG; a++) {
      for (const p of pts) {
        const x = p.x - c.x,
          y = p.y - c.y,
          z = p.z - c.z;
        const rx = (x * cs[a] + z * sn[a]) * k,
          rz = (-x * sn[a] + z * cs[a]) * k,
          ry = y * k;
        const d = D - rz;
        if (d < 0.2) return false;
        if (Math.abs(rx / d) > th * fill || Math.abs(ry / d) > tv * fill) return false;
      }
    }
    return true;
  };
  const sz = box.getSize(new THREE.Vector3());
  let lo = 0,
    hi = 4 / Math.max(1e-4, sz.x, sz.y, sz.z);
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  group.scale.multiplyScalar(lo);
  group.position.copy(c).multiplyScalar(-lo);
  const pivot = new THREE.Group();
  pivot.add(group);
  pivot.rotation.y = Math.PI / 2;
  pivot.position.y = camera.position.y;
  return pivot;
}
// размер canvas мог измениться (поворот экрана, ресайз окна) — обновить и переподогнать
function syncPreviewSize(view) {
  if (!view.renderer) return false;
  const cw = view.canvas.clientWidth,
    ch = view.canvas.clientHeight;
  if (!cw || !ch || (cw === view._cw && ch === view._ch)) return false;
  view._cw = cw;
  view._ch = ch;
  view.renderer.setSize(cw, ch, false);
  view.camera.aspect = cw / ch;
  view.camera.updateProjectionMatrix();
  return true;
}

// список разрешений: от минимального (320×180) до максимального, что тянет видеокарта (до 8K), с пометкой родного
function resolutionOptions() {
  const sw = Math.round((window.screen?.width || innerWidth) * (window.devicePixelRatio || 1));
  const sh = Math.round((window.screen?.height || innerHeight) * (window.devicePixelRatio || 1));
  let maxW = 7680;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      maxW = Math.min(maxW, vp[0], gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch (e) {
    /* ignore */
  }
  const list = [
    [320, 180],
    [426, 240],
    [640, 360],
    [800, 450],
    [854, 480],
    [960, 540],
    [1024, 576],
    [1152, 648],
    [1280, 720],
    [1366, 768],
    [1440, 810],
    [1600, 900],
    [1920, 1080],
    [2048, 1152],
    [2560, 1440],
    [2880, 1620],
    [3200, 1800],
    [3840, 2160],
    [5120, 2880],
    [6016, 3384],
    [7680, 4320],
  ];
  if (!list.some(([w]) => w === sw)) list.push([sw, sh]);
  list.sort((a, b) => a[0] - b[0]);
  const opts = [['auto', 'Авто (по размеру окна)']];
  for (const [w, h] of list) {
    if (w > maxW) continue;
    const tag = w === sw ? ' — родное экрана' : w > sw ? ' — суперсэмплинг' : '';
    opts.push([w, `${w} × ${h}${tag}`]);
  }
  return opts;
}

export const icon = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
const rangeFill = (input) => {
  const mn = +input.min || 0,
    mx = +input.max || 1;
  input.style.setProperty('--fill', `${((+input.value - mn) / (mx - mn || 1)) * 100}%`);
};

export const ui = {
  G: null,
  stack: [],
  init(G) {
    this.G = G;
    // звуки наведения/кликов для всех кнопок
    document.addEventListener('mouseover', (e) => {
      if (e.target.closest('button, .wcard, .diff-card, .lslot')) audio.uiHover();
    });
    document.addEventListener('click', (e) => {
      if (e.target.closest('button, .wcard, .diff-card')) audio.uiClick();
      if (e.target.closest('[data-back]')) this.back();
    });
    this.buildSettings();
    this.buildGraphics();
    this.buildDifficulty();
    this.buildBestiary();
    shop.init(G);
    wardrobeShop.init(G);
    inventory.init(G);
    terminal.init(G);
  },

  // ---------- навигация ----------
  showBase(id) {
    for (const el of document.querySelectorAll('.screen'))
      if (el.id !== 'splash' && el.id !== 'loading') el.classList.add('hidden');
    this.stack = [id];
    if (id) $(id).classList.remove('hidden');
    if (id === 'menu') this.updateMenuStats();
  },
  open(id) {
    const cur = this.stack[this.stack.length - 1];
    if (cur && cur !== 'menu' && $(cur)) $(cur).classList.add('hidden');
    this.stack.push(id);
    $(id).classList.remove('hidden');
    if (id === 'shop') shop.open();
    if (id === 'wardrobe') wardrobeShop.open();
    if (id === 'inventory') inventory.open();
    if (id === 'graphics') this.refreshGraphics();
    if (id === 'settings') this.refreshSettings();
    if (id === 'credits') this.refreshCredits();
  },
  async refreshCredits() {
    const el = $('creditsBody');
    let credits = {};
    try {
      const r = await fetch('../models/credits.json');
      if (r.ok) credits = await r.json();
    } catch (e) {
      /* нет */
    }
    const esc = (t) =>
      String(t ?? '').replace(
        /[&<>"]/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
      );
    const PROP_LABELS = {
      house_1: 'Заброшенный дом',
      house_2: 'Городской кирпичный дом',
      building_brick: 'Кирпичная многоэтажка',
      building_old: 'Старый жилой квартал',
      building_tower: 'Высотный корпус',
      ruin_building: 'Разрушенное здание',
      warehouse: 'Промышленный склад',
      gas_station: 'Заброшенная АЗС',
      streetlight: 'Уличная мачта освещения',
      lantern: 'Парковый фонарь',
      barrel: 'Взрывная бочка',
      barrel_bio: 'Бочка биохазард',
      grenade: 'Осколочная граната M67',
      car_sedan: 'Брошенный седан',
      car_police: 'Патрульный автомобиль',
      car_van: 'Санитарный фургон',
      car_suv: 'Внедорожник / пикап',
      bus: 'Городской автобус',
      helicopter: 'Сбитый вертолёт',
      container: 'Морской контейнер',
      dumpster: 'Уличный бак',
      crate: 'Армейский ящик',
      barrier: 'Бетонный блок «Джерси»',
      sandbags: 'Бруствер из мешков с песком',
      tree: 'Городское дерево',
      tree_dead: 'Сухое дерево карантина',
      medkit: 'Тактическая аптечка',
      ammo_box: 'Патронный цинк',
      armor_vest: 'Бронежилет с плитами',
    };
    const label = (k) => {
      const [kind, id] = k.split(/_(.+)/);
      if (kind === 'prop') return PROP_LABELS[id] || id;
      if (kind === 'player') return 'Экипировка · ' + (OUTFIT_MAP[id]?.name || id);
      return kind === 'zombie'
        ? 'Заражённый · ' + (ZOMBIE_TYPES[id]?.name || id)
        : 'Оружие · ' + (WEAPON_MAP[id]?.name || id);
    };
    const rows = Object.entries(credits)
      .map(
        ([k, c]) =>
          `<tr><td>${esc(label(k))}</td><td>«${esc(c.name)}»</td><td>${esc(c.author)}</td><td>${esc(c.license)}</td></tr>`,
      )
      .join('');
    el.innerHTML =
      `
      <div class="credits-hero">
        <div class="credits-game">ZOMBIES <span>SHOOTER</span></div>
        <div class="credits-role">Создатель игры</div>
        <div class="credits-creator">Alkodimasik</div>
        <div class="credits-line">Идея, геймдизайн, разработка</div>
      </div>
      <div class="credits-thanks">Спасибо, что играете!</div>` +
      (rows
        ? `<details class="credits-models"><summary>3D-модели (sketchfab.com, лицензии Creative Commons)</summary>
        <div class="credits-table"><table><tr><th>В игре</th><th>Модель</th><th>Автор</th><th>Лицензия</th></tr>${rows}</table></div></details>`
        : '');
  },
  back() {
    if (this.stack.length <= 1) return;
    const id = this.stack.pop();
    $(id).classList.add('hidden');
    if (id === 'shop') shop.close();
    if (id === 'wardrobe') wardrobeShop.close();
    if (id === 'inventory') inventory.close();
    const cur = this.stack[this.stack.length - 1];
    if (cur && $(cur)) $(cur).classList.remove('hidden');
    if (cur === 'menu') this.updateMenuStats();
    this.G.onUiBack?.(id, cur);
  },
  top() {
    return this.stack[this.stack.length - 1];
  },

  updateMenuStats() {
    const eq = OUTFIT_MAP[wardrobe.equipped]?.name || 'Оперативник KSK';
    const mc = $('menuMoney');
    if (mc) mc.innerHTML = `${icon('coins')}$${fmt(save.money)}`;
    $('menuStats').innerHTML = `
      <div class="ms-head"><span class="ms-dot"></span>Досье оперативника</div>
      <div class="ms-operator">${eq}</div>
      <div class="ms-grid">
        <div class="ms-item"><span class="ms-lbl">БЮДЖЕТ</span><b class="ms-gold">$${fmt(save.money)}</b></div>
        <div class="ms-item"><span class="ms-lbl">АРСЕНАЛ</span><b>${save.owned.length} / ${WEAPONS.length}</b></div>
        <div class="ms-item"><span class="ms-lbl">ЭКИПИРОВКА</span><b>${wardrobe.owned.length} / ${PLAYER_OUTFITS.length}</b></div>
        <div class="ms-item"><span class="ms-lbl">МАКС. ВОЛНА</span><b class="ms-red">${save.best.wave}</b></div>
        <div class="ms-item"><span class="ms-lbl">РЕКОРД ОЧКОВ</span><b>${fmt(save.best.score)}</b></div>
        <div class="ms-item"><span class="ms-lbl">ЛИКВИДИРОВАНО</span><b class="ms-red">${fmt(save.totalKills)}</b></div>
      </div>`;
  },

  // ---------- построитель форм ----------
  _row(form, item) {
    if (item.section) {
      const s = document.createElement('div');
      s.className = 'row section';
      s.textContent = item.section;
      form.appendChild(s);
      return;
    }
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('label');
    label.textContent = item.label;
    const val = document.createElement('span');
    val.className = 'val';
    let input;
    const fmtv =
      item.fmt || ((v) => (typeof v === 'number' ? (item.pct ? Math.round(v * 100) + '%' : v) : ''));
    if (item.type === 'range') {
      input = document.createElement('input');
      input.type = 'range';
      input.min = item.min;
      input.max = item.max;
      input.step = item.step;
      input.addEventListener('input', () => {
        this._set(item, parseFloat(input.value));
        val.textContent = fmtv(settings[item.key]);
        rangeFill(input);
      });
    } else if (item.type === 'check') {
      input = document.createElement('input');
      input.type = 'checkbox';
      input.addEventListener('change', () => {
        this._set(item, input.checked);
        val.textContent = input.checked ? 'Вкл' : 'Выкл';
      });
    } else if (item.type === 'select') {
      input = document.createElement('select');
      for (const [v, t] of item.options) {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = t;
        input.appendChild(o);
      }
      input.addEventListener('change', () => {
        this._set(item, isNaN(+input.value) ? input.value : +input.value);
      });
    } else if (item.type === 'color') {
      input = document.createElement('input');
      input.type = 'color';
      input.addEventListener('input', () => this._set(item, input.value));
    }
    row.append(label, input, val);
    form.appendChild(row);
    item.refresh = () => {
      const v = settings[item.key];
      if (item.type === 'check') {
        input.checked = !!v;
        val.textContent = v ? 'Вкл' : 'Выкл';
      } else {
        input.value = v;
        val.textContent = item.type === 'range' ? fmtv(v) : '';
        if (item.type === 'range') rangeFill(input);
      }
    };
    item.refresh();
  },
  _set(item, v) {
    settings[item.key] = v;
    if (item.gfx) {
      settings.quality = 'custom';
      this.refreshPresets();
    }
    saveSettings();
    if (item.key === 'cameraMode') {
      this.refreshSettings();
      this.refreshGraphics();
    }
    this.G.applySettings(item.key);
  },

  buildSettings() {
    this.settingsItems = [
      { section: 'Звук' },
      { key: 'masterVol', label: 'Общая громкость', type: 'range', min: 0, max: 1, step: 0.01, pct: true },
      { key: 'musicVol', label: 'Музыка', type: 'range', min: 0, max: 1, step: 0.01, pct: true },
      { key: 'sfxVol', label: 'Звуковые эффекты', type: 'range', min: 0, max: 1, step: 0.01, pct: true },
      { section: 'Управление' },
      {
        key: 'sensitivity',
        label: 'Чувствительность мыши',
        type: 'range',
        min: 0.1,
        max: 3,
        step: 0.05,
        fmt: (v) => v.toFixed(2),
      },
      {
        key: 'touchControls',
        label: 'Сенсорное управление (телефон)',
        type: 'select',
        options: [
          ['auto', 'Авто'],
          ['on', 'Включено'],
          ['off', 'Выключено'],
        ],
      },
      {
        key: 'touchSens',
        label: 'Чувствительность сенсора',
        type: 'range',
        min: 0.2,
        max: 3,
        step: 0.05,
        fmt: (v) => v.toFixed(2),
      },
      { key: 'touchAutoSprint', label: 'Авто-бег стиком вперёд', type: 'check' },
      { key: 'invertY', label: 'Инвертировать ось Y', type: 'check' },
      {
        key: 'fov',
        label: 'Поле зрения (FOV)',
        type: 'range',
        min: 60,
        max: 110,
        step: 1,
        fmt: (v) => v + '°',
      },
      { section: 'Игра' },
      {
        key: 'cameraMode',
        label: 'Вид камеры (или F5)',
        type: 'select',
        options: [
          ['first', 'От первого лица'],
          ['third', 'От третьего лица'],
        ],
      },
      { key: 'crosshairColor', label: 'Цвет прицела', type: 'color' },
      { key: 'showHitmarkers', label: 'Маркеры попаданий', type: 'check' },
      { key: 'cameraShake', label: 'Тряска камеры', type: 'check' },
    ];
    const form = $('settingsForm');
    for (const it of this.settingsItems) this._row(form, it);
    $('resetSettings').onclick = () => {
      resetSettings();
      this.refreshSettings();
      this.refreshGraphics();
      this.G.applySettings('all');
    };
    $('resetProgress').onclick = () => {
      if (confirm('Сбросить весь прогресс (деньги, оружие, одежду, рекорды)?')) {
        resetSave();
        resetWardrobe();
        this.G.notifySaveReset?.();
      }
    };
  },
  refreshSettings() {
    for (const it of this.settingsItems) it.refresh?.();
  },

  buildGraphics() {
    const names = { low: 'Низкие', medium: 'Средние', high: 'Высокие', ultra: 'Ультра' };
    const row = $('presetRow');
    for (const k of Object.keys(GRAPHICS_PRESETS)) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = names[k];
      b.dataset.preset = k;
      b.onclick = () => {
        applyPreset(k);
        saveSettings();
        this.refreshGraphics();
        this.G.applySettings('all');
      };
      row.appendChild(b);
    }
    this.gfxItems = [
      { section: 'Камера и изображение' },
      {
        key: 'cameraMode',
        label: 'Вид камеры',
        type: 'select',
        options: [
          ['first', 'От первого лица'],
          ['third', 'От третьего лица'],
        ],
      },
      { key: 'resolution', label: 'Разрешение экрана', type: 'select', options: resolutionOptions() },
      {
        key: 'resScale',
        label: 'Масштаб разрешения',
        type: 'range',
        min: 0.5,
        max: 1.5,
        step: 0.05,
        pct: true,
        gfx: true,
      },
      { key: 'antialias', label: 'Сглаживание (MSAA)', type: 'check', gfx: true },
      { key: 'dynRes', label: 'Динамическое разрешение (стабильные 60 FPS)', type: 'check' },
      { key: 'brightness', label: 'Яркость', type: 'range', min: 0.5, max: 2, step: 0.05, pct: true },
      { key: 'fullscreen', label: 'Полноэкранный режим', type: 'check' },
      { key: 'showFps', label: 'Показывать FPS', type: 'check' },
      { section: 'Графика 2026' },
      {
        key: 'postfx',
        label: 'Кинематографичная пост-обработка (HDR, цвет, резкость)',
        type: 'check',
        gfx: true,
      },
      { key: 'bloom', label: 'Свечение огней и вспышек (Bloom)', type: 'check', gfx: true },
      { key: 'ao', label: 'Объёмные тени в углах (GTAO, тяжело)', type: 'check', gfx: true },
      { key: 'motionBlur', label: 'Размытие в движении (Motion Blur)', type: 'check', gfx: true },
      {
        key: 'motionBlurAmt',
        label: 'Сила размытия в движении',
        type: 'range',
        min: 0.2,
        max: 1.5,
        step: 0.05,
        pct: true,
      },
      { section: 'Освещение и тени' },
      { key: 'shadows', label: 'Тени', type: 'check', gfx: true },
      {
        key: 'shadowRes',
        label: 'Качество теней',
        type: 'select',
        options: [
          [512, 'Низкое (512)'],
          [1024, 'Среднее (1024)'],
          [2048, 'Высокое (2048)'],
          [4096, 'Ультра (4096)'],
        ],
        gfx: true,
      },
      { key: 'dynLights', label: 'Динамический свет (фонари, огонь)', type: 'check', gfx: true },
      { section: 'Эффекты и мир' },
      {
        key: 'viewDist',
        label: 'Дальность прорисовки',
        type: 'range',
        min: 50,
        max: 200,
        step: 5,
        fmt: (v) => v + ' м',
        gfx: true,
      },
      {
        key: 'particles',
        label: 'Количество частиц',
        type: 'range',
        min: 0.2,
        max: 2,
        step: 0.05,
        pct: true,
        gfx: true,
      },
      { key: 'bloodDecals', label: 'Следы крови', type: 'check', gfx: true },
      {
        key: 'maxZombies',
        label: 'Макс. зомби одновременно',
        type: 'range',
        min: 12,
        max: 45,
        step: 1,
        gfx: true,
      },
    ];
    const form = $('graphicsForm');
    for (const it of this.gfxItems) this._row(form, it);
    $('gfxHint').textContent = 'Динамический свет и частицы применяются при следующем запуске игры.';
  },
  refreshPresets() {
    for (const b of $('presetRow').children)
      b.classList.toggle('active', b.dataset.preset === settings.quality);
  },
  refreshGraphics() {
    for (const it of this.gfxItems) it.refresh?.();
    this.refreshPresets();
  },

  buildDifficulty() {
    const icons = { easy: 1, normal: 2, hard: 3, nightmare: 4 };
    const grid = $('diffGrid');
    for (const [k, d] of Object.entries(DIFFICULTY)) {
      const c = document.createElement('div');
      c.className = 'diff-card';
      c.innerHTML = `<div class="skull">${icon('skull').repeat(icons[k] || 1)}</div><div class="dn">${d.name}</div>
        <div class="dd">Здоровье зомби: ${Math.round(d.zHp * 100)}%<br>Урон зомби: ${Math.round(d.zDmg * 100)}%<br>Кол-во: ${Math.round(d.count * 100)}%<br>Награда: ${Math.round(d.money * 100)}%</div>`;
      c.onclick = () => this.G.startGame(k);
      grid.appendChild(c);
    }
  },

  buildBestiary() {
    const grid = $('bestiaryGrid');
    for (const z of Object.values(ZOMBIE_TYPES)) {
      const c = document.createElement('div');
      c.className = 'beast';
      const col = '#' + z.skin.toString(16).padStart(6, '0');
      c.innerHTML = `<h3><span class="sw" style="background:${col}"></span>${z.name}</h3>
        <p>${z.desc}</p>
        <div class="st"><span>HP <b>${z.hp}</b></span><span>Скорость <b>${z.speed}</b></span><span>Урон <b>${z.dmg || '—'}</b></span><span>Награда <b>$${z.reward}</b></span>
        <span>С волны <b>${z.boss ? '5, 10, 15…' : z.minWave}</b></span></div>`;
      grid.appendChild(c);
    }
  },
};

// ======================= МАГАЗИН =======================
export const shop = {
  tab: 'all',
  selected: 'glock',
  init(G) {
    this.G = G;
    const tabs = { all: 'Всё оружие', ...CATEGORIES, supplies: 'Снаряжение' };
    const el = $('shopTabs');
    for (const [k, t] of Object.entries(tabs)) {
      const b = document.createElement('button');
      b.textContent = t;
      b.dataset.tab = k;
      b.onclick = () => {
        this.tab = k;
        this.render();
      };
      el.appendChild(b);
    }
    // 3D-превью
    const canvas = $('previewCanvas');
    this.renderer = null;
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, canvas.width / canvas.height, 0.01, 50);
    this.camera.position.set(0, 0.15, 2.2);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x332222, 1.4));
    const d = new THREE.DirectionalLight(0xffffff, 2.2);
    d.position.set(2, 3, 2);
    this.scene.add(d);
    const r = new THREE.DirectionalLight(0xff4444, 1.5);
    r.position.set(-2, 0, -2);
    this.scene.add(r);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
  },
  open() {
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
      } catch (e) {
        console.warn('shop preview renderer', e);
      }
    }
    if (this.renderer) {
      const cw = this.canvas.clientWidth || 460,
        ch = this.canvas.clientHeight || 200;
      this.renderer.setSize(cw, ch, false);
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
    }
    $('shopHint').textContent = this.G.inGame
      ? 'Покупки применяются сразу. Закройте магазин, чтобы продолжить бой.'
      : 'Купленное оружие поставьте в один из 4 слотов снаряжения.';
    this.render();
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.holder.rotation.y += 0.01;
      if (syncPreviewSize(this)) this.renderDetail();
      if (this.renderer) this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    loop();
  },
  close() {
    this.running = false;
    persist();
    this.G.onShopClosed?.();
  },

  render() {
    for (const b of $('shopTabs').children) b.classList.toggle('active', b.dataset.tab === this.tab);
    $('wallet').textContent = '$' + fmt(save.money);
    // снаряжение (4 слота)
    const lo = $('loadout');
    lo.innerHTML = '';
    save.loadout.forEach((id, i) => {
      const s = document.createElement('div');
      s.className = 'lslot' + (id ? ' filled' : '');
      s.innerHTML = `<i>${i + 1}</i>Слот ${i + 1}<b>${id ? WEAPON_MAP[id].name : '— пусто —'}</b>`;
      s.title = 'Нажмите, чтобы очистить слот';
      s.onclick = () => {
        if (!id) return;
        if (save.loadout.filter(Boolean).length <= 1) return this.hint('Должно остаться хотя бы одно оружие');
        save.loadout[i] = null;
        persist();
        this.G.onLoadoutChanged?.();
        this.render();
      };
      lo.appendChild(s);
    });
    const list = $('shopList');
    list.innerHTML = '';
    if (this.tab === 'supplies') {
      this.renderSupplies(list);
      return;
    }
    for (const w of WEAPONS) {
      if (this.tab !== 'all' && w.cat !== this.tab) continue;
      if (this.G?.inGame && this.G.shopFilter && !this.G.shopFilter(w)) continue;
      const owned = save.owned.includes(w.id);
      const lvl = save.upgrades[w.id] || 0;
      const c = document.createElement('div');
      c.className = 'wcard' + (this.selected === w.id ? ' sel' : '') + (owned ? '' : ' locked');
      c.innerHTML = `<div class="wc">${CATEGORIES[w.cat]}</div><div class="wn">${w.name}</div>
        ${owned ? `<span class="owned">КУПЛЕНО${save.loadout.includes(w.id) ? ' · В СЛОТЕ ' + (save.loadout.indexOf(w.id) + 1) : ''}</span>` : `<span class="wp">$${fmt(w.price)}</span>`}
        ${lvl ? `<span class="lv">УР. ${lvl}</span>` : ''}`;
      c.onclick = () => {
        this.selected = w.id;
        this.render();
      };
      list.appendChild(c);
    }
    this.renderDetail();
  },

  renderDetail() {
    const w = WEAPON_MAP[this.selected];
    if (!w) return;
    // 3D модель
    this.holder.clear();
    const cm = customModels['weapon_' + w.id];
    const m = cm ? cloneCustomWeapon(cm, w.vmLen, 'weapon_' + w.id, w.cat === 'melee') : buildWeapon(w);
    syncPreviewSize(this);
    const pivot = fitPreview(m.group, this.camera);
    if (pivot) this.holder.add(pivot);

    const owned = save.owned.includes(w.id);
    const lvl = save.upgrades[w.id] || 0;
    const sb = statBars(w);
    const mult = upgradeMult(lvl);
    const dmgTxt =
      w.projectile === 'rocket'
        ? Math.round(w.dmg * mult) + ' (взрыв)'
        : w.pellets
          ? `${Math.round(w.dmg * mult)}×${w.pellets}`
          : Math.round(w.dmg * mult);
    const stat = (n, v, t) =>
      `<div class="stat"><span>${n}</span><div class="sb"><i style="width:${Math.round(v * 100)}%"></i></div><span>${t}</span></div>`;
    let html = `<div class="cat">${CATEGORIES[w.cat]}</div><h3>${w.name}</h3><p>${w.desc}</p>
      ${stat('Урон', Math.min(1, sb.damage * mult), dmgTxt)}
      ${stat('Скорострельность', sb.rate, w.rate + '/с')}
      ${w.cat !== 'melee' ? stat('Точность', sb.accuracy, Math.round(sb.accuracy * 100) + '%') : stat('Дальность', Math.min(1, w.range / 3.2), w.range + ' м')}
      ${w.cat !== 'melee' ? stat('Магазин', Math.min(1, w.mag / 100), w.mag + ' / ' + w.reserve) : ''}
      ${w.cat !== 'melee' ? stat('Перезарядка', Math.max(0.05, 1 - w.reload / 5), w.reload + ' с') : ''}
      ${stat('Урон в секунду', Math.min(1, sb.dps * mult), Math.round(w.dmg * (w.pellets || 1) * w.rate * mult))}
      <div class="actions">`;
    if (!owned) {
      html += `<button class="btn gold" id="buyBtn" ${save.money < w.price ? 'disabled' : ''}>Купить за $${fmt(w.price)}</button>`;
    } else {
      for (let i = 0; i < 4; i++) {
        const inSlot = save.loadout[i] === w.id;
        html += `<button class="btn small ${inSlot ? 'primary' : ''}" data-slot="${i}">Слот ${i + 1}</button>`;
      }
      if (lvl < UPGRADE_MAX) {
        const cost = upgradeCost(w, lvl);
        html += `<button class="btn gold small" id="upBtn" ${save.money < cost ? 'disabled' : ''}>Улучшить урон (ур. ${lvl}→${lvl + 1}) $${fmt(cost)}</button>`;
      } else
        html += `<span style="color:#6cf;font-size:13px;align-self:center">Максимальный уровень улучшения</span>`;
    }
    html += '</div>';
    $('detailInfo').innerHTML = html;
    const buy = $('buyBtn');
    if (buy)
      buy.onclick = () => {
        if (save.money < w.price) return audio.denied();
        save.money -= w.price;
        save.owned.push(w.id);
        const free = save.loadout.indexOf(null);
        if (free >= 0) save.loadout[free] = w.id;
        audio.buy();
        persist();
        this.G.onLoadoutChanged?.();
        this.hint(`Куплено: ${w.name}` + (free >= 0 ? ` (слот ${free + 1})` : ''));
        this.render();
      };
    const up = $('upBtn');
    if (up)
      up.onclick = () => {
        const cost = upgradeCost(w, lvl);
        if (save.money < cost) return audio.denied();
        save.money -= cost;
        save.upgrades[w.id] = lvl + 1;
        audio.buy();
        persist();
        this.render();
      };
    for (const b of $('detailInfo').querySelectorAll('[data-slot]')) {
      b.onclick = () => {
        const i = +b.dataset.slot;
        const prev = save.loadout.indexOf(w.id);
        if (prev >= 0) save.loadout[prev] = save.loadout[i];
        save.loadout[i] = w.id;
        persist();
        this.G.onLoadoutChanged?.();
        this.render();
      };
    }
  },

  renderSupplies(list) {
    this.holder.clear();
    const gr = cloneGrenadeModel(0.95, true);
    gr.rotation.z = 0.22;
    this.holder.add(gr);
    $('detailInfo').innerHTML =
      `<div class="cat">Снаряжение</div><h3>Осколочная граната M67 и расходники</h3><p>Расходники помогают пережить поздние волны. На витрине — 3D-модель осколочной гранаты M67 (клавиша <kbd>G</kbd> или кнопка гранаты).</p>`;
    const G = this.G;
    for (const s of SUPPLIES) {
      const have =
        s.id === 'medkit'
          ? save.supplies.medkits
          : s.id === 'grenade'
            ? save.supplies.grenades
            : s.id === 'armor'
              ? G.inGame
                ? Math.round(G.player.armor)
                : save.supplies.armor
                  ? 100
                  : 0
              : '';
      const c = document.createElement('div');
      c.className = 'supply';
      c.innerHTML = `<h4>${s.name}</h4><p>${s.desc}</p><div class="have">${s.id === 'ammo' ? (G.inGame ? 'Применяется сразу' : 'Только во время игры') : 'Есть: ' + have}</div>
        <button class="btn gold small" style="margin-top:8px">Купить $${fmt(s.price)}</button>`;
      c.querySelector('button').onclick = () => this.buySupply(s);
      list.appendChild(c);
    }
  },
  buySupply(s) {
    const G = this.G;
    if (save.money < s.price) return audio.denied();
    if (s.id === 'medkit') {
      if (save.supplies.medkits >= s.max) return this.hint('Максимум аптечек');
      save.supplies.medkits++;
    } else if (s.id === 'grenade') {
      if (save.supplies.grenades >= s.max) return this.hint('Максимум гранат');
      save.supplies.grenades = Math.min(s.max, save.supplies.grenades + 2);
    } else if (s.id === 'armor') {
      if (G.inGame) {
        if (G.player.armor >= 100) return this.hint('Броня уже полная');
        G.player.armor = 100;
      } else {
        if (save.supplies.armor) return this.hint('Бронежилет уже куплен');
        save.supplies.armor = 1;
      }
    } else if (s.id === 'ammo') {
      if (!G.inGame) return this.hint('Боеприпасы можно купить только во время игры');
      G.refillAmmo();
    }
    save.money -= s.price;
    audio.buy();
    persist();
    this.render();
  },
  hint(t) {
    $('shopHint').textContent = t;
  },
};

// ======================= ИНВЕНТАРЬ =======================
export const inventory = {
  G: null,
  selectedSlot: 0,
  hoverWeapon: null, // для превью: оружие, на которое навели
  activeSlotWeapon: null, // оружие в выбранном слоте (для превью)
  renderer: null,
  canvas: null,
  scene: null,
  camera: null,
  holder: null,
  running: false,

  init(G) {
    this.G = G;
    this.canvas = $('invPreviewCanvas');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, this.canvas.width / this.canvas.height, 0.01, 50);
    this.camera.position.set(0, 0.15, 2.2);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x332222, 1.4));
    const d = new THREE.DirectionalLight(0xffffff, 2.2);
    d.position.set(2, 3, 2);
    this.scene.add(d);
    const r = new THREE.DirectionalLight(0xff4444, 1.5);
    r.position.set(-2, 0, -2);
    this.scene.add(r);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    // drag & drop
    document.addEventListener('dragover', (e) => {
      if (this._dragWeapon != null) e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
      if (this._dragWeapon == null) return;
      e.preventDefault();
      const slotEl = e.target.closest('.lslot');
      if (slotEl) this.assignToSlot(this._dragWeapon, +slotEl.dataset.slot);
      this._dragWeapon = null;
    });
  },

  open() {
    // pick a sensible active slot: first empty, else slot 0
    this.selectedSlot = save.loadout.findIndex((id) => !id);
    if (this.selectedSlot < 0) this.selectedSlot = 0;
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
      } catch (e) {
        console.warn('inv preview renderer', e);
      }
    }
    if (this.renderer) {
      const cw = this.canvas.clientWidth || 380,
        ch = this.canvas.clientHeight || 200;
      this.renderer.setSize(cw, ch, false);
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
    }
    $('invHint').textContent =
      'Нажмите слот, чтобы его выбрать. Нажмите оружие из купленного — оно займёт слот (старое вернётся в инвентарь). Или перетащите оружие на слот.';
    this.render();
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.holder.rotation.y += 0.008;
      if (syncPreviewSize(this)) this._showPreview(this._previewId);
      if (this.renderer) this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    loop();
  },

  close() {
    this.running = false;
  },

  render() {
    $('invWallet').textContent = '$' + fmt(save.money);
    // слоты
    const lo = $('invLoadout');
    lo.innerHTML = '';
    save.loadout.forEach((id, i) => {
      const s = document.createElement('div');
      s.className = 'lslot' + (id ? ' filled' : '') + (i === this.selectedSlot ? ' selected' : '');
      if (!id) s.classList.add('empty-hint');
      s.dataset.slot = i;
      const w = id ? WEAPON_MAP[id] : null;
      s.innerHTML = `<i>${i + 1}</i><span class="inv-slot-num">Слот ${i + 1}</span><b>${id ? w.name : '— пусто —'}</b>`;
      s.title = 'Нажмите, чтобы выбрать слот для оружия';
      s.onclick = () => {
        this.selectedSlot = i;
        this.activeSlotWeapon = save.loadout[i];
        this.render();
      };
      s.ondragover = (e) => e.preventDefault();
      lo.appendChild(s);
    });
    // список купленного
    const list = $('invList');
    list.innerHTML = '';
    const owned = WEAPONS.filter((w) => save.owned.includes(w.id));
    if (!owned.length) {
      list.innerHTML =
        '<div class="inv-empty">Купленное оружие пусто — откройте магазин, чтобы закупить.</div>';
    } else {
      for (const w of owned) {
        const slotIdx = save.loadout.indexOf(w.id);
        const c = document.createElement('div');
        c.className = 'inv-owned';
        c.draggable = true;
        c.dataset.weapon = w.id;
        c.innerHTML =
          `<span class="wc">${CATEGORIES[w.cat]}</span><span class="wn">${w.name}</span>` +
          (slotIdx >= 0 ? `<span class="inslot">Слот ${slotIdx + 1}</span>` : '');
        c.title = 'Нажмите, чтобы поставить в выбранный слот';
        c.onclick = () => this.assignToSlot(w.id, this.selectedSlot);
        c.onmouseenter = () => {
          this.hoverWeapon = w.id;
          this._showPreview(w.id);
        };
        c.onmouseleave = () => {
          if (this.hoverWeapon === w.id) {
            this.hoverWeapon = null;
            this._showPreview(this.activeSlotWeapon);
          }
        };
        c.ondragstart = (e) => {
          this._dragWeapon = w.id;
          c.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
        };
        c.ondragend = () => {
          c.classList.remove('dragging');
          this._dragWeapon = null;
        };
        list.appendChild(c);
      }
    }
    // деталь текущего выбора
    const inSlot = save.loadout[this.selectedSlot];
    this.activeSlotWeapon = inSlot || this.hoverWeapon || this.activeSlotWeapon;
    const info = $('invInfo');
    const sel = inSlot ? WEAPON_MAP[inSlot] : this.hoverWeapon ? WEAPON_MAP[this.hoverWeapon] : null;
    if (sel) {
      const lvl = save.upgrades[sel.id] || 0;
      const sb = statBars(sel);
      const mult = upgradeMult(lvl);
      info.innerHTML = `<div class="cat">${CATEGORIES[sel.cat]}</div><h3>${sel.name}</h3><p>${sel.desc}</p>
        <div class="actions">
          <button class="btn small ${inSlot === sel.id ? 'primary' : ''}" data-put="${sel.id}">Поставить в слот ${this.selectedSlot + 1}</button>
          ${inSlot && inSlot !== sel.id ? `<button class="btn small" data-clear>Очистить слот ${this.selectedSlot + 1}</button>` : ''}
        </div>`;
      const put = info.querySelector('[data-put]');
      if (put) put.onclick = () => this.assignToSlot(sel.id, this.selectedSlot);
      const clr = info.querySelector('[data-clear]');
      if (clr) clr.onclick = () => this.clearSlot(this.selectedSlot);
    } else {
      info.innerHTML = `<div class="cat">Слот ${this.selectedSlot + 1}</div><p>Выберите оружие из списка слева или перетащите его на этот слот.</p>`;
    }
    this._showPreview(this.activeSlotWeapon);
  },

  assignToSlot(weaponId, slot) {
    const w = WEAPON_MAP[weaponId];
    if (!w) return;
    const prev = save.loadout.indexOf(weaponId);
    const prevContent = save.loadout[slot];
    if (prev >= 0 && prev === slot) {
      this.render();
      return;
    }
    // оружие уже лежит в другом слоте — переставляем
    if (prev >= 0) save.loadout[prev] = prevContent;
    save.loadout[slot] = weaponId;
    audio.uiClick();
    persist();
    this.G.onLoadoutChanged?.();
    this.selectedSlot = slot;
    this.activeSlotWeapon = weaponId;
    this.render();
    this._showPreview(weaponId);
  },

  clearSlot(slot) {
    if (!save.loadout[slot]) return;
    // не очищать, если это единственное оружие
    if (save.loadout.filter(Boolean).length <= 1) {
      this.hint('Должно остаться хотя бы одно оружие');
      return;
    }
    save.loadout[slot] = null;
    audio.uiClick();
    persist();
    this.G.onLoadoutChanged?.();
    this.activeSlotWeapon = null;
    this.render();
  },

  hint(t) {
    $('invHint').textContent = t;
  },

  _showPreview(weaponId) {
    this._previewId = weaponId;
    this.holder.clear();
    if (!weaponId) return;
    const w = WEAPON_MAP[weaponId];
    const cm = customModels['weapon_' + w.id];
    try {
      const m = cm ? cloneCustomWeapon(cm, w.vmLen, 'weapon_' + w.id, w.cat === 'melee') : buildWeapon(w);
      syncPreviewSize(this);
      const pivot = fitPreview(m.group, this.camera);
      if (pivot) this.holder.add(pivot);
    } catch (e) {
      /* ignore preview errors */
    }
  },
};

// ======================= ТЕРМИНАЛ =======================
export const terminal = {
  G: null,
  history: [],
  histIdx: -1,
  opened: false,

  init(G) {
    this.G = G;
    const input = $('termInput');
    input.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        const cmd = input.value;
        input.value = '';
        this.execute(cmd);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        if (!this.history.length) return;
        this.histIdx = this.histIdx <= 0 ? this.history.length - 1 : this.histIdx - 1;
        input.value = this.history[this.histIdx];
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        if (!this.history.length) return;
        this.histIdx = this.histIdx >= this.history.length - 1 ? -1 : this.histIdx + 1;
        input.value = this.histIdx < 0 ? '' : this.history[this.histIdx];
      }
    });
    const sendBtn = $('termSend');
    if (sendBtn)
      sendBtn.addEventListener('click', () => {
        const cmd = input.value;
        input.value = '';
        this.execute(cmd);
      });
    const closeBtn = $('termClose');
    if (closeBtn)
      closeBtn.addEventListener('click', () => {
        if (this.G?.closeTerminal) this.G.closeTerminal();
        else this.close();
      });
  },

  open() {
    this.opened = true;
    this.histIdx = -1;
    this.log('info', 'Терминал открыт. Введите /help для списка команд.');
    $('terminal').classList.remove('hidden');
    setTimeout(() => $('termInput').focus(), 30);
  },

  close() {
    this.opened = false;
    $('terminal').classList.add('hidden');
  },

  toggle() {
    if (this.opened) {
      this.close();
      return false;
    }
    this.open();
    return true;
  },

  log(cls, text) {
    const el = $('termLog');
    const ln = document.createElement('div');
    ln.className = 'ln ' + cls;
    ln.textContent = text;
    el.appendChild(ln);
    el.scrollTop = el.scrollHeight;
  },

  execute(raw) {
    const cmd = raw.trim();
    if (!cmd) return;
    this.history.push(cmd);
    if (this.history.length > 100) this.history.shift();
    this.histIdx = -1;
    this.log('cmd', '› ' + cmd);
    const parts = cmd.split(/\s+/);
    const name = parts[0].toLowerCase();
    const args = parts.slice(1);
    const G = this.G;
    try {
      switch (name) {
        case '/help':
          this.cmdHelp();
          break;
        case '/give':
          this.cmdGive(args);
          break;
        case '/set':
          this.cmdSet(args);
          break;
        case '/money':
          this.cmdMoney(args);
          break;
        case '/grenade':
          this.cmdGrenade(args);
          break;
        case '/heal':
          this.cmdHeal(args);
          break;
        case '/zombie':
          this.cmdZombie(args);
          break;
        case '/reset':
          this.cmdReset(args);
          break;
        case '/clear':
          $('termLog').innerHTML = '';
          break;
        default:
          this.log('err', `Неизвестная команда: «${parts[0]}». Введите /help.`);
      }
    } catch (e) {
      this.log('err', 'Ошибка: ' + e.message);
    }
  },

  cmdHelp() {
    this.log('dim', '── Доступные команды ──────────────────────────────');
    this.log('ok', '/set infinity ammo off/on — бесконечные патроны (выкл / вкл для всех оружий)');
    this.log('ok', '/give all weapons   — открыть (разблокировать) всё оружие');
    this.log('ok', '/money <число>      — задать количество монет');
    this.log('ok', '/grenade <число>   — задать количество гранат');
    this.log('ok', '/heal <число>      — задать количество аптечек');
    this.log('ok', '/zombie <тип> [N]  — заспавнить зомби перед собой');
    this.log('ok', '/reset             — сбросить весь прогресс (оружие, деньги, снаряжение)');
    this.log('ok', '/clear             — очистить экран терминала');
    this.log('dim', '── Типы зомби для /zombie ─────────────────────────');
    this.log('dim', Object.keys(ZOMBIE_TYPES).join(', '));
  },

  cmdSet(args) {
    const a0 = (args[0] || '').toLowerCase();
    const a1 = (args[1] || '').toLowerCase();
    const a2 = (args[2] || '').toLowerCase();
    let mode = '';
    if ((a0 === 'infinity' || a0 === 'infinite') && a1 === 'ammo') {
      mode = a2;
    } else if (a0 === 'infinityammo' || a0 === 'infiniteammo') {
      mode = a1;
    } else {
      this.log('err', 'Использование: /set infinity ammo off/on');
      return;
    }

    if (mode === 'on' || mode === '1' || mode === 'true') {
      this.G.setInfiniteAmmo?.(true);
      this.log('ok', 'Бесконечные патроны: ВКЛЮЧЕНЫ (on) — действуют для всех оружий (∞).');
    } else if (mode === 'off' || mode === '0' || mode === 'false') {
      this.G.setInfiniteAmmo?.(false);
      this.log('ok', 'Бесконечные патроны: ВЫКЛЮЧЕНЫ (off) — обычный расход патронов.');
    } else {
      this.log('err', 'Использование: /set infinity ammo off/on');
    }
  },

  cmdGive(args) {
    // /give all weapons — открыть всё оружие
    const ok = args[0] === 'all' && args[1] === 'weapons';
    if (!ok) {
      this.log('err', 'Использование: /give all weapons');
      return;
    }
    const all = WEAPONS.map((w) => w.id);
    save.owned = all.slice();
    // заполнить слоты сильным набором, чтобы сразу было во что играть
    save.loadout = ['knife', 'glock', 'ak47', 'm4a1'];
    persist();
    this.G.onLoadoutChanged?.();
    if (this.G.infiniteAmmo) this.G.setInfiniteAmmo?.(true);
    this.log('ok', `Открыто всё оружие: ${save.owned.length} ед. Снаряжение обновлено.`);
  },

  cmdMoney(args) {
    const n = parseInt(args[0], 10);
    if (!Number.isFinite(n)) {
      this.log('err', 'Использование: /money <число>');
      return;
    }
    save.money = Math.max(0, n);
    persist();
    this.G.refreshHud?.();
    this.log('ok', `Деньги установлены: $${save.money.toLocaleString('ru-RU')}`);
  },

  cmdGrenade(args) {
    const n = parseInt(args[0], 10);
    if (!Number.isFinite(n)) {
      this.log('err', 'Использование: /grenade <число>');
      return;
    }
    save.supplies.grenades = Math.max(0, n);
    persist();
    this.G.refreshHud?.();
    this.log('ok', `Гранат установлено: ${save.supplies.grenades}`);
  },

  cmdHeal(args) {
    const n = parseInt(args[0], 10);
    if (!Number.isFinite(n)) {
      this.log('err', 'Использование: /heal <число>');
      return;
    }
    save.supplies.medkits = Math.max(0, n);
    persist();
    this.G.refreshHud?.();
    this.log('ok', `Аптечек установлено: ${save.supplies.medkits}`);
  },

  cmdZombie(args) {
    const type = args[0] && args[0].toLowerCase();
    if (!type) {
      this.log('err', 'Использование: /zombie <тип>. Типы: ' + Object.keys(ZOMBIE_TYPES).join(', '));
      return;
    }
    if (!ZOMBIE_TYPES[type]) {
      this.log(
        'err',
        `Неизвестный тип зомби: «${args[0]}». Доступные: ` + Object.keys(ZOMBIE_TYPES).join(', '),
      );
      return;
    }
    const G = this.G;
    // При открытии терминала в бою игра переводится в G.state === 'paused', поэтому проверяем G.inGame и что игрок жив
    if (
      !G?.inGame ||
      G.playerDead ||
      G.state === 'menu' ||
      G.state === 'loading' ||
      G.state === 'splash' ||
      G.state === 'dead' ||
      G.state === 'gameover'
    ) {
      this.log('err', 'Зомби можно заспавнить только во время игры.');
      return;
    }
    const rawCount = args[1] !== undefined ? parseInt(args[1], 10) : 1;
    const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(25, rawCount)) : 1;
    const yaw = G.player?.yaw || 0;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    for (let i = 0; i < count; i++) {
      const spreadSide = count > 1 ? (i - (count - 1) * 0.5) * 1.35 : 0;
      const dist = 6.5 + Math.floor(i / 5) * 1.8;
      const sx = G.player.pos.x + fx * dist + rx * spreadSide;
      const sz = G.player.pos.z + fz * dist + rz * spreadSide;
      G.debugSpawn(type, sx, sz);
    }
    this.log(
      'ok',
      count > 1
        ? `Заспавнено зомби: ${ZOMBIE_TYPES[type].name} (${type}) ×${count} на расстоянии ~6 м.`
        : `Зомби заспавнен: ${ZOMBIE_TYPES[type].name} (${type}) на расстоянии ~6 м.`,
    );
  },

  cmdReset(args) {
    this.log('info', 'Сброс прогресса…');
    resetSave();
    this.G.setInfiniteAmmo?.(false);
    this.G.onLoadoutChanged?.();
    this.log('ok', 'Прогресс сброшен: оружие, деньги, снаряжение, улучшения — всё по умолчанию.');
    this.log('dim', 'Начальное оружие: knife, glock. Деньги: $750.');
  },
};

// ======================= HUD =======================
export const hud = {
  init() {
    this.el = {
      wave: $('hudWave'),
      left: $('hudLeft'),
      score: $('hudScore'),
      money: $('hudMoney'),
      hp: $('hpFill'),
      hpT: $('hpText'),
      ar: $('arFill'),
      arT: $('arText'),
      st: $('stFill'),
      med: $('hudMed'),
      gren: $('hudGren'),
      slots: $('hudSlots'),
      weapon: $('hudWeapon'),
      mag: $('hudMag'),
      reserve: $('hudReserve'),
      reloadBar: $('reloadBar'),
      reloadFill: $('reloadFill'),
      reloadStage: $('reloadStage'),
      cross: $('crosshair'),
      hit: $('hitmarker'),
      dmg: $('damageOverlay'),
      low: $('lowHp'),
      killfeed: $('killfeed'),
      notify: $('notify'),
      center: $('centerMsg'),
      boss: $('bossBar'),
      bossFill: $('bossFill'),
      inter: $('intermission'),
      fps: $('fps'),
      scope: $('scope'),
      dirs: $('dmgDirs'),
      radar: $('radar'),
    };
    this.radarCtx = this.el.radar.getContext('2d');
    this.dmgFlash = 0;
    this.cache = {};
  },
  set(key, el, value, prop = 'textContent') {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    el[prop] = value;
  },
  hitmarker(head) {
    if (!settings.showHitmarkers) return;
    const h = this.el.hit;
    h.classList.remove('show', 'head');
    void h.offsetWidth;
    h.classList.add('show');
    if (head) h.classList.add('head');
  },
  notify(text, color = '#fff') {
    const d = document.createElement('div');
    d.textContent = text;
    d.style.color = color;
    this.el.notify.appendChild(d);
    setTimeout(() => d.remove(), 3000);
    while (this.el.notify.children.length > 4) this.el.notify.firstChild.remove();
  },
  kill(weaponName, zombieName, head) {
    const d = document.createElement('div');
    d.innerHTML = `<span class="kf-w">${weaponName}</span> ${icon('crosshair', 'kf-ic')} <b>${zombieName}</b>${head ? ' <span class="hs">В ГОЛОВУ</span>' : ''}`;
    this.el.killfeed.appendChild(d);
    setTimeout(() => d.remove(), 4000);
    while (this.el.killfeed.children.length > 6) this.el.killfeed.firstChild.remove();
  },
  center(text, sub = '') {
    const c = this.el.center;
    c.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
    c.classList.remove('show');
    void c.offsetWidth;
    c.classList.add('show');
  },
  damageDir(angle) {
    const d = document.createElement('div');
    d.className = 'dmgdir';
    d.style.transform = `rotate(${angle}rad)`;
    d.style.transition = 'opacity 1s';
    this.el.dirs.appendChild(d);
    requestAnimationFrame(() => {
      d.style.opacity = '0';
    });
    setTimeout(() => d.remove(), 1000);
  },
  moneyPopup(amount) {
    this.moneyPlus = (this.moneyPlus || 0) + amount;
    this.moneyPlusT = 1.5;
  },
  radar(player, yaw, zombies, pickups) {
    const ctx = this.radarCtx,
      W = 160,
      R = 78,
      range = 75;
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.translate(W / 2, W / 2);
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.clip();

    const bg = ctx.createRadialGradient(0, 0, 4, 0, 0, R);
    bg.addColorStop(0, 'rgba(14, 34, 26, 0.72)');
    bg.addColorStop(0.75, 'rgba(6, 16, 16, 0.86)');
    bg.addColorStop(1, 'rgba(4, 9, 12, 0.95)');
    ctx.fillStyle = bg;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    // Forward FOV tactical wedge
    ctx.fillStyle = 'rgba(72, 255, 168, 0.085)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R - 2, -Math.PI * 0.5 - 0.46, -Math.PI * 0.5 + 0.46);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(72, 255, 168, 0.17)';
    ctx.lineWidth = 1;
    for (const r of [R / 3, (R * 2) / 3, R - 1]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-R, 0);
    ctx.lineTo(R, 0);
    ctx.moveTo(0, -R);
    ctx.lineTo(0, R);
    ctx.stroke();

    const sweep = ((performance.now() / 1000) * 1.8) % (Math.PI * 2);
    ctx.fillStyle = 'rgba(72, 255, 168, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, sweep, sweep + 0.48);
    ctx.closePath();
    ctx.fill();

    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const plot = (x, z, color, size, glow = false) => {
      const dx = x - player.x,
        dz = z - player.z;
      const rx = dx * c - dz * s;
      const ry = dx * s + dz * c;
      let px = (rx / range) * R,
        py = (ry / range) * R;
      const len = Math.hypot(px, py);
      if (len > R - 4) {
        px *= (R - 4) / len;
        py *= (R - 4) / len;
        size *= 0.76;
      }
      if (glow) {
        ctx.fillStyle = 'rgba(255, 45, 75, 0.25)';
        ctx.beginPath();
        ctx.arc(px, py, size + 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const p of pickups) {
      const col = p.type === 'med' ? '#4cff98' : p.type === 'armor' ? '#4cd2ff' : '#ffd24c';
      plot(p.mesh.position.x, p.mesh.position.z, col, 2.3, false);
    }
    for (const z of zombies) {
      if (!z.dead) plot(z.pos.x, z.pos.z, z.def.boss ? '#ff3df0' : '#ff3838', z.def.boss ? 5.6 : 2.9, true);
    }
    // метки новых систем (зоны операций, тайники, грузы) — см. features/minimap.js
    const hook = window.ZS?.radarHook;
    if (hook) {
      try {
        hook(ctx, { player, yaw, R, range, c, s });
      } catch (e) {
        window.ZS.radarHook = null;
        console.warn('[radar] метки отключены', e);
      }
    }
    ctx.fillStyle = '#48ffa8';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },
};

// ======================= МАГАЗИН ОДЕЖДЫ (ГАРДЕРОБ) =======================
export const wardrobeShop = {
  G: null,
  selected: 'ksk',
  pose: 'idle', // 'idle' | 'run'
  showGun: true,
  renderer: null,
  canvas: null,
  scene: null,
  camera: null,
  holder: null,
  avatar: null,
  avatarKey: '',
  running: false,
  dragging: false,
  dragX: 0,
  spinYaw: 0.35,
  lastT: 0,

  init(G) {
    this.G = G;
    this.selected = wardrobe.equipped || 'ksk';
    const canvas = $('wardrobeCanvas');
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, canvas.width / canvas.height, 0.05, 50);
    this.camera.position.set(0, 1.05, 2.95);
    this.camera.lookAt(0, 0.9, 0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x382026, 1.55));
    const key = new THREE.DirectionalLight(0xfff4ea, 2.3);
    key.position.set(2.4, 3.6, 2.8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff3838, 1.45);
    rim.position.set(-2.5, 1.8, -2.2);
    this.scene.add(rim);
    // подиум под ногами персонажа
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.76, 0.05, 32),
      new THREE.MeshStandardMaterial({ color: 0x1a1216, metalness: 0.55, roughness: 0.42 }),
    );
    pad.position.y = -0.025;
    this.scene.add(pad);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.66, 36),
      new THREE.MeshBasicMaterial({ color: 0xd92626, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.scene.add(ring);

    this.holder = new THREE.Group();
    this.scene.add(this.holder);

    // вращение персонажа мышью или пальцем
    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.dragX = e.clientX;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragX;
      this.dragX = e.clientX;
      this.spinYaw += dx * 0.014;
    });
    const endDrag = () => {
      this.dragging = false;
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    // переключатели позы и оружия на витрине
    const poseBar = $('wardrobePoseBar');
    if (poseBar) {
      poseBar.addEventListener('click', (e) => {
        const pb = e.target.closest('[data-wpose]');
        if (pb) {
          this.pose = pb.dataset.wpose;
          this.syncPoseButtons();
          return;
        }
        const gb = e.target.closest('[data-wgun]');
        if (gb) {
          this.showGun = !this.showGun;
          this.updatePreviewWeapon();
          this.syncPoseButtons();
        }
      });
    }
  },

  syncPoseButtons() {
    const bar = $('wardrobePoseBar');
    if (!bar) return;
    for (const b of bar.querySelectorAll('[data-wpose]')) {
      b.classList.toggle('active', b.dataset.wpose === this.pose);
    }
    const gb = bar.querySelector('[data-wgun]');
    if (gb) {
      gb.classList.toggle('active', this.showGun);
      gb.textContent = this.showGun ? 'С оружием' : 'Без оружия';
    }
  },

  open() {
    this.selected = wardrobe.equipped || 'ksk';
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      } catch (e) {
        console.warn('wardrobe preview renderer', e);
      }
    }
    if (this.renderer) {
      const cw = this.canvas.clientWidth || 460,
        ch = this.canvas.clientHeight || 270;
      this.renderer.setSize(cw, ch, false);
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
    }
    $('wardrobeHint').textContent =
      'Купленные костюмы сохраняются навсегда. Переключение вида 1-е / 3-е лицо — кнопкой справа или F5.';
    this.avatarKey = ''; // пересобрать с актуальными .glb
    this.syncPoseButtons();
    this.render();
    const missingPlayers = PLAYER_OUTFITS.map((o) => 'player_' + o.id).filter((k) => !customModels[k]);
    if (missingPlayers.length) {
      loadCustomModels(missingPlayers)
        .then(() => {
          if (this.running) {
            this.avatarKey = '';
            this.render();
            this.G?.onOutfitChanged?.();
          }
        })
        .catch(() => {});
    }
    this.running = true;
    this.lastT = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastT) / 1000));
      this.lastT = now;
      if (!this.dragging) this.spinYaw += dt * 0.45;
      this.holder.rotation.y = this.spinYaw;
      if (this.avatar) {
        const isRun = this.pose === 'run';
        this.avatar.update(dt, {
          speed: isRun ? 5.6 : 0,
          sprint: isRun,
          crouch: false,
          onGround: true,
          pitch: 0,
          ads: 0,
        });
      }
      if (this.renderer) this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },

  close() {
    this.running = false;
    persist();
    persistWardrobe();
    this.G?.onOutfitChanged?.();
  },

  previewWeaponDef() {
    if (!this.showGun) return null;
    const activeId =
      this.G?.activeWeaponId?.() ||
      save.loadout.find((id) => id && WEAPON_MAP[id]?.cat !== 'melee') ||
      save.loadout.find(Boolean) ||
      'glock';
    return WEAPON_MAP[activeId] || WEAPON_MAP.glock;
  },

  updatePreviewWeapon() {
    if (this.avatar) this.avatar.setWeapon(this.previewWeaponDef());
  },

  render() {
    const eqOutfit = OUTFIT_MAP[wardrobe.equipped] || PLAYER_OUTFITS[0];
    $('wardrobeWallet').textContent = '$' + fmt(save.money);
    $('wardrobeCur').innerHTML = `Надето: <b>${eqOutfit.name}</b>`;

    const list = $('wardrobeList');
    list.innerHTML = '';
    for (const o of PLAYER_OUTFITS) {
      const owned = wardrobe.owned.includes(o.id);
      const isEq = wardrobe.equipped === o.id;
      const card = document.createElement('div');
      card.className =
        'wcard outfit-card' + (this.selected === o.id ? ' sel' : '') + (owned ? '' : ' locked');
      card.innerHTML = `
        <div>
          <div class="wc">${o.cat}</div>
          <div class="wn">${o.name}</div>
          <div class="odesc">${o.desc}</div>
        </div>
        ${
          isEq
            ? '<span class="equipped-tag">НАДЕТО</span>'
            : owned
              ? '<span class="owned">ОТКРЫТО</span>'
              : `<span class="wp">$${fmt(o.price)}</span>`
        }`;
      card.onclick = () => {
        this.selected = o.id;
        this.render();
      };
      list.appendChild(card);
    }
    this.renderDetail();
  },

  renderDetail() {
    const o = OUTFIT_MAP[this.selected] || PLAYER_OUTFITS[0];
    const hasGlb = !!customModels['player_' + o.id];
    const key = o.id + '|' + (hasGlb ? 'glb' : 'proc');
    if (this.avatarKey !== key) {
      this.holder.clear();
      this.avatar = clonePlayerModel(o, 1.76);
      this.holder.add(this.avatar.root);
      this.avatarKey = key;
    }
    this.updatePreviewWeapon();

    const owned = wardrobe.owned.includes(o.id);
    const isEq = wardrobe.equipped === o.id;
    const camIsThird = settings.cameraMode === 'third';

    let html = `<div class="cat">${o.cat}</div><h3>${o.name}</h3><p>${o.desc}</p><div class="actions">`;
    if (!owned) {
      html += `<button class="btn gold" id="buyOutfitBtn" ${save.money < o.price ? 'disabled' : ''}>Купить и надеть за $${fmt(o.price)}</button>`;
    } else if (!isEq) {
      html += `<button class="btn primary" id="equipOutfitBtn">Надеть костюм</button>`;
    } else {
      html += `<span style="color:#5dff8a;font-weight:700;font-size:13px;align-self:center">Этот костюм сейчас на вашем персонаже</span>`;
    }
    html += `<button class="btn small ${camIsThird ? 'primary' : ''}" id="toggleTpFromWardrobe">${camIsThird ? 'Вид: от 3-го лица' : 'Включить вид от 3-го лица'}</button>`;
    html += `</div>`;
    $('wardrobeInfo').innerHTML = html;

    const buyBtn = $('buyOutfitBtn');
    if (buyBtn)
      buyBtn.onclick = () => {
        if (save.money < o.price) return audio.denied();
        save.money -= o.price;
        if (!wardrobe.owned.includes(o.id)) wardrobe.owned.push(o.id);
        wardrobe.equipped = o.id;
        audio.buy();
        persist();
        persistWardrobe();
        this.G?.onOutfitChanged?.();
        this.hint(`Костюм «${o.name}» куплен и надет!`);
        this.render();
      };

    const eqBtn = $('equipOutfitBtn');
    if (eqBtn)
      eqBtn.onclick = () => {
        wardrobe.equipped = o.id;
        audio.uiClick();
        persistWardrobe();
        this.G?.onOutfitChanged?.();
        this.hint(`Надет костюм: «${o.name}»`);
        this.render();
      };

    const tpBtn = $('toggleTpFromWardrobe');
    if (tpBtn)
      tpBtn.onclick = () => {
        settings.cameraMode = settings.cameraMode === 'third' ? 'first' : 'third';
        saveSettings();
        ui.refreshSettings?.();
        ui.refreshGraphics?.();
        this.G?.applySettings?.('cameraMode');
        this.hint(
          settings.cameraMode === 'third' ? 'Включён вид от третьего лица!' : 'Включён вид от первого лица.',
        );
        this.render();
      };
  },

  hint(t) {
    $('wardrobeHint').textContent = t;
  },
};
