// =============================================================================
// Панель «Сезон»: пропуск, контракты, ежедневные награды, мастерство оружия,
// таблица рекордов и оформление профиля
// =============================================================================

import { bus } from '../core/bus.js';
import { profile } from '../core/store.js';
import { el, icon, esc, fmt, fmtTime, createPanel, confirmDialog, progressBar } from '../core/dom.js';
import { msToMidnight } from '../core/rng.js';
import { season } from '../season.js';
import { bounties } from '../bounties.js';
import { login, weekMult, LOGIN_CYCLE } from '../login.js';
import { records } from '../records.js';
import { mastery } from '../mastery.js';
import { cosmetics, unlockHint } from '../cosmetics.js';
import {
  SEASON,
  SEASON_TIERS,
  SEASON_TIER_XP,
  SEASON_BONUS_XP,
  SEASON_BONUS_CREDITS,
} from '../data/season-data.js';
import { TIERS, REROLL_COST } from '../data/bounties-data.js';
import { CAMOS, CAT_NAMES, CAT_ORDER, MASTERY_MAX, camoReqText } from '../data/mastery-data.js';
import { DIFFICULTY_NAMES, DIFFICULTY_ORDER, MAP_NAMES } from '../data/catalog.js';
import { MODES } from '../data/modes-data.js';
import { openPanel, refreshIfOpen } from './open.js';

let api = null;
const view = { recMode: 'all', recDiff: 'all', cat: 'pistol', weapon: null, tierPage: -1 };

function dur(ms) {
  const h = Math.floor(ms / 3600e3);
  const m = Math.floor((ms % 3600e3) / 60e3);
  return h ? `${h} ч ${m} мин` : `${m} мин`;
}

function weaponsOf(cat) {
  return ((typeof window !== 'undefined' && window.WEAPONS) || []).filter((w) => w.cat === cat);
}

// -------------------------------------------------------------- пропуск
function renderPass(body) {
  const st = season.state();
  const head = el('div', { class: 'fx-sp-head' });
  head.innerHTML = `
    <div class="fx-sp-tier"><small>Уровень</small><b>${st.tier}</b><span>из ${SEASON_TIERS}</span></div>
    <div class="fx-sp-info">
      <small>${esc(SEASON.name)}</small>
      <p>${esc(SEASON.desc)}</p>
      <div class="fx-sp-bar"><i style="width:${(st.frac * 100).toFixed(1)}%"></i></div>
      <div class="fx-sp-meta">
        <span>${st.tier >= SEASON_TIERS ? `Бонус: каждые ${fmt(SEASON_BONUS_XP)} опыта — ${SEASON_BONUS_CREDITS} кредитов` : `${fmt(st.into)} / ${fmt(SEASON_TIER_XP)} опыта до уровня ${st.tier + 1}`}</span>
        <span>${icon('clock')} осталось ${season.daysLeft()} дн.</span>
        ${st.boostRuns ? `<span class="fx-sp-boost">${icon('zap')} бустер ×1,5: ${st.boostRuns}</span>` : ''}
      </div>
    </div>`;
  const claimAll = el('button', {
    class: `btn ${st.unclaimed ? 'primary' : ''}`,
    html: `${icon('backpack')}<span>Забрать всё${st.unclaimed ? ` (${st.unclaimed})` : ''}</span>`,
  });
  claimAll.disabled = !st.unclaimed;
  claimAll.addEventListener('click', () => {
    season.claimAll();
    api.refresh();
  });
  head.appendChild(claimAll);
  body.appendChild(head);

  // лента наград по 10 уровней
  const page = view.tierPage >= 0 ? view.tierPage : Math.min(4, Math.floor(Math.max(0, st.tier - 1) / 10));
  const pager = el('div', { class: 'fx-chips fx-sp-pages' });
  for (let p = 0; p < SEASON_TIERS / 10; p++) {
    const b = el('button', {
      class: `fx-chip ${p === page ? 'active' : ''}`,
      text: `${p * 10 + 1}–${p * 10 + 10}`,
    });
    b.addEventListener('click', () => {
      view.tierPage = p;
      api.refresh();
    });
    pager.appendChild(b);
  }
  body.appendChild(pager);

  const track = el('div', { class: 'fx-sp-track' });
  for (let t = page * 10 + 1; t <= page * 10 + 10; t++) {
    const r = season.rewards[t - 1];
    const reached = t <= st.tier;
    const claimed = season.isClaimed(t);
    const card = el('div', {
      class: `fx-sp-card ${reached ? 'reached' : ''} ${claimed ? 'claimed' : ''} ${t % 5 === 0 ? 'big' : ''} r-${r.type}`,
    });
    card.innerHTML = `
      <div class="fx-sp-num">${t}</div>
      <div class="fx-sp-ico">${icon(season.rewardIcon(r))}</div>
      <div class="fx-sp-lbl">${esc(season.rewardLabel(r))}</div>`;
    if (reached && !claimed) {
      const b = el('button', { class: 'btn small primary', text: 'Забрать' });
      b.addEventListener('click', () => {
        season.claim(t);
        api.refresh();
      });
      card.appendChild(b);
    } else if (claimed)
      card.appendChild(el('div', { class: 'fx-sp-state', html: `${icon('check')} получено` }));
    else
      card.appendChild(
        el('div', { class: 'fx-sp-state', html: `${icon('lock')} ${fmt(t * SEASON_TIER_XP - st.xp)} оп.` }),
      );
    track.appendChild(card);
  }
  body.appendChild(track);
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('star')} Сезонный опыт начисляется вместе с обычным: убийства, волны, испытания, операции и контракты. Незабранные награды сгорают в конце сезона.`,
    }),
  );
}

// ------------------------------------------------------------- контракты
function renderBounties(body) {
  if (!bounties.enabled()) {
    const n = el('div', { class: 'fx-empty' });
    n.innerHTML = `${icon('target')}<p>Контракты отключены в настройках.</p>`;
    const b = el('button', { class: 'btn primary', text: 'Включить' });
    b.addEventListener('click', () => {
      profile.data.settings.bountiesOn = true;
      profile.save();
      bounties.ensure();
      api.refresh();
    });
    n.appendChild(b);
    body.appendChild(n);
    return;
  }
  bounties.ensure();
  const d = bounties.data();
  body.appendChild(
    el('div', {
      class: 'fx-sec-head',
      html: `<h3>Активные контракты</h3><span>Обновление через ${dur(bounties.msToRefresh())} · выполнено всего: ${d.done || 0} · заработано: ${fmt(d.credits || 0)} кр.</span>`,
    }),
  );
  const grid = el('div', { class: 'fx-bounties' });
  for (const b of bounties.list()) {
    const T = TIERS[b.tier];
    const cl = bounties.client(b);
    const tpl = bounties.tpl(b);
    const card = el('div', {
      class: `fx-bounty ${b.done ? 'done' : ''}`,
      style: { '--bc': T.color, '--cc': cl.color },
    });
    card.innerHTML = `
      <div class="fx-bounty-top"><i class="fx-bounty-tier">${esc(T.name)}</i>${tpl?.run ? '<i class="fx-bounty-run">за один забег</i>' : ''}</div>
      <div class="fx-bounty-client">${icon(cl.icon)}<span>${esc(cl.name)}</span></div>
      <h4>${esc(bounties.text(b))}</h4>
      <p>«${esc(tpl?.flavor || '')}»</p>
      ${progressBar(b.progress, b.goal)}
      <div class="fx-bounty-meta"><span>${fmt(b.progress)} / ${fmt(b.goal)}</span><span>${icon('coins')} ${b.credits} · ${icon('star')} ${fmt(b.xp)} XP</span></div>`;
    const row = el('div', { class: 'fx-btn-row' });
    if (b.done) {
      const c = el('button', { class: 'btn primary', html: `${icon('check')}<span>Сдать контракт</span>` });
      c.addEventListener('click', () => {
        bounties.claim(b.uid);
        api.refresh();
      });
      row.appendChild(c);
    } else {
      const r = el('button', {
        class: 'btn small',
        html: `${icon('refresh-cw')}<span>Заменить · ${REROLL_COST} кр.</span>`,
      });
      r.disabled = profile.data.credits < REROLL_COST;
      r.addEventListener('click', () => {
        if (bounties.reroll(b.uid)) api.refresh();
      });
      row.appendChild(r);
    }
    card.appendChild(row);
    grid.appendChild(card);
  }
  body.appendChild(grid);
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('target')} Выполненный контракт сдаётся вручную — тогда начисляется награда и сразу выдаётся новый. Невыполненные контракты заменяются каждые 20 часов.`,
    }),
  );
}

// ------------------------------------------------------ ежедневные награды
function renderLogin(body) {
  login.touch();
  const d = login.data();
  const can = login.canClaim();
  const k = weekMult(d.streak);
  const head = el('div', { class: 'fx-login-head' });
  head.innerHTML = `
    <div class="fx-stat-grid">
      <div class="fx-stat"><span>Серия</span><b>${d.streak}</b><small>дней подряд</small></div>
      <div class="fx-stat"><span>Всего входов</span><b>${d.total}</b><small>${login.nextMilestone() ? `до бонуса: ${login.nextMilestone().total - d.total}` : 'все бонусы получены'}</small></div>
      <div class="fx-stat"><span>Бонус серии</span><b>×${k.toFixed(1)}</b><small>+10% кредитов за неделю</small></div>
      <div class="fx-stat"><span>Следующий день</span><b>${dur(msToMidnight())}</b><small>до полуночи</small></div>
    </div>`;
  body.appendChild(head);
  const cal = el('div', { class: 'fx-login-cal' });
  for (const r of LOGIN_CYCLE) {
    const past = r.day < d.day || (r.day === d.day && !can && d.claimed === login.today());
    const today = r.day === d.day && can;
    const c = el('div', {
      class: `fx-login-day ${past ? 'past' : ''} ${today ? 'today' : ''} ${r.big ? 'big' : ''}`,
    });
    c.innerHTML = `<small>День ${r.day}</small><div class="fx-login-ico">${icon(r.icon)}</div><b>${Math.round(r.credits * k)} кр.</b><span>${esc(r.label.split(' · ').slice(1).join(' · ') || 'кредиты')}</span>${past ? `<i>${icon('check')}</i>` : ''}`;
    cal.appendChild(c);
  }
  body.appendChild(cal);
  const btn = el('button', {
    class: `btn ${can ? 'primary' : ''} fx-login-claim`,
    html: `${icon('backpack')}<span>${can ? `Забрать награду дня ${d.day}` : 'Награда на сегодня получена'}</span>`,
  });
  btn.disabled = !can;
  btn.addEventListener('click', () => {
    login.claim();
    api.refresh();
  });
  body.appendChild(btn);
  const ms = el('div', { class: 'fx-login-ms' });
  ms.innerHTML = `<h5>Бонусы за дни входа</h5>${login.milestones
    .map(
      (m) =>
        `<div class="${d.total >= m.total ? 'done' : ''}"><b>${m.total}</b><span>${esc(m.text)}</span><em>${fmt(m.credits)} кр.${m.tokens ? ` · ${m.tokens} очк.` : ''}</em></div>`,
    )
    .join('')}`;
  body.appendChild(ms);
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('clock')} Один пропущенный день прощается. Если пропустить два дня подряд, серия начнётся заново.`,
    }),
  );
}

// ------------------------------------------------------------ мастерство
function renderArsenal(body) {
  const sum = mastery.summary();
  const cats = el('div', { class: 'fx-chips' });
  for (const cat of CAT_ORDER) {
    const s = sum[cat];
    const b = el('button', {
      class: `fx-chip ${view.cat === cat ? 'active' : ''}`,
      html: `<span>${esc(CAT_NAMES[cat])}</span><i class="fx-badge">${s.gold}/${s.total}${s.diamond ? ' ◆' : ''}</i>`,
    });
    b.addEventListener('click', () => {
      view.cat = cat;
      view.weapon = null;
      api.refresh();
    });
    cats.appendChild(b);
  }
  body.appendChild(
    el('div', {
      class: 'fx-sec-head',
      html: `<h3>Мастерство оружия</h3><span>Уровней мастерства: ${mastery.totalLevels()} · категорий с «Алмазом»: ${mastery.diamondCats()}/${CAT_ORDER.length}${mastery.hasDark() ? ' · «Тёмная материя» открыта' : ''}</span>`,
    }),
  );
  body.appendChild(cats);
  const ws = weaponsOf(view.cat);
  if (!view.weapon || !ws.some((w) => w.id === view.weapon)) view.weapon = ws[0]?.id || null;
  const lay = el('div', { class: 'fx-arsenal' });
  const list = el('div', { class: 'fx-ars-list' });
  for (const w of ws) {
    const pr = mastery.progress(w.id);
    const camo = CAMOS.find((c) => c.id === mastery.camoOf(w.id));
    const b = el('button', {
      class: `fx-ars-w ${view.weapon === w.id ? 'active' : ''} ${mastery.hasGold(w.id) ? 'gold' : ''}`,
      html: `<span><b>${esc(w.name)}</b><small>${camo && camo.id !== 'none' ? esc(camo.name) : 'Заводской'}</small></span><i class="fx-ars-lv">${pr.level}<small>/${MASTERY_MAX}</small></i>${progressBar(pr.frac, 1)}`,
    });
    b.addEventListener('click', () => {
      view.weapon = w.id;
      api.refresh();
    });
    list.appendChild(b);
  }
  lay.appendChild(list);
  const det = el('div', { class: 'fx-ars-detail' });
  const w = ws.find((x) => x.id === view.weapon);
  if (w) {
    const st = mastery.stat(w.id);
    const pr = mastery.progress(w.id);
    det.innerHTML = `
      <div class="fx-ars-title"><h3>${esc(w.name)}</h3><span>Мастерство ${pr.level}/${MASTERY_MAX}${pr.need ? ` · ${pr.into}/${pr.need} до следующего` : ' · максимум'}</span></div>
      <div class="fx-stat-grid">
        <div class="fx-stat"><span>Убийства</span><b>${fmt(st.kills || 0)}</b></div>
        <div class="fx-stat"><span>В голову</span><b>${fmt(st.headshots || 0)}</b></div>
        <div class="fx-stat"><span>Точность</span><b>${st.shots ? Math.round(((st.hits || 0) / st.shots) * 100) : 0}%</b></div>
        <div class="fx-stat"><span>Выстрелы</span><b>${fmt(st.shots || 0)}</b></div>
      </div>
      <h5>Камуфляжи</h5>`;
    const grid = el('div', { class: 'fx-camos' });
    const cur = mastery.camoOf(w.id);
    for (const c of CAMOS) {
      const open = mastery.camoUnlocked(w.id, c.id);
      const sw = c.tint != null ? `#${c.tint.toString(16).padStart(6, '0')}` : 'transparent';
      const b = el('button', {
        class: `fx-camo ${open ? '' : 'locked'} ${cur === c.id ? 'active' : ''} ${c.anim ? 'anim-' + c.anim : ''}`,
        title: open ? c.desc : camoReqText(c, w.cat),
        html: `<i class="fx-camo-sw" style="--sw:${sw}">${open ? '' : icon('lock')}</i><b>${esc(c.name)}</b><small>${esc(open ? c.desc : camoReqText(c, w.cat))}</small>`,
      });
      if (open)
        b.addEventListener('click', () => {
          mastery.setCamo(w.id, c.id);
          api.refresh();
        });
      grid.appendChild(b);
    }
    det.appendChild(grid);
    det.appendChild(
      el('div', {
        class: 'fx-note',
        html: `${icon('crosshair')} Камуфляж применяется к оружию в руках сразу. «Золото» — максимальное мастерство и выстрелы в голову, «Алмаз» — золото на трёх видах оружия категории, «Тёмная материя» — алмаз в трёх категориях.`,
      }),
    );
  }
  lay.appendChild(det);
  body.appendChild(lay);
}

// --------------------------------------------------------------- рекорды
function modeName(id) {
  return MODES.find((m) => m.id === id)?.name || (id === 'survival' ? 'Выживание' : id);
}

function renderRecords(body) {
  const all = records.list();
  const bar = el('div', { class: 'fx-filterbar' });
  const mk = (label, cur, opts, onSel) => {
    const s = el('select', { class: 'fx-select', 'aria-label': label });
    for (const [v, t] of opts) s.appendChild(el('option', { value: v, text: t, selected: v === cur }));
    s.addEventListener('change', () => onSel(s.value));
    return s;
  };
  const modesUsed = [...new Set(all.map((r) => r.mode))];
  bar.append(
    mk('Режим', view.recMode, [['all', 'Все режимы'], ...modesUsed.map((m) => [m, modeName(m)])], (v) => {
      view.recMode = v;
      api.refresh();
    }),
    mk(
      'Сложность',
      view.recDiff,
      [['all', 'Любая сложность'], ...DIFFICULTY_ORDER.map((d) => [d, DIFFICULTY_NAMES[d]])],
      (v) => {
        view.recDiff = v;
        api.refresh();
      },
    ),
  );
  const clr = el('button', { class: 'btn small danger', html: `${icon('x')}<span>Очистить</span>` });
  clr.addEventListener('click', async () => {
    if (
      await confirmDialog(
        'Очистить таблицу?',
        'Все записи о забегах будут удалены. Карьера и достижения сохранятся.',
        { danger: true, ok: 'Очистить' },
      )
    ) {
      records.clear();
      api.refresh();
    }
  });
  bar.appendChild(clr);
  body.appendChild(bar);
  const rows = all.filter(
    (r) =>
      (view.recMode === 'all' || r.mode === view.recMode) &&
      (view.recDiff === 'all' || r.diff === view.recDiff),
  );
  if (!rows.length) {
    body.appendChild(
      el('div', { class: 'fx-empty', html: `${icon('trophy')}<p>Записей пока нет — сыграйте забег.</p>` }),
    );
    return;
  }
  const last = records.last?.row;
  const t = el('table', { class: 'fx-table fx-rec-table' });
  t.innerHTML = `<thead><tr><th>#</th><th>Очки</th><th>Волна</th><th>Убийства</th><th>Точность</th><th>Время</th><th>Режим</th><th>Сложность</th><th>Карта</th><th>Дата</th></tr></thead>
    <tbody>${rows
      .slice(0, 50)
      .map(
        (r, i) => `<tr class="${r === last ? 'last' : ''} ${i < 3 ? 'top' + (i + 1) : ''}">
          <td>${i + 1}</td><td><b>${fmt(r.score)}</b></td><td>${r.wave}</td><td>${fmt(r.kills)}</td><td>${r.acc}%</td>
          <td>${fmtTime(r.time)}</td><td>${esc(r.op ? 'Операция' : modeName(r.mode))}</td><td>${esc(DIFFICULTY_NAMES[r.diff] || r.diff)}</td>
          <td>${esc(MAP_NAMES?.[r.map] || r.map || '—')}</td><td>${new Date(r.t).toLocaleDateString('ru-RU')}</td></tr>`,
      )
      .join('')}</tbody>`;
  const wrap = el('div', { class: 'fx-table-wrap' });
  wrap.appendChild(t);
  body.appendChild(wrap);
}

// ------------------------------------------------------------ оформление
function renderCosmetics(body) {
  const prev = el('div', { class: 'fx-cos-preview', style: { '--fx-banner': cosmetics.bannerCss() } });
  prev.innerHTML = `<div class="fx-cos-name"><b>${esc(profile.data.name)}</b><span>${esc(cosmetics.titleName())}</span></div>`;
  body.appendChild(prev);
  for (const kind of ['title', 'banner']) {
    const items = cosmetics.list(kind);
    body.appendChild(
      el('div', {
        class: 'fx-sec-head',
        html: `<h3>${kind === 'title' ? 'Подписи' : 'Баннеры'}</h3><span>открыто ${items.filter((x) => x.owned).length} из ${items.length}</span>`,
      }),
    );
    const grid = el('div', { class: `fx-cos-grid ${kind}` });
    for (const it of items) {
      const b = el('button', {
        class: `fx-cos ${it.owned ? '' : 'locked'} ${it.equipped ? 'active' : ''}`,
        title: it.owned ? 'Выбрать' : unlockHint(kind, it.id),
        style: kind === 'banner' ? { '--fx-banner': it.css } : {},
        html: `${kind === 'banner' ? '<i class="fx-cos-sw"></i>' : ''}<b>${esc(it.name)}</b><small>${it.owned ? (it.equipped ? 'выбрано' : 'открыто') : esc(unlockHint(kind, it.id))}</small>`,
      });
      if (it.owned)
        b.addEventListener('click', () => {
          cosmetics.equip(kind, it.id);
          api.refresh();
        });
      grid.appendChild(b);
    }
    body.appendChild(grid);
  }
}

// ------------------------------------------------------------------ API
function tabs() {
  const st = season.state();
  return [
    { id: 'pass', label: 'Пропуск', icon: 'star', badge: st.unclaimed || '', render: renderPass },
    {
      id: 'bounties',
      label: 'Контракты',
      icon: 'target',
      badge: bounties.readyCount() || '',
      render: renderBounties,
    },
    {
      id: 'login',
      label: 'Ежедневно',
      icon: 'clock',
      badge: login.canClaim() ? '!' : '',
      render: renderLogin,
    },
    { id: 'arsenal', label: 'Мастерство', icon: 'crosshair', render: renderArsenal },
    { id: 'records', label: 'Рекорды', icon: 'trophy', render: renderRecords },
    { id: 'cosmetics', label: 'Оформление', icon: 'shirt', render: renderCosmetics },
  ];
}

export function ensureSeasonPanel() {
  if (api) return api;
  api = createPanel({ id: 'fxSeason', title: 'Сезон', kicker: SEASON.name, width: 'xwide' });
  api.setTabs(tabs());
  return api;
}

export function openSeason(tab) {
  const a = ensureSeasonPanel();
  const cur = a.active;
  a.setTabs(tabs());
  openPanel(a, tab || cur || 'pass');
}

/** Точка-уведомление на вкладке «Сезон» в меню. */
export function seasonBadge() {
  if (typeof document === 'undefined') return;
  const dot = document.querySelector('#menu [data-fx="season"] .fx-nav-dot');
  if (!dot) return;
  const n = season.state().unclaimed + bounties.readyCount() + (login.canClaim() ? 1 : 0);
  dot.classList.toggle('hidden', !n);
  dot.textContent = n > 9 ? '9+' : n ? String(n) : '';
}

export function initSeasonPanel() {
  const o = { owner: 'seasonPanel' };
  for (const ev of [
    'x:seasonClaim',
    'x:bounty',
    'x:loginClaim',
    'x:camo',
    'x:cosmeticEquip',
    'x:profileReplaced',
  ])
    bus.on(
      ev,
      () => {
        if (api && !api.root.classList.contains('hidden')) {
          const cur = api.active;
          api.setTabs(tabs());
          api.select(cur);
        }
      },
      o,
    );
  void refreshIfOpen;
}
