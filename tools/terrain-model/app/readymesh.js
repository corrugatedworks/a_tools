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
// clearly better there; it is never turned or made larger.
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

// ---------- The whole work, beside the page ----------
// → { pos: the triangles, z from the ground, lo and top (their lowest and highest point), F: the outline, move, fit, mean: the
// height of a plain block with the same outline, on: which part of the outline each triangle belongs to }
export function readyWork(buf, around) {
  const P = readGlb(buf); if (!P.length) throw fail('This model has no faces.'); let lo = Infinity, hi = -Infinity; for (let i = 2; i < P.length; i += 3) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; }
  const up = lifted(lo, hi); if (up) for (let i = 2; i < P.length; i += 3) P[i] += up; const F = outlineOf(P, hi + up); if (!F.length) throw fail('This model has no outline on the ground.');
  // The part of the outline that a triangle stands in, else the nearest one.
  const boxes = F.map(f => { const x = f.outer.map(p => p[0]), y = f.outer.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }), on = new Uint16Array(P.length / 9), away = (b, x, y) => Math.hypot(Math.max(0, b[0] - x, x - b[2]), Math.max(0, b[1] - y, y - b[3]));
  if (F.length > 1) for (let t = 0; t < on.length; t++) { const i = 9 * t, x = (P[i] + P[i + 3] + P[i + 6]) / 3, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3; let k = F.findIndex((f, n) => away(boxes[n], x, y) === 0 && ATTerrain.inside([x, y], f.outer)); if (k < 0) { let d = Infinity; boxes.forEach((b, n) => { const v = away(b, x, y); if (v < d) { d = v; k = n; } }); } on[t] = k; }
  return { pos: P, lo: lo + up, top: hi + up, F, ...fitTo(F, around), mean: meanHeight(P, F), on };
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
// The shells of a mesh, each with every face once and turned the same way: [{ P: the corners, I: three numbers a face, closed,
// v: its volume, a: the area of its faces }]. A face that is there twice, such as the front and the back of a sheet, counts once.
export function shellsOf(tris) {
  const V = new Map(), P = [], up = [], find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seen = new Set(), F = [];
  const id = p => { const k = Math.round(p[0] * 1e3) + ',' + Math.round(p[1] * 1e3) + ',' + Math.round(p[2] * 1e3); let i = V.get(k); if (i === undefined) { i = up.length; V.set(k, i); up.push(i); P.push(p); } return i; };
  tris.forEach(t => { const [a, b, c] = t.map(id); if (a === b || b === c || c === a) return; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) return; seen.add(k); F.push([a, b, c]); up[find(a)] = find(b); up[find(b)] = find(c); });
  const by = new Map(); F.forEach(f => { const r = find(f[0]); (by.get(r) || by.set(r, []).get(r)).push(f); });
  return [...by.values()].map(l => {
    const E = new Map(), key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a); l.forEach((f, n) => { for (let k = 0; k < 3; k++) { const e = key(f[k], f[(k + 1) % 3]), w = E.get(e); if (w) w.push(n); else E.set(e, [n]); } });
    let closed = true; E.forEach(w => { if (w.length !== 2) closed = false; });
    if (closed) {   // every edge has two faces: they run along it in opposite directions
      const done = new Uint8Array(l.length), run = (f, a, b) => [0, 1, 2].some(k => f[k] === a && f[(k + 1) % 3] === b);
      for (let s = 0; s < l.length && closed; s++) { if (done[s]) continue; done[s] = 1; const todo = [s]; while (todo.length && closed) { const n = todo.pop(), f = l[n]; for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], w = E.get(key(a, b)), m = w[0] === n ? w[1] : w[0], bad = run(l[m], a, b); if (!done[m]) { if (bad) l[m] = [l[m][0], l[m][2], l[m][1]]; done[m] = 1; todo.push(m); } else if (bad) closed = false; } } }
    }
    let v = 0, a = 0; const o = P[l[0][0]]; l.forEach(f => { const [p, q, r] = f.map(i => P[i]), n = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])]; a += Math.hypot(...n) / 2; v += ((p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1] + (p[2] - o[2]) * n[2]) / 6; });
    return { tris: l.map(f => (v < 0 ? [f[0], f[2], f[1]] : f).map(i => P[i])), closed, v: Math.abs(v), a };
  });
}
// Many models are not closed: walls without a floor, sheets without a thickness, faces that cross. This fills a grid of cells
// of c (millimetres) with the surfaces l (lists of three corners), two cells thick where the grid is fine, lets the air in from
// the sides and from above, and calls everything that it does not reach solid. Under low, inside the outline rings, all is
// solid, as a building without a floor stands on the ground. → { P, I, c }: a closed surface, smoothed by less than a cell.
export function filled(l, rings, low, most = 5e6, fine = 0.4) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; l.forEach(t => t.forEach(p => { for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } })); lo[2] = Math.min(lo[2], low);
  const c = Math.max(fine, Math.cbrt((hi[0] - lo[0] + 2) * (hi[1] - lo[1] + 2) * (hi[2] - lo[2] + 2) / most)), wide = c < 0.5, o = lo.map(v => v - 3 * c), [nx, ny, nz] = hi.map((v, k) => Math.ceil((v - o[k]) / c) + 4), row = nx * ny, N = row * nz, G = new Uint8Array(N);
  const mark = (x, y, z) => { const i = (x - o[0]) / c, j = (y - o[1]) / c, k = (z - o[2]) / c; if (!wide) { G[Math.floor(k) * row + Math.floor(j) * nx + Math.floor(i)] = 1; return; } const q = (Math.round(k) - 1) * row + (Math.round(j) - 1) * nx + Math.round(i) - 1; G[q] = G[q + 1] = G[q + nx] = G[q + nx + 1] = G[q + row] = G[q + row + 1] = G[q + row + nx] = G[q + row + nx + 1] = 1; };
  l.forEach(([p, q, r]) => {
    const n = Math.max(1, Math.ceil(1.5 * Math.max(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]), Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2])) / c));
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) { const u = a / n, v = b / n, w = 1 - u - v; mark(u * p[0] + v * q[0] + w * r[0], u * p[1] + v * q[1] + w * r[1], u * p[2] + v * q[2] + w * r[2]); }
  });
  const floor = Math.floor((low - o[2]) / c); fill(rings, o[0], o[1], c, nx, ny, (i, j) => { if (i > 1 && j > 1 && i < nx - 2 && j < ny - 2) for (let k = 2; k <= floor; k++) G[k * row + j * nx + i] = 1; });
  const todo = new Int32Array(N); let n = 0; const air = q => { if (!G[q]) { G[q] = 2; todo[n++] = q; } };   // (the air under a model without a floor stays out: the layers under low are solid)
  for (let q = 0; q < row; q++) { air((nz - 1) * row + q); air(q); } while (n) { const q = todo[--n], i = q % nx, j = Math.floor(q / nx) % ny; if (i) air(q - 1); if (i < nx - 1) air(q + 1); if (j) air(q - nx); if (j < ny - 1) air(q + nx); if (q >= row) air(q - row); if (q < N - row) air(q + row); }
  for (let q = 0; q < N; q++) G[q] = G[q] === 2 ? 0 : 1;
  // Cells that touch only along an edge or at a corner are joined, so that every edge of the surface has two faces.
  const D = [1, nx, row], X = nx - 1, Y = ny - 1, Z = nz - 1; for (let more = true, turn = 0; more && turn < 12; turn++) {
    more = false; for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0, q = k * row + j * nx; i < X; i++, q++) {
      const s = G[q] + G[q + 1] + G[q + nx] + G[q + nx + 1] + G[q + row] + G[q + row + 1] + G[q + row + nx] + G[q + row + nx + 1]; if (s < 2 || s > 7) continue;
      for (let a = 0; a < 3; a++) { const u = D[a], v = D[(a + 1) % 3], w = D[(a + 2) % 3]; for (const e of [q, q + w]) { if (G[e] && G[e + u + v] && !G[e + u] && !G[e + v]) { G[e + u] = 1; more = true; } else if (G[e + u] && G[e + v] && !G[e] && !G[e + u + v]) { G[e] = 1; more = true; } } }
      for (let a = 0; a < 4; a++) { const p = q + (a & 1 ? 1 : 0) + (a & 2 ? nx : 0), r = q + (a & 1 ? 0 : 1) + (a & 2 ? 0 : nx) + row, t = G[q] + G[q + 1] + G[q + nx] + G[q + nx + 1] + G[q + row] + G[q + row + 1] + G[q + row + nx] + G[q + row + nx + 1]; if (t === 2 && G[p] && G[r]) { G[p + row] = 1; G[r + (a & 1 ? 1 : -1)] = 1; more = true; } else if (t === 6 && !G[p] && !G[r]) { G[p] = 1; more = true; } }
    }
  }
  // The sides of the solid cells that lie at the air, two faces each.
  const at = new Map(), Q = [], I = [], mx = nx + 1, my = ny + 1, vert = (i, j, k) => { const e = (k * my + j) * mx + i; let v = at.get(e); if (v === undefined) { v = Q.length / 3; at.set(e, v); Q.push(i, j, k); } return v; }, quad = (a, b, d, e) => I.push(a, b, d, a, d, e);
  for (let k = 1; k < Z; k++) for (let j = 1; j < Y; j++) for (let i = 1, q = k * row + j * nx + 1; i < X; i++, q++) {
    if (!G[q]) continue; const v = (a, b, d) => vert(i + a, j + b, k + d);
    if (!G[q + 1]) quad(v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)); if (!G[q - 1]) quad(v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0)); if (!G[q + nx]) quad(v(0, 1, 0), v(0, 1, 1), v(1, 1, 1), v(1, 1, 0));
    if (!G[q - nx]) quad(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)); if (!G[q + row]) quad(v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)); if (!G[q - row]) quad(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0));
  }
  // The steps of the cells are smoothed: every corner goes to the middle of the ones beside it, by 0.7 of a cell at most.
  const m = Q.length, W = Float32Array.from(Q), sum = new Float32Array(m), cnt = new Uint16Array(m / 3); for (let turn = 0; turn < 4; turn++) {
    sum.fill(0); cnt.fill(0); for (let f = 0; f < I.length; f += 6) { const q = [I[f], I[f + 1], I[f + 2], I[f + 5]]; for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4]; for (let d = 0; d < 3; d++) sum[3 * a + d] += W[3 * b + d]; cnt[a]++; } }
    for (let v = 0; v < m; v++) W[v] = Math.max(Q[v] - 0.7, Math.min(Q[v] + 0.7, sum[v] / cnt[Math.floor(v / 3)]));
  }
  for (let v = 0; v < m; v++) W[v] = W[v] * c + o[v % 3]; return { P: W, I: Uint32Array.from(I), c };
}
