// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools site-model writers: Rhino .3dm (rhino3dm.js, loaded on first use), DXF R12 with layers, polyface meshes
// and tree blocks, OBJ with groups, GeoTIFF (float32, EPSG:4326), and laser-cut plate sheets (SVG / DXF).
// Scene X = {
//   note, P(x, y, z) → [X, Y, Z] (local or UTM),
//   layers: [[path, [r, g, b]]]                       paths use '::' for sub-layers, e.g. 'Terrain::Contours'
//   meshes: [{ name, layer, pos: Float64Array xyz, idx: Uint32Array }],
//   lines:  [{ layer, pts: [[x, y, z]], closed, name }],
//   points: [{ layer, p: [x, y, z], name }],
//   blocks: { NAME: { layer, pos, idx } } unit geometry, inserts: [{ block, layer, p: [x, y, z], s: [sx, sy, sz] }] }
(function () {
const RHINO = 'https://cdn.jsdelivr.net/npm/rhino3dm@8.35.0/';
let rhinoP = null;
// The script is loaded once; each export gets a fresh module instance, so no file meets the memory of the one before.
// Not older than 8.32: up to 8.17 the library broke its own memory when a block definition was added, and on some sites
// the file then ended in "memory access out of bounds" (tests/unit-writers.js adds many blocks to see it).
function rhinoFactory() {
  const SRI = 'sha384-FSbOk/pgN9XjMde8llv82JExiRi9nVcf/oMtVcKSlMZUfVQLiabP/PJxPKtubfwA';   // the exact 8.35.0 file
  if (!rhinoP && typeof document === 'undefined') rhinoP = fetch(RHINO + 'rhino3dm.min.js', { integrity: SRI, credentials: 'omit' })   // in a worker there is no script tag
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then(t => { importScripts(URL.createObjectURL(new Blob([t], { type: 'text/javascript' }))); return self.rhino3dm; })
    .catch(e => { throw Object.assign(e, { why: 'The Rhino file library could not be loaded. Check the connection or use DXF.' }); });
  if (!rhinoP) rhinoP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = RHINO + 'rhino3dm.min.js'; s.crossOrigin = 'anonymous';
    s.integrity = SRI;
    s.onload = () => res(window.rhino3dm);
    s.onerror = () => rej(Object.assign(new Error('rhino3dm'), { why: 'The Rhino file library could not be loaded. Check the connection or use DXF.' }));
    document.head.appendChild(s);
  });
  rhinoP.catch(() => { rhinoP = null; });
  return rhinoP;
}
// The .wasm the script would fetch itself is fetched here instead, checked against its SHA-384, and handed over.
let wasmP = null;
const rhinoWasm = () => wasmP || (wasmP = fetch(RHINO + 'rhino3dm.wasm', { integrity: 'sha384-oyV4iIMpKuuriRSzJc0VOcjQtQhYNLkOxaT6SxdnfoSh0/ou6vcbA3uZuQ4MO2OE', credentials: 'omit' })
  .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
  .catch(e => { wasmP = null; throw Object.assign(e, { why: 'The Rhino file library could not be loaded. Check the connection or use DXF.' }); }));
const rhino = () => Promise.all([rhinoFactory(), rhinoWasm()]).then(([f, wasmBinary]) => f({ wasmBinary, locateFile: n => RHINO + n }));

async function write3dm(X) {
  const rh = await rhino(), doc = new rh.File3dm();
  const idx = {}, own = new Map(X.layers);
  X.layers.forEach(([path]) => {
    const parts = path.split('::'); let parent = null, acc = '';
    parts.forEach(name => {
      acc = acc ? acc + '::' + name : name;
      if (idx[acc] == null) {
        // A parent made for its first sub-layer takes its own colour when it has one, else a neutral grey.
        const c = own.get(acc) || [128, 128, 128], L = new rh.Layer(); L.name = name; L.color = { r: c[0], g: c[1], b: c[2], a: 255 };
        if (parent != null) L.parentLayerId = doc.layers().findIndex(parent).id;
        idx[acc] = doc.layers().add(L);
      }
      parent = idx[acc];
    });
  });
  const attr = (layer, name) => { const a = new rh.ObjectAttributes(); a.layerIndex = idx[layer] != null ? idx[layer] : 0; if (name) a.name = String(name).slice(0, 120); return a; };
  const mesh = (pos, ix, P) => {
    // Ask the mesh for its vertex and face lists on every call, and delete the wrapper at once: left undeleted, one per
    // vertex and face, they fill the memory of the library.
    const m = new rh.Mesh(), use = (list, f) => { f(list); list.delete(); };
    for (let i = 0; i < pos.length; i += 3) { const q = P(pos[i], pos[i + 1], pos[i + 2]); use(m.vertices(), v => v.add(q[0], q[1], q[2])); }
    for (let i = 0; i < ix.length; i += 3) use(m.faces(), f => f.addTriFace(ix[i], ix[i + 1], ix[i + 2]));
    use(m.normals(), n => n.computeNormals()); m.compact(); return m;
  };
  // The document keeps its own copies, so every temporary wasm object is freed once added: tens of thousands of
  // leaked attributes and transforms (one per tree) used to exhaust the wasm heap and crash the page on large sites.
  const add = (geo, a) => { doc.objects().add(geo, a); geo.delete(); a.delete(); };
  X.meshes.forEach(m => { if (m.idx.length) add(mesh(m.pos, m.idx, X.P), attr(m.layer, m.name)); });
  // NURBS: a cubic surface whose control points are the ground grid (thinned to at most 200 a side), clamped at
  // the edges so it meets the square; buildings as closed extrusions of their footprints (holes as inner profiles).
  (X.surfaces || []).forEach(sf => {
    const k = Math.max(1, Math.ceil((sf.n - 1) / 199)), idx = []; for (let i = 0; i < sf.n; i += k) idx.push(i); if (idx[idx.length - 1] !== sf.n - 1) idx.push(sf.n - 1);
    const c = idx.length, ns = rh.NurbsSurface.create(3, false, 4, 4, c, c);
    idx.forEach((i, a) => idx.forEach((j, b) => { const q = X.P(-sf.half + i * sf.step, -sf.half + j * sf.step, sf.z[j * sf.n + i]); ns.points().set(a, b, [q[0], q[1], q[2], 1]); }));
    for (let t = 0; t < c + 2; t++) { const v = Math.min(Math.max(t - 2, 0), c - 3); ns.knotsU().set(t, v); ns.knotsV().set(t, v); }
    add(ns, attr(sf.layer, sf.name));
  });
  (X.extrusions || []).forEach(e => {
    // The plane is given, level at the first corner: the one the library finds by itself turns with the outline, and a
    // clockwise one would go down instead of up. A courtyard is only taken in the coordinates of that plane, at height 0.
    const o = X.P(e.outer[0][0], e.outer[0][1], e.z0);
    const curve = (r, a) => { const pl = new rh.Polyline(r.length + 1); [...r, r[0]].forEach(p => { const q = X.P(p[0], p[1], e.z0); pl.add(q[0] - a[0], q[1] - a[1], q[2] - a[2]); }); const cv = pl.toPolylineCurve(); pl.delete(); return cv; };
    const oc = curve(e.outer, [0, 0, 0]), ex = rh.Extrusion.createWithPlane(oc, { origin: o, xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1] }, e.z1 - e.z0, true); oc.delete();
    if (!ex) return;
    (e.holes || []).forEach(h => { const hc = curve(h, o); try { ex.addInnerProfile(hc); } catch (err) {} hc.delete(); });
    add(ex, attr(e.layer, e.name));
  });
  X.lines.forEach(l => {
    if (l.pts.length < 2) return;
    const pl = new rh.Polyline(l.pts.length + 1);
    l.pts.forEach(p => { const q = X.P(p[0], p[1], p[2]); pl.add(q[0], q[1], q[2]); });
    if (l.closed) { const q = X.P(...l.pts[0]); pl.add(q[0], q[1], q[2]); }
    add(pl.toPolylineCurve(), attr(l.layer, l.name)); pl.delete();
  });
  X.points.forEach(pt => { const q = X.P(...pt.p), a = attr(pt.layer, pt.name); doc.objects().addPoint(q, a); a.delete(); });
  const ids = {};
  Object.entries(X.blocks || {}).forEach(([name, b]) => {
    doc.instanceDefinitions().add(name, 'a_tools ' + name.toLowerCase(), '', '', [0, 0, 0], [mesh(b.pos, b.idx, (x, y, z) => [x, y, z])], [attr(b.layer)]);
    ids[name] = doc.instanceDefinitions().get(doc.instanceDefinitions().count - 1).id;
  });
  (X.inserts || []).forEach(t => {
    const q = X.P(...t.p), xf = rh.Transform.identity();
    xf.m00 = t.s[0]; xf.m11 = t.s[1]; xf.m22 = t.s[2]; xf.m03 = q[0]; xf.m13 = q[1]; xf.m23 = q[2];
    add(new rh.InstanceReference(ids[t.block], xf), attr(t.layer)); xf.delete();
  });
  doc.settings().modelUnitSystem = rh.UnitSystem.Meters; doc.settings().modelBasepoint = [0, 0, 0];
  // Rhino's location of the model (Document Properties › Location, used by sun and climate plug-ins): the site point,
  // its model coordinates and true north.
  if (X.site) try {
    const ea = doc.settings().earthAnchorPoint, b = X.P(0, 0, 0), nn = X.north || [0, 1];
    ea.earthBasepointLatitude = X.site.lat; ea.earthBasepointLongitude = X.site.lng; ea.earthBasepointElevation = 0;
    ea.modelBasePoint = [b[0], b[1], 0]; ea.modelNorth = [nn[0], nn[1], 0]; ea.modelEast = [nn[1], -nn[0], 0];
    ea.name = X.title || 'Site'; doc.settings().earthAnchorPoint = ea;
  } catch (err) {}
  // Archive version 7, so that Rhino 7 and newer open the file (rhino3dm on its own writes the version it was made for, 8).
  const opt = new rh.File3dmWriteOptions(); opt.version = 7;
  const bytes = doc.toByteArrayOptions(opt); opt.delete();
  return bytes;
}

// ---------- Lighter meshes and lines for the files ----------
// The ground grid z[j * n + i] as a mesh with large triangles where the ground is even, never more than tol (metres)
// above or below any grid point: right triangles halved where needed, in blocks of up to 64 cells. An edge is split for
// both of its triangles or for neither, so there are no cracks. → { pos, idx }, faces counter-clockwise from above.
function gridMesh(z, n, step, half, tol = 0.05) {
  let S = 1; while (S < 64 && (n - 1) % (2 * S) === 0) S *= 2;
  const count = 2 * S * S - 2, parents = count - S * S, co = new Uint16Array(4 * Math.max(0, count));
  for (let i = 0; i < count; i++) {   // the hypotenuse ends a, b of every triangle of one block, parents first
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = S; else ax = ay = cy = S;
    while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
      cx = mx; cy = my; }
    co.set([ax, ay, bx, by], 4 * i);
  }
  // err[k]: how far the ground may lie from the triangles that have grid point k in the middle of their long edge, if
  // they are not split there. Level by level across all blocks, smallest first, so shared edges are complete.
  const err = new Float32Array(n * n), at = (x, y) => y * n + x;
  for (let level = Math.floor(Math.log2(Math.max(2, count + 1))); level >= 1; level--) {
    for (let y0 = 0; y0 + S < n; y0 += S) for (let x0 = 0; x0 + S < n; x0 += S) {
      for (let i = (1 << level) - 2; i < Math.min(count, (2 << level) - 2); i++) {
        const ax = x0 + co[4 * i], ay = y0 + co[4 * i + 1], bx = x0 + co[4 * i + 2], by = y0 + co[4 * i + 3];
        const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, m = at(mx, my);
        let e = Math.abs((z[at(ax, ay)] + z[at(bx, by)]) / 2 - z[m]);
        if (i < parents) e += Math.max(err[at((ax + cx) >> 1, (ay + cy) >> 1)], err[at((bx + cx) >> 1, (by + cy) >> 1)]);
        if (e > err[m]) err[m] = e;
      }
    }
  }
  const vert = new Int32Array(n * n).fill(-1), pos = [], idx = [];
  const v = (x, y) => { const k = at(x, y); if (vert[k] < 0) { vert[k] = pos.length / 3; pos.push(-half + x * step, -half + y * step, z[k]); } return vert[k]; };
  const tri = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[at(mx, my)] > tol) { tri(cx, cy, ax, ay, mx, my); tri(bx, by, cx, cy, mx, my); return; }
    const up = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay) > 0;
    idx.push(v(ax, ay), up ? v(bx, by) : v(cx, cy), up ? v(cx, cy) : v(bx, by));
  };
  for (let y = 0; y + S < n; y += S) for (let x = 0; x + S < n; x += S) { tri(x, y, x + S, y + S, x + S, y); tri(x + S, y + S, x, y, x, y + S); }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}
// A line [[x, y, z]] without the points that lie within tol (metres) of the line through their neighbours
// (Douglas-Peucker in 3D). A closed line stays closed.
function thinLine(pts, closed = false, tol = 0.05) {
  if (pts.length < 3) return pts;
  const P = closed ? [...pts, pts[0]] : pts, keep = new Uint8Array(P.length), st = [[0, P.length - 1]];
  keep[0] = keep[P.length - 1] = 1;
  while (st.length) {
    const [a, b] = st.pop(), p = P[a], d = [P[b][0] - p[0], P[b][1] - p[1], (P[b][2] || 0) - (p[2] || 0)], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    let far = tol * tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const w = [P[i][0] - p[0], P[i][1] - p[1], (P[i][2] || 0) - (p[2] || 0)], t = l ? Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / l)) : 0;
      const s = (w[0] - t * d[0]) ** 2 + (w[1] - t * d[1]) ** 2 + (w[2] - t * d[2]) ** 2;
      if (s > far) { far = s; at = i; }
    }
    if (at >= 0) { keep[at] = 1; st.push([a, at], [at, b]); }
  }
  const out = P.filter((_, i) => keep[i]); if (closed) out.pop();
  return closed && out.length < 3 ? pts : out;
}

// ---------- DXF (R12) ----------
const f3 = v => (Math.round(v * 1000) / 1000).toString();
// AutoCAD reads this R12 file strictly: a layer name may hold only letters, digits, _ and -, so a space is turned into _.
const dxfName = p => p.replace(/::/g, '-').replace(/[^A-Za-z0-9_\-]/g, '_');
// An R12 layer name holds at most 31 characters (a longer one makes AutoCAD stop with "Improper table entry name"): cut it, and keep the names unique.
function layerNamer() {
  const by = new Map(), used = new Set();
  return p => {
    if (by.has(p)) return by.get(p);
    const base = dxfName(p); let n = base.slice(0, 31), k = 1;
    while (used.has(n.toUpperCase())) { const sfx = '_' + (++k); n = base.slice(0, 31 - sfx.length) + sfx; }
    used.add(n.toUpperCase()); by.set(p, n); return n;
  };
}
// Nearest AutoCAD colour index for an RGB colour (greys and a few hues are enough for layer colours).
function aci([r, g, b]) {
  const pal = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [8, 128, 128, 128], [9, 192, 192, 192],
    [250, 51, 51, 51], [251, 80, 80, 80], [252, 105, 105, 105], [253, 130, 130, 130], [254, 190, 190, 190], [255, 255, 255, 255],
    [30, 255, 127, 0], [52, 255, 223, 127], [82, 95, 191, 0], [92, 63, 127, 0], [134, 0, 127, 191], [142, 76, 153, 204], [152, 63, 95, 127], [171, 0, 63, 255]];
  let best = 7, bd = Infinity; pal.forEach(([c, R, G, B]) => { const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (d < bd) { bd = d; best = c; } }); return best;
}
function polyface(o, layer, pos, ix, P) {
  // R12 polyface meshes hold at most 32767 vertices and 32767 faces (both counts are 16-bit): split into chunks of at most 32000 of each.
  let start = 0;
  while (start < ix.length) {
    const map = new Map(), verts = [], faces = [];
    let k = start;
    for (; k < ix.length; k += 3) {
      const need = [ix[k], ix[k + 1], ix[k + 2]].filter(v => !map.has(v)).length;
      if (verts.length + need > 32000 || faces.length >= 32000) break;
      faces.push([ix[k], ix[k + 1], ix[k + 2]].map(v => { if (!map.has(v)) { map.set(v, verts.length + 1); verts.push(v); } return map.get(v); }));
    }
    o.push('0', 'POLYLINE', '8', layer, '66', '1', '10', '0', '20', '0', '30', '0', '70', '64', '71', String(verts.length), '72', String(faces.length));
    verts.forEach(v => { const q = P(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); o.push('0', 'VERTEX', '8', layer, '10', f3(q[0]), '20', f3(q[1]), '30', f3(q[2]), '70', '192'); });
    faces.forEach(fc => o.push('0', 'VERTEX', '8', layer, '10', '0', '20', '0', '30', '0', '70', '128', '71', String(fc[0]), '72', String(fc[1]), '73', String(fc[2])));
    o.push('0', 'SEQEND', '8', layer);
    start = k;
  }
}
// The drawing extents and the opening view of an R12 file, so it opens in plan with everything in sight (without them
// AutoCAD opens on its own default view). The size is known only when the drawing is written: put header (in HEADER) and
// table (first in TABLES) into the list, call grow for every point, then fill sets the values. One view height has to suit
// windows of different shapes: it shows the whole width in a window at least 1.7 times as wide as it is tall.
function dxfView() {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], v = k => ({ view: k });
  const header = ['9', '$EXTMIN', '10', v('x0'), '20', v('y0'), '30', v('z0'), '9', '$EXTMAX', '10', v('x1'), '20', v('y1'), '30', v('z1'), '9', '$LIMMIN', '10', v('x0'), '20', v('y0'), '9', '$LIMMAX', '10', v('x1'), '20', v('y1')];
  const table = ['0', 'TABLE', '2', 'VPORT', '70', '1', '0', 'VPORT', '2', '*ACTIVE', '70', '0', '10', '0', '20', '0', '11', '1', '21', '1', '12', v('cx'), '22', v('cy'), '13', '0', '23', '0', '14', '10', '24', '10', '15', '10', '25', '10',
    '16', '0', '26', '0', '36', '1', '17', '0', '27', '0', '37', '0', '40', v('h'), '41', '1.7', '42', '50', '43', '0', '44', '0', '50', '0', '51', '0', '71', '0', '72', '100', '73', '1', '74', '3', '75', '0', '76', '0', '77', '0', '78', '0', '0', 'ENDTAB'];
  return { header, table,
    grow: (x, y, z) => { if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y; if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z; },
    fill: o => {
      if (!(hi[0] >= lo[0])) { lo.fill(0); hi.fill(1); }
      const s = { x0: lo[0], y0: lo[1], z0: lo[2], x1: hi[0], y1: hi[1], z1: hi[2], cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2, h: 1.05 * Math.max(hi[1] - lo[1], (hi[0] - lo[0]) / 1.7, 1e-3) };
      for (let i = 0, left = header.length + table.length; i < o.length && left; i++) if (o[i].view) { o[i] = f3(s[o[i].view]); left--; }
    } };
}
function writeDxf(X) {
  const dxfName = layerNamer(), view = dxfView(), P = (x, y, z) => { const q = X.P(x, y, z); view.grow(q[0], q[1], q[2]); return q; };
  const o = ['999', X.note, '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '6', ...view.header, '0', 'ENDSEC'];
  o.push('0', 'SECTION', '2', 'TABLES', ...view.table, '0', 'TABLE', '2', 'LAYER', '70', String(X.layers.length + 1));
  o.push('0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS');
  X.layers.forEach(([p, c]) => o.push('0', 'LAYER', '2', dxfName(p), '70', '0', '62', String(aci(c)), '6', 'CONTINUOUS'));
  o.push('0', 'ENDTAB', '0', 'ENDSEC');
  o.push('0', 'SECTION', '2', 'BLOCKS');
  const size = {};   // of each block, for the extents of its copies
  Object.entries(X.blocks || {}).forEach(([name, b]) => {
    const s = size[name] = [0, 1, 2].map(() => [Infinity, -Infinity]); for (let i = 0; i < b.pos.length; i++) { const r = s[i % 3], v = b.pos[i]; if (v < r[0]) r[0] = v; if (v > r[1]) r[1] = v; }
    o.push('0', 'BLOCK', '8', '0', '2', name, '70', '0', '10', '0', '20', '0', '30', '0', '3', name);
    polyface(o, '0', b.pos, b.idx, (x, y, z) => [x, y, z]);   // layer 0 inside a block takes the insert's layer
    o.push('0', 'ENDBLK', '8', '0');
  });
  o.push('0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  X.meshes.forEach(m => polyface(o, dxfName(m.layer), m.pos, m.idx, P));
  X.lines.forEach(l => {
    if (l.pts.length < 2) return; const L = dxfName(l.layer);
    o.push('0', 'POLYLINE', '8', L, '66', '1', '10', '0', '20', '0', '30', '0', '70', l.closed ? '9' : '8');
    l.pts.forEach(p => { const q = P(p[0], p[1], p[2]); o.push('0', 'VERTEX', '8', L, '10', f3(q[0]), '20', f3(q[1]), '30', f3(q[2]), '70', '32'); });
    o.push('0', 'SEQEND', '8', L);
  });
  X.points.forEach(pt => { const q = P(...pt.p); o.push('0', 'POINT', '8', dxfName(pt.layer), '10', f3(q[0]), '20', f3(q[1]), '30', f3(q[2])); });
  (X.inserts || []).forEach(t => { const q = P(...t.p), s = size[t.block]; if (s) [0, 1].forEach(e => view.grow(...q.map((v, a) => v + s[a][e] * t.s[a]))); o.push('0', 'INSERT', '8', dxfName(t.layer), '2', t.block, '10', f3(q[0]), '20', f3(q[1]), '30', f3(q[2]), '41', f3(t.s[0]), '42', f3(t.s[1]), '43', f3(t.s[2])); });
  o.push('0', 'ENDSEC', '0', 'EOF');
  view.fill(o);
  return o.join('\n') + '\n';
}

// ---------- OBJ (Y up, north is −Z) ----------
function writeObj(X) {
  const out = ['# ' + X.note, '# metres, Y up, north is -Z'], v = [];
  let n = 1;
  const put = (name, layer, pos, ix, P) => {
    out.push('o ' + name.replace(/\s+/g, '_'), 'g ' + dxfName(layer));
    for (let i = 0; i < pos.length; i += 3) { const q = P(pos[i], pos[i + 1], pos[i + 2]); out.push(`v ${f3(q[0])} ${f3(q[2])} ${f3(-q[1])}`); }
    for (let i = 0; i < ix.length; i += 3) out.push(`f ${ix[i] + n} ${ix[i + 1] + n} ${ix[i + 2] + n}`);
    n += pos.length / 3;
  };
  X.meshes.forEach(m => put(m.name, m.layer, m.pos, m.idx, X.P));
  // Trees: copies of the block geometry.
  insertMeshes(X).forEach(m => put(m.name, m.layer, m.pos, m.idx, X.P));
  // Lines: an object of their own for each layer, or they would belong to the last building.
  let on = null;
  X.lines.forEach(l => {
    if (l.pts.length < 2) return;
    if (l.layer !== on) { on = l.layer; out.push('o ' + dxfName(on).replace(/\s+/g, '_'), 'g ' + dxfName(on)); }
    l.pts.forEach(p => { const q = X.P(p[0], p[1], p[2]); out.push(`v ${f3(q[0])} ${f3(q[2])} ${f3(-q[1])}`); });
    const ids = l.pts.map((_, i) => n + i); if (l.closed) ids.push(n);
    out.push('l ' + ids.join(' ')); n += l.pts.length;
  });
  return out.join('\n') + '\n';
}

// ---------- Shared pieces of the newer writers (glTF, Collada, 3MF, IFC) ----------
// Trees and other inserts as one mesh per block and layer, in scene coordinates (as the OBJ writes them).
function insertMeshes(X) {
  const by = {};
  (X.inserts || []).forEach(t => (by[t.block + '|' + t.layer] = by[t.block + '|' + t.layer] || []).push(t));
  return Object.entries(by).map(([key, list]) => {
    const [name, layer] = key.split('|'), b = X.blocks[name], nv = b.pos.length / 3;
    const pos = new Float64Array(list.length * b.pos.length), idx = new Uint32Array(list.length * b.idx.length);
    list.forEach((t, k) => {
      for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) pos[k * nv * 3 + 3 * i + c] = t.p[c] + b.pos[3 * i + c] * t.s[c];
      for (let i = 0; i < b.idx.length; i++) idx[k * b.idx.length + i] = b.idx[i] + k * nv;
    });
    return { name: name.toLowerCase() + 's', layer, pos, idx, count: list.length };
  });
}
// The scene's points near 0, 0: with UTM chosen, X.P gives full eastings and northings, which float32 files (glTF,
// 3MF) and most modelling programs cannot hold to the millimetre, so these writers take X.origin off and record it.
const centred = X => { const o = X.origin || [0, 0]; return (x, y, z) => { const q = X.P(x, y, z); return [q[0] - o[0], q[1] - o[1], q[2]]; }; };
// Vertices that share a position (to 0.1 mm) become one: closed solids for 3MF and IFC. tris: [[[x, y, z] × 3]].
function weld(tris, round = 1e4) {
  const map = new Map(), pos = [], idx = [];
  tris.forEach(t => t.forEach(p => {
    const k = Math.round(p[0] * round) + ',' + Math.round(p[1] * round) + ',' + Math.round(p[2] * round);
    let i = map.get(k); if (i == null) { i = pos.length / 3; map.set(k, i); pos.push(p[0], p[1], p[2]); }
    idx.push(i);
  }));
  // Drop triangles that welding made degenerate.
  const out = []; for (let i = 0; i < idx.length; i += 3) if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) out.push(idx[i], idx[i + 1], idx[i + 2]);
  return { pos, idx: out };
}
const trisOf = (pos, idx, P) => { const t = []; for (let i = 0; i < idx.length; i += 3) t.push([0, 1, 2].map(c => P(pos[3 * idx[i + c]], pos[3 * idx[i + c] + 1], pos[3 * idx[i + c] + 2]))); return t; };
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const leaf = path => path.split('::').pop();
const colourOf = (X, path) => { const l = X.layers.find(([p]) => p === path); return l ? l[1] : [200, 200, 200]; };

// ---------- glTF 2.0 binary (.glb): metres, Y up, north is −Z; a material per layer, a node per layer ----------
function writeGlb(X) {
  const P = centred(X), lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const J = { asset: { version: '2.0', generator: 'a_tools Site Model', copyright: X.credit || '' }, scene: 0, scenes: [{ name: X.title || 'Site', nodes: [0] }],
    nodes: [{ name: X.title || 'Site', children: [], extras: { note: X.note, crs: X.crs || 'local', origin: X.origin || [0, 0], units: 'metres', up: 'Y', north: '-Z' } }],
    meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] };
  const bin = []; let len = 0;
  const view = (arr, target) => { const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); J.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: b.length, ...(target ? { target } : {}) }); bin.push(b); len += b.length; const pad = (4 - len % 4) % 4; if (pad) { bin.push(new Uint8Array(pad)); len += pad; } return J.bufferViews.length - 1; };
  const acc = (arr, type, ctype, target, mm) => { J.accessors.push({ bufferView: view(arr, target), componentType: ctype, count: arr.length / (type === 'VEC3' ? 3 : 1), type, ...(mm || {}) }); return J.accessors.length - 1; };
  const v3 = (pos, P2) => { const out = new Float32Array(pos.length), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) { const q = P2(pos[i], pos[i + 1], pos[i + 2]), g = [q[0], q[2], -q[1]]; for (let c = 0; c < 3; c++) { out[i + c] = g[c]; mn[c] = Math.min(mn[c], out[i + c]); mx[c] = Math.max(mx[c], out[i + c]); } }
    return { arr: out, mm: { min: mn, max: mx } }; };
  const mats = {}, mat = path => { if (mats[path] == null) { const c = colourOf(X, path); J.materials.push({ name: path.replace(/::/g, ' / '), pbrMetallicRoughness: { baseColorFactor: [lin(c[0]), lin(c[1]), lin(c[2]), 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true }); mats[path] = J.materials.length - 1; } return mats[path]; };
  const groups = {}, group = path => {
    if (groups[path] != null) return groups[path];
    const parts = path.split('::'), parent = parts.length > 1 ? group(parts.slice(0, -1).join('::')) : 0;
    J.nodes.push({ name: parts[parts.length - 1], children: [] }); const k = J.nodes.length - 1; J.nodes[parent].children.push(k); return (groups[path] = k);
  };
  const node = (path, nd) => { const gk = group(path); J.nodes.push(nd); J.nodes[gk].children.push(J.nodes.length - 1); };
  // Smooth where the mesh shares vertices (the ground), flat where it does not (buildings: a corner per face).
  const normals = (a, ix) => { const n = new Float32Array(a.length);
    for (let i = 0; i < ix.length; i += 3) { const [p, q, r] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], ux = a[q] - a[p], uy = a[q + 1] - a[p + 1], uz = a[q + 2] - a[p + 2], wx = a[r] - a[p], wy = a[r + 1] - a[p + 1], wz = a[r + 2] - a[p + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; [p, q, r].forEach(o => { n[o] += nx; n[o + 1] += ny; n[o + 2] += nz; }); }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; if (!(l > 1e-12)) n[i + 1] = 1; } return n; };
  [...X.meshes, ...insertMeshes(X)].forEach(m => {
    if (!m.idx.length) return;
    const p = v3(m.pos, P), ix = m.idx instanceof Uint32Array ? m.idx : Uint32Array.from(m.idx);
    J.meshes.push({ name: m.name, primitives: [{ attributes: { POSITION: acc(p.arr, 'VEC3', 5126, 34962, p.mm), NORMAL: acc(normals(p.arr, ix), 'VEC3', 5126, 34962) }, indices: acc(Uint32Array.from(ix), 'SCALAR', 5125, 34963), material: mat(m.layer) }] });
    node(m.layer, { name: m.name, mesh: J.meshes.length - 1, ...(m.props ? { extras: m.props } : {}) });
  });
  // Lines: one LINES primitive per layer; points: named empties for labels, a POINTS primitive for the rest.
  const byL = {}; X.lines.forEach(l => { if (l.pts.length > 1) (byL[l.layer] = byL[l.layer] || []).push(l); });
  Object.entries(byL).forEach(([L, ls]) => {
    const pos = [], ix = []; ls.forEach(l => { const s = pos.length / 3; l.pts.forEach(q => pos.push(q[0], q[1], q[2] || 0)); for (let i = 0; i + 1 < l.pts.length; i++) ix.push(s + i, s + i + 1); if (l.closed) ix.push(s + l.pts.length - 1, s); });
    const p = v3(pos, P);
    J.meshes.push({ name: leaf(L) + ' lines', primitives: [{ attributes: { POSITION: acc(p.arr, 'VEC3', 5126, 34962, p.mm) }, indices: acc(Uint32Array.from(ix), 'SCALAR', 5125, 34963), material: mat(L), mode: 1 }] });
    node(L, { name: leaf(L) + ' lines', mesh: J.meshes.length - 1 });
  });
  const byP = {}; X.points.forEach(pt => (byP[pt.layer] = byP[pt.layer] || []).push(pt));
  Object.entries(byP).forEach(([L, pts]) => {
    if (/^Labels/.test(L)) { pts.forEach(pt => { const q = P(...pt.p); node(L, { name: pt.name || 'label', translation: [q[0], q[2], -q[1]] }); }); return; }
    const p = v3(pts.flatMap(pt => pt.p), P);
    J.meshes.push({ name: leaf(L) + ' points', primitives: [{ attributes: { POSITION: acc(p.arr, 'VEC3', 5126, 34962, p.mm) }, material: mat(L), mode: 0 }] });
    node(L, { name: leaf(L) + ' points', mesh: J.meshes.length - 1 });
  });
  J.buffers[0].byteLength = len;
  const js = new TextEncoder().encode(JSON.stringify(J)), jl = js.length + (4 - js.length % 4) % 4, total = 12 + 8 + jl + 8 + len;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + jl);
  dv.setUint32(20 + jl, len, true); dv.setUint32(24 + jl, 0x004E4942, true);
  let o = 28 + jl; bin.forEach(b => { out.set(b, o); o += b.length; });
  return out.buffer;
}

// ---------- COLLADA 1.4.1 (.dae) for SketchUp: metres, Z up; a material per layer, a node per layer ----------
function writeDae(X) {
  const P = centred(X), now = new Date().toISOString().replace(/\.\d+Z$/, 'Z'), geo = [], mats = {}, nodes = { '': { name: X.title || 'Site', kids: [], items: [] } };
  const mat = path => { if (mats[path] == null) mats[path] = Object.keys(mats).length; return 'm' + mats[path]; };
  const group = path => { if (nodes[path]) return nodes[path]; const parts = path.split('::'), par = group(parts.slice(0, -1).join('::')); nodes[path] = { name: parts[parts.length - 1], kids: [], items: [] }; par.kids.push(nodes[path]); return nodes[path]; };
  const src = (id, pos) => { const a = []; for (let i = 0; i < pos.length; i += 3) { const q = P(pos[i], pos[i + 1], pos[i + 2]); a.push(f3(q[0]), f3(q[1]), f3(q[2])); }
    return `<source id="${id}-p"><float_array id="${id}-pa" count="${a.length}">${a.join(' ')}</float_array><technique_common><accessor source="#${id}-pa" count="${a.length / 3}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="${id}-v"><input semantic="POSITION" source="#${id}-p"/></vertices>`; };
  const add = (layer, name, body) => { const id = 'g' + geo.length, m = mat(layer); geo.push(`<geometry id="${id}" name="${xmlEsc(name)}"><mesh>${body(id, m)}</mesh></geometry>`); group(layer).items.push({ id, name, m }); };
  [...X.meshes, ...insertMeshes(X)].forEach(m => { if (m.idx.length) add(m.layer, m.name, (id, mt) => src(id, m.pos) + `<triangles material="${mt}" count="${m.idx.length / 3}"><input semantic="VERTEX" source="#${id}-v" offset="0"/><p>${Array.prototype.join.call(m.idx, ' ')}</p></triangles>`); });
  const byL = {}; X.lines.forEach(l => { if (l.pts.length > 1) (byL[l.layer] = byL[l.layer] || []).push(l); });
  Object.entries(byL).forEach(([L, ls]) => {
    const pos = [], ix = []; ls.forEach(l => { const s = pos.length / 3; l.pts.forEach(q => pos.push(q[0], q[1], q[2] || 0)); for (let i = 0; i + 1 < l.pts.length; i++) ix.push(s + i, s + i + 1); if (l.closed) ix.push(s + l.pts.length - 1, s); });
    add(L, leaf(L) + ' lines', (id, mt) => src(id, pos) + `<lines material="${mt}" count="${ix.length / 2}"><input semantic="VERTEX" source="#${id}-v" offset="0"/><p>${ix.join(' ')}</p></lines>`);
  });
  const fx = Object.entries(mats).map(([path, k]) => { const c = colourOf(X, path).map(v => (v / 255).toFixed(4)).join(' ');
    return `<effect id="e${k}"><profile_COMMON><technique sid="common"><lambert><diffuse><color sid="diffuse">${c} 1</color></diffuse></lambert></technique></profile_COMMON></effect>`; });
  const ml = Object.entries(mats).map(([path, k]) => `<material id="m${k}" name="${xmlEsc(path.replace(/::/g, ' - '))}"><instance_effect url="#e${k}"/></material>`);
  let nid = 0;
  const nodeXml = nd => `<node id="n${nid++}" name="${xmlEsc(nd.name)}">` + nd.items.map(it => `<node id="n${nid++}" name="${xmlEsc(it.name)}"><instance_geometry url="#${it.id}"><bind_material><technique_common><instance_material symbol="${it.m}" target="#${it.m}"/></technique_common></bind_material></instance_geometry></node>`).join('') + nd.kids.map(nodeXml).join('') + '</node>';
  return `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
<asset><contributor><authoring_tool>a_tools Site Model</authoring_tool><comments>${xmlEsc(X.note)}${X.origin ? ` Site 0,0 = ${X.crs} ${X.origin[0].toFixed(3)} E, ${X.origin[1].toFixed(3)} N.` : ''}</comments></contributor><created>${now}</created><modified>${now}</modified><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>
<library_effects>${fx.join('')}</library_effects>
<library_materials>${ml.join('')}</library_materials>
<library_geometries>
${geo.join('\n')}
</library_geometries>
<library_visual_scenes><visual_scene id="scene" name="${xmlEsc(X.title || 'Site')}">${nodeXml(nodes[''])}</visual_scene></library_visual_scenes>
<scene><instance_visual_scene url="#scene"/></scene>
</COLLADA>
`;
}

// ---------- 3MF (3D print): millimetres; objects: [{ name, color: [r, g, b], shells: [tris] }], each shell closed ----------
async function write3mf(objects, { title = 'a_tools model', credit = '' } = {}) {
  const num = v => (+v.toFixed(4)).toString(), hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase() + 'FF';
  const body = objects.map((o, k) => {
    const vs = [], ts = []; let base = 0;
    o.shells.forEach(tris => { const w = weld(tris); for (let i = 0; i < w.pos.length; i += 3) vs.push(`<vertex x="${num(w.pos[i])}" y="${num(w.pos[i + 1])}" z="${num(w.pos[i + 2])}"/>`); for (let i = 0; i < w.idx.length; i += 3) ts.push(`<triangle v1="${w.idx[i] + base}" v2="${w.idx[i + 1] + base}" v3="${w.idx[i + 2] + base}"/>`); base += w.pos.length / 3; });
    return ts.length ? `<object id="${k + 2}" type="model" name="${xmlEsc(o.name)}" pid="1" pindex="${k}"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>` : '';
  });
  // All bodies are parts of one object, the only one that is placed: a program for printers then keeps them where they
  // belong, and does not take a small body (a short stream) for a model in inches and make it larger.
  const all = objects.length + 2, parts = body.map((b, k) => b ? `<component objectid="${k + 2}"/>` : '').join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${xmlEsc(title)}</metadata><metadata name="Application">a_tools Site Model</metadata>${credit ? `<metadata name="Copyright">${xmlEsc(credit)}</metadata>` : ''}
<resources><basematerials id="1">${objects.map(o => `<base name="${xmlEsc(o.name)}" displaycolor="${hex(o.color)}"/>`).join('')}</basematerials>
${body.filter(Boolean).join('\n')}
${parts ? `<object id="${all}" type="model" name="${xmlEsc(title)}"><components>${parts}</components></object>` : ''}
</resources>
<build>${parts ? `<item objectid="${all}"/>` : ''}</build>
</model>
`;
  return window.ATGis.zip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n' },
    { name: '3D/3dmodel.model', data: model }]);
}

// ---------- IFC4 (.ifc) for ArchiCAD, Revit and other BIM programs ----------
// The ground on the IfcSite, each building (and wall, tower, bridge) an IfcBuildingElementProxy with its height in a
// property set, trees as one IfcGeographicElement. Metres; with UTM chosen the file sits near 0, 0 and an
// IfcMapConversion places it on the map (X.crs, X.origin). Lines and labels are left out.
function writeIfc(X, { file = 'site.ifc' } = {}) {
  const P = centred(X), L = [], ids = { n: 0 };
  const e = s => { L.push(`#${++ids.n}=${s};`); return '#' + ids.n; };
  const str = s => s == null ? '$' : "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, ch => '\\X2\\' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\') + "'";
  const r = v => { const s = (+(+v).toFixed(4)).toString(); return /[.e]/.test(s) ? s.replace('e', 'E') : s + '.'; };
  // GlobalIds: 22 characters of IFC base 64, from a counter hashed with the site (the same file each time).
  const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  let seed = 2166136261; for (const ch of X.note || '') seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const guid = () => { let s = B64[(seed = Math.imul(seed ^ 0x9e3779b9, 2246822519) >>> 0) & 3]; for (let i = 0; i < 21; i++) { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0; seed = (seed ^ (seed >>> 13)) >>> 0; s += B64[seed & 63]; } return "'" + s + "'"; };
  const o = e('IFCCARTESIANPOINT((0.,0.,0.))'), dz = e('IFCDIRECTION((0.,0.,1.))'), dx = e('IFCDIRECTION((1.,0.,0.))'), ax = e(`IFCAXIS2PLACEMENT3D(${o},${dz},${dx})`);
  const north = X.north || [0, 1];
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax},${e(`IFCDIRECTION((${r(north[0])},${r(north[1])}))`)})`);
  const body = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const metre = e('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
  const units = e(`IFCUNITASSIGNMENT((${metre},${e('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},${e('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},${e('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
  const proj = e(`IFCPROJECT(${guid()},$,${str(X.title || 'Site')},${str('a_tools Site Model')},$,$,$,(${ctx}),${units})`);
  if (X.crs && /^EPSG:/.test(X.crs) && X.origin) {
    const crs = e(`IFCPROJECTEDCRS(${str(X.crs)},${str(X.crsName || X.crs)},${str('WGS84')},$,${str('UTM')},${str(X.zone || '')},${metre})`);
    e(`IFCMAPCONVERSION(${ctx},${crs},${r(X.origin[0])},${r(X.origin[1])},0.,1.,0.,1.)`);
  }
  const sitePl = e(`IFCLOCALPLACEMENT($,${ax})`), elPl = () => e(`IFCLOCALPLACEMENT(${sitePl},${ax})`);
  const styles = {}, style = layer => { if (styles[layer]) return styles[layer]; const c = colourOf(X, layer); return (styles[layer] = e(`IFCSURFACESTYLE(${str(layer.replace(/::/g, ' - '))},.BOTH.,(${e(`IFCSURFACESTYLESHADING(${e(`IFCCOLOURRGB($,${r(c[0] / 255)},${r(c[1] / 255)},${r(c[2] / 255)})`)},0.)`)}))`)); };
  const shape = (meshes, layer) => {
    const items = meshes.map(m => {
      const w = weld(trisOf(m.pos, m.idx, P)); if (!w.idx.length) return null;
      const pts = []; for (let i = 0; i < w.pos.length; i += 3) pts.push(`(${r(w.pos[i])},${r(w.pos[i + 1])},${r(w.pos[i + 2])})`);
      const tri = []; for (let i = 0; i < w.idx.length; i += 3) tri.push(`(${w.idx[i] + 1},${w.idx[i + 1] + 1},${w.idx[i + 2] + 1})`);
      const fs = e(`IFCTRIANGULATEDFACESET(${e(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}))`)},$,$,(${tri.join(',')}),$)`);
      e(`IFCSTYLEDITEM(${fs},(${style(layer)}),$)`); return fs;
    }).filter(Boolean);
    return items.length ? e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${items.join(',')}))`)}))`) : '$';
  };
  const dms = v => { const s = v < 0 ? -1 : 1, u = Math.round(Math.abs(v) * 3600e6), mic = u % 1e6, sec = Math.floor(u / 1e6), d = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; return `(${[d, m, sec % 60, mic].map(x => s * x).join(',')})`; };   // degrees, minutes, seconds, millionths
  const ground = X.meshes.filter(m => /^Terrain/.test(m.layer));
  const site = e(`IFCSITE(${guid()},$,${str(X.title || 'Site')},${str(X.note)},$,${sitePl},${shape(ground, 'Terrain')},$,.ELEMENT.,${X.site ? dms(X.site.lat) : '$'},${X.site ? dms(X.site.lng) : '$'},0.,$,$)`);
  e(`IFCRELAGGREGATES(${guid()},$,$,$,${proj},(${site}))`);
  const els = [];
  X.meshes.filter(m => !/^Terrain/.test(m.layer)).forEach(m => {
    if (/^Water/.test(m.layer)) { els.push(e(`IFCGEOGRAPHICELEMENT(${guid()},$,${str(m.name)},$,${str('Water')},${elPl()},${shape([m], m.layer)},$,.USERDEFINED.)`)); return; }   // a sea, lake or river surface
    const kind = /^Bridges/.test(m.layer) ? 'Bridge' : /Walls and towers/.test(m.layer) ? 'Wall or tower' : 'Context building';
    const pr = e(`IFCBUILDINGELEMENTPROXY(${guid()},$,${str(m.name)},$,${str(kind)},${elPl()},${shape([m], m.layer)},$,.NOTDEFINED.)`); els.push(pr);
    const p = m.props; if (!p) return;
    const v = [['Height', p.height != null && `IFCLENGTHMEASURE(${r(p.height)})`], ['BaseElevation', p.base != null && `IFCLENGTHMEASURE(${r(p.base)})`], ['HeightSource', p.source && `IFCLABEL(${str(p.source)})`], ['EditedByHand', p.edited != null && `IFCBOOLEAN(${p.edited ? '.T.' : '.F.'})`], ['Use', p.use && `IFCLABEL(${str(p.use)})`]]
      .filter(([, x]) => x).map(([k, x]) => e(`IFCPROPERTYSINGLEVALUE(${str(k)},$,${x},$)`));
    if (v.length) e(`IFCRELDEFINESBYPROPERTIES(${guid()},$,$,$,(${pr}),${e(`IFCPROPERTYSET(${guid()},$,'ATools_Context',$,(${v.join(',')}))`)})`);
  });
  const tm = insertMeshes(X);
  if (tm.length) { const byL = {}; tm.forEach(m => (byL[m.layer] = byL[m.layer] || []).push(m)); Object.entries(byL).forEach(([layer, ms]) => els.push(e(`IFCGEOGRAPHICELEMENT(${guid()},$,${str(leaf(layer))},${str(ms.reduce((s, m) => s + m.count, 0) + ' plants')},${str('Vegetation')},${elPl()},${shape(ms, layer)},$,.USERDEFINED.)`))); }
  if (els.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},$,'Site context',$,(${els.join(',')}),${site})`);
  const now = new Date().toISOString().replace(/\.\d+Z$/, '');
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME(${str(file)},'${now}',('a_tools'),('a_tools'),'a_tools Site Model','a_tools Site Model','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

// ---------- GeoTIFF: one float32 band, rows from the north, EPSG:4326 ----------
function geotiff(data, w, h, west, north, dLng, dLat, nodata = -9999) {
  const tags = [], extra = [];
  const ascii = 'a_tools Site Model\0', nod = String(nodata) + '\0';
  const dataOff = 8, dataLen = w * h * 4;
  // Layout: header, pixel data (one strip), then extra arrays, then the IFD.
  let off = dataOff + dataLen;
  const put = (id, type, count, bytes) => { if (bytes.length <= 4) tags.push({ id, type, count, inline: bytes }); else { tags.push({ id, type, count, off }); extra.push(bytes); off += bytes.length + (bytes.length % 2); } };
  const u16 = a => new Uint8Array(new Uint16Array(a).buffer), u32 = a => new Uint8Array(new Uint32Array(a).buffer), f64 = a => new Uint8Array(new Float64Array(a).buffer), str = s => new TextEncoder().encode(s);
  put(256, 4, 1, u32([w])); put(257, 4, 1, u32([h])); put(258, 3, 1, u16([32])); put(259, 3, 1, u16([1])); put(262, 3, 1, u16([1]));
  put(270, 2, ascii.length, str(ascii)); put(273, 4, 1, u32([dataOff])); put(277, 3, 1, u16([1])); put(278, 4, 1, u32([h])); put(279, 4, 1, u32([dataLen]));
  put(284, 3, 1, u16([1])); put(339, 3, 1, u16([3]));
  put(33550, 12, 3, f64([dLng, dLat, 0])); put(33922, 12, 6, f64([0, 0, 0, west, north, 0]));
  put(34735, 3, 16, u16([1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326]));
  put(42113, 2, nod.length, str(nod));
  const ifdOff = off + (off % 2), n = tags.length, total = ifdOff + 2 + n * 12 + 4;
  const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  dv.setUint16(0, 0x4949); dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true);
  new Float32Array(buf, dataOff, w * h).set(data);
  let p = dataOff + dataLen; extra.forEach(b => { u8.set(b, p); p += b.length + (b.length % 2); });
  dv.setUint16(ifdOff, n, true);
  tags.sort((a, b) => a.id - b.id).forEach((t, i) => {
    const e = ifdOff + 2 + i * 12; dv.setUint16(e, t.id, true); dv.setUint16(e + 2, t.type, true); dv.setUint32(e + 4, t.count, true);
    if (t.inline) u8.set(t.inline, e + 8); else dv.setUint32(e + 8, t.off, true);
  });
  dv.setUint32(ifdOff + 2 + n * 12, 0, true);
  return buf;
}

// ---------- Laser-cut sheets ----------
// pieces: [{ plate, outer: [[x, y]] mm, holes, score: [[[x, y]]] mm, label }] packed onto sheets W × H mm, gap apart.
// opts.mode: undefined = shelves of bounding boxes, pieces as they are; 'shape' = true-shape nesting on a raster, pieces
// turned in steps of 90° and small ones put into the openings and gaps of others; 'rect' = rectangle packing
// (MaxRects) with the 90° turn, for pieces that already lie on their minimum-area rectangle (piece.variants lists the
// ways a piece may lie, each a complete piece with its labels beside it).
const bbox = r => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; r.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }); return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
// A piece turned by a radians about the origin. Its label stays upright: it is put on the turned piece again
// (p.relabel) where there is one, else it keeps its place relative to the piece. Its numbers (p.nums) turn with it.
function turnPiece(p, a) {
  const c = Math.cos(a), s = Math.sin(a), pt = ([x, y]) => [x * c - y * s, x * s + y * c], rg = r => (r.kind ? Object.assign(r.map(pt), { kind: r.kind }) : r.map(pt));
  const q = { ...p, outer: rg(p.outer), holes: (p.holes || []).map(rg), score: (p.score || []).map(rg), lines: (p.lines || []).map(rg), cut: (p.cut || []).map(rg) };
  if (p.labelAt) q.labelAt = p.relabel ? p.relabel(q) : pt(p.labelAt);
  if (p.nums) q.nums = p.nums.map(n => ({ ...n, at: pt(n.at), a: (n.a || 0) + a }));   // numbers turn with the piece, so they read upright once it is in place
  if (p.packBox) { const b = bbox([p.packBox[0], p.packBox[1], [p.packBox[0][0], p.packBox[1][1]], [p.packBox[1][0], p.packBox[0][1]]].map(pt)); q.packBox = [[b.x0, b.y0], [b.x1, b.y1]]; }
  return q;
}
const ways = (p, rect) => p.variants || (rect ? [p, turnPiece(p, Math.PI / 2)] : [0, 1, 2, 3].map(k => (k ? turnPiece(p, k * Math.PI / 2) : p)));
function packShelf(pieces, W, H, gap) {
  const items = pieces.map(p => ({ p, b: bbox(p.packBox || p.outer) })).sort((a, b) => b.b.h - a.b.h);   // packBox: room for labels beside a piece
  const sheets = [];
  items.forEach(it => {
    if (it.b.w > W - 2 * gap || it.b.h > H - 2 * gap) { sheets.push({ items: [{ ...it, dx: gap - it.b.x0, dy: gap - it.b.y0 }], over: true }); return; }
    let placed = false;
    for (const s of sheets) {
      if (s.over) continue;
      for (const sh of s.shelves) if (it.b.h <= sh.h && sh.x + it.b.w <= W - gap) { s.items.push({ ...it, dx: sh.x - it.b.x0, dy: sh.y - it.b.y0 }); sh.x += it.b.w + gap; placed = true; break; }
      if (placed) break;
      const y = s.shelves.length ? s.shelves[s.shelves.length - 1].y + s.shelves[s.shelves.length - 1].h + gap : gap;
      if (y + it.b.h <= H - gap) { s.shelves.push({ y, h: it.b.h, x: gap + it.b.w + gap }); s.items.push({ ...it, dx: gap - it.b.x0, dy: y - it.b.y0 }); placed = true; break; }
    }
    if (!placed) sheets.push({ shelves: [{ y: gap, h: it.b.h, x: gap + it.b.w + gap }], items: [{ ...it, dx: gap - it.b.x0, dy: gap - it.b.y0 }] });
  });
  return sheets.map(s => ({ items: s.items, over: !!s.over }));
}
// A sheet that could not take a piece of w × h will not take a larger one either: the sizes that failed are kept (the
// smallest ones only), so a full sheet is passed over at once. For true shapes this is a good guess, not a proof.
const failed = (fails, w, h) => fails.some(f => f[0] <= w && f[1] <= h);
const addFail = (fails, w, h) => { if (failed(fails, w, h)) return; for (let i = fails.length - 1; i >= 0; i--) if (fails[i][0] >= w && fails[i][1] >= h) fails.splice(i, 1); fails.push([w, h]); };
// Rectangle packing, MaxRects with the best short side fit; the sheet's free rectangles are cut as pieces land.
// A generator: it yields the share of the pieces done and returns the sheets (see pack and packAsync).
function* packRects(pieces, W, H, gap) {
  const items = pieces.map(p => { const v = ways(p, true).map(q => ({ p: q, b: bbox(q.packBox || q.outer) })); return { v, area: Math.max(...v.map(x => x.b.w * x.b.h)), side: Math.max(...v.map(x => Math.max(x.b.w, x.b.h))) }; })
    .sort((a, b) => b.side - a.side || b.area - a.area);
  const sheets = [], BW = W - gap, BH = H - gap;
  const fit = (s, v) => {   // → { v, x, y, score } of the best free rectangle for the pieces' ways
    let best = null;
    for (const q of v) {
      const w = q.b.w + gap, h = q.b.h + gap;
      for (const f of s.free) if (w <= f.w && h <= f.h) { const sc = Math.min(f.w - w, f.h - h), lo = Math.max(f.w - w, f.h - h); if (!best || sc < best.sc || (sc === best.sc && lo < best.lo)) best = { q, x: f.x, y: f.y, w, h, sc, lo }; }
    }
    return best;
  };
  const place = (s, b) => {
    const kept = [], cut = [];
    s.free.forEach(f => {
      if (b.x >= f.x + f.w || b.x + b.w <= f.x || b.y >= f.y + f.h || b.y + b.h <= f.y) { kept.push(f); return; }
      if (b.x > f.x) cut.push({ x: f.x, y: f.y, w: b.x - f.x, h: f.h });
      if (b.x + b.w < f.x + f.w) cut.push({ x: b.x + b.w, y: f.y, w: f.x + f.w - b.x - b.w, h: f.h });
      if (b.y > f.y) cut.push({ x: f.x, y: f.y, w: f.w, h: b.y - f.y });
      if (b.y + b.h < f.y + f.h) cut.push({ x: f.x, y: b.y + b.h, w: f.w, h: f.y + f.h - b.y - b.h });
    });
    // Only the new rectangles can lie inside another one: the kept ones were not inside each other before, and a new
    // one lies within a rectangle that none of them was inside.
    const within = (f, g) => g.x <= f.x && g.y <= f.y && g.x + g.w >= f.x + f.w && g.y + g.h >= f.y + f.h;
    s.free = kept.concat(cut.filter((f, i) => !kept.some(g => within(f, g)) && !cut.some((g, j) => j !== i && within(f, g) && (!within(g, f) || j < i))));
    s.items.push({ p: b.q.p, dx: gap + b.x - b.q.b.x0, dy: gap + b.y - b.q.b.y0 });
  };
  const minW = it => Math.min(...it.v.map(q => q.b.w)), minH = it => Math.min(...it.v.map(q => q.b.h));
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    if (n % 20 === 0) yield n / items.length;
    if (!it.v.some(q => q.b.w <= BW - gap && q.b.h <= BH - gap)) { const q = it.v[0]; sheets.push({ items: [{ p: q.p, dx: gap - q.b.x0, dy: gap - q.b.y0 }], over: true, free: [] }); continue; }
    let done = false;
    for (const s of sheets) {
      if (s.over || failed(s.fails, minW(it), minH(it))) continue;
      const b = fit(s, it.v); if (b) { place(s, b); done = true; break; }
      addFail(s.fails, minW(it), minH(it));
    }
    if (!done) { const s = { items: [], free: [{ x: 0, y: 0, w: BW, h: BH }], fails: [] }; sheets.push(s); place(s, fit(s, it.v)); }
  }
  return sheets.map(s => ({ items: s.items, over: !!s.over }));
}
// True-shape nesting on a raster of 2 mm cells. A piece covers its inside and its outline; holes stay free, so small
// pieces can sit in the openings. The pieces already placed are grown by the gap before the next one is tried.
// Fast enough for thousands of pieces: a summed-area table of the sheet rejects most places by the largest rectangle
// inside the piece (one look-up), and a sheet is passed over when it has too few free cells or failed a smaller piece.
// A generator, like packRects.
function* packShapes(pieces, W, H, gap) {
  const C = 2, GW = Math.ceil(W / C), GH = Math.ceil(H / C), R = Math.max(1, Math.round(gap / C)), M = R;
  // How far a piece is grown in a row dy cells away. Outlines in cells dx, dy apart may be as near as (dx - 1, dy - 1)
  // cells, so a disc of R cells would let two corners come half as close as gap; at least three quarters of it is kept.
  const reach = Array.from({ length: R + 1 }, (_, dy) => { let e = -1; for (let dx = 0; dx <= R; dx++) if (Math.hypot(Math.max(0, dx - 1), Math.max(0, dy - 1)) * C < 0.75 * gap - 1e-9) e = dx; return e; });
  // The cells a piece covers: { b: the grid's lower-left corner, w, h, g: w × h cells, row by row }.
  const raster = q => {
    const b = bbox(q.packBox || q.outer), w = Math.ceil(b.w / C) + 1, h = Math.ceil(b.h / C) + 1, rings = [q.outer, ...(q.holes || [])], g = new Uint8Array(w * h);
    const xs = Array.from({ length: h }, () => []);   // inside, by the even-odd rule at the cell centres: each edge gives its crossings
    rings.forEach(r => { for (let k = 0, n = r.length; k < n; k++) {
      const p = r[k], o = r[(k + 1) % n]; if (p[1] === o[1]) continue;
      const lo = Math.min(p[1], o[1]), hi = Math.max(p[1], o[1]), j0 = Math.max(0, Math.ceil((lo - b.y0) / C - 0.5)), j1 = Math.min(h - 1, Math.ceil((hi - b.y0) / C - 0.5) - 1);
      for (let j = j0; j <= j1; j++) { const y = b.y0 + (j + 0.5) * C; xs[j].push(p[0] + (y - p[1]) / (o[1] - p[1]) * (o[0] - p[0])); }
    } });
    xs.forEach((row, j) => { row.sort((a, c) => a - c); for (let k = 0; k + 1 < row.length; k += 2) for (let i = Math.max(0, Math.ceil((row[k] - b.x0) / C - 0.5)); i <= Math.min(w - 1, Math.floor((row[k + 1] - b.x0) / C - 0.5)); i++) g[j * w + i] = 1; });
    const mark = (x, y) => { const i = Math.floor((x - b.x0) / C), j = Math.floor((y - b.y0) / C); if (i >= 0 && i < w && j >= 0 && j < h) g[j * w + i] = 1; };
    rings.forEach(r => { for (let k = 0, n = r.length; k < n; k++) { const p = r[k], o = r[(k + 1) % n], l = Math.hypot(o[0] - p[0], o[1] - p[1]), m = Math.max(1, Math.ceil(l / (C / 2))); for (let t = 0; t <= m; t++) mark(p[0] + (o[0] - p[0]) * t / m, p[1] + (o[1] - p[1]) * t / m); } });   // the outline
    return { b, w, h, g };
  };
  // The same cells turned by 90° anticlockwise, as turnPiece turns the piece: exact, so a piece is rastered once.
  const turn = ({ b, w, h, g }) => { const t = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (g[j * w + i]) t[i * h + (h - 1 - j)] = 1; return { b: { x0: -(b.y0 + h * C), y0: b.x0 }, w: h, h: w, g: t }; };
  const mask = (q, ras) => {   // rows of [x0, x1) spans, cells counted from the lower-left of the piece's grid
    const { b, w, h, g } = ras || raster(q), rows = Array.from({ length: h }, (_, j) => g.subarray(j * w, j * w + w));
    let core = null;   // the largest rectangle of cells inside the piece (histogram of each row, with a stack)
    const hs = new Int32Array(w);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) hs[i] = rows[j][i] ? hs[i] + 1 : 0;
      const st = [];
      for (let i = 0; i <= w; i++) {
        const hh = i < w ? hs[i] : 0; let s0 = i;
        while (st.length && st[st.length - 1][1] >= hh) { const [si, sh] = st.pop(), a = sh * (i - si); if (a > 0 && (!core || a > core.a)) core = { a, x: si, y: j - sh + 1, w: i - si, h: sh }; s0 = si; }
        st.push([s0, hh]);
      }
    }
    const spans = rows.map(row => { const out = []; for (let i = 0; i < w; i++) if (row[i]) { let e = i; while (e < w && row[e]) e++; out.push([i, e]); i = e; } return out; });
    let cells = 0; spans.forEach(sp => sp.forEach(([a, e]) => { cells += e - a; }));
    // grown by the gap (a disc of R cells): spans widened row by row
    const grown = Array.from({ length: h + 2 * R }, () => []);
    spans.forEach((sp, j) => { for (let dy = -R; dy <= R; dy++) { const ext = reach[Math.abs(dy)]; if (ext >= 0) sp.forEach(([a, e]) => grown[j + dy + R].push([a - ext, e + ext])); } });
    return { q, b, w, h, rows: spans, cells, core, grown: grown.map(sp => { sp.sort((a, c) => a[0] - c[0]); const m = []; sp.forEach(s => { if (m.length && s[0] <= m[m.length - 1][1]) m[m.length - 1][1] = Math.max(m[m.length - 1][1], s[1]); else m.push(s.slice()); }); return m; }) };
  };
  // Copies of one outline (the layers of a building share it) are rastered once and placed one after the other.
  const items = [], same = new Map();
  for (let n = 0; n < pieces.length; n++) {
    if (n % 50 === 0) yield 0.1 * n / pieces.length;
    const p = pieces[n], key = !p.variants && !p.packBox && !(p.holes || []).length ? p.outer : null, turned = () => [p, ...[1, 2, 3].map(k => turnPiece(p, k * Math.PI / 2))];
    let v;
    if (p.variants) v = p.variants.map(q => mask(q));
    else if (key && same.has(key)) { const qs = turned(); v = same.get(key).map((m, k) => ({ ...m, q: qs[k] })); }
    else { const r0 = raster(p), r1 = turn(r0), r2 = turn(r1), r3 = turn(r2); v = turned().map((q, k) => mask(q, [r0, r1, r2, r3][k])); if (key) same.set(key, v); }
    items.push({ v, cells: v[0].cells, key });
  }
  items.sort((a, b) => b.cells - a.cells);
  const SW = GW + 1, sheets = [], newSheet = () => ({ items: [], pref: Array.from({ length: GH }, () => new Int32Array(GW + 1)), occ: Array.from({ length: GH }, () => new Uint8Array(GW)), sat: new Int32Array(SW * (GH + 1)), run: new Int32Array(GH).fill(GW - 2 * M), freeCells: (GW - 2 * M) * (GH - 2 * M), fails: [] });
  const free = (s, m, x, y) => {   // does the piece, lower-left at cell x, y, touch nothing placed? Coarse rows first.
    const test = j => { const pr = s.pref[y + j]; for (const [a, e] of m.rows[j]) if (pr[x + e] - pr[x + a]) return false; return true; };
    for (let j = 0; j < m.h; j += 5) if (!test(j)) return false;
    for (let j = 0; j < m.h; j++) if (j % 5 && !test(j)) return false;
    return true;
  };
  // Is the piece's inner rectangle clear at x, y? One look-up in the summed-area table.
  const coreFree = (s, c, x, y) => { const S = s.sat, x0 = x + c.x, y0 = y + c.y, x1 = x0 + c.w, y1 = y0 + c.h; return S[y1 * SW + x1] - S[y0 * SW + x1] - S[y1 * SW + x0] + S[y0 * SW + x0] === 0; };
  // The lowest place of the piece's ways on sheet s. from[k]: the row the scan of way k starts at (below it nothing fitted
  // a copy of the same outline, and the sheet only fills up). ys[k] comes back as that row for the next copy.
  const find = (s, v, from = null, ys = []) => {
    let best = null;
    for (let k = 0; k < v.length; k++) {
      const m = v[k]; ys[k] = GH;
      if (m.w + 2 * M > GW || m.h + 2 * M > GH || m.cells > s.freeCells || failed(s.fails, m.w, m.h)) continue;
      const c = m.core;
      let found = false, y = from ? Math.max(M, from[k]) : M;
      for (; y + m.h <= GH - M && (!best || y + m.h <= best.top); y += 2) {
        let hit = -1;
        if (c) { let wide = true; for (let j = y + c.y, e = j + c.h; j < e; j++) if (s.run[j] < c.w) { wide = false; break; } if (!wide) continue; }   // a row under the inner rectangle has no free run that long
        for (let x = M; x + m.w <= GW - M;) {
          if (c && !coreFree(s, c, x, y)) {   // jump past the last taken column under the inner rectangle
            const S = s.sat, y0 = y + c.y, y1 = y0 + c.h, x1 = x + c.x + c.w, taken = a => S[y1 * SW + x1] - S[y0 * SW + x1] - S[y1 * SW + a] + S[y0 * SW + a] > 0;
            let lo = x + c.x, hi = x1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (taken(mid)) lo = mid; else hi = mid; }
            x = Math.max(x + 2, lo - c.x + 1); continue;
          }
          if (free(s, m, x, y)) { hit = x; break; }
          x += 2;
        }
        if (hit >= 0) {
          let x = hit, yy = y, moved = true;   // let it settle down and left
          while (moved) { moved = false; if (yy > M && free(s, m, x, yy - 1)) { yy--; moved = true; } if (x > M && free(s, m, x - 1, yy)) { x--; moved = true; } }
          const top = yy + m.h; if (!best || top < best.top || (top === best.top && x < best.x)) best = { m, x, y: yy, top };
          found = true; break;
        }
      }
      ys[k] = found || best ? y : GH;
      if (!found && !best && !from) addFail(s.fails, m.w, m.h);
    }
    return best;
  };
  const put = (s, b) => {
    const { m, x, y } = b; let lo = GH;
    m.grown.forEach((sp, j) => {
      const yy = y + j - R; if (yy < 0 || yy >= GH) return; lo = Math.min(lo, yy);
      const row = s.occ[yy]; sp.forEach(([a, e]) => { for (let i = Math.max(0, x + a); i < Math.min(GW, x + e); i++) if (!row[i]) { row[i] = 1; if (i >= M && i < GW - M && yy >= M && yy < GH - M) s.freeCells--; } });
      const pr = s.pref[yy]; for (let i = 0; i < GW; i++) pr[i + 1] = pr[i] + row[i];
      let best = 0, len = 0; for (let i = M; i < GW - M; i++) { len = row[i] ? 0 : len + 1; if (len > best) best = len; } s.run[yy] = best;
    });
    for (let yy = lo; yy < GH; yy++) { const pr = s.pref[yy], a = yy * SW, b2 = a + SW; for (let i = 1; i <= GW; i++) s.sat[b2 + i] = s.sat[a + i] + pr[i]; }
    s.items.push({ p: m.q, dx: x * C - m.b.x0, dy: y * C - m.b.y0 });
  };
  let last = null;   // { key, si, ys }: where the previous piece went, for its copies
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    if (n % 5 === 0) yield 0.1 + 0.9 * n / items.length;
    if (!it.v.some(m => m.w + 2 * M <= GW && m.h + 2 * M <= GH)) { const m = it.v[0]; sheets.push({ items: [{ p: m.q, dx: gap - m.b.x0, dy: gap - m.b.y0 }], over: true }); last = null; continue; }
    const copy = last && it.key && last.key === it.key;
    let done = false;
    for (let si = copy ? last.si : 0; si < sheets.length; si++) {
      const s = sheets[si]; if (s.over) continue;
      const ys = [], b = find(s, it.v, copy && si === last.si ? last.ys : null, ys);
      if (b) { put(s, b); last = { key: it.key, si, ys }; done = true; break; }
    }
    if (!done) { const s = newSheet(), ys = []; sheets.push(s); put(s, find(s, it.v, null, ys)); last = { key: it.key, si: sheets.length - 1, ys }; }
  }
  return sheets.map(s => ({ items: s.items, over: !!s.over }));
}
// Thousands of alike pieces now and then lie better in plain rows: the way that takes fewer sheets is kept.
function* packBest(pieces, W, H, gap) { const a = yield* packRects(pieces, W, H, gap), b = packShelf(pieces, W, H, gap); return b.length < a.length ? b : a; }
const packer = (pieces, W, H, gap, opts) => (opts.mode === 'shape' ? packShapes(pieces, W, H, gap) : opts.mode === 'rect' ? packBest(pieces, W, H, gap) : (function* () { return packShelf(pieces, W, H, gap); })());
function pack(pieces, W, H, gap = 4, opts = {}) {
  const g = packer(pieces, W, H, gap, opts); let r;
  while (!(r = g.next()).done);
  return r.value;
}
// The same, without freezing the page: it gives the browser a moment about every 50 ms and reports the share done
// (0 to 1) to onProgress.
async function packAsync(pieces, W, H, gap = 4, opts = {}, onProgress = null) {
  const g = packer(pieces, W, H, gap, opts), now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  let r, t = now();
  while (!(r = g.next()).done) if (now() - t > 50) { if (onProgress) onProgress(r.value); await new Promise(res => setTimeout(res, 0)); t = now(); }
  if (onProgress) onProgress(1);
  return r.value;
}
// The share of the sheets' area that the pieces' material covers (holes not counted), for comparing ways of packing.
function packUse(sheets, W, H) {
  const area = r => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
  let used = 0; sheets.forEach(s => s.items.forEach(it => { used += area(it.p.outer) - (it.p.holes || []).reduce((a, h) => a + area(h), 0); }));
  return { sheets: sheets.length, used, share: sheets.length ? used / (sheets.length * W * H) : 0 };
}
// Sheets side by side in one SVG (mm). Red = cut, blue = score, black = engrave.
function laserSvg(sheets, W, H, title) {
  const gap = 30, tw = sheets.length * (W + gap) - gap, th = H + 24;
  const d = (r, it) => 'M' + r.map(([x, y]) => (x + it.dx).toFixed(2) + ',' + (H - (y + it.dy)).toFixed(2)).join('L') + 'Z';
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}mm" height="${th}mm" viewBox="0 0 ${tw} ${th}">\n<title>${title}</title>\n`;
  sheets.forEach((sh, k) => {
    s += `<g id="sheet-${k + 1}" transform="translate(${k * (W + gap)} 0)">\n<rect id="sheet-${k + 1}-frame" width="${W}" height="${H}" fill="none" stroke="#999999" stroke-width="0.1" stroke-dasharray="2 2"/>\n`;
    s += `<text x="0" y="${H + 8}" font-family="Arial" font-size="5" fill="#999999">Sheet ${k + 1} of ${sheets.length}${sh.over ? ' (piece larger than the sheet)' : ''}</text>\n`;
    s += `<g id="sheet-${k + 1}-score" fill="none" stroke="#0000ff" stroke-width="0.1">` + sh.items.map(it => (it.p.score || []).map(r => `<path d="${d(r, it)}"/>`).join('')).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-engrave" fill="#000000" font-family="Arial" font-size="4" text-anchor="middle">` + sh.items.map(it => it.p.labelAt ? `<text x="${(it.p.labelAt[0] + it.dx).toFixed(1)}" y="${(H - (it.p.labelAt[1] + it.dy) + 1.4).toFixed(1)}">${it.p.label}</text>` : '').join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-cut" fill="none" stroke="#ff0000" stroke-width="0.1">` + sh.items.map(it => `<path d="${[it.p.outer, ...(it.p.holes || [])].map(r => d(r, it)).join('')}"/>`).join('') + '</g>\n</g>\n';
  });
  return s + '</svg>\n';
}
function laserDxf(sheets, W, H) {
  const gap = 30, o = ['999', 'a_tools laser plates, millimetres. CUT red, SCORE blue, ENGRAVE black.', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '4',
    '0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SCORE', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'ENGRAVE', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SHEET', '70', '0', '62', '8', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (L, pts, ox) => { o.push('0', 'POLYLINE', '8', L, '66', '1', '10', '0', '20', '0', '30', '0', '70', '1'); pts.forEach(([x, y]) => o.push('0', 'VERTEX', '8', L, '10', f3(x + ox), '20', f3(y), '30', '0')); o.push('0', 'SEQEND', '8', L); };
  sheets.forEach((sh, k) => {
    const ox = k * (W + gap);
    poly('SHEET', [[0, 0], [W, 0], [W, H], [0, H]], ox);
    sh.items.forEach(it => {
      const mv = r => r.map(([x, y]) => [x + it.dx, y + it.dy]);
      [it.p.outer, ...(it.p.holes || [])].forEach(r => poly('CUT', mv(r), ox));
      (it.p.score || []).forEach(r => poly('SCORE', mv(r), ox));
      if (it.p.labelAt) o.push('0', 'TEXT', '8', 'ENGRAVE', '10', f3(it.p.labelAt[0] + it.dx + ox), '20', f3(it.p.labelAt[1] + it.dy - 1.4), '30', '0', '40', '4', '1', it.p.label, '72', '1', '11', f3(it.p.labelAt[0] + it.dx + ox), '21', f3(it.p.labelAt[1] + it.dy - 1.4), '31', '0');
    });
  });
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n') + '\n';
}

window.ATExport = { rhino, gridMesh, thinLine, write3dm, writeDxf, dxfView, writeObj, writeGlb, writeDae, write3mf, writeIfc, weld, insertMeshes, geotiff, pack, packAsync, packUse, turnPiece, laserSvg, laserDxf, aci };
})();
