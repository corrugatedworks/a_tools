// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: ready-made 3D models of single buildings, which people share on 3dmr.eu under CC0 or CC BY 4.0. Finds the ones
// in the area, loads the ones that are chosen and puts them in the place of the buildings of the map, so that the view, the
// drawings, the files and the print all have them. #ready keeps the choice (their numbers, joined with -, the height of one
// whose file is not in metres and the place of one that was moved by hand) for the link, the project file and Undo. M.unready keeps the model without them, M.models is what stands. What the page shows about them is
// in readyview.js, their shape in readymesh.js. The list of parts is in ../app.js.
import { CUT, inCut } from './area.js';
import { $, M } from './site.js';
import { areaOf, clearUnder, clip, groundOf } from './mine.js';
import { beside } from './beside.js';
import { JOBS } from './jobs.js';
import { glbHead, middleOf, putter } from './readymesh.js';

export const SITE = 'https://3dmr.eu';
// The most that one model may have, and the most that "Add all" adds: more would make the view, the files and the print slow.
export const MOST = { tris: 150000, bytes: 12e6 }, ALL = { tris: 300000, bytes: 25e6 };
const LICENCE = { 0: 'CC0', 1: 'CC BY 4.0' };
const KNOWN = new Map(), PEOPLE = new Map(), LISTS = new Map(), FILES = new Map();   // what was asked once is not asked again while the page is open
// { m: the built model, state: 'run', 'ok' or 'fail', list: the models in its area }
export let READY = { m: null, state: '', list: [] };
export const readyList = () => (READY.m === M && M ? READY.list : []);
// A model whose file is not in metres has the height that was written for it after an x, as in 74x93-135. One that was moved or
// turned by hand has its place after an a, as in 40a99w22.1s40.5: degrees to the left, metres to the west or east and to the
// south or north of the place in its file. Without it the page finds the place (placeOf in readymesh.js).
const HIGH = new Map(), PLACE = new Map(), TOKEN = /^(\d{1,7})(?:x(\d{1,4}(?:\.\d)?))?(?:a(\d{1,3}(?:\.\d)?)([ew])(\d{1,4}(?:\.\d)?)([ns])(\d{1,4}(?:\.\d)?))?$/;
export const chosen = (v = $('ready').value) => [...new Set(String(v || '').split('-').map(s => TOKEN.exec(s)).filter(Boolean).map(([, id, h, a, ew, x, ns, y]) => { if (+h > 0) HIGH.set(+id, +h); if (a) PLACE.set(+id, { x: ew === 'w' ? -x : +x, y: ns === 's' ? -y : +y, a: a % 360 }); else PLACE.delete(+id); return +id; }))];
const placeCode = ({ x, y, a }) => `a${a}${x < 0 ? 'w' : 'e'}${Math.abs(x)}${y < 0 ? 's' : 'n'}${Math.abs(y)}`;
export const choiceOf = ids => ids.map(id => id + (HIGH.has(id) ? 'x' + HIGH.get(id) : '') + (PLACE.has(id) ? placeCode(PLACE.get(id)) : '')).join('-');
export const setHigh = (id, h) => { if (h > 0) HIGH.set(id, h); else HIGH.delete(id); };
// Whether the real height of a model is still to be written. ask: { high: its height in the file, map: the height of the building of the map }
export const needsHigh = q => !!q.ask && !HIGH.has(q.id);
export const canAdd = q => q.state === 'ok' && !q.on;
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- Which models are there ----------
// Reads a file as it comes. enough(bytes so far, whole size or 0) → true: the rest is not loaded.
async function stream(url, enough, ms) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw Object.assign(new Error(String(r.status)), { why: `The server of the models answered with an error (${r.status}).` });
    const size = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let n = 0, u8 = new Uint8Array(0);
    const whole = () => { const o = new Uint8Array(n); let q = 0; parts.forEach(p => { o.set(p, q); q += p.length; }); parts.length = 0; parts.push(o); return o; };
    for (;;) { const { done, value } = await rd.read(); if (value) { parts.push(value); n += value.length; } if (done) { u8 = whole(); break; } if (enough(() => whole(), size, n)) { u8 = whole(); break; } }
    return { u8, size: size || n };
  } catch (e) { throw e.why ? e : Object.assign(e, { why: 'The server of the models did not answer.' }); } finally { clearTimeout(timer); ctl.abort(); }
}
// What is known about one model: its licence, who made it, how large it is. Only the first part of its file is read.
async function about(id) {
  if (KNOWN.has(id)) return KNOWN.get(id);
  const j = await ATools.fetchJson(`${SITE}/api/info/${id}`, {}, 20000), q = { id, title: String(j.title || '').trim() || 'Model ' + id, licence: LICENCE[j.license] || '', uid: +j.author || 0, author: '', tris: 0, bytes: 0, why: '', tall: parseFloat((j.tags || {}).height) || 0 };
  if (!q.licence) q.why = 'Its licence is not known, so it cannot be added.';
  else {
    let h = null; try { const r = await stream(`${SITE}/api/model/${id}`, (get, size, n) => { if (size > 4 * MOST.bytes) return true; if (n < 2048) return false; h = glbHead(get()); return !!h; }, 45000); q.bytes = r.size; if (!h && r.size <= 4 * MOST.bytes) h = glbHead(r.u8); } catch (e) { if (e.message !== 'glb') throw e; q.why = e.why; }
    if (h) { q.tris = h.tris; const d = [0, 1, 2].map(k => h.hi[k] - h.lo[k]); if (h.packed) q.why = 'It is packed in a way that cannot be read here.'; else if (h.tris > MOST.tris) q.why = `It has ${h.tris.toLocaleString('en-US')} faces, and more than ${MOST.tris.toLocaleString('en-US')} would make the model too slow.`; else if (Number.isFinite(d[0])) q.size = d; }
    if (!q.why && q.bytes > MOST.bytes) q.why = `Its file has ${(q.bytes / 1e6).toFixed(0)} MB, and more than ${MOST.bytes / 1e6} MB would make the model too slow.`;
  }
  if (q.uid && !PEOPLE.has(q.uid)) { try { const u = await ATools.fetchJson(`https://api.openstreetmap.org/api/0.6/user/${q.uid}.json`, {}, 10000); PEOPLE.set(q.uid, u.user.display_name); } catch (e) { /* the number and the page of the model stand for the name */ } }
  q.author = PEOPLE.get(q.uid) || (q.uid ? `OpenStreetMap user no. ${q.uid}` : 'an unnamed author'); if (!q.uid || PEOPLE.has(q.uid)) KNOWN.set(id, q); return q;
}
async function search(o, r) {   // every model within r metres, 20 on a page
  const key = [o.lat.toFixed(6), o.lng.toFixed(6), Math.ceil(r)].join(); if (LISTS.has(key)) return LISTS.get(key); const out = [];
  for (let page = 1; page <= 5; page++) { const l = await ATools.fetchJson(SITE + '/api/search/full', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ lat: o.lat, lon: o.lng, range: Math.ceil(r), page, format: ['id', 'latitude', 'longitude', 'title'] }) }, 20000); if (!Array.isArray(l)) break; out.push(...l); if (l.length < 20) break; }
  LISTS.set(key, out); return out;
}
// Looks for the models in the area of the built model, one question after the other: the server is small. tell(): there is news.
export async function findReady(tell) {
  const m = M, R = READY = { m, state: 'run', list: [] }, here = () => READY === R && M === m; tell(); await wait(300); if (!here()) return;
  try {
    const Lc = ATUtm.local(m.site), rows = (await search(m.site, m.half * (CUT ? 2 : Math.SQRT2))).map(([id, lat, lng, title]) => { const [x, y] = Lc.xy(+lat, +lng); return { id: +id, title: String(title || ''), x, y, state: 'wait', why: '', on: false }; });
    if (!here()) return; R.list = rows.filter(q => q.id > 0 && (CUT ? inCut(q.x, q.y) : Math.abs(q.x) <= m.half && Math.abs(q.y) <= m.half)).slice(0, 60);
    for (const q of R.list) { let i = null; try { i = await about(q.id); } catch (e) { i = { why: 'It could not be loaded. ' + (e.why || ''), lost: true }; } if (!here()) return; Object.assign(q, i, { state: i.why ? 'no' : 'ok' }); }
    // The same model twice: the one that asks for less, else the older one.
    const rank = q => (q.licence === 'CC0' ? 0 : 1e8) + q.id, all = R.list; R.list = all.filter(q => q.state !== 'ok' || chosen().includes(q.id) || !all.some(o => o !== q && o.state === 'ok' && o.title === q.title && Math.hypot(o.x - q.x, o.y - q.y) < 10 && rank(o) < rank(q)));
    R.list.forEach(q => { q.of = under(q); q.ask = askOf(q); }); R.state = 'ok';
  } catch (e) { if (!here()) return; console.warn(e); R.state = 'fail'; }
  tell();
}
// Some files are not in metres: the model is far too small or too large, by itself or for the building that it stands on.
// (A model in feet cannot be told from a large one. tall: the height on the page of the model, offered as the answer.)
function askOf(q) {
  const d = q.size; if (!d) return null; const big = Math.max(...d), l = q.of && q.of.main && q.of.main.known ? q.of.pieces : [], map = l.length ? Math.max(...l.map(b => b.z1)) - Math.min(...l.map(b => b.zm)) : 0, on = Math.max(0, ...l.map(areaOf)), a = d[0] * d[1];
  return big < 1 || big > 1500 || (map && ((d[2] < 0.35 * map && a < 0.1 * on) || (d[2] > 250 && d[2] > 8 * map && a > 50 * on))) ? { high: d[2], map } : null;
}
// The building of the map that a model stands on, or the nearest one within 12 m: it is the one that is marked.
function under(q) {
  const B = (M.unready || M.before || M).buildings, ok = b => b.gid && !b.wall && !b.bridge && !b.mine && !b.model, on = B.find(b => ok(b) && ATTerrain.inside([q.x, q.y], b.outer)); if (on) return on.grp || { pieces: [on], main: on };
  let best = null, d0 = 12; B.forEach(b => { if (!ok(b) || areaOf(b) < 20) return; b.outer.forEach((p, i) => { const r = b.outer[(i + 1) % b.outer.length], dx = r[0] - p[0], dy = r[1] - p[1], t = Math.max(0, Math.min(1, ((q.x - p[0]) * dx + (q.y - p[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(q.x - p[0] - t * dx, q.y - p[1] - t * dy); if (d < d0) { d0 = d; best = b; } }); });
  return best && (best.grp || { pieces: [best], main: best });
}

// ---------- Loading the chosen ones ----------
// m.shapes keeps every loaded model as it is in its file, in metres from its point; shapeOf gives it where it stands now.
const keyOf = id => id + 'x' + (HIGH.get(id) || 0), turnOf = p => [p.x, p.y, p.a].join();
function shapeOf(m, id, place = PLACE.get(id)) {
  const s = (m.shapes || (m.shapes = new Map())).get(keyOf(id)); if (!s) return null; const at = place || s.auto, k = turnOf(at); if (s.now && s.now.k === k) return s.now;
  const put = putter(s.mid, at), go = ([x, y]) => { const q = put(x, y); return [q[0] + s.x, q[1] + s.y]; }, pos = new Float32Array(s.pos); for (let i = 0; i < pos.length; i += 3) { const q = go([pos[i], pos[i + 1]]); pos[i] = q[0]; pos[i + 1] = q[1]; }
  return (s.now = { ...s, now: null, k, at, pos, F: s.F.map(f => ({ outer: f.outer.map(go), holes: f.holes.map(h => h.map(go)) })) });
}
const over = (m, F, slack = 0.5) => F.some(f => f.outer.some(([x, y]) => (CUT ? !inCut(x, y) : Math.abs(x) > m.half + slack || Math.abs(y) > m.half + slack)));
// Where a model of the model stands: { x, y, a, hand: whether it was put there by hand }
export const placeNow = id => { const s = M && shapeOf(M, id); return s && { ...s.at, hand: PLACE.has(id) }; };
// Puts a model somewhere by hand, or with null back where the page would put it. → why it cannot stand
// there, or ''. setReady() comes after it.
export function setPlace(id, p) {
  if (p) { const r = v => Math.round(v * 10) / 10 || 0; p = { x: r(p.x), y: r(p.y), a: r(((p.a % 360) + 360) % 360) % 360 }; if (![p.x, p.y].every(v => Math.abs(v) < 1000) || !Number.isFinite(p.a)) return 'That is too far away.'; }
  const s = shapeOf(M, id, p || undefined), free = p ? s : s && shapeOf(M, id, s.auto); if (!free || over(M, free.F)) return 'It would reach over the edge of your area there.';
  if (M.models.some(o => o.id !== id && hit(free, shapeOf(M, o.id)))) return 'Another 3D model stands there.'; if (p) PLACE.set(id, p); else PLACE.delete(id); return '';
}
export const forgetPlace = id => PLACE.delete(id);
// Loads these models and works out where they stand. → the ones that cannot be placed, as [{ id, why }]
export async function loadReady(ids, tell = () => {}) {
  const m = M, out = []; let n = 0;
  for (const id of ids) {
    const q = readyList().find(x => x.id === id); tell(n++, ids.length, q); if (!q) continue; if (shapeOf(m, id)) continue;
    try {
      if (needsHigh(q)) throw Object.assign(new Error('high'), { why: 'Its file does not seem to be in metres. Write its real height in the list of the models first.' }); if (q.state === 'no') throw Object.assign(new Error('no'), { why: q.why });
      if (!FILES.has(id)) { const { u8, size } = await stream(`${SITE}/api/model/${id}`, (_, size, n) => Math.max(size, n) > MOST.bytes, 120000); if (size > MOST.bytes || u8.length > MOST.bytes) throw Object.assign(new Error('big'), { why: 'Its file is too large.' }); FILES.set(id, u8.buffer); }
      if (M !== m) return out; const reach = 250, near = new Map(); (m.unready || m.before || m).buildings.forEach(b => { if (b.wall || b.bridge || b.mine || b.model || !b.outer.some(p => Math.hypot(p[0] - q.x, p[1] - q.y) < reach)) return; const g = b.grp || b, move = r => r.map(p => [p[0] - q.x, p[1] - q.y]); (near.get(g) || near.set(g, []).get(g)).push({ outer: move(b.outer), holes: (b.holes || []).map(move) }); });
      const r = await beside('ready', [FILES.get(id), [...near.values()], HIGH.get(id) || 0], () => {}, JOBS.ready).done; if (M !== m) return out; if (r.pos.length / 9 > MOST.tris) throw Object.assign(new Error('big'), { why: 'It has too many faces.' });
      m.shapes.set(keyOf(id), { ...r, x: q.x, y: q.y, mid: middleOf(r.F) });
      if (over(m, shapeOf(m, id).F)) { m.shapes.delete(keyOf(id)); throw Object.assign(new Error('edge'), { why: 'It reaches over the edge of your area. It can be added when the area is larger.' }); }
    } catch (e) { console.warn(e); out.push({ id, why: e.why || 'It could not be read.' }); }
  }
  tell(ids.length, ids.length); return out;
}

// ---------- In the model ----------
const PLAIN = new WeakMap();   // a model's group → plain blocks in its place
const share = (F, G) => { const a = F.reduce((s, f) => s + areaOf(f), 0); return F.reduce((s, f) => s + clip(f, G, ClipperLib.ClipType.ctIntersection).reduce((t, p) => t + areaOf(p), 0), 0) / (a || 1); };
const hit = (A, B) => share(A.F, B.F) > 0.3 || share(B.F, A.F) > 0.3;
// Two models of one building cannot both stand: whether these two do more than touch.
export const clash = (a, b) => { const A = shapeOf(M, a), B = shapeOf(M, b); return !!A && !!B && hit(A, B); };
// Puts the chosen models that are loaded in the place of the buildings of the map. placeMine() comes after it.
export function placeReady() {
  if (!M) return; M.credit = ''; if (M.before) { Object.assign(M, M.before); M.before = null; } if (M.unready) { Object.assign(M, M.unready); M.unready = null; } M.models = [];
  const ids = chosen().filter(id => shapeOf(M, id)), list = readyList(); list.forEach(q => { q.on = false; }); if (!ids.length) return;
  let R = M.unready = { buildings: M.buildings, groups: M.groups && M.groups.length ? M.groups : M.buildings.map((_, i) => [i]), trees: M.trees };
  ids.forEach(id => {
    const s = shapeOf(M, id), q = list.find(x => x.id === id); if (!q || M.models.some(o => clash(o.id, id))) return;
    const N = clearUnder(R, s.F, b => !!b.model, true), { z0, zm, low } = groundOf(s.F), gone = N.gone.flat(), old = gone.length ? gone.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a)) : null, main0 = old && (old.grp ? old.grp.main : old);
    const { min_height, 'roof:shape': rs, 'roof:height': rh, ...tags } = { building: 'yes', ...(main0 ? main0.whole || main0.tags : {}) }; if (!tags.name) tags.name = q.title;
    const model = { id, title: q.title, licence: q.licence, author: q.author, tris: s.pos.length / 9, moved: Math.hypot(s.at.x, s.at.y), turned: Math.abs(((s.at.a + 540) % 360) - 180), left: s.at.a < 180, hand: PLACE.has(id), fit: s.auto.fit, round: s.auto.round, doubt: s.auto.doubt, size: s.auto.size, high: HIGH.get(id) || 0 }, common = { gid: 'm3d' + String(id).padStart(6, '0'), z0, zm, z1: zm + s.top, height: zm + s.top - low, known: true, est: null, edited: false, landmark: main0 ? main0.landmark || null : null, use: null, band: null, tags, whole: null };
    const count = s.F.map((_, k) => { let n = 0; for (const v of s.on) if (v === k) n++; return n; });
    const ps = s.F.map((f, k) => { let pos = s.pos; if (s.F.length > 1) { pos = new Float32Array(count[k] * 9); let n = 0; for (let t = 0; t < s.on.length; t++) if (s.on[t] === k) { pos.set(s.pos.subarray(9 * t, 9 * t + 9), n); n += 9; } } return { ...common, outer: f.outer, holes: f.holes, model, lod2: { pos, h: s.top, mean: s.mean } }; }).filter(b => b.lod2.pos.length);
    const grp = { pieces: ps, main: ps[0] }; ps.forEach(b => { b.grp = grp; }); N.groups.push(ps.map(N.put)); R = { buildings: N.buildings, groups: N.groups, trees: N.trees };
    // Where only plain blocks can stand: the buildings of the map when their height is known and the model was not moved by hand, else blocks of the mean height.
    const plain = !model.hand && gone.length && main0.known && !gone.some(b => b.wall || b.bridge || b.ruin) ? gone : s.F.map(f => ({ ...common, outer: f.outer, holes: f.holes, z1: zm + s.mean, height: zm + s.mean - low, lod2: null })); if (plain !== gone) { const g = { pieces: plain, main: plain[0] }; plain.forEach(b => { b.grp = g; }); }
    PLAIN.set(grp, plain); M.models.push({ ...model, out: N.gone.length }); q.on = true;
  });
  Object.assign(M, R); M.credit = readyCredit(); M.wallBlocks = null; (M.places || []).forEach(p => { p._of = null; });
}
// What is to be said about the place of a model, for its card and the list. what: only what should be checked
export function placeFacts(q, what = false) {
  const m1 = v => (+v).toFixed(1).replace(/\.0$/, ''), moved = q.moved >= 0.8, turned = q.turned >= 0.1, how = [moved ? `moved by ${m1(q.moved)} m` : '', turned ? `turned by ${m1(q.turned)}°${q.turned < 179.95 ? ` to the ${q.left ? 'left' : 'right'}` : ''}` : ''].filter(Boolean).join(' and ');
  if (q.hand) return what ? [] : [how ? `You placed it yourself. It was ${how}` : 'You placed it yourself, where its file has it'];
  const ask = [q.round && turned ? 'The other way round it fits as well, so please check which way it faces' : q.doubt ? 'Turned another way it fits the map a little better, so please check which way it faces' : '', !how && !q.doubt && q.fit < 0.5 ? 'It does not match a building of the map well, so please check its place' : ''].filter(Boolean); if (what) return ask;
  return [how ? `It was ${how}, onto the outline of the map` : '', ...ask, q.size !== 1 ? `On the map this building is about ${Math.round(Math.abs(q.size - 1) * 100)} % ${q.size < 1 ? 'smaller' : 'larger'}. The size of the model was not changed` : ''].filter(Boolean);
}
// The buildings for what works with plain blocks only: the pieces for the laser, the sun and wind maps, the shadows of the
// plan. keep(b): a model that stays as it is.
export const asBlocks = (l = M.buildings, keep = () => false) => {
  if (!l.some(b => b.model)) return l; const seen = new Set(); return l.flatMap(b => { if (!b.model || keep(b)) return [b]; if (seen.has(b.grp)) return []; seen.add(b.grp); return PLAIN.get(b.grp) || []; });
};
// Who made the models, as the licence asks: for the notes of the drawings and the files.
export const creditOf = q => `“${q.title}” by ${q.author} (${q.licence}, 3dmr.eu/model/${q.id})`;
export const readyCredit = () => (M && M.models && M.models.length ? `Ready-made 3D model${M.models.length > 1 ? 's' : ''}: ${M.models.map(creditOf).join(', ')}, without ${M.models.length > 1 ? 'their' : 'its'} colours${M.models.some(q => q.high) ? ', brought to real size' : ''} and set on the ground of this model` : '');
// The same in the few letters that the head of an .stl has room for; first the ones whose licence asks for it.
export const shortCredit = (n = 40) => { let s = ''; (M && M.models || []).slice().sort((a, b) => (a.licence === 'CC0') - (b.licence === 'CC0')).forEach(q => { const t = `${s ? ', ' : '; '}3dmr.eu/model/${q.id} ${q.licence}`; if ((s + t).length <= n) s += t; }); return s; };
