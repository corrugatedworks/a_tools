// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools terrain library: an elevation grid for a square site from open terrain tiles, refined for a site model
// (bicubic surface, carved stream beds, road benches, building pads), plus contours, closed plates for laser cutting,
// slope, aspect, hillshade, flow accumulation, streams and wetness.
// Grid T = { n, step, half, z: Float32Array(n * n) } in metres above sea level; node (i, j) sits at
// x = -half + i * step (east), y = -half + j * step (north); index j * n + i. Needs ATUtm.
(function () {
const rad = Math.PI / 180;
const MAPTERHORN = (z, x, y) => `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`;
const TERRARIUM = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
// Bare ground (roofs and trees taken off): GEM-15 DTM, 15 m, one cloud-optimised GeoTIFF per 1° cell in the cell's UTM
// zone (CC BY 4.0, "This dataset is produced by Google"), and GEDTM30 v1.2, 30 m, one world file in lat/lng (CC BY 4.0,
// OpenGeoHub). Both on EGM2008 heights, like Copernicus GLO-30. Cells: folder of ten degrees, then w<lng>s<lat>, minus as m.
const GEM15 = (lat, lng) => { const a = Math.floor(lat), b = Math.floor(lng), t = v => (v < 0 ? 'm' : 'p') + Math.abs(Math.floor(v / 10) * 10), c = v => (v < 0 ? 'm' : '') + Math.abs(v);
  return `https://storage.googleapis.com/climate-and-sustainability/gem-15_v1.1.0/${t(a)}_${t(b)}/w${c(b)}s${c(a)}/dtm/zall/mosaic.tif`; };
const GEDTM30 = 'https://s3.opengeohub.org/global/dtm/v1.2/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif';

// ---------- Tiles ----------
const tx = (lng, z) => (lng + 180) / 360 * 2 ** z;
const ty = (lat, z) => { const s = Math.sin(lat * rad); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z; };
async function fetchTile(url, ms = 20000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) return null;
    const blob = await r.blob(), src = r.headers.get('x-amz-meta-x-imagery-sources') || '';
    // No colour management or premultiplying: the colour channels are the height.
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, e = new Float32Array(bmp.width * bmp.height);
    for (let k = 0; k < e.length; k++) { const v = d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768; e[k] = d[4 * k + 3] < 250 || v < -11000 ? NaN : v; }
    return { e, ts: bmp.width, src };
  } finally { clearTimeout(t); }
}
// Highest zoom with data at the point (Mapterhorn has national lidar at z13–z17 in some countries, Copernicus at z12).
async function mapterhornMaxZoom(lat, lng) {
  const zs = [17, 16, 15, 14, 13, 12];
  const ok = await Promise.all(zs.map(z => fetch(MAPTERHORN(z, Math.floor(tx(lng, z)), Math.floor(ty(lat, z))), { method: 'HEAD' }).then(r => r.ok, () => false)));
  const i = ok.indexOf(true); return i < 0 ? 12 : zs[i];
}

// Mosaic of tiles at zoom z covering the lat/lng box, with missing tiles filled from a parent tile.
async function mosaic(urlFn, z, box, maxUp = 4, onTile = () => {}) {
  const X0 = Math.floor(tx(box.w, z)), X1 = Math.floor(tx(box.e, z)), Y0 = Math.floor(ty(box.n, z)), Y1 = Math.floor(ty(box.s, z));
  const tiles = new Map(), jobs = [], srcs = new Set(); let done = 0, missing = 0, ts = 256;
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) jobs.push([x, y]);
  if (jobs.length > 64) throw new Error('too many tiles');
  await Promise.all(jobs.map(async ([x, y]) => {
    let t = null, up = 0;
    for (; up <= maxUp && !t; up++) { try { t = await fetchTile(urlFn(z - up, x >> up, y >> up)); } catch (e) { t = null; } if (t) break; }
    onTile(++done, jobs.length);
    if (!t) { missing++; return; }
    if (t.src) srcs.add(t.src.split('/')[0]);
    ts = t.ts;
    tiles.set(x + ',' + y, up ? { ...t, up, ox: (x - ((x >> up) << up)) * t.ts / 2 ** up, oy: (y - ((y >> up) << up)) * t.ts / 2 ** up } : { ...t, up: 0, ox: 0, oy: 0 });
  }));
  if (missing === jobs.length) throw new Error('no tiles');
  // Height at global pixel (gx, gy) of zoom z (tile size ts), NaN where nothing loaded.
  const px = (gx, gy) => {
    const X = Math.floor(gx / ts), Y = Math.floor(gy / ts), t = tiles.get(X + ',' + Y); if (!t) return NaN;
    const k = 2 ** t.up, lx = Math.min(t.ts - 1, Math.floor(t.ox + (gx - X * ts) / k)), ly = Math.min(t.ts - 1, Math.floor(t.oy + (gy - Y * ts) / k));
    return t.e[ly * t.ts + lx];
  };
  return { z, ts, px, missing, total: jobs.length, srcs: [...srcs], up: Math.max(0, ...[...tiles.values()].map(t => t.up)) };
}
// Catmull-Rom bicubic sample at continuous pixel position (pixel centres at +0.5).
function bicubic(px, gx, gy) {
  gx -= 0.5; gy -= 0.5;
  const x = Math.floor(gx), y = Math.floor(gy), fx = gx - x, fy = gy - y;
  const w = t => [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];
  const wx = w(fx), wy = w(fy); let s = 0, ws = 0, near = NaN;
  for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
    const v = px(x - 1 + a, y - 1 + b); if (isNaN(v)) continue;
    const k = wx[a] * wy[b]; s += v * k; ws += k; if (a === 1 + (fx > 0.5) && b === 1 + (fy > 0.5)) near = v;
  }
  return ws > 0.5 ? s / ws : near;
}

// Heights at points from a cloud-optimised GeoTIFF in lat/lng (4326) or UTM (326xx / 327xx), bicubic, NaN where it has
// none. pts: [{ lat, lng }], out: Float32Array of the same length (only NaN entries are filled). step: metres between
// points (picks the overview). Returns how many points it filled.
async function cogHeights(url, pts, idx, out, step) {
  const img = await ATCog.open(url), e = img.epsg || 4326;
  const utm = e > 32600 && e < 32761, deg = e === 4326;
  if (!utm && !deg) throw new Error('crs ' + e);
  const xy = utm ? (lat, lng) => { const u = ATUtm.toUtm(lat, lng, e % 100, e > 32700); return [u.e, u.n]; } : (lat, lng) => [lng, lat];
  const unit = deg ? 1 / 111320 : 1;
  let lv = img.levels[0]; for (const l of img.levels) if (Math.abs(l.sx) <= step * unit * 0.75) lv = l;
  const P = idx.map(k => { const [X, Y] = xy(pts[k].lat, pts[k].lng); return ATCog.pixel(lv, X, Y); });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  P.forEach(([gx, gy]) => { x0 = Math.min(x0, gx); x1 = Math.max(x1, gx); y0 = Math.min(y0, gy); y1 = Math.max(y1, gy); });
  if (x1 < 0 || y1 < 0 || x0 >= lv.W || y0 >= lv.H) return 0;
  const win = await ATCog.read(lv, x0 - 3, y0 - 3, x1 + 4, y1 + 4, { maxTiles: 64 }), nd = img.nodata;
  const px = (i, j) => { i -= win.x0; j -= win.y0; if (i < 0 || j < 0 || i >= win.w || j >= win.h) return NaN; const v = win.data[j * win.w + i]; return v === nd || !(v > -500 && v < 9000) ? NaN : v; };
  let got = 0;
  idx.forEach((k, m) => { if (!isNaN(out[k])) return; const v = bicubic(px, P[m][0], P[m][1]); if (!isNaN(v)) { out[k] = v; got++; } });
  return got;
}
// Bare ground at the points: GEM-15 per 1° cell, then GEDTM30 where GEM-15 has nothing (outside its cover, water and
// low-texture masks). Returns { z, gem, ged } (counts filled by each).
async function bareHeights(pts, step, onStep = () => {}) {
  const z = new Float32Array(pts.length).fill(NaN), cells = new Map();
  pts.forEach((p, k) => { const u = GEM15(p.lat, p.lng); if (!cells.has(u)) cells.set(u, []); cells.get(u).push(k); });
  let gem = 0, ged = 0;
  onStep('Elevation · GEM-15 bare ground');
  await Promise.all([...cells].map(([u, idx]) => cogHeights(u, pts, idx, z, step).then(c => { gem += c; }, () => {})));
  const rest = []; z.forEach((v, k) => { if (isNaN(v)) rest.push(k); });
  if (rest.length) { onStep('Elevation · GEDTM30 bare ground'); try { ged = await cogHeights(GEDTM30, pts, rest, z, step); } catch (e) { /* not reached */ } }
  return { z, gem, ged };
}

// Elevation grid for the square |x|, |y| <= half around o. n: nodes per side. ground: 'surface' (roofs and trees in,
// as the tiles give it) or 'bare' (GEM-15, else GEDTM30; national lidar from Mapterhorn is kept where there is some).
// The grid notes where its heights came from in T.src (with the resolution) and T.ground.
async function load(o, half, { n = 301, onStep = () => {}, source = 'auto', ground = 'surface' } = {}) {
  const L = ATUtm.local(o), pad = 4 * 2 * half / (n - 1) + 60;
  const sw = L.ll(-half - pad, -half - pad), ne = L.ll(half + pad, half + pad), box = { w: sw.lng, s: sw.lat, e: ne.lng, n: ne.lat };
  const step = 2 * half / (n - 1), cos = Math.cos(o.lat * rad);
  const zoomFor = (ts, zmax) => {   // finest zoom up to zmax whose pixels are not much smaller than the grid, within 36 tiles
    let z = zmax;
    while (z > 8 && 40075016.686 * cos / (2 ** (z - 1) * ts) <= step * 1.01) z--;
    while (z > 8 && (Math.floor(tx(box.e, z)) - Math.floor(tx(box.w, z)) + 1) * (Math.floor(ty(box.s, z)) - Math.floor(ty(box.n, z)) + 1) > 36) z--;
    return z;
  };
  let M = null, label = '', res = 0, zmax = 12;
  // Bare ground first, unless Mapterhorn has a national lidar model here (finer, and a ground model already).
  let bare = null;
  if (ground === 'bare') {
    if (source !== 'terrarium') zmax = await mapterhornMaxZoom(o.lat, o.lng).catch(() => 12);
    if (zmax < 13) {
      const pts = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push(L.ll(-half + i * step, -half + j * step));
      try { bare = await bareHeights(pts, step, onStep); } catch (e) { bare = null; }
      if (bare && bare.gem + bare.ged < pts.length * 0.5) bare = null;   // not this site: the surface model, said so below
    }
  }
  if (source !== 'terrarium' && !(bare && bare.gem + bare.ged === n * n)) {
    try {
      onStep('Elevation · Mapterhorn');
      if (ground !== 'bare') zmax = await mapterhornMaxZoom(o.lat, o.lng);
      const z = zoomFor(512, zmax);
      M = await mosaic(MAPTERHORN, z, box, 4, (d, t) => onStep(`Elevation · Mapterhorn ${d}/${t}`));
      if (M.missing > M.total * 0.1) throw new Error('gaps');
      res = zmax >= 13 ? 40075016.686 * cos / (2 ** zmax * 512) : 30;
      label = zmax >= 13 ? `Mapterhorn · national lidar (~${res < 2 ? res.toFixed(1) : Math.round(res)} m)` : 'Mapterhorn · Copernicus GLO-30 (30 m)';
    } catch (e) { M = null; }
  }
  if (!M && !(bare && bare.gem + bare.ged === n * n)) {
    onStep('Elevation · Terrarium');
    const z = zoomFor(256, 15);
    M = await mosaic(TERRARIUM, z, box, 4, (d, t) => onStep(`Elevation · Terrarium ${d}/${t}`));
    const s = M.srcs.join(', ');
    res = /eudem/.test(s) ? 25 : /ned|3dep|usgs/.test(s) ? 10 : /srtm/.test(s) ? 30 : 30;
    label = `Terrarium tiles${s ? ' · ' + s.replace(/eudem/, 'EU-DEM').replace(/srtm/, 'SRTM').replace(/gmted/, 'GMTED') : ''} (~${res} m)`;
  }
  const zz = bare ? bare.z : new Float32Array(n * n).fill(NaN), sc = M ? 2 ** M.z * M.ts : 0;
  let bad = 0, sum = 0, cnt = 0, fill = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (isNaN(zz[k]) && M) { const ll = L.ll(-half + i * step, -half + j * step); zz[k] = bicubic(M.px, (ll.lng + 180) / 360 * sc, ty(ll.lat, M.z) / 2 ** M.z * sc); if (bare) fill++; }
    const v = zz[k]; if (isNaN(v)) bad++; else { sum += v; cnt++; }
  }
  let kind = 'surface';
  if (bare) {   // say which bare-ground model gave most of the grid, and what filled its gaps
    const N = n * n, main = bare.gem >= bare.ged ? 'GEM-15 DTM' : 'GEDTM30', r0 = main === 'GEM-15 DTM' ? 15 : 30;
    const parts = [bare.gem && main !== 'GEM-15 DTM' ? `GEM-15 ${Math.round(100 * bare.gem / N)}%` : '', bare.ged && main !== 'GEDTM30' ? `GEDTM30 ${Math.round(100 * bare.ged / N)}%` : '', fill ? `surface model ${Math.round(100 * fill / N)}%` : ''].filter(Boolean);
    label = `${main} · bare ground${parts.length ? ', gaps from ' + parts.join(', ') : ''} (${r0} m)`; res = r0; kind = 'bare';
  } else if (ground === 'bare' && zmax >= 13) { kind = 'bare'; label = label.replace(' (', ' · bare ground (') }   // national lidar: a ground model already
  else if (ground === 'bare') label = label.replace(' (', ' · no bare-ground model here (');
  if (!cnt) throw Object.assign(new Error('elevation'), { why: 'No elevation data was found for this place.' });
  if (bad) for (let k = 0; k < zz.length; k++) if (isNaN(zz[k])) zz[k] = sum / cnt;
  const T = { n, step, half, z: zz, src: label, res, ground: kind, site: { lat: o.lat, lng: o.lng } };
  return stats(T);
}
function stats(T) { let mn = Infinity, mx = -Infinity; for (const v of T.z) { if (v < mn) mn = v; if (v > mx) mx = v; } T.min = mn; T.max = mx; return T; }

// Height at local x, y on the same two triangles per cell as the mesh (diagonal (i, j)–(i+1, j+1)).
function at(T, x, y, zArr = T.z) {
  const n = T.n, gx = Math.min(n - 1.000001, Math.max(0, (x + T.half) / T.step)), gy = Math.min(n - 1.000001, Math.max(0, (y + T.half) / T.step));
  const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, E = (a, b) => zArr[b * n + a];
  const a = E(i, j), b = E(i + 1, j), c = E(i + 1, j + 1), d = E(i, j + 1);
  return fx >= fy ? a + fx * (b - a) + fy * (c - b) : a + fy * (d - a) + fx * (c - d);
}

// ---------- Refining for a site model ----------
// Apply fn(k, target, t) to every node within h + bank of a polyline whose heights along it are zs;
// t = 0 inside the half-width h, rising to 1 at the outer edge of the bank. Nearest line wins per call.
function corridor(T, pts, zs, h, bank, fn) {
  const n = T.n, s = T.step, best = new Map();
  for (let q = 0; q + 1 < pts.length; q++) {
    const [ax, ay] = pts[q], [bx, by] = pts[q + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, R = h + bank;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R + T.half) / s)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + R + T.half) / s));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - R + T.half) / s)), j1 = Math.min(n - 1, Math.ceil((Math.max(ay, by) + R + T.half) / s));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -T.half + i * s, y = -T.half + j * s, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const d = Math.hypot(x - ax - u * dx, y - ay - u * dy); if (d > R) continue;
      const k = j * n + i, b = best.get(k);
      if (!b || d < b.d) best.set(k, { d, z: zs[q] + u * (zs[q + 1] - zs[q]) });
    }
  }
  best.forEach((b, k) => fn(k, b.z, b.d <= h ? 0 : (b.d - h) / bank));
}
// Points every maxLen metres along a line.
function densify(pts, maxLen) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / maxLen));
    for (let m = 1; m <= k; m++) out.push([ax + (bx - ax) * m / k, ay + (by - ay) * m / k]);
  }
  return out;
}
const smooth01 = t => t * t * (3 - 2 * t);

// Flat platforms under buildings (at the median ground of the footprint), blended over `blend` metres.
function pads(T, buildings, blend = 4) {
  const n = T.n, s = T.step, z = T.z;
  buildings.forEach(b => {
    const r = b.outer; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    r.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const i0 = Math.max(0, Math.floor((x0 - blend + T.half) / s)), i1 = Math.min(n - 1, Math.ceil((x1 + blend + T.half) / s));
    const j0 = Math.max(0, Math.floor((y0 - blend + T.half) / s)), j1 = Math.min(n - 1, Math.ceil((y1 + blend + T.half) / s));
    if (i1 < i0 || j1 < j0) return;
    const under = [], ring = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const p = [-T.half + i * s, -T.half + j * s];
      if (inside(p, r)) under.push(j * n + i); else { const d = distRing(p, r); if (d < blend) ring.push([j * n + i, d]); }
    }
    const samples = under.length ? under.map(k => z[k]) : r.map(([x, y]) => at(T, x, y));
    samples.sort((a, c) => a - c);
    const target = samples[samples.length >> 1];
    b.pad = target;
    under.forEach(k => z[k] = target);
    ring.forEach(([k, d]) => { const t = smooth01(d / blend); z[k] = target * (1 - t) + z[k] * t; });
  });
  return stats(T);
}
// Do the remains inside an outline show in the ground itself? Only in data finer than 1 m, where the heights inside differ
// by more than thr metres once the slope is taken out (each node against the mean of the ground within r metres of it).
function remains(T, outer, holes = [], { thr = 0.5, r = 4 } = {}) {
  if (!(T.res > 0 && T.res < 1)) return false;
  const n = T.n, s = T.step, R = Math.floor(r / s), xs = outer.map(p => p[0]), ys = outer.map(p => p[1]), I = v => (v + T.half) / s; if (R < 1) return false;
  let lo = Infinity, hi = -Infinity;
  for (let j = Math.max(R, Math.ceil(I(Math.min(...ys)))); j <= Math.min(n - 1 - R, I(Math.max(...ys))); j++) for (let i = Math.max(R, Math.ceil(I(Math.min(...xs)))); i <= Math.min(n - 1 - R, I(Math.max(...xs))); i++) {
    const p = [-T.half + i * s, -T.half + j * s]; if (!inside(p, outer) || holes.some(h => inside(p, h))) continue;
    let sum = 0, c = 0; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if ((a * a + b * b) * s * s <= r * r) { sum += T.z[(j + b) * n + i + a]; c++; }
    const d = T.z[j * n + i] - sum / c; lo = Math.min(lo, d); hi = Math.max(hi, d);
  }
  return hi - lo > thr;
}
// Earthworks of forts and old sites that the heights do not show, from their lines on the map (ATLand.parse, `earth`). What is
// shaped is worked out once, on the measured ground, and then put on any grid of the same size: { scarps, ditches, theatres:
// the keys of those shaped, stages: the same with the way they open (out) and the height of their rim (rise), apply(T) }. The ground stays as measured where it shows them already.
// - A bank rises 1.5 m on its left and falls 1.5 m on its right, fading out 14 m from the line and at its two ends. A dry
//   ditch goes down 4 m, a moat 2 m. Only inside the grounds of a fort, a castle or an old site (or within 30 m), so no road
//   bank and no pond. When half of the lines of the place show a step of over a metre, none of them is touched.
//   On data finer than 10 m only the grounds of forts and castles count: the low banks of an old site are in the data as they are.
// - An antique theatre on a slope becomes a half bowl, from the orchestra up to its rim. Only on data of 10 m and coarser,
//   and only when the way the ground falls and the straight side of the outline agree within 30°.
function earthworks(T, { scarps = [], ditches = [], sites = [], theatres = [] } = {}) {
  const n = T.n, s = T.step, h = T.half, add = new Map(), set = new Map(), res = { scarps: 0, ditches: 0, theatres: [], stages: [] };
  const sm = t => (t <= 0 ? 0 : t >= 1 ? 1 : smooth01(t)), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const nodes = (r, m, fn) => {   // the grid points of the box around some points, m metres wider
    const xs = r.map(p => p[0]), ys = r.map(p => p[1]), lo = v => Math.max(0, Math.ceil((v - m + h) / s)), hi = v => Math.min(n - 1, Math.floor((v + m + h) / s));
    const i0 = lo(Math.min(...xs)), i1 = hi(Math.max(...xs)), j1 = hi(Math.max(...ys));
    for (let j = lo(Math.min(...ys)); j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i, [-h + i * s, -h + j * s]);
  };
  const known = T.res < 10 ? sites.filter(a => !a.old) : sites, on = pts => { const d = densify(pts, 10); return d.filter(p => known.some(a => inside(p, a.outer) || distRing(p, a.outer) < 30)).length > d.length / 2; };
  const W = 14, lines = s > W / 2 ? [] : scarps.filter(on), areas = ditches.filter(a => on([...a.outer, a.outer[0]]));
  let shown = 0;
  lines.forEach(pts => {
    const d = densify(pts, 3), v = [];
    for (let i = 1; i < d.length; i++) { const [a, b] = [d[i - 1], d[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.2) continue; const u = [8 * (b[1] - a[1]) / l, -8 * (b[0] - a[0]) / l]; v.push(at(T, a[0] - u[0], a[1] - u[1]) - at(T, a[0] + u[0], a[1] + u[1])); }
    v.sort((a, b) => a - b); if (Math.abs(v[v.length >> 1] || 0) > 1) shown++;
  });
  const dug = areas.map(a => {
    // Row by row between the edges, and the distance only near an edge: a moat around a town has very many points.
    const E = [a.outer, ...a.holes].flatMap(r => r.map((p, i) => [p, r[(i + 1) % r.length]])), ys = a.outer.map(p => p[1]), pts = new Map();
    for (let j = Math.max(0, Math.ceil((Math.min(...ys) + h) / s)), j1 = Math.min(n - 1, Math.floor((Math.max(...ys) + h) / s)); j <= j1; j++) {
      const y = -h + j * s, x = E.filter(([p, q]) => (p[1] > y) !== (q[1] > y)).map(([p, q]) => p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])).sort((p, q) => p - q);
      for (let c = 0; c + 1 < x.length; c += 2) for (let i = Math.max(0, Math.ceil((x[c] + h) / s)), i1 = Math.min(n - 1, Math.ceil((x[c + 1] + h) / s) - 1); i <= i1; i++) pts.set(j * n + i, 2.5);
    }
    if (pts.size && mean(densify([...a.outer, a.outer[0]], 3).map(p => at(T, p[0], p[1]))) - mean([...pts.keys()].map(k => T.z[k])) > 1) shown++;
    return { E, pts, depth: a.depth };
  });
  if (lines.length + areas.length && shown < (lines.length + areas.length) / 2) {
    dug.forEach(a => {
      a.E.forEach(([p, q]) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy || 1e-9; nodes([p, q], 2.5, (k, [x, y]) => { const o = a.pts.get(k); if (o === undefined) return; const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l)); a.pts.set(k, Math.min(o, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy))); }); });
      a.pts.forEach((d, k) => add.set(k, Math.min(add.get(k) || 0, -a.depth * sm(d / 2.5)))); if (a.pts.size) res.ditches++;
    });
    const sum = new Map();   // where banks run close to each other, the nearer one counts more
    lines.forEach(pts => {
      const P = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.05), m = P.length - 1, closed = m > 2 && Math.hypot(P[0][0] - P[m][0], P[0][1] - P[m][1]) < 0.1; if (m < 1) return;
      const nor = i => { const [a, b] = [P[i], P[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, N = P.slice(1).map((_, i) => nor(i));   // to the left
      const both = (i, j) => [N[i][0] + N[j][0], N[i][1] + N[j][1]], cum = [0]; for (let i = 0; i < m; i++) cum.push(cum[i] + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));
      const best = new Map(), end = Math.min(10, cum[m] / 3);
      for (let q = 0; q < m; q++) {
        const a = P[q], b = P[q + 1], dx = b[0] - a[0], dy = b[1] - a[1];
        nodes([a, b], W, (k, p) => {
          const x = p[0] - a[0], y = p[1] - a[1], t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy))), ex = x - t * dx, ey = y - t * dy, d = Math.hypot(ex, ey), o = best.get(k); if (d > W || (o && o.d <= d)) return;
          // At a corner the side is told by both of its lines.
          const u = t === 0 && (q || closed) ? both(q, (q || m) - 1) : t === 1 && (q < m - 1 || closed) ? both(q, (q + 1) % m) : N[q], along = cum[q] + t * (cum[q + 1] - cum[q]);
          best.set(k, { d, f: Math.sign(ex * u[0] + ey * u[1]) * (closed ? 1 : sm(Math.min(along, cum[m] - along) / end)) });
        });
      }
      best.forEach(({ d, f }, k) => { const w = 1 / (d * d + 0.5), c = sum.get(k) || [0, 0]; c[0] += 1.5 * f * sm(d / 2.5) * (1 - sm((d - 6) / (W - 6))) * w; c[1] += w; sum.set(k, c); });
      res.scarps++;
    });
    sum.forEach(([f, w], k) => add.set(k, (add.get(k) || 0) + f / w));
  }
  if (T.res >= 10) theatres.filter(t => t.sure || sites.some(a => a.old && inside(t.outer[0], a.outer))).forEach(t => { const b = bowl(T, t.outer, nodes, sm); if (b) { b.forEach((v, k) => set.set(k, v)); res.theatres.push(t.key); res.stages.push({ ...t, out: b.out, rise: b.rise }); } });
  res.apply = G => { add.forEach((v, k) => { G.z[k] += v; }); set.forEach(([z, w], k) => { G.z[k] += (z - G.z[k]) * w; }); return stats(G); };
  return res;
}
// The half bowl of a theatre: Map(grid point → [height, share]), or null when the outline or the slope does not say which way
// it is open.
function bowl(T, ring, nodes, sm) {
  const n = T.n, s = T.step, r = signedArea(ring) < 0 ? ring.slice().reverse() : ring, len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (r.some(p => Math.max(Math.abs(p[0]), Math.abs(p[1])) > T.half)) return null;
  let gx = 0, gy = 0, c = 0; nodes(r, 0, (k, p) => { const i = k % n; if (!i || i === n - 1 || k < n || k >= n * (n - 1) || !inside(p, r)) return; gx -= (T.z[k + 1] - T.z[k - 1]) / (2 * s); gy -= (T.z[k + n] - T.z[k - n]) / (2 * s); c++; });
  const fall = Math.hypot(gx, gy); if (c < 20 || fall / c < 0.05) return null;
  // The open side is the longest side of the convex hull; a round outline has none.
  const p0 = r.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = ps => { const l = []; ps.forEach(q => { while (l.length > 1 && turn(l[l.length - 2], l[l.length - 1], q) <= 0) l.pop(); l.push(q); }); return l.slice(0, -1); }, hull = [...chain(p0), ...chain(p0.reverse())];
  let A = null, B = null, L = 0, wide = 0; hull.forEach((a, i) => { const b = hull[(i + 1) % hull.length]; if (len(a, b) > L) { L = len(a, b); A = a; B = b; } hull.forEach(q => { wide = Math.max(wide, len(a, q)); }); });
  const out = [(B[1] - A[1]) / L, -(B[0] - A[0]) / L];
  if (L < 0.25 * wide || (gx * out[0] + gy * out[1]) / fall < Math.cos(30 * rad)) return null;
  // The middle of the open side is that of the whole outline, seen along it: the stage building can stand to one side.
  const side = r.map(p => -(p[0] - A[0]) * out[1] + (p[1] - A[1]) * out[0]), m = (Math.min(...side) + Math.max(...side)) / 2, mid = [A[0] - out[1] * m, A[1] + out[0] * m], reach = Math.max(...r.map(p => (mid[0] - p[0]) * out[0] + (mid[1] - p[1]) * out[1])), o = [mid[0] - out[0] * reach * 0.28, mid[1] - out[1] * reach * 0.28], r0 = reach * 0.2;
  const zs = densify([...r, r[0]], 3).map(p => at(T, p[0], p[1])).sort((a, b) => a - b), lo = zs[Math.floor(zs.length * 0.05)], hi = zs[Math.floor(zs.length * 0.9)]; if (hi - lo < 5) return null;
  const edge = Math.max(3, 2.5 * s), flank = Math.max(6, 4 * s);
  const rim = u => { let m = 0; r.forEach((a, i) => { const b = r[(i + 1) % r.length], ex = b[0] - a[0], ey = b[1] - a[1], den = u[0] * ey - u[1] * ex; if (Math.abs(den) < 1e-9) return; const t = ((a[0] - o[0]) * ey - (a[1] - o[1]) * ex) / den, v = ((a[0] - o[0]) * u[1] - (a[1] - o[1]) * u[0]) / den; if (t > m && v >= 0 && v <= 1) m = t; }); return m; };
  const z = p => { const f = (p[0] - o[0]) * out[0] + (p[1] - o[1]) * out[1], d = len(o, p); if (d <= r0 || f >= flank) return lo; const R = rim([(p[0] - o[0]) / d, (p[1] - o[1]) / d]); return lo + (hi - lo) * Math.max(0, Math.min(1, (d - r0) / Math.max(1, R - r0))) * (1 - sm(f / flank)); };
  const foot = p => { let best = r[0], bd = Infinity; r.forEach((a, i) => { const b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1e-9))), q = [a[0] + u * dx, a[1] + u * dy], d = len(p, q); if (d < bd) { bd = d; best = q; } }); return best; };
  // Outside the rim the bowl runs out into the ground over a few metres.
  const res = new Map(); nodes(r, edge, (k, p) => { if (inside(p, r)) res.set(k, [z(p), 1]); else { const q = foot(p), d = len(p, q); if (d < edge) res.set(k, [z(q), 1 - sm(d / edge)]); } });
  return Object.assign(res, { out, rise: hi - lo });
}
// Roads cut and filled to a bench that follows the smoothed centre-line profile.
function benches(T, roads, { shoulder = 3 } = {}) {
  roads.forEach(rd => {
    const pts = densify(rd.pts, T.step / 2); if (pts.length < 2) return;
    let zs = pts.map(([x, y]) => at(T, x, y));
    const w = Math.max(1, Math.round(20 / (T.step / 2)));   // ±20 m running mean
    const pre = [0]; zs.forEach(v => pre.push(pre[pre.length - 1] + v));
    zs = zs.map((_, i) => { const a = Math.max(0, i - w), b = Math.min(zs.length, i + w + 1); return (pre[b] - pre[a]) / (b - a); });
    corridor(T, pts, zs, rd.width / 2, shoulder, (k, zt, t) => { T.z[k] = t === 0 ? zt : zt * (1 - smooth01(t)) + T.z[k] * smooth01(t); });
  });
  return stats(T);
}
// The shore of a flat sea: next to the sea the grid steps from the land's height down to sea level node by node,
// which leaves a wall of teeth along the coast. Land nodes closer than width metres to the coastline (the sea polygons'
// edges, not the square's edge) are eased down to the sea's level with the distance, so the drop becomes a smooth bank
// that follows the real coastline. Every other node keeps its height. Returns new heights; T is not changed.
function shoreBank(T, seaMask, polys, width) {
  const n = T.n, s = T.step, half = T.half, z = Float32Array.from(T.z);
  if (!seaMask || !polys || !polys.length || !(width > 0)) return z;
  const side = (a, b) => [0, 1].some(c => Math.abs(Math.abs(a[c]) - half) < 0.01 && Math.abs(Math.abs(b[c]) - half) < 0.01 && Math.sign(a[c]) === Math.sign(b[c]));
  const segs = []; polys.forEach(pg => [pg.outer, ...(pg.holes || [])].forEach(r => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (!side(p, q)) segs.push([p, q]); })));
  const C = Math.max(width, 10), cells = new Map(), key = (i, j) => i * 100003 + j;
  segs.forEach((sg, k) => { const [p, q] = sg; for (let i = Math.floor((Math.min(p[0], q[0]) - width) / C); i <= Math.floor((Math.max(p[0], q[0]) + width) / C); i++) for (let j = Math.floor((Math.min(p[1], q[1]) - width) / C); j <= Math.floor((Math.max(p[1], q[1]) + width) / C); j++) { const kk = key(i, j); (cells.get(kk) || cells.set(kk, []).get(kk)).push(k); } });
  const segD = (x, y, [a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  const R = Math.ceil(width / s) + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i; if (seaMask[k]) continue;
    let near = false, sea = 0;
    for (let dj = -R; dj <= R && !near; dj++) for (let di = -R; di <= R; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < n && jj < n && seaMask[jj * n + ii]) { near = true; sea = T.z[jj * n + ii]; break; } }
    if (!near) continue;
    const x = -half + i * s, y = -half + j * s; let d = Infinity;
    (cells.get(key(Math.floor(x / C), Math.floor(y / C))) || []).forEach(q => { d = Math.min(d, segD(x, y, segs[q])); });
    if (d < width) z[k] = sea + (z[k] - sea) * smooth01(d / width);
  }
  return z;
}
// Sudden jumps in the ground (a step, a tooth, a wall between neighbours) eased away; smooth slopes stay as they are.
// A node is a jump where the slope breaks: the second difference to its neighbours (along the rows, the columns and
// the diagonals) is over thr metres. Those nodes and a ring of ring nodes around them are relaxed to the mean of
// their neighbours (iters passes), so they join the ground around them; nodes in fixed (the sea) neither change nor
// stop pulling. Every other node keeps its height, and a plain slope is unchanged by the mean. With cap, no node ends
// more than cap metres from its height in base (the measured ground; T's own heights if not given): each pass is held
// inside that band, so a high cliff is rounded only a little. Returns new heights and how many nodes were eased;
// T is not changed.
function easeJumps(T, { thr = 0.5, ring = 2, iters = 40, fixed = null, cap = Infinity, base = null } = {}) {
  const n = T.n, N = n * n, z = Float32Array.from(T.z), flag = new Uint8Array(N);
  const D = [[1, 0, 1], [0, 1, 1], [1, 1, 0.5], [1, -1, 0.5]];
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i; if (fixed && fixed[k]) continue;
    for (const [dx, dy, w] of D) { const a = k - dy * n - dx, b = k + dy * n + dx; if (Math.abs(z[a] - 2 * z[k] + z[b]) * w > thr) { flag[k] = 1; break; } }
  }
  let front = []; for (let k = 0; k < N; k++) if (flag[k]) front.push(k);
  for (let r = 0; r < ring; r++) {
    const next = [];
    front.forEach(k => { const i = k % n, j = (k - i) / n; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const q = jj * n + ii; if (!flag[q] && !(fixed && fixed[q])) { flag[q] = 1; next.push(q); } } });
    front = next;
  }
  const list = []; for (let k = 0; k < N; k++) if (flag[k]) list.push(k);
  const W = [1, 2, 1], nx = new Float32Array(list.length);
  for (let it = 0; it < iters; it++) {
    list.forEach((k, m) => { const i = k % n, j = (k - i) / n; let s = 0, w = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const ww = W[di + 1] * W[dj + 1]; s += ww * z[jj * n + ii]; w += ww; }
      nx[m] = s / w; });
    list.forEach((k, m) => { const b = (base || T.z)[k]; z[k] = Math.max(b - cap, Math.min(b + cap, nx[m])); });
  }
  return { z, eased: list.length };
}
// Stream and river beds: the profile never rises downstream (OSM draws waterways downstream), cut `depth` metres under the
// ground as it was before the first of them, so that ways that meet or lie on each other do not add up. fixed: 1 where a
// node keeps its height.
function channels(T, ways, fixed = null) {
  const z0 = Float32Array.from(T.z);
  ways.forEach(wy => {
    const pts = densify(wy.pts, T.step / 2); if (pts.length < 2) return;
    let zs = pts.map(([x, y]) => at(T, x, y, z0)), m = Infinity;
    zs = zs.map(v => (m = Math.min(m, v)));
    zs = zs.map(v => v - wy.depth);
    corridor(T, pts, zs, wy.width / 2, Math.max(2, wy.width), (k, zt, t) => { if (fixed && fixed[k]) return; const v = t === 0 ? zt : zt * (1 - smooth01(t)) + z0[k] * smooth01(t); if (v < T.z[k]) T.z[k] = v; });
  });
  return stats(T);
}
// How far each node is from the bank, in cells: over the sides and corners of the cells, there and back. bank(k): this node is
// land. The edge of the square is no bank.
function offBank(n, bank) {
  const N = n * n, d = new Float32Array(N), S = Math.SQRT2; for (let k = 0; k < N; k++) d[k] = bank(k) ? 0 : Infinity;
  const go = (k, i, j, l) => { for (const [a, b, w] of l) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < n && y < n) d[k] = Math.min(d[k], d[y * n + x] + w); } }, up = [[-1, 0, 1], [0, -1, 1], [-1, -1, S], [1, -1, S]], down = [[1, 0, 1], [0, 1, 1], [1, 1, S], [-1, 1, S]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (d[j * n + i]) go(j * n + i, i, j, up);
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) if (d[j * n + i]) go(j * n + i, i, j, down);
  return d;
}
// The level of the water at each node of the mapped waters (NaN elsewhere). Measured ground is rough there: it holds bridges and
// boats, or is only stretched from bank to bank. still: 1 on lakes and ponds, one level for each; river: 1 on rivers and
// canals, level across and falling along: the level is taken in circles that fill the river from bank to bank, so a weir
// stays a step. The level is the height that a fifth of the nodes stay under. A lake whose heights do not agree (over 3 m
// between the quarters) keeps them.
function waterLevels(T, still, river) {
  const n = T.n, N = n * n, L = new Float32Array(N).fill(NaN), low = l => { const s = Float32Array.from(l, k => T.z[k]).sort(); return [s[Math.floor(0.2 * (s.length - 1))], s[Math.floor(0.75 * (s.length - 1))] - s[Math.floor(0.25 * (s.length - 1))]]; };
  if (still) { const done = new Uint8Array(N);
    for (let s = 0; s < N; s++) { if (!still[s] || done[s]) continue; const l = [s]; done[s] = 1;
      for (let q = 0; q < l.length; q++) { const k = l[q], i = k % n; for (const m of [i ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) if (m >= 0 && m < N && still[m] && !done[m]) { done[m] = 1; l.push(m); } }
      const [z, wide] = low(l); if (l.length >= 4 && wide <= 3) l.forEach(k => { L[k] = z; }); } }
  if (river && river.includes(1)) {
    const d = offBank(n, k => !river[k]), most = 400 / T.step, C = [], sum = new Float64Array(N), w = new Float64Array(N), at = []; for (let k = 0; k < N; k++) if (river[k]) at.push(k);
    // The widest places first; a circle whose middle lies well inside one that is there says nothing new, nor does a small
    // one at the bank of a wide place, where the measured ground is that of the bank.
    at.sort((a, b) => d[b] - d[a]); const near = new Uint8Array(N), big = new Float32Array(N), disc = (k, r, fn) => { const i0 = k % n, j0 = (k / n) | 0, R = Math.floor(r); for (let j = Math.max(0, j0 - R); j <= Math.min(n - 1, j0 + R); j++) for (let i = Math.max(0, i0 - R); i <= Math.min(n - 1, i0 + R); i++) { const e = Math.hypot(i - i0, j - j0); if (e <= r && river[j * n + i]) fn(j * n + i, e); } };
    for (const c of at) { if (near[c] || d[c] < 0.6 * big[c]) continue; const r = Math.min(most, Math.max(1.5, d[c])), l = []; disc(c, r / 3, k => { near[k] = 1; }); disc(c, r, k => l.push(k)); disc(c, r * 1.25, k => { if (r > big[k]) big[k] = r; }); C.push([c, r, low(l)[0]]); }
    C.forEach(([c, r, z]) => disc(c, r * 1.25, (k, e) => { const v = r * r * (1.3 - e / r) ** 2; sum[k] += v * z; w[k] += v; }));
    for (const k of at) if (w[k]) L[k] = sum[k] / w[k];
  }
  return L;
}
// The ground under the rivers: a copy of T in which the mapped areas of rivers and canals lie deeper by deep[k] metres (0: no
// river at this node), full depth from 10 m off the bank, and the ways outside these areas are cut as channels. fixed: 1
// where a node keeps its height (under buildings, in the sea). → the new grid; wet: 1 where it lies under T.
const BANK = 10;
function riverBed(T, ways, deep, fixed = null) {
  const n = T.n, N = n * n, B = { ...T, z: Float32Array.from(T.z) }, off = k => fixed && fixed[k];
  if (deep && deep.some(v => v > 0)) {
    const d = offBank(n, k => !(deep[k] > 0 || off(k)));   // what keeps its height (the sea, a pier) is no bank
    for (let k = 0; k < N; k++) if (deep[k] > 0 && !off(k)) { const t = Math.min(1, d[k] * T.step / BANK); B.z[k] -= deep[k] * t * (2 - t); }
  }
  // The parts of the ways that lie outside the areas (their node is not in one).
  const node = ([x, y]) => Math.max(0, Math.min(n - 1, Math.round((y + T.half) / T.step))) * n + Math.max(0, Math.min(n - 1, Math.round((x + T.half) / T.step))), L = { ...T, z: Float32Array.from(T.z) };
  channels(L, !deep ? ways : ways.flatMap(w => {
    const out = []; let run = []; const end = () => { if (run.length > 1) out.push({ ...w, pts: run }); run = []; };
    densify(w.pts, T.step / 2).forEach(p => { if (deep[node(p)] > 0) end(); else run.push(p); }); end(); return out;
  }), fixed);
  const wet = new Uint8Array(N);
  for (let k = 0; k < N; k++) { if (L.z[k] < B.z[k]) B.z[k] = L.z[k]; wet[k] = B.z[k] < T.z[k] - 0.02 ? 1 : 0; }
  return { ...stats(B), wet };
}
// Bicubic up-sampling of the grid by an integer factor (the DEM is already sampled bicubically; this only adds nodes).
function resample(T, n2) {
  const z2 = new Float32Array(n2 * n2), step2 = 2 * T.half / (n2 - 1), n = T.n;
  const px = (i, j) => T.z[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))];
  for (let j = 0; j < n2; j++) for (let i = 0; i < n2; i++) z2[j * n2 + i] = bicubic(px, i * step2 / T.step + 0.5, j * step2 / T.step + 0.5);
  return stats({ ...T, n: n2, step: step2, z: z2 });
}

// ---------- Geometry helpers ----------
function inside(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
function distRing(p, r) {
  let d = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    d = Math.min(d, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy));
  }
  return d;
}
const signedArea = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

// ---------- Contours (marching squares, chained into polylines) ----------
// Returns [{ z, pts: [[x, y]], closed }] for every level base + k * interval inside the data range.
function isolines(z, n, step, half, levels) {
  const out = [], nn = n * n;
  const byLevel = new Map();
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
    const a = z[j * n + i], b = z[j * n + i + 1], c = z[(j + 1) * n + i + 1], d = z[(j + 1) * n + i];
    const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
    for (const L of levels(lo, hi)) {
      // Corner bits: a (SW) 1, b (SE) 2, c (NE) 4, d (NW) 8; edges: S = h(i, j), E = v(i+1, j), N = h(i, j+1), W = v(i, j).
      const m = (a >= L) | (b >= L) << 1 | (c >= L) << 2 | (d >= L) << 3; if (m === 0 || m === 15) continue;
      const S = j * n + i, E = nn + j * n + i + 1, N = (j + 1) * n + i, W = nn + j * n + i;
      let segs;
      switch (m) {
        case 1: case 14: segs = [[W, S]]; break;
        case 2: case 13: segs = [[S, E]]; break;
        case 3: case 12: segs = [[W, E]]; break;
        case 4: case 11: segs = [[E, N]]; break;
        case 6: case 9: segs = [[S, N]]; break;
        case 7: case 8: segs = [[W, N]]; break;
        case 5: case 10: {
          const ctr = (a + b + c + d) / 4 >= L;
          segs = (m === 5) === ctr ? [[W, N], [S, E]] : [[W, S], [E, N]];
          break;
        }
      }
      let g = byLevel.get(L); if (!g) byLevel.set(L, g = []);
      segs.forEach(s => g.push(s[0], s[1]));
    }
  }
  const pt = (e, L) => {
    if (e < nn) { const j = Math.floor(e / n), i = e % n, za = z[e], zb = z[e + 1], t = zb === za ? 0.5 : (L - za) / (zb - za); return [-half + (i + t) * step, -half + j * step]; }
    const k = e - nn, j = Math.floor(k / n), i = k % n, za = z[k], zb = z[k + n], t = zb === za ? 0.5 : (L - za) / (zb - za);
    return [-half + i * step, -half + (j + t) * step];
  };
  byLevel.forEach((g, L) => {
    const adj = new Map(), used = new Uint8Array(g.length / 2);
    for (let s = 0; s < g.length / 2; s++) for (const e of [g[2 * s], g[2 * s + 1]]) { const l = adj.get(e); if (l) l.push(s); else adj.set(e, [s]); }
    const other = (s, e) => g[2 * s] === e ? g[2 * s + 1] : g[2 * s];
    const walk = (s, e) => { const chain = [e]; for (;;) { used[s] = 1; e = other(s, e); chain.push(e); const nx = (adj.get(e) || []).find(t => !used[t]); if (nx === undefined) return chain; s = nx; } };
    for (let s = 0; s < g.length / 2; s++) {
      if (used[s]) continue;
      // Extend both ways from s so open lines come out whole.
      const fwd = walk(s, g[2 * s]);
      const startEnd = g[2 * s], back = (adj.get(startEnd) || []).find(t => !used[t]);
      let keys = fwd;
      if (back !== undefined) keys = walk(back, startEnd).reverse().concat(fwd.slice(1));
      const closed = keys.length > 3 && keys[0] === keys[keys.length - 1];
      out.push({ z: L, pts: keys.map(e => pt(e, L)), closed });
    }
  });
  return out;
}
const levelsEvery = (interval, base = 0) => (lo, hi) => { const r = []; for (let L = Math.ceil((lo - base) / interval) * interval + base; L <= hi; L += interval) r.push(+L.toFixed(6)); return r; };
function contours(T, interval, base = 0) { return isolines(T.z, T.n, T.step, T.half, levelsEvery(interval, base)); }

// Closed outlines of the ground at or above `level` (for a laser-cut plate): the grid is padded with a low border so
// every outline closes along the edge of the square. Returns [{ outer, holes }] in local metres.
function plateRegions(T, level, zArr = T.z) {
  const n = T.n, n2 = n + 2, low = T.min - 1e4, zp = new Float32Array(n2 * n2).fill(low);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) zp[(j + 1) * n2 + i + 1] = zArr[j * n + i];
  const lines = isolines(zp, n2, T.step, T.half + T.step, (lo, hi) => (lo < level && hi >= level ? [level] : []));
  const clamp = p => [Math.max(-T.half, Math.min(T.half, p[0])), Math.max(-T.half, Math.min(T.half, p[1]))];
  const rings = lines.filter(l => l.closed).map(l => l.pts.slice(0, -1).map(clamp)).filter(r => r.length >= 3 && Math.abs(signedArea(r)) > T.step * T.step * 0.5);
  // The outlines of one level never cross, and the low border lies outside them all: an outline inside an odd number of
  // others is a hole. (Sampling the ground just inside an outline is not safe: close to the line it can read the other
  // side, and a whole plate was lost that way.) Each outline is judged by a point off the edge of the square.
  const off = r => r.find(p => Math.abs(p[0]) < T.half && Math.abs(p[1]) < T.half) || r[0];
  const boxes = rings.map(r => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]));
  const outers = [], holes = [];
  rings.forEach((r, i) => {
    const p = off(r); let depth = 0;
    rings.forEach((o, j) => { const b = boxes[j]; if (i !== j && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] && inside(p, o)) depth++; });
    (depth % 2 ? holes : outers).push(r);
  });
  const res = outers.map(o => ({ outer: signedArea(o) > 0 ? o : o.slice().reverse(), holes: [] }));
  holes.forEach(h => { const p = off(h), hosts = res.filter(o => inside(p, o.outer)).sort((a, b) => Math.abs(signedArea(a.outer)) - Math.abs(signedArea(b.outer))); if (hosts[0]) hosts[0].holes.push(signedArea(h) < 0 ? h : h.slice().reverse()); });
  return res;
}
// A point just inside a ring (offset from the middle of its longest edge, to the inside).
function interiorPoint(r) {
  let best = -1, bi = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; bi = i; } }
  const a = r[bi], b = r[(bi + 1) % r.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = (b[0] - a[0]) / best, dy = (b[1] - a[1]) / best;
  for (const e of [0.05, 0.2, 0.5, 1]) { const off = e * Math.max(best, 0.5); for (const sgn of [1, -1]) { const p = [mx - dy * off * sgn, my + dx * off * sgn]; if (inside(p, r)) return p; } }
  return null;
}

// ---------- Analysis ----------
// water: optional 0/1 mask of mapped water (rivers, lakes, sea) that counts as drainage for the flood map, with flow
// lines draining at least floodArea m²;
// sea: optional 0/1 mask of the sea, where catchments end;
// open: optional 0/1 mask of open water (lakes, the sea, wide rivers): flow lines end at its shore.
function analyse(T, { streamArea, floodArea, water = null, sea = null, open = sea } = {}) {
  const n = T.n, s = T.step, z = T.z, N = n * n;
  const slope = new Float32Array(N), aspect = new Float32Array(N), shade = new Float32Array(N);
  const az = 315 * rad, alt = 45 * rad;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // Horn's method; y grows north (edges repeat the outer row).
    const jn = Math.min(n - 1, j + 1) * n, js = Math.max(0, j - 1) * n, jc = j * n, ie = Math.min(n - 1, i + 1), iw = Math.max(0, i - 1);
    const gx = ((z[jn + ie] + 2 * z[jc + ie] + z[js + ie]) - (z[jn + iw] + 2 * z[jc + iw] + z[js + iw])) / (8 * s);
    const gy = ((z[jn + iw] + 2 * z[jn + i] + z[jn + ie]) - (z[js + iw] + 2 * z[js + i] + z[js + ie])) / (8 * s);
    const k = j * n + i, g = Math.hypot(gx, gy);
    slope[k] = Math.atan(g) / rad;
    aspect[k] = g < 1e-4 ? -1 : (Math.atan2(-gx, -gy) / rad + 360) % 360;
    const sl = Math.atan(g), asp = Math.atan2(-gx, -gy);
    shade[k] = Math.max(0, Math.cos(alt) * Math.sin(sl) * Math.cos(az - asp) + Math.sin(alt) * Math.cos(sl));
  }
  // Priority-flood fill with a small gradient, then D8 flow directions and accumulation.
  const zf = Float64Array.from(z), seen = new Uint8Array(N), heap = new Heap(zf), eps = 1e-4;
  for (let i = 0; i < n; i++) for (const j of [0, n - 1]) { const k = j * n + i; if (!seen[k]) { seen[k] = 1; heap.push(k); } }
  for (let j = 1; j < n - 1; j++) for (const i of [0, n - 1]) { const k = j * n + i; if (!seen[k]) { seen[k] = 1; heap.push(k); } }
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const order = new Int32Array(N); let oi = 0;
  while (heap.size) {
    const c = heap.pop(); order[oi++] = c; const ci = c % n, cj = (c - ci) / n;
    for (const [di, dj] of D8) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const k = j * n + i; if (seen[k]) continue; seen[k] = 1;
      if (zf[k] <= zf[c]) zf[k] = zf[c] + eps;
      heap.push(k);
    }
  }
  const to = new Int32Array(N).fill(-1);
  for (let k = 0; k < N; k++) {
    const ci = k % n, cj = (k - ci) / n; let best = 0;
    for (const [di, dj] of D8) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const q = j * n + i, d = (zf[k] - zf[q]) / Math.hypot(di, dj);
      if (d > best) { best = d; to[k] = q; }
    }
  }
  const acc = new Float32Array(N).fill(1);
  for (let m = N - 1; m >= 0; m--) { const k = order[m]; if (to[k] >= 0) acc[to[k]] += acc[k]; }   // highest first
  const twi = new Float32Array(N);
  for (let k = 0; k < N; k++) twi[k] = Math.log(acc[k] * s / Math.max(0.001, Math.tan(slope[k] * rad)));
  // Streams: cells draining at least streamArea m² (default: 1/400 of the site, at least 2 ha), traced downstream to
  // the first cell of open water. Water has no slope to follow, so a line across it would only be the straight way out.
  const thr = (streamArea || Math.max(2e4, 4 * T.half * T.half / 400)) / (s * s);
  const isS = k => acc[k] >= thr, hasUp = new Uint8Array(N), visited = new Uint8Array(N), streams = [];
  const wet = k => !!(open && open[k]), starts = k => isS(k) && !wet(k);
  for (let k = 0; k < N; k++) if (starts(k) && to[k] >= 0) hasUp[to[k]] = 1;
  const P = k => { const i = k % n; return [-T.half + i * s, -T.half + (k - i) / n * s]; };
  for (let k = 0; k < N; k++) {
    if (!starts(k) || hasUp[k]) continue;
    let c = k; const pts = [P(c)], flow = [acc[c]];
    while (to[c] >= 0 && !visited[c]) { visited[c] = 1; c = to[c]; pts.push(P(c)); flow.push(acc[c]); if (visited[c] || wet(c)) break; }
    if (pts.length > 2) streams.push({ pts, area: flow[flow.length - 1] * s * s });
  }
  // Join the remaining unvisited stream cells (below confluences) the same way.
  for (let k = 0; k < N; k++) {
    if (!starts(k) || visited[k]) continue;
    let c = k; const pts = [P(c)];
    while (to[c] >= 0 && !visited[c] && !wet(c)) { visited[c] = 1; c = to[c]; pts.push(P(c)); }
    if (pts.length > 2) streams.push({ pts, area: acc[c] * s * s });
  }
  // Roughness (TRI) and curvature compare each node with neighbours about 10 m away; TPI with the mean of a
  // window about a tenth of the site wide (30–150 m), as in Weiss's landform classes.
  const h = Math.max(1, Math.round(10 / s)), hs = h * s, tri = new Float32Array(N), curv = new Float32Array(N), tpi = new Float32Array(N);
  for (let j = 0; j < n; j++) {
    const jd = Math.max(0, j - h) * n, ju = Math.min(n - 1, j + h) * n;
    for (let i = 0; i < n; i++) {
      const k = j * n + i, c = z[k], il = Math.max(0, i - h), ir = Math.min(n - 1, i + h);
      const w = z[j * n + il], e = z[j * n + ir], sN = z[ju + i], sS = z[jd + i];
      tri[k] = (Math.abs(w - c) + Math.abs(e - c) + Math.abs(sN - c) + Math.abs(sS - c) + Math.abs(z[ju + il] - c) + Math.abs(z[ju + ir] - c) + Math.abs(z[jd + il] - c) + Math.abs(z[jd + ir] - c)) / 8;
      curv[k] = (w + e + sN + sS - 4 * c) / (hs * hs) * 100;   // 1/100 m: + hollows, − crests
    }
  }
  const R = Math.max(2, Math.round(Math.min(150, Math.max(30, T.half / 10)) / s)), n1 = n + 1, sat = new Float64Array(n1 * n1);
  for (let j = 0; j < n; j++) { let row = 0; for (let i = 0; i < n; i++) { row += z[j * n + i]; sat[(j + 1) * n1 + i + 1] = sat[j * n1 + i + 1] + row; } }
  let tSum = 0, tSq = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - R), i1 = Math.min(n, i + R + 1), j0 = Math.max(0, j - R), j1 = Math.min(n, j + R + 1);
    const mean = (sat[j1 * n1 + i1] - sat[j0 * n1 + i1] - sat[j1 * n1 + i0] + sat[j0 * n1 + i0]) / ((i1 - i0) * (j1 - j0));
    const v = z[j * n + i] - mean; tpi[j * n + i] = v; tSum += v; tSq += v * v;
  }
  const tpiSd = Math.sqrt(Math.max(0, tSq / N - (tSum / N) ** 2));
  // Height above the nearest drainage (HAND): follow the flow down to the first mapped water or a flow line big
  // enough to flood (at least 25 ha, or 1/16 of a large site). Ground that drains out of the square first has no
  // value (NaN). Cells are visited lowest first (the flood order), so the cell downstream is always done first.
  const thrF = Math.max(floodArea || Math.max(25e4, 4 * T.half * T.half / 16), thr * s * s) / (s * s);
  const isD = k => acc[k] >= thrF || (water && water[k]) || (sea && sea[k]);
  const baseZ = new Float32Array(N), hand = new Float32Array(N);
  for (let m = 0; m < N; m++) { const k = order[m]; baseZ[k] = isD(k) ? z[k] : to[k] < 0 ? NaN : baseZ[to[k]]; hand[k] = Math.max(0, z[k] - baseZ[k]); }
  // Catchments: every stream segment between confluences, the edge of the square or the sea gets its own; small
  // ones join the catchment downstream, until each is at least 4% of the land.
  const nUp = new Uint8Array(N);
  for (let k = 0; k < N; k++) if (isS(k) && to[k] >= 0) nUp[to[k]]++;
  const outlet = new Int32Array(N).fill(-1);
  for (let m = 0; m < N; m++) {
    const k = order[m]; if (sea && sea[k]) continue;
    outlet[k] = to[k] < 0 || (sea && sea[to[k]]) || (isS(k) && nUp[to[k]] > 1) ? k : outlet[to[k]];
  }
  const cnt = new Map(); let land = 0;
  for (let k = 0; k < N; k++) if (outlet[k] >= 0) { land++; cnt.set(outlet[k], (cnt.get(outlet[k]) || 0) + 1); }
  const minA = Math.max(thr, 0.04 * land), parent = new Map();
  const pos = new Int32Array(N); for (let m = 0; m < N; m++) pos[order[m]] = m;
  const outs = [...cnt.keys()].sort((a, b) => pos[b] - pos[a]);   // upstream first
  const root = o => { while (parent.has(o)) o = parent.get(o); return o; };
  for (const o of outs) {
    const a = cnt.get(o); if (a >= minA || to[o] < 0 || (sea && sea[to[o]])) continue;
    const r = root(outlet[to[o]]); if (r === o) continue;
    parent.set(o, r); cnt.set(r, cnt.get(r) + a); cnt.set(o, 0);
  }
  const ids = new Map(), basins = [];
  [...cnt.entries()].filter(([o, a]) => !parent.has(o) && a >= minA).sort((a, b) => b[1] - a[1]).forEach(([o, a], q) => { ids.set(o, q + 1); basins.push({ id: q + 1, area: a * s * s, outlet: P(o) }); });
  const basin = new Int16Array(N);   // 0: a strip along the edge too small to count, −1: sea
  for (let k = 0; k < N; k++) basin[k] = outlet[k] < 0 ? -1 : ids.get(root(outlet[k])) || 0;
  return { slope, aspect, shade, acc, twi, streams, filled: zf, tri, tpi, tpiSd, tpiRadius: R * s, curv, hand, basin, basins };
}
// Land flooded when the sea rises by `rise` metres: ground at or below that level and connected to the sea.
function inundate(T, sea, rise) {
  const n = T.n, N = n * n, out = new Uint8Array(N), q = new Int32Array(N); let qh = 0, qt = 0;
  for (let k = 0; k < N; k++) if (sea[k]) { out[k] = 2; q[qt++] = k; }
  while (qh < qt) {
    const c = q[qh++], ci = c % n, cj = (c - ci) / n;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const k = j * n + i; if (out[k] || T.z[k] > rise) continue; out[k] = 1; q[qt++] = k;
    }
  }
  for (let k = 0; k < N; k++) if (out[k] === 2) out[k] = 0;   // 1 = flooded land
  return out;
}
class Heap {
  constructor(key) { this.k = key; this.a = []; }
  get size() { return this.a.length; }
  push(v) { const a = this.a, k = this.k; a.push(v); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (k[a[p]] <= k[v]) break; a[i] = a[p]; i = p; } a[i] = v; }
  pop() {
    const a = this.a, k = this.k, top = a[0], last = a.pop();
    if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && k[a[c + 1]] < k[a[c]]) c++; if (k[a[c]] >= k[last]) break; a[i] = a[c]; i = c; } a[i] = last; }
    return top;
  }
}

// Summary figures for the site report.
function report(T, A, mask = null) {   // mask: only the points of the grid that are 1
  const all = T.n * T.n; let N = 0, sum = 0, sl = 0; const cls = [0, 0, 0, 0, 0], asp = new Array(9).fill(0);
  const b = [5, 10, 15, 25];   // slope classes in percent: 0–5 flat, 5–10 gentle, 10–15 moderate, 15–25 steep, >25 very steep
  for (let k = 0; k < all; k++) {
    if (mask && !mask[k]) continue;
    N++; sum += T.z[k]; const p = Math.tan(A.slope[k] * rad) * 100; sl += p;
    cls[p < b[0] ? 0 : p < b[1] ? 1 : p < b[2] ? 2 : p < b[3] ? 3 : 4]++;
    asp[A.aspect[k] < 0 || p < 3 ? 8 : Math.round(A.aspect[k] / 45) % 8]++;
  }
  return { min: T.min, max: T.max, mean: sum / N, relief: T.max - T.min, meanSlope: sl / N, classes: cls.map(c => c / N), aspects: asp.map(c => c / N) };
}

window.ATTerrain = { TERRARIUM, GEM15, GEDTM30, cogHeights, bareHeights, mosaic, bicubic, load, at, pads, remains, earthworks, benches, channels, waterLevels, riverBed, shoreBank, easeJumps, resample, contours, isolines, plateRegions, analyse, inundate, report, densify, inside, signedArea, interiorPoint, stats, tx, ty, fetchTile };
})();
