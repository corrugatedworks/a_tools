// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools parcels: a real plot outline (from a file, the map, or the shared site) and what zoning leaves of it.
// The parcel is shared by every tool (ATools.getParcel / setParcel: { name, rings: [[[lat, lng]]] }).
// ATParcel.local(parcel, o) → the first closed ring in local metres around o, counter-clockwise, open (no repeat).
// ATParcel.edges(poly) → [{ i, a, b, len, nx, ny, mid, bearing }] with the outward normal of each edge.
// ATParcel.setbacks(poly, front, { front, side, rear }) → a setback per edge: the front edge (the street) takes the
//   front setback, the edges facing away from it (normal within 45° of the opposite) the rear one, the rest the side.
// ATParcel.buildable(poly, setbacks, { cell }) → { regions: [{ outer, holes }], area, field } where every point is at
//   least its edge's setback from that edge (works for concave plots too: a distance field traced at 0).
// ATParcel.inset(B, area) → regions inside B, shrunk evenly until their area is at most `area` (site coverage).
// Needs ATTerrain (isolines, plateRegions, signedArea).
(function () {
const rad = Math.PI / 180;
const area = r => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

function local(parcel, o) {
  if (!parcel || !parcel.rings || !parcel.rings.length) return null;
  const kx = ATUtm.mpd(o.lat)[0], ky = ATUtm.mpd(o.lat)[1];
  const rings = parcel.rings.map(r => r.map(([la, lo]) => [(lo - o.lng) * kx, (la - o.lat) * ky])).map(r => {
    const a = r[0], b = r[r.length - 1]; return r.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05 ? r.slice(0, -1) : r;
  }).filter(r => r.length >= 3);
  if (!rings.length) return null;
  let poly = rings.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
  if (area(poly) < 0) poly = poly.slice().reverse();
  // Drop points closer than 5 cm to the previous one (doubled vertices in exports).
  poly = poly.filter((p, i) => { const q = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  return poly;
}
// Centroid of a polygon, and the parcel's middle as lat, lng (to make it the site).
function centroid(r) { let a = 0, x = 0, y = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }); return a ? [x / (3 * a), y / (3 * a)] : r[0]; }
function middle(parcel) {
  const r = parcel.rings[0], o = { lat: r[0][0], lng: r[0][1] }, c = centroid(local(parcel, o));
  return { lat: o.lat + c[1] / ATUtm.mpd(o.lat)[1], lng: o.lng + c[0] / ATUtm.mpd(o.lat)[0] };
}
function edges(poly) {
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    // Counter-clockwise ring: the outward normal points to the right of the direction of travel.
    return { i, a, b, len, nx: dy / len, ny: -dx / len, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bearing: (Math.atan2(dy / len, -dx / len) / rad + 360) % 360 };
  });
}
// The edge most likely on the street when nothing else is known: the longest.
const longest = poly => edges(poly).reduce((m, e) => e.len > m.len ? e : m).i;
function setbacks(poly, front, s) {
  const E = edges(poly), F = E[front] || E[0];
  return E.map(e => e.i === F.i ? s.front : (e.nx * F.nx + e.ny * F.ny) < -Math.SQRT1_2 ? s.rear : s.side);
}
// Distance from p to the segment a–b.
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function inside(p, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function buildable(poly, sb, { cell = 0 } = {}) {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const half = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 2;
  const step = cell || Math.max(0.15, half / 120), n = Math.min(401, Math.ceil(2 * half / step) + 1), st = 2 * half / (n - 1);
  const z = new Float32Array(n * n), P = poly.map(p => [p[0] - cx, p[1] - cy]), E = P.map((a, i) => [a, P[(i + 1) % P.length], sb[i] || 0]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = [-half + i * st, -half + j * st];
    if (!inside(p, P)) { z[j * n + i] = -1 - E.reduce((m, [a, b]) => Math.min(m, segDist(p, a, b)), Infinity); continue; }
    let m = Infinity; for (const [a, b, s] of E) { const d = segDist(p, a, b) - s; if (d < m) m = d; }
    z[j * n + i] = m;
  }
  const T = { n, step: st, half, z, min: Math.min(...z) };
  return { ...regions(T, 0, cx, cy), field: { T, cx, cy } };
}
// Douglas–Peucker on a closed ring: the traced outlines have a point per grid cell; straight runs become one edge.
function simplify(r, tol) {
  if (r.length < 5) return r;
  const keep = new Uint8Array(r.length), far = (i0, i1) => { let m = -1, k = -1; for (let i = i0 + 1; i < i1; i++) { const d = segDist(r[i], r[i0], r[i1 % r.length]); if (d > m) { m = d; k = i; } } return [m, k]; };
  const rec = (i0, i1) => { const [m, k] = far(i0, i1); if (m > tol) { keep[k] = 1; rec(i0, k); rec(k, i1); } };
  let o = 0; r.forEach((p, i) => { if (Math.hypot(p[0] - r[0][0], p[1] - r[0][1]) > Math.hypot(r[o][0] - r[0][0], r[o][1] - r[0][1])) o = i; });
  keep[0] = keep[o] = 1; rec(0, o); rec(o, r.length);
  const out = r.filter((_, i) => keep[i]); return out.length >= 3 ? out : r;
}
function regions(T, level, cx, cy) {
  const tol = T.step * 0.35, mv = r => simplify(r, tol).map(p => [p[0] + cx, p[1] + cy]);
  const rs = ATTerrain.plateRegions(T, level).map(g => ({ outer: mv(g.outer), holes: (g.holes || []).map(mv) }));
  const a = rs.reduce((s, g) => s + Math.abs(area(g.outer)) - g.holes.reduce((t, h) => t + Math.abs(area(h)), 0), 0);
  return { regions: rs, area: a };
}
// Shrink the buildable regions evenly (a further inset t) until their area is at most `target`.
function inset(B, target) {
  if (B.area <= target + 1e-6) return { regions: B.regions, area: B.area, t: 0 };
  const { T, cx, cy } = B.field; let lo = 0, hi = Math.max(...T.z), best = null;
  for (let k = 0; k < 18; k++) { const t = (lo + hi) / 2, R = regions(T, t, cx, cy); if (R.area > target) lo = t; else { hi = t; best = { ...R, t }; } }
  return best || { regions: [], area: 0, t: hi };
}
const api = { local, centroid, middle, edges, longest, setbacks, buildable, inset, area, inside };
if (typeof window !== 'undefined') window.ATParcel = api;
})();
