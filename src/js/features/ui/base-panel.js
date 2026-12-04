// =============================================================================
// Панель «Убежище»: объекты базы, мастерская, мутаторы забега, обмен у Сэма
// и экспедиции выживших
// =============================================================================

import { bus } from '../core/bus.js';
import { profile } from '../core/store.js';
import { el, icon, esc, fmt, createPanel, progressBar } from '../core/dom.js';
import { safehouse } from '../safehouse.js';
import { salvage, bagHtml } from '../salvage.js';
import { mutators } from '../mutators.js';
import { FACILITIES, MAX_FACILITY_LEVEL, PRODUCTION_CAP_H, levelCap } from '../data/safehouse-data.js';
import {
  MATERIALS,
  RECIPES,
  RECIPE_MAP,
  BOOSTER_SLOTS,
  BOOSTER_STACK,
  TRADE,
  effectText,
} from '../data/salvage-data.js';
import {
  MUTATORS,
  MUTATOR_MAP,
  MUTATOR_GROUPS,
  MAX_BONUS,
  totalBonus,
  bonusText,
  conflictOf,
  mutatorCredits,
} from '../data/mutators-data.js';
import { openPanel } from './open.js';
import { expeditions } from '../expeditions.js';
import {
  ROLES,
  SURVIVORS,
  LOCATIONS,
  LOCATION_MAP,
  MAX_CREW,
  DANGER_NAMES,
  chanceText,
  hoursText,
} from '../data/expeditions-data.js';
import { formatDuration } from '../core/rng.js';

let api = null;
const view = { fac: 'hq', recipeKind: 'supply', tradeMat: 'scrap', loc: 'garages', crew: [] };

/** Шапка со складом: кредиты и материалы. */
function wallet() {
  const p = profile.data;
  const w = el('div', { class: 'fx-base-wallet' });
  w.innerHTML =
    `<span class="fx-mat" style="--mc:#ffd56b" title="Кредиты">${icon('coins')}<b>${fmt(p.credits)}</b></span>` +
    MATERIALS.map(
      (m) =>
        `<span class="fx-mat" style="--mc:${m.color}" title="${esc(m.name)}">${icon(m.icon)}<b>${fmt(p.materials[m.id] || 0)}</b><small>${esc(m.short)}</small></span>`,
    ).join('');
  return w;
}

function costHtml(cost) {
  const p = profile.data;
  const cr = cost.credits
    ? `<span class="fx-mat ${p.credits < cost.credits ? 'lack' : ''}" style="--mc:#ffd56b">${icon('coins')}<b>${fmt(cost.credits)}</b></span>`
    : '';
  const mats = {};
  for (const [k, v] of Object.entries(cost)) if (k !== 'credits') mats[k] = v;
  return cr + bagHtml(mats, p.materials);
}

function pips(level, max = MAX_FACILITY_LEVEL, cap = max) {
  let s = '<span class="fx-pips">';
  for (let i = 1; i <= max; i++) s += `<i class="${i <= level ? 'on' : i > cap ? 'cap' : ''}"></i>`;
  return s + '</span>';
}

// ------------------------------------------------------------------ база
function renderBase(body) {
  body.appendChild(wallet());
  const sc = safehouse.score();
  const now = Date.now();
  const pend = safehouse.pending(now);
  const per = safehouse.perHour();
  const pendSum = (pend.credits || 0) + MATERIALS.reduce((s, m) => s + (pend[m.id] || 0), 0);
  const top = el('div', { class: 'fx-base-top' });
  top.innerHTML = `
    <div class="fx-base-score">
      <small>Уровень убежища</small>
      <b>${sc}<em>/${safehouse.maxScore()}</em></b>
      ${progressBar(sc, safehouse.maxScore())}
    </div>
    <div class="fx-base-prod">
      <small>Производство · ${per.credits || 0} кр./ч${MATERIALS.filter((m) => per[m.id])
        .map((m) => ` · ${m.short.toLowerCase()} ${per[m.id]}/ч`)
        .join('')}</small>
      <div class="fx-base-prod-row">${pendSum ? costHtml(pend) : '<span class="fx-dim">Пока ничего не накоплено</span>'}</div>
      ${progressBar(safehouse.fill(now), 1, 'thin')}
      <span class="fx-dim">Хранилище заполнено на ${Math.round(safehouse.fill(now) * 100)}% · предел ${PRODUCTION_CAP_H} ч</span>
    </div>`;
  const collect = el('button', {
    class: `btn ${pendSum ? 'primary' : ''}`,
    html: `${icon('backpack')}<span>Забрать</span>`,
  });
  collect.disabled = !pendSum;
  collect.addEventListener('click', () => {
    safehouse.collect();
    api.refresh();
  });
  top.querySelector('.fx-base-prod').appendChild(collect);
  body.appendChild(top);

  const layout = el('div', { class: 'fx-base' });
  const grid = el('div', { class: 'fx-base-grid' });
  const hq = safehouse.level('hq');
  for (const f of FACILITIES) {
    const l = safehouse.level(f.id);
    const cap = levelCap(f.id, hq);
    const b = el('button', {
      class: `fx-fac ${view.fac === f.id ? 'active' : ''} ${l ? '' : 'empty'}`,
      style: { '--fc': f.color },
    });
    const chk = safehouse.check(f.id);
    b.innerHTML = `
      <div class="fx-fac-ico">${icon(f.icon)}</div>
      <b>${esc(f.name)}</b>
      ${pips(l, MAX_FACILITY_LEVEL, cap)}
      ${chk.ok ? '<i class="fx-fac-up" title="Можно улучшить">▲</i>' : ''}`;
    b.addEventListener('click', () => {
      view.fac = f.id;
      api.refresh();
    });
    grid.appendChild(b);
  }
  layout.appendChild(grid);

  const f = FACILITIES.find((x) => x.id === view.fac) || FACILITIES[0];
  const l = safehouse.level(f.id);
  const det = el('div', { class: 'fx-fac-detail', style: { '--fc': f.color } });
  const chk = safehouse.check(f.id);
  const next = l < MAX_FACILITY_LEVEL ? l + 1 : null;
  det.innerHTML = `
    <div class="fx-fac-head">
      <div class="fx-fac-ico big">${icon(f.icon)}</div>
      <div><small class="fx-kicker">${l ? `Уровень ${l} из ${MAX_FACILITY_LEVEL}` : 'Не построено'}</small><h3>${esc(f.name)}</h3></div>
    </div>
    <p>${esc(f.desc)}</p>
    ${l ? `<blockquote>${esc(f.flavor[l - 1])}</blockquote>` : ''}
    <div class="fx-fac-eff">
      <div><small>Сейчас</small><span>${l ? esc(f.effectText(l)) : '—'}</span></div>
      ${next ? `<div class="next"><small>Уровень ${next}</small><span>${esc(f.effectText(next))}</span></div>` : ''}
    </div>
    ${next ? `<div class="fx-fac-cost"><small>Стоимость</small><div>${costHtml(f.cost(next))}</div></div>` : '<div class="fx-note">Объект улучшен полностью.</div>'}`;
  if (next) {
    const btn = el('button', {
      class: `btn ${chk.ok ? 'primary' : ''}`,
      html: `${icon(l ? 'chevron-right' : 'plus')}<span>${l ? 'Улучшить' : 'Построить'}</span>`,
    });
    btn.disabled = !chk.ok;
    btn.title = chk.ok ? '' : chk.reason;
    btn.addEventListener('click', () => {
      if (safehouse.build(f.id)) api.refresh();
    });
    det.appendChild(btn);
    if (!chk.ok) det.appendChild(el('div', { class: 'fx-dim fx-fac-why', text: chk.reason }));
  }
  layout.appendChild(det);
  body.appendChild(layout);
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('house')} Эффекты объектов действуют во всех забегах, включая операции. Материалы выпадают из заражённых — следите за счётчиком под деньгами в бою.`,
    }),
  );
}

// ------------------------------------------------------------ мастерская
function renderWorkshop(body) {
  body.appendChild(wallet());
  const wl = salvage.workshopLevel();
  const disc = salvage.discount();
  const chips = el('div', { class: 'fx-chips' });
  for (const [id, name, ic] of [
    ['supply', 'Снаряжение', 'cross'],
    ['booster', 'Бустеры', 'zap'],
  ]) {
    const b = el('button', {
      class: `fx-chip ${view.recipeKind === id ? 'active' : ''}`,
      html: `${icon(ic)}<span>${name}</span>`,
    });
    b.addEventListener('click', () => {
      view.recipeKind = id;
      api.refresh();
    });
    chips.appendChild(b);
  }
  chips.appendChild(
    el('span', {
      class: 'fx-dim fx-ws-info',
      text: `Мастерская ${wl} ур.${disc ? ` · скидка ${Math.round(disc * 100)}%` : ''}`,
    }),
  );
  body.appendChild(chips);

  if (view.recipeKind === 'booster') {
    const b = profile.data.boosters;
    const slots = el('div', { class: 'fx-boost-slots' });
    let html = `<small>Бустеры на следующий забег · ${b.active.length}/${BOOSTER_SLOTS}</small><div>`;
    for (let i = 0; i < BOOSTER_SLOTS; i++) {
      const r = RECIPES.find((x) => x.id === b.active[i]);
      html += r
        ? `<span class="fx-boost-slot on">${icon(r.icon)}<b>${esc(r.name)}</b><em>${esc(effectText(r.effect))}</em></span>`
        : `<span class="fx-boost-slot">${icon('plus')}<b>Пустой слот</b><em>Изготовьте и включите бустер</em></span>`;
    }
    slots.innerHTML = html + '</div>';
    body.appendChild(slots);
  }

  const grid = el('div', { class: 'fx-recipes' });
  for (const r of RECIPES.filter((x) => x.kind === view.recipeKind)) {
    const locked = wl < r.workshop;
    const chk = salvage.canCraft(r.id);
    const owned = r.kind === 'booster' ? profile.data.boosters.owned[r.id] || 0 : null;
    const card = el('div', { class: `fx-recipe ${locked ? 'locked' : ''}` });
    const sup = r.kind === 'supply' ? supplyCount(r) : null;
    card.innerHTML = `
      <div class="fx-recipe-head"><div class="fx-recipe-ico">${icon(locked ? 'lock' : r.icon)}</div>
        <div><b>${esc(r.name)}</b><small>${locked ? `Мастерская ${r.workshop} ур.` : r.kind === 'booster' ? `На складе: ${owned}/${BOOSTER_STACK}` : `В снаряжении: ${sup}`}</small></div></div>
      <p>${esc(r.desc)}</p>
      <div class="fx-recipe-cost">${bagHtml(salvage.costOf(r.id), profile.data.materials)}</div>`;
    const row = el('div', { class: 'fx-btn-row' });
    const mk = el('button', {
      class: `btn small ${chk.ok ? 'primary' : ''}`,
      html: `${icon('settings')}<span>Изготовить</span>`,
    });
    mk.disabled = !chk.ok;
    mk.title = chk.ok ? '' : chk.reason;
    mk.addEventListener('click', () => {
      if (salvage.craft(r.id)) api.refresh();
    });
    row.appendChild(mk);
    if (r.kind === 'booster' && owned > 0) {
      const on = salvage.isActive(r.id);
      const tg = el('button', {
        class: `btn small ${on ? 'active' : ''}`,
        html: `${icon(on ? 'check' : 'zap')}<span>${on ? 'Включён' : 'Включить'}</span>`,
      });
      tg.addEventListener('click', () => {
        if (salvage.toggleBooster(r.id)) api.refresh();
      });
      row.appendChild(tg);
    }
    card.appendChild(row);
    grid.appendChild(card);
  }
  body.appendChild(grid);
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html:
        view.recipeKind === 'booster'
          ? `${icon('zap')} Включённые бустеры тратятся в начале следующего забега (в том числе операции). Одновременно — не больше ${BOOSTER_SLOTS}.`
          : `${icon('cross')} Изготовленное снаряжение сразу попадает в рюкзак с учётом лимитов: аптечки до 5, гранаты до 8, один бронежилет.`,
    }),
  );
}

function supplyCount(r) {
  const s = (typeof window !== 'undefined' && window.save?.supplies) || {};
  const k = Object.keys(r.give)[0];
  const cap = { medkits: 5, grenades: 8, armor: 1 }[k];
  return `${s[k] || 0}/${cap}`;
}

// -------------------------------------------------------------- мутаторы
function renderMutators(body) {
  const sel = mutators.selected();
  const bonus = totalBonus(sel);
  const lvl = mutators.level();
  const head = el('div', { class: 'fx-mut-head' });
  head.innerHTML = `
    <div class="fx-mut-bonus ${bonus > 0 ? 'up' : bonus < 0 ? 'down' : ''}">
      <small>Награды за забег</small><b>${bonusText(bonus)}</b>
      <span>опыт${bonus > 0 ? ' и кредиты в конце забега' : ''} · предел +${Math.round(MAX_BONUS * 100)}%</span>
    </div>
    <div class="fx-mut-sum">
      <small>Выбрано: ${sel.length}</small>
      <div>${sel.length ? sel.map((id) => `<i>${icon(MUTATOR_MAP[id].icon)}${esc(MUTATOR_MAP[id].name)}</i>`).join('') : '<span class="fx-dim">Мутаторы не выбраны — обычный забег</span>'}</div>
      <span class="fx-dim">Лучшая волна с этим набором: ${mutators.best(sel) || '—'}${bonus > 0 ? ` · за 10 волн ≈ ${mutatorCredits(10, bonus)} кр.` : ''}</span>
    </div>`;
  if (sel.length) {
    const clr = el('button', { class: 'btn small', html: `${icon('x')}<span>Сбросить</span>` });
    clr.addEventListener('click', () => {
      mutators.clear();
      api.refresh();
    });
    head.querySelector('.fx-mut-sum').appendChild(clr);
  }
  body.appendChild(head);
  for (const g of MUTATOR_GROUPS) {
    const sec = el('div', { class: 'fx-mut-group' });
    sec.innerHTML = `<h5>${icon(g.icon)} ${esc(g.name)} <small>${esc(g.hint)}</small></h5>`;
    const grid = el('div', { class: 'fx-mut-grid' });
    for (const m of MUTATORS.filter((x) => x.group === g.id)) {
      const on = sel.includes(m.id);
      const locked = lvl < m.unlock;
      const conf = !on && conflictOf(m.id, sel);
      const b = el('button', {
        class: `fx-mut ${on ? 'on' : ''} ${locked ? 'locked' : ''} ${conf ? 'conflict' : ''}`,
      });
      b.innerHTML = `
        <div class="fx-mut-ico">${icon(locked ? 'lock' : m.icon)}</div>
        <div class="fx-mut-txt"><b>${esc(m.name)}</b><span>${esc(locked ? `Откроется на уровне ${m.unlock}` : m.desc)}</span></div>
        <em class="${m.bonus > 0 ? 'up' : m.bonus < 0 ? 'down' : ''}">${bonusText(m.bonus)}</em>`;
      if (conf) b.title = `Несовместим с «${MUTATOR_MAP[conf].name}»`;
      b.addEventListener('click', () => {
        if (mutators.toggle(m.id)) api.refresh();
      });
      grid.appendChild(b);
    }
    sec.appendChild(grid);
    body.appendChild(sec);
  }
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('skull')} Мутаторы действуют во всех режимах, кроме операций. Бонус к опыту применяется сразу, кредиты начисляются в конце забега (с 3-й волны).`,
    }),
  );
}

// ------------------------------------------------------------------ обмен
function renderTrade(body) {
  body.appendChild(wallet());
  const d = profile.data.materials;
  const grid = el('div', { class: 'fx-trade' });
  for (const m of MATERIALS) {
    const card = el('div', { class: 'fx-trade-card', style: { '--mc': m.color } });
    card.innerHTML = `
      <div class="fx-trade-head"><div class="fx-recipe-ico">${icon(m.icon)}</div><div><b>${esc(m.name)}</b><small>На складе: ${fmt(d[m.id] || 0)}</small></div></div>
      <p>${esc(m.desc)}</p>
      <div class="fx-trade-rates"><span>Продажа: ${TRADE.sell[m.id]} кр.</span><span>Покупка: ${TRADE.buy[m.id]} кр.</span></div>`;
    const row = el('div', { class: 'fx-btn-row' });
    const sell = el('button', { class: 'btn small', html: `<span>Продать 10</span>` });
    sell.disabled = (d[m.id] || 0) < 10;
    sell.addEventListener('click', () => {
      salvage.sell(m.id, 10);
      api.refresh();
    });
    const buy = el('button', {
      class: 'btn small',
      html: `<span>Купить 5 · ${TRADE.buy[m.id] * 5} кр.</span>`,
    });
    buy.disabled = profile.data.credits < TRADE.buy[m.id] * 5;
    buy.addEventListener('click', () => {
      salvage.buy(m.id, 5);
      api.refresh();
    });
    row.append(sell, buy);
    card.appendChild(row);
    // обмен в этот материал из выбранного
    const sw = el('div', { class: 'fx-trade-swap' });
    for (const o of MATERIALS) {
      if (o.id === m.id) continue;
      const b = el('button', {
        class: 'btn tiny',
        title: `Обменять ${TRADE.swapRate} «${o.name}» на 1 «${m.name}»`,
        html: `${TRADE.swapRate}${icon(o.icon)}→1`,
      });
      b.style.setProperty('--mc', o.color);
      b.disabled = (d[o.id] || 0) < TRADE.swapRate;
      b.addEventListener('click', () => {
        salvage.swap(o.id, m.id, 1);
        api.refresh();
      });
      sw.appendChild(b);
    }
    card.appendChild(sw);
    grid.appendChild(card);
  }
  body.appendChild(grid);
  const c = profile.data.career;
  body.appendChild(
    el('div', {
      class: 'fx-note',
      html: `${icon('coins')} Барыга Сэм меняет любые ${TRADE.swapRate} единицы материала на 1 единицу другого. Всего добыто трофеев: ${fmt(c.salvaged || 0)}, изготовлено предметов: ${fmt(c.crafted || 0)}.`,
    }),
  );
}

// ------------------------------------------------------------ экспедиции
function dangerHtml(n) {
  let h = '<span class="fx-danger" title="' + esc(DANGER_NAMES[n] || '') + '">';
  for (let i = 1; i <= 5; i++) h += `<i class="${i <= n ? 'on' : ''}">${icon('skull')}</i>`;
  return h + '</span>';
}

function survivorCard(id, now) {
  const m = expeditions.member(id, now);
  const R = ROLES[m.role];
  const picked = view.crew.includes(id);
  const state = m.injured
    ? `<em class="bad">${icon('heart')}<span>ранен</span><span>${formatDuration(m.injuredUntil - now)}</span></em>`
    : m.busy
      ? `<em>${icon('map-pin')}<span>в пути</span></em>`
      : `<em class="ok">${icon('check')}<span>готов</span></em>`;
  const b = el('button', {
    class: `fx-surv ${picked ? 'active' : ''} ${m.busy ? 'busy' : ''}`,
    style: { '--rc': R.color },
    title: m.bio,
    html: `
      <i class="fx-surv-ico">${icon(R.icon)}</i>
      <span class="fx-surv-main">
        <b>${esc(m.name)}</b>
        <small><span>${esc(R.name)}</span> · <span>ур. ${m.lv}</span> · <span>${esc(R.bonusText(m.lv))}</span></small>
        ${progressBar(m.need ? m.xp : 1, m.need || 1, 'fx-surv-xp')}
      </span>
      ${state}`,
  });
  b.disabled = m.busy;
  b.addEventListener('click', () => {
    if (picked) view.crew = view.crew.filter((x) => x !== id);
    else if (view.crew.length < MAX_CREW) view.crew = [...view.crew, id];
    api.refresh();
  });
  return b;
}

function renderExpeditions(body) {
  body.appendChild(wallet());
  const now = Date.now();
  if (!expeditions.available()) {
    body.appendChild(
      el('div', {
        class: 'fx-empty',
        html: `${icon('radio')}<b>Нет связи с городом</b><span>Постройте радиовышку в убежище — по рации выжившие узнают, что здесь есть база, и придут проситься в отряд.</span>`,
      }),
    );
    return;
  }
  const d = expeditions.data();
  // отряды в пути
  const act = el('div', { class: 'fx-exp-active' });
  act.appendChild(
    el('h4', {
      html: `${icon('map-pin')}<span>В пути</span><small>${d.active.length}/${expeditions.slots()} групп</small>`,
    }),
  );
  if (!d.active.length)
    act.appendChild(el('div', { class: 'fx-note', text: 'Все дома. Соберите отряд и выберите район ниже.' }));
  for (const m of d.active) {
    const loc = LOCATION_MAP[m.loc];
    const done = m.end <= now;
    const prog = Math.min(1, (now - m.start) / Math.max(1, m.end - m.start));
    const row = el('div', { class: `fx-exp-run ${done ? 'done' : ''}` });
    row.innerHTML = `
      <i class="fx-exp-ico">${icon(loc?.icon || 'map-pin')}</i>
      <div class="fx-exp-run-main">
        <b>${esc(loc?.name || m.loc)}</b>
        <small>${m.crew.map((id) => esc(expeditions.member(id, now)?.name || id)).join(', ')}</small>
        ${progressBar(prog, 1)}
      </div>
      <span class="fx-exp-left" data-end="${m.end}">${done ? 'вернулись' : formatDuration(m.end - now)}</span>`;
    if (done) {
      const btn = el('button', { class: 'btn primary', html: `${icon('backpack')}<span>Забрать</span>` });
      btn.addEventListener('click', () => {
        expeditions.collect(m.uid);
        api.refresh();
      });
      row.appendChild(btn);
    } else {
      const btn = el('button', {
        class: 'btn ghost',
        title: 'Вернуть отряд без добычи',
        html: icon('rotate-ccw'),
      });
      btn.addEventListener('click', () => {
        expeditions.recall(m.uid);
        api.refresh();
      });
      row.appendChild(btn);
    }
    act.appendChild(row);
  }
  body.appendChild(act);

  const layout = el('div', { class: 'fx-exp' });
  // отряд и найм
  const left = el('div', { class: 'fx-exp-col' });
  const roster = expeditions.roster();
  view.crew = view.crew.filter((id) => roster.includes(id) && !expeditions.isBusy(id, now));
  left.appendChild(
    el('h4', {
      html: `${icon('users')}<span>Отряд</span><small>${roster.length}/${expeditions.cap()} · выбрано ${view.crew.length}/${MAX_CREW}</small>`,
    }),
  );
  for (const id of roster) left.appendChild(survivorCard(id, now));
  if (roster.length < expeditions.cap()) {
    left.appendChild(el('h5', { text: 'Ищут убежище' }));
    for (const s of SURVIVORS.filter((x) => !d.roster[x.id])) {
      const R = ROLES[s.role];
      const row = el('div', { class: 'fx-recruit', style: { '--rc': R.color } });
      row.innerHTML = `<i class="fx-surv-ico">${icon(R.icon)}</i><span><b>${esc(s.name)}</b><small><span>${esc(R.name)}</span> · <span>${esc(R.desc)}</span></small></span>`;
      const btn = el('button', {
        class: 'btn',
        title: s.bio,
        html: `${icon('coins')}<span>${fmt(s.cost)}</span>`,
      });
      btn.disabled = profile.data.credits < s.cost;
      btn.addEventListener('click', () => {
        expeditions.recruit(s.id);
        api.refresh();
      });
      row.appendChild(btn);
      left.appendChild(row);
    }
  } else if (roster.length < SURVIVORS.length) {
    left.appendChild(
      el('div', {
        class: 'fx-note',
        html: `${icon('radio')} Улучшите радиовышку, чтобы принять больше выживших.`,
      }),
    );
  }
  layout.appendChild(left);

  // районы и прогноз
  const right = el('div', { class: 'fx-exp-col' });
  right.appendChild(el('h4', { html: `${icon('map')}<span>Районы</span>` }));
  const hq = safehouse.level('hq');
  const list = el('div', { class: 'fx-exp-locs' });
  for (const loc of LOCATIONS) {
    const locked = hq < loc.minHq;
    const b = el('button', {
      class: `fx-exp-loc ${view.loc === loc.id ? 'active' : ''} ${locked ? 'locked' : ''}`,
      html: `<i class="fx-exp-ico">${icon(locked ? 'lock' : loc.icon)}</i><span><b>${esc(loc.name)}</b><small><span>${hoursText(loc.hours)}</span> · <span>${esc(DANGER_NAMES[loc.danger])}</span></small></span>${dangerHtml(loc.danger)}`,
    });
    b.addEventListener('click', () => {
      view.loc = loc.id;
      api.refresh();
    });
    list.appendChild(b);
  }
  right.appendChild(list);
  const loc = LOCATION_MAP[view.loc] || LOCATIONS[0];
  const pv = expeditions.preview(loc.id, view.crew);
  const ck = expeditions.check(loc.id, view.crew, now);
  const det = el('div', { class: 'fx-exp-detail' });
  det.innerHTML = `
    <h3>${icon(loc.icon)}<span>${esc(loc.name)}</span></h3>
    <p>${esc(loc.desc)}</p>
    <div class="fx-sortie-grid">
      <div><span>Шанс успеха</span><b>${view.crew.length ? chanceText(pv.chance) : '—'}</b></div>
      <div><span>Время</span><b>${hoursText(view.crew.length ? pv.hours : loc.hours)}</b></div>
      <div><span>Добыча</span><b>${pv.amount[0]}–${pv.amount[1]}</b></div>
      <div><span>Кредиты</span><b>${pv.credits[0]}–${pv.credits[1]}</b></div>
    </div>
    <div class="fx-exp-mats">${Object.keys(loc.mats)
      .map(
        (k) =>
          `<span class="fx-mat" style="--mc:${MATERIAL_COLORS[k] || '#ccc'}">${icon(MAT_ICONS[k] || 'backpack')}<small>${esc(MAT_SHORT[k] || k)}</small></span>`,
      )
      .join('')}
      ${loc.rare ? `<span class="fx-exp-rare" title="Редкая находка">${icon('star')}<i>${esc(RECIPE_MAP[loc.rare.booster]?.name || '')}</i><i>${Math.round(loc.rare.chance * 100)}%</i></span>` : ''}
    </div>
    ${view.crew.length ? `<div class="fx-note">${icon('heart')} При провале — ${Math.round(pv.injury * 100)}% риск ранения каждого и только 30% добычи.</div>` : ''}`;
  const send = el('button', {
    class: 'btn primary fx-exp-send',
    html: `${icon('play')}<span>${ck.ok ? 'Отправить отряд' : esc(ck.reason)}</span>`,
  });
  send.disabled = !ck.ok;
  send.addEventListener('click', () => {
    if (expeditions.send(loc.id, view.crew)) view.crew = [];
    api.refresh();
  });
  det.appendChild(send);
  right.appendChild(det);
  layout.appendChild(right);
  body.appendChild(layout);

  // журнал
  if (d.log.length) {
    const log = el('div', { class: 'fx-exp-log' });
    log.appendChild(
      el('h4', {
        html: `${icon('clock')}<span>Журнал</span><small>успешно ${d.done || 0} · провалов ${d.failed || 0}</small>`,
      }),
    );
    for (const e of d.log.slice(0, 8)) {
      log.appendChild(
        el('div', {
          class: `fx-exp-entry ${e.success ? 'ok' : 'bad'}`,
          html: `${icon(e.success ? 'check' : 'x')}<b>${esc(LOCATION_MAP[e.loc]?.name || e.loc)}</b><span><i>+${fmt(e.credits)} кр.</i>${bagHtml(e.mats)}${e.rare ? `${icon('star')}<i>${esc(RECIPE_MAP[e.rare]?.name || '')}</i>` : ''}${e.injured?.length ? `<i>ранены: ${e.injured.length}</i>` : ''}</span>${e.story ? `<p class="fx-exp-story">${esc(e.story)}</p>` : ''}`,
        }),
      );
    }
    body.appendChild(log);
  }
}

const MATERIAL_COLORS = Object.fromEntries(MATERIALS.map((m) => [m.id, m.color]));
const MAT_ICONS = Object.fromEntries(MATERIALS.map((m) => [m.id, m.icon]));
const MAT_SHORT = Object.fromEntries(MATERIALS.map((m) => [m.id, m.short]));

/** Обновление таймеров экспедиций раз в секунду, пока вкладка открыта. */
let expTimer = null;
function tickTimers() {
  if (typeof document === 'undefined') return;
  const nodes = document.querySelectorAll('#fxBase .fx-exp-left[data-end]');
  if (!nodes.length) {
    clearInterval(expTimer);
    expTimer = null;
    return;
  }
  const now = Date.now();
  let back = false;
  for (const n of nodes) {
    const left = Number(n.dataset.end) - now;
    if (left <= 0 && n.textContent !== 'вернулись') back = true;
    n.textContent = left > 0 ? formatDuration(left) : 'вернулись';
  }
  if (back) api?.refresh();
}
function startTimers() {
  if (expTimer || typeof setInterval !== 'function' || typeof document === 'undefined') return;
  expTimer = setInterval(tickTimers, 1000);
  expTimer?.unref?.();
}

// ------------------------------------------------------------------- API
function tabs() {
  const canBuild = FACILITIES.some((f) => safehouse.check(f.id).ok);
  const full = safehouse.fill() >= 1;
  return [
    { id: 'base', label: 'База', icon: 'house', badge: full ? '!' : canBuild ? '▲' : '', render: renderBase },
    { id: 'workshop', label: 'Мастерская', icon: 'settings', render: renderWorkshop },
    {
      id: 'mutators',
      label: 'Мутаторы',
      icon: 'skull',
      badge: mutators.selected().length || '',
      render: renderMutators,
    },
    { id: 'trade', label: 'Обмен', icon: 'coins', render: renderTrade },
    {
      id: 'expeditions',
      label: 'Экспедиции',
      icon: 'map-pin',
      badge: expeditions.available() && expeditions.ready().length ? expeditions.ready().length : '',
      render: (b) => {
        renderExpeditions(b);
        startTimers();
      },
    },
  ];
}

export function ensureBasePanel() {
  if (api) return api;
  api = createPanel({ id: 'fxBase', title: 'Убежище', kicker: 'База выживших · сектор 04', width: 'xwide' });
  api.setTabs(tabs());
  return api;
}

export function openBase(tab) {
  const a = ensureBasePanel();
  const cur = a.active;
  a.setTabs(tabs());
  openPanel(a, tab || cur || 'base');
}

/** Точка на вкладке «Убежище»: есть что забрать или что построить. */
export function baseBadge() {
  if (typeof document === 'undefined') return;
  const dot = document.querySelector('#menu [data-fx="base"] .fx-nav-dot');
  if (!dot) return;
  const pend = safehouse.pending();
  const any =
    (pend.credits || 0) >= 50 ||
    FACILITIES.some((f) => safehouse.check(f.id).ok) ||
    (expeditions.available() && expeditions.ready().length > 0);
  dot.classList.toggle('hidden', !any);
  dot.textContent = '';
}

export function initBasePanel() {
  const o = { owner: 'basePanel' };
  for (const ev of [
    'x:baseBuild',
    'x:baseCollect',
    'x:craft',
    'x:salvage',
    'x:trade',
    'x:profileReplaced',
    'x:expeditionDone',
    'x:expeditionSend',
  ])
    bus.on(
      ev,
      () => {
        baseBadge();
      },
      o,
    );
  baseBadge();
}
