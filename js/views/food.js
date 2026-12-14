// Food: the running meal plan, today's eating window, recipes and the weekly shopping list.

import * as db from '../core/db.js';
import { icon, esc, toast, sheet, formData, bar } from '../ui.js';
import { fmtDate, fmtNum, isoDate, addDays, nextMonday, mondayOf, daysBetween } from '../core/util.js';
import { PLAN_NAME, PLAN_WEEKS, CATS, ITEMS, RECIPES, RHYTHM, DAYS, planStatus, planDay, shoppingList, listCost } from '../core/meals.js';

let shopWeek = null; // which week the shopping list shows (null = the current one)

const eur = (x) => `€${x.toFixed(2)}`;
const dayLabel = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => fmtDate(d, o);

function qty(id, q) {
  const it = ITEMS[id];
  if (it.unit === 'x' || q === 0) return 'to taste';
  if (it.unit === 'g') return q >= 1000 ? `${fmtNum(q / 1000, q % 1000 ? 1 : 0)} kg` : `${q} g`;
  const n = q === 0.5 ? 'half a' : String(q);
  if (it.unit === 'can') return `${n} ${q > 1 ? 'cans' : 'can'}`;
  if (it.unit === 'clove') return `${n} ${q > 1 ? 'cloves' : 'clove'}`;
  if (id === 'mozzarella') return `${q} × 125 g`;
  return n;
}

export function recipeSheet(id) {
  const r = RECIPES[id];
  if (!r) return;
  sheet(`
    <h2>${esc(r.name)}</h2>
    <div class="meta">${r.mins} min, ${r.portions === 1 ? '1 portion' : `${r.portions} portions (tonight and tomorrow)`}</div>
    <div class="row wrap" style="gap:6px;margin-top:8px"><span class="chip accent">${fmtNum(r.kcal)} kcal</span><span class="chip">${r.p} g protein</span><span class="chip">per portion</span></div>
    ${r.leftover ? `<p class="small muted" style="margin:10px 0 0">Uses the potatoes and herb quark you made yesterday.</p>` : ''}
    <div class="g-sec"><div class="g-h">${icon('food')}Ingredients</div>
      <div class="ing">${r.ingredients.map(([id, q]) => `<div><span>${esc(ITEMS[id].name)}</span><b>${esc(qty(id, q))}</b></div>`).join('')}</div></div>
    <div class="g-sec"><div class="g-h">${icon('play')}Steps</div><ol class="g-steps">${r.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
    ${r.tip ? `<p class="small dim" style="margin:12px 0 0">${icon('info')} ${esc(r.tip)}</p>` : ''}
    <button class="btn block" data-close style="margin-top:14px">Got it</button>`);
}

function setupCard(c, st) {
  const today = isoDate();
  const val = c.s.mealPlan?.start || nextMonday(today);
  return `<form class="card stack" id="mp-form">
    <div class="row" style="gap:10px"><span class="ico-box">${icon('food')}</span><div><h3>${st.state === 'none' ? 'When do you start?' : 'Change the start date'}</h3></div></div>
    <p class="small muted" style="margin:0">Pick the day of your first shop. The plan runs Monday to Sunday, the same week ${PLAN_WEEKS} times, then you change it up.</p>
    <div class="row wrap" style="align-items:flex-end">
      <label class="field grow" style="min-width:160px">First shop and day 1<input name="start" type="date" value="${esc(val)}" required></label>
      <button class="btn primary">${icon('check')} ${st.state === 'none' ? 'Start plan' : 'Save'}</button>
    </div>
    ${st.state !== 'none' ? `<button class="btn ghost sm danger" type="button" id="mp-stop" style="align-self:flex-start">Stop the plan</button>` : ''}
  </form>`;
}

function todayCard(c, st) {
  const i = daysBetween(mondayOf(c.today), c.today);
  const d = planDay(st.week, i);
  const logged = db.get(`nutrition:manual:${c.today}`);
  const name = { m1: d.m1, m2: d.m2 };
  const rid = { m1: d.m1Id, m2: d.m2Id };
  return `<div class="card glow">
    <div class="row between"><div><h3>Today, ${DAYS[i]}</h3><div class="meta">${fmtNum(d.kcal)} kcal, ${d.p} g protein</div></div>${logged ? `<span class="chip good">${icon('check')}Logged</span>` : ''}</div>
    <div class="slots">${RHYTHM.map(r => {
      const rec = name[r.slot];
      return `<${rec ? `button type="button" class="slot link" data-recipe="${rid[r.slot]}"` : 'div class="slot"'}>
        <span class="slot-t num">${r.time}</span>
        <span class="grow"><b>${rec ? esc(rec.name) : esc(r.label)}</b><span class="small dim">${rec ? `${esc(r.label)}${r.slot === 'm1' && !RECIPES[rid.m1].first && !RECIPES[rid.m1].leftover ? ', from yesterday' : ''}, ` : ''}${esc(r.note)}</span></span>
        ${rec ? icon('chev', 'dim') : ''}
      </${rec ? 'button' : 'div'}>`;
    }).join('')}</div>
    <button class="btn ${logged ? '' : 'primary'} block" id="log-plan" style="margin-top:12px">${icon('check')} ${logged ? 'Log again as planned' : 'Ate the plan today: log it'}</button>
    <div class="tiny dim" style="margin-top:6px">Counts for your food and protein goals on Today. Ate something else? Log it by hand on Today instead.</div>
  </div>`;
}

function weekCard(c, st) {
  const w = st.state === 'active' ? st.week : 0;
  const mon = addDays(st.start, w * 7);
  return `<div class="card">
    <div class="row between"><h3>${st.state === 'active' ? `Week ${w + 1} of ${st.weeks}` : 'Week 1'}</h3><span class="small dim">${dayLabel(mon)} to ${dayLabel(addDays(mon, 6))}</span></div>
    <div class="list" style="margin-top:6px">${DAYS.map((name, i) => {
      const d = planDay(w, i), date = addDays(mon, i);
      const isToday = date === c.today;
      return `<button type="button" class="li link mday ${isToday ? 'today' : ''} ${date < c.today ? 'past' : ''}" data-recipe="${d.m2Id}">
        <span class="mday-d"><b>${name.slice(0, 3)}</b><span class="tiny dim">${fmtDate(date, { day: 'numeric', month: 'short' })}</span></span>
        <span class="grow" style="min-width:0;text-align:left"><span class="small dim">16:00 ${esc(d.m1.name)}</span><span class="t">${icon('flame')} ${esc(d.m2.name)}</span></span>
        <span class="tiny dim num" style="text-align:right">${fmtNum(d.kcal)}<br>${d.p} g</span>
      </button>`;
    }).join('')}</div>
    <div class="tiny dim" style="margin-top:8px">${icon('flame')} = cook tonight, two portions. Tap a day for the recipe.</div>
  </div>`;
}

function shopCard(c, st) {
  const cur = st.state === 'active' ? st.week : 0;
  const w = shopWeek != null && shopWeek < st.weeks ? shopWeek : cur;
  const rows = shoppingList(w);
  const key = `${st.start}:${w}`;
  const ticked = new Set(c.s.shopChecks?.[key] || []);
  const done = rows.filter(r => ticked.has(r.id)).length;
  const shopDay = addDays(st.start, w * 7);
  return `<div class="card" id="shop">
    <div class="row between wrap"><div class="row" style="gap:10px"><span class="ico-box">${icon('check')}</span><div><h3>Shopping list</h3><div class="meta">${dayLabel(shopDay, { weekday: 'long', day: 'numeric', month: 'short' })}</div></div></div>
      <span class="chip accent">about ${eur(listCost(rows))}</span></div>
    <div class="seg" style="margin-top:12px" role="tablist">${[...Array(st.weeks)].map((_, k) => `<button type="button" class="${k === w ? 'on' : ''}" data-week="${k}" role="tab" aria-selected="${k === w}">Week ${k + 1}</button>`).join('')}</div>
    <div class="row between" style="margin-top:12px"><span class="small muted">${done} of ${rows.length} in the basket</span>${done ? '<button class="btn ghost sm" type="button" id="shop-clear">Clear ticks</button>' : ''}</div>
    <div style="margin-top:6px">${bar(rows.length ? done / rows.length : 0, 'good thin')}</div>
    ${CATS.map(([cat, label]) => {
      const list = rows.filter(r => r.cat === cat);
      if (!list.length) return '';
      return `<div class="shop-g"><div class="up">${label}</div>${list.map(r => `
        <label class="shop-i ${ticked.has(r.id) ? 'on' : ''}"><input class="sr" type="checkbox" data-item="${r.id}" ${ticked.has(r.id) ? 'checked' : ''}>
          <span class="tick ${ticked.has(r.id) ? 'on' : ''}">${ticked.has(r.id) ? icon('check') : ''}</span>
          <span class="grow"><b>${esc(r.name)}</b><span class="small dim">${esc(r.text)}</span></span>
          <span class="small num dim">${r.cost ? eur(r.cost) : ''}</span></label>`).join('')}</div>`;
    }).join('')}
    <p class="tiny dim" style="margin:10px 0 0">Prices are rough discounter estimates. Your Isoclear, protein powder, creatine and supplements are not on the list. ${w > 0 ? 'Packs that last longer (oats, lentils, eggs, onions) only show up when they run out.' : 'Pantry items: only buy them if you have none at home; they are not in the total.'}</p>
  </div>`;
}

function recipesCard() {
  return `<div class="card">
    <h3>Recipes</h3>
    <div class="list" style="margin-top:4px">${Object.entries(RECIPES).map(([id, r]) => `<button type="button" class="li link" data-recipe="${id}">
      <span class="grow"><span class="t" style="display:block">${esc(r.name)}</span><span class="small dim">${r.mins} min, ${fmtNum(r.kcal)} kcal, ${r.p} g protein</span></span>${icon('chev', 'dim')}</button>`).join('')}</div>
  </div>`;
}

/** Small card for Today: what to eat and cook, or when the plan starts. */
export function todayMealCard(c) {
  const st = planStatus(c.s.mealPlan, c.today);
  if (st.state === 'none' || st.state === 'done') return '';
  if (st.state === 'upcoming') {
    if (st.daysTo > 21) return '';
    return `<a class="card link-card" href="#/food"><div class="row" style="gap:12px"><span class="ico-box">${icon('food')}</span>
      <span class="grow" style="min-width:0"><b class="block-t">Food plan starts ${dayLabel(st.start, { weekday: 'short', day: 'numeric', month: 'short' })}, in ${st.daysTo} day${st.daysTo === 1 ? '' : 's'}</b><span class="small dim">Day 1 is the first shop. List is ready.</span></span>${icon('chev', 'dim')}</div></a>`;
  }
  const d = planDay(st.week, daysBetween(mondayOf(c.today), c.today));
  const shopDay = daysBetween(mondayOf(c.today), c.today) === 0;
  return `<a class="card link-card" href="#/food"><div class="row" style="gap:12px"><span class="ico-box">${icon('food')}</span>
    <span class="grow" style="min-width:0"><span class="meta block-t">${shopDay ? 'Shopping day. ' : ''}Food plan, week ${st.week + 1} of ${st.weeks}</span>
      <span class="small dim block-t">16:00 ${esc(d.m1.name)}</span><b class="block-t">${icon('flame', 'warn')} Cook: ${esc(d.m2.name)}</b></span>${icon('chev', 'dim')}</div></a>`;
}

function costLine() {
  const later = [...Array(PLAN_WEEKS - 1)].map((_, k) => Math.round(listCost(shoppingList(k + 1))));
  return `first shop about €${Math.round(listCost(shoppingList(0)))}, then €${Math.min(...later)} to €${Math.max(...later)} a week`;
}

export function render(c) {
  const st = planStatus(c.s.mealPlan, c.today);
  const first = st.start ? planDay(0, 0) : null;
  const head = st.state === 'none' ? 'Set a start date to switch it on.'
    : st.state === 'upcoming' ? `Starts ${dayLabel(st.start, { weekday: 'long', day: 'numeric', month: 'long' })}, in ${st.daysTo} day${st.daysTo === 1 ? '' : 's'}. Day 1 is also your first shop.`
    : st.state === 'active' ? `Week ${st.week + 1} of ${st.weeks}, day ${st.day + 1}, ends ${dayLabel(st.end, { day: 'numeric', month: 'short' })}`
    : `Finished ${dayLabel(st.end, { day: 'numeric', month: 'short' })}. Time to change it up.`;
  return `<div class="stack">
    <section class="hero">
      <div class="big">${esc(PLAN_NAME)}</div>
      <div class="kicker">Food plan for ${PLAN_WEEKS} weeks, eating from 16:00 to 21:00</div>
      <p class="muted small" style="margin:8px 0 0">${head}</p>
      <div class="row wrap" style="margin-top:10px;gap:6px"><span class="chip">${icon('flame')}about 1,800 kcal a day</span><span class="chip">${icon('egg')}150 to 170 g protein</span><span class="chip wrap">${icon('food')}${costLine()}</span></div>
    </section>
    ${st.state === 'done' ? `<div class="card glow"><h3>Four weeks done</h3><p class="small muted">Ask your coach for a new plan, or run this one again.</p><button class="btn primary" id="mp-again" style="margin-top:10px">${icon('refresh')} Run it ${PLAN_WEEKS} more weeks</button></div>` : ''}
    <div class="cols">
      <div class="stack">
        ${st.state === 'active' ? todayCard(c, st) : ''}
        ${st.state === 'upcoming' ? `<div class="card glow"><h3>Day 1: shop, then ${esc(first.m1.name.toLowerCase())} at 16:00</h3><div class="meta">${dayLabel(st.start, { weekday: 'long', day: 'numeric', month: 'long' })}</div><p class="small muted" style="margin:6px 0 0">In the evening you cook the ${esc(first.m2.name.toLowerCase())}: two portions, one for Tuesday at 16:00. The shopping list for that day is below.</p></div>` : ''}
        ${st.state !== 'none' ? weekCard(c, st) : ''}
        ${st.state === 'none' ? setupCard(c, st) : ''}
        ${recipesCard()}
      </div>
      <div class="stack">
        ${st.state !== 'none' ? shopCard(c, st) : ''}
        ${st.state !== 'none' ? setupCard(c, st) : ''}
      </div>
    </div>
  </div>`;
}

export function mount(root, c) {
  root.querySelectorAll('[data-recipe]').forEach(b => b.addEventListener('click', () => recipeSheet(b.dataset.recipe)));
  root.querySelector('#mp-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const start = formData(e.target).start;
    if (!start) return;
    const monday = mondayOf(start);
    shopWeek = null;
    await db.saveSettings({ mealPlan: { start: monday, weeks: c.s.mealPlan?.weeks || PLAN_WEEKS } });
    toast(`${icon('food')} Food plan starts ${fmtDate(monday, { weekday: 'long', day: 'numeric', month: 'short' })}`);
  });
  root.querySelector('#mp-stop')?.addEventListener('click', () => sheet(`<h2>Stop the food plan?</h2><p class="muted small">The plan and shopping list disappear until you set a new start date. Nothing you logged is deleted.</p>
    <div class="row" style="margin-top:14px"><button class="btn danger" data-yes>Stop</button><button class="btn" data-close>Cancel</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => { close(); shopWeek = null; await db.saveSettings({ mealPlan: null, shopChecks: {} }); });
  }));
  root.querySelector('#mp-again')?.addEventListener('click', async () => {
    const mp = c.s.mealPlan; shopWeek = null;
    await db.saveSettings({ mealPlan: { ...mp, weeks: (mp.weeks || PLAN_WEEKS) + PLAN_WEEKS } });
  });
  root.querySelectorAll('[data-week]').forEach(b => b.addEventListener('click', () => { shopWeek = +b.dataset.week; c.refresh(); }));
  root.querySelector('#shop-clear')?.addEventListener('click', async () => {
    const st = planStatus(c.s.mealPlan, c.today);
    const w = shopWeek ?? (st.state === 'active' ? st.week : 0);
    await db.saveSettings({ shopChecks: { ...(c.s.shopChecks || {}), [`${st.start}:${w}`]: [] } });
  });
  root.querySelectorAll('[data-item]').forEach(inp => inp.addEventListener('change', async () => {
    const st = planStatus(c.s.mealPlan, c.today);
    const w = shopWeek ?? (st.state === 'active' ? st.week : 0);
    const key = `${st.start}:${w}`;
    const set = new Set(c.s.shopChecks?.[key] || []);
    inp.checked ? set.add(inp.dataset.item) : set.delete(inp.dataset.item);
    // Keep only this plan's weeks so the settings record stays small.
    const keep = Object.fromEntries(Object.entries(c.s.shopChecks || {}).filter(([k]) => k.startsWith(st.start + ':')));
    await db.saveSettings({ shopChecks: { ...keep, [key]: [...set] } });
  }));
  root.querySelector('#log-plan')?.addEventListener('click', async () => {
    const st = planStatus(c.s.mealPlan, c.today);
    const d = planDay(st.week, daysBetween(mondayOf(c.today), c.today));
    await db.put({ id: `nutrition:manual:${c.today}`, type: 'nutrition', date: c.today, source: 'manual', data: { kcal: d.kcal, proteinG: d.p } });
    toast(`${icon('check')} Logged ${fmtNum(d.kcal)} kcal, ${d.p} g protein`);
  });
}
