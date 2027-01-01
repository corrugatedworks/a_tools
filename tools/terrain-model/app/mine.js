// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: your own building: an outline drawn on the model (or the mass that Zoning worked out) with a height, in the
// place of the buildings that the map has there. It stands in every view, drawing and file, and the link and the project
// file keep it in #mine: height~floors~from~points, a point as latitude.longitude in 1e-7 degrees, points joined with _,
// rings with * (h: a courtyard of the ring before it). M.before keeps the model as the map has it. The list of parts is in
// ../app.js.
import { CUT, cutBy, inCut } from './area.js';
import { $, M } from './site.js';
import { clipToSquare } from './shape.js';

export const MINE_COLOR = '#d98670';
const ringText = (r, hole) => (hole ? 'h' : '') + r.map(([a, b]) => `${Math.round(a * 1e7)}.${Math.round(b * 1e7)}`).join('_');
export const mineText = m => [+(+m.h).toFixed(2), m.n, m.from, m.polys.map(p => [ringText(p.outer), ...p.holes.map(r => ringText(r, 1))].join('*')).join('*')].join('~');
export function mineOf(v = $('mine').value) {   // { h, n, from: 'd' (drawn) or 'z' (Zoning), polys: [{ outer, holes }] in [lat, lng] }, or null
  const [h, n, from, rs = ''] = String(v || '').split('~'), polys = [];
  for (const s of rs.split('*')) {
    const pts = s.replace(/^h/, '').split('_').map(p => p.split('.').map(x => +x / 1e7)); if (pts.length < 3 || !pts.every(p => p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180)) return null;
    if (s[0] === 'h') { if (!polys.length) return null; polys[polys.length - 1].holes.push(pts); } else polys.push({ outer: pts, holes: [] });
  }
  return +h > 0 && +h <= 400 && +n > 0 ? { h: +h, n: Math.round(+n), from: from === 'z' ? 'z' : 'd', polys } : null;
}
export const areaOf = p => Math.abs(ATTerrain.signedArea(p.outer)) - (p.holes || []).reduce((a, r) => a + Math.abs(ATTerrain.signedArea(r)), 0);
const S = 1000, path = r => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const turn = (r, ccw) => ((ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse());
// a without b (or the part they share), as outlines with their courtyards.
export function clip(a, b, type) {
  const c = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree(), T = ClipperLib.PolyType, E = ClipperLib.PolyFillType.pftEvenOdd, res = [];
  c.AddPaths([a.outer, ...(a.holes || [])].map(path), T.ptSubject, true); b.forEach(p => c.AddPaths([p.outer, ...p.holes].map(path), T.ptClip, true)); c.Execute(type, tree, E, E);
  const R = p => p.map(q => [q.X / S, q.Y / S]), walk = l => l.forEach(n => { if (n.IsHole()) return; res.push({ outer: turn(R(n.Contour()), true), holes: n.Childs().map(h => turn(R(h.Contour()), false)) }); n.Childs().forEach(h => walk(h.Childs())); });
  walk(tree.Childs()); return res;
}
// Your outline in metres around the site, cut to the area of the model.
export function footprint(m = mineOf()) {
  if (!m || !M) return []; const Lc = ATUtm.local(M.site), P = r => r.map(([a, b]) => Lc.xy(a, b));
  return m.polys.map(p => ({ outer: turn(P(p.outer), true), holes: p.holes.map(r => turn(P(r), false)) })).flatMap(p => (CUT ? cutBy(p, CUT) : clipToSquare(p, M.half))).filter(p => areaOf(p) >= 1);
}
// Makes room for the outline F in the model B. A building of the map under it is left out when F covers a third of it or
// more; a neighbour that it only touches loses the strip under it. Trees on it are left out. stay(b): a building that stays.
// → { buildings, groups, trees, gone: the groups that were left out, each a list of pieces, put(b): adds a piece }
export function clearUnder(B, F, stay = () => false, parts = false) {
  const xs = F.flatMap(p => p.outer.map(q => q[0])), ys = F.flatMap(p => p.outer.map(q => q[1])), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const near = b => { let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity; for (const [x, y] of b.outer) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } return w < box[2] && e > box[0] && s < box[3] && n > box[1]; };
  const on = p => F.some(f => ATTerrain.inside(p, f.outer) && !f.holes.some(h => ATTerrain.inside(p, h))), list = [], groups = [], gone = [], put = b => list.push(b) - 1;
  (B.groups && B.groups.length ? B.groups : B.buildings.map((_, i) => [i])).forEach(g => {
    const bs = g.map(k => B.buildings[k]); if (bs.some(stay)) { groups.push(bs.map(put)); return; }
    const hit = bs.map(b => !b.bridge && near(b) ? clip(b, F, ClipperLib.ClipType.ctIntersection).reduce((a, p) => a + areaOf(p), 0) : 0), all = bs.reduce((a, b) => a + areaOf(b), 0), sum = hit.reduce((a, v) => a + v, 0);
    // parts: F can stand for some parts of a large building only, a statue on its base, a tower of a castle: the rest stays.
    const out = parts && bs.length > 1 ? bs.map((b, i) => hit[i] > 0.6 * areaOf(b)) : [], rest = bs.filter((_, i) => !out[i]);
    if (out.some(Boolean) && rest.length && (sum <= all / 3 || rest.reduce((a, b) => a + areaOf(b) - hit[bs.indexOf(b)], 0) > F.reduce((a, p) => a + areaOf(p), 0) / 2)) {
      const { ids, ...old } = bs[0].grp || {}, l = rest.map(b => ({ ...b })), grp = { ...old, pieces: l, main: l[rest.indexOf(old.main)] || l[0] }; l.forEach(b => { b.grp = grp; }); groups.push(l.map(put)); return;
    }
    if (sum > all / 3) { gone.push(bs); return; }
    if (sum < 0.5 || bs.length > 1 || bs[0].lod2) { groups.push(bs.map(put)); return; }
    clip(bs[0], F, ClipperLib.ClipType.ctDifference).filter(p => areaOf(p) >= 2 && ATTerrain.interiorPoint(p.outer)).forEach(p => { const b = { ...bs[0], ...p }; b.grp = { pieces: [b], main: b }; groups.push([put(b)]); });
  });
  const kept = B.trees.filter(t => t.x < box[0] || t.x > box[2] || t.y < box[1] || t.y > box[3] || !on([t.x, t.y]));
  return { buildings: list, groups, trees: kept.length < B.trees.length ? kept : B.trees, gone, put };
}
// The ground under an outline. zm: the height that a building there is measured from, and low: the lowest corner, both on
// the surface, so that the choice of the water (water.js) moves no building; z0: its foot, down to the ground that shows.
export const groundOf = F => { const at = T => F.flatMap(p => p.outer).map(([x, y]) => ATTerrain.at(T, x, y)), g = at(M.ground.surface.T), low = Math.min(...g); return { z0: Math.min(...at(M.T)), zm: (low + Math.max(...g)) / 2, low }; };
// Your building in the place of the ones of the map. Gives whether the trees changed.
export function placeMine() {
  if (!M) return false; const was = M.trees, B = M.before || (M.before = { buildings: M.buildings, groups: M.groups, trees: M.trees }), F = footprint(), m = mineOf();
  M.wallBlocks = null; (M.places || []).forEach(p => { p._of = null; });
  M.mineOut = 0; Object.assign(M, { buildings: B.buildings, groups: B.groups, trees: B.trees }); if (!F.length) return was !== M.trees;
  const R = clearUnder(B, F), { z0, zm } = groundOf(F);
  const own = F.map(p => ({ gid: 'mine', mine: m.from, outer: p.outer, holes: p.holes, z0, zm, z1: zm + m.h, height: m.h, h0: m.h, z10: zm + m.h, known: true, est: null, edited: false, landmark: null, use: null, band: null, lod2: null, tags: { building: 'yes', name: 'My building' } }));
  own.forEach(b => { b.grp = { pieces: [b], main: b }; R.groups.push([R.put(b)]); });
  Object.assign(M, { buildings: R.buildings, groups: R.groups, trees: R.trees, mineOut: R.gone.length });
  return was !== M.trees;
}
export const mineIn = () => (M ? M.buildings.filter(b => b.mine) : []);
// A new height, on the building as it stands (while its arrow is dragged there is no time to place it anew).
export function mineHeight(h, floorH, n) {
  const m = mineOf(); if (!m) return; $('mine').value = mineText({ ...m, h, n: n || Math.max(1, Math.round(h / floorH)) });
  mineIn().forEach(b => { b.height = b.h0 = h; b.z1 = b.z10 = b.zm + h; });
}
export function mineFacts() {   // the figures for the panel
  const m = mineOf(), F = footprint(m); if (!F.length) return null; const a = F.reduce((s, p) => s + areaOf(p), 0);
  return { ...m, area: a, gfa: a * m.n, out: M.mineOut };
}
// A corner that is nearly at a right angle to the side before it, or in line with it, is put exactly there.
export function squareTo(pts, p) {
  if (pts.length < 2) return p; const a = pts[pts.length - 2], b = pts[pts.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], d = [p[0] - b[0], p[1] - b[1]], u = d[0] * t[0] + d[1] * t[1], v = -d[0] * t[1] + d[1] * t[0], near = Math.tan(6 * Math.PI / 180);
  return Math.abs(u) < Math.abs(v) * near ? [b[0] - t[1] * v, b[1] + t[0] * v] : Math.abs(v) < Math.abs(u) * near ? [b[0] + t[0] * u, b[1] + t[1] * u] : p;
}
export { inCut };
