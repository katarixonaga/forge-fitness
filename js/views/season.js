import { icon, ring, bar, esc } from '../ui.js';
import { radar } from '../charts.js';
import { fmtNum, fmtDate, daysBetween, addDays } from '../core/util.js';
import { TIERS, TIER_XP, tierReward, XP } from '../core/game.js';
import { ACCENTS } from '../core/defaults.js';
import * as db from '../core/db.js';

export function render(c) {
  const g = c.game;
  if (!g.ready) return `<div class="card"><h2>Season starts ${g.notStarted ? `in ${g.startsIn} days` : 'after onboarding'}</h2><p class="muted">XP, tiers and your character sheet light up from day one.</p></div>`;
  const s = g.curSeason;
  const left = Math.max(0, daysBetween(c.today, s.end));
  const week = c.today;
  const recent = g.events.filter(e => e.date > addDays(week, -7)).reverse();

  return `<div class="stack">
    <section class="hero" style="background:radial-gradient(520px 280px at 100% 0%, color-mix(in srgb, ${s.color} 38%, transparent), transparent 70%), var(--panel)">
      <div class="row between" style="align-items:flex-start">
        <div class="stack" style="gap:6px">
          <div class="kicker">Season ${s.index + 1} of 8 · ${left} days left</div>
          <div class="big">${esc(s.name)}</div>
          <div class="muted small">${esc(s.tag)}</div>
          <div class="row wrap" style="margin-top:6px"><span class="chip accent">Tier ${s.tier}/${TIERS}</span><span class="chip">${fmtNum(s.xp)} season XP</span></div>
        </div>
        ${ring(s.into / TIER_XP, 84, 9, `<div style="font:800 20px var(--font-d)">${s.tier}</div><div class="tiny dim">tier</div>`)}
      </div>
      <div class="tiers" style="margin-top:14px" id="tiers">
        ${[...Array(TIERS)].map((_, i) => { const t = i + 1, r = tierReward(s.index, t); return `<div class="tier ${t <= s.tier ? 'got' : ''} ${t === s.tier + 1 ? 'cur' : ''}" ${t === s.tier + 1 ? 'id="tier-cur"' : ''}><b>${t}</b>${r ? `${icon(r.icon)}` : '<span style="display:block;height:22px"></span>'}</div>`; }).join('')}
      </div>
      ${(() => { const nx = [...Array(TIERS)].map((_, i) => i + 1).find(t => t > s.tier && tierReward(s.index, t)); const r = nx && tierReward(s.index, nx); return r ? `<div class="small muted">Next reward at tier ${nx}: <b style="color:var(--text)">${esc(r.label)}</b></div>` : ''; })()}
    </section>

    <div class="cols">
      <div class="stack">
        <div class="card">
          <div class="row between"><div><div class="up">Character</div><h2>Level ${g.level} · ${esc(g.title)}</h2></div><span class="chip accent">Power ${g.stats.power}</span></div>
          <div style="margin-top:8px">${bar(g.pct)}</div>
          <div class="tiny dim" style="margin-top:4px">${fmtNum(g.into)} / ${fmtNum(g.need)} XP to level ${g.level + 1} · ${fmtNum(g.totalXp)} total</div>
          <div style="margin-top:10px">${radar(g.stats.list)}</div>
          <div class="list">${g.stats.list.map(st => `<div class="li" style="padding:8px 0"><b style="width:44px">${st.key}</b><div class="grow"><div class="small">${esc(st.name)}</div><div class="tiny dim">${esc(st.hint)}</div></div><b class="num">${st.value}</b></div>`).join('')}</div>
        </div>
        <div class="card">
          <h3>Boss roadmap</h3>
          ${g.bosses.map(b => `<div class="boss ${b.defeated ? 'dead' : ''}">
            <div class="row between"><div class="row" style="gap:8px">${icon(b.defeated ? 'check' : 'sword', b.defeated ? 'good' : '')}<b>${esc(b.name)}</b></div>
              <span class="small ${b.defeated ? 'good' : 'muted'}">${b.defeated ? (b.date ? 'defeated ' + fmtDate(b.date) : 'defeated') : b.hp != null ? `${fmtNum(b.hp, 1)} ${b.kind === 'weight' || b.kind === 'bf' ? (b.kind === 'bf' ? '%' : 'kg') : ''} left` : 'needs a scan'}</span></div>
            ${!b.defeated && b.hp != null && b.maxHp ? `<div style="margin-top:7px">${bar(b.hp / b.maxHp, 'hp thin')}</div>` : ''}
          </div>`).join('')}
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="row between"><h3>Achievements</h3><span class="chip">${g.achievements.filter(a => a.unlocked).length}/${g.achievements.length}</span></div>
          <div class="ach" style="margin-top:10px">${g.achievements.map(a => `<div class="badge ${a.unlocked ? 'on' : ''}"><span class="bi">${icon(a.icon)}</span><div style="min-width:0"><div class="bn">${esc(a.name)}</div><div class="bd">${esc(a.desc)}</div></div></div>`).join('')}</div>
        </div>
        <div class="card">
          <h3>Themes</h3><p class="small muted">Unlock accent colours by levelling up.</p>
          <div class="row wrap" style="margin-top:10px">${Object.entries(ACCENTS).map(([k, a]) => {
            const ok = g.unlockedAccents.includes(k);
            return `<button class="btn sm ${c.s.accent === k ? 'primary' : ''}" data-accent="${k}" ${ok ? '' : 'disabled'} style="${ok ? '' : 'opacity:.45'}"><span style="width:14px;height:14px;border-radius:50%;background:linear-gradient(135deg,${a.c1},${a.c2})"></span>${a.label}${ok ? '' : ` · L${a.unlock}`}</button>`;
          }).join('')}</div>
        </div>
        <div class="card">
          <div class="row between"><h3>XP last 7 days</h3><span class="chip">${fmtNum(recent.reduce((a, e) => a + e.xp, 0))} XP</span></div>
          <div class="list" style="margin-top:4px">${recent.length ? recent.slice(0, 40).map(e => `<div class="li" style="padding:8px 0"><div class="grow"><div class="small">${esc(e.label)}</div><div class="tiny dim">${fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })}</div></div><b class="num grad-text">+${e.xp}</b></div>`).join('') : '<div class="dim small">Nothing yet this week.</div>'}</div>
          <details class="more" style="margin-top:8px"><summary>How XP works</summary>
            <div class="small muted" style="margin-top:8px;line-height:1.7">Planned session ${XP.session} · Bonus ${XP.bonus} · Zone-2 ${XP.cardio} · Weigh-in ${XP.weighIn} · Step goal ${XP.steps} · Food logged ${XP.foodLogged} · Protein hit ${XP.protein} · Calories on target ${XP.kcalOnTarget} · Sleep 7 h+ ${XP.sleep} · Scan ${XP.scan} · PR ${XP.pr} · Quest ${XP.quest} · Week complete ${XP.weekComplete} · Perfect week ${XP.perfectWeek}. XP is never taken away. Every 4-week streak earns a shield that saves one missed week.</div>
          </details>
        </div>
      </div>
    </div>
  </div>`;
}

export function mount(root, c) {
  root.querySelector('#tier-cur')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  window.scrollTo(0, 0);
  root.querySelectorAll('[data-accent]').forEach(b => b.addEventListener('click', () => db.saveSettings({ accent: b.dataset.accent })));
}
