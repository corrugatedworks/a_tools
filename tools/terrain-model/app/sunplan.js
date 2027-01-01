// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the sheet "Sun before and after": the hours of sun on the ground around your building, now and with it, what
// the neighbours and the open spaces lose, and the sun on your own walls on that day and in a whole year. Without a building
// of yours: the sun in the whole chosen area as it is. The work is done in sunwork.js, beside the page. The list of parts is in ../app.js.
import { $, M } from './site.js';
import { CUT, extents, inCut, sized } from './area.js';
import { beside } from './beside.js';
import { JOBS } from './jobs.js';
import { MAPS } from './paint.js';
import { MINE_COLOR, footprint, mineIn, mineOf } from './mine.js';
import { asBlocks } from './ready.js';
import { DIR8 } from './view.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DAY = { '03-21': '21 March', '06-21': '21 June', '12-21': '21 December' }, MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const h1 = v => (Math.round(v * 10) / 10).toFixed(1), n0 = v => Math.round(v).toLocaleString('en-US'), pc = v => Math.round(100 * v) + ' %', faces = az => DIR8[Math.round(az / 45) % 8];
export const sunning = () => $('pWhat').value === 'sun' && !!M, sunDayText = () => DAY[$('sunOn').value];
const LEAST = 2;   // hours: what the guide for daylight asks for a garden on 21 March
let SUN = null, GETTING = null, WEATHER = null;
const sunKey = () => JSON.stringify([+M.built, M.formSig, M.water, $('mine').value, $('ready').value, $('sunOn').value, M.buildings.reduce((a, b) => a + b.z1, 0), M.buildings.length]);
export const sunNow = () => (SUN && SUN.key === sunKey() ? SUN : null);

// The area: your building with room around it for its shadow, within the model; without one the whole
// chosen area, or the middle of it when it is larger than MOST: beyond that the grid of 400 points a side gets too coarse.
const MOST = 2000;   // metres
function around() {
  const F = footprint(), m = mineOf(), [w, e, s, n] = extents(M.half); let b = [w, e, s, n];
  const part = !F.length && (e - w > MOST + 1 || n - s > MOST + 1), mid = (u, v) => (v - u > MOST ? [(u + v - MOST) / 2, (u + v + MOST) / 2] : [u, v]); if (part) b = [...mid(w, e), ...mid(s, n)];
  if (F.length) { const xs = F.flatMap(p => p.outer.map(q => q[0])), ys = F.flatMap(p => p.outer.map(q => q[1])), c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], r = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + Math.max(40, Math.min(100, 2.5 * m.h)); b = [c[0] - r, c[0] + r, c[1] - r, c[1] + r]; }
  const a = [Math.max(w, b[0]), Math.min(e, b[1]), Math.max(s, b[2]), Math.min(n, b[3])], side = Math.max(a[1] - a[0], a[3] - a[2]), cell = Math.max(1, F.length ? Math.ceil(side / 24) / 10 : side / 400);
  return { area: [a[0], a[0] + Math.round((a[1] - a[0]) / cell) * cell, a[3] - Math.round((a[3] - a[2]) / cell) * cell, a[3]], cell, part, whole: a.every((v, i) => (F.length ? Math.abs(v - b[i]) < 1 : Math.abs(v - [w, e, s, n][i]) > 1)) };
}
// Why a large area is not drawn whole: for the page and the notes of the sheet.
const LIMIT = `The sun drawing is limited to ${MOST / 1000} × ${MOST / 1000} km. In a larger area its grid would be too coarse to show the shadows reliably, so it covers the middle of your area, with a point every ${MOST / 400} m.`;
export const sunLimit = () => (M && around().part ? LIMIT : '');
// Parks, gardens, playgrounds and sports grounds of the map in the area, and the courtyards of the buildings that stand now.
function openSpaces([w, e, s, n], own) {
  const hit = r => { const x = r.map(p => p[0]), y = r.map(p => p[1]); return Math.min(...x) < e && Math.max(...x) > w && Math.min(...y) < n && Math.max(...y) > s; }, big = r => Math.abs(ATTerrain.signedArea(r)), built = b => !b.wall && !b.bridge;
  const list = M.lay.cover.filter(p => ['park', 'grass', 'sport'].includes(p.cls) && big(p.outer) >= 60 && hit(p.outer)).map(p => ({ name: p.name || { park: 'Park or garden', grass: 'Grass', sport: 'Sports ground' }[p.cls], outer: p.outer, holes: p.holes || [] }));
  M.buildings.filter(b => built(b) && b.holes.length && hit(b.outer)).forEach(b => b.holes.filter(r => big(r) >= 40).forEach(r => list.push({ name: b.mine ? 'Courtyard of your building' : 'Courtyard', outer: r, holes: [], mine: !!b.mine })));
  return list.filter(p => !own.length || p.mine || !own.some(f => ATTerrain.inside(ATTerrain.interiorPoint(p.outer) || p.outer[0], f.outer)));
}
// One sun for every hour of a year, in the middle of the hour that a value of the weather covers.
function yearSuns(Y) { const t0 = Date.UTC(Y, 0, 1), n = (Date.UTC(Y + 1, 0, 1) - t0) / 36e5; return Array.from({ length: n }, (_, i) => { const d = new Date(t0 + i * 36e5 - 18e5), s = ATSun.position(d, M.site.lat, M.site.lng); return { alt: s.alt, az: s.az, m: d.getUTCMonth() }; }); }
async function weather(Y) {
  const s = M.site, key = [s.lat.toFixed(2), s.lng.toFixed(2), Y].join(); if (WEATHER && WEATHER.key === key) return WEATHER.v;
  const j = await ATools.fetchJson('https://archive-api.open-meteo.com/v1/archive?' + new URLSearchParams({ latitude: s.lat.toFixed(3), longitude: s.lng.toFixed(3), start_date: `${Y}-01-01`, end_date: `${Y}-12-31`, hourly: 'shortwave_radiation,direct_radiation,diffuse_radiation', timezone: 'GMT' }), {}, 40000), h = j.hourly || {};
  const v = ['direct_radiation', 'diffuse_radiation', 'shortwave_radiation'].map(k => h[k]); if (!v.every(a => Array.isArray(a) && a.length > 8000)) throw new Error('empty'); WEATHER = { key, v }; return v;
}
// The numbers for the building, the day and the place as they are; kept until one of them changes. → { done, stop }
export function sunReady(tell = () => {}) {
  const key = sunKey(); if (sunNow()) return { done: Promise.resolve(SUN), stop() {} }; if (GETTING && GETTING.key === key) return GETTING; if (GETTING) GETTING.stop();
  const own = mineIn(), G = around(), plain = b => ({ outer: b.outer, holes: b.holes, z0: b.z0, z1: b.z1, mine: !!b.mine }), [w, e, s, n] = G.area, far = b => { const p = b.outer[0]; return p[0] < w - 260 || p[0] > e + 260 || p[1] < s - 260 || p[1] > n + 260; }, list = l => l.filter(b => !b.bridge && !far(b)).map(plain);
  const now = asBlocks(own.length ? M.before.buildings : M.buildings), Y = new Date().getFullYear(), [mo, d] = $('sunOn').value.split('-').map(Number), min = 10, suns = ATSunWind.positions(M.site.lat, M.site.lng, { Y, M: mo, D: d }, M.site.lng / 15, min).map(p => ({ alt: p.alt, az: p.az }));
  const nx = Math.round((e - w) / G.cell), ny = Math.round((n - s) / G.cell), mask = CUT ? Uint8Array.from({ length: nx * ny }, (_, q) => inCut(w + (q % nx + 0.5) * G.cell, n - (Math.floor(q / nx) + 0.5) * G.cell)) : null;
  let off = false, job = null; const after = own.length ? list(asBlocks()) : null, m = M;
  const run = async () => {
    let W = null, why = ''; if (own.length) { try { W = await weather(Y - 1); } catch (x) { why = 'The weather of last year could not be loaded, so the energy on the walls is not given.'; } } if (off) throw Object.assign(new Error('stopped'), { stopped: true });
    const o = { T: { n: m.T.n, half: m.T.half, step: m.T.step, z: m.T.z }, area: G.area, cell: G.cell, mask, now: list(now), after, own: own.map(plain), suns, dt: min / 60, opens: openSpaces(G.area, own).sort((a, b) => Math.abs(ATTerrain.signedArea(b.outer)) - Math.abs(ATTerrain.signedArea(a.outer))).slice(0, own.length ? undefined : 40), least: LEAST, year: own.length ? { suns: yearSuns(Y - 1), ...(W ? { B: W[0], D: W[1], G: W[2] } : {}) } : null };
    job = beside('sun', [o], tell, JOBS.sun); const r = await job.done;
    const out = { key, ...r, whole: G.whole, part: G.part, day: $('sunOn').value, h: own.length ? mineOf().h : 0, n: own.length ? mineOf().n : 0, year: W ? Y - 1 : null, why, blocks: { now: o.now, after }, text: '' }; r.own.forEach((f, i) => { f.name = i < 26 ? String.fromCharCode(65 + i) : 'A' + String.fromCharCode(39 + i); });
    out.sum = figures(out); SUN = out; return out;
  };
  const g = { key, stop() { off = true; if (job) job.stop(); if (GETTING === g) GETTING = null; } }; g.done = run().finally(() => { if (GETTING === g) GETTING = null; }); GETTING = g; return g;
}
// The figures of the ground in the area.
function figures(r) {
  const a = { n: 0, now: 0, after: 0, okNow: 0, okAfter: 0, less: 0, more: 0 }, c = r.cell ** 2, end = r.after || r.now;
  for (let q = 0; q < r.now.length; q++) { const u = r.now[q], v = end[q]; if (Number.isNaN(u) || Number.isNaN(v)) continue; a.n++; a.now += u; a.after += v; if (u >= LEAST - 1e-6) a.okNow++; if (v >= LEAST - 1e-6) a.okAfter++; if (u - v >= 1 - 1e-6) a.less += c; if (v - u >= 1 - 1e-6) a.more += c; }
  const k = Math.max(1, a.n); return { ground: a.n * c, now: a.now / k, after: a.after / k, okNow: a.okNow / k, okAfter: a.okAfter / k, less: a.less, more: a.more };
}
// What the sheet says, as sentences: for the notes on it and for the page.
export function sunSays(r = sunNow()) {
  if (!r) return []; const f = r.sum, day = DAY[r.day], out = [];
  if (!r.after) { out.push(`On ${day} the ground here gets ${h1(f.now)} hours of sun on average, and the day has ${h1(r.dayH)} hours of sun without buildings.`, `${pc(f.okNow)} of the open ground gets at least ${LEAST} hours.`); return out; }
  out.push(`On ${day} the ground around your building gets ${h1(f.after)} hours of sun on average, ${h1(f.after) === h1(f.now) ? 'about as much as today' : `and today it gets ${h1(f.now)} hours`}.`);
  out.push(f.less < 1 ? 'No place on the ground loses an hour of sun or more.' : `${sized(f.less)} of ground loses an hour of sun or more.`); if (f.more >= 1) out.push(`${sized(f.more)} gains an hour or more, because buildings that stand there now are gone.`);
  const l = r.lost.filter(x => x.now - x.after >= 0.25); out.push(l.length ? `${l.length === 1 ? 'One wall' : l.length + ' walls'} of the neighbours ${l.length === 1 ? 'loses' : 'lose'} a quarter of an hour or more. The wall marked 1 gets ${h1(l[0].after)} hours instead of ${h1(l[0].now)}.` : 'No wall of the neighbours loses a quarter of an hour of sun.');
  if (r.day === '03-21' && r.opens.some(x => !x.mine)) { const bad = r.opens.filter(x => !x.mine && fails(x)); out.push(bad.length ? `${bad.length === 1 ? 'One open space' : bad.length + ' open spaces'} would no longer pass the check for sun on 21 March.` : 'All open spaces pass the check for sun on 21 March, or lose too little to matter.'); }
  if (r.why) out.push(r.why); return out;
}
// The British guide for daylight (BRE 209): on 21 March at least half of a garden or open space should get two hours of
// sun; where it does not, the part that does should stay at least 0.8 times what it was. It is meant for one space at a time.
const fails = x => x.after < 0.5 && x.after < 0.8 * x.now - 1e-9;

// ---------- The drawings of the sheet, in metres, north up ----------
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), HOURS = () => MAPS.sunh, classOf = v => { const b = HOURS().breaks; let i = 0; while (i < b.length && v >= b[i] - 1e-6) i++; return i; };
const LOSS = [[3, '#7a2417', '3 h or more'], [2, '#b2452f', '2 to 3 h'], [1, '#dc8a6c', '1 to 2 h'], [0.5, '#f3cdb9', 'half an hour to 1 h']], GAIN = '#7fb7b8', NONE = '#f4f2ec', lossColor = d => (LOSS.find(l => d >= l[0] - 1e-6) || [])[1] || (d <= -0.5 + 1e-6 ? GAIN : NONE);
function raster(r, color) {
  const c = document.createElement('canvas'); c.width = r.nx; c.height = r.ny; const g = c.getContext('2d'), im = g.createImageData(r.nx, r.ny);
  for (let q = 0; q < r.nx * r.ny; q++) { const k = color(q); if (!k) continue; const [a, b, d] = hex(k); im.data.set([a, b, d, 255], 4 * q); } g.putImageData(im, 0, 0); return c.toDataURL('image/png');
}
function map(r, color, blocks, over = '') {
  const [w, e, s, n] = r.area, W = e - w, H = n - s, X = x => (x - w).toFixed(2), Y = y => (n - y).toFixed(2), ring = g => 'M' + g.map(p => X(p[0]) + ' ' + Y(p[1])).join('L') + 'Z', near = b => b.outer.some(p => p[0] > w - 60 && p[0] < e + 60 && p[1] > s - 60 && p[1] < n + 60), path = l => l.filter(near).map(b => [b.outer, ...b.holes].map(ring).join('')).join(''), id = 'sm' + (map.n = (map.n || 0) + 1), bar = [5, 10, 20, 50, 100, 200, 500, 1000].filter(v => v < W / 4).pop() || 5, u = W / (r.after ? 100 : 190);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}"><clipPath id="${id}"><rect width="${W.toFixed(2)}" height="${H.toFixed(2)}"/></clipPath><g clip-path="url(#${id})"><rect width="${W.toFixed(2)}" height="${H.toFixed(2)}" fill="#ffffff"/><image width="${W.toFixed(2)}" height="${H.toFixed(2)}" preserveAspectRatio="none" style="image-rendering:pixelated" href="${raster(r, color)}"/>`
    + `<path d="${path(blocks.filter(b => !b.mine))}" fill="#ffffff" fill-rule="evenodd" stroke="#4a4945" stroke-width="${(0.25 * u).toFixed(2)}"/><path d="${path(blocks.filter(b => b.mine))}" fill="${MINE_COLOR}" fill-rule="evenodd" stroke="#1b1b19" stroke-width="${(0.4 * u).toFixed(2)}"/>${over ? over({ X, Y, u, ring }) : ''}</g>`
    + `<rect width="${W.toFixed(2)}" height="${H.toFixed(2)}" fill="none" stroke="#1b1b19" stroke-width="${(0.4 * u).toFixed(2)}"/><g transform="translate(${(2.5 * u).toFixed(2)} ${(H - 3 * u).toFixed(2)})"><rect x="${(-u).toFixed(2)}" y="${(-4.6 * u).toFixed(2)}" width="${(bar + 11 * u).toFixed(2)}" height="${(6.4 * u).toFixed(2)}" fill="#ffffff" fill-opacity="0.85"/><rect width="${bar}" height="${(0.7 * u).toFixed(2)}" fill="#1b1b19"/><text y="${(-1.2 * u).toFixed(2)}" font-size="${(2.8 * u).toFixed(2)}">${bar} m</text></g></svg>`;
}
const dot = (x, y, u, t, fill = '#1b1b19') => `<circle cx="${x}" cy="${y}" r="${(2.2 * u).toFixed(2)}" fill="${fill}" stroke="#ffffff" stroke-width="${(0.3 * u).toFixed(2)}"/><text x="${x}" y="${(+y + 0.95 * u).toFixed(2)}" font-size="${(2.7 * u).toFixed(2)}" font-weight="700" fill="#ffffff" text-anchor="middle">${t}</text>`;
// Your walls unfolded, all at one scale, side by side: each stands on its line, with its letter and the way it faces.
function wallsDrawing(r) {
  const l = r.own.filter(f => !f.hidden && f.len >= 2), gap = 6, total = l.reduce((a, f) => a + f.len + gap, 0), H = Math.max(...l.map(f => f.h)), rows = []; if (!l.length) return null;
  const want = Math.max(...l.map(f => f.len), Math.sqrt(total * (H + 14) * 3.4)); let row = [], len = 0; l.forEach(f => { if (row.length && len + f.len > want) { rows.push(row); row = []; len = 0; } row.push(f); len += f.len + gap; }); rows.push(row);
  const W = Math.max(...rows.map(q => q.reduce((a, f) => a + f.len + gap, -gap))), u = Math.max(W / 100, 0.35), rh = H + 9 * u; let s = '';
  rows.forEach((q, k) => { let x = 0; const y0 = k * rh + H + u; q.forEach(f => {
    const cw = f.len / f.cu, ch = f.h / f.cz; for (let j = 0; j < f.cz; j++) for (let i = 0; i < f.cu; i++) { const v = f.v[j * f.cu + i]; s += `<rect x="${(x + i * cw).toFixed(2)}" y="${(y0 - f.h + j * ch).toFixed(2)}" width="${(cw + 0.02).toFixed(2)}" height="${(ch + 0.02).toFixed(2)}" fill="${Number.isNaN(v) ? '#dddad2' : HOURS().ramp[classOf(v)]}"/>`; }
    s += `<rect x="${x.toFixed(2)}" y="${(y0 - f.h).toFixed(2)}" width="${f.len.toFixed(2)}" height="${f.h.toFixed(2)}" fill="none" stroke="#1b1b19" stroke-width="${(0.2 * u).toFixed(2)}"/><path d="M${(x - gap / 2).toFixed(2)} ${y0.toFixed(2)}H${(x + f.len + gap / 2).toFixed(2)}" stroke="#1b1b19" stroke-width="${(0.45 * u).toFixed(2)}"/>${dot((x + 2.4 * u).toFixed(2), (y0 + 3.6 * u).toFixed(2), u, f.name)}<text x="${(x + 5.4 * u).toFixed(2)}" y="${(y0 + 4.5 * u).toFixed(2)}" font-size="${(2.5 * u).toFixed(2)}">${faces(f.az)}</text>`; x += f.len + gap; }); });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(-gap / 2).toFixed(2)} 0 ${(W + gap).toFixed(2)} ${(rows.length * rh + u).toFixed(2)}">${s}</svg>`;
}
const legendRow = (y, c, t) => `<rect y="${y}" width="6" height="3.6" fill="${c}" stroke="#8d877b" stroke-width="0.1"/><text x="8.5" y="${y + 2.9}" font-size="2.7">${t}</text>`;
function legend(r) {
  const ramp = HOURS().ramp, lab = HOURS().labels; let s = `<text y="2.4" font-size="2.5" fill="#4a4945">Hours of sun on ${DAY[r.day]}</text>`, y = 4.4; ramp.forEach((c, i) => { s += legendRow(y, c, esc(lab[i])); y += 4.8; });
  let g = ''; if (r.after) { let z = 4.4; g = `<text y="2.4" font-size="2.5" fill="#4a4945">Sun that is lost</text>`; LOSS.forEach(l => { g += legendRow(z, l[1], l[2]); z += 4.8; }); g += legendRow(z, GAIN, 'half an hour or more gained'); z += 4.8; g += legendRow(z, MINE_COLOR, 'Your building'); z += 4.8; g += legendRow(z, '#dddad2', 'wall behind a neighbour'); y = Math.max(y, z + 4.8); }
  return { svg: `<g>${s}</g><g transform="translate(37 0)">${g}</g>`, h: y };
}
// The maps in one row at the top (one map: as large as fits), and under it the rest in two columns, each at its own size.
function arrange(P, A, K, maps) {
  P.forEach((p, i) => { p.no = i + 1; const v = /viewBox="([-\d. ]+)"/.exec(p.body)[1].split(' ').map(Number); p.w = v[2]; p.a = v[2] / v[3]; p.table = /data-table/.test(p.body.slice(0, 200)); });
  const cap = 9 * K, gap = 7 * K, top = P.slice(0, maps), rest = P.slice(maps), put = (p, x, y, w) => ATSheet.panels([p], { x, y, w, h: w / p.a + cap }, { k: K }), cols = [[], []], cw = (A.w - 2 * gap) / 2;
  rest.forEach(p => { p.fit = p.table ? Math.min(cw, p.w * K) : Math.min(cw, 62 * K * p.a); p.tall = p.fit / p.a + cap; const h = cols.map(c => c.reduce((a, q) => a + q.tall + gap, 0)); cols[h[0] <= h[1] ? 0 : 1].push(p); });
  const need = Math.max(0, ...cols.map(c => c.reduce((a, q) => a + q.tall + gap, 0))), mw = Math.min((A.w - (maps - 1) * gap) / maps, (Math.max(A.h * 0.4, A.h - need) - cap) * top[0].a), under = mw / top[0].a + cap + gap, k = Math.min(1.3, (A.h - under) / Math.max(1, need - gap), ...rest.map(p => Math.max(1, cw / p.fit)));
  const x0 = A.x + (A.w - maps * mw - (maps - 1) * gap) / 2; let s = top.map((p, i) => put(p, x0 + i * (mw + gap), A.y, mw)).join('');
  cols.forEach((c, j) => { let y = A.y + under; c.forEach(p => { const w = Math.max(10, (p.tall * k - cap) * p.a); s += put(p, (rest.length > 1 ? A.x : x0) + j * (cw + 2 * gap), y, Math.min(cw, w)); y += p.tall * k + gap * Math.min(1, k); }); });
  return s;
}
export function sunSvg() {
  const r = sunNow(); if (!r) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><rect width="420" height="297" fill="#ffffff"/></svg>`;
  const [pw, ph] = ATSheet.size($('pPaper').value, $('pOrient').value), day = DAY[r.day], P = [], shade = F => q => (Number.isNaN(F[q]) ? null : HOURS().ramp[classOf(F[q])]), size = `${Math.round(r.area[1] - r.area[0])} × ${Math.round(r.area[3] - r.area[2])} m, north up`;
  P.push({ title: r.after ? 'Today' : 'Hours of sun', sub: `${day}, ${size}`, body: map(r, shade(r.now), r.blocks.now) });
  if (r.after) {
    const worst = r.lost.filter(x => x.now - x.after >= 0.25).slice(0, 6), walls = l => ({ X, Y, u }) => {   // the marks stand inside the building, so that two walls across a lane stay apart, and never on each other
      const at = [], spot = (f, t) => { const a = f.az * Math.PI / 180; return [f.p[0] + (f.q[0] - f.p[0]) * t - Math.sin(a) * 3 * u, f.p[1] + (f.q[1] - f.p[1]) * t - Math.cos(a) * 3 * u]; }, room = q => Math.min(99, ...at.map(o => Math.hypot(o[0] - q[0], o[1] - q[1])));
      return l.map(f => { const S = [0.5, 0.3, 0.7, 0.1, 0.9].map(t => spot(f, t)), q = S.find(s => room(s) > 5 * u) || S.sort((a, b) => room(b) - room(a))[0]; at.push(q); return dot(X(q[0]), Y(q[1]), u, f.name); }).join('');
    }
    P.push({ title: 'With your building', sub: `${day}, ${r.n} ${r.n === 1 ? 'floor' : 'floors'}, ${+r.h.toFixed(1)} m high`, body: map(r, shade(r.after), r.blocks.after, walls(r.own.filter(f => !f.hidden && f.len >= 2))) });
    P.push({ title: 'What is lost', sub: 'Ground and walls of the neighbours', body: map(r, q => (Number.isNaN(r.now[q]) || Number.isNaN(r.after[q]) ? null : lossColor(r.now[q] - r.after[q])), r.blocks.after, ({ X, Y, u }) => r.lost.filter(f => f.now - f.after >= 0.25).map(f => `<path d="M${X(f.p[0])} ${Y(f.p[1])}L${X(f.q[0])} ${Y(f.q[1])}" stroke="${f.now - f.after < 0.5 ? LOSS[3][1] : lossColor(f.now - f.after)}" stroke-width="${(1.3 * u).toFixed(2)}"/>`).join('') + walls(worst.map((f, i) => ({ ...f, name: i + 1 })))({ X, Y, u })) });
    const w = wallsDrawing(r); if (w) P.push({ title: 'The walls of your building', sub: `Hours of sun on ${day}, each wall seen from outside`, body: w });
    const vis = r.own.filter(f => !f.hidden && f.len >= 2).slice(0, 12), sum = a => a.reduce((x, v) => x + v, 0);
    P.push({ title: 'Your walls in numbers', sub: `Hours of sun on ${day} and in a year${r.year ? `, energy with the weather of ${r.year}` : ''}`, body: ATSheet.table([['Wall', 'Faces', 'Length', day, 'Year', ...(r.year ? ['kWh/m²'] : []), 'Shaded'], ...vis.map(f => [f.name, faces(f.az), h1(f.len) + ' m', h1(f.mean) + ' h', n0(sum(f.sunM)) + ' h', ...(r.year ? [n0(sum(f.kwhM))] : []), f.could ? pc(1 - sum(f.sunM) / f.could) : '–'])]) });
    if (worst.length) P.push({ title: 'The neighbours that lose most', sub: `Hours of sun on ${day}, mean of the wall`, body: ATSheet.table([['No', 'Faces', 'Length', 'Today', 'After'], ...worst.map((f, i) => [i + 1, faces(f.az), h1(f.len) + ' m', h1(f.now) + ' h', h1(f.after) + ' h'])]) });
  }
  const O = r.opens.slice().sort((a, b) => (b.now - b.after) * b.area - (a.now - a.after) * a.area || b.area - a.area).slice(0, 6), rule = r.day === '03-21';
  if (O.length) P.push({ title: 'Open spaces', sub: `The part that gets ${LEAST} hours of sun or more`, body: ATSheet.table([['Space', 'Area', 'Today', ...(r.after ? ['After'] : []), ...(rule ? ['Check'] : [])], ...O.map(x => [x.name.length > 26 ? x.name.slice(0, 25) + '…' : x.name, n0(x.area) + ' m²', x.mine ? '–' : pc(x.now), ...(r.after ? [pc(x.after)] : []), ...(rule ? [x.after >= 0.5 ? 'passes' : x.mine || !r.after ? 'below half' : fails(x) ? 'fails' : 'little change'] : [])])]) });
  const L = legend(r), notes = [...sunSays(r), ...(r.part ? [LIMIT] : []), 'Hours are for a clear sky. Trees are left out, and roofs count as flat at their highest point.', ...(r.whole ? [] : ['The area ends at the edge of the model. Buildings outside the model throw no shadow here.']), ...(rule && O.length ? ['Check: on 21 March half of a garden or open space should get 2 hours of sun, or keep 0.8 times what it had (BRE 209, a British guide). It is a check for one space at a time.'] : [])];
  return ATSheet.page({ w: pw, h: ph, kicker: 'Site Model · sun', title: M.site.name || 'Site', subtitle: r.after ? `Sun before and after your building, ${day}.` : `Hours of sun on the ground, ${day}.`, site: M.site.name || 'Site', coords: ATSheet.coords(M.site.lat, M.site.lng), north: true, legend: L.svg, legendW: 80, legendH: L.h, notes, paper: '#ffffff',
    sources: `Elevation: ${M.T.src}; © OpenStreetMap contributors (ODbL)${M.overture && M.from.overtureBuildings ? '; Overture Maps' : ''}; heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} (EC JRC)${r.year ? '; radiation: Open-Meteo (ERA5)' : ''}. Early design guidance. Made with a_tools.`, draw: A => arrange(P, A, Math.max(0.8, Math.min(1.6, ATSheet.layout(pw, ph).k)), r.after ? 3 : 1) }).replace(/^(?!<\?xml)/, '<?xml version="1.0" encoding="UTF-8"?>\n');
}
// What the walls ask for: advice from the way they face, the shade they stand in and the energy they get.
export function wallAdvice(r = sunNow()) {
  if (!r || !r.own.length) return []; const lat = M.site.lat, north = lat >= 0, eq = north ? 180 : 0, Y = new Date().getFullYear(), F = r.own.filter(f => !f.hidden && f.len >= 2), off = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180), S = [5, 6, 7].map(m => (north ? m : (m + 6) % 12)), sum = a => a.reduce((x, v) => x + v, 0), out = [];
  const list = l => l.map(f => f.name).join(', ').replace(/, (?=[^,]*$)/, ' and '), who = l => `Wall${l.length > 1 ? 's' : ''} ${list(l)} ${l.length > 1 ? 'face' : 'faces'}`, at = d => F.filter(f => off(f.az, d) <= (d === eq + 180 || d === eq - 180 ? 45 : 35)), rad = Math.PI / 180;
  const aS = ATSun.noonAltitude(lat, M.site.lng, Y, north ? 6 : 12, 21), aW = ATSun.noonAltitude(lat, M.site.lng, Y, north ? 12 : 6, 21), sunny = at(eq), west = at(270), shady = at(north ? 0 : 180), east = at(90);
  if (sunny.length && aS > 5) out.push(`${who(sunny)} ${north ? 'south' : 'north'}. An overhang about ${h1(1.5 / Math.tan(aS * rad))} m deep above a window of 1.5 m shades it at noon in midsummer. At noon in midwinter about ${Math.round(100 * (1 - Math.min(1, Math.tan(aW * rad) / Math.tan(aS * rad))))} % of the window still gets sun.`);
  if (west.length) out.push(`${who(west)} west and get${west.length > 1 ? '' : 's'} the hot afternoon sun: ${n0(sum(S.map(m => (r.year ? west[0].kwhM : west[0].sunM)[m])))} ${r.year ? 'kWh/m²' : 'hours'} in the three summer months on ${west[0].name}. Upright fins, deep openings or blinds outside work better there than an overhang.`);
  if (east.length) out.push(`${who(east)} east. The morning sun is less hot and suits bedrooms and kitchens. It is low, so blinds that move work best.`);
  if (shady.length) out.push(`${who(shady)} ${north ? 'north' : 'south'} and get${shady.length > 1 ? '' : 's'} little direct sun. The even light is good for studios and offices.`);
  const b = F.filter(f => f.could > 300 && 1 - sum(f.sunM) / f.could > 0.35).sort((x, y) => sum(x.sunM) / x.could - sum(y.sunM) / y.could)[0];
  if (b) out.push(`What stands around takes ${pc(1 - sum(b.sunM) / b.could)} of the sun that wall ${b.name} could get. ${b.low == null || b.high < b.low * 1.15 ? '' : ` Near the ground it gets ${n0(b.low)} hours a year, and near the roof ${n0(b.high)}. Rooms that need sun should be on the upper floors.`}`);
  return out;
}
