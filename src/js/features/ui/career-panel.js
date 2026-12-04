// =============================================================================
// Панель «Карьера»: профиль, достижения, испытания, навыки, обвесы, кодекс,
// статистика и история забегов.
// =============================================================================

import { bus } from '../core/bus.js';
import { profile } from '../core/store.js';
import {
  el,
  icon,
  esc,
  fmt,
  pct,
  fmtTime,
  createPanel,
  toast,
  progressBar,
  statCard,
  confirmDialog,
  barChart,
  lineChart,
} from '../core/dom.js';
import { formatDuration, msToMidnight, msToNextWeek } from '../core/rng.js';
import { progression, levelFromXp, roman, MAX_LEVEL, prestigeBonus } from '../progression.js';
import { achievements } from '../achievements.js';
import { ACHIEVEMENTS, ACH_CATEGORIES, TIER_REWARD } from '../data/achievements-data.js';
import { challenges, describe, iconFor } from '../challenges.js';
import { stats } from '../stats.js';
import { perks, branchPoints, totalPoints, canUpgrade } from '../perks.js';
import { PERKS, BRANCHES, ROW_COST, respecCost } from '../data/perks-data.js';
import { attachments, UNLOCK_LEVEL } from '../attachments.js';
import { SLOTS, attachmentsFor, fxText } from '../data/attachments-data.js';
import { codex } from '../codex.js';
import {
  ZOMBIES,
  ZOMBIE_MAP,
  CATEGORY_NAMES,
  CATEGORY_ICONS,
  DIFFICULTY_NAMES,
  MAP_NAMES,
} from '../data/catalog.js';
import { NOTES, WEAPON_LORE, MAP_LORE } from '../data/codex-data.js';
import { PERSON_LORE, INTEL } from '../data/codex-intel.js';
import { FIELD_REPORTS, FIELD_HINT } from '../data/codex-field.js';
import { MODE_MAP } from '../data/modes-data.js';
import { openPanel, refreshIfOpen } from './open.js';

let api = null;
const view = {
  achCat: 'all',
  achFilter: 'all',
  perkBranch: 'assault',
  attWeapon: null,
  attCat: 'rifle',
  codexSection: 'zombie',
  codexItem: null,
  statsTab: 'overview',
};

function weapons() {
  return (typeof window !== 'undefined' && window.WEAPONS) || [];
}

function weaponName(id) {
  return (typeof window !== 'undefined' && window.WEAPON_MAP?.[id]?.name) || id;
}

/** Шапка с уровнем, званием и валютами (общая для вкладок). */
function header() {
  const st = progression.state();
  const rk = st.rank;
  const box = el('div', { class: 'fx-prof-head' });
  box.innerHTML = `
    <div class="fx-rank-badge" style="--rc:${rk.color}">
      ${icon(rk.icon)}
      <b>${st.level}</b>
      ${st.prestige ? `<i class="fx-prestige">P${st.prestige}</i>` : ''}
    </div>
    <div class="fx-prof-main">
      <small>${esc(profile.data.name)}</small>
      <h3 style="color:${rk.color}">${esc(rk.name)}</h3>
      <div class="fx-prof-xp">
        ${progressBar(st.into, st.need, 'xp')}
        <span>${st.level >= MAX_LEVEL ? 'Максимальный уровень' : `${fmt(st.into)} / ${fmt(st.need)} XP`}</span>
      </div>
    </div>
    <div class="fx-wallets">
      <div class="fx-wallet" title="Кредиты — постоянная валюта за испытания и достижения">${icon('coins')}<b>${fmt(st.credits)}</b><small>кредитов</small></div>
      <div class="fx-wallet" title="Очки навыков — за каждый уровень">${icon('star')}<b>${st.tokens}</b><small>очк. навыков</small></div>
    </div>`;
  return box;
}

// ---------------------------------------------------------------------------
// Профиль
// ---------------------------------------------------------------------------
function renderProfile(body) {
  body.appendChild(header());
  const p = profile.data;
  const c = p.career;
  const s = stats.summary();
  const grid = el('div', { class: 'fx-stat-grid' });
  grid.innerHTML = [
    statCard('Всего убийств', fmt(c.kills), `${fmt(c.headshots)} в голову`),
    statCard('Забегов', fmt(c.runs), `лучшая волна ${c.bestWave || 0}`),
    statCard('Время в игре', fmtTime(c.timePlayed), `${s.kpm.toFixed(1)} убийств/мин`),
    statCard('Точность стрельбы', `${Math.round(s.acc * 100)}%`, `${fmt(c.hits)} из ${fmt(c.shots)}`),
    statCard(
      'Достижения',
      `${achievements.count()}/${achievements.total()}`,
      `${pct(achievements.count(), achievements.total())}%`,
    ),
    statCard('Кодекс', `${codex.count()}/${codex.total()}`, 'записей открыто'),
    statCard(
      'Любимое оружие',
      s.favWeapon ? esc(weaponName(s.favWeapon)) : '—',
      s.favWeapon ? `${fmt(s.favKills)} убийств` : '',
    ),
    statCard(
      'Главный враг',
      s.nemesis ? esc(ZOMBIE_MAP[s.nemesis]?.name || s.nemesis) : '—',
      s.nemesis ? `уничтожено ${fmt(s.nemesisKills)}` : '',
    ),
  ].join('');
  body.appendChild(grid);

  // престиж
  const lv = levelFromXp(p.xp).level;
  const pr = el('div', { class: 'fx-card fx-prestige-card' });
  const canP = progression.canPrestige();
  pr.innerHTML = `
    <div class="fx-card-ico">${icon('crown')}</div>
    <div class="fx-card-txt">
      <b>Престиж ${p.prestige ? roman(p.prestige) : '—'}</b>
      <span>${canP ? 'Вы достигли вершины. Сбросьте уровень, чтобы получить знак престижа, +3 очка навыков, 2000 кредитов и +5% опыта навсегда.' : `Доступен на ${MAX_LEVEL} уровне (сейчас ${lv}). Бонус к опыту: +${Math.round((prestigeBonus(p.prestige) - 1) * 100)}%.`}</span>
    </div>`;
  const pb = el('button', {
    class: `btn ${canP ? 'primary' : 'ghost'}`,
    text: 'Получить престиж',
    disabled: !canP,
  });
  pb.addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Престиж',
      'Уровень сбросится до 1, навыки, обвесы и достижения сохранятся. Продолжить?',
      { ok: 'Престиж' },
    );
    if (ok && progression.prestige()) api.refresh();
  });
  pr.appendChild(pb);
  body.appendChild(pr);

  // ближайшие достижения
  const near = achievements.nearest(4);
  if (near.length) {
    const sec = el('div', { class: 'fx-section' }, [el('h4', { text: 'Ближайшие достижения' })]);
    for (const { a, p: prog } of near) {
      sec.appendChild(
        el('div', {
          class: 'fx-row',
          html: `${icon(a.icon || 'trophy')}<div class="fx-row-main"><b>${esc(a.name)}</b><small>${esc(a.desc)}</small>${progressBar(prog, 1)}</div><span class="fx-row-val">${achievements.progressText(a)}</span>`,
        }),
      );
    }
    body.appendChild(sec);
  }

  // испытания (кратко)
  const ch = challenges.all();
  const sec2 = el('div', { class: 'fx-section' }, [el('h4', { text: 'Испытания дня' })]);
  for (const x of ch.filter((q) => q.kind === 'daily')) {
    sec2.appendChild(
      el('div', {
        class: `fx-row ${x.done ? 'done' : ''}`,
        html: `${icon(iconFor(x))}<div class="fx-row-main"><b>${esc(describe(x))}</b>${progressBar(x.progress, x.goal)}</div><span class="fx-row-val">${x.claimed ? icon('check') : `${fmt(x.progress)}/${fmt(x.goal)}`}</span>`,
      }),
    );
  }
  const more = el('button', {
    class: 'btn ghost sm',
    text: 'Все испытания',
    onclick: () => api.select('challenges'),
  });
  sec2.appendChild(more);
  body.appendChild(sec2);
}

// ---------------------------------------------------------------------------
// Достижения
// ---------------------------------------------------------------------------
function renderAchievements(body) {
  const total = achievements.total();
  const got = achievements.count();
  const top = el('div', { class: 'fx-ach-top' });
  top.innerHTML = `
    <div class="fx-ach-ring" style="--p:${(got / total) * 100}">
      <b>${got}</b><small>из ${total}</small>
    </div>
    <div class="fx-ach-tiers">${Object.entries(TIER_REWARD)
      .map(([t, r]) => {
        const all = ACHIEVEMENTS.filter((a) => a.tier === t);
        const n = all.filter((a) => achievements.isUnlocked(a.id)).length;
        return `<div class="fx-tier ${t}"><i></i><span>${r.label}</span><b>${n}/${all.length}</b></div>`;
      })
      .join('')}</div>`;
  body.appendChild(top);

  const filters = el('div', { class: 'fx-chips' });
  const cats = [
    ['all', 'Все', 'layers'],
    ...Object.entries(ACH_CATEGORIES).map(([k, v]) => [k, v.name, v.icon]),
  ];
  for (const [id, name, ic] of cats) {
    const b = el('button', {
      class: `fx-chip ${view.achCat === id ? 'active' : ''}`,
      html: `${icon(ic)}<span>${esc(name)}</span>`,
    });
    b.addEventListener('click', () => {
      view.achCat = id;
      api.refresh();
    });
    filters.appendChild(b);
  }
  const state = el('div', { class: 'fx-chips right' });
  for (const [id, name] of [
    ['all', 'Все'],
    ['open', 'Получены'],
    ['locked', 'Не получены'],
  ]) {
    const b = el('button', { class: `fx-chip sm ${view.achFilter === id ? 'active' : ''}`, text: name });
    b.addEventListener('click', () => {
      view.achFilter = id;
      api.refresh();
    });
    state.appendChild(b);
  }
  body.appendChild(el('div', { class: 'fx-filterbar' }, [filters, state]));

  const list = el('div', { class: 'fx-ach-grid' });
  const items = ACHIEVEMENTS.filter((a) => view.achCat === 'all' || a.category === view.achCat).filter(
    (a) => {
      const u = achievements.isUnlocked(a.id);
      return view.achFilter === 'all' || (view.achFilter === 'open' ? u : !u);
    },
  );
  for (const a of items) {
    const u = achievements.isUnlocked(a.id);
    const hide = a.hidden && !u;
    const prog = achievements.progress(a);
    const rw = TIER_REWARD[a.tier] || TIER_REWARD.bronze;
    const date = u ? new Date(profile.data.achievements[a.id].t).toLocaleDateString('ru-RU') : '';
    list.appendChild(
      el('div', {
        class: `fx-ach ${a.tier} ${u ? 'unlocked' : 'locked'}`,
        html: `
          <div class="fx-ach-ico">${icon(hide ? 'lock' : a.icon || 'trophy')}</div>
          <div class="fx-ach-txt">
            <b>${hide ? 'Секретное достижение' : esc(a.name)}</b>
            <small>${hide ? 'Условие откроется после получения' : esc(a.desc)}</small>
            ${!u && a.kind === 'career' ? `${progressBar(prog, 1)}<em>${achievements.progressText(a)}</em>` : ''}
          </div>
          <div class="fx-ach-rw">${u ? `${icon('check')}<small>${date}</small>` : `<small>+${rw.xp} XP</small><small>+${rw.credits} кр.</small>`}</div>`,
      }),
    );
  }
  if (!items.length) list.appendChild(el('div', { class: 'fx-empty', text: 'Нет достижений по фильтру' }));
  body.appendChild(list);
}

// ---------------------------------------------------------------------------
// Испытания
// ---------------------------------------------------------------------------
function renderChallenges(body) {
  const all = challenges.all();
  const c = profile.data.challenges;
  for (const kind of ['daily', 'weekly']) {
    const list = all.filter((x) => x.kind === kind);
    const left = kind === 'daily' ? msToMidnight() : msToNextWeek();
    const sec = el('div', { class: 'fx-section' });
    sec.appendChild(
      el('div', {
        class: 'fx-sec-head',
        html: `<h4>${kind === 'daily' ? 'Ежедневные' : 'Еженедельные'}</h4><span class="fx-timer">${icon('clock')} обновление через ${formatDuration(left)}</span>`,
      }),
    );
    list.forEach((x, idx) => {
      const card = el('div', {
        class: `fx-chal ${x.done ? 'done' : ''} ${x.claimed ? 'claimed' : ''} ${kind}`,
      });
      card.innerHTML = `
        <div class="fx-chal-ico">${icon(iconFor(x))}</div>
        <div class="fx-chal-main">
          <b>${esc(describe(x))}</b>
          ${progressBar(x.progress, x.goal)}
          <small>${fmt(x.progress)} / ${fmt(x.goal)}</small>
        </div>
        <div class="fx-chal-rw"><span>${icon('star')} ${fmt(x.reward.xp)} XP</span><span>${icon('coins')} ${fmt(x.reward.credits)}</span></div>`;
      const btns = el('div', { class: 'fx-chal-btns' });
      if (x.done && !x.claimed) {
        const b = el('button', { class: 'btn primary sm', text: 'Получить' });
        b.addEventListener('click', () => {
          challenges.claim(kind, idx);
          api.refresh();
          updateBadges();
        });
        btns.appendChild(b);
      } else if (x.claimed)
        btns.appendChild(el('span', { class: 'fx-claimed', html: `${icon('check')} Получено` }));
      else if (kind === 'daily' && !c.rerollUsed) {
        const b = el('button', {
          class: 'btn ghost sm',
          html: `${icon('refresh-cw')}<span>Заменить</span>`,
          title: 'Один раз в день',
        });
        b.addEventListener('click', () => {
          if (challenges.reroll(idx)) api.refresh();
        });
        btns.appendChild(b);
      }
      card.appendChild(btns);
      sec.appendChild(card);
    });
    body.appendChild(sec);
  }
  const car = profile.data.career;
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('trophy')} Выполнено ежедневных: <b>${car.dailyDone || 0}</b> · еженедельных: <b>${car.weeklyDone || 0}</b>. Прогресс засчитывается во всех режимах.`,
    }),
  );
}

// ---------------------------------------------------------------------------
// Навыки
// ---------------------------------------------------------------------------
function renderPerks(body) {
  const p = profile.data;
  const top = el('div', { class: 'fx-perk-top' });
  top.innerHTML = `<div class="fx-wallet big">${icon('star')}<b>${p.tokens}</b><small>свободных очков</small></div>
    <div class="fx-perk-sum">Вложено: <b>${totalPoints(p.perks)}</b> · Очки даются за каждый уровень, на кратных 10 — два.</div>`;
  const respec = el('button', {
    class: 'btn ghost sm',
    html: `${icon('refresh-cw')}<span>Сбросить навыки</span>`,
  });
  respec.addEventListener('click', async () => {
    const spent = totalPoints(p.perks);
    if (!spent) return toast({ kind: 'info', icon: 'star', title: 'Навыки ещё не изучены' });
    const ok = await confirmDialog(
      'Сброс навыков',
      `Вернуть ${spent} очк. за ${respecCost(spent)} кредитов?`,
      { ok: 'Сбросить' },
    );
    if (!ok) return;
    const r = perks.respec();
    if (!r.ok) toast({ kind: 'warn', icon: 'coins', title: 'Не удалось', text: r.reason });
    api.refresh();
  });
  top.appendChild(respec);
  body.appendChild(top);

  const tabs = el('div', { class: 'fx-branch-tabs' });
  for (const b of BRANCHES) {
    const n = branchPoints(p.perks, b.id);
    const t = el('button', {
      class: `fx-branch-tab ${view.perkBranch === b.id ? 'active' : ''}`,
      style: { '--bc': b.color },
      html: `${icon(b.icon)}<span><b>${esc(b.name)}</b><small>${n} очк.</small></span>`,
    });
    t.addEventListener('click', () => {
      view.perkBranch = b.id;
      api.refresh();
    });
    tabs.appendChild(t);
  }
  body.appendChild(tabs);

  const br = BRANCHES.find((b) => b.id === view.perkBranch);
  body.appendChild(el('p', { class: 'fx-branch-desc', text: br.desc }));
  const tree = el('div', { class: 'fx-tree', style: { '--bc': br.color } });
  const have = branchPoints(p.perks, br.id);
  for (let row = 0; row < 4; row++) {
    const need = row * ROW_COST;
    const unlocked = have >= need;
    const r = el('div', { class: `fx-tree-row ${unlocked ? '' : 'locked'}` });
    r.appendChild(
      el('div', {
        class: 'fx-tree-req',
        html: unlocked
          ? `${icon('check')}<span>Ряд ${row + 1}</span>`
          : `${icon('lock')}<span>${need} очк.</span>`,
      }),
    );
    for (const pk of PERKS.filter((x) => x.branch === br.id && x.row === row)) {
      const l = p.perks[pk.id] || 0;
      const chk = canUpgrade(p.perks, p.tokens, pk.id);
      const node = el('button', {
        class: `fx-perk ${l ? 'has' : ''} ${l >= pk.max ? 'max' : ''} ${chk.ok ? 'can' : ''}`,
        title: chk.ok ? 'Нажмите, чтобы изучить' : chk.reason,
      });
      node.innerHTML = `
        <div class="fx-perk-ico">${icon(pk.icon)}</div>
        <b>${esc(pk.name)}</b>
        <small>${esc(pk.desc(Math.max(1, l), pk))}</small>
        <div class="fx-perk-pips">${Array.from({ length: pk.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div>
        ${l < pk.max ? `<em>След.: ${esc(pk.desc(l + 1, pk))}</em>` : '<em>Максимум</em>'}`;
      node.addEventListener('click', () => {
        const res = perks.upgrade(pk.id);
        if (!res.ok)
          toast({ kind: 'warn', icon: 'lock', title: 'Нельзя изучить', text: res.reason, time: 2200 });
        api.refresh();
      });
      r.appendChild(node);
    }
    tree.appendChild(r);
  }
  body.appendChild(tree);
}

// ---------------------------------------------------------------------------
// Обвесы
// ---------------------------------------------------------------------------
function renderAttachments(body) {
  const lv = levelFromXp(profile.data.xp).level;
  if (lv < UNLOCK_LEVEL) {
    body.appendChild(
      el('div', {
        class: 'fx-empty big',
        html: `${icon('lock')}<b>Обвесы откроются на ${UNLOCK_LEVEL} уровне</b><span>Сейчас: ${lv}. Убивайте заражённых и проходите волны, чтобы получать опыт.</span>`,
      }),
    );
    return;
  }
  const ws = weapons().filter((w) => w.cat !== 'melee');
  const cats = [...new Set(ws.map((w) => w.cat))];
  const chips = el('div', { class: 'fx-chips' });
  for (const cat of cats) {
    const b = el('button', {
      class: `fx-chip ${view.attCat === cat ? 'active' : ''}`,
      html: `${icon(CATEGORY_ICONS[cat] || 'crosshair')}<span>${esc(CATEGORY_NAMES[cat] || cat)}</span>`,
    });
    b.addEventListener('click', () => {
      view.attCat = cat;
      view.attWeapon = null;
      api.refresh();
    });
    chips.appendChild(b);
  }
  body.appendChild(chips);
  const layout = el('div', { class: 'fx-att-layout' });
  const list = el('div', { class: 'fx-att-weapons' });
  const inCat = ws.filter((w) => w.cat === view.attCat);
  if (!view.attWeapon || !inCat.some((w) => w.id === view.attWeapon)) view.attWeapon = inCat[0]?.id;
  for (const w of inCat) {
    const k = attachments.killsWith(w.id);
    const eqn = Object.keys(attachments.equippedFor(w.id)).length;
    const b = el('button', {
      class: `fx-att-w ${view.attWeapon === w.id ? 'active' : ''}`,
      html: `<b>${esc(w.name)}</b><small>${fmt(k)} убийств · ${eqn}/${SLOTS.length}</small>`,
    });
    b.addEventListener('click', () => {
      view.attWeapon = w.id;
      api.refresh();
    });
    list.appendChild(b);
  }
  layout.appendChild(list);
  const det = el('div', { class: 'fx-att-detail' });
  const w = ws.find((x) => x.id === view.attWeapon);
  if (w) {
    const kills = attachments.killsWith(w.id);
    const tot = attachments.totals(w.id);
    det.appendChild(
      el('div', {
        class: 'fx-att-head',
        html: `<h3>${esc(w.name)}</h3><span>${fmt(kills)} убийств · ${icon('coins')} ${fmt(profile.data.credits)} кредитов</span>
          <div class="fx-att-tot">${Object.entries(tot)
            .map(
              ([k2, v]) =>
                `<i>${esc({ recoil: 'Отдача', spread: 'Разброс', damageDealt: 'Урон', adsSpeed: 'Прицеливание', reloadTime: 'Перезарядка' }[k2] || k2)} ${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)}%</i>`,
            )
            .join('')}</div>`,
      }),
    );
    const all = attachmentsFor(w);
    for (const slot of SLOTS) {
      const items = all.filter((a) => a.slot === slot.id);
      if (!items.length) continue;
      const sec = el('div', { class: 'fx-att-slot' }, [
        el('h5', { html: `${icon(slot.icon)}${esc(slot.name)}` }),
      ]);
      const row = el('div', { class: 'fx-att-items' });
      for (const a of items) {
        const st = attachments.stateOf(w.id, a.id);
        const card = el('div', { class: `fx-att ${st}` });
        const fx = fxText(a)
          .map((f) => `<i class="${f.positive ? 'pos' : 'neg'}">${esc(f.label)} ${f.value}</i>`)
          .join('');
        card.innerHTML = `<b>${esc(a.name)}</b><small>${esc(a.desc)}</small><div class="fx-att-fx">${fx}</div>`;
        let btn;
        if (st === 'locked') {
          card.appendChild(
            el('div', { class: 'fx-att-lock', html: `${icon('lock')} ${fmt(kills)}/${a.kills} убийств` }),
          );
          card.insertAdjacentHTML('beforeend', progressBar(kills, a.kills));
        } else if (st === 'buyable') {
          btn = el('button', { class: 'btn primary sm', html: `${icon('coins')}<span>${a.price}</span>` });
          btn.addEventListener('click', () => {
            const r = attachments.buy(w.id, a.id);
            if (!r.ok) toast({ kind: 'warn', icon: 'coins', title: 'Не удалось купить', text: r.reason });
            api.refresh();
          });
        } else {
          btn = el('button', {
            class: `btn ${st === 'equipped' ? 'ghost' : 'primary'} sm`,
            text: st === 'equipped' ? 'Снять' : 'Установить',
          });
          btn.addEventListener('click', () => {
            attachments.equip(w.id, a.id);
            api.refresh();
          });
        }
        if (btn) card.appendChild(btn);
        row.appendChild(card);
      }
      sec.appendChild(row);
      det.appendChild(sec);
    }
  }
  layout.appendChild(det);
  body.appendChild(layout);
}

// ---------------------------------------------------------------------------
// Кодекс
// ---------------------------------------------------------------------------
function codexItems(section) {
  if (section === 'zombie') return ZOMBIES.map((z) => ({ id: z.id, name: z.name }));
  if (section === 'weapon') return Object.keys(WEAPON_LORE).map((id) => ({ id, name: weaponName(id) }));
  if (section === 'map')
    return Object.keys(MAP_NAMES).map((id) => ({ id, name: MAP_LORE[id]?.name || MAP_NAMES[id] }));
  if (section === 'person') return Object.entries(PERSON_LORE).map(([id, l]) => ({ id, name: l.name }));
  if (section === 'intel') return Object.entries(INTEL).map(([id, l]) => ({ id, name: l.title }));
  if (section === 'field') return Object.entries(FIELD_REPORTS).map(([id, l]) => ({ id, name: l.title }));
  return NOTES.map((n, i) => ({ id: i, name: n.title }));
}

function renderCodex(body) {
  const tabs = el('div', { class: 'fx-chips' });
  for (const s of codex.sections) {
    const n = codex.count(s.id);
    const tot = codexItems(s.id).length;
    const b = el('button', {
      class: `fx-chip ${view.codexSection === s.id ? 'active' : ''}`,
      html: `${icon(s.icon)}<span>${esc(s.name)}</span><i class="fx-badge">${n}/${tot}</i>`,
    });
    b.addEventListener('click', () => {
      view.codexSection = s.id;
      view.codexItem = null;
      api.refresh();
    });
    tabs.appendChild(b);
  }
  body.appendChild(tabs);
  const layout = el('div', { class: 'fx-codex' });
  const list = el('div', { class: 'fx-codex-list' });
  const items = codexItems(view.codexSection);
  if (view.codexItem === null)
    view.codexItem = items.find((it) => codex.has(view.codexSection, it.id))?.id ?? null;
  for (const it of items) {
    const has = codex.has(view.codexSection, it.id);
    const b = el('button', {
      class: `fx-codex-item ${has ? '' : 'locked'} ${String(view.codexItem) === String(it.id) ? 'active' : ''}`,
      html: `${icon(has ? 'eye' : 'lock')}<span>${has ? esc(it.name) : '???'}</span>`,
      disabled: !has,
    });
    b.addEventListener('click', () => {
      view.codexItem = it.id;
      api.refresh();
    });
    list.appendChild(b);
  }
  layout.appendChild(list);
  const det = el('div', { class: 'fx-codex-entry' });
  if (view.codexItem !== null && codex.has(view.codexSection, view.codexItem)) {
    const e = codex.entry(view.codexSection, view.codexItem);
    det.innerHTML = `
      <small class="fx-kicker">${esc(e.kicker)}</small>
      <h3>${esc(e.title)}</h3>
      ${e.text.map((t) => `<p>${esc(t)}</p>`).join('')}
      ${e.tips?.length ? `<h5>${icon('target')} Тактика</h5><ul>${e.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${e.stat ? `<div class="fx-codex-stat">${esc(e.stat)}</div>` : ''}`;
  } else {
    det.innerHTML = `<div class="fx-empty big">${icon('lock')}<b>Запись не открыта</b><span>${
      view.codexSection === 'note'
        ? 'Записки выживших изредка выпадают из заражённых. Ищите светящиеся листки на земле.'
        : view.codexSection === 'map'
          ? 'Сыграйте на карте, чтобы открыть её описание.'
          : view.codexSection === 'person'
            ? 'Позывной откроется, когда вы впервые услышите его в радиоэфире.'
            : view.codexSection === 'intel'
              ? 'Выполните операцию, чтобы получить разведданные.'
              : view.codexSection === 'field'
                ? FIELD_HINT
                : 'Уничтожьте заражённого или убейте врага этим оружием, чтобы открыть запись.'
    }</span></div>`;
  }
  layout.appendChild(det);
  body.appendChild(layout);
}

// ---------------------------------------------------------------------------
// Статистика
// ---------------------------------------------------------------------------
function renderStats(body) {
  const sub = el('div', { class: 'fx-chips' });
  for (const [id, name, ic] of [
    ['overview', 'Обзор', 'gauge'],
    ['weapons', 'Оружие', 'crosshair'],
    ['zombies', 'Заражённые', 'skull'],
    ['history', 'История', 'clock'],
  ]) {
    const b = el('button', {
      class: `fx-chip ${view.statsTab === id ? 'active' : ''}`,
      html: `${icon(ic)}<span>${name}</span>`,
    });
    b.addEventListener('click', () => {
      view.statsTab = id;
      api.refresh();
    });
    sub.appendChild(b);
  }
  body.appendChild(sub);
  const c = profile.data.career;
  if (view.statsTab === 'overview') {
    const s = stats.summary();
    const grid = el('div', { class: 'fx-stat-grid' });
    grid.innerHTML = [
      statCard('Убийств', fmt(c.kills)),
      statCard('В голову', fmt(c.headshots), `${Math.round(s.hsr * 100)}%`),
      statCard('Боссов', fmt(c.bossKills), `Повелителей: ${fmt(c.overlordKills)}`),
      statCard('Пройдено волн', fmt(c.wavesCleared), `без урона: ${fmt(c.flawlessWaves)}`),
      statCard('Лучшая волна', c.bestWave || 0),
      statCard('Лучший счёт', fmt(c.bestScore)),
      statCard('Лучшая серия', fmt(c.longestStreak)),
      statCard('Смертей', fmt(c.deaths)),
      statCard('Заработано', `$${fmt(c.money)}`),
      statCard('Выстрелов', fmt(c.shots), `${Math.round(s.acc * 100)}% точность`),
      statCard('Гранат', fmt(c.grenades)),
      statCard('Аптечек', fmt(c.medkits)),
      statCard('Ближний бой', fmt(c.meleeKills), 'убийств'),
      statCard('Операций', fmt(c.opsCompleted || 0), `звёзд: ${window.ZS?.operations?.totalStars?.() || 0}`),
      statCard('События волн', fmt(c.eventsSurvived || 0), 'пережито'),
      statCard('Контрактов', fmt(c.bountiesDone || 0), 'сдано'),
      statCard('Тайников', fmt(c.cachesFound || 0), `зон удержано: ${fmt(c.zonesDefended || 0)}`),
      statCard('Радиоэфир', fmt(c.radioHeard || 0), 'реплик услышано'),
      statCard('Фотографий', fmt(c.photos || 0), 'в фоторежиме'),
      statCard('Взрывами', fmt(c.explosiveKills), 'убийств'),
      statCard('Огнём', fmt(c.fireKills), 'убийств'),
      statCard('Турелями', fmt(c.turretKills), 'убийств'),
      statCard('Грузов', fmt(c.airdrops), 'вскрыто'),
      statCard('Время', fmtTime(c.timePlayed)),
    ].join('');
    body.appendChild(grid);
    // по категориям
    const cats = Object.keys(CATEGORY_NAMES);
    const vals = cats.map((k) => c.byCategory?.[k] || 0);
    const sec = el('div', { class: 'fx-section' }, [el('h4', { text: 'Убийства по типам оружия' })]);
    const cv = el('canvas', { class: 'fx-chart' });
    sec.appendChild(cv);
    body.appendChild(sec);
    requestAnimationFrame(() =>
      barChart(cv, vals, { labels: cats.map((k) => CATEGORY_NAMES[k].split(' ')[0]) }),
    );
    // по сложности и режимам
    const sec2 = el('div', { class: 'fx-section two' });
    const d = el('div', {}, [el('h4', { text: 'Сложность' })]);
    for (const k of Object.keys(DIFFICULTY_NAMES)) {
      const v = c.byDifficulty?.[k] || {};
      d.appendChild(
        el('div', {
          class: 'fx-kv',
          html: `<span>${DIFFICULTY_NAMES[k]}</span><b>${v.runs || 0} забегов · волна ${v.bestWave || 0}</b>`,
        }),
      );
    }
    const m = el('div', {}, [el('h4', { text: 'Режимы' })]);
    for (const [k, v] of Object.entries(c.byMode || {})) {
      m.appendChild(
        el('div', {
          class: 'fx-kv',
          html: `<span>${esc(MODE_MAP[k]?.name || k)}</span><b>${v.runs || 0} забегов · волна ${v.bestWave || 0}</b>`,
        }),
      );
    }
    sec2.append(d, m);
    body.appendChild(sec2);
  } else if (view.statsTab === 'weapons') {
    const rows = weapons()
      .map((w) => ({ w, s: c.byWeapon?.[w.id] || {} }))
      .sort((a, b) => (b.s.kills || 0) - (a.s.kills || 0));
    const table = el('table', { class: 'fx-table' });
    table.innerHTML = `<thead><tr><th>Оружие</th><th>Убийств</th><th>В голову</th><th>Выстрелов</th><th>Точность</th></tr></thead>`;
    const tb = el('tbody');
    for (const { w, s } of rows) {
      const acc = s.shots ? Math.round(((s.hits || 0) / s.shots) * 100) : 0;
      tb.appendChild(
        el('tr', {
          class: s.kills ? '' : 'dim',
          html: `<td>${icon(CATEGORY_ICONS[w.cat] || 'crosshair')} ${esc(w.name)}</td><td>${fmt(s.kills)}</td><td>${fmt(s.headshots)}</td><td>${fmt(s.shots)}</td><td>${w.cat === 'melee' ? '—' : acc + '%'}</td>`,
        }),
      );
    }
    table.appendChild(tb);
    body.appendChild(table);
  } else if (view.statsTab === 'zombies') {
    const grid = el('div', { class: 'fx-zgrid' });
    const max = Math.max(1, ...ZOMBIES.map((z) => c.byZombie?.[z.id] || 0));
    for (const z of ZOMBIES) {
      const k = c.byZombie?.[z.id] || 0;
      grid.appendChild(
        el('div', {
          class: `fx-zrow ${z.boss ? 'boss' : ''}`,
          html: `<span>${esc(z.name)}</span>${progressBar(k, max)}<b>${fmt(k)}</b>`,
        }),
      );
    }
    body.appendChild(grid);
  } else {
    const h = [...(c.history || [])].reverse();
    if (!h.length) {
      body.appendChild(el('div', { class: 'fx-empty', text: 'Ещё нет забегов' }));
      return;
    }
    const sec = el('div', { class: 'fx-section' }, [el('h4', { text: 'Динамика: волна и убийства' })]);
    const cv = el('canvas', { class: 'fx-chart' });
    sec.appendChild(cv);
    body.appendChild(sec);
    const chron = [...c.history];
    requestAnimationFrame(() =>
      lineChart(cv, [chron.map((r) => r.wave), chron.map((r) => r.kills / 10)], {
        labels: ['Волна', 'Убийства ÷10'],
      }),
    );
    const table = el('table', { class: 'fx-table' });
    table.innerHTML = `<thead><tr><th>Дата</th><th>Режим</th><th>Карта</th><th>Сложн.</th><th>Волна</th><th>Убийств</th><th>Точн.</th><th>Время</th><th>Счёт</th></tr></thead>`;
    const tb = el('tbody');
    for (const r of h) {
      tb.appendChild(
        el('tr', {
          html: `<td>${new Date(r.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
            <td>${esc(MODE_MAP[r.mode]?.name || r.mode || '—')}</td><td>${esc(MAP_NAMES[r.map] || r.map || '—')}</td>
            <td>${esc(DIFFICULTY_NAMES[r.diff] || r.diff || '—')}</td><td>${r.wave}</td><td>${fmt(r.kills)}</td><td>${r.acc}%</td>
            <td>${fmtTime(r.time)}</td><td>${fmt(r.score)}</td>`,
        }),
      );
    }
    table.appendChild(tb);
    body.appendChild(table);
  }
}

// ---------------------------------------------------------------------------
// Панель
// ---------------------------------------------------------------------------
function tabs() {
  const unclaimed = challenges.unclaimedCount();
  const tokens = profile.data.tokens;
  return [
    { id: 'profile', label: 'Профиль', icon: 'user', render: renderProfile },
    { id: 'achievements', label: 'Достижения', icon: 'trophy', render: renderAchievements },
    {
      id: 'challenges',
      label: 'Испытания',
      icon: 'target',
      render: renderChallenges,
      badge: unclaimed || '',
    },
    { id: 'perks', label: 'Навыки', icon: 'star', render: renderPerks, badge: tokens || '' },
    { id: 'attachments', label: 'Обвесы', icon: 'sliders-horizontal', render: renderAttachments },
    { id: 'codex', label: 'Кодекс', icon: 'eye', render: renderCodex },
    { id: 'stats', label: 'Статистика', icon: 'gauge', render: renderStats },
  ];
}

export function ensureCareerPanel() {
  if (api) return api;
  api = createPanel({
    id: 'fxCareer',
    title: 'Карьера',
    kicker: 'Оперативник · личное дело',
    width: 'xwide',
    closeLabel: 'Готово',
  });
  api.setTabs(tabs());
  return api;
}

/** Бейджи на кнопке меню (непрочитанные испытания, очки навыков). */
export function updateBadges() {
  if (typeof document === 'undefined') return;
  const n = challenges.unclaimedCount() + (profile.data.tokens > 0 ? 1 : 0);
  for (const b of document.querySelectorAll('[data-fx="career"]')) {
    let i = b.querySelector('.fx-dot');
    if (!i) {
      i = el('i', { class: 'fx-dot' });
      b.appendChild(i);
    }
    i.classList.toggle('hidden', n === 0);
  }
  if (api) {
    const cur = api.active;
    api.setTabs(tabs());
    for (const b of api.tabsEl.children) b.classList.toggle('active', b.dataset.tab === cur);
  }
}

export function openCareer(tab) {
  const a = ensureCareerPanel();
  a.setTabs(tabs());
  openPanel(a, tab || a.active || 'profile');
}

export function initCareerPanel() {
  for (const ev of ['x:levelUp', 'x:achievement', 'x:challenge', 'x:perk', 'x:prestige']) {
    bus.on(
      ev,
      () => {
        updateBadges();
        refreshIfOpen(api);
      },
      { owner: 'careerPanel' },
    );
  }
  bus.on('menu', () => updateBadges(), { owner: 'careerPanel' });
  updateBadges();
}
