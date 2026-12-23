// a_tools laser files: plate sheets as vector layers (Cut, Score, Numbers) and writers for SVG, DXF, LightBurn
// (.lbrn2) and a vector PDF for Trotec / Epilog print drivers. Numbers are drawn with a single-stroke font, so they
// engrave as lines and need no font on the laser computer.
// Sheets come from ATExport.pack: [{ items: [{ p: piece, dx, dy }], over }]; a piece is
//   { outer, holes, score: [rings], lines: [open polylines], cut: [rings], label, labelAt, nums: [{ text, at, h }] }
// in millimetres, y up.
(function () {
// ---------- Single-stroke font (4 × 6 units, baseline 0) ----------
const G = {
  0: [[[0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0], [0, 1]], [[0, 1], [4, 5]]],
  1: [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]],
  2: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
  3: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]], [[1.5, 3], [3, 3]]],
  4: [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  5: [[[4, 6], [0, 6], [0, 3.5], [3, 3.5], [4, 2.5], [4, 1], [3, 0], [0, 0]]],
  6: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.5], [3, 3.5], [0, 3.5]]],
  7: [[[0, 6], [4, 6], [1.5, 0]]],
  8: [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]],
  9: [[[4, 2.5], [1, 2.5], [0, 3.5], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  a: [[[0.5, 4], [3, 4], [4, 3], [4, 0]], [[4, 2.3], [1, 2.3], [0, 1.5], [0, 0.8], [0.8, 0], [4, 0]]],
  b: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 3], [3, 4], [0, 4]]],
  c: [[[4, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  d: [[[4, 6], [4, 0], [1, 0], [0, 1], [0, 3], [1, 4], [4, 4]]],
  e: [[[0, 2], [4, 2], [4, 3], [3, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  f: [[[1.5, 0], [1.5, 5], [2.5, 6], [4, 6]], [[0, 4], [3.5, 4]]],
  g: [[[4, 4], [4, -1], [3, -2], [0.5, -2]], [[4, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  h: [[[0, 6], [0, 0]], [[0, 4], [3, 4], [4, 3], [4, 0]]],
  i: [[[2, 0], [2, 4]], [[2, 5.4], [2, 6]]],
  j: [[[3, 4], [3, -1], [2, -2], [0.5, -2]], [[3, 5.4], [3, 6]]],
  k: [[[0, 6], [0, 0]], [[4, 4], [0, 1.5]], [[1.3, 2.3], [4, 0]]],
  l: [[[1.5, 6], [1.5, 1], [2.5, 0], [3.5, 0]]],
  m: [[[0, 0], [0, 4], [1.5, 4], [2, 3.5], [2, 0]], [[2, 3.5], [2.5, 4], [3.5, 4], [4, 3.5], [4, 0]]],
  n: [[[0, 0], [0, 4], [3, 4], [4, 3], [4, 0]]],
  o: [[[1, 0], [0, 1], [0, 3], [1, 4], [3, 4], [4, 3], [4, 1], [3, 0], [1, 0]]],
  p: [[[0, -2], [0, 4], [3, 4], [4, 3], [4, 1], [3, 0], [0, 0]]],
  q: [[[4, -2], [4, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  r: [[[0, 0], [0, 4]], [[0, 2.5], [1.5, 4], [4, 4]]],
  s: [[[4, 4], [1, 4], [0, 3.2], [1, 2.2], [3, 1.8], [4, 0.8], [3, 0], [0, 0]]],
  t: [[[1.5, 6], [1.5, 1], [2.5, 0], [4, 0]], [[0, 4], [3.5, 4]]],
  u: [[[0, 4], [0, 1], [1, 0], [4, 0], [4, 4]]],
  v: [[[0, 4], [2, 0], [4, 4]]],
  w: [[[0, 4], [1, 0], [2, 2.5], [3, 0], [4, 4]]],
  x: [[[0, 4], [4, 0]], [[0, 0], [4, 4]]],
  y: [[[0, 4], [2, 0]], [[4, 4], [1, -2]]],
  z: [[[0, 4], [4, 4], [0, 0], [4, 0]]],
  '.': [[[1.8, 0], [2.2, 0], [2.2, 0.4], [1.8, 0.4], [1.8, 0]]],
  '-': [[[0.5, 3], [3.5, 3]]],
  ' ': [],
  ':': [[[2, 0.6], [2, 1.2]], [[2, 3.2], [2, 3.8]]],
  ',': [[[2.2, 0.6], [1.4, -1]]],
  '·': [[[2, 2.8], [2, 3.4]]],
  '×': [[[0.8, 1], [3.2, 3.4]], [[0.8, 3.4], [3.2, 1]]],
  '/': [[[0, 0], [4, 6]]],
  '(': [[[3, 6.5], [1.5, 5], [1.5, 1], [3, -0.5]]],
  ')': [[[1, 6.5], [2.5, 5], [2.5, 1], [1, -0.5]]],
  '+': [[[2, 1], [2, 5]], [[0, 3], [4, 3]]],
  'ş': [[[4, 4], [1, 4], [0, 3.2], [1, 2.2], [3, 1.8], [4, 0.8], [3, 0], [0, 0]], [[2, 0], [2, -0.8], [1.2, -1.6]]],
  'U': [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
  'C': [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  '©': [[[1, 0.4], [3, 0.4], [4.4, 1.8], [4.4, 4.2], [3, 5.6], [1, 5.6], [-0.4, 4.2], [-0.4, 1.8], [1, 0.4]], [[3, 3.9], [2.5, 4.3], [1.5, 4.3], [1, 3.8], [1, 2.2], [1.5, 1.7], [2.5, 1.7], [3, 2.1]]],
};
// A letter the font has: itself, its small letter, or the letter without its accent (ö → o, ı → i; ş is drawn).
const fold = c => (G[c] ? c : G[c.toLowerCase()] ? c.toLowerCase() : c === 'ı' || c === 'İ' ? 'i' : c.toLowerCase().normalize('NFD')[0]);
// Polylines of a text of cap height h (digit height), anchored at x, y: align 'middle' centres it on (x, y). a: turned
// by a radians about x, y.
function strokeText(text, x, y, h, align = 'middle', a = 0) {
  const s = h / 6, adv = 5.2 * s, chars = [...String(text)].map(fold).filter(c => G[c]);
  const w = chars.length * adv - 1.2 * s, x0 = align === 'middle' ? -w / 2 : 0, y0 = align === 'middle' ? -h / 2 : 0, out = [], c = Math.cos(a), sn = Math.sin(a);
  chars.forEach((ch, k) => G[ch].forEach(st => out.push(st.map(([u, v]) => { const px = x0 + k * adv + u * s, py = y0 + v * s; return [x + px * c - py * sn, y + px * sn + py * c]; }))));
  return out;
}
// The cap height at which a text fits a round room of radius d (its box's corners inside), at most max.
function fitH(text, d, max = 1.6) { const n = [...String(text)].length, k = 0.8667 * n - 0.2; return Math.min(max, 0.85 * d / Math.sqrt(k * k / 4 + 0.25)); }
// The point of a piece with the most room around it: { at, d } (d: distance to the nearest edge), by a grid search
// refined twice around the best point. Holes count as edges.
function roomPoint(outer, holes = []) {
  const rings = [outer, ...holes], xs = outer.map(q => q[0]), ys = outer.map(q => q[1]);
  const dist = (x, y) => { let m = Infinity; rings.forEach(r => { for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0; m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } }); return m; };
  const ok = (x, y) => inside([x, y], outer) && !holes.some(h => inside([x, y], h));
  let best = null, cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, sx = (Math.max(...xs) - Math.min(...xs)) / 2, sy = (Math.max(...ys) - Math.min(...ys)) / 2;
  for (let round = 0; round < 3; round++) {
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const x = cx + sx * i / 4, y = cy + sy * j / 4; if (!ok(x, y)) continue; const d = dist(x, y); if (!best || d > best.d) best = { at: [x, y], d }; }
    if (!best) break;
    [cx, cy] = best.at; sx /= 3; sy /= 3;
  }
  return best || { at: labelPoint(outer, holes, 0.5), d: 0 };
}

// ---------- Plate geometry (Clipper) ----------
// Regions are [{ outer, holes }] with open rings (outer anticlockwise, holes clockwise) in metres. Clipper works on
// whole numbers: millimetres here. Its paths read even-odd for regions and non-zero for its own results.
const CL = () => (typeof window !== 'undefined' && window.ClipperLib) || globalThis.ClipperLib;
const SC = 1000;
const ringArea = r => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const unclose = r => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);
const orient = (r, sg) => (Math.sign(ringArea(r)) === sg ? r : r.slice().reverse());
const toPath = r => unclose(r).map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) }));
const fromPath = p => p.map(q => [q.X / SC, q.Y / SC]);
const regPaths = regions => regions.flatMap(g => [orient(g.outer, 1), ...g.holes.map(h => orient(h, -1))]).map(toPath);
// subject (regions, even-odd) minus / plus clip (paths, non-zero) → regions, or paths with asPaths.
function clipOp(type, subj, clip, { subjFill = 'even', asPaths = false } = {}) {
  const C = CL(), c = new C.Clipper(), F = f => (f === 'even' ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero);
  c.AddPaths(subj, C.PolyType.ptSubject, true); if (clip.length) c.AddPaths(clip, C.PolyType.ptClip, true);
  const ct = { diff: C.ClipType.ctDifference, union: C.ClipType.ctUnion, inter: C.ClipType.ctIntersection }[type];
  if (asPaths) { const out = []; c.Execute(ct, out, F(subjFill), C.PolyFillType.pftNonZero); return out; }
  const tree = new C.PolyTree(); c.Execute(ct, tree, F(subjFill), C.PolyFillType.pftNonZero);
  const res = [], walk = node => node.Childs().forEach(o => {
    const g = { outer: orient(fromPath(o.Contour()), 1), holes: [] };
    o.Childs().forEach(h => { g.holes.push(orient(fromPath(h.Contour()), -1)); walk(h); });
    if (g.outer.length >= 3) res.push(g);
  });
  walk(tree); return res;
}
// Offset paths by d metres (rings closed: true grow or shrink as polygons; lines get a band on both sides, with round
// ends: square ones left a wedge where two streets meet at an angle and where one leaves the square at a slant). sharp: corners stay corners.
function offset(paths, d, kind, sharp = false) {
  const C = CL(), co = new C.ClipperOffset(2, 0.05 * SC), out = [];
  co.AddPaths(paths, sharp ? C.JoinType.jtMiter : C.JoinType.jtRound, { line: C.EndType.etOpenRound, band: C.EndType.etClosedLine, polygon: C.EndType.etClosedPolygon }[kind]);
  co.Execute(out, d * SC); return out;
}
// Strips along lines: [{ pts, hw, closed }] (hw: half width; closed: a band on both sides of a ring) → paths. A line that
// ends where it starts (a roundabout, a loop road) is a ring: toPath drops its last point, and as an open line it would
// lose the segment that closes it.
function strips(lines) {
  const by = new Map(), out = [];
  lines.forEach(l => { const ring = l.closed || (l.pts.length > 3 && unclose(l.pts) !== l.pts), k = l.hw + (ring ? 'c' : 'o'); if (!by.has(k)) by.set(k, { hw: l.hw, closed: ring, paths: [] }); by.get(k).paths.push(toPath(l.pts)); });
  by.forEach(g => out.push(...offset(g.paths, g.hw, g.closed ? 'band' : 'line')));
  return out.length ? clipOp('union', out, [], { subjFill: 'nonzero', asPaths: true }) : [];
}
// Streets one plate down: on every plate above the base, the street strips that the next plate does not cover are cut
// away up to the next plate's contour, so each street lies on the plate below, its road bed. regions: one list per
// plate (0 = the base square); roads: paths from strips. The base keeps its streets (they are scored there).
function lowerRoads(regions, roads) {
  if (!roads.length) return regions;
  return regions.map((rg, k) => {
    if (k === 0 || !rg.length) return rg;
    const next = regions[k + 1] || [], cut = next.length ? clipOp('diff', roads, regPaths(next), { subjFill: 'nonzero', asPaths: true }) : roads;
    return cut.length ? clipOp('diff', regPaths(rg), cut) : rg;
  });
}
// The parts of regions a that lie inside regions b (both [{ outer, holes }]).
const intersect = (a, b) => (a.length && b.length ? clipOp('inter', regPaths(a), regPaths(b)) : []);
// Buildings cut out of one plate. regions: the plate; rings: the footprints standing on it; web: the thinnest strip of
// board worth keeping. Footprints that overlap, touch or stand closer than web become one opening. →
//   plugs: openings wholly inside the plate ({ outer, holes, of: [indices of rings] }): what falls out goes back in;
//   loose: the same for those that reach the plate's edge, a street or another opening: there is nothing whole to fall
//   out, so the plate gets a notch and the footprint is a piece of its own;
//   body: the plate with the notches (its plugs still in place), open: with every opening, as it looks when cut.
function punch(regions, rings, web) {
  const C = CL(), fp = rings.map(r => toPath(orient(r, 1))), none = { body: regions, open: regions, plugs: [], loose: [] };
  if (!regions.length || !fp.length) return none;
  const join = offset(offset(clipOp('union', fp, [], { subjFill: 'nonzero', asPaths: true }), web / 2, 'polygon', true), -web / 2, 'polygon', true);
  const plugs = [], loose = [], plate = regPaths(regions), at = rings.map(r => window.ATTerrain.interiorPoint(r) || r[0]);
  const box = p => p.reduce((b, q) => [Math.min(b[0], q.X), Math.min(b[1], q.Y), Math.max(b[2], q.X), Math.max(b[3], q.Y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const meet = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  // Openings far enough apart are compared with the plate in one go; one that is close to another waits for the next go.
  const batches = [], groups = clipOp('union', join, [], { subjFill: 'nonzero' });
  groups.forEach(g => {
    g.path = toPath(g.outer); g.near = offset([g.path], web, 'polygon', true); g.box = box(g.near.flat()); g.on = g.out = 0;
    const b = batches.find(l => !l.some(o => meet(o.box, g.box))); if (b) b.push(g); else batches.push([g]);
  });
  batches.forEach(l => [['on', 'inter', l.map(g => g.path)], ['out', 'diff', l.flatMap(g => g.near)]].forEach(([key, op, subj]) => clipOp(op, subj, plate, { asPaths: true }).forEach(p => {
    const b = box(p), g = l.find(o => meet(o.box, b)); if (g) g[key] += C.Clipper.Area(p) / SC / SC; })));
  groups.forEach(({ outer, holes, on, out, box: [x0, y0, x1, y1] }) => {
    if (Math.abs(on) < web * web) return;   // not on this plate at all
    const of = []; at.forEach((q, i) => { if (q[0] * SC >= x0 && q[0] * SC <= x1 && q[1] * SC >= y0 && q[1] * SC <= y1 && inside(q, outer) && !holes.some(h => inside(q, h))) of.push(i); });
    (Math.abs(out) > web * web * 0.01 ? loose : plugs).push({ outer, holes, of });
  });
  let body = regions;
  if (loose.length) {
    const cut = clipOp('diff', plate, regPaths(loose), { asPaths: true });
    // Strips thinner than web between a notch and the edge would only burn away: shrink and grow back.
    const firm = offset(offset(cut, -web / 2, 'polygon', true), web / 2, 'polygon', true);
    body = firm.length ? clipOp('inter', cut, firm) : [];
  }
  return { body, plugs, loose, open: plugs.length && body.length ? clipOp('diff', regPaths(body), regPaths(plugs)) : body };
}
// Water on the plates, for the hatch: for every plate the part of its top that is water and stays in sight, so not under
// the next plate (next: the plates before the hollows), nor in an opening of its own, nor under keepOut (paths: the
// buildings and the street beds). water: regions that may overlap (a lake drawn twice, a river over its lake).
function waterTops(regions, next, water, keepOut = []) {
  const all = water.length ? clipOp('union', regPaths(water), [], { subjFill: 'nonzero', asPaths: true }) : [];
  const open = all.length && keepOut.length ? clipOp('diff', all, keepOut, { asPaths: true }) : all;
  return regions.map((rg, k) => {
    if (!open.length || !rg.length) return [];
    const on = clipOp('inter', open, regPaths(rg)), up = next[k + 1] || [];
    return on.length && up.length ? clipOp('diff', regPaths(on), regPaths(up)) : on;
  });
}
// Rings and strip paths as one list of paths for keepOut.
const outlines = (rings, paths = []) => [...rings.filter(r => r.length >= 3).map(r => toPath(orient(r, 1))), ...paths];
// Strip paths as regions.
const asRegions = paths => (paths.length ? clipOp('union', paths, [], { subjFill: 'nonzero' }) : []);
// Open polylines (mm) cut to the inside of regions [{ outer, holes }] (mm) → open polylines.
function clipLines(lines, regions) {
  if (!lines.length || !regions.length) return [];
  const C = CL(), c = new C.Clipper();
  lines.forEach(l => c.AddPath(l.map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) })), C.PolyType.ptSubject, false));
  c.AddPaths(regPaths(regions), C.PolyType.ptClip, true);
  const tree = new C.PolyTree(); c.Execute(C.ClipType.ctIntersection, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftEvenOdd);
  return C.Clipper.OpenPathsFromPolyTree(tree).map(fromPath).filter(l => l.length > 1);
}
// Hollow plates: the part of a plate more than rim inside the next plate's outline (and its holes) is cut away; the
// rim carries the plate above. keep[k]: rings on plate k (building holes) whose blocks stand on the plate below, which
// stays whole under them and a rim around. ribs { pitch, width }: an opening wider than pitch keeps bars of that width
// across it, so a wide hollow cannot sag or break. The bars lie on one grid for all the plates, pitch apart and through
// the middle of the model, so the ribs of a plate stand on the ribs of the plate below: the opening below holds the one
// above, so it has every bar that crosses it. The base stays whole.
function hollow(regions, rim, keep = [], ribs = null) {
  return regions.map((rg, k) => {
    const next = regions[k + 1];
    if (k === 0 || !next || !next.length || !rg.length) return rg;
    let inner = offset(regPaths(next), -rim, 'polygon');
    const spans = inner;   // the bars follow the openings before the blocks' supports split them, so they are the same on every plate
    const kp = (keep[k + 1] || []).filter(r => r.length >= 3);
    if (kp.length && inner.length) inner = clipOp('diff', inner, offset(kp.map(r => toPath(orient(r, 1))), rim, 'polygon'), { subjFill: 'nonzero', asPaths: true });
    const C = CL(); inner = inner.filter(p => { const a = C.Clipper.Area(p) / SC / SC; return a < 0 || a > rim * rim * 4; });
    if (ribs && inner.length) {
      const bars = [], w = Math.round(ribs.width * SC / 2), P = Math.round(ribs.pitch * SC);
      const box = (x0, y0, x1, y1) => bars.push([{ X: x0, Y: y0 }, { X: x1, Y: y0 }, { X: x1, Y: y1 }, { X: x0, Y: y1 }]);
      spans.filter(p => C.Clipper.Area(p) > 0).forEach(p => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        p.forEach(q => { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); });
        if (x1 - x0 > P) for (let i = Math.ceil((x0 - w) / P); i * P - w <= x1; i++) box(i * P - w, y0 - SC, i * P + w, y1 + SC);
        if (y1 - y0 > P) for (let j = Math.ceil((y0 - w) / P); j * P - w <= y1; j++) box(x0 - SC, j * P - w, x1 + SC, j * P + w);
      });
      // Left over beside a bar: small openings, and slits narrower than half a rib, stay board.
      if (bars.length) inner = clipOp('diff', inner, bars, { subjFill: 'nonzero', asPaths: true }).filter(p => { const a = C.Clipper.Area(p) / SC / SC; return a < 0 || (a > rim * rim && offset([p], -ribs.width / 4, 'polygon').length > 0); });
    }
    return inner.some(p => C.Clipper.Area(p) > 0) ? clipOp('diff', regPaths(rg), inner) : rg;
  });
}
// A point inside a piece and outside its holes, close to its longest outer edge (labels stay on the rim of hollow plates).
function labelPoint(outer, holes = [], d = 3) {
  const inPiece = p => inside(p, outer) && !holes.some(h => inside(p, h));
  let best = -1, bi = 0;
  for (let i = 0; i < outer.length; i++) { const a = outer[i], b = outer[(i + 1) % outer.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; bi = i; } }
  const a = outer[bi], b = outer[(bi + 1) % outer.length], dx = (b[0] - a[0]) / best, dy = (b[1] - a[1]) / best;
  for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const off of [d, d / 2, d * 2, d * 4]) for (const sg of [1, -1]) {
    const p = [a[0] + (b[0] - a[0]) * t - dy * off * sg, a[1] + (b[1] - a[1]) * t + dx * off * sg]; if (inPiece(p)) return p;
  }
  return outer[0];
}
// The angle (radians) that turns a ring onto its minimum-area bounding rectangle, so its sides run along the axes:
// rotating the ring by -angle does it. Convex hull, then each hull edge as the axis (rotating calipers, brute force).
function rectAngle(ring) {
  const P = ring.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), H = [];
  for (const dir of [1, -1]) { const lo = H.length; for (const q of dir > 0 ? P : P.slice().reverse()) { while (H.length >= lo + 2 && cr(H[H.length - 2], H[H.length - 1], q) <= 0) H.pop(); H.push(q); } H.pop(); }
  let best = 0, area = Infinity;
  H.forEach((a, i) => {
    const b = H[(i + 1) % H.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-t), s = Math.sin(-t);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    H.forEach(([x, y]) => { const u = x * c - y * s, v = x * s + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); });
    if ((x1 - x0) * (y1 - y0) < area - 1e-9) { area = (x1 - x0) * (y1 - y0); best = t; }
  });
  return best;
}
function inside(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; }
  return c;
}

// Guide (score) lines of a piece, made safe for the laser: every guide becomes an open polyline (a ring starts and ends
// at its first point, so no closing segment is burnt twice), and no guide runs along a cut line (a cut line would burn
// through it anyway) or over the empty parts of the piece, such as the area a hollow plate has lost. Rings in
// piece.score and polylines in piece.lines end up in piece.lines; piece.score is left empty. Millimetres.
function guides(p, eps = 0.12, step = 0.6) {
  const cutR = [p.outer, ...(p.holes || []), ...(p.cut || [])].map(unclose), CS = 5, grid = new Map(), key = (i, j) => i * 100003 + j;
  cutR.forEach(r => r.forEach((a, k) => {
    const b = r[(k + 1) % r.length], x0 = Math.min(a[0], b[0]) - eps, x1 = Math.max(a[0], b[0]) + eps, y0 = Math.min(a[1], b[1]) - eps, y1 = Math.max(a[1], b[1]) + eps;
    for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++) for (let j = Math.floor(y0 / CS); j <= Math.floor(y1 / CS); j++) { const g = grid.get(key(i, j)); if (g) g.push([a, b]); else grid.set(key(i, j), [[a, b]]); }
  }));
  const onCut = (x, y) => (grid.get(key(Math.floor(x / CS), Math.floor(y / CS))) || []).some(([a, b]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < eps;
  });
  const ox = p.outer.map(q => q[0]), oy = p.outer.map(q => q[1]), bx0 = Math.min(...ox), bx1 = Math.max(...ox), by0 = Math.min(...oy), by1 = Math.max(...oy);
  const solid = (x, y) => x >= bx0 && x <= bx1 && y >= by0 && y <= by1 && inside([x, y], p.outer) && !(p.holes || []).some(h => inside([x, y], h));
  const src = [...(p.lines || []), ...(p.score || []).map(r => { const u = unclose(r); return [...u, u[0]]; })], out = [];
  src.forEach(line => {
    let run = [];
    const flush = () => { if (run.length > 1) { const keep = run.filter((q, i) => !q.mid || i === 0 || i === run.length - 1); out.push(keep.map(q => [q[0], q[1]])); } run = []; };
    for (let i = 0; i < line.length; i++) {
      const a = line[i], b = line[i + 1] || a, n = i + 1 < line.length ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)) : 1;
      for (let j = 0; j < (i + 1 < line.length ? n : 1); j++) {
        const t = j / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
        if (onCut(x, y) || !solid(x, y)) { flush(); continue; }
        const q = [x, y]; q.mid = j > 0; q.seg = i; run.push(q);
      }
    }
    flush();
  });
  p.lines = out; p.score = []; return p;
}

// ---------- Sheet layers ----------
// → { cut: [{ pts, closed }], score: [...], num: [...], txt: [{ text, x, y, h, a }] } in sheet millimetres (y up).
// text: the numbers and labels as real text (txt, centred on x, y, turned by a radians) instead of single-stroke lines.
function layers(sheet, { text = false } = {}) {
  const cut = [], score = [], num = [], txt = [];
  const put = (t, x, y, h, a = 0) => { if (text) txt.push({ text: String(t), x, y, h, a }); else strokeText(t, x, y, h, 'middle', a).forEach(l => num.push({ pts: l, closed: false })); };
  sheet.items.forEach(it => {
    const p = it.p, mv = r => r.map(([x, y]) => [x + it.dx, y + it.dy]);
    [p.outer, ...(p.holes || []), ...(p.cut || [])].forEach(r => cut.push({ pts: mv(r), closed: true }));
    (p.score || []).forEach(r => score.push({ pts: mv(r), closed: true }));
    (p.lines || []).forEach(l => score.push({ pts: mv(l), closed: false }));
    if (p.labelAt) put(p.label, p.labelAt[0] + it.dx, p.labelAt[1] + it.dy, p.labelH || 4);
    (p.nums || []).forEach(t => put(t.text, t.at[0] + it.dx, t.at[1] + it.dy, t.h || 2, t.a || 0));
  });
  return { cut, score, num, txt };
}
const LAYERS = [['cut', 'Cut', '#ff0000', [255, 0, 0]], ['score', 'Score', '#0000ff', [0, 0, 255]], ['num', 'Numbers', '#000000', [0, 0, 0]]];
const CREDIT = '© 2026 Utku Coşkuner';
// The preview beside the sheets (never cut): { lines: [{ pts, closed }], w, h, title: [text lines] } in mm, its drawing
// from 0, 0 to w, h; the title (and the credit) stand above it in single-stroke letters. → lines, width and height.
function previewLines(pv) {
  if (!pv) return null;
  const out = pv.lines.slice(), th = Math.max(4, Math.min(8, pv.w / 60));
  [...(pv.title || []), CREDIT].forEach((t, i) => strokeText(t, 0, pv.h + th * 1.2 + (pv.title.length - i) * th * 1.7, th, 'left').forEach(l => out.push({ pts: l, closed: false })));
  return { lines: out, w: pv.w, h: pv.h + th * 1.2 + (pv.title.length + 1) * th * 1.7 + th };
}
const PGAP = 60;   // between the preview and the first sheet

// ---------- SVG ----------
const deg = a => Math.round((a || 0) * 1800 / Math.PI) / 10;
function svg(sheets, W, H, title, { preview, text = false } = {}) {
  const P = previewLines(preview), x0 = P ? P.w + PGAP : 0, gap = 30, tw = x0 + sheets.length * (W + gap) - gap, y0 = Math.min(0, H - (P ? P.h : 0)), th = H + 24 - y0, f = v => v.toFixed(2);
  const d = l => 'M' + l.pts.map(([x, y]) => f(x) + ',' + f(H - y)).join('L') + (l.closed ? 'Z' : '');
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}mm" height="${th}mm" viewBox="0 ${f(y0)} ${tw} ${f(th)}">\n<title>${esc(title)} · ${CREDIT}</title>\n`;
  if (P) s += `<g id="preview" fill="none" stroke="#888888" stroke-width="0.2"><desc>All plates stacked: a preview, not for cutting.</desc>` + P.lines.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n';
  sheets.forEach((sh, k) => {
    const L = layers(sh, { text });
    s += `<g id="sheet-${k + 1}" transform="translate(${x0 + k * (W + gap)} 0)">\n<rect id="sheet-${k + 1}-frame" width="${W}" height="${H}" fill="none" stroke="#999999" stroke-width="0.1" stroke-dasharray="2 2"/>\n`;
    s += `<text x="0" y="${H + 8}" font-family="Arial" font-size="5" fill="#999999">Sheet ${k + 1} of ${sheets.length}${sh.over ? ' (piece larger than the sheet)' : ''}</text>\n`;
    // Engrave and score first, cut last, so pieces stay in place until they are cut free.
    s += `<g id="sheet-${k + 1}-numbers" fill="none" stroke="#000000" stroke-width="0.1">` + L.num.map(l => `<path d="${d(l)}"/>`).join('') +
      L.txt.map(t => `<text x="${f(t.x)}" y="${f(H - t.y + t.h / 2)}" font-family="Arial" font-size="${f(t.h / 0.716)}" text-anchor="middle" fill="#000000" stroke="none"${t.a ? ` transform="rotate(${-deg(t.a)} ${f(t.x)} ${f(H - t.y)})"` : ''}>${esc(t.text)}</text>`).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-score" fill="none" stroke="#0000ff" stroke-width="0.1">` + L.score.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-cut" fill="none" stroke="#ff0000" stroke-width="0.1">` + L.cut.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n</g>\n';
  });
  return s + '</svg>\n';
}

// ---------- DXF (R12, millimetres; layers CUT, SCORE, NUMBERS, SHEET, PREVIEW) ----------
const f3 = v => (Math.round(v * 1000) / 1000).toString();
function dxf(sheets, W, H, { preview, text = false } = {}) {
  const P = previewLines(preview), x0 = P ? P.w + PGAP : 0, view = window.ATExport.dxfView();
  const gap = 30, o = ['999', 'a_tools laser plates, millimetres. CUT red, SCORE blue, NUMBERS black (engrave), PREVIEW grey (all plates stacked: do not cut). ' + CREDIT.replace('©', '(c)').replace('ş', 's'), '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', ...view.header, '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', ...view.table, '0', 'TABLE', '2', 'LAYER', '70', '5',
    '0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SCORE', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'NUMBERS', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SHEET', '70', '0', '62', '8', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'PREVIEW', '70', '0', '62', '8', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (L, l, ox) => { o.push('0', 'POLYLINE', '8', L, '66', '1', '10', '0', '20', '0', '30', '0', '70', l.closed ? '1' : '0'); l.pts.forEach(([x, y]) => { view.grow(x + ox, y, 0); o.push('0', 'VERTEX', '8', L, '10', f3(x + ox), '20', f3(y), '30', '0'); }); o.push('0', 'SEQEND', '8', L); };
  if (P) P.lines.forEach(l => poly('PREVIEW', l, 0));
  sheets.forEach((sh, k) => {
    const ox = x0 + k * (W + gap), L = layers(sh, { text });
    poly('SHEET', { pts: [[0, 0], [W, 0], [W, H], [0, H]], closed: true }, ox);
    L.num.forEach(l => poly('NUMBERS', l, ox));
    L.txt.forEach(t => o.push('0', 'TEXT', '8', 'NUMBERS', '10', f3(t.x + ox), '20', f3(t.y), '30', '0', '40', f3(t.h), '1', t.text.replace(/×/g, 'x').replace(/[^\x20-\x7e]/g, '?'), '50', String(deg(t.a)), '72', '1', '73', '2', '11', f3(t.x + ox), '21', f3(t.y), '31', '0'));
    L.score.forEach(l => poly('SCORE', l, ox)); L.cut.forEach(l => poly('CUT', l, ox));
  });
  o.push('0', 'ENDSEC', '0', 'EOF');
  view.fill(o);
  return o.join('\n') + '\n';
}

// ---------- LightBurn (.lbrn2) ----------
// Three layers: 00 Cut (red, cut through), 01 Score (blue, light line), 02 Numbers (black, light line). Power and
// speed are placeholders to set for the material; the sheets sit side by side in the workspace. The preview is on the
// tool layer T1 (index 30), which LightBurn never sends to the laser.
function lbrn2(sheets, W, H, { title = '', preview } = {}) {
  const P = previewLines(preview), x0 = P ? P.w + PGAP : 0;
  const gap = 30, f = v => v.toFixed(3), esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const setting = (i, name, power, speed, pri) => `    <CutSetting type="Cut">\n        <index Value="${i}"/>\n        <name Value="${name}"/>\n        <minPower Value="${power}"/>\n        <maxPower Value="${power}"/>\n        <speed Value="${speed}"/>\n        <priority Value="${pri}"/>\n    </CutSetting>\n`;
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<LightBurnProject AppVersion="1.4.03" FormatVersion="1" MaterialHeight="0" MirrorX="False" MirrorY="False">\n    <Notes ShowOnLoad="0" Notes="${esc(title + '. a_tools laser plates in mm. Set power and speed for your material: Cut goes through, Score and Numbers only mark. Numbers and Score run before Cut. The preview on the left (all plates stacked) is on the tool layer T1 and is not cut. ' + CREDIT)}"/>\n`;
  s += setting(0, 'Cut', 60, 10, 2) + setting(1, 'Score', 15, 100, 1) + setting(2, 'Numbers', 12, 120, 0);
  const shape = (l, idx, ox) => {
    const v = l.pts.map(([x, y]) => `V${f(x + ox)} ${f(y)}c0x1c1x1`).join(''), n = l.pts.length;
    const prims = [...Array(l.closed ? n : n - 1)].map((_, i) => `L${i} ${(i + 1) % n}`).join('');
    return `    <Shape Type="Path" CutIndex="${idx}">\n        <XForm>1 0 0 1 0 0</XForm>\n        <VertList>${v}</VertList>\n        <PrimList>${prims}</PrimList>\n    </Shape>\n`;
  };
  if (P) P.lines.forEach(l => { if (l.pts.length > 1) s += shape(l, 30, 0); });
  sheets.forEach((sh, k) => {
    const ox = x0 + k * (W + gap), L = layers(sh);
    L.num.forEach(l => { s += shape(l, 2, ox); }); L.score.forEach(l => { s += shape(l, 1, ox); }); L.cut.forEach(l => { s += shape(l, 0, ox); });
  });
  return s + '</LightBurnProject>\n';
}

// ---------- Vector PDF: one page per sheet, hairlines in pure RGB (red cut, blue score, black numbers) ----------
// With a preview, page 1 shows it in grey (all plates stacked, not for the laser) and the sheets follow.
async function pdf(sheets, W, H, { title = '', hairline = 0.001, preview, text = false } = {}) {
  const pt = 72 / 25.4, enc = new TextEncoder(), objs = [];
  const add = body => { objs.push(body); return objs.length; };
  const deflate = async str => { const cs = new Blob([enc.encode(str)]).stream().pipeThrough(new CompressionStream('deflate')); return new Uint8Array(await new Response(cs).arrayBuffer()); };
  const catalog = add(null), pages = add(null), kids = [], f = v => v.toFixed(3);
  const font = text ? add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>') : 0;
  const page = async (c, w, h) => {
    const data = await deflate(c);
    const content = add({ dict: `<< /Length ${data.length} /Filter /FlateDecode >>`, data });
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${(w * pt).toFixed(2)} ${(h * pt).toFixed(2)}] /Contents ${content} 0 R /Resources << ${font ? `/Font << /F1 ${font} 0 R >> ` : ''}>> >>`));
  };
  // Real text in Helvetica (cap height 0.718 of the size), centred on its point and turned with it.
  const HW = { ' ': 0.278, '.': 0.278, ':': 0.278, '×': 0.584 };
  const pdfText = t => {
    const fs = t.h / 0.718, w = [...t.text].reduce((a, ch) => a + (HW[ch] || 0.556), 0) * fs, c = Math.cos(t.a), s = Math.sin(t.a), ux = -w / 2, uy = -t.h / 2;
    const str = [...t.text].map(ch => (ch === '×' ? '\\327' : /[()\\]/.test(ch) ? '\\' + ch : /[\x20-\x7e]/.test(ch) ? ch : '?')).join('');
    return `BT /F1 ${f(fs)} Tf ${f(c)} ${f(s)} ${f(-s)} ${f(c)} ${f(t.x + ux * c - uy * s)} ${f(t.y + ux * s + uy * c)} Tm (${str}) Tj ET\n`;
  };
  const P = previewLines(preview);
  if (P) {
    let c = `${f(pt)} 0 0 ${f(pt)} 0 0 cm 1 0 0 1 10 10 cm 0.25 w 1 J 1 j 0.45 0.45 0.45 RG\n`;
    P.lines.forEach(l => { c += l.pts.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? 'l' : 'm'}`).join(' ') + (l.closed ? ' h' : '') + ' S\n'; });
    await page(c, P.w + 20, P.h + 20);
  }
  for (const sh of sheets) {
    const L = layers(sh, { text });
    let c = `${f(pt)} 0 0 ${f(pt)} 0 0 cm ${hairline} w 1 J 1 j\n`;
    if (L.txt.length) c += '0 0 0 rg\n' + L.txt.map(pdfText).join('');
    LAYERS.forEach(([k, , , [r, g, b]]) => {
      if (!L[k].length) return;
      c += `${r / 255} ${g / 255} ${b / 255} RG\n`;
      L[k].forEach(l => { c += l.pts.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? 'l' : 'm'}`).join(' ') + (l.closed ? ' h' : '') + ' S\n'; });
    });
    await page(c, W, H);
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${title.replace(/[()\\]/g, '').replace(/[^\x20-\x7e]/g, '?')}) /Author (${CREDIT.replace('©', '\\(c\\)').replace('ş', 's')}) /Producer (a_tools) >>`);
  const parts = [enc.encode('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], offs = []; let len = parts[0].length;
  objs.forEach((o, i) => {
    offs.push(len);
    const head = enc.encode(`${i + 1} 0 obj\n`), body = typeof o === 'string' ? enc.encode(o + '\nendobj\n') : null;
    if (body) { parts.push(head, body); len += head.length + body.length; }
    else { const a = enc.encode(o.dict + '\nstream\n'), b = enc.encode('\nendstream\nendobj\n'); parts.push(head, a, o.data, b); len += head.length + a.length + o.data.length + b.length; }
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${len}\n%%EOF\n`;
  parts.push(enc.encode(xref));
  return new Blob(parts, { type: 'application/pdf' });
}

window.ATLaser = { strokeText, fitH, roomPoint, clipLines, intersect, waterTops, punch, outlines, asRegions, layers, svg, dxf, lbrn2, pdf, LAYERS, CREDIT, strips, lowerRoads, hollow, labelPoint, ringArea, guides, rectAngle };
})();
