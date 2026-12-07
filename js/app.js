// App shell: boot, derived state, hash router, nav, level chip, XP toasts.

import * as db from './core/db.js';
import { startAutoSync, onSync, syncState, finishLinkSignIn } from './core/sync.js';
import { computeGame } from './core/game.js';
import { weightSeries, weightTrend, energy } from './core/model.js';
import { planWeek, weekIndex } from './core/program.js';
import { ACCENTS } from './core/defaults.js';
import { isoDate } from './core/util.js';
import { icon, svgDefs, toast, esc } from './ui.js';
import { disposeCharts } from './charts.js';

import * as Today from './views/today.js';
import * as Train from './views/train.js';
import * as Workout from './views/workout.js';
import * as Progress from './views/progress.js';
import * as Season from './views/season.js';
import * as More from './views/more.js';
import * as Onboard from './views/onboard.js';

const ROUTES = { today: Today, train: Train, workout: Workout, progress: Progress, season: Season, more: More, onboard: Onboard };
const NAV = [
  ['today', 'Today', 'today'], ['train', 'Train', 'dumbbell'], ['progress', 'Progress', 'chart'], ['season', 'Season', 'trophy'], ['more', 'More', 'more'],
];

let memo = null;
let lastLevel = null, lastXp = null;

/** Everything views need, computed once per data change. */
export function ctx() {
  if (memo) return memo;
  const recs = db.all();
  const s = db.settings();
  const today = isoDate();
  const series = weightSeries(recs);
  const trend = weightTrend(series);
  const game = computeGame(recs, s, today);
  const w = s.startDate ? weekIndex(s, today) : 0;
  const plan = s.startDate ? planWeek(s, Math.max(0, w)) : null;
  const en = energy(recs, s, today, { trend, dietBreak: plan?.isDietBreak });
  memo = { recs, s, today, series, trend, game, plan, en, week: w, go, refresh: render };
  return memo;
}

export function go(path) { location.hash = '#/' + path.replace(/^#?\/?/, ''); }

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { name: parts[0] || 'today', args: parts.slice(1) };
}

function applyAccent(key) {
  const a = ACCENTS[key] || ACCENTS.ember;
  document.documentElement.style.setProperty('--a1', a.c1);
  document.documentElement.style.setProperty('--a2', a.c2);
}

function renderTop(c) {
  const g = c.game;
  const chip = g.ready
    ? `<a class="lvl-chip" href="#/season" aria-label="Level ${g.level}"><span class="lv">${g.level}</span><span><b style="font-size:13px">${esc(g.title)}</b><br><span class="xp num">${Number(g.totalXp).toLocaleString('en-GB')} XP</span></span></a>`
    : '';
  document.getElementById('top').innerHTML = `
    <a class="brand" href="#/today" style="color:inherit;text-decoration:none">
      <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="bm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--a1)"/><stop offset="1" stop-color="var(--a2)"/></linearGradient></defs>
      <path d="M16 2l12 7v14l-12 7L4 23V9z" fill="url(#bm)"/><path d="M11 10h10M11 16h7M11 10v12" stroke="#13151b" stroke-width="3" stroke-linecap="round" fill="none"/></svg>
      FORGE</a>
    <span class="spacer"></span>
    <a href="#/more" class="sync-dot ${syncState.status}" title="Sync: ${esc(syncState.status)}${syncState.error ? ' · ' + esc(syncState.error) : ''}" aria-label="Sync status ${esc(syncState.status)}"></a>
    ${chip}`;
}

function renderNav(active) {
  document.getElementById('nav').innerHTML = NAV.map(([k, label, ic]) =>
    `<a href="#/${k}" class="${active === k || (active === 'workout' && k === 'train') ? 'on' : ''}" aria-label="${label}">${icon(ic)}<span>${label}</span></a>`).join('');
}

let rendering = false;
export function render() {
  if (rendering) return;
  rendering = true;
  try {
    memo = null;
    const c = ctx();
    applyAccent(c.s.accent);
    let { name, args } = parseRoute();
    if (!c.s.onboarded && name !== 'onboard' && name !== 'more') { name = 'onboard'; }
    const view = ROUTES[name] || Today;
    renderTop(c);
    renderNav(name);
    disposeCharts();
    const main = document.getElementById('main');
    const scroll = main.dataset.route === location.hash ? window.scrollY : 0;
    main.innerHTML = `<div class="view">${view.render(c, args)}</div>`;
    main.dataset.route = location.hash;
    view.mount?.(main, c, args);
    window.scrollTo(0, scroll);
    xpFeedback(c);
  } catch (e) {
    console.error(e);
    document.getElementById('main').innerHTML = `<div class="card"><h2>Something broke</h2><p class="muted small">${esc(e.message)}</p><button class="btn" id="err-reload">Reload</button></div>`;
    document.getElementById('err-reload')?.addEventListener('click', () => { location.hash = '#/today'; location.reload(); });
  } finally { rendering = false; }
}

/** Celebrate XP and level changes caused by the user's own actions. */
function xpFeedback(c) {
  const g = c.game;
  if (!g.ready) return;
  if (lastXp != null && g.totalXp > lastXp) toast(`${icon('bolt')}<span><b class="grad-text">+${g.totalXp - lastXp} XP</b></span>`, 'xp', 2200);
  if (lastLevel != null && g.level > lastLevel) toast(`${icon('crown')}<span><b>Level ${g.level}</b> · ${esc(g.title)}</span>`, 'xp', 4500);
  lastXp = g.totalXp; lastLevel = g.level;
}

function linkToast(r) {
  if (r?.ok) toast(`${icon('cloud')} Signed in as ${esc(r.email)}. Syncing…`, '', 3500);
  else if (r?.error) toast(esc(r.error), 'err', 6000);
}

async function boot() {
  document.body.insertAdjacentHTML('afterbegin', svgDefs());
  try { await db.initStore(); }
  catch (e) {
    document.getElementById('main').innerHTML = `<div class="card"><h2>Storage unavailable</h2><p class="muted">This browser blocked local storage (private mode?). FORGE needs it to keep your data.</p></div>`;
    return;
  }
  // Coming back from the sign-in email link: take the session out of the URL first.
  const link = await finishLinkSignIn().catch(e => ({ error: e.message }));
  const c = ctx();
  lastXp = c.game.ready ? c.game.totalXp : null; lastLevel = c.game.ready ? c.game.level : null;
  // Never re-render under the user's thumbs mid-workout; the logger keeps its own draft.
  const inWorkout = () => parseRoute().name === 'workout';
  db.subscribe((reason) => { if (inWorkout() || reason === 'sync') { memo = null; return; } render(); });
  onSync(() => { if (!syncState.busy && !inWorkout()) render(); else { memo = null; renderTop(ctx()); } });
  addEventListener('hashchange', async () => {
    // A sign-in link opened in a tab that already runs FORGE.
    if (/^#\/?(access_token|error|error_code)=|&(access_token|error_code)=/.test(location.hash)) {
      const r = await finishLinkSignIn().catch(e => ({ error: e.message }));
      memo = null; render(); linkToast(r);
      return;
    }
    // Sheets belong to the screen that opened them.
    document.querySelectorAll('.scrim').forEach(s => { if (s.dataset.route !== location.hash) s._close?.(); });
    document.querySelector('.rest')?.remove();
    render();
  });
  render();
  linkToast(link);
  startAutoSync();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Day rollover while the app stays open.
  let day = isoDate();
  setInterval(() => { if (isoDate() !== day) { day = isoDate(); render(); } }, 60_000);
}

boot();
