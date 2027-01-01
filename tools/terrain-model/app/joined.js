// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the buildings of the 3D print. The pieces of one building (its hall, domes, minarets, towers and wall pieces)
// become one closed solid with nothing inside it, and whatever is thinner than a printer can make is made thicker. Nothing
// here touches the page: it runs beside it too (jobs.js). The list of parts is in ../app.js.
import { wallShell } from './shape.js';
import { rays, solidsFor } from './readymesh.js';

// Manifold (https://github.com/elalish/manifold, Apache-2.0) joins the solids. Its script and its WebAssembly come from
// jsDelivr when the first print is made, and are checked by their SHA-384.
const LIB = 'https://cdn.jsdelivr.net/npm/manifold-3d@4.0.0/', SRI = { js: 'sha384-3Za0NRDBqKjrqxhPwaD87acHhHbWkQjfswE9FlahJskmqjLlSJac2xmcLzyDZxEi', wasm: 'sha384-SPUheJLrG02sHmKTLytgUQdqtG6uFHC51VKB065eHJatZjHtw5vQFlZc95yw1a5o' };
let lib = null, asked = null;
export const joinReady = () => asked || (asked = (async () => {
  const get = (f, integrity) => fetch(LIB + f, { integrity, credentials: 'omit' }).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r; });
  const [js, wasmBinary] = await Promise.all([get('manifold.js', SRI.js).then(r => r.text()), get('manifold.wasm', SRI.wasm).then(r => r.arrayBuffer())]);
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
  try { const m = await (await import(url)).default({ wasmBinary, locateFile: f => LIB + f }); m.setup(); lib = m; return true; } finally { URL.revokeObjectURL(url); }
})().catch(e => { asked = null; console.warn('The pieces of a building are not joined: ' + e.message); }));

// The thinnest a printed piece may be, in millimetres: two lines of a 0.4 mm nozzle, and up to three when
// it is slender (a tenth of the height of a minaret).
const THIN = 0.8, SLENDER = 1.2;
const area = r => Math.abs(ATTerrain.signedArea(r)), round = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
// How a piece is made thicker in plan: a map for its points (a tower, a dome: wider about its middle), or new rings (a
// long thin wall with bends: its outline moved out). null: it is thick enough.
function thicker(rings, high, held) {
  const B = ATFabric.obb(rings[0]); if (!B) return null; const [okU, okV] = held(B);
  const w = 2 * Math.min(B.hw, B.hl), min = Math.min(SLENDER, Math.max(THIN, high > 5 * w ? high / 10 : 0)), a = okU ? 1 : Math.max(1, min / (2 * B.hl)), b = okV ? 1 : Math.max(1, min / (2 * B.hw));
  if (a > 1 || b > 1) return { move: ([x, y]) => { const s = ((x - B.c[0]) * B.u[0] + (y - B.c[1]) * B.u[1]) * a, t = ((x - B.c[0]) * B.v[0] + (y - B.c[1]) * B.v[1]) * b; return [B.c[0] + s * B.u[0] + t * B.v[0], B.c[1] + s * B.u[1] + t * B.v[1]]; } };
  if (okU || okV) return null;
  const t = 2 * (area(rings[0]) - rings.slice(1).reduce((s, h) => s + area(h), 0)) / rings.reduce((s, r) => s + round(r), 0);   // the width of a ribbon
  if (t >= 0.45 * THIN) return null;
  const K = 1e4, out = [], O = new ClipperLib.ClipperOffset(2, 0.01 * K), tree = new ClipperLib.PolyTree();
  O.AddPaths(rings.map(r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) }))), ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon); O.Execute(tree, (THIN - t) / 2 * K);
  const R = (n, ccw) => { const r = n.Contour().map(p => [p.X / K, p.Y / K]); return (ATTerrain.signedArea(r) > 0) === ccw ? r : r.reverse(); };
  tree.Childs().forEach(n => out.push([R(n, true), ...n.Childs().map(h => R(h, false))]));
  return out.length === 1 ? { rings: out[0] } : null;
}
const block = (rings, z0, z1) => [...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true), ...ATModel.cap(rings, z0, false)];
const box = (p, q, w, z0, z1) => {   // a bar from p to q
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = l > 1e-6 && (q[0] !== p[0] || q[1] !== p[1]) ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l] : [1, 0], v = [-u[1] * w / 2, u[0] * w / 2], e = w / 2, a = [p[0] - u[0] * e, p[1] - u[1] * e], b = [q[0] + u[0] * e, q[1] + u[1] * e];
  return block([[[a[0] - v[0], a[1] - v[1]], [b[0] - v[0], b[1] - v[1]], [b[0] + v[0], b[1] + v[1]], [a[0] + v[0], a[1] + v[1]]]], z0, z1);
};
// The closed shells in a list of triangles, each as a solid of the library (a dome and the walls under it are two).
function solidsOf(tris, bin) {
  const V = new Map(), pos = [], up = [], find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const id = p => { const k = Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4) + ',' + Math.round(p[2] * 1e4); let i = V.get(k); if (i === undefined) { i = up.length; V.set(k, i); up.push(i); pos.push(p[0], p[1], p[2]); } return i; };
  const T = tris.map(t => t.map(id)).filter(t => t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]); T.forEach(([a, b, c]) => { up[find(a)] = find(b); up[find(b)] = find(c); });
  const by = new Map(); T.forEach(t => { const r = find(t[0]); (by.get(r) || by.set(r, []).get(r)).push(t); });
  return [...by.values()].map(l => {
    const no = new Map(), P = [], ix = new Uint32Array(l.length * 3); l.forEach((t, k) => t.forEach((v, c) => { let n = no.get(v); if (n === undefined) { n = no.size; no.set(v, n); P.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); } ix[3 * k + c] = n; }));
    const s = new lib.Manifold(new lib.Mesh({ numProp: 3, vertProperties: Float32Array.from(P), triVerts: ix })); bin.push(s); return s;
  });
}
// A ready-made 3D model as solids, in millimetres (solidsFor in readymesh.js): closed parts stay exactly as they are, open
// ones keep the faces that are seen and get a thickness behind them.
// low: the height of the ground. What lies under it goes, and from there down to foot is the foundation, a block under the
// whole outline (rings). → { S: the solids, anew: whether a part was open, lost: how many faces could not be used }
export function modelSolids(tris, rings, foot, low, bin) {
  // On the laser page a model on a slope can stand deeper than the plate that carries it: what is under foot is cut off.
  const floor = Math.max(low - 0.2, foot), keep = s => { bin.push(s); return s; }, { solids, mended } = solidsFor(tris, rings, low), S = []; let lost = 0;
  solids.forEach(m => { try { const s = keep(new lib.Manifold(new lib.Mesh({ numProp: 3, vertProperties: m.P, triVerts: m.I }))); if (!s.isEmpty()) S.push(s); else lost += m.I.length / 3; } catch (e) { lost += m.I.length / 3; } });
  return { S: [...S.map(s => (s.boundingBox().min[2] < floor ? keep(s.trimByPlane([0, 0, 1], floor)) : s)).filter(s => !s.isEmpty()), ...extruded(rings, foot, Math.max(low, foot + 0.05), bin)], anew: mended, lost };
}
// A block over any outline, also one that touches or crosses itself (the triangles of block are not closed there).
function extruded(rings, z0, z1, bin) {
  const c = new lib.CrossSection(rings, 'EvenOdd'), e = lib.Manifold.extrude(c, z1 - z0), s = e.translate([0, 0, z0]); bin.push(c, e, s); return [s];
}
// The triangles of a solid, without the walls of closed hollows in it (a gap between two pieces that a third one covers).
function trisOf(s) {
  const m = s.getMesh(), P = m.vertProperties, n = m.numProp, I = m.triVerts, at = i => [P[n * i], P[n * i + 1], P[n * i + 2]], up = Array.from({ length: P.length / n }, (_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, vol = new Map(), out = [];
  for (let k = 0; k < I.length; k += 3) { up[find(I[k])] = find(I[k + 1]); up[find(I[k + 1])] = find(I[k + 2]); }
  for (let k = 0; k < I.length; k += 3) { const [a, b, c] = [at(I[k]), at(I[k + 1]), at(I[k + 2])], r = find(I[k]); vol.set(r, (vol.get(r) || 0) + a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])); }
  for (let k = 0; k < I.length; k += 3) if (vol.get(find(I[k])) > 0) out.push([at(I[k]), at(I[k + 1]), at(I[k + 2])]);
  return out;
}

// The buildings of the model M in millimetres. Z(z): the height in the print of a height z of the ground; ground(x, y): the
// lowest the printed ground can be at a point given in millimetres; vx: how much the ground is stretched; floor: the
// lowest a solid may reach. → { shells: closed solids, one for each building; thick: buildings with a piece made thicker;
// left: the ones that could not be made; apart: the ones still in several solids; anew: ready-made models with open
// or thin parts that were made anew; top }
// The parts of a ready-made model that hang free: each is tied by a short bar to what is nearest, up to TIE millimetres away.
// One that is too far gets a post under it, or is left out when it is only a crumb (lost); what no print can show just goes.
const TIE = 4;
function tied(cs, firm, foot, bin, lost, turn = 0) {
  if (cs.length === firm.length || !firm.length) return []; const keep = s => { bin.push(s); return s; }, size = c => { const b = c.boundingBox(); return Math.hypot(...[0, 1, 2].map(k => b.max[k] - b.min[k])); };
  const free = cs.filter(c => !firm.includes(c) && c.volume() > 0 && size(c) >= 0.6).sort((a, b) => b.volume() - a.volume()), all = [...firm, ...free], T = [], of = []; all.forEach((c, i) => trisOf(c).forEach(t => { T.push(t); of.push(i); }));
  const ray = rays(T, 0.5), ok = all.map((_, i) => i < firm.length), out = [], D = []; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) { const l = Math.hypot(x, y, z); D.push([x / l, y / l, z / l]); }
  const bar = (p, q, w) => keep(lib.Manifold.hull([p, q].map(c => keep(keep(lib.Manifold.cube([w, w, w], true)).translate(c)))));
  free.forEach((c, k) => {
    const me = firm.length + k, V = []; T.forEach((t, i) => { if (of[i] === me) V.push(...t); }); if (!V.length) return; const step = Math.max(1, Math.floor(V.length / 150)), crumb = c.volume() < 0.2; let best = null, far = TIE, low = V[0];
    V.forEach((p, i) => { if (p[2] < low[2]) low = p; if (i % step) return; for (const d of D) { const l = ray(p, d, far, i => ok[of[i]], true); if (l < far) { far = l; best = [p.map((v, a) => v - 0.15 * d[a]), p.map((v, a) => v + (l + 0.15 + 0.1 * turn) * d[a])]; } } });
    if (best) out.push(bar(best[0], best[1], (far < 0.6 ? 0.25 : 0.5) + 0.15 * turn)); else if (crumb) { lost(); return; } else out.push(...solidsOf(box(low, low, THIN, foot, low[2] + 0.1), bin)); ok[me] = true;
  });
  return out;
}
// flat: every building stands flat on the floor, by itself (the laser page).
// edge: the sides of the print { box: [west, east, south, north], ring: the outline of a drawn area or null }; a piece at the
// edge that was made thicker is moved in or cut there, so that nothing stands out over the side of the block.
export function printBuildings(M, { mm, vx, Z, ground, floor, edge, flat: even = false }) {
  const out = { shells: [], thick: 0, left: 0, apart: 0, anew: 0, gone: 0, plain: 0, top: -Infinity }, SINK = 1.2, zOf = v => Z(0) + v * mm;   // v: a height in metres whose ground is stretched already
  const inGroup = new Set(), thin = b => !b.cable, groups = (M.groups || M.buildings.map((_, i) => [i])).map(g => g.map(k => { inGroup.add(k); return M.buildings[k]; }).filter(b => b && thin(b)));   // (the cable of a bridge is too thin to print)
  M.buildings.forEach((b, k) => { if (!inGroup.has(k) && thin(b)) groups.push([b]); });
  // Bridge decks that follow each other are one piece of work.
  const decks = groups.filter(g => g.every(b => b.bridge)).flat(), rest = groups.filter(g => g.length && !g.every(b => b.bridge));
  // A narrow house in a row needs no more width: the houses it touches, about as tall, make the row thick enough. The two
  // axes of the house are looked at apart: along one that is fine, the buildings go on for THIN without a gap.
  const C = 25, cells = new Map(), key = (x, y) => Math.floor(x / C) * 100003 + Math.floor(y / C), topOf = new Map();
  rest.forEach(g => { if (g.length > 1 || g[0].wall) return; const b = g[0], xs = b.outer.map(p => p[0]), ys = b.outer.map(p => p[1]); topOf.set(b, ATModel.levels(b, vx).top); for (let x = Math.floor(Math.min(...xs) / C); x <= Math.floor(Math.max(...xs) / C); x++) for (let y = Math.floor(Math.min(...ys) / C); y <= Math.floor(Math.max(...ys) / C); y++) { const k = x * 100003 + y; (cells.get(k) || cells.set(k, []).get(k)).push(b); } });
  const inRow = b => B => {
    if (!topOf.has(b) || 2 * Math.min(B.hw, B.hl) >= THIN) return [false, false];
    const low = topOf.get(b) - THIN / mm, full = (x, y) => (cells.get(key(x / mm, y / mm)) || []).some(o => topOf.get(o) >= low && ATTerrain.inside([x / mm, y / mm], o.outer));
    return [B.u, B.v].map(d => { let run = 0; [1, -1].forEach(s => { let gap = 0; for (let k = 1; k <= THIN * 20 && gap < 2; k++) { if (full(B.c[0] + d[0] * s * k / 20, B.c[1] + d[1] * s * k / 20)) { run += 0.05 * (1 + gap); gap = 0; } else gap++; } }); return run >= THIN - 0.05; });
  };
  const piece = b => {
    const l = ATModel.levels(b, vx), P = p => [p[0] * mm, p[1] * mm], top = zOf(l.top); let foot = zOf(l.foot), mid = zOf(l.mid), rings = [b.outer, ...(b.holes || [])].map(r => r.map(P)), move = null, thick = false;
    foot = b.lift != null ? foot - 0.1 : b.up ? foot - 0.3 : b.bridge ? Math.min(foot, top - THIN) : even ? floor : Math.max(floor, foot - SINK);
    // A bridge: a deck that is too thin or too narrow to print grows down and to both sides.
    if (b.body) {
      const base = zOf(b.zm * vx), wide = (x, c, r) => c + (x - c) * r; let grown = false;
      const tris = b.lod2.tris.map(q => q.map(([x, y, dz, h, cx, cy]) => { const d = cx == null ? 0 : 2 * Math.hypot(x - cx, y - cy) * mm, r = d > 1e-6 && d < THIN ? THIN / d : 1, low = h < 0 && -h * mm < THIN ? -THIN : h * mm; if (r > 1) grown = true; return [wide(x, cx, r) * mm, wide(y, cy, r) * mm, base + (dz - h) * vx * mm + low]; }));
      return { b, rings, foot, top, thick: grown, tris, flat: () => tris, plain: false };
    }
    if (b.model) {   // a ready-made 3D model: its own solids; without the library a plain block of its mean height
      const mean = mid + b.lod2.mean * mm, tris = []; for (let i = 0, q = b.lod2.pos; i < q.length; i += 9) tris.push([0, 3, 6].map(c => [q[i + c] * mm, q[i + c + 1] * mm, mid + q[i + c + 2] * mm])); const flat = () => block(rings, foot, mean);
      return { b, rings, foot, top: mean, thick: false, tris: lib ? tris : flat(), flat, plain: false, solids: l => { const r = modelSolids(l.flatMap(p => p.tris), l.flatMap(p => p.rings), foot, mid + 0.05, l.bin); if (r.anew) out.anew++; if (r.lost) out.gone++; return r.S; } };
    }
    const t = thicker(rings, top - foot, inRow(b)); if (t) { thick = true; if (t.move) { move = t.move; rings = rings.map(r => r.map(move)); } else rings = t.rings; }
    if (t) { const d = inwards(rings[0]); if (d) { const was = move; rings = rings.map(r => r.map(d)); if (was) move = p => d(was(p)); } }
    const flat = () => block(rings, foot, Math.max(top, foot + 0.2));
    let tris = null;
    if (b.lod2 && !(t && t.rings)) { const k = (b.z1 - b.zm) / b.lod2.h * mm; tris = (b.solid || b.lod2.tris).map(q => q.map(([x, y, dz]) => { const p = move ? move(P([x, y])) : P([x, y]); return [p[0], p[1], dz < 0.05 ? foot : Math.max(foot, mid + dz * k)]; })); }
    return { b, rings, foot, top, thick, tris: tris || flat(), flat, plain: !tris };
  };
  // Moves a piece that was made thicker back behind the sides of the box (null: it is inside).
  const [bw, be, bs, bn] = edge.box, inwards = r => { const over = (k, lo, hi) => { const v = r.map(p => p[k]); return Math.max(0, lo - Math.min(...v)) - Math.max(0, Math.max(...v) - hi); }, x = over(0, bw, be), y = over(1, bs, bn); return x || y ? p => [p[0] + x, p[1] + y] : null; };
  const OVER = 0.002, outside = p => p[0] < bw - OVER || p[0] > be + OVER || p[1] < bs - OVER || p[1] > bn + OVER || (edge.ring && !ATTerrain.inside(p, edge.ring) && !edge.ring.some((a, i) => { const b = edge.ring[(i + 1) % edge.ring.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= 5 * OVER; }));
  // Cuts a closed solid at the edge of the print.
  const trimmed = tris => {
    if (!tris.some(t => t.some(outside))) return tris;
    if (lib) { const bin = []; try {
      const S = solidsOf(tris, bin), one = S.length > 1 ? lib.Manifold.union(S) : S[0], b = one.boundingBox(), [wall] = extruded([edge.ring || [[bw, bs], [be, bs], [be, bn], [bw, bn]]], b.min[2] - 1, b.max[2] + 1, bin), cut = one.intersect(wall); bin.push(one, cut); return trisOf(cut);
    } catch (e) { console.warn(e); } finally { new Set(bin).forEach(s => s.delete()); } }
    return tris.map(t => t.map(([x, y, z]) => [Math.max(bw, Math.min(be, x)), Math.max(bs, Math.min(bn, y)), z]));
  };
  const done = (whole, ps) => { const tris = trimmed(whole); if (!tris.length) return; out.shells.push(tris); if (ps.some(p => p.thick)) out.thick++; tris.forEach(t => t.forEach(p => { if (p[2] > out.top) out.top = p[2]; })); };
  const stands = s => { const m = s.getMesh(), P = m.vertProperties, n = m.numProp; for (let i = 0; i < P.length; i += n) if (P[i + 2] < ground(P[i], P[i + 1]) - 0.05) return true; return false; };
  // One solid of all the pieces.
  const join = ps => {
    const bin = [], keep = s => { bin.push(s); return s; }, all = l => (l.length > 1 ? keep(lib.Manifold.union(l)) : l[0]);
    try {
      const own = !!ps[0].solids, S = own ? [ps[0].solids(Object.assign(ps.slice(), { bin }))] : ps.map(p => { for (const t of [() => solidsOf(p.tris, bin), () => solidsOf(p.flat(), bin)]) try { return t(); } catch (e) { /* not closed: the simpler one */ } return extruded(p.rings, p.foot, Math.max(p.top, p.foot + 0.2), bin); });
      let whole = all(S.flat()); if (own) whole = keep(whole.simplify(0.01)); let cs = whole.decompose(); cs.forEach(keep);
      // A solid that nothing carries goes down to the ground.
      const add = [], of = c => ps.filter((p, i) => S[i].some(s => { const x = keep(s.intersect(c)); return x.volume() > 1e-6; }));
      if (own) for (let k = 0; k < 3; k++) { let n = 0; const l = tied(cs, cs.filter(stands), ps[0].foot, bin, () => { n++; }, k); if (!k && n) out.gone++; if (!l.length) break; whole = all([whole, ...l]); cs = whole.decompose(); cs.forEach(keep); } else if (cs.length > 1 || ps.some(p => p.b.up || p.b.bridge)) cs.forEach(c => { if (stands(c)) return;
        of(c).forEach(p => { if (p.b.body) { let q = null; p.tris.forEach(t => t.forEach(v => { if (!q || v[2] - ground(v[0], v[1]) < q[2] - ground(q[0], q[1])) q = v; })); const lo = Math.max(floor, ground(q[0], q[1]) - 0.4); if (lo < q[2]) add.push(...solidsOf(box(q, q, THIN, lo, q[2] + 0.1), bin)); return; } const low = Math.max(floor, Math.min(...p.rings[0].map(q => ground(q[0], q[1]))) - 0.4); if (low < p.foot) add.push(...extruded(p.rings, low, p.foot + 0.1, bin)); }); });
      if (add.length) { whole = all([whole, ...add]); cs = whole.decompose(); cs.forEach(keep); }
      // Solids that stand side by side (a minaret a few metres from its mosque, two wings cut off by the edge of the model) are tied by a bar hidden in the ground.
      if (cs.length > 1 && !ps[0].b.bridge && !even) {
        const feet = cs.map(c => { const m = c.getMesh(), P = m.vertProperties, n = m.numProp, l = []; for (let i = 0; i < P.length; i += n) l.push([P[i], P[i + 1], P[i + 2]]); return l.filter(p => p[2] < ground(p[0], p[1]) - 0.05); }), bars = [], tied = new Set([0]);
        while (tied.size < cs.length) {
          let best = null; feet.forEach((f, i) => { if (!tied.has(i)) return; feet.forEach((g, j) => { if (tied.has(j)) return; f.forEach(p => g.forEach(q => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d) best = { d, p, q, j }; })); }); });
          if (!best || best.d > 30 * mm + 3) break; tied.add(best.j); const { p, q } = best;
          let z = Infinity; for (let k = 0; k <= 8; k++) z = Math.min(z, ground(p[0] + (q[0] - p[0]) * k / 8, p[1] + (q[1] - p[1]) * k / 8));
          const hi = Math.max(floor + 0.5, z - 0.3), lo = Math.max(floor, hi - 0.8); bars.push(...solidsOf(box(p, q, 0.8, lo, hi), bin)); [p, q].forEach(e => { if (e[2] + 0.1 > hi) bars.push(...solidsOf(box(e, e, 0.8, lo, e[2] + 0.1), bin)); });
        }
        if (bars.length) { whole = all([whole, ...bars]); cs = whole.decompose(); cs.forEach(keep); }
      }
      return cs.filter(c => c.volume() > (own ? 0.2 : 0.01) || cs.length === 1).map(trisOf).filter(t => t.length);   // not the slivers under a fifth of a millimetre that rounding leaves
    } finally { new Set(bin).forEach(s => s.delete()); }
  };
  const make = g => {
    const ps = []; let bad = 0; g.forEach(b => { try { ps.push(piece(b)); } catch (e) { bad++; } }); if (!ps.length) { out.left++; return; }
    if (bad) out.left++;
    if (ps.length === 1 && ps[0].plain && !ps[0].b.up && (!lib || ATFabric.closedSolid(ps[0].tris))) { done(ps[0].tris, ps); return; }   // a plain block is closed as it is
    if (lib) try { const l = join(ps); if (!l.length && ps[0].solids) throw new Error('nothing is left of this model'); if (l.length) { l.forEach((t, i) => done(t, i ? [] : ps)); if (l.length > 1 && !g[0].bridge) out.apart++; return; } } catch (e) { console.warn(e); }
    if (ps[0].solids) { ps.forEach((p, i) => done(p.flat(), i ? [] : ps)); out.plain++; return; }   // never the open faces as they are: a plain block, and the note says so
    const wall = !lib && wallShell(g, b => zOf(ATModel.levels({ ...b, lift: null }, vx).foot) - 0.4, b => zOf(ATModel.levels(b, vx).top));   // without the library a castle wall can still be one
    if (wall) { done(wall.map(t => t.map(p => [p[0] * mm, p[1] * mm, p[2]])), []); return; }
    ps.forEach((p, i) => done(p.tris, i ? [] : [{ thick: ps.some(q => q.thick) }])); if (ps.length > 1) out.apart++;
  };
  rest.forEach(make); if (decks.length) make(decks);
  return out;
}
// One building by itself for the laser page: its pieces bs as one or more closed solids on a flat foot at 0, its height z1
// (metres in the model) at cut (millimetres). → { tris: nine numbers a face, x and y in metres, z in millimetres; gone, plain }
export function printedShape({ bs, z1, cut }, mm) {
  const far = 1e6, r = printBuildings({ buildings: bs, groups: [bs.map((_, i) => i)] }, { mm, vx: 1, Z: z => (z - z1) * mm + cut, ground: () => 0.1, floor: 0, flat: true, edge: { box: [-far, far, -far, far], ring: null } });
  if (r.left || !r.shells.length) return { tris: null, gone: 0, plain: 1 }; return { tris: Float64Array.from(r.shells.flat(3), (v, i) => (i % 3 === 2 ? v : v / mm)), gone: r.gone, plain: r.plain };
}
