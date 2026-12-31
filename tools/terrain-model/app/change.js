// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: what changed between two years, and the fires: which satellite scenes are compared, the fires on record,
// the two pictures side by side under a slider, and the sheet with the figures. The list of parts is in ../app.js.
// The maps themselves are painted like the others (paint.js), from M.extra.change and M.extra.burn.
import './paint.js';   // first, so that the parts run in the order of ../app.js
import { $, M, modelText, MS, segVal } from './site.js';
import { cells, CUT, many } from './area.js';
import { busyWhile, dlg, msg, onSync } from './frame.js';
import { MAPS, styleRamps } from './paint.js';
import { repaint } from './report.js';

const DAY = 864e5, FIRST = 2017, iso = d => d.toISOString().slice(0, 10), nice = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const lastYear = () => (M && M.s2 ? +M.s2.date.slice(0, 4) : new Date().getUTCFullYear());
// What was read for this model: the scenes, the fires and the marks of OpenStreetMap, each once.
const store = new WeakMap(), kept = () => { if (!store.has(M)) store.set(M, { scenes: {}, fires: null, marks: null }); return store.get(M); };
const once = (box, key, make) => box[key] || (box[key] = make().catch(e => { box[key] = null; throw e; }));

// ---------- The choices ----------
function options(sel, list, v) { sel.innerHTML = list.map(y => `<option value="${y}">${y}</option>`).join(''); sel.value = list.includes(+v) ? v : list[sel === $('chgTo') ? list.length - 1 : 0]; }
function years() {
  const max = Math.max(FIRST + 1, lastYear()), all = Array.from({ length: max - FIRST + 1 }, (_, i) => FIRST + i);
  if ($('chgTo').options.length !== all.length - 1) { options($('chgFrom'), all.slice(0, -1), $('chgFrom').value || FIRST); options($('chgTo'), all.slice(1), $('chgTo').value || max); }
}
function show() {
  const k = $('mapOn').value, on = k === 'change' || k === 'burn', r = M && M.extra[k], ok = !!(r && r.cls);
  $('chgBox').hidden = !on || !M || !M.s2 || $('glAbout').hidden; if (!on) return;
  $('chgYears').hidden = k !== 'change'; $('fireBox').hidden = k !== 'burn';
  $('chgSwipe').hidden = !(ok && r.pics); $('chgSheet').hidden = !ok;
}
// → the map is drawn anew with what is chosen now. The answer of an earlier choice is dropped.
const turn = {};
function run(kind, job) {
  const m0 = M, my = turn[kind] = (turn[kind] || 0) + 1; m0.extra[kind] = { loading: true };
  const put = r => { if (turn[kind] !== my || M !== m0) { if (M !== m0) m0.extra[kind] = undefined; return; } m0.extra[kind] = r; look(kind, r); repaint(); show(); };
  job(put).then(put, e => { console.warn(e); put({ error: e.why || 'The satellite pictures could not be read.' }); });
}
export function ensureExtra(kind) {
  show();
  if (!M || !M.s2 || (kind !== 'change' && kind !== 'burn')) return;
  years(); if (M.extra[kind]) { look(kind, M.extra[kind]); return; }
  run(kind, kind === 'change' ? changeMap : fireMap); show();
}
const again = kind => { if (M && M.s2) { run(kind, kind === 'change' ? changeMap : fireMap); show(); repaint(); } };
// The name, the classes and the colours of the two maps follow what is chosen, for the legend, the report and the files.
function look(kind, r) {
  if (!r || !r.cls) return;
  Object.assign(MAPS[kind], { title: r.title, labels: r.labels, base: r.ramp }); styleRamps();
}

// ---------- Change between two years ----------
// The clearest scene of a year near the day of the model's own summer scene, so that the season is the same.
const BANDS = ['red', 'nir', 'green', 'swir16'], BURN_BANDS = ['red', 'nir', 'green', 'swir22'];
function sceneOf(y) {
  const s = M.s2; if (y === +s.date.slice(0, 4)) return Promise.resolve(s);
  const near = new Date(y + s.date.slice(4)), from = new Date(near - 75 * DAY), to = new Date(Math.min(Date.now(), +near + 75 * DAY)), { site, half } = M;
  return once(kept().scenes, y, () => ATSentinel.load(site, half, { near, from, to, bands: BANDS, rgb: false, tries: 5 }));
}
const CH_RAMP = ['#b8664a', '#dca97a', '#8fae7a', '#5f93ba', '#cbbd9e', '#6b4a63', '#e0bd4f'];
const isField = m => (m.lc ? q => m.lc.cls[q] === 4 : null);
async function changeMap(put) {
  const m = M; let a = +$('chgFrom').value, b = +$('chgTo').value; if (a > b) { [a, b] = [b, a]; $('chgFrom').value = a; $('chgTo').value = b; }
  if (a === b) throw Object.assign(new Error('years'), { why: 'Choose two different years.' });
  const marksJob = once(kept(), 'marks', () => osmMarks(m)).catch(() => null), [old, now] = await Promise.all([sceneOf(a), sceneOf(b)]);
  const make = marks => { const mk = marks && within(marks, a, b, b === lastYear(), m); return { ...ATCover.change(old, now, m.cover, { fields: isField(m), marks: mk }), years: [a, b], pics: [old, now], marks: mk, title: `Change ${a} to ${b}`, labels: ATCover.CHANGE.slice(1).map(c => c.name), ramp: CH_RAMP }; };
  const quick = await Promise.race([marksJob, new Promise(r => setTimeout(r, 1500, 'late'))]);
  if (quick !== 'late') return make(quick);
  put(make(null)); return make(await marksJob);
}
// Demolished buildings, cleared plots and building sites that mappers marked on OpenStreetMap.
const GONE = ['demolished', 'destroyed', 'razed', 'removed'].map(k => k + ':building');
async function osmMarks(m) {
  const L = ATUtm.local(m.site), a = L.ll(-m.half, -m.half), b = L.ll(m.half, m.half), box = [a.lat, a.lng, b.lat, b.lng].map(v => v.toFixed(6)).join(',');
  const q = `[out:json][timeout:20];(wr[~"^(demolished|destroyed|razed|removed):building$"~"."](${box});wr[landuse~"^(construction|brownfield)$"](${box});wr[building=construction](${box}););out geom tags;`;
  let last; for (const url of ATools.overpassServers) {
    try {
      const j = await ATools.fetchJson(url, { method: 'POST', body: 'data=' + encodeURIComponent(q) }, 15000); if (!Array.isArray(j.elements) || (j.remark && !j.elements.length)) throw new Error(j.remark || 'answer');
      return j.elements.map(e => {
        const t = e.tags || {}, rings = (e.geometry ? [e.geometry] : (e.members || []).filter(x => x.geometry).map(x => x.geometry)).map(r => r.map(p => L.xy(p.lat, p.lon))).filter(r => r.length > 2);
        const gone = GONE.some(k => t[k] && t[k] !== 'no') || t.landuse === 'brownfield', d = /\b(19|20)\d\d\b/.exec(t.end_date || t['demolished:date'] || t['damage:date'] || '');
        return { gone, year: gone && d ? +d[0] : 0, rings };
      }).filter(e => e.rings.length);
    } catch (e) { last = e; }
  }
  throw last;
}
// The marks that belong between the two years, as cells. One with no date counts only when the later year is the latest one.
function within(list, a, b, latest, m) {
  const use = list.filter(e => (e.year ? e.year >= a && e.year <= b : latest)), g = use.filter(e => e.gone), w = use.filter(e => !e.gone);
  return { gone: raster(g.map(e => e.rings), m), works: raster(w.map(e => e.rings), m), nGone: g.length, nWorks: w.length };
}
// Rings in metres around the site → the cells of the satellite grid they cover (row 0 in the north).
function raster(shapes, m, grow = 0) {
  const n = m.s2.n, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }), k = n / (2 * m.half); g.lineWidth = 2 * grow * k; g.lineJoin = 'round';
  shapes.forEach(rings => { g.beginPath(); rings.forEach(r => { r.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x + m.half) * k, (m.half - y) * k)); g.closePath(); }); g.fill('evenodd'); if (grow) g.stroke(); });
  const d = g.getImageData(0, 0, n, n).data, out = new Uint8Array(n * n); for (let q = 0; q < n * n; q++) out[q] = d[4 * q + 3] > 127 ? 1 : 0; return out;
}

// ---------- Fires ----------
// The edges of the fires that the European Forest Fire Information System has mapped since 2016 (Europe, Türkiye, the Middle
// East and North Africa; free, no key, CC BY 4.0). Each has its date and hectares. Small fires are often missing.
const EFFIS = 'https://maps.effis.emergency.copernicus.eu/effis', FIRE_CREDIT = 'Burnt areas: EFFIS, Copernicus Emergency Management Service (European Union, CC BY 4.0)';
async function firesOf(m) {
  const L = ATUtm.local(m.site), a = L.ll(-m.half, -m.half), b = L.ll(m.half, m.half);
  const j = await ATools.fetchJson(`${EFFIS}?service=WFS&request=GetFeature&outputFormat=geojson&version=1.1.0&typename=ms:modis.ba.poly&srsName=EPSG:4326&bbox=${[a.lng, a.lat, b.lng, b.lat].map(v => v.toFixed(5)).join(',')}`, {}, 20000);
  const list = (j.features || []).map(f => {
    const p = f.properties || {}, polys = !f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const shapes = polys.map(pg => pg.map(r => r.map(c => L.xy(c[1], c[0])))), day = String(p.FIREDATE || '').slice(0, 10);
    return { day, end: String(p.FINALDATE || '').slice(0, 10) || day, ha: +p.AREA_HA || 0, shapes, mask: raster(shapes, m) };
  }).filter(f => /^\d{4}-\d\d-\d\d$/.test(f.day) && f.mask.some(Boolean)), days = new Map();
  // Parts that began on the same day are one fire here.
  list.forEach(f => { const g = days.get(f.day); if (!g) { days.set(f.day, f); return; } g.ha += f.ha; g.shapes.push(...f.shapes); f.mask.forEach((on, q) => { if (on) g.mask[q] = 1; }); if (f.end > g.end) g.end = f.end; });
  return [...days.values()].sort((x, y) => (x.day < y.day ? 1 : -1));
}
let firesFor = null, listFor = null;
function fireList(fires) {
  if (firesFor === M) return; const was = listFor === M ? $('fireSel').value : ''; firesFor = listFor = M;
  const Y = Array.from({ length: lastYear() - FIRST }, (_, i) => lastYear() - i);
  $('fireSel').innerHTML = (fires && fires.length ? `<option value="all">All fires since 2016 (${fires.length})</option><optgroup label="One fire">${fires.map((f, i) => `<option value="f${i}">${nice(f.day)}, ${Math.round(f.ha).toLocaleString('en-US')} ha</option>`).join('')}</optgroup>` : '')
    + `<optgroup label="From the satellite, by year">${Y.map(y => `<option value="y${y}">Year to autumn ${y}</option>`).join('')}</optgroup>`;
  if (was && $('fireSel').querySelector(`option[value="${was}"]`)) $('fireSel').value = was;   // asked again after the service did not answer
  if (M.site.lat < 0) document.querySelectorAll('#fireSel option[value^="y"]').forEach(o => { o.textContent = o.textContent.replace('autumn', 'March'); });
}
// Older fires pale, the latest dark.
const heat = t => { const S = [[236, 210, 159], [217, 124, 72], [122, 28, 24]], i = t < 0.5 ? 0 : 1, f = t * 2 - i; return '#' + S[i].map((v, k) => Math.round(v + f * (S[i + 1][k] - v)).toString(16).padStart(2, '0')).join(''); };
async function fireMap() {
  const m = M, { site, half } = m; let fires = null, down = false;
  try { fires = await once(kept(), 'fires', () => firesOf(m)); } catch (e) { down = true; }
  if (M !== m) throw new Error('left'); fireList(fires); if (down) firesFor = null;
  const v = $('fireSel').value, F = fires || [];
  if (v === 'all') {
    const ys = [...new Set(F.map(f => +f.day.slice(0, 4)))].sort(), n = m.s2.n, cls = new Uint8Array(n * n), count = new Array(ys.length + 1).fill(0);
    F.slice().reverse().forEach(f => { const c = ys.indexOf(+f.day.slice(0, 4)) + 1; f.mask.forEach((on, q) => { if (on) cls[q] = c; }); }); cls.forEach(c => count[c]++);
    return { n, step: m.s2.step, half, cls, count, from: F[F.length - 1].day, to: F[0].day, fires: F, title: 'Fires since 2016', labels: ys.map(y => `Burnt in ${y}`), ramp: ys.map((y, i) => heat(ys.length > 1 ? i / (ys.length - 1) : 1)) };
  }
  const base = { labels: ATCover.BURN.slice(1).map(c => c.name), ramp: ['#ecd29f', '#dfa36f', '#c46b46', '#8f3b2c', '#a3c48f'] }, load = o => ATSentinel.load(site, half, { bands: BURN_BANDS, rgb: false, tries: 5, ...o });
  if (v[0] === 'f') {
    const f = F[+v.slice(1)], d = new Date(f.day), end = new Date(f.end), read = kept().scenes, now = Date.now();
    const pre = once(read, 'a' + f.day, () => load({ near: d, from: new Date(d - 60 * DAY), to: new Date(d - DAY) }).catch(() => load({ near: d, from: new Date(d - 400 * DAY), to: new Date(d - DAY) })));
    const post = once(read, 'b' + f.day, () => load({ near: end, from: new Date(+end + 2 * DAY), to: new Date(Math.min(now, +end + 60 * DAY)) }).catch(() => load({ near: end, from: new Date(+end + 2 * DAY), to: new Date(Math.min(now, +end + 400 * DAY)) })));
    const [a, b] = await Promise.all([pre, post]), r = ATCover.burn(a, b, m.cover, { only: q => f.mask[q] });
    return { ...r, ...base, labels: base.labels.slice(0, 4), ramp: base.ramp.slice(0, 4), fire: f, pics: [a, b], title: `Fire of ${nice(f.day)}` };
  }
  // A year with no fire on record, or a place the record does not cover: autumn against the autumn before.
  const y = +v.slice(1), mid = Date.UTC(y, site.lat < 0 ? 2 : 8, 15), of = t => { const to = new Date(Math.min(Date.now(), t + 35 * DAY)); return load({ near: new Date(t), from: new Date(t - 35 * DAY), to }); };
  const at = k => Date.UTC(y - k, site.lat < 0 ? 2 : 8, 15);
  if (mid - 35 * DAY > Date.now()) throw Object.assign(new Error('early'), { why: 'This year has no autumn picture yet.' });
  const [a, b] = await Promise.all([1, 0].map(k => once(kept().scenes, 'c' + (y - k), () => of(at(k)))));
  return { ...ATCover.burn(a, b, m.cover, { fields: isField(m) }), ...base, pics: [a, b], down, none: !!fires && !fires.length, title: `Possible burn scars, ${y}` };
}

// ---------- What the maps say about themselves ----------
export const changeNote = () => {
  const r = M.extra.change; if (!r || !r.from) return ''; const k = r.marks, some = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  return `This compares two summer pictures of Sentinel-2, ${nice(r.from)} and ${nice(r.to)}. One dot of the picture is 10 m, so cleared blocks and large buildings show, but a single demolished house cannot be seen reliably. A new light roof can look like cleared ground. ${gone(r).n ? `${some(gone(r).n, 'building of the map stands', 'buildings of the map stand')} on cleared ground and may be gone. They are coloured in the model. ` : ''}Fields are left out, because they are bare after every harvest. ${!k ? 'OpenStreetMap did not say which buildings were demolished.' : k.nGone || k.nWorks ? `Also shown from OpenStreetMap: ${[k.nGone && some(k.nGone, 'demolished building or cleared plot', 'demolished buildings and cleared plots'), k.nWorks && some(k.nWorks, 'building site', 'building sites')].filter(Boolean).join(' and ')}.` : 'OpenStreetMap marks no demolished building and no building site here for these years.'}`;
};
export const burnNote = () => {
  const r = M.extra.burn; if (!r || !r.to) return '';
  if (r.fires) return 'These are the fires that EFFIS, the European fire service, has mapped here since 2016. Small fires are often missing. Where the land burnt twice, the latest fire is shown. Choose one fire to see how badly it burnt.';
  const two = `${nice(r.from)} and ${nice(r.to)}`;
  if (r.fire) return `EFFIS mapped ${Math.round(r.fire.ha).toLocaleString('en-US')} ha for this fire in all. The colours show how badly the part in this model burnt (dNBR, USGS classes), from the Sentinel-2 pictures of ${two}.`;
  return `This is an estimate from two Sentinel-2 pictures, ${two} (dNBR, USGS classes). Fields are left out, because harvested fields look burnt too. Dry grass and felled trees can still be wrong. ${r.down ? 'The European fire service did not answer. Choose the map again to retry.' : r.none ? 'EFFIS has no fire on record here since 2016. It covers Europe, Türkiye, the Middle East and North Africa.' : ''}`;
};
const chosen = () => { const k = $('mapOn').value, r = M && M.extra[k]; return r && r.cls ? r : null; };

// ---------- Buildings that stand on cleared ground ----------
// The maps still draw many buildings that are gone. While the change map is on, those that stand mostly on cleared ground
// are coloured in the model. dress() in view.js asks for it; the tone of the wooden blocks is put back afterwards.
export function gone(r) {
  if (r.goneB && r.goneB.of === M.buildings) return r.goneB;
  const at = (x, y) => { const i = Math.floor((x + r.half) / r.step), j = Math.floor((r.half - y) / r.step); return i >= 0 && j >= 0 && i < r.n && j < r.n && r.cls[j * r.n + i] === 6; }, out = new Set();
  M.buildings.forEach((b, i) => { const n = b.outer.length, c = [0, 1].map(k => b.outer.reduce((a, p) => a + p[k], 0) / n), pts = [c, ...b.outer.map(p => [p[0] + 0.3 * (c[0] - p[0]), p[1] + 0.3 * (c[1] - p[1])])]; if (pts.filter(p => at(...p)).length * 2 >= pts.length) out.add(i); });
  return (r.goneB = { of: M.buildings, out, n: out.size });
}
export function tint(mesh) {
  const g = mesh && mesh.geometry, r = M && $('mapOn').value === 'change' ? M.extra.change : null, C = g && g.getAttribute('color'), at = g && g.userData.at; if (!C || !at) return false;
  if (g.userData.tone) { C.array.set(g.userData.tone); C.needsUpdate = true; g.userData.tone = null; }
  if (!r || !r.cls || !gone(r).n || segVal('style') === 'wood') return false;
  g.userData.tone = C.array.slice(); C.array.fill(1); const col = [0.36, 0.17, 0.3];   // linear light, close to the colour of the class
  gone(r).out.forEach(i => { const z = i + 1 < at.length ? at[i + 1] : C.count; for (let q = at[i]; q < z; q++) C.setXYZ(q, ...col); }); C.needsUpdate = true; return true;
}

// ---------- The two pictures under a slider ----------
// The colours of a scene are read when they are first looked at.
async function colours(s) {
  if (s.rgb) return; const r = await ATSentinel.load(M.site, M.half, { id: s.id, bands: ['red'] }); if (r.id !== s.id || !r.rgb) throw new Error('colours'); s.rgb = r.rgb;
}
const withColours = (r, then) => { const m = M; return busyWhile('Loading the two pictures', () => Promise.all((r.pics || []).map(colours)).catch(e => { console.warn(e); msg('A satellite picture could not be loaded.', 'Try again, or choose another year.', { warn: 1, id: 'nopair' }); throw e; })).then(() => { if (M === m) then(); }, () => {}); };
const PX = 1000;
function canvas() { const c = document.createElement('canvas'); c.width = c.height = PX; const g = c.getContext('2d'); g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, PX, PX); return [c, g]; }
function rasterOn(g, n, fn) { const c = document.createElement('canvas'); c.width = c.height = n; const h = c.getContext('2d'), im = h.createImageData(n, n); for (let q = 0; q < n * n; q++) { const v = fn(q); if (v) im.data.set(v, 4 * q); } h.putImageData(im, 0, 0); return c; }
function picture(s) { const [c, g] = canvas(); if (s.rgb) { g.imageSmoothingQuality = 'high'; g.drawImage(rasterOn(g, s.n, q => [s.rgb[4 * q], s.rgb[4 * q + 1], s.rgb[4 * q + 2], s.rgb[4 * q + 3]]), 0, 0, PX, PX); } return c; }
const trace = (g, rings, close = true) => { const k = PX / (2 * M.half); g.beginPath(); rings.forEach(r => { r.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x + M.half) * k, (M.half - y) * k)); if (close) g.closePath(); }); };
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function classesOn(g, r, a = 200) { const ramp = r.ramp.map(rgbOf), ins = cells(r.n, r.half); g.imageSmoothingEnabled = false; g.drawImage(rasterOn(g, r.n, q => (r.cls[q] && (!ins || ins[q]) ? [...ramp[r.cls[q] - 1], a] : null)), 0, 0, PX, PX); g.imageSmoothingEnabled = true; }
function edges(g, r) {
  g.lineJoin = 'round'; if (r.fire || r.fires) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; (r.fires || [r.fire]).forEach(f => f.shapes.forEach(s => { trace(g, s); g.stroke(); })); }
  if (CUT) { trace(g, [CUT]); g.strokeStyle = '#c8553d'; g.lineWidth = 3; g.stroke(); }
}
function swipe() { const r = chosen(); if (r && r.pics) withColours(r, () => slider(r)); }
function slider(r) {
  const [a, b] = r.pics;
  const d = dlg(`<h2>${esc(r.title)}</h2><div class="swp" id="swp"><i class="ln"></i><span class="da">${nice(a.date)}</span><span class="db">${nice(b.date)}</span></div><input type="range" id="swpAt" min="0" max="100" value="50" aria-label="Move the line between the two pictures"><label class="rw nb"><span>Buildings of today</span><input type="checkbox" id="swpB"></label><label class="rw nb"><span>${r.fire || !r.years ? 'What burnt' : 'What changed'}</span><input type="checkbox" id="swpC"></label><p class="soft">North is up. The pictures are from Sentinel-2, where one dot is 10 m.</p><button type="button" class="btn qt wide" data-close>Close</button>`);
  const box = $('swp'), cv = [canvas()[0], canvas()[0]], pic = [picture(a), picture(b)]; cv.forEach((c, i) => { c.className = i ? 'cb' : 'ca'; box.prepend(c); });
  const draw = () => cv.forEach((c, i) => { const g = c.getContext('2d'); g.drawImage(pic[i], 0, 0); if ($('swpC').checked) classesOn(g, r, 170); if ($('swpB').checked) { g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = MS() > 2000 ? 0.6 : 1.2; M.buildings.forEach(x => { trace(g, [x.outer]); g.stroke(); }); } edges(g, r); });
  const set = v => { v = Math.max(0, Math.min(100, v)); $('swpAt').value = v; box.style.setProperty('--at', v + '%'); };
  const move = e => { const q = box.getBoundingClientRect(); set(100 * (e.clientX - q.left) / q.width); };
  box.onpointerdown = e => { box.setPointerCapture(e.pointerId); move(e); box.onpointermove = move; }; box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
  $('swpAt').oninput = e => set(+e.target.value); $('swpB').onchange = $('swpC').onchange = draw; draw(); set(50);
  return d;
}

// ---------- The sheet with the figures ----------
function mapOf(r) {
  const [c, g] = canvas(), L = M.lay, k = PX / (2 * M.half); g.fillStyle = '#dbe5ea'; [...L.sea, ...L.water].forEach(p => { trace(g, [p.outer, ...(p.holes || [])]); g.fill('evenodd'); });
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#ffffff'; L.roads.filter(x => !x.tunnel && !x.area).forEach(x => { trace(g, [x.pts], false); g.lineWidth = Math.max(1, x.width * k); g.stroke(); });
  classesOn(g, r, 255); g.fillStyle = 'rgba(60,58,52,0.16)'; g.strokeStyle = 'rgba(60,58,52,0.55)'; g.lineWidth = MS() > 2000 ? 0.4 : 0.9; M.buildings.forEach(b => { if (b.bridge) return; trace(g, [b.outer, ...(b.holes || [])]); g.fill('evenodd'); g.stroke(); });
  if (r.fire || r.fires) { g.strokeStyle = '#6b2018'; g.lineWidth = 2; (r.fires || [r.fire]).forEach(f => f.shapes.forEach(s => { trace(g, s); g.stroke(); })); }
  if (CUT) { trace(g, [CUT]); g.strokeStyle = '#c8553d'; g.lineWidth = 3; g.stroke(); } return c;
}
// Always in hectares, as planners count land.
export const hect = a => { const v = a / 1e4; return (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(0) : v.toFixed(1)) + ' ha'; };
// Hectares of every class inside the area, and its share.
export function figures(r) {
  const ins = cells(r.n, r.half), all = many(r.n * r.n, ins), c = new Array(r.labels.length).fill(0), cell = r.step ** 2; r.cls.forEach((v, q) => { if (v && v <= c.length && (!ins || ins[q])) c[v - 1]++; });
  return { rows: r.labels.map((name, i) => ({ name, color: r.ramp[i], area: c[i] * cell, share: c[i] / all })), sum: c.reduce((a, v, i) => a + (/^Greener/.test(r.labels[i]) ? 0 : v), 0) * cell, all: all * cell };
}
function tableSvg(r) {
  const f = figures(r), f1 = v => (100 * v > 0 && 100 * v < 0.1 ? 'under 0.1 %' : (100 * v).toFixed(1) + ' %'), W = 100, H = 100, rows = f.rows.filter(x => r.years || x.area), extra = r.fires ? r.fires.slice(0, 7).map(x => `${nice(x.day)}: ${Math.round(x.ha).toLocaleString('en-US')} ha in all`) : [], step = Math.min(8.5, 80 / (rows.length + 2 + extra.length * 0.7));
  let y = 8, s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Inter, Helvetica, Arial, sans-serif" fill="#1b1b19">`; const line = (a, b, c, col, w = 400) => { s += (col ? `<rect x="0" y="${y - 3}" width="4" height="4" fill="${col}"/>` : '') + `<text x="${col ? 6.5 : 0}" y="${y}" font-size="3.4" font-weight="${w}">${esc(a)}</text><text x="80" y="${y}" font-size="3.4" text-anchor="end" font-weight="${w}">${b}</text><text x="100" y="${y}" font-size="3.4" text-anchor="end" fill="#6d6a63">${c}</text><path d="M0 ${y + step * 0.35}H100" stroke="#d9d5ca" stroke-width="0.15"/>`; y += step; };
  rows.forEach(x => line(x.name, hect(x.area), f1(x.share), x.color)); line(r.years ? 'Changed in all' : 'Burnt in all', hect(f.sum), f1(f.sum / f.all), '', 650); line('The whole area', hect(f.all), '', '', 400);
  extra.forEach(t => { s += `<text x="0" y="${y}" font-size="2.9" fill="#4a4945">${esc(t)}</text>`; y += step * 0.7; }); return s + '</svg>';
}
function sheet() { const r = chosen(); if (r) withColours(r, () => sheetOf(r)); }
function sheetOf(r) {
  const kind = r.years ? 'change' : 'burn', note = (r.years ? changeNote() : burnNote()), name = M.site.name || 'Site', map = mapOf(r), pics = (r.pics || []).map(picture), dates = (r.pics || []).map(p => nice(p.date));
  ATSheet.dialog({ title: r.title, name: `${kind}-${ATools.slug(name)}`, build: p => ATSheet.page({ w: p.w, h: p.h, kicker: 'Site Model · ' + (r.years ? 'change' : 'fires'), title: name, subtitle: `${r.title}. ${M.area ? modelText() : (MS() >= 1000 ? MS() / 1000 + ' km' : MS() + ' m') + ' square'}, north is up.`,
    site: name, coords: ATSheet.coords(M.site.lat, M.site.lng), sources: [ATSentinel.credit, '© OpenStreetMap contributors (ODbL)', r.fire || r.fires ? FIRE_CREDIT : ''].filter(Boolean).join('. '), notes: [note], paper: '#ffffff',
    panels: [...pics.map((c, i) => ({ title: i ? 'After' : 'Before', sub: `Sentinel-2, ${dates[i]}`, body: c, aspect: 1 })), { title: r.title, sub: r.years || !r.pics ? 'On the map of today' : 'On the map of today, in the edge of the fire', body: map, aspect: 1 }, { title: 'Figures', sub: 'Area and share', body: tableSvg(r), aspect: 1 }] }) });
}

years(); onSync(show);
['chgFrom', 'chgTo'].forEach(id => $(id).addEventListener('change', () => again('change')));
$('fireSel').addEventListener('change', () => again('burn'));
$('glCats').addEventListener('click', show); $('chgSwipe').addEventListener('click', swipe); $('chgSheet').addEventListener('click', sheet);
