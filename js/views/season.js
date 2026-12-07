import { icon, ring, bar, esc, sheet, toast, formData } from '../ui.js';
import { radar } from '../charts.js';
import { fmtNum, fmtDate, daysBetween, addDays, uid, num } from '../core/util.js';
import { TIERS, TIER_XP, tierReward, XP, RUST, PAUSES_PER_SEASON } from '../core/game.js';
import { ACCENTS, TOTAL_WEEKS, SEASON_WEEKS, SEASON_META } from '../core/defaults.js';
import { LORE } from '../core/lore.js';
import * as db from '../core/db.js';

export function render(c, args = []) {
  const g = c.game;
  if (!g.ready) return `<div class="card"><h2>Season starts ${g.notStarted ? `in ${g.startsIn} days` : 'after onboarding'}</h2><p class="muted">XP, tiers and your character sheet light up from day one.</p></div>`;
  const s = g.curSeason;
  const left = Math.max(0, daysBetween(c.today, s.end));
  const recent = g.events.filter(e => e.date > addDays(c.today, -7)).reverse();
  const lore = LORE[s.index];
  const rust = g.rust || { value: 0, level: 'clean' };
  const sum7 = recent.reduce((a, e) => a + e.xp, 0);

  return `<div class="stack">
    <section class="hero" style="background:radial-gradient(520px 280px at 100% 0%, color-mix(in srgb, ${s.color} 38%, transparent), transparent 70%), var(--panel)">
      <div class="row between" style="align-items:flex-start">
        <div class="stack" style="gap:6px">
          <div class="kicker">Season ${s.index + 1} of 8 · ${left} days left</div>
          <div class="big">${esc(s.name)}</div>
          <div class="muted small">${esc(s.tag)}</div>
          <div class="row wrap" style="margin-top:6px"><span class="chip accent">Tier ${s.tier}/${TIERS}</span><span class="chip">${fmtNum(s.xp)} season XP</span>${s.penaltyXp ? `<span class="chip bad">${icon('skull')}${fmtNum(s.penaltyXp)} lost</span>` : ''}</div>
        </div>
        ${ring(s.into / TIER_XP, 84, 9, `<div style="font:800 20px var(--font-d)">${s.tier}</div><div class="tiny dim">tier</div>`)}
      </div>
      <div class="tiers" style="margin-top:14px" id="tiers">
        ${[...Array(TIERS)].map((_, i) => { const t = i + 1, r = tierReward(s.index, t); const ch = lore?.chapters.find(x => x.tier === t); return `<div class="tier ${t <= s.tier ? 'got' : ''} ${t === s.tier + 1 ? 'cur' : ''} ${ch ? 'story' : ''}" ${t === s.tier + 1 ? 'id="tier-cur"' : ''}><b>${t}</b>${ch ? icon('book') : r ? icon(r.icon) : '<span style="display:block;height:22px"></span>'}</div>`; }).join('')}
      </div>
      ${(() => { const nx = [...Array(TIERS)].map((_, i) => i + 1).find(t => t > s.tier && (tierReward(s.index, t) || lore?.chapters.some(x => x.tier === t))); if (!nx) return ''; const r = tierReward(s.index, nx), ch = lore?.chapters.find(x => x.tier === nx); return `<div class="small muted">Next at tier ${nx}: <b style="color:var(--text)">${esc([ch ? `story chapter "${ch.title}"` : '', r ? r.label : ''].filter(Boolean).join(' + '))}</b></div>`; })()}
    </section>

    <div class="cols">
      <div class="stack">
        ${lore ? `<div class="card story">
          <div class="row between"><div class="row" style="gap:10px"><span class="ico-box">${icon('book')}</span><div><div class="up">The forge · season ${s.index + 1}</div><h3>${esc(lore.title)}</h3></div></div></div>
          <p class="story-p">${esc(lore.intro)}</p>
          ${lore.chapters.map(ch => ch.tier <= s.tier
            ? `<div class="chapter"><div class="up">Tier ${ch.tier} · ${esc(ch.title)}</div><p class="story-p">${esc(ch.text)}</p></div>`
            : `<div class="chapter locked"><div class="up">${icon('book')} Tier ${ch.tier} · locked</div><div class="small dim">Reach tier ${ch.tier} this season to read on.</div></div>`).join('')}
        </div>` : ''}

        <div class="card">
          <div class="row between"><div class="row" style="gap:10px"><span class="ico-box">${icon('map')}</span><div><div class="up">The journey</div><h3>104 weeks, one square each</h3></div></div></div>
          ${journey(g, c)}
        </div>

        <div class="card">
          <div class="row between"><div><div class="up">Character</div><h2>Level ${g.level} · ${esc(g.title)}</h2></div><span class="chip accent">Power ${g.stats.power}</span></div>
          <div style="margin-top:8px">${bar(g.pct)}</div>
          <div class="tiny dim" style="margin-top:4px">${fmtNum(g.into)} / ${fmtNum(g.need)} XP to level ${g.level + 1} · ${fmtNum(g.totalXp)} total · your level never drops</div>
          ${rust.value > 0 ? `<div class="rust-note r-${rust.level}">${icon('rust')}<span><b>Rust ${rust.value}</b> is holding every stat back ${Math.round(rust.value / RUST.statDivisor * 100)} %. Raw power ${g.stats.rawPower ?? g.stats.power}, shown ${g.stats.power}.</span></div>` : ''}
          <div style="margin-top:10px">${radar(g.stats.list)}</div>
          <div class="list">${g.stats.list.map(st => `<div class="li" style="padding:8px 0"><b style="width:44px">${st.key}</b><div class="grow"><div class="small">${esc(st.name)}</div><div class="tiny dim">${esc(st.hint)}</div></div>${st.raw != null && st.raw !== st.value ? `<span class="tiny bad" style="margin-right:6px">-${st.raw - st.value}</span>` : ''}<b class="num">${st.value}</b></div>`).join('')}</div>
        </div>

        <div class="card">
          <h3>Boss roadmap</h3>
          ${g.bosses.map(b => `<div class="boss ${b.defeated ? 'dead' : ''} ${b.current ? 'cur' : ''}">
            <div class="row between"><div class="row" style="gap:8px">${icon(b.defeated ? 'check' : b.staggered ? 'shield' : 'sword', b.defeated ? 'good' : b.staggered ? 'warn' : '')}<b>${esc(b.name)}</b></div>
              <span class="small ${b.defeated ? 'good' : 'muted'}">${b.defeated ? (b.date ? 'defeated ' + fmtDate(b.date) : 'defeated') : b.staggered ? `staggered · ${b.armor} plate${b.armor > 1 ? 's' : ''}` : b.hp != null ? `${fmtNum(b.hp, 1)} ${b.kind === 'bf' ? '%' : b.kind === 'weight' ? 'kg' : ''} left${b.armor ? ` · ${b.armor} armor` : ''}` : 'needs a scan'}</span></div>
            ${!b.defeated && b.hp != null && b.maxHp ? `<div style="margin-top:7px">${bar(b.hp / b.maxHp, 'hp thin')}</div>` : ''}
          </div>`).join('')}
          <div class="tiny dim" style="margin-top:8px">Each boss pays +${XP.boss} XP. Missed sessions add armor plates to the current weight boss; each completed session breaks one.</div>
        </div>
      </div>

      <div class="stack">
        ${rewardsCard(g)}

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
          <div class="row between"><h3>XP last 7 days</h3><span class="chip ${sum7 < 0 ? 'bad' : ''}">${sum7 >= 0 ? '+' : ''}${fmtNum(sum7)} XP</span></div>
          <div class="list" style="margin-top:4px">${recent.length ? recent.slice(0, 40).map(e => `<div class="li" style="padding:8px 0"><div class="grow"><div class="small ${e.xp < 0 ? 'bad' : ''}">${esc(e.label)}</div><div class="tiny dim">${fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })}</div></div><b class="num ${e.xp < 0 ? 'bad' : 'grad-text'}">${e.xp < 0 ? '' : '+'}${e.xp}</b></div>`).join('') : '<div class="dim small">Nothing yet this week.</div>'}</div>
          <details class="more" style="margin-top:8px"><summary>How XP works</summary>
            <div class="small muted" style="margin-top:8px;line-height:1.7">
              <b style="color:var(--text)">Earn:</b> planned session ${XP.session} · bonus ${XP.bonus} · zone-2 ${XP.cardio} · weigh-in ${XP.weighIn} · step goal ${XP.steps} · food logged ${XP.foodLogged} · protein ${XP.protein} · calories on target ${XP.kcalOnTarget} · sleep 7 h+ ${XP.sleep} · scan ${XP.scan} · PR ${XP.pr} · quest ${XP.quest} · week complete ${XP.weekComplete} · perfect week ${XP.perfectWeek} · day won ${XP.dayWon} · comeback ${XP.comeback} · redemption ${XP.redemption} · boss ${XP.boss}.<br>
              <b style="color:var(--text)">Lose (hard mode ${g.hardMode ? 'on' : 'off'}):</b> each missed planned session ${XP.missedSession} season XP, a week with zero sessions another ${XP.zeroWeek}. Season tiers can drop; your lifetime level never does.<br>
              <b style="color:var(--text)">Rust:</b> +${RUST.miss} per missed session, scraped off by training. It shrinks every stat.<br>
              <b style="color:var(--text)">Safety nets:</b> every 4-week streak earns a shield that saves a missed week from the penalty and the card (not from rust). Low-power weeks shrink the plan. ${PAUSES_PER_SEASON} pause weeks per season for sickness or travel.
            </div>
          </details>
        </div>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- journey map
function journey(g, c) {
  const cells = [];
  for (let w = 0; w < TOTAL_WEEKS; w++) {
    const wk = g.weeks[w];
    const st = wk ? (wk.status === 'current' ? 'current' : wk.status) : 'future';
    const sh = (g.shame || []).find(x => x.w === w);
    const redeemed = sh && sh.redeemedBy != null;
    const tip = wk ? `Week ${w + 1}: ${st}${wk.planned ? `, ${wk.done.length}/${wk.planned} sessions` : ''}${redeemed ? ', redeemed' : ''}` : `Week ${w + 1}`;
    cells.push(`<i class="jw s-${st} ${redeemed ? 'redeemed' : ''} ${w % SEASON_WEEKS === 0 ? 'sstart' : ''}" title="${esc(tip)}"></i>`);
  }
  const rows = [];
  for (let s = 0; s < 8; s++) rows.push(`<div class="jrow"><span class="jl" title="${esc(SEASON_META[s].name)}">S${s + 1}</span>${cells.slice(s * SEASON_WEEKS, (s + 1) * SEASON_WEEKS).join('')}</div>`);
  const count = (k) => g.weeks.filter(w => w.status === k).length;
  return `<div class="journey">${rows.join('')}</div>
    <div class="jlegend"><span><i class="jw s-perfect"></i>perfect ${count('perfect')}</span><span><i class="jw s-complete"></i>complete ${count('complete')}</span><span><i class="jw s-shielded"></i>shielded ${count('shielded')}</span><span><i class="jw s-paused"></i>paused ${count('paused')}</span><span><i class="jw s-missed"></i>missed ${count('missed')}</span>${count('grace') ? `<span><i class="jw s-grace"></i>before FORGE ${count('grace')}</span>` : ''}<span><i class="jw s-current"></i>now</span></div>`;
}

// ---------------------------------------------------------------- rewards
const KINDS = { level: 'Reach level', sessions: 'Complete sessions', season_tier: 'Reach season tier', boss: 'Defeat boss' };

function rewardsCard(g) {
  const list = g.rewards || [];
  return `<div class="card" id="rewards">
    <div class="row between"><div class="row" style="gap:10px"><span class="ico-box">${icon('gift')}</span><div><div class="up">Real rewards</div><h3>What you are playing for</h3></div></div><button class="btn sm" data-reward="new">${icon('plus')} Add</button></div>
    ${list.length ? `<div class="list" style="margin-top:8px">${list.map(r => `<button class="li link reward-li ${r.unlocked ? 'on' : ''}" data-reward="${esc(r.id)}">
        <span class="tick ${r.unlocked ? 'on' : ''}">${r.unlocked ? icon('check') : icon('gift')}</span>
        <div class="grow" style="text-align:left"><div class="t">${esc(r.text)}</div><div class="s">${esc(r.label)}${r.unlocked ? ' · unlocked, go get it' : ` · ${Math.round(r.progress * 100)} %`}</div>${r.unlocked ? '' : `<div style="margin-top:6px">${bar(r.progress, 'thin')}</div>`}</div>
      </button>`).join('')}</div>`
    : `<p class="small muted" style="margin-top:8px">Rewards you choose yourself work better than any badge. Tie something you really want to a milestone: new shoes at level 10, a weekend away when sub-100 falls, a massage after 50 sessions.</p>`}
  </div>`;
}

function rewardSheet(c, id) {
  const all = c.s.rewards || [];
  const r = all.find(x => x.id === id) || { kind: 'level', value: (c.game.level || 1) + 5, text: '' };
  const bosses = c.game.bosses.filter(b => b.kind === 'weight');
  sheet(`<h2>${id === 'new' ? 'New reward' : 'Edit reward'}</h2>
    <form class="stack" style="margin-top:12px">
      <label class="field">The reward<input name="text" type="text" maxlength="80" required value="${esc(r.text)}" placeholder="New running shoes"></label>
      <div class="grid g2">
        <label class="field">Unlocks when<select name="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${r.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field" data-v="num">Target<input name="value" type="number" min="1" value="${esc(typeof r.value === 'number' ? r.value : 10)}"></label>
        <label class="field hidden" data-v="boss">Boss<select name="boss">${bosses.map(b => `<option value="${esc(b.id)}" ${r.value === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      </div>
      <div class="row wrap"><button class="btn primary" type="submit">${icon('check')} Save</button>${id !== 'new' ? `<button class="btn danger" type="button" data-del>${icon('trash')} Delete</button>` : ''}</div>
    </form>`, (el, close) => {
    const kind = el.querySelector('[name=kind]');
    const sync = () => { const b = kind.value === 'boss'; el.querySelector('[data-v=num]').classList.toggle('hidden', b); el.querySelector('[data-v=boss]').classList.toggle('hidden', !b); };
    kind.addEventListener('change', sync); sync();
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = formData(el);
      if (!f.text.trim()) return;
      const value = f.kind === 'boss' ? f.boss : Math.max(1, num(f.value) || 1);
      const next = { id: id === 'new' ? uid() : id, text: f.text.trim(), kind: f.kind, value };
      await db.saveSettings({ rewards: id === 'new' ? [...all, next] : all.map(x => x.id === id ? next : x) });
      close(); toast(`${icon('gift')} Reward saved`);
    });
    el.querySelector('[data-del]')?.addEventListener('click', async () => { await db.saveSettings({ rewards: all.filter(x => x.id !== id) }); close(); });
  });
}

export function mount(root, c, args = []) {
  root.querySelector('#tier-cur')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (args[0] === 'rewards') root.querySelector('#rewards')?.scrollIntoView({ block: 'start' });
  else window.scrollTo(0, 0);
  root.querySelectorAll('[data-accent]').forEach(b => b.addEventListener('click', () => db.saveSettings({ accent: b.dataset.accent })));
  root.querySelectorAll('[data-reward]').forEach(b => b.addEventListener('click', () => rewardSheet(c, b.dataset.reward)));
}
