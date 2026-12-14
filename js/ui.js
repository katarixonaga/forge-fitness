// DOM helpers: escaping, icons, rings, bars, sheets and toasts.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  today: '<path d="M12 3c1.5 3.2 5 5.4 5 10a5 5 0 0 1-10 0c0-2.3 1-3.8 2.2-5 .2 1.8 1 3 2.3 3.5C11 9 11 6 12 3z"/>',
  dumbbell: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
  chart: '<path d="M4 19h16M6 15l4-4 3 3 5-6"/><circle cx="18" cy="8" r="1.3"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4"/>',
  more: '<circle cx="6" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/><circle cx="12" cy="12" r="1.6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9.5a4 4 0 0 1 6 0M12 9.5l1.4-1.6"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z"/>',
  flame: '<path d="M12 3c1.5 3.2 5 5.4 5 10a5 5 0 0 1-10 0c0-2.3 1-3.8 2.2-5 .2 1.8 1 3 2.3 3.5C11 9 11 6 12 3z"/>',
  star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6L12 4z"/>',
  crown: '<path d="M4 8l4 4 4-6 4 6 4-4-2 10H6L4 8zM6 20h12"/>',
  badge: '<circle cx="12" cy="9" r="5"/><path d="M9 13.5L8 21l4-2 4 2-1-7.5"/>',
  spark: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
  ladder: '<path d="M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8"/>',
  gym: '<path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6"/>',
  home: '<path d="M4 20V10l8-6 8 6v10h-5v-6H9v6H4z"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="8.5" r="2"/><path d="M8.5 17c.5-2.5 2-3.6 3.5-3.6s3 1.1 3.5 3.6"/>',
  foot: '<path d="M8 13c-1.5-3-1-7 1.5-7S12 9 11 13l-.5 3a2 2 0 0 1-4-.5L8 13zM14 8c.8-2.6 3-3 3.8-1.6.9 1.6-.4 4-1.3 5.6"/>',
  egg: '<path d="M12 3c3.5 0 6 5.5 6 9.5A6 6 0 0 1 6 12.5C6 8.5 8.5 3 12 3z"/>',
  mountain: '<path d="M3 19l6-10 4 6 2-3 6 7H3z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  leaf: '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15M5 19l8-8"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9H7z"/>',
  timer: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9.5M10 3h4"/>',
  swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2 7h-2M14 6h2"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2-6-2-3 1-4 3 3 3 1M12 15l3 6M10 9l-3 2v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  refresh: '<path d="M19 8a7.5 7.5 0 0 0-13.5 1M5 16a7.5 7.5 0 0 0 13.5-1M19 4v4h-4M5 20v-4h4"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
  food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 8h3"/>',
  sword: '<path d="M14 4h6v6L9 21l-2-2-2 1 1-2-2-2L15 5"/>',
  rust: '<path d="M12 3l2 2.3 3-.6.6 3 2.4 1.8-1.4 2.7 1.4 2.7-2.4 1.8-.6 3-3-.6L12 21l-2-2.3-3 .6-.6-3L4 14.5l1.4-2.7L4 9.1l2.4-1.8.6-3 3 .6z"/><path d="M9.5 10.5l1.5 1.5M14 9l-1 2.5M13 15l1 .5"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18M12 9v11M12 9c-1.5-3-5-4-5-1.5S10 9 12 9zM12 9c1.5-3 5-4 5-1.5S14 9 12 9z"/>',
  skull: '<path d="M12 3a7.5 7.5 0 0 0-5 13v3h10v-3a7.5 7.5 0 0 0-5-13z"/><circle cx="9.3" cy="11" r="1.6"/><circle cx="14.7" cy="11" r="1.6"/><path d="M10.5 19v2M13.5 19v2"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2V5zM4 20a2 2 0 0 0 2 2h13v-4"/>',
  hammer: '<path d="M14 4l6 6-3 3-6-6zM11 7L4 20M7 4l4 3"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  alert: '<path d="M12 4l9 16H3L12 4zM12 10v4.5M12 17.5h.01"/>',
};
export function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.info}</svg>`;
}

// Heat scale (same stops as --heat in styles.css): the colour steel glows at a given fill.
const HEAT = [[0, [92, 26, 14]], [.22, [168, 48, 26]], [.45, [229, 83, 31]], [.65, [255, 138, 42]], [.84, [255, 201, 92]], [1, [255, 240, 200]]];
export function heatAt(p) {
  const x = Math.max(0, Math.min(1, p || 0));
  let i = 1; while (i < HEAT.length - 1 && HEAT[i][0] < x) i++;
  const [p0, c0] = HEAT[i - 1], [p1, c1] = HEAT[i], t = (x - p0) / (p1 - p0 || 1);
  return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(',')})`;
}

export function ring(pct, size = 64, stroke = 7, inner = '', color = null) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct || 0));
  // Rings read the heat scale too, never darker than a working ember so a near-empty ring stays visible.
  color = color || heatAt(.3 + p * .7);
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" style="transition:stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)"/>
    </svg><div class="c">${inner}</div></div>`;
}

export function bar(pct, cls = '') {
  return `<div class="bar ${cls}" style="--p:${Math.max(0, Math.min(1, pct || 0)).toFixed(3)}"><i></i></div>`;
}

let toastBox = null;
export function toast(msg, kind = '', ms = 3200) {
  if (!toastBox) { toastBox = document.createElement('div'); toastBox.className = 'toasts'; toastBox.setAttribute('role', 'status'); document.body.appendChild(toastBox); }
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = msg;
  toastBox.appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, ms);
}

/** Bottom sheet. `build(el, close)` fills it; returns a close function. */
export function sheet(html, onMount) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.dataset.route = location.hash;
  scrim.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  const close = () => { scrim.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  scrim.addEventListener('click', (e) => { if (e.target === scrim || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  scrim._close = close;
  document.body.appendChild(scrim);
  const first = scrim.querySelector('input,select,textarea');
  if (first) setTimeout(() => first.focus(), 60);
  onMount?.(scrim.querySelector('.sheet'), close);
  return close;
}

export function formData(el) {
  const out = {};
  el.querySelectorAll('[name]').forEach(i => {
    if (i.type === 'checkbox') out[i.name] = i.checked;
    else out[i.name] = i.value;
  });
  return out;
}

/** Gradient defs used by rings and charts, injected once. */
export function svgDefs() {
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="areagrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--a1)" stop-opacity=".28"/><stop offset="1" stop-color="var(--a1)" stop-opacity="0"/></linearGradient>
  </defs></svg>`;
}
