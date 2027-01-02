// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools structures: what stands on a site and is not a house. Bridges with their ramps, piers, arches and cables,
// aqueducts, town gates, thin dams, towers of known kinds (lighthouse, water tower, chimney …), open roofs on posts, and the
// walls inside old sites. Local metres. A solid is { outer, holes, z0, zm, z1, height, known, est, tags, lod2 } as in
// ATFabric.masses: lod2.tris are closed triangles of [x, y, dz], dz above zm (0: the foot). What the map does not say is a
// rule here, and the solid says so (known: false). Needs ATFabric, ATModel, Clipper and earcut.
(function () {
const F = () => window.ATFabric, M = () => window.ATModel, CL = () => window.ClipperLib || ClipperLib, K = 1000;
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : null; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const signed = r => F().signedArea(r), size = r => Math.abs(signed(r)), ccw = r => (signed(r) < 0 ? r.slice().reverse() : r), inside = (p, r) => F().inside(p, r);
const mid = r => [0, 1].map(k => r.reduce((s, p) => s + p[k], 0) / r.length), median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const box = r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const meet = (a, b, e = 0) => a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e;
const path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) })), back = r => r.map(p => [p.X / K, p.Y / K]);
function clip(a, b, type) {
  const C = CL(), c = new C.Clipper(), s = new C.Paths(); c.AddPath(path(ccw(a)), 0, true); b.forEach(q => c.AddPath(path(ccw(q)), 1, true)); c.Execute(type, s, 1, 1);
  return s.map(back).filter(r => r.length > 2 && signed(r) > 0.05);
}
const block = (rings, a, b) => [...M().walls(rings, a, b), ...M().cap(rings, a, false), ...M().cap(rings, b, true)];
// The nearest point of a line: { d, s: how far along, i, p, u: direction }.
function onLine(p, pts) {
  let best = null, s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], L = dist(a, b); if (L < 1e-6) continue;
    const t = clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L), 0, 1), q = lerp(a, b, t), d = dist(p, q);
    if (!best || d < best.d) best = { d, s: s + t * L, i, p: q, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] }; s += L;
  }
  return best;
}
const long = pts => pts.reduce((s, p, i) => s + (i ? dist(p, pts[i - 1]) : 0), 0);
const plain = (pts, e) => { if (pts.length < 3) return pts; const a = pts[0], b = pts[pts.length - 1], L = dist(a, b); let k = 0, m = e; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], d = L < 1e-6 ? dist(p, a) : onLine(p, [a, b]).d; if (d > m) { m = d; k = i; } } return k ? [...plain(pts.slice(0, k + 1), e).slice(0, -1), ...plain(pts.slice(k), e)] : [a, b]; };
// The two edges of a band along a line, a pair of points at each of its points; mitred where it turns, never further out than twice the width.
function edges(pts, w) {
  const n = pts.length, dir = i => { const L = dist(pts[i], pts[i + 1]) || 1; return [(pts[i + 1][0] - pts[i][0]) / L, (pts[i + 1][1] - pts[i][1]) / L]; };
  return pts.map((p, i) => { const u = dir(Math.max(0, i - 1)), v = dir(Math.min(n - 2, i)), k = Math.max(0.5, 1 + u[0] * v[0] + u[1] * v[1]), m = [(-u[1] - v[1]) / k * w / 2, (u[0] + v[0]) / k * w / 2]; return [[p[0] + m[0], p[1] + m[1]], [p[0] - m[0], p[1] - m[1]]]; });   // [left, right]
}

// One opening of an arcade between two cross sections [left, right]: a pier's half at each end and an arch between, H high.
// Built on its own, so it is closed; its feet are at 0.
function arch(A, B, H) {
  const L = (dist(A[0], B[0]) + dist(A[1], B[1])) / 2, ph = clamp(0.1 * L, 0.35, 1.5) / L, a = L / 2 - ph * L, crown = H - clamp(0.1 * H, 0.8, 1.6), rise = Math.min(a, crown - 0.4), sp = crown - rise, N = 8;
  const ring = [[0, 0], [ph, 0], [ph, sp]]; for (let k = 1; k < N; k++) { const t = Math.PI * (1 - k / N); ring.push([0.5 + Math.cos(t) * a / L, sp + Math.sin(t) * rise]); }
  ring.push([1 - ph, sp], [1 - ph, 0], [1, 0], [1, H], [0, H]);
  const at = (q, k) => [...lerp(A[k], B[k], q[0]), q[1]], out = [];
  M().cap([ring], 0, true).forEach(t => { out.push(t.map(q => at(q, 1)), t.map(q => at(q, 0)).reverse()); });
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; out.push([at(q, 1), at(p, 1), at(p, 0)], [at(q, 1), at(p, 0), at(q, 0)]); });
  const v = out.reduce((s, [p, q, r]) => s + p[0] * (q[1] * r[2] - r[1] * q[2]) - p[1] * (q[0] * r[2] - r[0] * q[2]) + p[2] * (q[0] * r[1] - r[0] * q[1]), 0);
  return v < 0 ? out.map(t => t.slice().reverse()) : out;
}
const quad = (A, B) => ccw([A[1], B[1], B[0], A[0]]);

// ---------- Bodies along a line ----------
// One closed body along a row of cross sections { l, r, c: its left, right and middle point; z: top; b: bottom; t: how thick it
// is when it hangs in the air }. arch: with an opening between every two sections that leave room for one. A corner is
// [x, y, z, h, cx, cy]: h, its distance below the top it hangs from, is not stretched with the ground; the middle lets a print
// make a thin body wider.
function sweep(secs, arch = false) {
  const out = [], vert = (S, k, z, h) => [...S[k], z, h, ...S.c], put = (A, B, q, k) => { if (q[0] <= 0) return vert(A, k, q[1], q[2]); if (q[0] >= 1) return vert(B, k, q[1], q[2]); return [...lerp(A[k], B[k], q[0]), q[1], q[2], ...lerp(A.c, B.c, q[0])]; };
  const end = (S, last) => { const [a, b, c, d] = [vert(S, 'l', S.b, -(S.t || 0)), vert(S, 'r', S.b, -(S.t || 0)), vert(S, 'r', S.z, 0), vert(S, 'l', S.z, 0)]; out.push(...(last ? [[c, b, a], [d, c, a]] : [[a, b, c], [a, c, d]])); };
  for (let i = 0; i + 1 < secs.length; i++) {
    const A = secs[i], B = secs[i + 1], L = (dist(A.l, B.l) + dist(A.r, B.r)) / 2, foot = Math.max(A.b, B.b), H = Math.min(A.z, B.z) - foot, ring = [[0, A.b, -(A.t || 0)]];
    if (arch && H >= 2.6 && L > 2.5) {
      const ph = clamp(0.1 * L, 0.35, 1.5) / L, a = L / 2 - ph * L, crown = H - clamp(0.1 * H, 0.8, 1.6), rise = Math.min(a, crown - 0.4), sp = foot + crown - rise, N = 8;
      ring.push([ph, A.b, 0], [ph, sp, 0]); for (let k = 1; k < N; k++) { const t = Math.PI * (1 - k / N); ring.push([0.5 + Math.cos(t) * a / L, sp + Math.sin(t) * rise, 0]); } ring.push([1 - ph, sp, 0], [1 - ph, B.b, 0]);
    }
    ring.push([1, B.b, -(B.t || 0)], [1, B.z, 0], [0, A.z, 0]); const n = ring.length, of = new Map(ring.map(q => [q[0] + ',' + q[1], q]));
    M().cap([ring.map(q => [q[0], q[1]])], 0, true).forEach(t => { const q = t.map(p => of.get(p[0] + ',' + p[1])); out.push(q.map(p => put(A, B, p, 'r')), q.map(p => put(A, B, p, 'l')).reverse()); });
    ring.forEach((p, k) => { if (k === n - 1 || k === n - 3) return; const q = ring[(k + 1) % n]; out.push([put(A, B, q, 'r'), put(A, B, p, 'r'), put(A, B, p, 'l')], [put(A, B, q, 'r'), put(A, B, p, 'l'), put(A, B, q, 'l')]); });
  }
  end(secs[0], false); end(secs[secs.length - 1], true);
  return turned(out);
}
// The part of a closed body on the left of the line from a to b, closed again along the cut. faces: its faces stay whole (rings of
// points) for the next cut, or every cut would part them in more triangles; fanned() makes triangles of them.
function slice(tris, a, b, faces = false) {
  const L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], D = p => { const d = (p[1] - a[1]) * u[0] - (p[0] - a[0]) * u[1]; return Math.abs(d) < 1e-5 ? 0 : d; };
  const mix = (p, q) => { if (p[0] > q[0] || (p[0] === q[0] && (p[1] > q[1] || (p[1] === q[1] && p[2] > q[2])))) [p, q] = [q, p]; const e = D(p), t = e / (e - D(q)); return p.map((v, i) => v + (q[i] - v) * t); };
  const out = [], key = p => [0, 1, 2].map(i => Math.round(p[i] * 1e4)).join(), E = new Map();
  tris.forEach(t => {
    const d = t.map(D); if (d.every(v => v <= 0)) return; if (d.every(v => v > 0)) { out.push(t); return; }
    const P = []; t.forEach((p, i) => { const q = t[(i + 1) % t.length], e = d[(i + 1) % t.length]; if (d[i] >= 0) P.push([p, d[i] === 0]); if (d[i] * e < 0) P.push([mix(p, q), true]); });
    if (faces) out.push(P.map(q => q[0])); else for (let i = 1; i + 1 < P.length; i++) out.push([P[0][0], P[i][0], P[i + 1][0]]);
    P.forEach(([p, on], i) => { const [q, too] = P[(i + 1) % P.length]; if (!on || !too) return; const k = key(p), m = key(q); if (k === m) return; if (E.has(k + '>' + m)) E.delete(k + '>' + m); else E.set(m + '>' + k, [q, p]); });
  });
  const from = new Map(); E.forEach(([p, q]) => { const k = key(p); (from.get(k) || from.set(k, []).get(k)).push([p, q]); });
  from.forEach(l => { while (l.length) {
    const loop = []; let e = l.pop(); while (e) { loop.push(e[0]); const n = from.get(key(e[1])); e = n && n.length ? n.pop() : null; } if (loop.length < 3) continue;
    const T = loop.map(p => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], p[2]]), turn = (i, j, k) => (T[j][0] - T[i][0]) * (T[k][1] - T[i][1]) - (T[j][1] - T[i][1]) * (T[k][0] - T[i][0]);
    const all = signed(T), c = loop[0].map((_, i) => loop.reduce((s, p) => s + p[i], 0) / loop.length), C = mid(T), fan = T.every((p, i) => { const q = T[(i + 1) % T.length]; return ((p[0] - C[0]) * (q[1] - C[1]) - (p[1] - C[1]) * (q[0] - C[0])) * all > 0; });
    if (fan) loop.forEach((p, i) => out.push([c, p, loop[(i + 1) % loop.length]]));
    else { const ix = earcut(T.flat(), null, 2); for (let i = 0; i < ix.length; i += 3) out.push((turn(ix[i], ix[i + 1], ix[i + 2]) < 0 ? [ix[i], ix[i + 2], ix[i + 1]] : [ix[i], ix[i + 1], ix[i + 2]]).map(k => loop[k])); }
  } });
  return out;
}
const fanned = faces => faces.flatMap(f => {
  const n = f.length; if (n === 3) return [f]; const big = (p, q, r) => { const a = p.slice(0, 3).map((v, i) => q[i] - v), b = p.slice(0, 3).map((v, i) => r[i] - v); return Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) > 1e-5; };
  for (let s = 0; s < n; s++) { const T = []; for (let i = 1; i + 1 < n; i++) T.push([f[s], f[(s + i) % n], f[(s + i + 1) % n]]); if (T.every(t => big(...t))) return T; }
  const c = f[0].map((_, i) => f.reduce((v, p) => v + p[i], 0) / n); return f.map((p, i) => [c, p, f[(i + 1) % n]]);   // points in a line on every side
});
// A closed body cut to an outline of any shape (anticlockwise), closed again along it. Only the sides that meet the body cut
// it, one by one. Where the outline turns inwards near it, it is parted in two first, and the faces between the two halves go
// again. ring: the outline of the body. → triangles, none when nothing is left, or null when it cannot be parted.
function trim(tris, ring, edge, deep = 0) {
  const B = box(ring), n = edge.length, side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), turn = edge.findIndex((p, i) => side(edge[(i + n - 1) % n], p, edge[(i + 1) % n]) < -1e-3);
  if (turn < 0) {   // a square, a circle
    const on = (a, b) => { let t0 = 0, t1 = 1; for (const k of [0, 1]) { const d = b[k] - a[k], lo = B[k] - 0.01 - a[k], hi = B[k + 2] + 0.01 - a[k]; if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) return false; continue; } t0 = Math.max(t0, Math.min(lo / d, hi / d)); t1 = Math.min(t1, Math.max(lo / d, hi / d)); } return t0 <= t1; };
    const cuts = edge.map((a, i) => [a, edge[(i + 1) % n]]).filter(s => on(...s)); return cuts.length ? fanned(cuts.reduce((t, [a, b]) => slice(t, a, b, true), tris)) : inside(ring[0], edge) ? tris : [];
  }
  if (deep > 12) return null;
  const room = [[B[0] - 1, B[1] - 1], [B[2] + 1, B[1] - 1], [B[2] + 1, B[3] + 1], [B[0] - 1, B[3] + 1]], here = clip(edge, [room], 0), parts = l => l.map(r => trim(tris, ring, r, deep + 1));
  const bent = here.length === 1 ? here[0].findIndex((p, i, r) => side(r[(i + r.length - 1) % r.length], p, r[(i + 1) % r.length]) < -1e-3) : -1;
  if (bent < 0) { const l = parts(here); return l.includes(null) ? null : l.flat(); }
  const r = here[0], a = r[(bent + r.length - 1) % r.length], p = r[bent], L = dist(a, p), u = [(p[0] - a[0]) / L, (p[1] - a[1]) / L], far = 4 * Math.max(B[2] - B[0], B[3] - B[1]) + 10, at = (s, t) => [p[0] + u[0] * s - u[1] * t, p[1] + u[1] * s + u[0] * t];
  const l = [1, -1].flatMap(k => parts(clip(r, [[at(-far, 0), at(far, 0), at(far, k * far), at(-far, k * far)]], 0))); if (l.includes(null)) return null;
  const all = l.flat(), open = all.filter(t => !t.every(q => Math.abs((q[0] - p[0]) * u[1] - (q[1] - p[1]) * u[0]) < 2e-3)); return F().closedSolid(open) ? open : all;
}
const outlineOf = secs => [...secs.map(q => q.l), ...secs.map(q => q.r).reverse()];
// Sections that say nothing new (on a straight, even stretch) left out: e, how far off the rest may be.
function thinned(secs, e = 0.02, low = 0.02) {
  const out = [secs[0]]; let from = 0;
  for (let i = 2; i < secs.length; i++) {
    const A = secs[from], B = secs[i], L = dist(A.c, B.c) || 1; let ok = true;
    for (let k = from + 1; k < i && ok; k++) { const S = secs[k], t = dist(A.c, S.c) / L; ok = t <= 1 && ['l', 'r'].every(s => dist(S[s], lerp(A[s], B[s], t)) < Math.max(e, 0.03)) && Math.abs(A.z + (B.z - A.z) * t - S.z) < e && Math.abs(A.b + (B.b - A.b) * t - S.b) < low; }
    if (!ok) { out.push(secs[i - 1]); from = i - 1; }
  }
  out.push(secs[secs.length - 1]); return out;
}
// Bodies cut at the edge of the model (a ring, anticlockwise) and put together: one solid for all that hang together.
// parts: { tris, ring }; of: what the solids say.
function whole(parts, edge, of) {
  const kept = parts.flatMap(p => {
    if (!edge) return [p]; const r = p.ring; if (!meet(box(r), box(edge))) return [];
    const hits = []; edge.forEach((a, i) => { const b = edge[(i + 1) % edge.length]; if (inside(a, r) || r.some((c, k) => { const d = r[(k + 1) % r.length], s = (p, q, x) => (q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]); return s(a, b, c) * s(a, b, d) <= 0 && s(c, d, a) * s(c, d, b) <= 0; })) hits.push([a, b]); });
    if (!hits.length) return inside(r[0], edge) ? [p] : [];
    const tris = hits.reduce((t, [a, b]) => slice(t, a, b), p.tris), ring = clip(r, [edge], 0).sort((a, b) => size(b) - size(a))[0]; return tris.length && ring ? [{ tris, ring }] : [];
  });
  if (!kept.length) return [];
  const C = CL(), c = new C.Clipper(), tree = new C.PolyTree(); kept.forEach(p => c.AddPath(path(ccw(p.ring)), 0, true)); c.Execute(1, tree, 1, 1);
  const shapes = tree.Childs().map(n => ({ outer: ccw(back(n.Contour())), holes: n.Childs().map(h => back(h.Contour())).filter(h => h.length > 2 && size(h) > 0.5).map(h => ccw(h).reverse()), parts: [] })).filter(s => size(s.outer) > 0.05); if (!shapes.length) return [];
  shapes.forEach(s => { s.box = box(s.outer); });
  kept.forEach(p => { let best = shapes[0], b = -1; if (shapes.length > 1) shapes.forEach(s => { if (!meet(s.box, box(p.ring))) return; const v = clip(p.ring, [s.outer], 0).reduce((a, r) => a + size(r), 0); if (v > b) { b = v; best = s; } }); best.parts.push(p); });
  return shapes.filter(s => s.parts.length).map(s => {
    const T = s.parts.flatMap(p => p.tris); let z0 = Infinity, z1 = -Infinity; T.forEach(t => t.forEach(q => { if (q[2] < z0) z0 = q[2]; if (q[2] > z1) z1 = q[2]; })); const zm = z0 - 1;
    return { ...of, outer: s.outer, holes: s.holes, z0, zm, z1, height: z1 - z0, body: true, lod2: { h: z1 - zm, tris: T.map(t => t.map(q => [q[0], q[1], q[2] - zm, ...q.slice(3)])) } };
  });
}
// A plain block as such a body.
const post = (ring, z0, z1, hang = 0) => ({ ring: ccw(ring), tris: block([ccw(ring)], z0, z1).map(t => t.map(q => [...q, q[2] === z1 ? hang : 0])) });

// ---------- Bridges ----------
const CLEAR = { car: 5, rail: 5, canal: 5, foot: 3 }, SLOPE = { car: 0.06, rail: 0.03, foot: 0.12, canal: 0.001 }, THICK = 1.2, BAY = w => (w < 3 ? 5 : 8);
const ARCHED = r => !/beam|truss|suspension|cable|cantilever|floating|simple/.test(r.structure || '') && !!(r.arches || r.bridge === 'aqueduct' || (r.historic && !/^(no|memorial|railway)$/.test(r.historic)) || /stone|brick|masonry|granite|limestone|sandstone/.test(r.material || ''));
const hung = r => /suspension/.test(r.structure || ''), stayed = r => /suspension|cable/.test(r.structure || '');
// Bridges as solids: one body for each, with a deck that slopes evenly, its piers and the ramps that lead to it. Lines that run
// side by side at the same level (two carriageways, the footways and the tram beside them) are one deck, and what the map
// draws as a covered path under a deck is its lower floor. Ways that meet end to end are one bridge: only its outer ends, and places where an ordinary road joins it,
// lie on the ground, and between them it runs straight. Where a road or a railway passes under it there is room for it (5 m,
// a path 3 m), and the roads that lead to it climb to it (6 %, a railway 3 %) on a bank. A height in the map comes first. Piers
// where the deck is high, at the places in the map when it has them. An old or a stone bridge has arches (as many as spans says, else as its length suggests), a suspension
// bridge with mapped towers its cables. supports: { p, ring, h, low, pylon }; covered(p): something else carries the deck there; edge: the ring the model ends at.
function bridges(roads, rails, ground, { supports = [], covered = () => false, edge = null } = {}) {
  const out = [], cls = r => (r.rail ? 'rail' : r.canal ? 'canal' : r.car === false || /^(foot|path|cycle|bridle|steps)/.test(r.kind || '') ? 'foot' : 'car');
  const all = [...roads.map(r => ({ ...r })), ...rails.map(r => ({ ...r, width: r.width || 4, rail: true }))].filter(r => !r.tunnel && r.pts.length > 1 && !r.area).map(r => ({ ...r, cls: cls(r), layer: r.layer == null ? (r.bridge ? 1 : 0) : r.layer }));
  const key = p => Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10), ends = w => [w.pts[0], w.pts[w.pts.length - 1]];
  let ways = all.filter(r => r.bridge && long(r.pts) >= 1).map(r => ({ ...r, pts: r.pts.filter((p, i) => !i || dist(p, r.pts[i - 1]) > 0.05) })).map(r => ({ ...r, pw: r.pts.map(() => r.width) })); if (!ways.length) return out;
  const land = all.filter(r => !r.bridge), landAt = new Map(); land.forEach(w => { w.box = box(w.pts); w.pts.forEach((p, i) => { const k = key(p); (landAt.get(k) || landAt.set(k, []).get(k)).push([w, i]); }); });
  const joins = (k, c) => (landAt.get(k) || []).some(([w]) => w.cls === c);
  // Split where another bridge meets in the middle, then join the ways that only carry on.
  const endAt = new Map(), mark = () => { endAt.clear(); ways.forEach(w => ends(w).forEach((p, e) => { const k = key(p); (endAt.get(k) || endAt.set(k, []).get(k)).push([w, e]); })); };
  mark(); ways = ways.flatMap(w => { const res = []; let from = 0; for (let i = 1; i < w.pts.length - 1; i++) if (endAt.has(key(w.pts[i]))) { res.push({ ...w, pts: w.pts.slice(from, i + 1), pw: w.pw.slice(from, i + 1) }); from = i; } res.push({ ...w, pts: w.pts.slice(from), pw: w.pw.slice(from) }); return res; });
  for (let again = true; again;) {
    again = false; mark();
    for (const [k, l] of endAt) {
      if (l.length !== 2 || l[0][0] === l[1][0]) continue; const [[a, ea], [b, eb]] = l;
      if (a.gone || b.gone || a.cls !== b.cls || a.layer !== b.layer || (a.height || 0) !== (b.height || 0) || joins(k, a.cls) || ARCHED(a) !== ARCHED(b)) continue;
      const way = (l, back) => (back ? l.slice().reverse() : l), pa = way(a.pts, !ea), pb = way(b.pts, eb); a.gone = b.gone = true; ways.push({ ...a, gone: false, pts: [...pa, ...pb.slice(1)], pw: [...way(a.pw, !ea), ...way(b.pw, eb).slice(1)], width: long(a.pts) > long(b.pts) ? a.width : b.width, name: a.name || b.name, spans: a.spans || b.spans, structure: a.structure || b.structure }); again = true;
    }
    ways = ways.filter(w => !w.gone);
  }
  mark();
  // The levels of the ends: an outer end lies on the ground, one between two bridges in between.
  const Z = new Map(), fixed = new Set();
  endAt.forEach((l, k) => { const p = l[0][0].pts[l[0][1] ? l[0][0].pts.length - 1 : 0]; Z.set(k, ground(p[0], p[1])); if (l.length === 1 || l.some(([w]) => joins(k, w.cls))) fixed.add(k); });
  const comp = new Map(), find = k => { while (comp.get(k) !== k) k = comp.get(k); return k; }; endAt.forEach((_, k) => comp.set(k, k)); ways.forEach(w => { const [a, b] = ends(w).map(key); comp.set(find(a), find(b)); });
  const held = new Set([...fixed].map(find)); endAt.forEach((_, k) => { if (!held.has(find(k))) fixed.add(k); });
  const loose = [...endAt.keys()].filter(k => !fixed.has(k));
  for (let it = 0; it < 80 && loose.length; it++) loose.forEach(k => { let s = 0, n = 0; endAt.get(k).forEach(([w, e]) => { const L = w.L || (w.L = Math.max(1, long(w.pts))); s += Z.get(key(ends(w)[1 - e])) / L; n += 1 / L; }); Z.set(k, s / n); });
  // Stations along each bridge, at most 6 m apart.
  ways.forEach(w => {
    const st = []; let s = 0; w.pts.forEach((p, i) => { if (i) { const a = w.pts[i - 1], L = dist(a, p), n = Math.max(1, Math.ceil(L / 6)); for (let k = 1; k <= n; k++) st.push({ p: k === n ? p : lerp(a, p, k / n), s: s + L * k / n, w: w.pw[i - 1] + (w.pw[i] - w.pw[i - 1]) * k / n }); s += L; } else st.push({ p, s: 0, w: w.pw[0] }); });
    const [a, b] = ends(w).map(key), za = Z.get(a), zb = Z.get(b); w.len = s; w.st = st; w.box = box(w.pts); w.arched = ARCHED(w);
    st.forEach(q => { q.g = ground(q.p[0], q.p[1]); q.z = Math.max(za + (zb - za) * q.s / s, q.g + 0.4) + 0.3; });
    const low = Math.min(...st.map(q => q.g)), up = w.height && w.cls !== 'foot' ? low + w.height : 0, da = fixed.has(a), db = fixed.has(b);
    if (up) st.forEach(q => { const d = Math.min(da ? q.s : Infinity, db ? s - q.s : Infinity), e = da && q.s === d ? za : zb; q.z = Math.max(q.z, Math.min(up, e + 4 + 2 * SLOPE[w.cls] * d)); });
    // An old bridge whose ground is too coarse to show what it crosses: it rises a little towards its middle.
    else if (w.arched && Math.max(...st.map(q => q.z - q.g)) < 3) { w.risen = true; st.forEach(q => { q.z = Math.max(q.z, Math.min(low + 5.3, q.g + 0.3 + 0.1 * Math.min(q.s, s - q.s))); }); }
  });
  // The room under a bridge, the lower bridges first. What is lifted lifts what leads to it.
  const lift = new Map(), under = new Set(), near = (w, p) => ends(w).concat(w.pts).some(q => dist(p, q) < 0.3);
  const spread = first => {   // from the highest down; an entry is [z, bridge, station] or [z, key]
    const todo = []; todo.push = e => { let i = todo.length; todo[i] = e; for (; i;) { const u = (i - 1) >> 1; if (todo[u][0] >= e[0]) break; todo[i] = todo[u]; todo[u] = e; i = u; } };
    const next = () => { const top = todo[0], e = todo.pop(); if (!todo.length) return top; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= todo.length) break; if (c + 1 < todo.length && todo[c + 1][0] > todo[c][0]) c++; if (todo[c][0] <= e[0]) break; todo[i] = todo[c]; i = c; } todo[i] = e; return top; };
    first.forEach(e => todo.push(e));
    const put = (w, i, z) => { if (z > w.st[i].z + 1e-6) { w.st[i].z = z; todo.push([z, w, i]); } };
    let guard = 0;
    while (todo.length && guard++ < 200000) {
      const [z, w, i] = next();
      if (i != null) {
        if (z < w.st[i].z - 1e-6) continue; const sl = SLOPE[w.cls];
        [i - 1, i + 1].forEach(j => { if (w.st[j]) put(w, j, z - sl * Math.abs(w.st[j].s - w.st[i].s)); });
        if (i === 0 || i === w.st.length - 1) { const k = key(w.st[i].p); endAt.get(k).forEach(([o, e]) => put(o, e ? o.st.length - 1 : 0, z)); if (z > (lift.get(k) || [-Infinity])[0] && z > w.st[i].g + 0.9) { lift.set(k, [z, w.cls, w]); todo.push([z, k, null]); } }
      } else {
        const [zk, c, o] = lift.get(w); if (z < zk - 1e-6) continue;
        (landAt.get(w) || []).forEach(([r, at]) => {
          if (r.cls !== c || under.has(r)) return; const sl = ramp(r);
          [at - 1, at + 1].forEach(j => { const q = r.pts[j]; if (!q) return; const kq = key(q), v = z - sl * dist(q, r.pts[at]); r.ramped = true; if (v > ground(q[0], q[1]) + 0.3 && v > (lift.get(kq) || [-Infinity])[0] + 1e-6) { lift.set(kq, [v, c, o]); todo.push([v, kq, null]); } });
        });
      }
    }
  };
  const ramp = r => (r.kind === 'steps' ? 0.5 : r.cls === 'foot' ? 0.3 : r.kind === 'service' ? 0.12 : SLOPE[r.cls]);
  const cross = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], k = r[0] * s[1] - r[1] * s[0]; if (Math.abs(k) < 1e-9) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / k; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [lerp(a, b, t), t, u] : null; };
  const crossings = (w, o) => { const res = []; if (!meet(w.box, o.box)) return res; for (let i = 0; i + 1 < w.pts.length; i++) { const bi = box([w.pts[i], w.pts[i + 1]]); if (!meet(bi, o.box)) continue; for (let j = 0; j + 1 < o.pts.length; j++) { const x = cross(w.pts[i], w.pts[i + 1], o.pts[j], o.pts[j + 1]); if (x && !(near(w, x[0]) && near(o, x[0]))) res.push(x[0]); } } return res; };
  const level = (w, p) => { const s = onLine(p, w.pts).s, i = Math.max(1, w.st.findIndex(q => q.s >= s - 1e-6)), a = w.st[i - 1], b = w.st[i] || a; return a.z + (b.z - a.z) * (b.s > a.s ? clamp((s - a.s) / (b.s - a.s), 0, 1) : 0); };
  const deep = w => (w.cls === 'foot' ? 0.6 : THICK), layers = [...new Set(ways.map(w => w.layer))].sort((a, b) => a - b);
  ways.forEach(w => { w.over = land.flatMap(o => crossings(w, o).map(p => { under.add(o); return [p, o]; })); });
  // Lines side by side at one level are one deck: the widest one leads, ext is how far the deck reaches to its right and left.
  const line = (w, s) => { const i = Math.max(1, w.st.findIndex(q => q.s >= s - 1e-6)); return i; };
  ways.forEach(w => { w.ext = w.st.map(q => [-Math.max(2, q.w) / 2, Math.max(2, q.w) / 2]); });
  const lead = [], order = ways.slice().sort((a, b) => !!a.rail - !!b.rail || b.width * b.len - a.width * a.len);
  order.forEach(w => {
    if (w.into) return; lead.push(w); w.with = []; if (w.canal) return; let big = Math.max(...w.pw) / 2;
    for (let more = true; more;) {
      more = false;
      order.forEach(v => {
        if (v === w || v.into || v.with || v.canal || v.layer !== w.layer || (w.rail && !v.rail) || (w.arched !== v.arched && v.cls !== 'foot') || !meet(w.box, v.box, big + v.width / 2 + 5)) return;
        const lim = v.rail ? (w.rail ? 2.5 : 0.5) : 4.5, on = v.st.map((q, j) => {
          const o = onLine(q.p, w.pts); if (!o) return null; const a = v.st[Math.max(0, j - 1)].p, b = v.st[Math.min(v.st.length - 1, j + 1)].p, L = dist(a, b) || 1, d = (q.p[1] - o.p[1]) * o.u[0] - (q.p[0] - o.p[0]) * o.u[1], along = Math.abs((q.p[0] - o.p[0]) * o.u[0] + (q.p[1] - o.p[1]) * o.u[1]);
          const e = w.ext[line(w, o.s)], h = Math.max(1.5, q.w) / 2; return Math.abs(((b[0] - a[0]) * o.u[1] - (b[1] - a[1]) * o.u[0]) / L) < 0.3 && along < 2 && Math.max(d - h - e[1], e[0] - d - h) <= lim ? { s: o.s, d, h } : null;
        });
        let a = 0, b = -1; for (let i = 0; i < on.length; i++) { if (!on[i]) continue; let k = i; while (on[k + 1]) k++; if (b < a || v.st[k].s - v.st[i].s > v.st[b].s - v.st[a].s) { a = i; b = k; } i = k; }
        if (b <= a || v.st[b].s - v.st[a].s < Math.max(0.5 * v.len, 1)) return;
        const run = on.slice(a, b + 1).sort((p, q) => p.s - q.s); v.into = w; v.run = [a, b]; w.with.push(v); w.name = w.name || v.name; more = true;
        w.st.forEach((q, i) => { if (q.s < run[0].s - 3 || q.s > run[run.length - 1].s + 3) return; const k = run.findIndex(r => r.s >= q.s), R = k < 0 ? run[run.length - 1] : run[k], P = k > 0 ? run[k - 1] : R, t = R.s > P.s ? (q.s - P.s) / (R.s - P.s) : 0, d = P.d + (R.d - P.d) * t; w.ext[i] = [Math.min(w.ext[i][0], d - R.h), Math.max(w.ext[i][1], d + R.h)]; big = Math.max(big, -w.ext[i][0], w.ext[i][1]); });
      });
    }
  });
  // Covered paths under a deck, above the ground: its lower floor, with room to walk under the deck.
  const FLOOR = 1, ROOM = 3;
  lead.forEach(w => {
    w.floors = w.st.map(() => []); if (w.canal) return;
    land.filter(r => r.covered && r.cls === 'foot' && r.layer >= 1 && r.layer < w.layer && meet(r.box, w.box, 30)).forEach(r => {
      const u = r.pts.map((p, j) => { const o = onLine(p, w.pts), a = r.pts[Math.max(0, j - 1)], b = r.pts[Math.min(r.pts.length - 1, j + 1)], L = dist(a, b) || 1; return { s: o.s, d: (p[1] - o.p[1]) * o.u[0] - (p[0] - o.p[0]) * o.u[1], par: Math.abs(((b[0] - a[0]) * o.u[1] - (b[1] - a[1]) * o.u[0]) / L) < 0.3 }; });
      for (let j = 0; j + 1 < u.length; j++) { const [A, B] = u[j].s < u[j + 1].s ? [u[j], u[j + 1]] : [u[j + 1], u[j]]; if (!A.par || !B.par || B.s - A.s < 1) continue; w.st.forEach((q, i) => { if (q.s < A.s - 3 || q.s > B.s + 3) return; const d = A.d + (B.d - A.d) * clamp((q.s - A.s) / (B.s - A.s), 0, 1), h = r.width / 2; if (d > w.ext[i][0] - 2 && d < w.ext[i][1] + 2) w.floors[i].push([d - h, d + h]); }); }
    });
    w.lower = w.floors.some(f => f.length);
  });
  // The deck in the air: it does not dip between two high points. On a long bridge, over 600 m at a time.
  const arched = w => { const n = w.st.length; for (let from = 0; from < w.len; from += 300) { const I = []; w.st.forEach((q, i) => { if (w.len > 1200 && (q.s < from - 6 || q.s > from + 606)) return; while (I.length > 1) { const a = w.st[I[I.length - 2]], b = w.st[I[I.length - 1]]; if ((b.z - a.z) * (q.s - a.s) <= (q.z - a.z) * (b.s - a.s) + 1e-9) I.pop(); else break; } I.push(i); });
    for (let k = 0; k + 1 < I.length; k++) { const a = w.st[I[k]], b = w.st[I[k + 1]]; for (let i = I[k] + 1; i < I[k + 1]; i++) w.st[i].z = Math.max(w.st[i].z, a.z + (b.z - a.z) * (w.st[i].s - a.s) / (b.s - a.s)); } if (w.len <= 1200 || n < 3) break; } };
  const even = (w, todo) => {
    const own = (v, f) => { for (let i = v.run[0]; i <= v.run[1]; i++) f(v.st[i], i); };
    w.with.forEach(v => own(v, q => { const s = onLine(q.p, w.pts).s, k = line(w, s), a = w.st[k - 1], b = w.st[k]; [a, b].forEach(e => { if (q.z > e.z && Math.abs(e.s - s) < 7) e.z = q.z; }); }));
    const old = w.st.map(q => q.z); arched(w); w.st.forEach((q, i) => { if (q.z > old[i] + 1e-6 || !i || i === w.st.length - 1) todo.push([q.z, w, i]); });
    w.with.forEach(v => own(v, (q, i) => { const z = level(w, q.p); if (z > q.z + 1e-6) { q.z = z; todo.push([z, v, i]); } }));
  };
  layers.forEach(L => {
    const todo = [];
    lead.forEach(w => { if (w.layer === L && w.lower) w.st.forEach((q, i) => { if (!w.floors[i].length) return; const z = q.g + FLOOR + ROOM + deep(w); if (z > q.z) { q.z = z; todo.push([z, w, i]); } }); });
    ways.filter(w => w.layer === L).forEach(w => {
      const need = w.over.map(([p, o]) => [p, ground(p[0], p[1]), o]); ways.forEach(o => { if (o.layer < L) crossings(w, o).forEach(p => need.push([p, level(o, p), o])); });
      need.forEach(([p, z, o]) => { const s = onLine(p, w.pts).s, top = z + CLEAR[o.cls] + deep(w), r = o.width / 2 + 2; let hit = false; w.st.forEach((q, i) => { if (Math.abs(q.s - s) <= r) { hit = true; if (top > q.z) { q.z = top; todo.push([top, w, i]); } } }); if (!hit) w.st.map((q, i) => [Math.abs(q.s - s), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, i]) => { if (top > w.st[i].z) { w.st[i].z = top; todo.push([top, w, i]); } }); });
    });
    ways.forEach(w => w.st.forEach((q, i) => { if (w.layer === L && w.st.length > 2 && !w.risen) todo.push([q.z, w, i]); }));
    spread(todo); for (let k = 0; k < 2; k++) { const more = []; lead.forEach(w => { if (w.layer === L) even(w, more); }); spread(more); } lead.forEach(w => { if (w.layer === L) arched(w); });
  });
  // What stands by itself: the leading lines, and the ends of the others that go on without them.
  const top = w => (w.into ? top(w.into) : w), parts = new Map(), add = (w, p) => { const k = top(w); (parts.get(k) || parts.set(k, []).get(k)).push(p); };
  const bodies = lead.flatMap(w => [w, ...w.with.flatMap(v => [[0, v.run[0]], [v.run[1], v.st.length - 1]].filter(([a, b]) => b > a && v.st[b].s - v.st[a].s > 2).map(([a, b]) => { const st = v.st.slice(a, b + 1).map(q => ({ ...q, s: q.s - v.st[a].s })); return { ...v, st, pts: st.map(q => q.p), len: st[st.length - 1].s, ext: v.ext.slice(a, b + 1), box: box(st.map(q => q.p)), floors: null, lower: false, tail: true }; }))]);
  const ofRoads = [], tagsOf = w => ({ name: w.name || '', bridge: 'yes' }), base = w => ({ holes: [], bridge: true, est: 'bridge', known: !!w.height, tags: tagsOf(w), landmark: '' });
  // The cells between the sections that ok allows, as closed bodies.
  const rows = (w, secs, ok, arch) => { let run = []; const end = () => { if (run.length > 1) { const s = arch ? run : thinned(run); add(w, { tris: sweep(s, arch), ring: outlineOf(s) }); } run = []; }; secs.forEach((q, i) => { if (!run.length) run.push(q); if (i + 1 === secs.length || !ok(q, secs[i + 1])) { end(); return; } run.push(secs[i + 1]); }); };
  bodies.sort((a, b) => !!a.rail - !!b.rail).forEach(w => {
    const t = deep(w), E = edges(w.st.map(q => q.p), 2), H = w.st.map(q => q.z - q.g); w.decks = [];
    const sec = (i, [r, l], z, b, t) => { const p = w.st[i].p, m = [E[i][0][0] - p[0], E[i][0][1] - p[1]], q = d => [p[0] + m[0] * d, p[1] + m[1] * d]; return { l: q(l), r: q(r), c: q((l + r) / 2), z, b, t }; };
    const ok = (A, B) => { const ring = quad([A.l, A.r], [B.l, B.r]), m = mid(ring); if (dist(A.c, B.c) < 0.02 || covered(m)) return false; if (!w.rail) ofRoads.push(ring); else if (ofRoads.some(o => Math.abs(o[0][0] - m[0]) < 60 && Math.abs(o[0][1] - m[1]) < 60 && inside(m, o))) return false; w.decks.push(ring); return true; };
    if (w.arched && Math.max(...H) >= 3) {   // openings of one size over the whole length, cut at its corners
      const bay = w.spans ? w.len / w.spans : BAY(w.width), cuts = [0]; let run = 0; w.st.forEach((q, i) => { if (!i || !(i === w.st.length - 1 || w.pts.includes(q.p))) return; const L = q.s - run, n = Math.max(1, Math.round(L / bay)); if (L < 0.3) return; for (let k = 1; k <= n; k++) cuts.push(run + L * k / n); run = q.s; });
      const secs = cuts.map(s => { const i = line(w, s), a = w.st[i - 1], b = w.st[i], u = clamp((s - a.s) / (b.s - a.s), 0, 1), A = sec(i - 1, w.ext[i - 1], a.z, 0), B = sec(i, w.ext[i], b.z, 0), S = { l: lerp(A.l, B.l, u), r: lerp(A.r, B.r, u), c: lerp(A.c, B.c, u), z: a.z + (b.z - a.z) * u }; S.b = Math.min(...[S.l, S.r, S.c].map(p => ground(p[0], p[1])), S.z - THICK + 0.3) - 0.3; return S; });
      rows(w, secs, ok, true); w.stone = true; return;
    }
    rows(w, w.st.map((q, i) => sec(i, w.ext[i], q.z, q.z - t, t)), ok);
    if (!w.lower) return;
    // The lower floor under the paths; between a path on either side the rooms they lead to, closed up to the deck.
    const span = w.floors.map(f => (f.length ? [Math.min(...f.map(q => q[0])), Math.max(...f.map(q => q[1]))] : null)), room = w.floors.map((f, i) => { if (!f.length) return null; const m = (span[i][0] + span[i][1]) / 2, a = Math.max(...f.filter(q => (q[0] + q[1]) / 2 < m).map(q => q[1])), b = Math.min(...f.filter(q => (q[0] + q[1]) / 2 > m).map(q => q[0])); return b - a > 4 && isFinite(b - a) ? [a, b] : null; });
    const stretch = (list, make) => { let run = []; const end = () => { if (run.length > 1) add(w, make(run)); run = []; }; list.forEach((v, i) => { if (v) run.push(i); else end(); }); end(); };
    stretch(span, I => { const z = Math.max(...I.map(i => w.st[i].g)) + FLOOR, s = thinned(I.map(i => sec(i, span[i], z, z - 0.6, 0.6)), 0.3); return { tris: sweep(s), ring: outlineOf(s) }; });
    stretch(room, I => { const s = thinned(I.map(i => sec(i, room[i], w.st[i].z - t / 2, w.st[i].g - 0.3, 0)), 0.3, 0.3); return { tris: sweep(s), ring: outlineOf(s) }; });
  });
  // The banks of the roads that lead up to them.
  land.filter(r => r.ramped).forEach(r => {
    const sl = ramp(r), E = edges(r.pts, r.width), secs = []; let from = null; const end = () => { if (secs.length > 1) { const s = thinned(secs, 0.02, 0.25); add(from, { tris: sweep(s), ring: outlineOf(s) }); top(from).led = true; } secs.length = 0; };
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const v = [r.pts[i], r.pts[i + 1]].map(p => { const v = lift.get(key(p)); return v && v[1] === r.cls ? v : null; }), [za, zb] = v.map(q => (q ? q[0] : -Infinity)), L = dist(r.pts[i], r.pts[i + 1]); if (L < 0.05) continue; if (za === -Infinity && zb === -Infinity) { end(); continue; }
      const by = (v[0] && (!v[1] || za >= zb) ? v[0] : v[1])[2], S = new Set(Array.from({ length: Math.ceil(L / 5) + 1 }, (_, k) => k / Math.ceil(L / 5))); if (za > -Infinity && zb > -Infinity) S.add(clamp((za - zb + sl * L) / (2 * sl * L), 0, 1));
      if (from && top(from) !== top(by)) end(); from = by;
      [...S].sort((a, b) => a - b).forEach(u => {
        const l = lerp(E[i][0], E[i + 1][0], u), q = lerp(E[i][1], E[i + 1][1], u), c = lerp(r.pts[i], r.pts[i + 1], u), g = [l, q, c].map(p => ground(p[0], p[1])), z = Math.max(za - sl * L * u, zb - sl * L * (1 - u)), up = z >= g[2] + 0.3, last = secs[secs.length - 1];
        if (last && dist(last.c, c) < 0.02) return; if (!up && last && !last.up) secs.length = 0;
        secs.push({ l, r: q, c, z, b: Math.min(...g, z) - 0.3, up }); if (!up && last && last.up) { end(); secs.push({ l, r: q, c, z, b: Math.min(...g, z) - 0.3, up }); }
      });
    }
    if (secs.some(q => q.up)) end();
  });
  // Piers: those of the map, or one about every 25 m (or as far apart as the bridge is high), beside the roads under it.
  const busy = p => land.some(o => under.has(o) && meet([p[0], p[1], p[0], p[1]], o.box, 15) && onLine(p, o.pts).d < o.width / 2 + 1.2);
  const pier = (w, p, u, wide, thin, z) => { const g = ground(p[0], p[1]), n = [-u[1], u[0]], q = (a, b) => [p[0] + u[0] * a + n[0] * b, p[1] + u[1] * a + n[1] * b], ring = ccw([q(-thin, -wide), q(thin, -wide), q(thin, wide), q(-thin, wide)]); if (z - g < 1 || covered(p)) return; add(w, post(ring, Math.min(...ring.map(c => ground(c[0], c[1]))) - 0.3, z + deep(w) / 2, -deep(w) / 2)); w.piers = (w.piers || 0) + 1; };
  const used = new Set();
  bodies.forEach(w => {
    if (w.canal && !w.decks.length) return; if (w.stone) { supports.forEach(s => { if (onLine(s.p, w.pts).d < w.width / 2 + 3) used.add(s); }); return; }
    const mine = supports.filter(s => !s.pylon && !s.ring && onLine(s.p, w.pts).d < w.width / 2 + 3), wide = Math.min(w.width / 2 * 0.7, 4), at = s => { const i = Math.max(1, w.st.findIndex(q => q.s >= s - 1e-6)), a = w.st[i - 1], b = w.st[i], L = dist(a.p, b.p) || 1; return [lerp(a.p, b.p, clamp((s - a.s) / (b.s - a.s || 1), 0, 1)), [(b.p[0] - a.p[0]) / L, (b.p[1] - a.p[1]) / L]]; };
    if (mine.length) { mine.forEach(s => { const o = onLine(s.p, w.pts); if (used.has(s)) return; used.add(s); pier(w, o.p, o.u, wide, 0.75, level(w, s.p) - deep(w)); }); return; }
    if (stayed(w) || supports.some(s => s.ring && onLine(s.p, w.pts).d < w.width / 2 + 3)) return;
    const hi = Math.max(...w.st.map(q => q.z - q.g)); if (hi < 4.5) return; const reach = p => { const s = onLine(p, w.pts).s, i = line(w, s); return w.ext[i]; }; const gap = Math.max(25, hi), n = Math.round(w.len / gap);
    for (let k = 1; k < n; k++) for (const d of [0, 3, -3, 6, -6, 9, -9]) { const [p, u] = at(w.len * k / n + d); if (busy(p)) continue; if (level(w, p) - ground(p[0], p[1]) >= 4 && !(w.lower && w.floors[line(w, onLine(p, w.pts).s)].length)) {   // more than one across a wide deck
        const [r, l] = reach(p), n = Math.max(1, Math.round((l - r) / 14)), half = Math.min(4, 0.35 * (l - r) / n); for (let j = 0; j < n; j++) { const d = r + (l - r) * (j + 0.5) / n; pier(w, [p[0] - u[1] * d, p[1] + u[0] * d], u, half, Math.min(1.5, 0.6 + hi / 60), level(w, p) - deep(w)); }
      } break; }
  });
  // Piers and towers that the map draws as areas. A height below 0 counts down from the deck.
  // An area that starts in the air is a beam between two legs: one drawn much taller than a beam would close the gate of the tower.
  supports.filter(s => s.ring && !s.built && !(s.low > 0 && s.h - s.low > 12)).forEach(s => {
    const w = bodies.map(w => [w, onLine(s.p, w.pts).d]).sort((a, b) => a[1] - b[1])[0]; if (!w || w[1] > 40 || (w[0].arched && w[1] < 3)) return;
    const g = Math.min(...s.ring.map(q => ground(q[0], q[1]))), deck = level(w[0], s.p), z1 = s.h != null ? (s.low < 0 ? deck + s.h : g + s.h) : deck - deep(w[0]), z0 = s.low > 0 ? g + s.low : g; if (z1 - z0 < 0.5) return;
    add(w[0], post(s.ring, z0, z1)); w[0].piers = (w[0].piers || 0) + 1;
  });
  // The main cables of a suspension bridge, from tower to tower and down to its ends. Two for the whole bridge, however many decks it has.
  const nets = new Map();
  bodies.filter(hung).forEach(w => {
    const T = []; supports.filter(s => s.pylon && s.h && onLine(s.p, w.pts).d < w.width / 2 + 25).forEach(s => { const q = onLine(s.p, w.pts), g = s.low < 0 ? level(w, s.p) : Math.min(...w.st.map(x => x.g)), t = T.find(t => Math.abs(t.s - q.s) < 40); if (t) { t.z = Math.max(t.z, g + s.h); t.n++; t.p = [t.p[0] + (s.p[0] - t.p[0]) / t.n, t.p[1] + (s.p[1] - t.p[1]) / t.n]; } else T.push({ s: q.s, p: s.p, z: g + s.h, n: 1 }); });
    const near = [...nets.values()].find(n => n.T.every(t => T.some(q => dist(q.p, t.p) < 60))); if (T.length < 2) return; if (near) near.ways.push(w); else nets.set(w, { T, ways: [w] });
  });
  nets.forEach(({ T, ways: W }) => {
    T.sort((a, b) => a.s - b.s); const a = T[0].p, b = T[T.length - 1].p, L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], S = p => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], D = p => -(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0];
    const between = W.flatMap(w => w.st.filter(q => S(q.p) > 0 && S(q.p) < L).flatMap(q => [D(q.p) - w.width / 2, D(q.p) + w.width / 2])); if (!between.length) return;
    const z = s => { const q = W[0].st.reduce((m, q) => (Math.abs(S(q.p) - s) < Math.abs(S(m.p) - s) ? q : m)); return q.z; }, so = W.flatMap(w => w.st.map(q => S(q.p))), t = T.map(q => [S(q.p), q.z]);
    const s0 = Math.max(Math.min(...so), t[0][0] - 0.45 * L), down = (p, q) => Array.from({ length: 8 }, (_, k) => [p[0] + (q[0] - p[0]) * k / 8, p[1] + (q[1] - p[1]) * k / 8]), pts = t[0][0] - s0 > 1 ? down([s0, z(s0)], t[0]) : [];
    t.forEach(([s, h], i) => { if (i) { const [s0, h0] = t[i - 1], low = z((s0 + s) / 2) + 3; for (let k = 1; k < 24; k++) { const x = k / 24, e = 2 * x - 1, top = x < 0.5 ? h0 : h; pts.push([s0 + (s - s0) * x, low + (top - low) * e * e]); } } pts.push([s, h]); });
    const end = Math.min(Math.max(...so), t[t.length - 1][0] + 0.45 * L), last = t[t.length - 1]; if (end - last[0] > 1) pts.push(...down(last, [end, z(end)]).slice(1), [end, z(end)]);
    [Math.min(...between), Math.max(...between)].forEach(d => {
      const at = (s, e) => [a[0] + u[0] * s - u[1] * (d + e), a[1] + u[1] * s + u[0] * (d + e)], R = pts.filter((q, i) => !i || q[0] - pts[i - 1][0] > 0.05).map(([s, y]) => ({ l: at(s, 0.6), r: at(s, -0.6), c: at(s, 0), z: y + 0.6, b: y - 0.6, t: 1.2 }));
      if (R.length > 1) out.push(...whole([{ tris: sweep(R), ring: outlineOf(R) }], edge, { ...base(W[0]), known: false, cable: true }));
    });
  });
  // One solid for each bridge. Ones that only touch at an end stay two.
  parts.forEach((l, w) => out.push(...whole(l, edge, { ...base(w), ...(w.stone ? { arch: true } : {}), ...(w.led ? { ramp: true } : {}), ...(w.lower ? { lower: true } : {}), ...(w.piers ? { piers: w.piers } : {}) })));
  return out;
}
const turned = tris => (tris.reduce((s, [p, q, r]) => s + p[0] * (q[1] * r[2] - r[1] * q[2]) - p[1] * (q[0] * r[2] - r[0] * q[2]) + p[2] * (q[0] * r[1] - r[0] * q[1]), 0) < 0 ? tris.map(t => t.slice().reverse()) : tris);

// ---------- Long, narrow outlines ----------
// The middle line of an outline that is a band (an aqueduct, a dam): { line, w, len }, or null when it is not one. The ring
// is parted in two sides at the pair of points that makes them run closest together.
function strip(ring) {
  const P = [...ring, ring[0]], per = long(P), N = 2 * Math.round(clamp(per / 2, 40, 200)), at = []; let s = 0, i = 0;
  for (let k = 0; k < N; k++) { const d = per * k / N; while (i + 2 < P.length && s + dist(P[i], P[i + 1]) < d) { s += dist(P[i], P[i + 1]); i++; } at.push(lerp(P[i], P[i + 1], clamp((d - s) / (dist(P[i], P[i + 1]) || 1), 0, 1))); }
  let best = null; for (let k = 0; k < N / 2; k++) { let c = 0; for (let t = 1; t < N / 2; t++) c += dist(at[(k + t) % N], at[(k - t + N) % N]); if (!best || c < best.c) best = { c, k }; }
  const a = [], b = []; for (let t = 0; t <= N / 2; t++) { a.push(at[(best.k + t) % N]); b.push(at[(best.k - t + N) % N]); }
  const mids = a.map(p => { const q = onLine(p, b); return [lerp(p, q.p, 0.5), q.d]; }), w = median(mids.map(m => m[1])); if (!(w > 0.3)) return null;
  let l = mids.filter(m => m[1] > 0.6 * w).map(m => m[0]); if (l.length < 3) return null;
  l = plain(l, Math.max(0.3, 0.12 * w));
  // The corners of the outline bend the last bit of the middle line: it goes straight on instead.
  while (l.length > 2 && dist(l[0], l[1]) < 1.5 * w) l.shift(); while (l.length > 2 && dist(l[l.length - 1], l[l.length - 2]) < 1.5 * w) l.pop();
  // On to the ends of the outline.
  const reach = (p, q) => { const L = dist(q, p) || 1, u = [(p[0] - q[0]) / L, (p[1] - q[1]) / L]; let d = 0; while (d < 3 * w + 3 && inside([p[0] + u[0] * (d + 0.25), p[1] + u[1] * (d + 0.25)], ring)) d += 0.25; return [p[0] + u[0] * d, p[1] + u[1] * d]; };
  l[0] = reach(l[0], l[1]); l[l.length - 1] = reach(l[l.length - 1], l[l.length - 2]);
  const len = long(l), real = size(ring) / len; return len > 4 * real && Math.abs(real - w) < 0.6 * w ? { line: l, w: real, len } : null;
}
// ---------- Aqueducts ----------
const AQUA = /aqueduct|aquädukt|acueducto|acquedotto|aqueduto|aqueduc|akwedukt|akvedukt|su ?kemer|vodovod.*most|акведук/i;
// Is this an aqueduct (or an old viaduct) that stands on arches? Asked of an area.
const isArcade = t => t.bridge === 'aqueduct' || t.historic === 'aqueduct' || t.man_made === 'aqueduct' || (/^(bridge|yes)$/.test(t.building || '') && AQUA.test(t.name || '') && !(t.amenity || t.shop || t.tourism === 'hotel' || t.office))
  || (t.building === 'bridge' && ARCHED({ ...t, structure: t['bridge:structure'] }));
// A row of openings along a band with one level top: the level in the map (ele), else the lowest ground plus the height. An end
// that stands high above the ground goes on until the ground reaches its top, or slopes down to it, as far as free(p) allows.
function arcade(ring, t, ground, { h = null, known = false, est = null, name = '', free = () => true } = {}) {
  const S = strip(ring); if (!S || S.w > 25) return null;
  const den = []; S.line.forEach((p, i) => { if (i) { const n = Math.ceil(dist(p, S.line[i - 1]) / 4); for (let k = 1; k <= n; k++) den.push(lerp(S.line[i - 1], p, k / n)); } else den.push(p); });
  const g = den.map(p => ground(p[0], p[1])), low = Math.min(...g), banks = Math.max(g[0], g[g.length - 1]) + 1, ele = num(t.ele), good = ele != null && ele > low + 2 && ele < low + 80;
  const top = good ? ele : low + (h || (banks > low + 6 ? banks - low : 10)), bay = BAY(S.w), out = [], sure = good || (known && !!h), slopes = [];
  [0, 1].forEach(e => {
    const P = S.line, p = e ? P[P.length - 1] : P[0], q = e ? P[P.length - 2] : P[1], L = dist(p, q) || 1, u = [(p[0] - q[0]) / L, (p[1] - q[1]) / L], H = top - ground(p[0], p[1]), at = d => [p[0] + u[0] * d, p[1] + u[1] * d]; if (H < 2.5) return;
    let room = 0, meets = 0; const far = Math.max(40, 2 * H); for (let d = 2; d <= far && free(at(d)); d += 2) { room = d; if (ground(...at(d)) >= top - 0.5) { meets = d; break; } }
    if (meets) { if (e) P.push(at(meets)); else P.unshift(at(meets)); } else if (room >= 3) slopes.push([p, at(Math.min(room, clamp(H, 3, 15)))]);
  });
  const E = edges(S.line, S.w);
  for (let i = 0; i + 1 < S.line.length; i++) {
    const n = Math.max(1, Math.round(dist(S.line[i], S.line[i + 1]) / bay));
    for (let k = 0; k < n; k++) {
      const [A, B] = [k / n, (k + 1) / n].map(v => [0, 1].map(e => lerp(E[i][e], E[i + 1][e], v))), r = quad(A, B), z0 = Math.min(...r.map(p => ground(p[0], p[1]))), H = top - z0; if (H < 0.4 || size(r) < 0.3) continue;
      const open = H >= 2.6 && dist(lerp(A[0], A[1], 0.5), lerp(B[0], B[1], 0.5)) > 2.5;
      out.push({ outer: r, holes: [], z0, zm: z0, z1: top, height: H, known: sure, est: sure ? null : est || 'type rule', wall: true, work: 'aqueduct', tags: { name: name || t.name || '', historic: 'aqueduct' }, landmark: name || t.name || '', bay: { ends: [lerp(A[0], A[1], 0.5), lerp(B[0], B[1], 0.5)], w: S.w, open }, ...(open ? { lod2: { tris: arch(A, B, H), h: H } } : {}) });
    }
  }
  slopes.forEach(l => {
    const [A, B] = edges(l, S.w), r = quad(A, B), z0 = Math.min(...r.map(p => ground(p[0], p[1]))), H = top - z0, low = Math.max(0.2, ground(...l[1]) - z0 + 0.1); if (!out.length || H < 1) return;
    const tris = sweep([{ l: A[0], r: A[1], c: l[0], z: H, b: 0 }, { l: B[0], r: B[1], c: l[1], z: Math.min(low, H), b: 0 }]).map(t => t.map(q => q.slice(0, 3)));
    out.push({ ...out[0], outer: r, z0, zm: z0, z1: top, height: H, lod2: { tris, h: H }, slope: true, bay: { ends: [l[0], l[1]], w: S.w, open: false, low: Math.min(low, H) / H } });
  });
  return out.length ? out : null;
}

// ---------- Town gates ----------
const isGate = t => /^(city_gate|triumphal_arch)$/.test(t.historic || '') || /^(triumphal_arch|city_gate)$/.test(t.building || '');
// One closed solid of an outline with an arched way through it, or null when its outline is too broken for that. at(p): how
// far a point lies beside the middle of the way, half: half its width.
function through(ring, at, half, crown, rise, h, N) {
  const lines = Array.from({ length: N + 1 }, (_, k) => -half + 2 * half * k / N), E = 1e-7, z = d => crown - rise + rise * Math.sqrt(Math.max(0, 1 - (d / half) ** 2)), R = [];
  const on = new Map(), D = p => (on.has(p) ? on.get(p) : at(p));
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], a = at(p), b = at(q), near = lines.find(l => Math.abs(l - a) < 0.005); if (near != null) on.set(p, near); R.push(p); lines.map(l => [(l - a) / (b - a || E), l]).filter(([t, l]) => t > 0 && t < 1 && Math.abs(l - a) >= 0.005 && Math.abs(l - b) >= 0.005).sort((x, y) => x[0] - y[0]).forEach(([t, l]) => { const x = lerp(p, q, t); on.set(x, l); R.push(x); }); });
  if (lines.some(l => R.filter(p => D(p) === l).length !== 2)) return null;
  const out = M().cap([R], h, true), part = (a, b) => R.filter(p => D(p) >= a - E && D(p) <= b + E), T = (p, v) => [p[0], p[1], v];
  // The underside: the ground left and right of the way, the vault over it.
  [part(-Infinity, -half), part(half, Infinity)].forEach(r => { if (r.length > 2 && size(r) > 0.01) out.push(...M().cap([r], 0, false)); });
  for (let k = 0; k < N; k++) { const r = part(lines[k], lines[k + 1]); if (r.length < 3) return null; M().cap([r], 0, false).forEach(t => out.push(t.map(p => { const src = r.find(q => q[0] === p[0] && q[1] === p[1]); return T(p, z(D(src))); }))); }
  R.forEach((p, i) => {   // the faces outside, and the sides of the way
    const q = R[(i + 1) % R.length], a = D(p), b = D(q), m = (a + b) / 2, way = Math.abs(m) < half - E, zs = d => (way ? [z(d)] : Math.abs(Math.abs(d) - half) < E ? [0, z(d)] : [0]), poly = [...zs(a).slice().reverse().map(v => T(p, v)), ...zs(b).map(v => T(q, v)), T(q, h), T(p, h)];
    for (let k = 1; k + 1 < poly.length; k++) out.push([poly[0], poly[k], poly[k + 1]]);
  });
  [-half, half].forEach(l => { const [p, q] = R.filter(x => D(x) === l), v = z(l), t = [[T(p, 0), T(q, 0), T(q, v)], [T(p, 0), T(q, v), T(p, v)]]; const i = R.indexOf(p), after = R[(i + 1) % R.length], turn = (l < 0) === (D(after) >= l - E && Math.abs(D(after)) <= half + E); out.push(...(turn ? t : t.map(x => x.slice().reverse()))); });
  const fix = F().closedSolid(out) ? out : null; if (fix) return fix;
  const flip = out.slice(0, -4).concat(out.slice(-4).map(t => t.slice().reverse())); return F().closedSolid(flip) ? flip : null;
}
// A block with an arched way through it, along the road that runs through, else across its narrow side.
// → { tris, way }, way: the opening { c, n, a, crown, rise }: its middle, the direction across it, half its width, its height.
function gateway(ring, h, roads) {
  const B = F().obb(ring); if (!B || h < 4) return null; const bb = box(ring); let c = mid(ring), u = B.hl >= B.hw ? B.v : B.u, w = null;
  for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
    const a = r.pts[i], b = r.pts[i + 1], L = dist(a, b); if (L < 0.5 || !meet(box([a, b]), bb)) continue; const n = Math.ceil(L), hit = []; for (let k = 0; k <= n; k++) { const p = lerp(a, b, k / n); if (inside(p, ring)) hit.push(p); }
    if (hit.length > 2 && (w == null || (r.car && r.width > w))) { w = r.width; c = mid(hit); u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; }
  }
  const n = [-u[1], u[0]], ds = ring.map(p => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]), W = Math.max(...ds) - Math.min(...ds); if (W < 4) return null;
  const o = clamp(w || 0.33 * W, Math.min(2.5, 0.4 * W), 0.45 * W), room = Math.min(Math.max(...ds), -Math.min(...ds)); if (room < o / 2 + 0.4) c = [c[0] + n[0] * (Math.max(...ds) + Math.min(...ds)) / 2, c[1] + n[1] * (Math.max(...ds) + Math.min(...ds)) / 2];
  const crown = Math.min(0.62 * h, Math.max(1.9 * o, 3)), rise = Math.min(o / 2, crown * 0.6), far = 4 * (B.hl + B.hw), band = (a, b) => [[-far, a], [far, a], [far, b], [-far, b]].map(([x, y]) => [c[0] + u[0] * x + n[0] * y, c[1] + u[1] * x + n[1] * y]);
  const N = 8, whole = through(ccw(ring), p => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1], o / 2, crown, rise, h, N), way = { c, n, a: o / 2, crown, rise }; if (whole) return { tris: whole, way };
  const tris = []; clip(ring, [band(-o / 2, o / 2)], 2).forEach(r => tris.push(...block([r], 0, h)));
  for (let k = 0; k < N; k++) { const a = -o / 2 + o * k / N, b = a + o / N, x = (a + b) / o, z = crown - rise + rise * Math.sqrt(1 - x * x); clip(ring, [band(a, b)], 0).forEach(r => tris.push(...block([r], z, h))); }
  return tris.length && F().closedSolid(tris) ? { tris, way } : null;
}
// The gates of a place: buildings of the kind (or with a gate's point in them) get their opening; an outline without a building
// tag stands as a gate; a point on a town wall becomes one in the wall. Gives the solids that are added.
function gates(list, buildings, walls, roads, ground) {
  const ways = roads.filter(r => !r.tunnel && !r.bridge && !r.area), out = [], open = b => { if (b.lod2 || b.gate || b.up) return; const t = gateway(b.outer, b.z1 - b.zm, ways); if (t) { b.lod2 = { tris: t.tris, h: b.z1 - b.zm }; b.gate = true; b.way = t.way; } };
  buildings.forEach(b => { if (isGate({ ...b.whole, ...b.tags }) && !b.part && !b.ruin && !(b.holes || []).length) open(b); });
  const stand = (ring, h, known, name) => { const gs = ring.map(q => ground(q[0], q[1])), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2, t = gateway(ring, h, ways); out.push({ outer: ccw(ring), holes: [], z0, zm, z1: zm + h, height: h, known, est: known ? null : 'type rule', wall: true, work: 'gate', tags: { name, historic: 'city_gate' }, landmark: name, ...(t ? { lod2: { tris: t.tris, h }, way: t.way } : {}) }); };
  list.filter(g => g.ring).forEach(g => { if (size(g.ring) > 8 && size(g.ring) < 3000 && !buildings.some(b => inside(mid(g.ring), b.outer))) stand(g.ring, g.h || clamp(0.9 * Math.sqrt(size(g.ring)), 7, 14), !!g.h, g.name); });
  list.filter(g => !g.ring).forEach(g => {
    const b = buildings.find(b => !b.ruin && inside(g.p, b.outer) && size(b.outer) < 1500); if (b) { open(b); return; }
    if (out.some(o => inside(g.p, o.outer) || dist(mid(o.outer), g.p) < 12) || buildings.some(b => b.gate && dist(mid(b.outer), g.p) < 25)) return;
    const w = walls.map(w => [w, onLine(g.p, w.pts)]).filter(q => q[1] && q[1].d < 8).sort((a, b) => a[1].d - b[1].d)[0]; if (!w) return; const { u, p } = w[1], n = [-u[1], u[0]], k = Math.min(8, w[0].w) / 2 + 1.2;
    stand([[-5, -k], [5, -k], [5, k], [-5, k]].map(([a, c]) => [p[0] + u[0] * a + n[0] * c, p[1] + u[1] * a + n[1] * c]), g.h || w[0].h + 2, !!g.h, g.name);
  });
  return out;
}

// ---------- Thin dams ----------
// A concrete dam under 30 m thick on ground that is too coarse for it (over 10 m): a wall up to 4 m over the lake. Better
// ground shows a dam itself, and so do wide banks of earth. The height in the map counts from the rock below, so it is not used.
function dams(list, water, ground, res) {
  if (!(res > 10)) return [];
  return list.flatMap(d => {
    const S = strip(d.ring); if (!S || S.w >= 30 || S.len < 20) return [];
    const lakes = water.filter(w => w.outer.some(p => onLine(p, S.line).d < S.w / 2 + 25) || S.line.some(p => onLine(p, [...w.outer, w.outer[0]]).d < S.w / 2 + 25) || inside(S.line[S.line.length >> 1], w.outer)).map(w => { const zs = w.outer.filter(p => onLine(p, S.line).d < 1500).map(p => ground(p[0], p[1])); return zs.length ? median(zs) : null; }).filter(z => z != null); if (!lakes.length) return [];
    const top = Math.max(...lakes) + 4, out = [], w = clamp(S.w, 4, 10), pts = []; S.line.forEach((p, i) => { if (i) { const n = Math.ceil(dist(p, S.line[i - 1]) / 12); for (let k = 1; k <= n; k++) pts.push(lerp(S.line[i - 1], p, k / n)); } else pts.push(p); });
    const E = edges(pts, w);
    for (let i = 0; i + 1 < pts.length; i++) { const r = quad(E[i], E[i + 1]), z0 = Math.min(...r.map(p => ground(p[0], p[1]))); if (top - z0 < 1 || size(r) < 1) continue; out.push({ outer: r, holes: [], z0, z1: top, height: top - z0, known: false, est: 'dam rule', wall: true, work: 'dam', tags: { name: d.name, waterway: 'dam' }, landmark: d.name }); }
    return out;
  });
}

// ---------- Towers of known kinds ----------
// A round body from its profile [[radius, height], …] around a point.
function lathe(p, prof, n = 14) {
  const out = [], at = (r, z, i) => [p[0] + r * Math.cos(i % n / n * 2 * Math.PI), p[1] + r * Math.sin(i % n / n * 2 * Math.PI), z], [r0, z0] = prof[0], [r1, z1] = prof[prof.length - 1];
  for (let i = 0; i < n; i++) {
    out.push([[p[0], p[1], z0], at(r0, z0, i + 1), at(r0, z0, i)]); if (r1 > 0) out.push([[p[0], p[1], z1], at(r1, z1, i), at(r1, z1, i + 1)]);
    for (let k = 0; k + 1 < prof.length; k++) { const [ra, za] = prof[k], [rb, zb] = prof[k + 1]; out.push([at(ra, za, i), at(ra, za, i + 1), rb > 0 ? at(rb, zb, i + 1) : [p[0], p[1], zb]]); if (rb > 0) out.push([at(ra, za, i), at(rb, zb, i + 1), at(rb, zb, i)]); }
  }
  return out;
}
const UPRIGHT = {
  lighthouse: (h, r) => [[r, 0], [0.7 * r, 0.78 * h], [r, 0.78 * h + 0.1], [r, 0.82 * h], [0.55 * r, 0.82 * h + 0.1], [0.55 * r, 0.93 * h], [0, h]],
  'water tower': (h, r) => [[0.35 * r, 0], [0.35 * r, 0.62 * h], [r, 0.74 * h], [r, 0.95 * h], [0, h]],
  chimney: (h, r) => [[r, 0], [0.7 * r, h]], windmill: (h, r) => [[r, 0], [0.7 * r, 0.78 * h], [0.8 * r, 0.79 * h], [0, h]],
  'cooling tower': (h, r) => [[r, 0], [0.72 * r, 0.45 * h], [0.62 * r, 0.75 * h], [0.68 * r, h]], 'wind turbine': (h, r) => [[r, 0], [0.55 * r, h - 4], [1.1 * r, h - 3.9], [1.1 * r, h]],
  silo: (h, r) => [[r, 0], [r, 0.9 * h], [0, h]], tank: (h, r) => [[r, 0], [r, h]]
};
const KIND = { lighthouse: 'lighthouse', water_tower: 'water tower', chimney: 'chimney', windmill: 'windmill', cooling_tower: 'cooling tower', silo: 'silo', storage_tank: 'tank', gasometer: 'tank', wind_turbine: 'wind turbine' };
const USUAL_R = { lighthouse: 3, 'water tower': 6, chimney: 1.3, windmill: 4, 'cooling tower': 30, 'wind turbine': 2, silo: 3, tank: 5 };
// What a thing of these kinds is, from its tags, or null.
const kindOf = t => KIND[t.man_made] || (t.building && KIND[t.building]) || (t['generator:source'] === 'wind' ? 'wind turbine' : null);
// Points and outlines without a building tag, as solids; buildings of a kind get its shape. A lighthouse on a larger outline
// is its house, kept low, with the tower on it.
function towers(list, buildings, ground) {
  const out = [], shaped = (k, p, h, r) => lathe(p, UPRIGHT[k](h, r));
  buildings.forEach(b => {
    const k = kindOf(b.tags || {}), a = size(b.outer), h = b.z1 - b.zm; if (!k || b.lod2 || b.up || b.zr != null || b.ruin || (b.holes || []).length || a < 3 || !/lighthouse|water tower|windmill|cooling/.test(k)) return;
    const B = F().obb(b.outer); if (!B) return; const round = B.hw / B.hl > 0.75, r = Math.min(B.hw, Math.sqrt(a / Math.PI)); let tris;
    if (k === 'lighthouse' && (a > 80 || !round) && h > 9) { const p = inside(mid(b.outer), b.outer) ? mid(b.outer) : B.c; if (!inside(p, b.outer)) return; tris = [...block([b.outer, ...b.holes], 0, 4), ...shaped(k, p, h, clamp(r * 0.6, 1.5, 3.5))]; }
    else if (round) tris = shaped(k, B.c, h, r); else return;
    if (F().closedSolid(tris)) { b.lod2 = { tris, h }; b.kind = k; }
  });
  const taken = [];
  list.slice().sort((a, b) => !a.ring - !b.ring).forEach(q => {
    const k = q.kind, p = q.ring ? mid(q.ring) : q.p; if (taken.some(o => dist(o, p) < 8) || buildings.some(b => inside(p, b.outer) && (b.kind === k || kindOf(b.tags || {}) === k || q.ring))) return; taken.push(p);
    const a = q.ring ? size(q.ring) : 0, r = q.r || (a ? Math.sqrt(a / Math.PI) : USUAL_R[k]), h = q.h || F().kindHeight({ man_made: Object.keys(KIND).find(m => KIND[m] === k) }, Math.PI * r * r * (a || q.r ? 1 : 0)) || 10, on = !q.h && buildings.find(b => inside(p, b.outer)), H = on && h < on.z1 - on.zm + 6 ? on.z1 - on.zm + 6 : h;
    const tris = shaped(k, p, H, r), ring = [...Array(14)].map((_, i) => [p[0] + r * Math.cos(i / 14 * 2 * Math.PI), p[1] + r * Math.sin(i / 14 * 2 * Math.PI)]), gs = ring.map(c => ground(c[0], c[1])), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2;
    out.push({ outer: ring, holes: [], z0, zm, z1: zm + H, height: H, known: !!q.h, est: q.h ? null : 'type rule', wall: true, spire: k, lod2: { tris, h: H }, tags: { name: q.name, man_made: k.replace(' ', '_') }, landmark: q.name || '' });
  });
  return out;
}

// ---------- Open roofs ----------
// building=roof (a market hall, a petrol station, a canopy) is a thin roof on posts and open below. The largest first, up to max triangles.
function canopies(buildings, max = 15000) {
  let left = max;
  buildings.filter(b => (b.tags || {}).building === 'roof' && !b.lod2 && !b.up && !b.part && b.zr == null && !num(b.tags.min_height) && size(b.outer) >= 15 && b.z1 - b.zm >= 2.2).sort((a, b) => size(b.outer) - size(a.outer)).forEach(b => {
    const h = b.z1 - b.zm, r = plain([...b.outer, b.outer[0]], 0.5).slice(0, -1), t = clamp(0.06 * Math.sqrt(size(b.outer)), 0.3, 0.8), c = mid(b.outer), posts = []; if (r.length < 3) return;
    r.forEach((p, i) => { const q = r[(i + 1) % r.length], n = Math.max(1, Math.round(dist(p, q) / 7)); for (let k = 0; k < n; k++) { const x = lerp(p, q, k / n), L = dist(x, c) || 1, y = lerp(x, c, Math.min(0.4, 0.6 / L)); if (posts.length < 60 && inside(y, b.outer) && !b.holes.some(o => inside(y, o)) && posts.every(o => dist(o, y) > 2)) posts.push(y); } });
    const tris = block([b.outer, ...b.holes], h - t, h); posts.forEach(([x, y]) => { const e = 0.15; tris.push(...block([[[x - e, y - e], [x + e, y - e], [x + e, y + e], [x - e, y + e]]], 0, h - t + 0.05)); });
    if (tris.length > left || posts.length < 2 || !F().closedSolid(tris)) return; left -= tris.length; b.lod2 = { tris, h }; b.open = true;
  });
}

// ---------- The walls of old sites ----------
// The remains of walls inside an archaeological site, a fort or a ruined castle: bands 0.6 m thick that follow the ground, 2 m
// high (a retaining wall 1.5 m) unless the map says more. The longest first, at most max triangles; not where a ruin's
// own wall stands already. lines gets all of them, flat those that are not raised.
function siteWalls(walls, ruins, ground, max = 40000) {
  const rings = ruins.map(r => ({ r: [...r, r[0]], b: box(r) })), out = [], lines = [], flat = []; let left = max, more = 0;
  const list = walls.map(w => ({ ...w, pts: plain(w.pts.filter((p, i) => !i || dist(p, w.pts[i - 1]) > 0.05), 0.15) })).filter(w => w.pts.length > 1).map(w => ({ ...w, len: long(w.pts) })).filter(w => w.len >= 1).sort((a, b) => b.len - a.len);
  list.forEach(w => {
    const bb = box(w.pts), near = rings.filter(o => meet(bb, o.b, 1)), n = Math.max(3, Math.ceil(w.len / 3)); let on = 0;
    if (near.length) { let s = 0, i = 0; for (let k = 0; k <= n; k++) { const d = w.len * k / n; while (i + 2 < w.pts.length && s + dist(w.pts[i], w.pts[i + 1]) < d) { s += dist(w.pts[i], w.pts[i + 1]); i++; } const p = lerp(w.pts[i], w.pts[i + 1], clamp((d - s) / dist(w.pts[i], w.pts[i + 1]), 0, 1)); if (near.some(o => onLine(p, o.r).d < 1)) on++; } if (on > 0.6 * (n + 1)) return; }
    lines.push({ pts: w.pts, name: w.name || '' });
    const pts = []; w.pts.forEach((p, i) => { if (i) { const k = Math.max(1, Math.ceil(dist(p, w.pts[i - 1]) / 8)); for (let j = 1; j <= k; j++) pts.push(lerp(w.pts[i - 1], p, j / k)); } else pts.push(p); });
    const cost = 8 * (pts.length - 1) + 4; if (cost > left) { more++; flat.push({ pts: w.pts, name: w.name || '' }); return; }
    const h = w.h || (w.retaining ? 1.5 : 2), E = edges(pts, w.w || 0.6), g = pts.map(p => ground(p[0], p[1])), z0 = Math.min(...E.flat().map(p => ground(p[0], p[1]))), top = i => g[i] - z0 + h, H = Math.max(...g) - z0 + h, tris = [], P = (i, e, up) => [...E[i][e], up ? top(i) : 0];
    for (let i = 0; i + 1 < pts.length; i++) { const f = (a, b, c, d) => tris.push([a, b, c], [a, c, d]), j = i + 1; f(P(i, 1, 0), P(j, 1, 0), P(j, 1, 1), P(i, 1, 1)); f(P(j, 0, 0), P(i, 0, 0), P(i, 0, 1), P(j, 0, 1)); f(P(i, 1, 1), P(j, 1, 1), P(j, 0, 1), P(i, 0, 1)); f(P(i, 0, 0), P(j, 0, 0), P(j, 1, 0), P(i, 1, 0)); }
    const z = pts.length - 1; tris.push([P(0, 0, 0), P(0, 1, 0), P(0, 1, 1)], [P(0, 0, 0), P(0, 1, 1), P(0, 0, 1)], [P(z, 1, 0), P(z, 0, 0), P(z, 0, 1)], [P(z, 1, 0), P(z, 0, 1), P(z, 1, 1)]);
    const outer = ccw([...E.map(e => e[1]), ...E.map(e => e[0]).reverse()]); if (size(outer) < 0.3) return; left -= cost;
    out.push({ outer, holes: [], z0, zm: z0, z1: z0 + H, height: h, known: !!w.h, est: w.h ? null : 'site wall rule', wall: true, site: true, lod2: { tris: turned(tris), h: H }, tags: { name: w.name || '', historic: 'wall' }, landmark: '' });
  });
  return { solids: out, lines, flat, more };
}

// ---------- The roof of a stadium ----------
// The ring of stands with six steps and a roof over them on posts, when it is chosen on the card. solid: the same without the
// gap and the posts, for the 3D print. Null when the outline has no field in it.
function stadium(outer, holes, h) {
  const field = holes.reduce((m, r) => (!m || size(r) > size(m) ? r : m), null); if (!field || size(field) < 1500) return null;
  const P = [...outer, outer[0]], deep = Math.min(...field.map(p => onLine(p, P).d)); if (deep < 8) return null;
  const C = CL(), grow = d => { if (d <= 0) return [field.slice()]; const o = new C.ClipperOffset(4), q = new C.Paths(); o.AddPath(path(ccw(field)), C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(q, d * K); return q.map(back); };
  const cw = r => (signed(r) > 0 ? r.slice().reverse() : r), out = ccw(outer), t = 2, gap = clamp(0.2 * h, 3, 6), stand = Math.max(4, h - t - gap), N = 6, ring = (d, a, b) => { const q = grow(d); return q.length === 1 ? block([out, cw(q[0])], a, b) : []; }, seats = [], S = 0.92 * deep;
  for (let k = 0; k < N; k++) { const r = ring(S * k / N, stand * k / N, stand * (k + 1) / N); if (!r.length) return null; seats.push(...r); }
  const roof = ring(0.12 * deep, h - t, h), posts = [], per = long(P), n = 32; if (!roof.length) return null;
  let s = 0, i = 0; for (let k = 0; k < n; k++) { const d = per * k / n; while (i + 2 < P.length && s + dist(P[i], P[i + 1]) < d) { s += dist(P[i], P[i + 1]); i++; } const e = dist(P[i], P[i + 1]) || 1, p = lerp(P[i], P[i + 1], clamp((d - s) / e, 0, 1)), u = [(P[i + 1][0] - P[i][0]) / e, (P[i + 1][1] - P[i][1]) / e], sg = signed(outer) > 0 ? 1 : -1, c = [p[0] - u[1] * sg * 1.1, p[1] + u[0] * sg * 1.1]; if (inside(c, outer)) posts.push(...block([[[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]].map(([x, y]) => [c[0] + x, c[1] + y])], stand - 0.1, h - t + 0.1)); }
  const tris = [...seats, ...roof, ...posts]; if (!F().closedSolid(tris)) return null;
  return { tris, h, solid: [...seats, ...ring(S * (N - 1) / N, stand - 0.1, h - t + 0.1), ...roof] };
}

window.ATStructures = { bridges, trim, strip, arch, arcade, isArcade, isGate, gateway, gates, dams, lathe, kindOf, towers, canopies, siteWalls, stadium, onLine };
})();
