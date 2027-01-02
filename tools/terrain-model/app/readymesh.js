// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the shape of a ready-made 3D model (ready.js): reads a .glb file, sets it on the ground, finds its outline and
// the place where it fits the buildings of the map. Nothing here touches the page: it runs beside it (jobs.js). The list of
// parts is in ../app.js.
//
// The models of 3dmr.eu are in metres, with Y up, the north at -Z and the ground at height 0. Here x is east, y north, z up.

const TYPE = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, MOST = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const fail = why => Object.assign(new Error('glb'), { why });
const times = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[4 * c + r] = a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]; return o; };
const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function matrixOf(n) {
  if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], [p, q, r] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, p, q, r, 1];
}
// Every part of the scene with triangles, and where it stands.
function each(J, fn) {
  const roots = J.scenes ? (J.scenes[J.scene || 0] || {}).nodes || [] : (J.nodes || []).map((_, i) => i); let left = 20000;
  const walk = (i, m) => { const n = (J.nodes || [])[i]; if (!n || left-- < 0) return; const w = times(m, matrixOf(n)); if (n.mesh != null) (J.meshes[n.mesh].primitives || []).forEach(p => { if (p.mode == null || p.mode === 4) fn(p, w); }); (n.children || []).forEach(k => walk(k, w)); };
  roots.forEach(i => walk(i, ONE));
}
// The head of a .glb: how many triangles it has and how large it is, from its first bytes. null: more bytes are needed.
export function glbHead(u8) {
  if (u8.length < 20) return null; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) throw fail('This model is not in a format that can be read.');
  const len = dv.getUint32(12, true); if (len > 8e6) throw fail('This model is not in a format that can be read.'); if (u8.length < 20 + len) return null;
  const J = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + len))), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let tris = 0;
  each(J, (p, m) => {
    const a = J.accessors[p.attributes.POSITION], k = a.normalized && MOST[a.componentType] ? 1 / MOST[a.componentType] : 1; tris += Math.floor((p.indices != null ? J.accessors[p.indices].count : a.count) / 3); if (!a.min || !a.max) return;
    for (let c = 0; c < 8; c++) { const x = (c & 1 ? a.max : a.min)[0] * k, y = (c & 2 ? a.max : a.min)[1] * k, z = (c & 4 ? a.max : a.min)[2] * k, q = [m[0] * x + m[4] * y + m[8] * z + m[12], -(m[2] * x + m[6] * y + m[10] * z + m[14]), m[1] * x + m[5] * y + m[9] * z + m[13]]; q.forEach((v, i) => { if (v < lo[i]) lo[i] = v; if (v > hi[i]) hi[i] = v; }); }
  });
  const packed = (J.extensionsRequired || []).filter(e => !/^KHR_(materials|texture|mesh_quantization|lights)|^EXT_texture/.test(e));
  return { tris, lo, hi, end: 20 + len, J, packed: packed.length > 0 };
}
// The triangles of a .glb: nine numbers each, x east, y north, z up.
export function readGlb(buf) {
  const u8 = new Uint8Array(buf), H = glbHead(u8); if (!H) throw fail('The file of this model is not complete.'); if (H.packed) throw fail('This model is packed in a way that cannot be read here.');
  const { J } = H, dv = new DataView(buf), bin = H.end + 8; if (u8.length < bin || u8.length < bin + dv.getUint32(H.end, true)) throw fail('The file of this model is not complete.');
  const cache = new Map(), list = i => {   // the numbers of an accessor, one after the other
    if (cache.has(i)) return cache.get(i); const a = J.accessors[i], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], A = TYPE[a.componentType], v = J.bufferViews[a.bufferView]; if (!v || !A || !n || a.sparse) throw fail('This model is not in a format that can be read.');
    const o = bin + (v.byteOffset || 0) + (a.byteOffset || 0), s = v.byteStride || n * A.BYTES_PER_ELEMENT, k = a.normalized && MOST[a.componentType] ? 1 / MOST[a.componentType] : 1, out = n === 1 ? new Uint32Array(a.count) : new Float64Array(a.count * n);
    const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    for (let r = 0; r < a.count; r++) for (let c = 0; c < n; c++) out[r * n + c] = dv[get](o + r * s + c * A.BYTES_PER_ELEMENT, true) * k;
    cache.set(i, out); return out;
  };
  const P = new Float32Array(H.tris * 9); let q = 0;
  each(J, (p, m) => {
    const V = list(p.attributes.POSITION), ix = p.indices != null ? list(p.indices) : null, n = Math.floor((ix ? ix.length : V.length / 3) / 3), turned = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]) < 0;   // a mirrored part has its faces inside out
    for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) { const k = 3 * t + (turned ? 2 - c : c), i = 3 * (ix ? ix[k] : k), x = V[i], y = V[i + 1], z = V[i + 2]; P[q++] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[q++] = -(m[2] * x + m[6] * y + m[10] * z + m[14]); P[q++] = m[1] * x + m[5] * y + m[9] * z + m[13]; }
  });
  return clean(P.subarray(0, q));
}
// Without triangles that have no area or no numbers.
function clean(P) {
  let q = 0; for (let i = 0; i < P.length; i += 9) {
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2], a = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); if (!(a > 1e-9) || !Number.isFinite(a)) continue;
    if (q !== i) P.copyWithin(q, i, i + 9); q += 9;
  } return P.slice(0, q);
}
// How far a model has to be moved up to stand on the ground. Height 0 is the ground, and what lies under it is a cellar or a
// foundation. A model that hangs in the air, or that has its middle at height 0, stands on its lowest point.
export const lifted = (lo, hi) => (lo > 0.3 || -lo > 0.4 * (hi - lo) ? -lo : 0);

// ---------- The outline ----------
const S = 1000, area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
// The outline of everything over the ground: [{ outer, holes }], the largest first. Flat things on the ground, such as paving,
// do not count, and a yard that is open to the sky stays open.
export function outlineOf(P, top) {
  const C = ClipperLib, NZ = C.PolyFillType.pftNonZero, over = Math.min(1, 0.1 * top), T = [];
  for (let i = 0; i < P.length; i += 9) {
    if (Math.max(P[i + 2], P[i + 5], P[i + 8]) < over) continue; const a = (P[i + 3] - P[i]) * (P[i + 7] - P[i + 1]) - (P[i + 4] - P[i + 1]) * (P[i + 6] - P[i]); if (Math.abs(a) < 2e-4) continue;
    const q = [0, 3, 6].map(k => ({ X: Math.round(P[i + k] * S), Y: Math.round(P[i + k + 1] * S) })); T.push([a > 0 ? q : q.reverse(), Math.floor(P[i] / 4) * 4096 + Math.floor(P[i + 1] / 4)]);
  }
  // Neighbours first, in small heaps, then the heaps together: many times faster than all at once.
  T.sort((a, b) => a[1] - b[1]); let heaps = []; const join = l => { const c = new C.Clipper(), out = []; c.AddPaths(l, C.PolyType.ptSubject, true); c.Execute(C.ClipType.ctUnion, out, NZ, NZ); return C.Clipper.CleanPolygons(out, 8).filter(r => r.length > 2); };
  for (let i = 0; i < T.length; i += 60) heaps.push(join(T.slice(i, i + 60).map(t => t[0]))); while (heaps.length > 1) { const n = []; for (let i = 0; i < heaps.length; i += 4) n.push(join(heaps.slice(i, i + 4).flat())); heaps = n; } if (!heaps.length) return [];
  // Gaps under 20 cm close, and slivers go.
  const off = (l, d) => { const o = new C.ClipperOffset(2, 20), out = []; o.AddPaths(l, C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(out, d); return out; }, tree = new C.PolyTree(), c = new C.Clipper(), res = [];
  c.AddPaths(C.Clipper.CleanPolygons(off(off(heaps[0], 100), -100), 40).filter(r => r.length > 2), C.PolyType.ptSubject, true); c.Execute(C.ClipType.ctUnion, tree, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd);
  const R = (n, ccw) => { const r = n.Contour().map(p => [p.X / S, p.Y / S]); return area(r) > 0 === ccw ? r : r.reverse(); }, walk = l => l.forEach(n => { if (n.IsHole()) return; const outer = R(n, true); if (area(outer) >= 0.5) res.push({ outer, holes: n.Childs().map(h => R(h, false)).filter(h => -area(h) >= 2) }); n.Childs().forEach(h => walk(h.Childs())); });
  walk(tree.Childs()); return res.sort((a, b) => area(b.outer) - area(a.outer));
}

// ---------- Where it fits ----------
// Fills rings (even-odd) into a grid: at(i, j) for every cell whose middle is inside.
function fill(rings, x0, y0, c, nx, ny, at) {
  for (let j = 0; j < ny; j++) {
    const y = y0 + (j + 0.5) * c, xs = []; for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (a[1] > y !== b[1] > y) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
    xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - x0) / c - 0.5)); i < nx && x0 + (i + 0.5) * c < xs[k + 1]; i++) at(i, j);
  }
}
// The ground that the pieces of a building cover together (they lie over each other where the map draws its parts), in m².
function covers(g) {
  const one = p => Math.abs(area(p.outer)) - (p.holes || []).reduce((s, h) => s + Math.abs(area(h)), 0); if (g.length < 2) return g.length ? one(g[0]) : 0;
  const C = ClipperLib, c = new C.Clipper(), out = [], P = (r, ccw) => { const q = r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) })); return area(r) > 0 === ccw ? q : q.reverse(); };
  g.forEach(p => c.AddPaths([P(p.outer, true), ...(p.holes || []).map(h => P(h, false))], C.PolyType.ptSubject, true)); c.Execute(C.ClipType.ctUnion, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero); return Math.abs(out.reduce((s, r) => s + C.Clipper.Area(r), 0)) / S / S;
}
const FAR = 25;   // the most a model is moved, in metres
// Many models stand some metres beside the building that they show. F: the outline of the model; around: the buildings of the
// map near it, each a list of its pieces [{ outer, holes }], in metres from the point of the model. → { move: [x, y], fit }: how
// far to move it so that it covers those buildings best, and how well it does then (0 to 1). It is moved only when it fits
// clearly better there. (Turned: placeOf, below.)
export function fitTo(F, around) {
  const none = { move: [0, 0], fit: 0 }; if (!F.length || !around.length) return none; const all = F.flatMap(f => f.outer), X = all.map(p => p[0]), Y = all.map(p => p[1]), box = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], far = Math.min(FAR, 0.6 * Math.max(box[2] - box[0], box[3] - box[1]));
  const c = Math.max(0.4, Math.max(box[2] - box[0], box[3] - box[1]) / 160), m = Math.ceil(far / c), x0 = box[0] - m * c, y0 = box[1] - m * c, nx = Math.ceil((box[2] - box[0]) / c) + 2 * m, ny = Math.ceil((box[3] - box[1]) / c) + 2 * m;
  const L = new Uint16Array(nx * ny), size = [0]; around.slice(0, 60000).forEach((g, k) => { g.forEach(p => fill([p.outer, ...(p.holes || [])], x0, y0, c, nx, ny, (i, j) => { L[j * nx + i] = k + 1; })); size.push(covers(g) / c / c); });
  const cells = [], on = new Uint8Array(nx * ny); F.forEach(f => fill([f.outer, ...f.holes], x0, y0, c, nx, ny, (i, j) => { on[j * nx + i] = 1; })); on.forEach((v, q) => { if (v) cells.push(q); }); if (!cells.length) return none;
  const hits = new Float64Array(size.length), score = (dx, dy, step) => { hits.fill(0); const d = dy * nx + dx; let n = 0; for (let k = 0; k < cells.length; k += step) { hits[L[cells[k] + d]]++; n++; } let both = 0, whole = 0; for (let k = 1; k < hits.length; k++) { if (!hits[k]) continue; const h = hits[k] * step; if (h < size[k] / 3) continue; both += h; whole += Math.max(size[k], h); } return both / (cells.length + whole - both || 1); };
  const cost = (dx, dy) => 0.06 * Math.hypot(dx, dy) / (m || 1), here = score(0, 0, 1); let best = [here, 0, 0];
  const s0 = Math.max(1, Math.round(m / 12)), thin = Math.max(1, Math.floor(cells.length / 4000)); let tops = [[here, 0, 0]];
  for (let j = -m; j <= m; j += s0) for (let i = -m; i <= m; i += s0) if (Math.hypot(i, j) <= m) tops.push([score(i, j, thin) - cost(i, j), i, j]);
  tops.sort((a, b) => b[0] - a[0]); tops = tops.slice(0, 4); let b = [-1, 0, 0]; tops.forEach(([, i, j]) => { for (let q = -s0; q <= s0; q++) for (let p = -s0; p <= s0; p++) if (Math.hypot(i + p, j + q) <= m) { const v = score(i + p, j + q, 1) - cost(i + p, j + q); if (v > b[0]) b = [v, i + p, j + q]; } });
  const there = score(b[1], b[2], 1); if (there >= 0.55 && there - here >= 0.08 && Math.hypot(b[1], b[2]) * c >= 0.8) best = [there, b[1], b[2]];
  return { move: [best[1] * c, best[2] * c], fit: best[0] };
}

// The same, also for a model of one part of a large building, such as a statue on its base, which fits no building as a whole:
// then the part that it covers best counts, if it does so well.
function onPlace(F, around) {
  const whole = fitTo(F, around); if (whole.fit >= 0.55) return whole; const a = covers(F), l = around.filter(g => g.length > 1).flat().filter(p => { const v = covers([p]); return v > 0.4 * a && v < 2.5 * a; });
  const best = l.slice(0, 40).map(p => fitTo(F, [[p]])).reduce((x, y) => (y.fit > x.fit ? y : x), { fit: 0 }); return best.fit >= 0.7 ? best : whole;
}

// ---------- Turned onto its building ----------
// Some models lie turned in their file, or far from their building. placeOf compares the outline, turned all the way round,
// with the buildings at the point of the model (never one farther off: the map may not have its building at all): the ground that both cover, with and without the yards, and the directions
// of the walls. How the author laid the model goes first: it is turned only when it fits clearly better then. A model is never
// made larger or smaller. Its size may differ a little from the map, so the comparison allows for that.
// → { x, y, a: its middle goes x to the east and y to the north, and it is turned by a degrees to the left around it, fit (0 to
// 1), round: it was turned, and another way fits nearly as well, doubt: another direction fits a little better, size: how much of its own size the
// building of the map has, when that is far off and the outline is otherwise the same }
const NEAR = 12, TURN = 0.12, SAME = 0.05, EVEN = 0.02, SURE = 0.7, RAD = Math.PI / 180, WIDE = 15;   // metres from the point to a building; how much better a turn has to be; nearly as good as; as good as; a good fit; degrees that count as one direction
const around180 = d => ((d % 360) + 540) % 360 - 180, boxOf = l => { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of l) for (const [x, y] of p.outer) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; return b; };
export const middleOf = F => { const b = boxOf(F); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
// The place of a point of the model. mid: its middle in the file
export const putter = (mid, { x, y, a }) => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return (px, py) => [mid[0] + x + c * (px - mid[0]) - s * (py - mid[1]), mid[1] + y + s * (px - mid[0]) + c * (py - mid[1])]; };
// The pieces as a picture of about 90 cells: the cells they cover, their size in m² and the middle of the covered ground.
function picture(l, yards) {
  const b = boxOf(l), c = Math.max(b[2] - b[0], b[3] - b[1], 1) / 90, nx = Math.ceil((b[2] - b[0]) / c) || 1, ny = Math.ceil((b[3] - b[1]) / c) || 1, G = new Uint8Array(nx * ny), pts = []; let sx = 0, sy = 0;
  for (const p of l) fill(yards ? [p.outer, ...(p.holes || [])] : [p.outer], b[0], b[1], c, nx, ny, (i, j) => { G[j * nx + i] = 1; });
  G.forEach((v, q) => { if (v) { const x = b[0] + (q % nx + 0.5) * c, y = b[1] + (Math.floor(q / nx) + 0.5) * c; pts.push([x, y]); sx += x; sy += y; } }); const n = pts.length || 1, step = Math.max(1, n / 1000), few = []; for (let i = 0; i < pts.length; i += step) few.push(pts[Math.floor(i)]);
  return { x0: b[0], y0: b[1], c, nx, ny, G, area: pts.length * c * c, mid: [sx / n, sy / n], few };
}
// How long the walls are in each direction, 0 to 179 degrees, a little blurred.
function wallsOf(l) {
  const h = new Float64Array(180); for (const p of l) p.outer.forEach((a, i) => { const b = p.outer[(i + 1) % p.outer.length], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy), t = Math.round(Math.atan2(dy, dx) / RAD) + 360; for (let k = -8; k <= 8; k++) h[(t + k) % 180] += n * Math.exp(-k * k / 18); });
  const n = Math.hypot(...h) || 1; return h.map(v => v / n);
}
// The ground that both cover, of the ground that one of them covers. a in radians, s: the size
function shared(P, mid, T, a, x, y, s) {
  const c = Math.cos(a) * s, d = Math.sin(a) * s; let n = 0; for (const p of P.few) { const u = p[0] - mid[0], v = p[1] - mid[1], i = Math.floor((x + c * u - d * v - T.x0) / T.c), j = Math.floor((y + d * u + c * v - T.y0) / T.c); if (i >= 0 && j >= 0 && i < T.nx && j < T.ny && T.G[j * T.nx + i]) n++; }
  const both = n * P.area * s * s / (P.few.length || 1); return both / (P.area * s * s + T.area - both || 1);
}
function away(g) {   // metres from 0, 0
  let d = Infinity; for (const p of g) { let odd = false; p.outer.forEach((a, i) => { const b = p.outer[(i + 1) % p.outer.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(a[0] + t * dx, a[1] + t * dy)); if (a[1] > 0 !== b[1] > 0 && a[0] - a[1] / dy * dx > 0) odd = !odd; }); if (odd) return 0; } return d;
}
// Every direction in which the outline fits one of the buildings, the best first: [{ at: points, fit, a, x, y (where its middle goes), s, g }]
export function waysOf(F, around) {
  const open = picture(F, true), full = picture(F, false), mid = middleOf(F), b = boxOf(F), long = Math.max(b[2] - b[0], b[3] - b[1]), walls = wallsOf(F), ways = [];
  around.forEach((g, n) => {
    if (away(g) > NEAR) return; const T = picture(g, false); if (T.area < 0.4 * full.area || T.area > 2.5 * full.area) return; const O = picture(g, true), W = wallsOf(g), s0 = Math.min(1.3, Math.max(0.77, Math.sqrt(T.area / full.area)));
    const same = a => { const k = ((Math.round(a / RAD) % 180) + 180) % 180; let v = 0; for (let i = 0; i < 180; i++) v += walls[i] * W[(i + k) % 180]; return v; }, fit = (a, x, y, s) => (shared(full, mid, T, a, x, y, s) + shared(open, mid, O, a, x, y, s)) / 2, at = q => fit(...q) + 0.15 * same(q[0]) - 0.35 * Math.abs(Math.log(q[3]));
    const all = []; for (let d = 0; d < 360; d += 5) { const a = d * RAD; all.push([1, s0].map(s => { const u = (mid[0] - full.mid[0]) * s, v = (mid[1] - full.mid[1]) * s, q = [a, T.mid[0] + Math.cos(a) * u - Math.sin(a) * v, T.mid[1] + Math.sin(a) * u + Math.cos(a) * v, s]; return { v: at(q), q }; }).reduce((p, q) => (q.v > p.v ? q : p))); }
    const tops = all.filter((p, i) => p.v >= all[(i + 71) % 72].v && p.v >= all[(i + 1) % 72].v).sort((p, q) => q.v - p.v).slice(0, 6); tops.push({ ...all[0], still: true });   // and as the author laid it, only moved
    tops.forEach(({ v, q, still }) => {
      for (let m = long / 20, a = 4 * RAD, s = 0.05; m > long / 400; m /= 2, a /= 2, s /= 2) for (let more = true, k = 0; more && k < 10; k++) { more = false; for (const d of [...(still ? [] : [[a, 0, 0, 0], [-a, 0, 0, 0]]), [0, m, 0, 0], [0, -m, 0, 0], [0, 0, m, 0], [0, 0, -m, 0], [0, 0, 0, s], [0, 0, 0, -s]]) { const r = q.map((z, i) => z + d[i]); if (r[3] < 0.75 || r[3] > 1.33) continue; const w = at(r); if (w > v + 1e-6) { v = w; q = r; more = true; } } }
      ways.push({ at: v, fit: Math.min(1, fit(...q)), a: around180(q[0] / RAD), x: q[1], y: q[2], s: q[3], g: n, still: !!still });
    });
  });
  const out = []; ways.sort((p, q) => q.at - p.at).forEach(w => { if (w.still || !out.some(o => !o.still && o.g === w.g && Math.abs(around180(o.a - w.a)) < WIDE)) out.push(w); }); return out;
}
export function placeOf(F, around) {
  const old = onPlace(F, around), as = { x: old.move[0], y: old.move[1], a: 0, fit: old.fit, round: false, doubt: false, size: 1 }, ways = waysOf(F, around); if (!ways.length) return as;
  // Of the directions that fit equally well the smallest turn. laid: as the author laid it, on the same building.
  const mid = middleOf(F), top = ways[0], on = ways.filter(w => w.g === top.g), best = on.filter(w => w.at >= top.at - EVEN).reduce((p, w) => (Math.abs(w.a) < Math.abs(p.a) ? w : p)), laid = on.find(w => w.still), turn = Math.abs(best.a) >= 3 && top.at - laid.at > TURN && top.fit > old.fit;
  const to = (w, a) => ({ x: w.x - mid[0], y: w.y - mid[1], a, fit: w.fit, round: !!a && on.some(o => Math.abs(around180(o.a - w.a)) >= WIDE && o.at > top.at - TURN), doubt: false, size: Math.abs(w.s - 1) > 0.1 ? w.s : 1 });
  if (turn && best.fit >= SURE) return to(best, (Math.round(best.a * 10) + 3600) % 3600 / 10);
  if (!turn && old.fit < 0.55 && laid.fit >= SURE) return to(laid, 0); return { ...as, doubt: turn ? best.fit >= 0.55 : Math.abs(best.a) >= WIDE && best.fit >= SURE && top.at > laid.at + SAME && top.fit > old.fit };
}

// ---------- The whole work, beside the page ----------
// high: the real height of the model in metres, when its file is not in metres; then it stands on its lowest point.
// → { pos: the triangles, z from the ground, lo and top (their lowest and highest point), F: the outline, auto: its place (placeOf), mean: the
// height of a plain block with the same outline, on: which part of the outline each triangle belongs to }
export function readyWork(buf, around, high = 0) {
  let P = readGlb(buf); if (!P.length) throw fail('This model has no faces.'); let lo = Infinity, hi = -Infinity; for (let i = 2; i < P.length; i += 3) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; }
  if (high) { const k = high / (hi - lo); P = P.map(v => v * k); lo *= k; hi *= k; }   // not drawn in metres: the height that was written for it
  const up = high ? -lo : lifted(lo, hi); if (up) for (let i = 2; i < P.length; i += 3) P[i] += up; const F = outlineOf(P, hi + up); if (!F.length) throw fail('This model has no outline on the ground.'); P = outwards(P, F);
  // The part of the outline that a triangle stands in, else the nearest one.
  const boxes = F.map(f => { const x = f.outer.map(p => p[0]), y = f.outer.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }), on = new Uint16Array(P.length / 9), away = (b, x, y) => Math.hypot(Math.max(0, b[0] - x, x - b[2]), Math.max(0, b[1] - y, y - b[3]));
  if (F.length > 1) for (let t = 0; t < on.length; t++) { const i = 9 * t, x = (P[i] + P[i + 3] + P[i + 6]) / 3, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3; let k = F.findIndex((f, n) => away(boxes[n], x, y) === 0 && ATTerrain.inside([x, y], f.outer)); if (k < 0) { let d = Infinity; boxes.forEach((b, n) => { const v = away(b, x, y); if (v < d) { d = v; k = n; } }); } on[t] = k; }
  return { pos: P, lo: lo + up, top: hi + up, F, auto: placeOf(F, around), mean: meanHeight(P, F), on };
}
// The same faces, turned so that they look outwards: closed parts by their volume, open ones by where the air is.
function outwards(pos, outline) {
  const tris = []; for (let i = 0; i < pos.length; i += 9) tris.push([0, 3, 6].map(c => [pos[i + c], pos[i + c + 1], pos[i + c + 2]])); const { P, F } = welded(tris), pieces = piecesOf(P, F); let g = null;
  const sees = (q, d) => { for (const e of [1.3, 2, 2.7]) if (g.at(...q.map((v, k) => v + e * g.c * d[k])) === 2) return !g.ray(q, d, e * g.c, true); return false; }, size = f => cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]]));
  const out = [], put = (p, over) => p.F.forEach(f => (over ? [f[0], f[2], f[1]] : f).forEach(i => out.push(...P[i])));
  pieces.forEach(p => {
    if (!p.rims.length) { put(p, sizeOf(P, p.F).v < 0); return; } if (!g) g = gridOf(tris, outline.flatMap(f => [f.outer, ...f.holes]), 0.05, 2e6);
    let w = 0; p.F.map(f => [f, size(f)]).map(([f, n]) => [f, n, len(n)]).sort((a, b) => b[2] - a[2]).slice(0, 200).forEach(([f, n, a]) => { const N = n.map(v => v / (a || 1)), q = [0, 1, 2].map(k => (P[f[0]][k] + P[f[1]][k] + P[f[2]][k]) / 3); w += a * ((sees(q, N) ? 1 : 0) - (sees(q, N.map(v => -v)) ? 1 : 0)); }); put(p, w < 0);
  }); return Float32Array.from(out);
}
// The mean height of the roof over the outline.
function meanHeight(P, F) {
  const b = F.flatMap(f => f.outer), X = b.map(p => p[0]), Y = b.map(p => p[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, d = Math.max(...Y) - y0, c = Math.max(w, d) / 200 || 1, nx = Math.ceil(w / c), ny = Math.ceil(d / c), H = new Float32Array(nx * ny);
  for (let i = 0; i < P.length; i += 9) {
    const ax = P[i], ay = P[i + 1], bx = P[i + 3], by = P[i + 4], cx = P[i + 6], cy = P[i + 7], D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(D) < 1e-6) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / c - 0.5)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / c - 0.5)), j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / c - 0.5)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / c - 0.5));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const x = x0 + (k + 0.5) * c, y = y0 + (j + 0.5) * c, u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue; const z = u * P[i + 2] + v * P[i + 5] + (1 - u - v) * P[i + 8]; if (z > H[j * nx + k]) H[j * nx + k] = z; }
  }
  let s = 0, n = 0; F.forEach(f => fill([f.outer, ...f.holes], x0, y0, c, nx, ny, (i, j) => { s += H[j * nx + i]; n++; })); return n ? Math.max(1, s / n) : 1;
}

// ---------- A solid for the 3D print ----------
// Many models are not closed: walls without a floor, sheets without a thickness, solids that touch along an edge. solidsFor
// makes closed surfaces of them and keeps every face that can be seen where it is:
//   1. Faces are put together along their edges. Where more than two meet, each goes with the one on the other side of the
//      same solid part. What is closed then stays exactly as it is.
//   2. A hole that looks down, and any very small one, gets a lid: walls and a roof without a floor are closed by it.
//   3. What is still open is a sheet. It gets a thickness behind the side that can be seen, or a thin one to both sides when
//      it stands free. A sheet that nobody can see is left out.
//   4. The room that the sheets close off is filled from inside, well behind the faces.
// tris: lists of three corners in millimetres; rings, low: the outline and the height of the ground, under which all is solid.
// → { solids: [{ P: corners, I: three numbers a face }], mended: whether 2 to 4 were needed }
const LID = 1, SHEET = 0.9, FREE = 0.4, FLAT = 0.004, FINE = 0.04, CLOSE = 0.08;   // millimetres: a very small hole, the thickness of a sheet, of a free one, no thickness at all
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const after = h => h - h % 3 + (h % 3 + 1) % 3;   // the next side of the same face
export function solidsFor(tris, rings, low) {
  const { P, F } = welded(tris), pieces = piecesOf(P, F), solids = [], open = []; let mended = false;
  pieces.forEach(p => {
    if (p.rims.length && lids(P, p)) mended = true;
    if (p.rims.length) { open.push(p); return; } const { v, a } = sizeOf(P, p.F); if (!a || Math.abs(v) / a < FLAT) { open.push(onceOf(p)); return; }
    solids.push(meshOf(P, v < 0 ? turnedOver(p) : p));
  });
  if (open.length) {
    mended = true; const g = gridOf(tris, rings, low); sheets(P, coarser(P, open, g.c), g, solids); const c = core(g); if (c) solids.push(c);
  }
  return { solids, mended };
}
// The corners, each once (to a thousandth of a millimetre), and the faces as numbers of corners. A face that is there twice
// the same way round counts once. Where most faces have a twin that looks the other way, the model is made of sheets drawn
// from both sides, and one of the two goes; else the twins are the sides of two solids that touch, and both stay.
function welded(tris) {
  const V = new Map(), P = [], up = [], find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, id = p => { const k = Math.round(p[0] * 1e3) + ',' + Math.round(p[1] * 1e3) + ',' + Math.round(p[2] * 1e3); let i = V.get(k); if (i === undefined) { i = P.length; V.set(k, i); P.push(p); up.push(i); } return i; };
  const seen = new Map(), F = []; tris.forEach(t => {
    const f = t.map(id), [a, b, c] = f; if (a === b || b === c || c === a) return; const k = f.slice().sort((x, y) => x - y), even = (a === k[0] && b === k[1]) || (b === k[0] && c === k[1]) || (c === k[0] && a === k[1]), key = k.join(), was = seen.get(key) || seen.set(key, [0, 0]).get(key);
    if (was[even ? 0 : 1]++) return; F.push({ f, key }); up[find(a)] = find(b); up[find(b)] = find(c);
  });
  const all = new Map(), two = new Map(), twin = q => { const s = seen.get(q.key); return s[0] && s[1]; }; F.forEach(q => { const r = find(q.f[0]); all.set(r, (all.get(r) || 0) + 1); if (twin(q)) two.set(r, (two.get(r) || 0) + 1); });
  const had = new Set(); return { P, F: F.filter(q => { const r = find(q.f[0]); if (!twin(q) || two.get(r) <= all.get(r) / 2) return true; if (had.has(q.key)) return false; had.add(q.key); return true; }).map(q => q.f) };
}
// The faces put together: [{ F, mate: for side k of face n (3n + k) the side that it lies against, or -1, rims: the sides that
// lie against nothing, as rings }].
function piecesOf(P, F, turned = false) {
  const E = new Map(), N = P.length, n = F.length, sides = () => { E.clear(); F.forEach((f, i) => { for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], e = a < b ? a * N + b : b * N + a, l = E.get(e); if (l) l.push(3 * i + k); else E.set(e, [3 * i + k]); } }); }; sides();
  // Faces beside each other are turned the same way round; the file has the last word on which way that is, by their area.
  const at = new Int32Array(n).fill(-1), flip = new Uint8Array(n), next = Array.from({ length: n }, () => []), ahead = h => { const f = F[Math.floor(h / 3)], k = h % 3; return f[k] < f[(k + 1) % 3]; }, size = f => len(cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])));
  E.forEach(l => { if (l.length !== 2) return; const [g, h] = l, i = Math.floor(g / 3), j = Math.floor(h / 3), bad = ahead(g) === ahead(h); next[i].push([j, bad]); next[j].push([i, bad]); });
  if (!turned) for (let s = 0; s < n; s++) { if (at[s] >= 0) continue; at[s] = s; const todo = [s], l = []; while (todo.length) { const i = todo.pop(); l.push(i); next[i].forEach(([j, bad]) => { if (at[j] < 0) { at[j] = s; flip[j] = flip[i] ^ (bad ? 1 : 0); todo.push(j); } }); } let w = 0; l.forEach(i => { w += flip[i] ? -size(F[i]) : size(F[i]); }); l.forEach(i => { if (flip[i] ^ (w < 0 ? 1 : 0)) F[i] = [F[i][0], F[i][2], F[i][1]]; }); }
  sides();
  const mate = new Int32Array(3 * n).fill(-1), pair = (g, h) => { mate[g] = h; mate[h] = g; };
  E.forEach(l => {
    const A = l.filter(ahead), B = l.filter(h => !ahead(h)); if (!A.length || !B.length) return; if (l.length === 2) { pair(A[0], B[0]); return; }
    // More than two: round the edge, from each face through the solid behind it to the next one that looks the other way.
    const f = F[Math.floor(A[0] / 3)], a = P[f[A[0] % 3]], u = sub(P[f[(A[0] % 3 + 1) % 3]], a), L = len(u) || 1; u.forEach((v, k) => { u[k] = v / L; });
    const e1 = cross(u, Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]), l1 = len(e1); e1.forEach((v, k) => { e1[k] = v / l1; }); const e2 = cross(u, e1), turn = h => { const g = F[Math.floor(h / 3)], w = sub(P[g[(h % 3 + 2) % 3]], a); return Math.atan2(dot(w, e2), dot(w, e1)); };
    const c = []; A.forEach(g => B.forEach(h => { let w = turn(g) - turn(h); w = ((-w) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); if (2 * Math.PI - w < 1e-5) w = 0; c.push([w || 2 * Math.PI, g, h]); })); c.sort((x, y) => x[0] - y[0]); c.forEach(([, g, h]) => { if (mate[g] < 0 && mate[h] < 0) pair(g, h); });
  });
  const no = new Int32Array(n).fill(-1), out = []; for (let s = 0; s < n; s++) {
    if (no[s] >= 0) continue; const l = [s]; no[s] = 0; for (let q = 0; q < l.length; q++) for (let k = 0; k < 3; k++) { const m = mate[3 * l[q] + k]; if (m < 0) continue; const j = Math.floor(m / 3); if (no[j] < 0) { no[j] = l.length; l.push(j); } }
    const p = { F: l.map(i => F[i]), mate: new Int32Array(3 * l.length) }; l.forEach((i, q) => { for (let k = 0; k < 3; k++) { const m = mate[3 * i + k]; p.mate[3 * q + k] = m < 0 ? -1 : 3 * no[Math.floor(m / 3)] + m % 3; } }); p.rims = rimsOf(p); out.push(p);
  }
  return out;
}
// Which of these faces lie on larger ones: a surface that is drawn twice counts once.
function doubles(P, F, c) {
  const l = F.map(f => f.map(i => P[i])), ray = rays(l, c), N = l.map(([a, b, d]) => cross(sub(b, a), sub(d, a))), S = N.map(len), gone = new Uint8Array(F.length), done = new Uint8Array(F.length);
  F.map((_, i) => i).sort((a, b) => S[b] - S[a]).forEach(i => {
    const n = N[i].map(v => v / (S[i] || 1)), [a, b, d] = l[i], m = Math.min(24, Math.max(2, Math.ceil(Math.max(len(sub(b, a)), len(sub(d, a)), len(sub(d, b))) / c))), on = k => done[k] && !gone[k] && Math.abs(dot(N[k], n)) > 0.999 * S[k]; let all = true;
    for (let x = 0; all && x <= m; x++) for (let y = 0; all && x + y <= m; y++) { const u = 0.02 + 0.94 * x / m, v = 0.02 + 0.94 * y / m, w = 1 - u - v; all = ray([0, 1, 2].map(k => u * a[k] + v * b[k] + w * d[k] - 0.03 * n[k]), n, 0.06, on); }
    done[i] = 1; if (all) gone[i] = 1;
  }); return gone;
}
// The open pieces again, without the faces that lie on others. A piece of mostly very small faces, far finer than a print can
// show, first gets larger ones: its corners closer than FINE become one.
function coarser(P, open, c0) {
  const had = new Set(), F = []; open.forEach(p => {
    const big = ([a, b, c]) => Math.max(len(sub(P[a], P[b])), len(sub(P[c], P[b])), len(sub(P[a], P[c]))), same = p.F.length > 500 && p.F.filter(f => big(f) < 0.1).length > 0.3 * p.F.length ? merger(P, FINE) : i => i;
    p.F.forEach(f => { const [a, b, c] = f.map(same); if (a === b || b === c || c === a) return; const k = [a, b, c].sort((x, y) => x - y).join(); if (!had.has(k)) { had.add(k); F.push([a, b, c]); } });
  });
  const gone = doubles(P, F, c0); return piecesOf(P, F.filter((_, i) => !gone[i]));
}
// → a function that gives for each corner the one that stands for all within d of it.
function merger(P, d) {
  const here = new Map(), rep = new Map(), key = (i, j, k) => ((i + 32768) * 65536 + j + 32768) * 65536 + k + 32768; return v => {
    let q = rep.get(v); if (q !== undefined) return q; const p = P[v], [i, j, k] = p.map(x => Math.floor(x / d)); q = v; for (let a = -1; a < 2 && q === v; a++) for (let b = -1; b < 2 && q === v; b++) for (let c = -1; c < 2 && q === v; c++) { const l = here.get(key(i + a, j + b, k + c)); if (l) for (const w of l) if (len(sub(P[w], p)) < d) { q = w; break; } }
    if (q === v) { const e = key(i, j, k); (here.get(e) || here.set(e, []).get(e)).push(v); } rep.set(v, q); return q;
  };
}
// The open sides of a piece, one after the other round each hole.
function rimsOf(p) {
  const out = [], done = new Set(); p.mate.forEach((m, h) => {
    if (m >= 0 || done.has(h)) return; const r = []; let s = h; while (!done.has(s)) { done.add(s); r.push(s); s = after(s); while (p.mate[s] >= 0) s = after(p.mate[s]); } out.push(r);
  }); return out;
}
function sizeOf(P, F) { let v = 0, a = 0; const o = P[F[0][0]]; F.forEach(f => { const p = sub(P[f[0]], o), n = cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])); a += len(n) / 2; v += dot(p, n) / 6; }); return { v, a }; }
const turnedOver = p => ({ F: p.F.map(f => [f[0], f[2], f[1]]), mate: p.mate.map((_, h) => { const m = p.mate[h - h % 3 + 2 - h % 3]; return m < 0 ? -1 : m - m % 3 + 2 - m % 3; }), rims: [] });
// A sheet drawn from both sides, without its back.
function onceOf(p) { const had = new Set(), F = p.F.filter(f => { const k = f.slice().sort((a, b) => a - b).join(); return had.has(k) ? false : had.add(k); }); return { F, again: true }; }
// Puts lids on the holes of a piece, when that closes it. → whether it did.
function lids(P, p) {
  const more = []; let big = 0; { let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; p.F.forEach(f => f.forEach(i => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i][k]); hi[k] = Math.max(hi[k], P[i][k]); } })); big = len(sub(hi, lo)); }
  for (const r of p.rims) {
    if (r.length < 3) return false; const ring = r.map(h => p.F[Math.floor(h / 3)][h % 3]), Q = ring.map(i => P[i]), c = [0, 1, 2].map(k => Q.reduce((s, q) => s + q[k], 0) / Q.length);
    let n = [0, 0, 0]; Q.forEach((q, i) => { const w = cross(sub(q, c), sub(Q[(i + 1) % Q.length], c)); n = [n[0] + w[0], n[1] + w[1], n[2] + w[2]]; }); const A = len(n), wide = Math.max(...Q.map(q => len(sub(q, c)))) * 2; n = n.map(v => -v / (A || 1));   // the way the lid looks
    const off = Math.max(...Q.map(q => Math.abs(dot(sub(q, c), n)))), small = wide < LID && wide < big / 3; if (!small && !(n[2] < -0.7 && off < Math.max(0.05, 0.03 * wide))) return false;
    const k = [0, 1, 2].reduce((a, b) => (Math.abs(n[b]) > Math.abs(n[a]) ? b : a), 0), flat = Q.flatMap(q => [q[(k + 1) % 3], q[(k + 2) % 3]]), T = earcut(flat), R = []; for (let i = 0; i < T.length; i += 3) R.push([T[i], T[i + 1], T[i + 2]]);
    if (R.length !== Q.length - 2) return false; const way = R.reduce((s, t) => s + dot(cross(sub(Q[t[1]], Q[t[0]]), sub(Q[t[2]], Q[t[0]])), n), 0) < 0; more.push(...R.map(t => (way ? [t[0], t[2], t[1]] : t).map(i => ring[i])));
  }
  const all = piecesOf(P, [...p.F, ...more]); if (all.length !== 1 || all[0].rims.length) return false; const { v, a } = sizeOf(P, all[0].F); if (Math.abs(v) / a < 0.05) return false; Object.assign(p, all[0]); return true;
}
// A piece as a mesh whose corners are shared only along the sides that lie against each other.
function meshOf(P, p) {
  const m = corners(p), Q = new Float32Array(m.n * 3), I = new Uint32Array(p.F.length * 3); p.F.forEach((f, i) => f.forEach((v, k) => { const c = m.of[3 * i + k]; I[3 * i + k] = c; Q.set(P[v], 3 * c); })); return { P: Q, I };
}
function corners(p) {
  const up = Int32Array.from(p.mate, (_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; p.mate.forEach((m, h) => { if (m > h) { up[find(h)] = find(after(m)); up[find(after(h))] = find(m); } });
  const no = new Map(), of = up.map((_, i) => { const r = find(i); let c = no.get(r); if (c === undefined) { c = no.size; no.set(r, c); } return c; }); return { of, n: no.size };
}
// A grid of cells with the faces (1), the air that reaches them from the sides and from above (2) and what is left (0).
function gridOf(l, rings, low, most = 5e6) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; l.forEach(t => t.forEach(p => { for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } })); lo[2] = Math.min(lo[2], low);
  const c = Math.max(0.25, Math.cbrt((hi[0] - lo[0] + 2) * (hi[1] - lo[1] + 2) * (hi[2] - lo[2] + 2) / most)), o = lo.map(v => v - 3 * c), [nx, ny, nz] = hi.map((v, k) => Math.ceil((v - o[k]) / c) + 4), row = nx * ny, N = row * nz, G = new Uint8Array(N);
  l.forEach(([p, q, r]) => {
    const n = Math.max(1, Math.ceil(1.5 * Math.max(len(sub(q, p)), len(sub(r, p)), len(sub(q, r))) / c));
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) { const u = a / n, v = b / n, w = 1 - u - v; const e = Math.floor((u * p[2] + v * q[2] + w * r[2] - o[2]) / c) * row + Math.floor((u * p[1] + v * q[1] + w * r[1] - o[1]) / c) * nx + Math.floor((u * p[0] + v * q[0] + w * r[0] - o[0]) / c); G[e] = 1; }
  });
  const floor = Math.floor((low - o[2]) / c); fill(rings, o[0], o[1], c, nx, ny, (i, j) => { if (i > 1 && j > 1 && i < nx - 2 && j < ny - 2) for (let k = 2; k <= floor; k++) G[k * row + j * nx + i] = 1; });
  const todo = new Int32Array(N); let n = 0; const air = q => { if (!G[q]) { G[q] = 2; todo[n++] = q; } };
  for (let q = 0; q < row; q++) { air((nz - 1) * row + q); air(q); } while (n) { const q = todo[--n], i = q % nx, j = Math.floor(q / nx) % ny; if (i) air(q - 1); if (i < nx - 1) air(q + 1); if (j) air(q - nx); if (j < ny - 1) air(q + nx); if (q >= row) air(q - row); if (q < N - row) air(q + row); }
  const at = (x, y, z) => { const i = Math.floor((x - o[0]) / c), j = Math.floor((y - o[1]) / c), k = Math.floor((z - o[2]) / c); return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? 2 : G[k * row + j * nx + i]; };
  return { G, c, o, nx, ny, nz, row, at, ray: rays(l, c) };
}
// → ray(p, d, far, first): what a straight line from p along d meets on its way, as distances, the nearest first; with first
// only whether it meets anything, or anything that the function first allows; with near how far away the nearest of those is. The faces lie in a grid of their own, finer where they are small.
export function rays(l, most) {
  let a = 0; l.forEach(([p, q, r]) => { a += len(cross(sub(q, p), sub(r, p))) / 2; }); const h = Math.max(0.06, Math.min(2 * most, 1.5 * Math.sqrt(a / l.length))), hold = new Map(), key = (i, j, k) => ((i + 32768) * 65536 + j + 32768) * 65536 + k + 32768;
  l.forEach((t, no) => {   // the cells that a face goes through: column by column along the axis that it looks along most
    const n = cross(sub(t[1], t[0]), sub(t[2], t[0])), w = [0, 1, 2].reduce((x, y) => (Math.abs(n[y]) > Math.abs(n[x]) ? y : x), 0), u = (w + 1) % 3, v = (w + 2) % 3, lo = [0, 1, 2].map(k => Math.min(t[0][k], t[1][k], t[2][k])), hi = [0, 1, 2].map(k => Math.max(t[0][k], t[1][k], t[2][k])), e = [0, 0, 0], su = -n[u] / n[w], sv = -n[v] / n[w], half = (Math.abs(su) + Math.abs(sv)) * h / 2;
    const side = [0, 1, 2].map(k => { const p = t[k], q = t[(k + 1) % 3], s = n[w] > 0 ? 1 : -1, eu = -(q[v] - p[v]) * s, ev = (q[u] - p[u]) * s; return [eu, ev, -eu * p[u] - ev * p[v] + (Math.abs(eu) + Math.abs(ev)) * h / 2]; });
    for (let i = Math.floor(lo[u] / h); i <= Math.floor(hi[u] / h); i++) for (let j = Math.floor(lo[v] / h); j <= Math.floor(hi[v] / h); j++) {
      const x = (i + 0.5) * h, y = (j + 0.5) * h; if (side.some(([eu, ev, c]) => eu * x + ev * y + c < 0)) continue; const z = t[0][w] + su * (x - t[0][u]) + sv * (y - t[0][v]); e[u] = i; e[v] = j;
      for (let k = Math.floor(Math.max(lo[w], z - half) / h - 1e-6); k <= Math.floor(Math.min(hi[w], z + half) / h + 1e-6); k++) { e[w] = k; const q = key(e[0], e[1], e[2]), c = hold.get(q); if (c) c.push(no); else hold.set(q, [no]); }
    }
  });
  const mark = new Uint32Array(l.length), C = new Float64Array(9 * l.length); let turn = 0; l.forEach(([p, q, r], i) => { for (let k = 0; k < 3; k++) { C[9 * i + k] = p[k]; C[9 * i + 3 + k] = q[k] - p[k]; C[9 * i + 6 + k] = r[k] - p[k]; } });
  return (p, d, far, first = false, near = false) => {
    const out = []; turn++; const at = p.map(v => Math.floor(v / h)), step = d.map(v => (v > 0 ? 1 : -1)), inc = d.map(v => (v ? h / Math.abs(v) : Infinity)), next = d.map((v, k) => (v ? ((v > 0 ? at[k] + 1 : at[k]) * h - p[k]) / v : Infinity));
    for (let f = 0; f <= far;) {
      const c = hold.get(key(at[0], at[1], at[2])); if (c) for (const i of c) {
        if (mark[i] === turn) continue; mark[i] = turn; const b = 9 * i, ux = C[b + 3], uy = C[b + 4], uz = C[b + 5], vx = C[b + 6], vy = C[b + 7], vz = C[b + 8], wx = d[1] * vz - d[2] * vy, wy = d[2] * vx - d[0] * vz, wz = d[0] * vy - d[1] * vx, D = ux * wx + uy * wy + uz * wz; if (Math.abs(D) < 1e-9 * Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz)) continue;
        const sx = p[0] - C[b], sy = p[1] - C[b + 1], sz = p[2] - C[b + 2], x = (sx * wx + sy * wy + sz * wz) / D; if (x < -1e-6 || x > 1 + 1e-6) continue; const mx = sy * uz - sz * uy, my = sz * ux - sx * uz, mz = sx * uy - sy * ux, y = (d[0] * mx + d[1] * my + d[2] * mz) / D; if (y < -1e-6 || x + y > 1 + 1e-6) continue;
        const z = (vx * mx + vy * my + vz * mz) / D; if (z > 0.004 && z <= far) { if (first && first !== true && !first(i)) continue; if (first && !near) return true; out.push(z); }
      }
      const k = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2; f = next[k]; at[k] += step[k]; next[k] += inc[k];
    }
    return near ? Math.min(...out, Infinity) : first ? false : out.sort((x, y) => x - y);
  };
}
// The pieces that are open, as closed sheets: their faces stay where they are, and the back of a sheet lies behind them. A
// face is seen from a side when the air is there and nothing stands between. What nobody sees is left out.
function sheets(P, pieces, g, out) {
  const T = Math.max(SHEET, 2.9 * g.c), c = g.c, S = [], air = (q, d, e) => g.at(q[0] + e * d[0], q[1] + e * d[1], q[2] + e * d[2]) === 2;
  const spots = f => { const [a, b, d] = f.map(i => P[i]), m = Math.min(14, Math.max(1, Math.ceil(Math.max(len(sub(b, a)), len(sub(d, a)), len(sub(d, b))) / (3 * c)))), l = []; for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) { const u = (i + 1 / 3) / m, v = (j + 1 / 3) / m, w = 1 - u - v; l.push([0, 1, 2].map(k => u * a[k] + v * b[k] + w * d[k])); } return l; };
  const sees = (q, d) => { for (const e of [1.3, 2, 2.7]) if (air(q, d, e * c)) return !g.ray(q, d, e * c, true); return false; };
  // How far one can go from q along d before coming out on the other side.
  const room = (q, d, most) => { const h = g.ray(q, d, most + 0.01), n = h.find(z => sees(q.map((v, k) => v + (z + 0.005) * d[k]), d)); if (n !== undefined) return n; for (let e = 2 * c; e <= most; e += 0.7 * c) if (air(q, d, e)) return h.length && h[0] < e ? h[0] : Math.max(0, e - 1.5 * c); return most; };
  const open = (L, d) => { let n = 0; L.forEach(q => { if (!g.ray([0, 1, 2].map(k => q[k] + 1.5 * c * d[k]), [0, 0, 1], g.nz * c, true)) n++; }); return n / L.length; };   // how much of this side has the sky over it
  pieces.forEach(p => {   // each piece in parts that show one side; a large face that shows only at a corner stays too
    const back = [[], []], list = p.F.map(f => { const n = cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])), a = len(n) || 1e-12, N = n.map(v => v / a), M = N.map(v => -v), L = spots(f); let u = 0, d = 0; L.forEach(q => { if (sees(q, N)) u++; if (sees(q, M)) d++; }); return { f, N, a, u: u / L.length, d: d / L.length, L, far: u && d ? open(L, N) - open(L, M) : 0 }; });
    // Faces that go on in one plane keep the same side: the one under the open sky, else the one that is seen more, else the upper one, else that of the piece.
    let w = 0; list.forEach(x => { w += x.a * (x.u - x.d); }); const plane = new Int32Array(list.length).fill(-1), turn = []; list.forEach((_, s) => { if (plane[s] >= 0) return; const id = turn.length, todo = [s]; plane[s] = id; let see = 0, far = 0, a = 0; while (todo.length) { const i = todo.pop(), x = list[i]; see += x.a * (x.u - x.d); far += x.a * x.far; a += x.a; for (let k = 0; k < 3; k++) { const h = p.mate[3 * i + k], j = Math.floor(h / 3); if (h >= 0 && plane[j] < 0 && dot(x.N, list[j].N) > 0.995) { plane[j] = id; todo.push(j); } } } const z = list[s].N[2]; turn.push(Math.abs(far) > 0.2 * a ? far < 0 : Math.abs(see) > 0.5 * a ? see < 0 : Math.abs(z) > 0.3 ? z < 0 : Math.abs(see) > 0.1 * a ? see < 0 : w < 0); });
    list.forEach((x, i) => { if (x.u < 0.1 && x.d < 0.1 && Math.max(x.u, x.d) * x.a < 0.06) return; const thin = x.u >= 0.1 && x.d >= 0.1, over = thin ? turn[plane[i]] : x.d > x.u; back[over ? 1 : 0].push(over ? { f: [x.f[0], x.f[2], x.f[1]], N: x.N.map(v => -v), L: x.L, thin } : { f: x.f, N: x.N, L: x.L, thin }); });
    back.forEach(l => { if (!l.length) return; const of = new Map(l.map(x => [x.f.join(), x])); piecesOf(P, l.map(x => x.f), true).forEach(s => S.push({ s, X: s.F.map(f => of.get(f.join()) || of.get([f[1], f[2], f[0]].join()) || of.get([f[2], f[0], f[1]].join())) })); });
  });
  // The way in at a corner: as far as it goes behind all the faces that meet there, also those of other pieces.
  // Corners closer than CLOSE go the same way.
  const same = merger(P, CLOSE);
  const near = new Map(); S.forEach(({ s, X }) => s.F.forEach((f, i) => { if (!X[i].thin) f.forEach(v => { const q = same(v); (near.get(q) || near.set(q, []).get(q)).push(X[i].N); }); }));
  const inward = all => { const had = new Set(), N = all.filter(n => { const k = n.map(v => Math.round(v * 20)).join(); return !had.has(k) && had.add(k); }); let d = [0, 0, 0]; N.forEach(n => { d = sub(d, n); }); let l = len(d); d = l > 1e-6 ? d.map(v => v / l) : N[0].map(v => -v); let m = 0; for (let k = 0; k < 40; k++) { let j = 0; m = Infinity; N.forEach((n, i) => { const x = -dot(d, n); if (x < m) { m = x; j = i; } }); if (m > 0.6) break; d = sub(d, N[j].map(v => 0.3 / (1 + k / 8) * v)); l = len(d) || 1; d = d.map(v => v / l); } m = Infinity; N.forEach(n => { m = Math.min(m, -dot(d, n)); }); return { d, m }; };
  const all = new Map(); S.forEach(({ s, X }) => {
    // Where no direction goes behind all the faces of a corner, the sheet is cut along its sharp edges there.
    let m = corners(s); const normals = () => { const o = Array.from({ length: m.n }, () => []); s.F.forEach((_, i) => { for (let k = 0; k < 3; k++) o[m.of[3 * i + k]].push(X[i].N); }); return o; };
    for (const sharp of [0.5, 0.9]) { const bad = normals().map(o => o.length > 1 && inward(o).m < 0.4); if (!bad.includes(true)) break; s.mate.forEach((h, q) => { if (h > q && (bad[m.of[q]] || bad[m.of[after(q)]]) && dot(X[Math.floor(q / 3)].N, X[Math.floor(h / 3)].N) < sharp) { s.mate[h] = -1; s.mate[q] = -1; } }); m = corners(s); }
    const at = new Int32Array(m.n); s.F.forEach((f, i) => f.forEach((v, k) => { at[m.of[3 * i + k]] = v; }));
    const ups = Array.from({ length: m.n }, (_, q) => q), find = q => { while (ups[q] !== q) q = ups[q] = ups[ups[q]]; return q; }, sides = []; s.mate.forEach((h, q) => { if (h > q) return; const a = m.of[q], b = m.of[after(q)]; sides.push([a, b]); if (same(at[a]) === same(at[b])) ups[find(a)] = find(b); });
    const own = Array.from({ length: m.n }, () => []), thin = new Uint8Array(m.n), R = new Float64Array(m.n).fill(T); s.F.forEach((f, i) => f.forEach((v, k) => { const q = m.of[3 * i + k]; own[find(q)].push(X[i].N); if (X[i].thin) thin[find(q)] = 1; })); at.forEach((_, q) => { const e = find(q); own[q] = own[e]; thin[q] = thin[e]; });
    const ways = new Map(), mine = q => { const e = find(q); let w = ways.get(e); if (!w) { w = inward(own[q]); ways.set(e, w); } return w; };
    const W = at.length ? Array.from(at, (v, q) => { let w = null; const e = same(v); if (!thin[q] && near.has(e)) { w = all.get(e); if (!w) { w = inward(near.get(e)); all.set(e, w); } } if (!w || w.m < 0.15) w = mine(q); return w; }) : [];
    W.forEach((w, q) => { const r = thin[q] ? Math.min(1.3, 1 / Math.max(0.3, w.m)) * FREE : Math.min(2.5 * T, T / Math.max(0.3, w.m)); R[q] = thin[q] ? r : Math.min(r, 0.9 * room(P[at[q]], w.d, r + c)); });
    s.F.forEach((f, i) => { const x = X[i]; if (x.thin) return; const M = x.N.map(v => -v); let d = T; x.L.forEach(q => { d = Math.min(d, 0.9 * room(q, M, T + c)); }); f.forEach((_, k) => { const q = m.of[3 * i + k]; R[q] = Math.min(R[q], d / Math.max(0.3, -dot(W[q].d, x.N))); }); });
    // The back must not fold over: two corners beside each other go about as far, and no further than their distance allows.
    const even = () => { at.forEach((_, q) => { const e = find(q); if (R[q] < R[e]) R[e] = R[q]; }); at.forEach((_, q) => { R[q] = R[find(q)]; }); }; even();
    for (let turn = 0, more = true; more && turn < 30; turn++) { more = false; for (const [a, b] of sides) { if (find(a) === find(b)) continue; const l = len(sub(P[at[a]], P[at[b]])), gap = len([0, 1, 2].map(k => R[a] * W[a].d[k] - R[b] * W[b].d[k])); if (gap <= 0.8 * l) continue; const big = find(R[a] > R[b] ? a : b); if (R[big] < 0.03) continue; R[big] *= 0.8; more = true; } at.forEach((_, q) => { R[q] = R[find(q)]; }); }
    const Q = new Float32Array(m.n * 6), I = []; for (let q = 0; q < m.n; q++) { const r = Math.max(0.03, R[q]); for (let k = 0; k < 3; k++) { Q[3 * q + k] = P[at[q]][k]; Q[3 * (m.n + q) + k] = P[at[q]][k] + r * W[q].d[k]; } }
    s.F.forEach((_, i) => { const [a, b, d] = [0, 1, 2].map(k => m.of[3 * i + k]); I.push(a, b, d, m.n + a, m.n + d, m.n + b); });
    s.mate.forEach((h, q) => { if (h >= 0) return; const a = m.of[q], b = m.of[after(q)]; I.push(b, a, m.n + a, b, m.n + a, m.n + b); }); out.push({ P: Q, I: Uint32Array.from(I) });
  });
}
// What the faces close off, one cell or more behind them, as a closed surface of little squares. null: nothing.
function core({ G, c, o, nx, ny, nz, row }) {
  const K = new Uint8Array(G.length), at = new Map(), Q = [], I = [], mx = nx + 1, my = ny + 1; let any = false;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, q = k * row + j * nx + 1; i < nx - 1; i++, q++) { if (G[q]) continue; let ok = true; for (let z = -row; ok && z <= row; z += row) for (let y = -nx; ok && y <= nx; y += nx) if (G[q + z + y] || G[q + z + y - 1] || G[q + z + y + 1]) ok = false; if (ok) { K[q] = 1; any = true; } }
  if (!any) return null; joined(K, nx, ny, nz);
  const vert = (i, j, k) => { const e = (k * my + j) * mx + i; let v = at.get(e); if (v === undefined) { v = Q.length / 3; at.set(e, v); Q.push(i * c + o[0], j * c + o[1], k * c + o[2]); } return v; }, quad = (a, b, d, e) => I.push(a, b, d, a, d, e);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, q = k * row + j * nx + 1; i < nx - 1; i++, q++) {
    if (!K[q]) continue; const v = (a, b, d) => vert(i + a, j + b, k + d);
    if (!K[q + 1]) quad(v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)); if (!K[q - 1]) quad(v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0)); if (!K[q + nx]) quad(v(0, 1, 0), v(0, 1, 1), v(1, 1, 1), v(1, 1, 0));
    if (!K[q - nx]) quad(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)); if (!K[q + row]) quad(v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)); if (!K[q - row]) quad(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0));
  }
  return { P: Float32Array.from(Q), I: Uint32Array.from(I) };
}
// Cells that touch only along an edge or at a corner are joined, so that every edge of the surface has two faces.
function joined(G, nx, ny, nz) {
  const row = nx * ny, D = [1, nx, row], X = nx - 1, Y = ny - 1, Z = nz - 1; for (let more = true, turn = 0; more && turn < 12; turn++) {
    more = false; for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0, q = k * row + j * nx; i < X; i++, q++) {
      const s = G[q] + G[q + 1] + G[q + nx] + G[q + nx + 1] + G[q + row] + G[q + row + 1] + G[q + row + nx] + G[q + row + nx + 1]; if (s < 2 || s > 7) continue;
      for (let a = 0; a < 3; a++) { const u = D[a], v = D[(a + 1) % 3], w = D[(a + 2) % 3]; for (const e of [q, q + w]) { if (G[e] && G[e + u + v] && !G[e + u] && !G[e + v]) { G[e + u] = 1; more = true; } else if (G[e + u] && G[e + v] && !G[e] && !G[e + u + v]) { G[e] = 1; more = true; } } }
      for (let a = 0; a < 4; a++) { const p = q + (a & 1 ? 1 : 0) + (a & 2 ? nx : 0), r = q + (a & 1 ? 0 : 1) + (a & 2 ? 0 : nx) + row, t = G[q] + G[q + 1] + G[q + nx] + G[q + nx + 1] + G[q + row] + G[q + row + 1] + G[q + row + nx] + G[q + row + nx + 1]; if (t === 2 && G[p] && G[r]) { G[p + row] = 1; G[r + (a & 1 ? 1 : -1)] = 1; more = true; } else if (t === 6 && !G[p] && !G[r]) { G[p] = 1; more = true; } }
    }
  }
}
