// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: where the model is cut open: from west to east, from north to south, or along a line that the person drew.
// The view (inspect.js) and the section drawn to scale (sectiondraw.js) take the cut from here. The list of parts is in ../app.js.
import { CUT, cutLine, extents } from './area.js';
import { $, M, segVal } from './site.js';

export const SHORTEST = 10;   // metres: the shortest line that can be drawn
const EIGHT = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const box = () => { const [w, e, s, n] = extents(M.half); return [[w, s], [e, s], [e, n], [w, n]]; };
// The drawn line, [x, y, x, y] in metres around the site, from its start A to its end B; null when there is none in this model.
export function lineOf() {
  const v = $('secLine').value.split(',').map(Number), r = M ? M.half + 1 : Infinity;
  return v.length === 4 && v.every(c => Number.isFinite(c) && Math.abs(c) <= r) && Math.hypot(v[2] - v[0], v[3] - v[1]) >= SHORTEST - 0.1 ? v : null;
}
export const cutKind = () => (segVal('secDir') === 'line' && !lineOf() ? 'ns' : segVal('secDir'));
// The cut runs along u, from a (on the left) to b, and is looked at from the front: q is the way the eye looks, to the left
// of a → b, and d the distance behind the cut. The slider moves the cut along q; flip looks from the other side.
export function cutFrame(kind = cutKind(), pos = +$('secPos').value, flip = $('secFlip').value === '1') {
  const L = kind === 'line' && lineOf(), [w, e, s, n] = extents(M.half), v = L || (kind === 'ew' ? [0, n, 0, s] : [w, 0, e, 0]);
  let c = pos * M.half * 0.98, a = v.slice(0, 2), b = v.slice(2), ends = L ? ['A', 'B'] : kind === 'ew' ? ['N', 'S'] : ['W', 'E'];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]); let t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], q = [-t[1], t[0]];
  [a, b] = [a, b].map(p => [p[0] + q[0] * c, p[1] + q[1] * c]);
  if (flip) { [a, b] = [b, a]; t = t.map(x => -x); q = q.map(x => -x); c = -c; ends = [ends[1], ends[0]]; }
  const d = p => (p[0] - a[0]) * q[0] + (p[1] - a[1]) * q[1], ds = (L && CUT ? CUT : box()).map(d), deep = Math.max(1, ...ds), most = +$('secDeep').value || Infinity;
  return { free: !!L, a, b, t, q, c, u: p => (p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1], d, at: (u, y) => [a[0] + t[0] * u + q[0] * y, a[1] + t[1] * u + q[1] * y], u0: 0, u1: len,
    deep, see: Math.min(deep, most), far: Math.max(0, -Math.min(...ds)), ends, look: EIGHT[Math.round(((Math.atan2(q[0], q[1]) * 180 / Math.PI) + 360) % 360 / 45) % 8], name: L ? 'A–B' : kind === 'ew' ? 'north–south' : 'east–west' };
}
// The pieces of a line from a to b that lie on the model.
export function onModel(a, b) {
  let lo = 0, hi = 1; const h = M.half;
  for (const k of [0, 1]) { const v = b[k] - a[k]; if (Math.abs(v) < 1e-9) { if (Math.abs(a[k]) > h + 1e-6) return []; continue; } const x = (-h - a[k]) / v, y = (h - a[k]) / v; lo = Math.max(lo, Math.min(x, y)); hi = Math.min(hi, Math.max(x, y)); }
  if (hi - lo < 1e-9) return []; const at = s => (s === 0 ? a : s === 1 ? b : [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]); return cutLine([at(lo), at(hi)]);
}
// Where the cut passes through the outline of a building: pairs along u.
export function spans(b, F) {
  const x = []; [b.outer, ...b.holes].forEach(r => r.forEach((p, i) => { const q = r[(i + 1) % r.length], a = F.d(p), c = F.d(q); if ((a > 0) !== (c > 0)) x.push(F.u(p) + (F.u(q) - F.u(p)) * a / (a - c)); }));
  x.sort((a, c) => a - c); const out = []; for (let i = 0; i + 1 < x.length; i += 2) out.push([x[i], x[i + 1]]); return out;
}
const lerp = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));
// The loops in which the cut goes through a building, as [u, z].
export function cutLoops(tris, F) {
  const next = new Map(), key = p => p.map(v => Math.round(v * 200)).join(), pts = new Map(), res = [];
  tris.forEach(t => { const x = []; t.forEach((p, i) => { const q = t[(i + 1) % 3], a = F.d(p), b = F.d(q); if ((a > 0) !== (b > 0)) { const m = lerp(p, q, a / (a - b)); x.push([a > 0, [F.u(m), m[2]]]); } }); if (x.length !== 2) return;
    const [from, to] = x[0][0] ? [x[0][1], x[1][1]] : [x[1][1], x[0][1]], k = key(from), j = key(to); if (k === j) return; pts.set(k, from); pts.set(j, to); (next.get(k) || next.set(k, []).get(k)).push(j); });
  for (const [s, l] of next) while (l.length) { const r = [pts.get(s)]; let k = l.pop(), n = 0; while (k !== s && n++ < 5000) { r.push(pts.get(k)); const m = next.get(k); if (!m || !m.length) break; k = m.pop(); } if (r.length > 1) res.push(r); }
  return res;
}
// The streets that the cut crosses: the space between the buildings on both sides, where a street runs through it at more
// than 45° to the cut (along the cut it would measure the length of the street). w: its width; l, r: the heights of the
// buildings on the left and on the right over the ground in front of them.
export function streets(F) {
  const on = [], put = [], g = u => { const p = F.at(u, 0); return ATTerrain.at(M.T, p[0], p[1]); };
  M.buildings.forEach(b => { if (!b.bridge && !b.merlon) spans(b, F).forEach(([p, q]) => { if (q > F.u0 && p < F.u1) on.push({ p, q, z: b.z1 }); }); });
  on.sort((a, b) => a.p - b.p).forEach(o => { const l = put[put.length - 1]; if (l && o.p < l.q + 1.5) { l.parts.push(o); l.q = Math.max(l.q, o.q); } else put.push({ p: o.p, q: o.q, parts: [o] }); });
  const ways = []; M.lay.roads.forEach(r => { if (r.tunnel || r.bridge || r.area || /^(service|track)$/.test(r.kind) || !(r.car || r.kind === 'pedestrian')) return;
    r.pts.forEach((p, i) => { const q = r.pts[i + 1]; if (!q) return; const a = F.d(p), c = F.d(q), l = Math.hypot(q[0] - p[0], q[1] - p[1]); if ((a > 0) !== (c > 0) && Math.abs(c - a) > l * Math.SQRT1_2) ways.push({ u: F.u(p) + (F.u(q) - F.u(p)) * a / (a - c), r }); }); });
  const near = (h, u) => Math.max(...h.parts.filter(o => o.p < u + 6 && o.q > u - 6).map(o => o.z));   // the front of a house, not a tower behind it
  return put.slice(1).map((h, i) => ({ a: put[i].q, b: h.p, left: put[i], right: h })).filter(s => s.b - s.a >= 2 && s.b - s.a <= 150 && s.a > F.u0 && s.b < F.u1).map(s => {
    const w = ways.filter(x => x.u > s.a - 1 && x.u < s.b + 1).sort((x, y) => (y.r.name ? 1 : 0) - (x.r.name ? 1 : 0) || y.r.width - x.r.width)[0]; if (!w) return null;
    return { a: s.a, b: s.b, w: s.b - s.a, l: near(s.left, s.a) - g(s.a), r: near(s.right, s.b) - g(s.b), name: w.r.name };
  }).filter(Boolean);
}
