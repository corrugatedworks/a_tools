// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the area that is built when it is not a plain square: a circle, a polygon or a rectangle. The data is loaded
// for the square around it, then everything in the model is cut to its outline. The list of parts is in ../app.js.
// A shape is { t: 'circle', r }, { t: 'rect', w, h } or { t: 'poly', p: [[x, y], …] }, in metres around the site.
// A circle is at most MAX metres across, like the square; a polygon or a rectangle may be wider (ATools.MAX_DRAWN is half of
// it), but none may hold more than BIG square metres: such a shape is shown with its area and is not built.
export const MIN = 50, MAX = 5000, BIG = 25e6;
export const tooBig = a => !!a && m2(a) >= BIG + 5000;   // from 25.01 km², as the page writes it
export const capped = a => (a && a.t === 'circle' && a.r > MAX / 2 ? { ...a, r: MAX / 2 } : a);
export const ringOf = a => !a ? null : a.t === 'circle' ? Array.from({ length: 96 }, (_, i) => [a.r * Math.cos(i * Math.PI / 48), a.r * Math.sin(i * Math.PI / 48)])
  : a.t === 'rect' ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * a.w / 2, y * a.h / 2]) : a.p;
const range = (p, k) => { const v = p.map(q => q[k]); return [Math.min(...v), Math.max(...v)]; };
export const boundsOf = p => [...range(p, 0), ...range(p, 1)];   // west, east, south, north
export const extentOf = a => { if (a.t === 'circle') return [2 * a.r, 2 * a.r]; if (a.t === 'rect') return [a.w, a.h]; const [w, e, s, n] = boundsOf(a.p); return [e - w, n - s]; };
export const m2 = a => (a.t === 'circle' ? Math.PI * a.r * a.r : a.t === 'rect' ? a.w * a.h : Math.abs(ATTerrain.signedArea(a.p)));
export const dist = v => (v >= 1000 ? +(v / 1000).toFixed(2) + ' km' : Math.round(v) + ' m'), sized = v => (v < 9950 ? Math.round(v).toLocaleString('en-US') + ' m²' : v < 1e6 ? (v / 1e4).toFixed(1) + ' ha' : (v / 1e6).toFixed(2) + ' km²');
export const areaText = a => (a.t === 'circle' ? 'Circle, ' + dist(2 * a.r) : a.t === 'rect' ? `${Math.round(a.w)} × ${Math.round(a.h)} m` : 'Polygon, ' + sized(m2(a)));
// The shape in a link and in a project file.
export const encode = a => (!a ? '' : a.t === 'circle' ? 'c' + Math.round(a.r) : a.t === 'rect' ? `r${Math.round(a.w)}x${Math.round(a.h)}` : 'p' + a.p.map(q => q.map(Math.round).join(',')).join(';'));
export function decode(s) {
  let m, a = null;
  if ((m = /^c(\d+)$/.exec(s))) a = { t: 'circle', r: +m[1] };
  else if ((m = /^r(\d+)x(\d+)$/.exec(s))) a = { t: 'rect', w: +m[1], h: +m[2] };
  else if (/^p-?\d+,-?\d+(;-?\d+,-?\d+){2,199}$/.test(s || '')) a = { t: 'poly', p: s.slice(1).split(';').map(q => q.split(',').map(Number)) };
  a = capped(a); return a && !problem(a) ? a : null;
}
const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
export function crosses(p) {
  const n = p.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue; const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n]; if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) return true; }
  return false;
}
// What is wrong with a shape, as a title and a sentence; null when it can be built.
export function problem(a) {
  const [w, h] = extentOf(a), most = a.t === 'circle' ? MAX : 2 * ATools.MAX_DRAWN;
  if (Math.max(w, h) > most + 1) return ['That area is too large.', `It can be at most ${most / 1000} km across.`];
  if (Math.min(w, h) < MIN - 1) return ['That area is too small.', 'It has to be at least 50 m across.'];
  if (a.t === 'poly' && crosses(a.p)) return ['The sides cross each other.', 'Undo the last corner and go around the area once.'];
  return null;
}

// ---------- The outline of the model that is being built or shown ----------
export let CUT = null;   // its corners, anticlockwise, in metres around the site; null for a square
// The box around the model: west, east, south, north, and its two sides.
export const extents = half => (CUT ? boundsOf(CUT) : [-half, half, -half, half]), spans = half => { const [w, e, s, n] = extents(half); return [e - w, n - s]; };
let box = null, boxes = null;
const G = 64;   // the outline's sides in a grid of boxes, so that a point is only tested against the sides near it
export function setCut(a, half) {
  const full = !a || (a.t === 'rect' && a.w >= 2 * half - 0.5 && a.h >= 2 * half - 0.5); CUT = null; box = boxes = null; masks = new Map(); if (full) return;
  CUT = ringOf(a).map(q => q.map(v => Math.round(Math.max(-half, Math.min(half, v)) * 1000) / 1000)); if (ATTerrain.signedArea(CUT) < 0) CUT.reverse();
  const [w, e, s, n] = boundsOf(CUT); box = { w, e, s, n, sx: (e - w) / G, sy: (n - s) / G }; boxes = Array.from({ length: G * G }, () => []);
  CUT.forEach((p, i) => { const q = CUT[(i + 1) % CUT.length]; near(Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]), c => c.push(i)); });
}
const cl = v => Math.max(0, Math.min(G - 1, v));
function near(x0, x1, y0, y1, fn) {
  const a = cl(Math.floor((x0 - box.w) / box.sx - 1e-6)), b = cl(Math.floor((x1 - box.w) / box.sx + 1e-6)), c = cl(Math.floor((y0 - box.s) / box.sy - 1e-6)), d = cl(Math.floor((y1 - box.s) / box.sy + 1e-6));
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) fn(boxes[j * G + i]);
}
export const inCut = (x, y) => !CUT || (x >= box.w && x <= box.e && y >= box.s && y <= box.n && ATTerrain.inside([x, y], CUT));
// Where a line from a to b meets the outline, as shares of its length in order.
function meets(a, b) {
  const seen = new Set(), t = [], dx = b[0] - a[0], dy = b[1] - a[1];
  if (Math.max(a[0], b[0]) < box.w || Math.min(a[0], b[0]) > box.e || Math.max(a[1], b[1]) < box.s || Math.min(a[1], b[1]) > box.n) return t;
  near(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), c => c.forEach(i => {
    if (seen.has(i)) return; seen.add(i); const p = CUT[i], q = CUT[(i + 1) % CUT.length], ex = q[0] - p[0], ey = q[1] - p[1], D = dx * ey - dy * ex; if (Math.abs(D) < 1e-12) return;
    const u = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / D, v = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / D; if (u > 1e-9 && u < 1 - 1e-9 && v >= -1e-9 && v <= 1 + 1e-9) t.push(u); }));
  return t.sort((m, k) => m - k).filter((u, i, r) => !i || u - r[i - 1] > 1e-9);
}
export const wholeIn = r => !CUT || (r.every(p => inCut(p[0], p[1])) && r.every((p, i) => !meets(p, r[(i + 1) % r.length]).length));
// Line pieces inside the outline.
export function cutLine(pts, closed = false) {
  if (!CUT) return [pts];
  const src = closed ? [...pts, pts[0]] : pts, out = []; let cur = null, whole = true;
  for (let i = 0; i + 1 < src.length; i++) {
    const a = src[i], b = src[i + 1], at = u => (u === 0 ? a : u === 1 ? b : a.map((v, k) => v + u * (b[k] - v))), s = [0, ...meets(a, b), 1];
    for (let k = 0; k + 1 < s.length; k++) { const m = at((s[k] + s[k + 1]) / 2); if (inCut(m[0], m[1])) { if (!cur) out.push(cur = [at(s[k])]); cur.push(at(s[k + 1])); } else { cur = null; whole = false; } }
  }
  if (whole) return [pts];
  if (closed && out.length > 1 && cur && out[0][0] === src[0]) { out[0] = [...cur, ...out[0].slice(1)]; out.pop(); }   // the piece over the first point
  return out;
}
const S = 1000, toC = r => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) })), fromC = p => p.map(q => [q.X / S, q.Y / S]);
// A polygon with holes cut by another outline, as the pieces inside it; outlines anticlockwise, holes clockwise.
export function cutBy(b, ring) {
  const c = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree(), T = ClipperLib.PolyType, F = ClipperLib.PolyFillType;
  c.AddPaths([b.outer, ...(b.holes || [])].map(toC), T.ptSubject, true); c.AddPath(toC(ring), T.ptClip, true);
  c.Execute(ClipperLib.ClipType.ctIntersection, tree, F.pftEvenOdd, F.pftNonZero);
  const turn = (r, ccw) => (ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse(), res = [];
  const walk = nodes => nodes.forEach(n => { if (n.IsHole()) return; res.push({ ...b, outer: turn(fromC(n.Contour()), true), holes: n.Childs().map(h => turn(fromC(h.Contour()), false)) }); n.Childs().forEach(h => walk(h.Childs())); });
  walk(tree.Childs());
  return res;
}
export const cutPoly = pg => (!CUT || (wholeIn(pg.outer) && (pg.holes || []).every(wholeIn)) ? [pg] : cutBy(pg, CUT));
export const cutPolys = list => (CUT ? list.flatMap(cutPoly) : list);
// Contour lines of the ground, inside the outline.
// Kept for the last ground and interval: every repaint asks for the same ones.
let lines = { T: null, step: 0, cut: null, L: null };
export function contours(T, step) {
  if (lines.T !== T || lines.step !== step || lines.cut !== CUT) lines = { T, step, cut: CUT, L: contourLines(T, step) };
  return lines.L;
}
function contourLines(T, step) {
  const L = ATTerrain.contours(T, step); if (!CUT) return L;
  return L.flatMap(l => { const p = cutLine(l.pts, l.closed); return p.length === 1 && p[0] === l.pts ? [l] : p.filter(q => q.length > 1).map(pts => ({ ...l, pts, closed: false })); });
}
// Which points of a grid over the whole square lie inside the outline (1) or not (0); null when the model is a square.
// nodes(n, half): points on the edges too, first row in the south. cells(n, half): the middles of n × n cells, first row
// in the north.
let masks = new Map();
function grid(key, n, xy) {
  if (!CUT) return null; if (masks.has(key)) return masks.get(key);
  const m = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    const y = xy(0, j)[1], xs = []; CUT.forEach((p, i) => { const q = CUT[(i + 1) % CUT.length]; if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }); if (!xs.length) continue;
    xs.sort((u, v) => u - v); for (let i = 0; i < n; i++) { const x = xy(i, j)[0]; let k = 0; while (k < xs.length && xs[k] <= x) k++; if (k & 1) m[j * n + i] = 1; }
  }
  masks.set(key, m); return m;
}
export const nodes = (n, half) => grid('n' + n, n, (i, j) => [-half + 2 * half * i / (n - 1), -half + 2 * half * j / (n - 1)]);
export const cells = (n, half) => grid('c' + n, n, (i, j) => [-half + 2 * half * (i + 0.5) / n, half - 2 * half * (j + 0.5) / n]);
export const many = (n, mask) => (mask ? mask.reduce((a, v) => a + v, 0) : n);
// The lowest and highest ground of the area, with the points just outside its edge, set on a grid of heights.
export function lowHigh(T, half) {
  const m = nodes(T.n, half); if (!m) return T; const n = T.n; let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (m[k] || (i && m[k - 1]) || (i < n - 1 && m[k + 1]) || (j && m[k - n]) || (j < n - 1 && m[k + n])) { const z = T.z[k]; if (z < lo) lo = z; if (z > hi) hi = z; } }
  if (hi >= lo) { T.min = lo; T.max = hi; } return T;
}

// A triangle mesh { pos, idx } cut to the outline. Neighbours share the points on their common edge, so the cut mesh has no
// gaps; rim holds the edges along the outline, in its direction, as pairs of point numbers.
export function cutMesh({ pos, idx }) {
  const n = pos.length / 3, ins = new Uint8Array(n), P = Array.from(pos), I = [], cutTri = [], touched = new Uint8Array(n);
  for (let k = 0; k < n; k++) ins[k] = inCut(pos[3 * k], pos[3 * k + 1]) ? 1 : 0;
  const B = new Float64Array(CUT.length * 4); CUT.forEach((p, i) => { const q = CUT[(i + 1) % CUT.length]; B.set([Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])], 4 * i); });
  const hits = (x0, x1, y0, y1) => { let h = false; if (x1 < box.w || x0 > box.e || y1 < box.s || y0 > box.n) return false; near(x0, x1, y0, y1, c => { if (!h) for (const i of c) if (B[4 * i] <= x1 && B[4 * i + 1] >= x0 && B[4 * i + 2] <= y1 && B[4 * i + 3] >= y0) { h = true; break; } }); return h; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], xa = pos[3 * a], xb = pos[3 * b], xc = pos[3 * c], ya = pos[3 * a + 1], yb = pos[3 * b + 1], yc = pos[3 * c + 1], e = 2e-3;
    if (hits(Math.min(xa, xb, xc) - e, Math.max(xa, xb, xc) + e, Math.min(ya, yb, yc) - e, Math.max(ya, yb, yc) + e)) { cutTri.push(a, b, c); touched[a] = touched[b] = touched[c] = 1; } else if (ins[a] && ins[b] && ins[c]) I.push(a, b, c);
  }
  // Cut points on the edges of the mesh, each made once; corners of the outline, each made once.
  const onEdge = new Map(), corner = new Map(), add = (x, y, z) => { P.push(x, y, z); return P.length / 3 - 1; };
  const edgePts = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * n + hi; let r = onEdge.get(key); if (r) return r;
    const A = [pos[3 * lo], pos[3 * lo + 1], pos[3 * lo + 2]], C = [pos[3 * hi], pos[3 * hi + 1], pos[3 * hi + 2]], len = Math.hypot(A[0] - C[0], A[1] - C[1]);
    r = meets(A, C).filter(u => u * len > 3e-3 && (1 - u) * len > 3e-3).map(u => add(...A.map((v, k) => v + u * (C[k] - v)))); onEdge.set(key, r); return r; };
  const E = new Map(), ek = (a, b) => a * 67108864 + b, cap = window.earcut;
  for (let t = 0; t < cutTri.length; t += 3) {
    const a = cutTri[t], b = cutTri[t + 1], c = cutTri[t + 2], q = k => [pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]], A = q(a), D = q(b), C = q(c), det = (D[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (D[1] - A[1]); if (Math.abs(det) < 1e-9) continue;
    const zAt = (x, y) => { const u = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / det, v = ((D[0] - A[0]) * (y - A[1]) - (x - A[0]) * (D[1] - A[1])) / det; return A[2] + u * (D[2] - A[2]) + v * (C[2] - A[2]); };
    const cand = [a, b, c, ...edgePts(a, b), ...edgePts(b, c), ...edgePts(c, a)];
    const at = ([x, y]) => { let best = -1, d = 5e-3; for (const k of cand) { const h = Math.hypot(P[3 * k] - x, P[3 * k + 1] - y); if (h < d) { d = h; best = k; } } if (best >= 0) return best;
      const key = Math.round(x * 500) + ',' + Math.round(y * 500); if (!corner.has(key)) corner.set(key, add(x, y, zAt(x, y))); return corner.get(key); };
    for (const pc of cutBy({ outer: det > 0 ? [A, D, C] : [A, C, D], holes: [] }, CUT)) {
      const ids = pc.outer.map(at).filter((k, i, r) => k !== r[(i + 1) % r.length]); if (ids.length < 3) continue;
      // Cut points of the triangle's own sides that the cutting left out, because they lie on a straight side.
      const full = []; ids.forEach((k, i) => { const m = ids[(i + 1) % ids.length], X = [P[3 * k], P[3 * k + 1]], Y = [P[3 * m], P[3 * m + 1]], L = Math.hypot(Y[0] - X[0], Y[1] - X[1]) || 1; full.push(k);
        cand.filter(j => !ids.includes(j)).map(j => { const vx = P[3 * j] - X[0], vy = P[3 * j + 1] - X[1], s = (vx * (Y[0] - X[0]) + vy * (Y[1] - X[1])) / L; return [s, Math.abs(vx * (Y[1] - X[1]) - vy * (Y[0] - X[0])) / L, j]; }).filter(([s, d]) => s > 1e-3 && s < L - 1e-3 && d < 2e-3).sort((g, h) => g[0] - h[0]).forEach(g => full.push(g[2])); });
      const tri = cap(full.flatMap(k => [P[3 * k], P[3 * k + 1]])); if (!tri.length) continue;
      for (let i = 0; i < tri.length; i += 3) { const [u, v, w] = [full[tri[i]], full[tri[i + 1]], full[tri[i + 2]]], s = (P[3 * v] - P[3 * u]) * (P[3 * w + 1] - P[3 * u + 1]) - (P[3 * w] - P[3 * u]) * (P[3 * v + 1] - P[3 * u + 1]); if (s > 0) I.push(u, v, w); else I.push(u, w, v); }
      full.forEach((k, i) => { const m = full[(i + 1) % full.length], back = ek(m, k); if (E.has(back)) E.delete(back); else E.set(ek(k, m), [k, m]); });
    }
  }
  for (let t = 0; t < I.length && E.size; t += 3) { if (I[t] >= n || !(touched[I[t]] || touched[I[t + 1]] || touched[I[t + 2]])) continue; for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3]; if (a < n && b < n && touched[a] && touched[b]) E.delete(ek(b, a)); } }
  // Only the points that are used, numbered again.
  const no = new Int32Array(P.length / 3).fill(-1), Q = []; for (let i = 0; i < I.length; i++) { const k = I[i]; if (no[k] < 0) { no[k] = Q.length / 3; Q.push(P[3 * k], P[3 * k + 1], P[3 * k + 2]); } I[i] = no[k]; }
  return { pos: pos.constructor.from(Q), idx: Uint32Array.from(I), rim: [...E.values()].map(e => e.map(k => no[k])).filter(([a, b]) => a >= 0 && b >= 0) };
}
