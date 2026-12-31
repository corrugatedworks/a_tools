// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools land cover: nine classes on the Sentinel-2 10 m grid, by rule (not a trained model), from the summer and
// winter scenes (NDVI, NDWI, NDBI, NDMI, scene classification), the terrain (slope, wetness) and the mapped
// OpenStreetMap / Overture layers (buildings, roads, water, woods, fields).
// ATCover.classify({ s2, winter, T, A, cover }) → { n, step, half, cls: Uint8Array (0 no data, 1..9), leaf: Uint8Array
//   (1 evergreen, 2 deciduous, 0 unknown or not a tree), count: [per class], date }.
// ATCover.vectorize(lc, { minArea, tol }) → [{ id, key, name, area, polys: [{ outer, holes }] }] in local metres.
// ATCover.change(old, now, cover, { fields, marks }) and ATCover.burn(pre, post, cover, { only, fields }) → { n, cls, classes } for the change and burn maps.
(function () {
const CLASSES = [null,
  { id: 1, key: 'tree', name: 'Trees' }, { id: 2, key: 'shrub', name: 'Shrubs, maquis' }, { id: 3, key: 'grass', name: 'Grass, meadow' },
  { id: 4, key: 'crop', name: 'Fields, crops' }, { id: 5, key: 'wetland', name: 'Wetland' }, { id: 6, key: 'bare', name: 'Bare ground, sand, rock' },
  { id: 7, key: 'paved', name: 'Paved, sealed ground' }, { id: 8, key: 'building', name: 'Buildings' }, { id: 9, key: 'water', name: 'Water' }];
// OpenStreetMap cover codes of ATLand.COVER.
const C = { farmland: 1, grass: 2, park: 3, orchard: 4, vineyard: 5, scrub: 6, wood: 7, wetland: 8, sand: 9, water: 10, road: 11, building: 12, sport: 13 };

// Sample a value grid on a node grid (T: n nodes, row 0 south) at local x, y (nearest node).
const nodeAt = (T, arr, x, y) => { const i = Math.round((x + T.half) / T.step), j = Math.round((y + T.half) / T.step); return arr[Math.max(0, Math.min(T.n - 1, j)) * T.n + Math.max(0, Math.min(T.n - 1, i))]; };

function classify({ s2, winter = null, T = null, A = null, cover = null }) {
  const n = s2.n, N = n * n, step = s2.step, half = s2.half, cls = new Uint8Array(N), leaf = new Uint8Array(N);
  // Per cell: the mapped cover at the centre and the share of buildings and roads around it (for paved against bare).
  const osm = new Uint8Array(N), built = new Float32Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * step, y = half - (j + 0.5) * step, q = j * n + i;
    if (!cover) continue;
    osm[q] = cover.at(x, y);
    let b = 0; for (const [dx, dy] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { const v = cover.at(x + dx * step, y + dy * step); if (v === C.building || v === C.road) b++; }
    built[q] = b / 4;
  }
  // Built share within about 50 m (box filter on an integral image).
  const R = Math.max(1, Math.round(50 / step)), I = new Float64Array((n + 1) * (n + 1));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) I[(j + 1) * (n + 1) + i + 1] = built[j * n + i] + I[j * (n + 1) + i + 1] + I[(j + 1) * (n + 1) + i] - I[j * (n + 1) + i];
  const urban = q => { const i = q % n, j = Math.floor(q / n), i0 = Math.max(0, i - R), i1 = Math.min(n, i + R + 1), j0 = Math.max(0, j - R), j1 = Math.min(n, j + R + 1);
    return (I[j1 * (n + 1) + i1] - I[j0 * (n + 1) + i1] - I[j1 * (n + 1) + i0] + I[j0 * (n + 1) + i0]) / ((i1 - i0) * (j1 - j0)); };
  const wAt = winter ? (arr, x, y) => ATSentinel.at(winter, arr, x, y) : () => NaN;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i, x = -half + (i + 0.5) * step, y = half - (j + 0.5) * step, o = osm[q];
    const v = s2.ndvi[q], ndwi = s2.ndwi[q], ndbi = s2.ndbi[q], sc = s2.scl[q];
    const vw = winter ? wAt(winter.ndvi, x, y) : NaN;
    const slope = T && A ? nodeAt(T, A.slope, x, y) : 0, twi = T && A ? nodeAt(T, A.twi, x, y) : 0;
    let c = 0;
    if (o === C.building) c = 8;
    else if (o === C.water || (sc === 6 && !(ndwi < -0.1)) || ndwi > 0.15) c = o === C.road ? 7 : 9;
    else if (o === C.road) c = 7;
    else if (isNaN(v)) c = { [C.wood]: 1, [C.scrub]: 2, [C.grass]: 3, [C.park]: 3, [C.farmland]: 4, [C.vineyard]: 4, [C.orchard]: 4, [C.wetland]: 5, [C.sand]: 6, [C.sport]: 3 }[o] || 0;
    else if (o === C.wetland || (o !== C.sport && twi > 11 && slope < 3 && ndwi > -0.25 && v > 0.15 && v < 0.6)) c = 5;
    else if (v < 0.18) c = o === C.sand ? 6 : (urban(q) > 0.25 || (urban(q) > 0.1 && ndbi > 0)) ? 7 : 6;
    else if (o === C.sport) c = 3;   // a watered pitch is as green as woods: grass all the same
    else if (o === C.farmland || o === C.vineyard) c = v > 0.65 && vw > 0.55 ? 1 : 4;
    else if (o === C.orchard) c = v > 0.45 ? 1 : 4;
    else if (o === C.wood) c = v > 0.38 ? 1 : v > 0.28 ? 2 : 3;
    else if (o === C.scrub) c = v > 0.62 ? 1 : 2;
    else {
      // Fields swing strongly between seasons on flat ground: a winter crop is green in February and stubble in
      // July, a summer crop the other way round. Trees and maquis keep green on slopes.
      // In town, ground that greens in winter and dries in summer is grass on empty lots, not a field.
      const swing = isNaN(vw) ? 0 : Math.abs(v - vw), flat = slope < 4, town = urban(q) > 0.12;
      if (flat && swing > 0.28 && o !== C.park && o !== C.grass && !town) c = 4;
      else if (v >= 0.6) c = 1;
      else if (v >= 0.45) c = flat && o !== C.park && !(vw > 0.4) ? (o === C.grass || town ? 3 : 4) : (vw > 0.45 || slope >= 8 ? 1 : 2);
      else if (v >= 0.3) c = slope >= 6 || vw > 0.35 ? 2 : 3;
      else c = 3;
    }
    cls[q] = c;
    // Evergreen against deciduous, from the winter scene: evergreen crowns stay green; deciduous ones drop.
    if ((c === 1 || c === 2) && !isNaN(vw)) leaf[q] = vw >= 0.45 || vw >= 0.8 * v ? 1 : v - vw > 0.15 ? 2 : 0;
  }
  // Majority filter (3 × 3) on the spectral classes, so single noisy cells join their neighbours; mapped buildings,
  // roads and water stay as drawn.
  const out = Uint8Array.from(cls), cnt = new Uint8Array(10);
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const q = j * n + i; if (cls[q] >= 7 && osm[q] >= C.water) continue;
    cnt.fill(0); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) cnt[cls[q + dj * n + di]]++;
    let best = cls[q]; for (let k = 1; k < 10; k++) if (cnt[k] > cnt[best] && cnt[k] >= 5) best = k;
    if (best === 8 || (best === 7 && osm[q] !== C.road && cls[q] !== 7)) continue;   // never invent a building
    if (osm[q] === C.sport && (best === 1 || best === 2)) continue;   // nor trees on a sports ground
    out[q] = best;
  }
  const count = new Array(10).fill(0); out.forEach(c => count[c]++);
  return { n, step, half, cls: out, leaf, count, date: s2.date, winterDate: winter ? winter.date : '' };
}

// Leaf type at local x, y: 'conifer' (evergreen), 'broad' (deciduous) or '' (unknown).
function leafAt(lc, x, y) {
  if (!lc) return '';
  const i = Math.floor((x + lc.half) / lc.step), j = Math.floor((lc.half - y) / lc.step);
  if (i < 0 || j < 0 || i >= lc.n || j >= lc.n) return '';
  const v = lc.leaf[j * lc.n + i]; return v === 1 ? 'conifer' : v === 2 ? 'broad' : '';
}
function clsAt(lc, x, y) {
  const i = Math.floor((x + lc.half) / lc.step), j = Math.floor((lc.half - y) / lc.step);
  return i < 0 || j < 0 || i >= lc.n || j >= lc.n ? 0 : lc.cls[j * lc.n + i];
}

// Outlines of each class: the class grid as cells (row 0 north) read as nodes of a grid half a cell smaller, so
// ATTerrain.plateRegions traces them; rings on that inner edge are pushed out to the square. Two classes that touch get
// one and the same border: each border is simplified as a whole, from where a third class meets it to the next such
// point, so the outlines of neighbours never cross. Where two classes meet corner to corner, the higher id runs through.
function regions(g, ids, { minArea = 200, tol = null } = {}) {
  const n = g.n, step = g.step, half = g.half - step / 2, z = new Float32Array(n * n), out = [];
  const Tg = { n, step, half, min: 0 }, sq = g.half, snap = p => [Math.abs(Math.abs(p[0]) - half) < 1e-6 ? Math.sign(p[0]) * sq : p[0], Math.abs(Math.abs(p[1]) - half) < 1e-6 ? Math.sign(p[1]) * sq : p[1]];
  tol = tol == null ? step * 0.35 : tol;
  const cell = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? -1 : g.cls[(n - 1 - j) * n + i]);
  // Outline points sit halfway between two cells: put them exactly there, and read the class on the other side.
  const half2 = v => Math.max(0, Math.min(n - 1, Math.round((v + half) / step * 2) / 2));
  const trace = (ring, id) => {
    const hs = ring.map(p => [half2(p[0]), half2(p[1])]);
    const across = hs.map(([u, v]) => { const a = cell(Math.floor(u), Math.floor(v)), b = cell(Math.ceil(u), Math.ceil(v)); return u % 1 === 0 && v % 1 === 0 ? -1 : a === id ? b : a; });
    // A border ends where the class on the other side changes, or where three classes meet between two points.
    const ends = hs.map(([u, v], i) => { const k = (i + hs.length - 1) % hs.length, a = Math.floor((u + hs[k][0]) / 2), b = Math.floor((v + hs[k][1]) / 2);
      return across[i] !== across[k] || new Set([cell(a, b), cell(a + 1, b), cell(a, b + 1), cell(a + 1, b + 1)]).size > 2; });
    return simplifyShared(hs.map(([u, v]) => snap([u * step - half, v * step - half])), ends, tol);
  };
  ids.forEach(id => {
    let any = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = g.cls[(n - 1 - j) * n + i]; z[j * n + i] = c === id ? 1 : c < id ? 1e-3 : -1e-3; any += c === id; }
    if (!any) return;
    const polys = ATTerrain.plateRegions(Tg, 0.5, z).map(pg => ({ outer: trace(pg.outer, id), holes: pg.holes.map(h => trace(h, id)).filter(h => Math.abs(ATTerrain.signedArea(h)) >= minArea / 4) }))
      .filter(pg => Math.abs(ATTerrain.signedArea(pg.outer)) >= minArea);
    if (polys.length) out.push({ id, polys, area: any * step * step });
  });
  return out;
}
function vectorize(lc, opts) { return regions(lc, [1, 2, 3, 4, 5, 6, 7, 8, 9], opts).map(r => ({ ...r, key: CLASSES[r.id].key, name: CLASSES[r.id].name })); }
// Simplifies a ring border by border (ends: a new border starts at this point). The ends of a border stay, and it is always
// read in the same direction, so both neighbours get the same points.
function simplifyShared(r, ends, tol) {
  const n = r.length, less = (a, b) => a[0] - b[0] || a[1] - b[1];
  if (n < 4 || !(tol > 0)) return r;
  let s = ends.indexOf(true); const whole = s < 0;
  if (whole) { s = 0; r.forEach((p, i) => { if (less(p, r[s]) < 0) s = i; }); }
  const at = i => r[(s + i) % n], out = [];
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && !ends[(s + j + 1) % n]) j++;
    const arc = []; for (let k = i; k <= j; k++) arc.push(at(k));
    if (whole) arc.push(at(0));
    const flip = whole ? less(arc[1], arc[arc.length - 2]) > 0 : less(arc[0], arc[arc.length - 1]) > 0;
    if (flip) arc.reverse();
    let o = arc.length < 3 ? arc : simplify(arc, tol, 3);
    if (flip) o = o.slice().reverse();
    if (whole) o = o.slice(0, -1);
    out.push(...o); i = j + 1;
  }
  return out.length >= 3 ? out : r;
}
// Douglas–Peucker on a closed ring, or on an open line of at least `least` points.
function simplify(r, tol, least = 8) {
  if (r.length < least || !(tol > 0)) return r;
  const keep = new Uint8Array(r.length); keep[0] = keep[r.length - 1] = 1;
  const st = [[0, r.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = r[a], [bx, by] = r[b], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) { const d = l > 1e-9 ? Math.abs((r[i][0] - ax) * dy - (r[i][1] - ay) * dx) / l : Math.hypot(r[i][0] - ax, r[i][1] - ay); if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  const o = r.filter((_, i) => keep[i]); return o.length >= Math.min(3, least - 1) ? o : r;
}

// Change between two summer scenes: 1 new building or road (on the map today), 2 vegetation lost, 3 vegetation gained,
// 4 water gained, 5 water lost, 6 built ground that was cleared, 7 bare ground where plants were (works, or paving that is
// not on the map), 0 no clear change / no data. On fields only a new building or water counts: they are bare after every
// harvest. fields(q): is this cell a field; marks: { gone, works }, cells that OpenStreetMap marks as demolished or as a
// building site.
// Cleared: under a building of the map the ground got much brighter (red, near and short infrared: roofs, their shadows
// and street trees give way to soil and rubble) and is not green, in a patch of at least 5 cells of 3 × 3. A cell is
// 10 m, so this finds blocks and large buildings, never a single house for sure. A new light roof can look the same.
const CHANGE = [null, { id: 1, name: 'New building or road' }, { id: 2, name: 'Vegetation lost' }, { id: 3, name: 'Vegetation gained' }, { id: 4, name: 'Became water' }, { id: 5, name: 'Water receded' },
  { id: 6, name: 'Cleared or demolished' }, { id: 7, name: 'Bare ground, works' }];
const CLEARED = 0.08;
function change(old, now, cover = null, { fields = null, marks = null } = {}) {
  const n = now.n, N = n * n, cls = new Uint8Array(N), count = new Array(8).fill(0), lit = new Uint8Array(N); let valid = 0;
  const K = ['red', 'nir', 'swir16'].filter(k => now.b && old.b && now.b[k] && old.b[k]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i, x = -now.half + (i + 0.5) * now.step, y = now.half - (j + 0.5) * now.step;
    const v1 = now.ndvi[q], v0 = ATSentinel.at(old, old.ndvi, x, y), w1 = now.ndwi[q], w0 = ATSentinel.at(old, old.ndwi, x, y);
    if (K.length === 3 && v1 < 0.25) { let d = 0; for (const k of K) d += now.b[k][q] - ATSentinel.at(old, old.b[k], x, y); lit[q] = d / 3 > CLEARED ? 1 : 0; }
    if (isNaN(v1) || isNaN(v0)) continue;
    valid++;
    const o = cover ? cover.at(x, y) : 0, dv = v1 - v0, field = o === C.farmland || o === C.vineyard || !!(fields && fields(q));
    // Water is dark in the near infrared: a river that was only green with algae is not new water.
    const wet = (s, r) => s.b && s.b.nir && r < 0.12, r0 = old.b && old.b.nir ? ATSentinel.at(old, old.b.nir, x, y) : 1;
    let c = 0;
    if (w1 > 0.15 && !(w0 > 0) && !wet(old, r0)) c = 4;
    else if (w0 > 0.15 && !(w1 > 0) && !wet(now, now.b && now.b.nir ? now.b.nir[q] : 1)) c = 5;
    else if (dv < -0.2 && v1 < 0.25 && (o === C.building || o === C.road)) c = 1;
    else if (o === C.building && v0 < 0.35 && lit[q]) c = 6;
    else if (field || o === C.water) c = 0;
    else if (dv < -0.2 && v1 < 0.2) c = 7;
    else if (dv < -0.22) c = 2;
    else if (dv > 0.22) c = 3;
    cls[q] = c;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i; if (cls[q] !== 6) continue; let near = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (i + a >= 0 && i + a < n && j + b >= 0 && j + b < n && lit[q + b * n + a]) near++;
    if (near < 5) cls[q] = 0;
  }
  if (marks) for (let q = 0; q < N; q++) { if (marks.gone && marks.gone[q]) cls[q] = 6; else if (marks.works && marks.works[q] && cls[q] !== 6) cls[q] = 7; }
  cls.forEach(c => count[c]++);
  return { n, step: now.step, half: now.half, cls, count, valid, classes: CHANGE, from: old.date, to: now.date };
}
// Burn severity from the normalised burn ratio: dNBR = NBR before − NBR after (USGS classes), or the NBR alone
// when no earlier scene is at hand (then 1 = likely burnt: low NBR on ground that is not water, built or bare).
const BURN = [null, { id: 1, name: 'Low severity (dNBR 0.10–0.27)' }, { id: 2, name: 'Moderate-low (0.27–0.44)' }, { id: 3, name: 'Moderate-high (0.44–0.66)' }, { id: 4, name: 'High severity (> 0.66)' }, { id: 5, name: 'Greener than before (dNBR < −0.25)' }];
// only(q): the cells to look at (inside the edge of a fire); fields(q): cells to leave out, as harvested fields look burnt.
function burn(pre, post, cover = null, { only = null, fields = null } = {}) {
  const n = post.n, N = n * n, cls = new Uint8Array(N), count = new Array(6).fill(0), dnbr = new Float32Array(N).fill(NaN); let valid = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i, x = -post.half + (i + 0.5) * post.step, y = post.half - (j + 0.5) * post.step, o = cover ? cover.at(x, y) : 0;
    if (only ? !only(q) : o === C.farmland || o === C.vineyard || (fields && fields(q))) continue;
    if (o === C.water || o === C.building || o === C.road || post.ndwi[q] > 0.1) continue;
    const a = pre ? ATSentinel.at(pre, pre.nbr, x, y) : NaN, b = post.nbr[q];
    if (isNaN(b) || (pre && isNaN(a))) continue;
    valid++;
    let c = 0;
    if (pre) { const d = a - b; dnbr[q] = d; c = d >= 0.66 ? 4 : d >= 0.44 ? 3 : d >= 0.27 ? 2 : d >= 0.1 ? 1 : d < -0.25 && !only ? 5 : 0; }
    else c = b < -0.1 && post.ndvi[q] < 0.25 && post.ndbi[q] > 0.05 ? 2 : 0;
    cls[q] = c; count[c]++;
  }
  return { n, step: post.step, half: post.half, cls, count, valid, dnbr, classes: BURN, from: pre ? pre.date : '', to: post.date, single: !pre };
}

window.ATCover = { CLASSES, CHANGE, BURN, classify, vectorize, regions, leafAt, clsAt, change, burn, simplify };
})();
