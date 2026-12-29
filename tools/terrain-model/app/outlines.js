// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: outlines of the analysis and of the land cover, the edges of the line drawing, and where a point lies in a
// file, from the parts of the model alone, so that they can also be worked out beside the page (jobs.js). The list of parts
// is in ../app.js.
import { cutPolys } from './area.js';

// Local metres → the coordinates of a file: UTM ({ lat, lng, zone, south }), or as they are.
export function placer(u) {
  if (!u) return (x, y, z) => [x, y, z]; const Lc = ATUtm.local({ lat: u.lat, lng: u.lng });
  return (x, y, z) => { const ll = Lc.ll(x, y), p = ATUtm.toUtm(ll.lat, ll.lng, u.zone, u.south); return [p.e, p.n, z]; };
}
export const riseOutlines = (m, levels) => (m.sea ? levels.map(l => ({ ...l, polys: cutPolys(ATTerrain.plateRegions(m.T0, 0.5, Float32Array.from(ATTerrain.inundate(m.T0, m.sea, l.rise)))) })) : []);
// The flood bands and the catchments.
export function groundOutlines(m) {
  const T = m.T0, N = T.z.length, A = m.A, neg = new Float32Array(N);
  for (let k = 0; k < N; k++) neg[k] = m.sea && m.sea[k] ? -1e5 : -A.hand[k];
  const flood = [1, 2, 5].map(L => ({ level: L, polys: cutPolys(ATTerrain.plateRegions(T, -L, neg)) }));
  const basins = A.basins.map(b => { const ind = new Float32Array(N); for (let k = 0; k < N; k++) ind[k] = A.basin[k] === b.id ? 1 : 0; return { ...b, polys: cutPolys(ATTerrain.plateRegions(T, 0.5, ind)) }; });
  return { flood, basins };
}
const MS = half => 2 * half;
export const coverOutlines = m => ATCover.vectorize(m.lc, { minArea: Math.max(150, MS(m.half) * MS(m.half) / 1e5) }).map(c => ({ ...c, polys: cutPolys(c.polys) })).filter(c => c.polys.length);
export const classOutlines = (r, half, labels) => ATCover.regions(r, [1, 2, 3, 4, 5], { minArea: Math.max(200, MS(half) * MS(half) / 5e4) }).map(g => ({ ...g, polys: cutPolys(g.polys), name: labels[g.id - 1] })).filter(g => g.polys.length);

// The edges of a mesh of single triangles where two faces meet at more than an angle (degrees), and its open edges: the
// same lines in the same order as THREE.EdgesGeometry gives, with numbers for the points in place of texts, which a city
// has millions of. → Float32Array of line ends. soft: takes the edges that bend less (the facets of a tower or a dome), as
// both ends and the normals of the two faces: one of them is the outline of the shape from some side (outlineOf).
export function creases(pos, angle, soft = null) {
  const least = Math.cos(Math.PI / 180 * angle), n = pos.length / 3, id = new Uint32Array(n), pts = new Map(), edge = new Map(), out = [], N = [0, 0, 0], h = [0, 0, 0];
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos[3 * i] * 1e4)},${Math.round(pos[3 * i + 1] * 1e4)},${Math.round(pos[3 * i + 2] * 1e4)}`; let v = pts.get(k); if (v === undefined) pts.set(k, v = pts.size); id[i] = v; }
  const add = (a, b) => { for (const k of [a, b]) out.push(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]); };
  for (let i = 0; i < n; i += 3) {
    h[0] = id[i]; h[1] = id[i + 1]; h[2] = id[i + 2]; if (h[0] === h[1] || h[1] === h[2] || h[2] === h[0]) continue;
    const a = 3 * i, b = a + 3, c = a + 6, ux = pos[c] - pos[b], uy = pos[c + 1] - pos[b + 1], uz = pos[c + 2] - pos[b + 2], vx = pos[a] - pos[b], vy = pos[a + 1] - pos[b + 1], vz = pos[a + 2] - pos[b + 2];
    N[0] = uy * vz - uz * vy; N[1] = uz * vx - ux * vz; N[2] = ux * vy - uy * vx; const l = N[0] * N[0] + N[1] * N[1] + N[2] * N[2], s = l > 0 ? 1 / Math.sqrt(l) : 0; N[0] *= s; N[1] *= s; N[2] *= s;
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3, there = h[j] * 67108864 + h[k], back = h[k] * 67108864 + h[j], e = edge.get(back);
      if (e) { if (N[0] * e[2] + N[1] * e[3] + N[2] * e[4] <= least) add(i + j, i + k); else if (soft && N[0] * e[2] + N[1] * e[3] + N[2] * e[4] < 0.9998) { for (const v of [i + j, i + k]) soft.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); soft.push(N[0], N[1], N[2], e[2], e[3], e[4]); } edge.set(back, null); }
      else if (!edge.has(there)) edge.set(there, [i + j, i + k, N[0], N[1], N[2]]);
    }
  }
  edge.forEach(e => { if (e) add(e[0], e[1]); });
  return Float32Array.from(out);
}
// Of the edges in soft (creases) the ones that are the outline of their shape: one face is turned to the eye, the other
// away. eye: the place it looks from, or the way to it when all lines of sight are parallel. → line ends.
export function outlineOf(soft, eye, parallel = false) {
  const out = []; for (let i = 0; i < soft.length; i += 12) {
    const x = parallel ? eye[0] : eye[0] - soft[i], y = parallel ? eye[1] : eye[1] - soft[i + 1], z = parallel ? eye[2] : eye[2] - soft[i + 2];
    if ((soft[i + 6] * x + soft[i + 7] * y + soft[i + 8] * z > 0) !== (soft[i + 9] * x + soft[i + 10] * y + soft[i + 11] * z > 0)) for (let k = 0; k < 6; k++) out.push(soft[i + k]);
  }
  return Float32Array.from(out);
}
// The line where a building meets the ground: its outline (rings) laid on the ground, a little above it.
export function groundLines(T, rings, vx, zRef) {
  const P = [], st = Math.max(1, T.step), at = (x, y) => (ATTerrain.at(T, x, y) - zRef) * vx + 0.06;
  rings.forEach(r => r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / st)); let x = p[0], y = p[1], z = at(x, y);
    for (let k = 1; k <= n; k++) { const u = p[0] + (q[0] - p[0]) * k / n, v = p[1] + (q[1] - p[1]) * k / n, w = at(u, v); P.push(x, y, z, u, v, w); x = u; y = v; z = w; }
  }));
  return Float32Array.from(P);
}
