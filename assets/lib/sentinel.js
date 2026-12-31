// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools Sentinel-2 reader: clear scenes over a site (Copernicus Sentinel-2 L2A, 10 m), read straight from the
// open COGs on AWS (Element 84 Earth Search; no key, CORS open). Earth Search holds L2A from November 2016 on.
// ATSentinel.load(site, half, opts) → { id, date, cloud, siteCloud, n, step, half, scl, rgb, b: { red, nir, green,
//   swir16, swir22 } (surface reflectance, NaN under cloud), ndvi, ndwi, ndmi, ndbi, nbr } on an n × n grid over the
//   square |x|, |y| ≤ half (local metres, row 0 = north edge; cells, centre at -half + (i + 0.5) · step).
// opts: season 'leafOn' (default) or 'leafOff' (winter, for evergreen against deciduous), from / to (Date) for the
//   search window (default the last 400 days), bands (default all five), near (Date: prefer scenes close to this
//   day of the year), rgb (true colour image), res (m), onStep.
// Needs ATUtm and ATCog.
(function () {
const STAC = 'https://earth-search.aws.element84.com/v1';
const BUCKET = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/';
const day = 864e5;
const ALL = ['red', 'nir', 'green', 'swir16', 'swir22'];

// Leaf-on: May–September in the north (November–March in the south). Leaf-off: December–February (June–August).
const months = (season, lat) => {
  const n = season === 'leafOff' ? [12, 1, 2] : [5, 6, 7, 8, 9], s = season === 'leafOff' ? [6, 7, 8] : [11, 12, 1, 2, 3];
  return lat >= 0 ? n : s;
};
function score(it, lat, season, near) {
  const d = new Date(it.date), m = d.getUTCMonth() + 1, inSeason = months(season, lat).includes(m);
  const age = near ? Math.abs(((d - near) / day + 182.5) % 365 - 182.5) / 10 : (Date.now() - d) / day / 60;
  return it.cloud + (inSeason ? 0 : 25) + age;
}
// The most recent whole season before now (or the one under way, once it is a month old).
function seasonWindow(season, lat, now) {
  const m = months(season, lat), Y = now.getUTCFullYear();
  for (let y = Y; y >= Y - 2; y--) {
    // A season that wraps the new year starts in the previous calendar year.
    const wraps = m[0] > m[m.length - 1], start = new Date(Date.UTC(wraps ? y - 1 : y, m[0] - 1, 1)), end = new Date(Date.UTC(y, m[m.length - 1], 1));
    if (start.getTime() + 30 * day <= now.getTime()) return [start, end < now ? end : now];
  }
  return [new Date(now - 400 * day), now];
}
const item = f => ({ id: f.id, date: f.properties.datetime, cloud: +f.properties['eo:cloud_cover'] || 0,
  href: k => (f.assets[k] || {}).href, band: k => ((f.assets[k] || {})['raster:bands'] || [{}])[0], epsg: f.properties['proj:epsg'],
  applied: f.properties['earthsearch:boa_offset_applied'] });

async function searchStac(bbox, from, to, maxCloud) {
  const body = { collections: ['sentinel-2-l2a'], bbox, limit: 100, datetime: from.toISOString() + '/' + to.toISOString(), query: { 'eo:cloud_cover': { lt: maxCloud } } };
  const j = await ATools.fetchJson(STAC + '/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 20000);
  return (j.features || []).filter(f => f.assets && f.assets.red && f.assets.nir && f.assets.scl).map(item);
}
// Without the catalogue: list the tile's folders in the bucket month by month and read the item files.
async function searchBucket(lat, lng, from, to, season) {
  const t = ATUtm.mgrs(lat, lng), out = [], want = months(season, lat), list = [];
  for (let d = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1)); d >= from && list.length < 40; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)))
    list.push([d.getUTCFullYear(), d.getUTCMonth() + 1]);
  const pick = list.filter(([, m]) => want.includes(m)).slice(0, 8);
  const lists = await Promise.all((pick.length ? pick : list.slice(0, 8)).map(async ([y, m]) => {
    const prefix = `sentinel-s2-l2a-cogs/${t.zone}/${t.band}/${t.sq}/${y}/${m}/`;
    try {
      const r = await fetch(`${BUCKET}?list-type=2&delimiter=/&prefix=${prefix}`); const x = await r.text();
      return [...x.matchAll(/<Prefix>([^<]+_L2A\/)<\/Prefix>/g)].map(a => a[1]);
    } catch (e) { return []; }
  }));
  const cands = lists.flat().map(p => ({ p, d: new Date(p.match(/_(\d{8})_/)[1].replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')) }));
  cands.sort((a, b) => b.d - a.d);
  await Promise.all(cands.slice(0, 12).map(async c => {
    try { const name = c.p.split('/').slice(-2)[0], f = await ATools.fetchJson(BUCKET + c.p + name + '.json', {}, 15000); if (f.assets && f.assets.red) out.push(item(f)); } catch (e) {}
  }));
  return out;
}

// Read one band over the square, resampled to the local grid (nearest cell; 20 m bands repeat over 2 × 2 cells).
async function band(href, o, half, n, step, zone, south) {
  const img = await ATCog.open(href), L = ATUtm.local(o), pts = new Float64Array(n * n * 2);
  let ex0 = Infinity, ex1 = -Infinity, ny0 = Infinity, ny1 = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ll = L.ll(-half + (i + 0.5) * step, half - (j + 0.5) * step), u = ATUtm.toUtm(ll.lat, ll.lng, zone, south), [px, py] = ATCog.pixel(img, u.e, u.n), k = (j * n + i) * 2;
    pts[k] = px; pts[k + 1] = py; ex0 = Math.min(ex0, px); ex1 = Math.max(ex1, px); ny0 = Math.min(ny0, py); ny1 = Math.max(ny1, py);
  }
  const win = await ATCog.read(img, ex0 - 1, ny0 - 1, ex1 + 2, ny1 + 2), spp = win.spp, out = new Float32Array(n * n * spp).fill(NaN);
  for (let q = 0; q < n * n; q++) {
    const x = Math.floor(pts[2 * q]) - win.x0, y = Math.floor(pts[2 * q + 1]) - win.y0;
    if (x < 0 || y < 0 || x >= win.w || y >= win.h) continue;
    for (let s = 0; s < spp; s++) out[q * spp + s] = win.data[(y * win.w + x) * spp + s];
  }
  return out;
}
const BAD = c => !(c > 0) || c === 3 || c === 8 || c === 9 || c === 10 || c === 11;   // no data, cloud shadow, cloud, cirrus, snow
const nd = (a, b) => { const out = new Float32Array(a.length); for (let q = 0; q < a.length; q++) out[q] = a[q] + b[q] > 0 ? (a[q] - b[q]) / (a[q] + b[q]) : NaN; return out; };
// Normalised differences from whatever bands were read (NaN where a band is missing).
function indices(s) {
  const b = s.b, N = s.n * s.n, none = new Float32Array(N).fill(NaN);
  const g = k => b[k] || none;
  s.ndvi = nd(g('nir'), g('red')); s.ndwi = nd(g('green'), g('nir')); s.ndmi = nd(g('nir'), g('swir16'));
  s.ndbi = nd(g('swir16'), g('nir')); s.nbr = nd(g('nir'), g('swir22'));
  return s;
}

async function load(o, half, { res = 10, rgb = true, season = 'leafOn', from = null, to = null, near = null, bands = ALL, maxCloud = 30, tries = 4, id = null, onStep = () => {} } = {}) {
  const L = ATUtm.local(o), sw = L.ll(-half, -half), ne = L.ll(half, half);
  const bbox = [sw.lng, sw.lat, ne.lng, ne.lat], now = new Date();
  const n0 = Math.min(600, Math.ceil(2 * half / res));
  // A saved project names its scene: read that one again when the catalogue still has it.
  if (id) {
    try {
      const j = await ATools.fetchJson(STAC + '/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collections: ['sentinel-2-l2a'], ids: [id] }) }, 20000);
      const it = (j.features || []).map(item)[0]; if (it) { const r = await read(it, o, half, n0, 2 * half / n0, bands, rgb, onStep); if (r) return r; }
    } catch (e) { /* fall back to a fresh search */ }
  }
  // Without a window: the latest whole season, then the one before (the catalogue returns at most 100 scenes, newest
  // first, so a 400-day window can miss last winter), then the last 400 days.
  let windows;
  if (from || to) windows = [[from || new Date((to || now) - 400 * day), to || now]];
  else { const w1 = seasonWindow(season, o.lat, now), w0 = seasonWindow(season, o.lat, new Date(w1[0] - day)); windows = [w1, w0, [new Date(now - 400 * day), now]]; }
  const n = Math.min(600, Math.ceil(2 * half / res)), step = 2 * half / n;
  let last = null, seen = 0;
  for (const [f, t] of windows) {
    let items = [];
    try { items = await searchStac(bbox, f, t, maxCloud); } catch (e) { /* catalogue down: fall back to the bucket */ }
    if (!items.length) { const nw = L.ll(-half, half); items = (await searchBucket(nw.lat, nw.lng, f, t, season)).filter(it => it.cloud < maxCloud); }
    // Keep the season asked for when the window has any scene in it.
    const inSeason = items.filter(it => months(season, o.lat).includes(new Date(it.date).getUTCMonth() + 1));
    if (inSeason.length) items = inSeason;
    items.sort((a, b) => score(a, o.lat, season, near) - score(b, o.lat, season, near));
    seen += items.length;
    for (const it of items.slice(0, tries)) {
      try { const r = await read(it, o, half, n, step, bands, rgb, onStep); if (r) return r; last = new Error('cloudy'); } catch (e) { last = e; }
    }
  }
  if (!seen) throw Object.assign(new Error('no scene'), { why: `No clear Sentinel-2 image was found${from ? ` between ${from.toISOString().slice(0, 7)} and ${(to || now).toISOString().slice(0, 7)}` : ''}.` });
  throw Object.assign(last || new Error('scene'), { why: 'The Sentinel-2 images over the site were cloudy or could not be read.' });
}
// One scene over the square, or null when the site is cloudy or off the tile.
async function read(it, o, half, n, step, bands, rgb, onStep) {
  onStep(`Sentinel-2 ${it.date.slice(0, 10)}`);
  const zone = it.epsg ? it.epsg % 100 : ATUtm.zoneOf(o.lat, o.lng), south = it.epsg ? Math.floor(it.epsg / 100) === 327 : o.lat < 0;
  const scl = await band(it.href('scl'), o, half, n, step, zone, south);
  let bad = 0, none = 0;
  for (const v of scl) { if (!(v > 0)) none++; else if (BAD(v)) bad++; }
  if (none > 0.15 * n * n || bad > 0.3 * n * n) return null;
  const want = bands.filter(k => it.href(k));
  const raw = await Promise.all(want.map(k => band(it.href(k), o, half, n, step, zone, south).catch(e => (k === 'red' || k === 'nir' ? Promise.reject(e) : null))));
  const vis = rgb && it.href('visual') ? await band(it.href('visual'), o, half, n, step, zone, south).catch(() => null) : null;
  // Processing baseline 04.00 (from 25 Jan 2022) adds 1000 to every value. Earth Search has already taken it off
  // where earthsearch:boa_offset_applied is true, although raster:bands still lists the -0.1 offset (sea pixels read
  // about 50, not 1050); otherwise the catalogue's offset applies.
  // Some scenes of 2022 say it was not taken off although it was: then dark ground reads far under 1000.
  const dark = raw.some(a => { if (!a) return false; let v = 0, low = 0; for (let q = 0; q < a.length; q++) if (a[q] > 0 && !BAD(scl[q])) { v++; if (a[q] < 900) low++; } return low > 0.01 * v; });
  const b = {};
  want.forEach((k, w) => {
    if (!raw[w]) return;
    const bi = it.band(k), sc = bi.scale || 1e-4, a = raw[w];
    const off = it.applied === true || dark ? 0 : bi.offset != null ? bi.offset : (new Date(it.date) >= new Date('2022-01-25') ? -0.1 : 0);
    for (let q = 0; q < a.length; q++) a[q] = BAD(scl[q]) || !(a[q] > 0) ? NaN : a[q] * sc + off;
    b[k] = a;
  });
  let img = null;
  if (vis) { img = new Uint8ClampedArray(n * n * 4); for (let q = 0; q < n * n; q++) { img[4 * q] = vis[3 * q]; img[4 * q + 1] = vis[3 * q + 1]; img[4 * q + 2] = vis[3 * q + 2]; img[4 * q + 3] = vis[3 * q] >= 0 ? 255 : 0; } }
  return indices({ id: it.id, date: it.date.slice(0, 10), cloud: it.cloud, siteCloud: bad / (n * n), n, step, half, b, scl: Uint8Array.from(scl, v => v > 0 ? v : 0), rgb: img });
}
// Value of a grid (n × n, row 0 north) at local x, y; NaN outside.
function at(s, arr, x, y) {
  const i = Math.floor((x + s.half) / s.step), j = Math.floor((s.half - y) / s.step);
  return i < 0 || j < 0 || i >= s.n || j >= s.n ? NaN : arr[j * s.n + i];
}

// Web-mercator image tiles over the square, resampled to an n × n RGB grid (row 0 north), like load(). z is the finest
// zoom worth reading; it steps down until at most 36 tiles cover the square. ts: the tiles' size in pixels.
async function xyzGrid(o, half, url, { n = 512, z = 15, ts = 256, why = 'The image could not be loaded.' } = {}) {
  const L = ATUtm.local(o), sw = L.ll(-half, -half), ne = L.ll(half, half), rad = Math.PI / 180;
  const tx = (lng, z) => (lng + 180) / 360 * 2 ** z, ty = (lat, z) => { const s = Math.sin(lat * rad); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z; };
  while (z > 9 && (Math.floor(tx(ne.lng, z)) - Math.floor(tx(sw.lng, z)) + 1) * (Math.floor(ty(sw.lat, z)) - Math.floor(ty(ne.lat, z)) + 1) > 36) z--;
  const X0 = Math.floor(tx(sw.lng, z)), X1 = Math.floor(tx(ne.lng, z)), Y0 = Math.floor(ty(ne.lat, z)), Y1 = Math.floor(ty(sw.lat, z));
  const W = (X1 - X0 + 1) * ts, H = (Y1 - Y0 + 1) * ts, c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  let got = 0;
  await Promise.all([...Array((X1 - X0 + 1) * (Y1 - Y0 + 1))].map(async (_, k) => {
    const x = X0 + k % (X1 - X0 + 1), y = Y0 + Math.floor(k / (X1 - X0 + 1));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try { const r = await fetch(url(z, x, y), { signal: ctl.signal }); if (!r.ok) return; g.drawImage(await createImageBitmap(await r.blob()), (x - X0) * ts, (y - Y0) * ts, ts, ts); got++; } catch (e) {} finally { clearTimeout(t); }
  }));
  if (!got) throw Object.assign(new Error('tiles'), { why });
  const px = g.getImageData(0, 0, W, H).data, step = 2 * half / n, rgb = new Uint8ClampedArray(n * n * 4);
  let filled = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ll = L.ll(-half + (i + 0.5) * step, half - (j + 0.5) * step), u = Math.floor((tx(ll.lng, z) - X0) * ts), v = Math.floor((ty(ll.lat, z) - Y0) * ts);
    if (u < 0 || v < 0 || u >= W || v >= H) continue;
    const s = 4 * (v * W + u); if (!px[s + 3]) continue;
    const q = 4 * (j * n + i); rgb[q] = px[s]; rgb[q + 1] = px[s + 1]; rgb[q + 2] = px[s + 2]; rgb[q + 3] = 255; filled++;
  }
  return { n, step, half, rgb, z, cover: filled / (n * n) };
}

// EOX Sentinel-2 cloudless 2016 (CC BY 4.0; later years are non-commercial), web-mercator JPEG tiles, CORS open.
// Returns { n, step, half, rgb } on the same kind of grid as load(), or throws.
const EOX = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`;
async function cloudless(o, half, { n = 512 } = {}) {
  // z 15 is about 4.8 m at the equator; the layer is 10 m, finer zooms only upsample.
  return { ...await xyzGrid(o, half, EOX, { n, z: 15, why: 'The EOX cloudless image could not be loaded.' }), year: 2016 };
}

// Satlas super-resolution 2023 (Allen Institute for AI, ODC-By): Sentinel-2 sharpened four times by a neural network to
// about 2.5 m. WebP tiles of 512 px, finest at zoom 15 (finer zooms are the same pixels cut smaller), CORS open.
// It is AI-sharpened: small things (cars, thin lines, text) can be invented; outlines are good for context only.
const SATLAS = (z, x, y) => `https://se-tile-api.allen.ai/mosaic/superres/sr2023/tci/${z}/${x}/${y}.webp`;
async function satlas(o, half, { n = 1024 } = {}) {
  const r = await xyzGrid(o, half, SATLAS, { n, z: 15, ts: 512, why: 'Satlas has no sharpened image here, or it could not be reached.' });
  if (r.cover < 0.05) throw Object.assign(new Error('satlas'), { why: 'Satlas has no sharpened image over this square.' });
  return { ...r, year: 2023 };
}

// Sentinel-2 quarterly cloudless mosaic (Copernicus Sentinel-2 Global Mosaics, 10 m, every pixel the clear 25th percentile
// of three months), from the open copy on Source Cooperative: no key, CORS open, one COG per band and tile.
// mosaic(site, half) → { n, step, half, rgb, cover, year, quarters: ['2026 Q2', …], from, to } on a grid like load()'s.
// Rules:
//  - Quarter: the newest one with leaves on the trees (April–September in the north, October–March in the south, any in
//    the tropics). The list of quarters is read from the server, so a new one is used as soon as it is there.
//  - Tile: a 100 km square is stored once, under the latitude band of its middle, not of the site (checked on all 58 406
//    tiles of 2025 Q3 and 2026 Q2); along some coasts and zone edges it is a second part of the square to its west
//    (_1_0) or north (_0_1), or only the neighbouring zone has it. So names are asked for until every pixel has a tile.
//  - A square over several tiles is joined pixel by pixel. What is still empty comes from the quarter before,
//    brought to the brightness of the newer one.
const MOSAIC = 'https://data.source.coop/tge-labs/sentinel-2-quarterly-cloudless-mosaics/';
const MOSAIC_LIST = 'https://data.source.coop/tge-labs?list-type=2&prefix=sentinel-2-quarterly-cloudless-mosaics/manifest/manifest_20';
const EMPTY = -32768, SKIP = ['2026 Q1'];   // 2026 Q1: the copy calls it unfinished, not to be used
// Used when the list cannot be read: 2017 Q1 to 2026 Q2.
const KNOWN = [...Array(38)].map((_, k) => `${2017 + (k >> 2)} Q${k % 4 + 1}`);
let listed = null;
function quarters() {
  if (!listed) listed = (async () => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 3000);
    try {
      const r = await fetch(MOSAIC_LIST, { signal: ctl.signal }), x = r.ok ? await r.text() : '';
      const q = [...x.matchAll(/manifest_(\d{4})_Q([1-4])\.parquet<\/Key>/g)].map(m => `${m[1]} Q${m[2]}`);
      if (q.length) return q;
    } catch (e) { /* the known ones */ } finally { clearTimeout(t); }
    listed = null; return KNOWN;
  })();
  return listed;
}
// Newest first, only the leafy half of the year outside the tropics.
function leafyQuarters(all, lat) {
  const ok = Math.abs(lat) < 23.5 ? '1234' : lat > 0 ? '23' : '41';
  return [...new Set(all)].filter(q => !SKIP.includes(q) && ok.includes(q[6])).sort().reverse();
}
// Names a 100 km square (its south-west corner e, nn) can have, likeliest first: its own, then as the second part of the
// square to the west or to the north.
function tileNames(zone, south, e, nn) {
  const name = (E, N, part) => E < 1e5 || E >= 9e5 ? [] : [String(zone).padStart(2, '0') + ATUtm.bandOf(ATUtm.fromUtm(E + 5e4, N + 5e4, zone, south).lat) + ATUtm.square(zone, E + 5e4, N + 5e4) + part];
  return [name(e, nn, '_0_0'), [...name(e - 1e5, nn, '_1_0'), ...name(e, nn + 1e5, '_0_1')]];
}
// One band of a tile, or null when the server has no such file.
const opened = new Map();
function openBand(q, tile, b) {
  const url = `${MOSAIC}${q.replace(' ', '/')}/${tile}/${b}.tif`;
  if (!opened.has(url)) {
    opened.set(url, ATCog.open(url).catch(e => { if (/^COG 40[34]$/.test(e.message)) return null; opened.delete(url); throw e; }));
    if (opened.size > 200) opened.delete(opened.keys().next().value);
  }
  return opened.get(url);
}
async function findTile(q, zone, south, e, nn) {
  for (const names of tileNames(zone, south, e, nn)) {
    if (names.length === 1) for (const b of ['B03', 'B02']) openBand(q, names[0], b).catch(() => {});   // almost always this one: ask for its three bands at once
    const got = await Promise.all(names.map(async t => { const red = await openBand(q, t, 'B04'); return red && red.epsg === (south ? 32700 : 32600) + zone ? t : null; }));
    const t = got.find(Boolean); if (t) return t;
  }
  return null;
}
// UTM positions of an n × n grid. The projection is worked out every 1/16 of the side and drawn straight between.
function utmGrid(o, half, n, zone, south) {
  const L = ATUtm.local(o), K = 16, node = [], out = new Float64Array(n * n * 2), step = 2 * half / n;
  for (let j = 0; j <= K; j++) for (let i = 0; i <= K; i++) { const ll = L.ll(-half + 2 * half * i / K, half - 2 * half * j / K), u = ATUtm.toUtm(ll.lat, ll.lng, zone, south); node.push([u.e, u.n]); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * step / (2 * half) * K, v = (j + 0.5) * step / (2 * half) * K, a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, k = b * (K + 1) + a;
    for (let c = 0; c < 2; c++) out[2 * (j * n + i) + c] = (node[k][c] * (1 - fu) + node[k + 1][c] * fu) * (1 - fv) + (node[k + K + 1][c] * (1 - fu) + node[k + K + 2][c] * fu) * fv;
  }
  return out;
}
// Fill the pixels still empty in out (three bands of n × n reflectances × 10 000) from one quarter.
async function readQuarter(q, o, half, n, out) {
  const N = n * n, z = ATUtm.gridZone(o.lat, o.lng), south = o.lat < 0, L = ATUtm.local(o), frames = [[z, south]];
  if (Math.abs(o.lat) * L.ky < half) frames.push([z, !south]);   // the equator crosses the square
  const west = o.lng < (z - 1) * 6 - 180 + 3; for (const d of west ? [-1, 1] : [1, -1]) frames.push([(z - 1 + d + 60) % 60 + 1, south]);
  for (const [zone, s] of frames) {
    const pts = utmGrid(o, half, n, zone, s), cells = new Map();
    for (let k = 0; k < N; k++) {
      if (out[0][k] !== EMPTY) continue;
      const e = pts[2 * k], nn = pts[2 * k + 1]; if (e < 100000 || e >= 900000 || nn < 0 || nn >= 1e7) continue;
      const key = Math.floor(e / 1e5) + ',' + Math.floor(nn / 1e5); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(k);
    }
    if (!cells.size) { if (!out[0].includes(EMPTY)) return; continue; }
    await Promise.all([...cells].map(async ([key, ks]) => {
      const [E, NN] = key.split(',').map(v => v * 1e5), t = await findTile(q, zone, s, E, NN); if (!t) return;
      const bands = await Promise.all(['B04', 'B03', 'B02'].map(b => openBand(q, t, b))); if (bands.some(b => !b)) return;
      const im = bands[0]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const k of ks) { const [x, y] = ATCog.pixel(im, pts[2 * k], pts[2 * k + 1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < 0 || y1 < 0 || x0 >= im.W || y0 >= im.H) return;
      const w = await Promise.all(bands.map(b => ATCog.read(b, x0 - 1, y0 - 1, x1 + 2, y1 + 2, { maxTiles: 36 })));
      const { w: W, h: H, x0: X, y0: Y } = w[0], val = (d, x, y) => d[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
      for (const k of ks) {
        const [px, py] = ATCog.pixel(im, pts[2 * k], pts[2 * k + 1]), nx = Math.floor(px), ny = Math.floor(py);
        if (nx < 0 || ny < 0 || nx >= im.W || ny >= im.H || w.some(b => val(b.data, nx - X, ny - Y) === EMPTY)) continue;
        const u = px - 0.5, v = py - 0.5, ax = Math.floor(u), ay = Math.floor(v), fx = u - ax, fy = v - ay;
        w.forEach(({ data }, b) => {   // between the four pixels around, or the nearest one beside an empty pixel
          const c = [val(data, ax - X, ay - Y), val(data, ax + 1 - X, ay - Y), val(data, ax - X, ay + 1 - Y), val(data, ax + 1 - X, ay + 1 - Y)];
          out[b][k] = c.includes(EMPTY) ? val(data, nx - X, ny - Y) : (c[0] * (1 - fx) + c[1] * fx) * (1 - fy) + (c[2] * (1 - fx) + c[3] * fx) * fy;
        });
      }
    }));
    if (!out[0].includes(EMPTY)) return;
  }
}
const blank = N => [0, 1, 2].map(() => new Float32Array(N).fill(EMPTY));
async function mosaic(o, half, { n = Math.min(1024, Math.max(64, Math.ceil(2 * half / 5))), back = 3 } = {}) {
  const N = n * n, why = 'The cloudless satellite picture could not be loaded.', out = blank(N), used = [];
  // The newest quarter known here is read while the list is on its way; it is thrown away only if there is a newer one.
  const guess = leafyQuarters(KNOWN, o.lat)[0], early = blank(N), reading = readQuarter(guess, o, half, n, early).then(() => null, e => e);
  const list = leafyQuarters(await quarters(), o.lat).slice(0, back + 1);
  let left = N;
  for (const q of list) {
    // A later quarter is read whole where it is needed at all: the pixels both have give its brightness.
    const got = left < N ? blank(N) : q === guess ? early : out;
    try { if (got === early) { const e = await reading; if (e) throw e; early.forEach((a, b) => out[b].set(a)); } else await readQuarter(q, o, half, n, got); } catch (e) { if (left === N) throw Object.assign(e, { why: e.why || why }); break; }
    if (left < N) for (let b = 0; b < 3; b++) {
      let sn = 0, so = 0; for (let k = 0; k < N; k++) if (out[b][k] > 0 && got[b][k] > 0) { sn += out[b][k]; so += got[b][k]; }
      const g = so ? Math.max(0.5, Math.min(2, sn / so)) : 1;
      for (let k = 0; k < N; k++) if (out[b][k] === EMPTY && got[b][k] !== EMPTY) out[b][k] = got[b][k] * g;
    }
    let now = 0; for (let k = 0; k < N; k++) if (out[0][k] === EMPTY) now++;
    if (now < left) used.push(q); left = now;
    if (!left) break;
  }
  if (left === N) throw Object.assign(new Error('mosaic'), { why: 'There is no cloudless satellite picture of this place.' });
  const rgb = new Uint8ClampedArray(N * 4);
  for (let k = 0; k < N; k++) { if (out[0][k] === EMPTY) continue; const c = daylight(out[0][k], out[1][k], out[2][k]); for (let b = 0; b < 3; b++) rgb[4 * k + b] = c[b]; rgb[4 * k + 3] = 255; }
  return { n, step: 2 * half / n, half, rgb, cover: 1 - left / N, quarters: used, year: +used[0].slice(0, 4), months: monthsOf(used[0]) };
}
// Colour on the screen (0 to 255) of three reflectances × 10 000. The same light everywhere: 0 to 0.35 of the sunlight sent
// back, the dark half lifted a little. Only the brightness is lifted and the three bands keep their proportions, as in the
// scene of 10 m: a curve on each band by itself would make every colour greyer. A colour too bright for the screen goes
// towards white and keeps its brightness.
function daylight(r, g, b) {
  const c = [r, g, b].map(v => Math.max(0, v)), L = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; if (!L) return [0, 0, 0];
  const T = 255 * Math.pow(L / 3500, 0.7), v = c.map(x => x * T / L), top = Math.max(...v);
  return T >= 255 ? [255, 255, 255] : top <= 255 ? v : v.map(x => T + (x - T) * (255 - T) / (top - T));
}
const monthsOf = q => ['January to March', 'April to June', 'July to September', 'October to December'][q[6] - 1] + ' ' + q.slice(0, 4);
// The credit the Copernicus legal notice asks for changed data, with every year the picture is made of.
const mosaicCredit = m => `Contains modified Copernicus Sentinel data ${[...new Set(m.quarters.map(q => q.slice(0, 4)))].sort().join(', ')} (Sentinel-2 Global Mosaics, ${m.quarters.join(' and ')}; copy on Source Cooperative by Taylor Geospatial Engine)`;

window.ATSentinel = { load, at, indices, mosaic, daylight, mosaicCredit, leafyQuarters, tileNames, cloudless, satlas, xyzGrid, SATLAS, months, seasonWindow, credit: 'Contains modified Copernicus Sentinel data (Sentinel-2 L2A via Element 84 Earth Search)',
  eoxCredit: 'Sentinel-2 cloudless 2016 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0',
  satlasCredit: 'Satlas super-resolution 2023, Allen Institute for AI (ODC-By), AI-sharpened from Copernicus Sentinel-2' };
})();
