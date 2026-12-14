// Small hand-made SVG charts sized to their container (crisp text, no library).

import { parseDate, daysBetween, fmtDate } from './core/util.js';
import { esc } from './ui.js';

const observers = new Set();
/** Disconnect resize observers of charts from the previous view. */
export function disposeCharts() { observers.forEach(o => o.disconnect()); observers.clear(); }
function watch(el, draw) {
  const ro = new ResizeObserver(() => { if (Math.abs((el._w || 0) - el.clientWidth) > 8) { el._w = el.clientWidth; draw(); } });
  el._w = el.clientWidth; ro.observe(el); observers.add(ro);
}

/**
 * Time-series line chart.
 * opts: { series: [{ name, points: [{date, y}], color, width, dash, area, dots, step }], height,
 *         yFmt, hlines: [{y, label, color}], from, to, yPad }
 */
export function lineChart(el, opts) {
  const draw = () => {
    const W = Math.max(260, el.clientWidth || 320);
    const H = opts.height || 220;
    const m = { l: 40, r: 12, t: 12, b: 24 };
    const all = opts.series.flatMap(s => s.points.filter(p => Number.isFinite(p.y)));
    if (!all.length) { el.innerHTML = `<div class="dim small" style="padding:30px 0;text-align:center">${esc(opts.empty || 'No data yet')}</div>`; return; }
    const from = opts.from || all.reduce((a, p) => (p.date < a ? p.date : a), all[0].date);
    const to = opts.to || all.reduce((a, p) => (p.date > a ? p.date : a), all[0].date);
    const span = Math.max(1, daysBetween(from, to));
    const ys = all.map(p => p.y).concat((opts.hlines || []).map(h => h.y).filter(Number.isFinite));
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const pad = opts.yPad ?? Math.max(0.5, (hi - lo) * 0.12);
    lo -= pad; hi += pad;
    if (opts.yMin != null) lo = Math.min(lo, opts.yMin);
    const x = (d) => m.l + (daysBetween(from, d) / span) * (W - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    const fmt = opts.yFmt || ((v) => v.toFixed(0));

    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(opts.label || 'chart')}">`;
    // grid
    s += '<g class="grid">';
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const v = lo + ((hi - lo) * i) / ticks, yy = y(v);
      s += `<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/><text x="${m.l - 6}" y="${yy + 4}" text-anchor="end">${fmt(v)}</text>`;
    }
    s += '</g>';
    // x labels
    const nx = Math.min(6, Math.max(2, Math.floor(W / 110)));
    for (let i = 0; i <= nx; i++) {
      const d = new Date(parseDate(from).getTime() + (span * i / nx) * 86400000);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const opt = span > 300 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' };
      s += `<text x="${x(ds)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nx ? 'end' : 'middle'}">${fmtDate(ds, opt)}</text>`;
    }
    for (const h of opts.hlines || []) {
      if (!Number.isFinite(h.y)) continue;
      s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(h.y)}" y2="${y(h.y)}" stroke="${h.color || 'var(--good)'}" stroke-dasharray="5 5" stroke-width="1.3"/>`;
      // Label on the left: the projection line always meets the goal on the right edge.
      s += `<text x="${m.l + 6}" y="${y(h.y) - 6}" text-anchor="start" style="fill:${h.color || 'var(--good)'};paint-order:stroke;stroke:var(--panel);stroke-width:4px;stroke-linejoin:round">${esc(h.label || '')}</text>`;
    }
    for (const se of opts.series) {
      const pts = se.points.filter(p => Number.isFinite(p.y) && p.date >= from && p.date <= to);
      if (!pts.length) continue;
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
      if (se.area && pts.length > 1) s += `<path d="${d}L${x(pts[pts.length - 1].date)},${H - m.b}L${x(pts[0].date)},${H - m.b}Z" fill="url(#areagrad)"/>`;
      if (se.dots) for (const p of pts) s += `<circle cx="${x(p.date)}" cy="${y(p.y)}" r="${se.dotR || 2.4}" fill="${se.color}" opacity="${se.dotOpacity ?? .55}"/>`;
      if (!se.dotsOnly && pts.length > 1) s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.width || 2.4}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    s += `<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="var(--text3)" stroke-width="1" opacity="0"/></svg>`;
    el.innerHTML = `<div class="chart-wrap">${s}<div class="chart-tip hidden"></div></div>`;

    // hover / touch tooltip
    const svg = el.querySelector('svg'), tip = el.querySelector('.chart-tip'), xh = el.querySelector('.xh');
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      const t = Math.round(((cx - m.l) / (W - m.l - m.r)) * span);
      if (t < 0 || t > span) return;
      const target = new Date(parseDate(from).getTime() + t * 86400000);
      const ds = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
      const rows = [];
      for (const se of opts.series) {
        if (se.noTip) continue;
        let best = null;
        for (const p of se.points) if (Number.isFinite(p.y) && (!best || Math.abs(daysBetween(p.date, ds)) < Math.abs(daysBetween(best.date, ds)))) best = p;
        if (best && Math.abs(daysBetween(best.date, ds)) <= Math.max(2, span / 60)) rows.push(`<span style="color:${se.color}">●</span> ${esc(se.name)}: <b>${fmt(best.y)}</b>`);
      }
      if (!rows.length) { tip.classList.add('hidden'); xh.setAttribute('opacity', 0); return; }
      tip.innerHTML = `<div class="dim tiny">${fmtDate(ds, { weekday: 'short', day: 'numeric', month: 'short' })}</div>${rows.join('<br>')}`;
      tip.style.left = `${Math.min(Math.max(cx, 70), W - 70)}px`; tip.style.top = `${m.t + 10}px`;
      tip.classList.remove('hidden');
      xh.setAttribute('x1', x(ds)); xh.setAttribute('x2', x(ds)); xh.setAttribute('opacity', .6);
    };
    const leave = () => { tip.classList.add('hidden'); xh.setAttribute('opacity', 0); };
    svg.addEventListener('mousemove', move); svg.addEventListener('mouseleave', leave);
    svg.addEventListener('touchstart', move, { passive: true }); svg.addEventListener('touchmove', move, { passive: true }); svg.addEventListener('touchend', leave);
  };
  draw();
  watch(el, draw);
}

/** 1, 2, 2.5 or 5 x 10^n step for round axis labels. */
function niceStep(x) {
  const p = 10 ** Math.floor(Math.log10(x || 1)), f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Simple vertical bars per day: points [{date, y}], goal line. */
export function barChart(el, { points, goal, color = 'var(--a1)', height = 150, yFmt = (v) => Math.round(v).toLocaleString('en-GB'), label, isGood }) {
  const draw = () => {
    const W = Math.max(260, el.clientWidth || 320), H = height, m = { l: 40, r: 8, t: 10, b: 22 };
    if (!points.length) { el.innerHTML = '<div class="dim small" style="padding:30px 0;text-align:center">No data yet</div>'; return; }
    const raw = Math.max(goal || 0, ...points.map(p => p.y || 0)) * 1.1 || 1;
    const step = niceStep(raw / 3), hi = step * Math.ceil(raw / step);
    const bw = (W - m.l - m.r) / points.length;
    // As many date labels as fit without touching (about 52 px each, 22 px for weekday letters).
    const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor((W - m.l - m.r) / (points.length <= 14 ? 22 : 52)))));
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label || 'bars')}"><g class="grid">`;
    for (let i = 0; i <= Math.round(hi / step); i++) { const v = step * i, yy = m.t + (1 - v / hi) * (H - m.t - m.b); s += `<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/><text x="${m.l - 6}" y="${yy + 4}" text-anchor="end">${v >= 1000 ? Math.round(v / 1000) + 'k' : Math.round(v)}</text>`; }
    s += '</g>';
    points.forEach((p, i) => {
      const h = ((p.y || 0) / hi) * (H - m.t - m.b);
      const ok = isGood ? isGood(p.y) : goal && p.y >= goal;
      s += `<rect x="${m.l + i * bw + bw * 0.15}" y="${H - m.b - h}" width="${bw * 0.7}" height="${Math.max(0, h)}" rx="${Math.min(4, bw * 0.3)}" fill="${ok ? 'var(--good)' : color}" opacity="${ok ? .95 : .7}"><title>${esc(fmtDate(p.date))}: ${yFmt(p.y || 0)}</title></rect>`;
      if ((points.length - 1 - i) % every === 0) s += `<text x="${m.l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${fmtDate(p.date, points.length <= 14 ? { weekday: 'narrow' } : { day: 'numeric', month: 'short' })}</text>`;
    });
    if (goal) { const yy = m.t + (1 - goal / hi) * (H - m.t - m.b); s += `<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}" stroke="var(--good)" stroke-dasharray="4 4"/>`; }
    el.innerHTML = s + '</svg>';
  };
  draw();
  watch(el, draw);
}

/** Radar for the 5 character stats (0-100). */
export function radar(stats, size = 240) {
  const n = stats.length, c = size / 2, R = size / 2 - 34;
  const pt = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v]; };
  let s = `<svg class="chart" viewBox="0 0 ${size} ${size}" style="max-width:${size}px;margin:auto" role="img" aria-label="Character stats">`;
  for (const lv of [0.25, 0.5, 0.75, 1]) s += `<polygon points="${stats.map((_, i) => pt(i, lv).join(',')).join(' ')}" fill="none" stroke="var(--line)" stroke-width="1"/>`;
  stats.forEach((_, i) => { const [x, y] = pt(i, 1); s += `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="var(--line)"/>`; });
  s += `<polygon points="${stats.map((st, i) => pt(i, Math.max(0.04, st.value / 100)).join(',')).join(' ')}" fill="color-mix(in srgb, var(--a1) 28%, transparent)" stroke="var(--a1)" stroke-width="2.2" stroke-linejoin="round"/>`;
  stats.forEach((st, i) => {
    const [x, y] = pt(i, 1.22);
    s += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" style="fill:var(--text2);font-weight:700;font-size:11.5px">${esc(st.key)}</text>`;
    s += `<text x="${x}" y="${y + 13}" text-anchor="middle" dominant-baseline="middle" style="fill:var(--text);font-weight:800;font-size:12px">${st.value}</text>`;
  });
  return s + '</svg>';
}
