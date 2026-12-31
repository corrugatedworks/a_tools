// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools GHSL built-height reader: average net building height (ANBH, metres, 2018, about 90 m cells)
// from the JRC Global Human Settlement Layer, read straight from its cloud-optimised GeoTIFF with range requests.
// Licence CC BY 4.0: credit "GHS-BUILT-H R2023A, European Commission JRC". No API key, CORS open.
// ATGhsl.load(site, R) → { at(x, y) → metres or 0 where nothing is built, median } in local metres around the site.
// ATGhsl.classes(site, R) → the 10 m GHS-BUILT-C classes (residential / non-residential × height band), see below.
// ATGhsl.surface(site, R) → the 10 m GHS-BUILT-S built-up surface, and ATGhsl.coverage(…) compares it with the building
// outlines of a model: how much of the built-up land has an outline, and where it has none.
(function () {
const URL_ = 'https://jrc-ghsl.s3.amazonaws.com/ghs-built-h-anbh/r2023a/4326/3asec/2018/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_4326_3ss_V1_0.tif';
// Population (GHS-POP R2023A, residents per ~90 m cell, 2025): the same kind of file.
const POP = 'https://jrc-ghsl.s3.amazonaws.com/ghs-pop/r2023a/4326/3asec/2025/GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0.tif';
// Built-up classes (GHS-BUILT-C MSZ R2023A, 10 m, 2018, Mollweide ESRI:54009, one byte per cell): 11–15 residential,
// 21–25 non-residential, by building height ≤3, 3–6, 6–15, 15–30, >30 m; 1–5 open spaces; 0 no data. Licence CC BY 4.0.
const CLS = 'https://jrc-ghsl.s3.amazonaws.com/ghs-built-c-msz/r2023a/54009/10m/2018/GHS_BUILT_C_MSZ_E2018_GLOBE_R2023A_54009_10_V1_0.tif';
// Built-up surface (GHS-BUILT-S R2023A, 10 m, 2018, Mollweide, one byte per cell): square metres of building in the 10 × 10 m cell, 0–100.
const SRF = 'https://jrc-ghsl.s3.amazonaws.com/ghs-built-s/r2023a/54009/10m/2018/GHS_BUILT_S_E2018_GLOBE_R2023A_54009_10_V1_0.tif';
const BANDS = [[0, 3], [3, 6], [6, 15], [15, 30], [30, Infinity]];
// Class code → { lo, hi (metres), use, label } or null for open space and no data.
function bin(code) {
  const u = code >= 11 && code <= 15 ? 'residential' : code >= 21 && code <= 25 ? 'non-residential' : null;
  if (!u) return null;
  const [lo, hi] = BANDS[code % 10 - 1];
  return { code, lo, hi, use: u, label: hi === Infinity ? `over ${lo} m` : lo ? `${lo}–${hi} m` : `up to ${hi} m` };
}
const rad = Math.PI / 180;
// One range of a file; a dropped connection (seen now and then while a build asks many servers at once) or a busy server
// (429, 5xx) is tried again once.
async function range(a, b, url = URL_, again = true) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` }, signal: ctl.signal });
    if (r.status !== 206) throw Object.assign(new Error('GHSL: no range support (' + r.status + ')'), { busy: r.status === 429 || r.status >= 500 });
    return new DataView(await r.arrayBuffer());
  } catch (e) {
    if (again && (e.busy || e.name === 'TypeError')) return (e.busy ? new Promise(r => setTimeout(r, 700)) : Promise.resolve()).then(() => range(a, b, url, false));
    throw e;
  } finally { clearTimeout(t); }
}
const heads = {};
// BigTIFF header: image width, tile size, where the tile offset and size tables are, and the geotransform.
async function header(url = URL_) {
  if (heads[url]) return heads[url];
  const d = await range(0, 4095, url), le = d.getUint16(0) === 0x4949;
  if (d.getUint16(2, le) !== 43) throw new Error('GHSL: unexpected file format');
  const u64 = o => Number(d.getBigUint64(o, le)), ifd = u64(8), n = u64(ifd), tag = {};
  for (let i = 0; i < n; i++) {
    const e = ifd + 8 + i * 20, id = d.getUint16(e, le), type = d.getUint16(e + 2, le), cnt = u64(e + 4);
    tag[id] = { type, cnt, v: type === 3 ? d.getUint16(e + 12, le) : type === 4 ? d.getUint32(e + 12, le) : u64(e + 12) };
  }
  if (tag[259].v !== 8 || ![8, 32, 64].includes(tag[258].v) || (tag[317] && tag[317].v !== 1)) throw new Error('GHSL: unexpected compression');
  const sc = tag[33550].v, tp = tag[33922].v;
  return heads[url] = { W: tag[256].v, TW: tag[322].v, TH: tag[323].v, offs: tag[324].v, offT: tag[324].type, cnts: tag[325].v, cntT: tag[325].type,
    sx: d.getFloat64(sc, le), sy: d.getFloat64(sc + 8, le), x0: d.getFloat64(tp + 24, le), y0: d.getFloat64(tp + 32, le), le, url, bits: tag[258].v };
}
async function inflate(buf, bits = 32) {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate')), a = await new Response(s).arrayBuffer();
  return bits === 8 ? new Uint8Array(a) : bits === 64 ? new Float64Array(a) : new Float32Array(a);
}
async function tile(h, k) {
  const ob = h.offT === 16 ? 8 : 4, cb = h.cntT === 16 ? 8 : 4;
  const [o, c] = await Promise.all([range(h.offs + k * ob, h.offs + k * ob + ob - 1, h.url), range(h.cnts + k * cb, h.cnts + k * cb + cb - 1, h.url)]);
  const off = ob === 8 ? Number(o.getBigUint64(0, h.le)) : o.getUint32(0, h.le), len = cb === 8 ? Number(c.getBigUint64(0, h.le)) : c.getUint32(0, h.le);
  if (!len) return null;
  const d = await range(off, off + len - 1, h.url);
  return inflate(d.buffer, h.bits);
}
async function load(site, R, { url = URL_, max = 500 } = {}) {
  const h = await header(url), dLat = R / ATUtm.mpd(site.lat)[1], dLng = R / ATUtm.mpd(site.lat)[0];
  const px = lng => (lng - h.x0) / h.sx, py = lat => (h.y0 - lat) / h.sy;
  const X0 = Math.floor(px(site.lng - dLng)), X1 = Math.floor(px(site.lng + dLng)), Y0 = Math.floor(py(site.lat + dLat)), Y1 = Math.floor(py(site.lat - dLat));
  const TA = Math.ceil(h.W / h.TW), keys = new Set();
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) keys.add(Math.floor(y / h.TH) * TA + Math.floor(x / h.TW));
  if (keys.size > 4) throw new Error('GHSL: area too large');
  const tiles = {}; await Promise.all([...keys].map(async k => { tiles[k] = await tile(h, k); }));
  return heightsOf({ k: 'heights', site: { lat: site.lat, lng: site.lng }, h, max, tiles, TA, X0, X1, Y0, Y1 });
}
// The readers are made from plain data (raw), so that a result can be handed to a worker: still() and wake() below.
function heightsOf(raw) {
  const { site, h, max, tiles, TA, X0, X1, Y0, Y1 } = raw, px = lng => (lng - h.x0) / h.sx, py = lat => (h.y0 - lat) / h.sy;
  const val = (x, y) => { const t = tiles[Math.floor(y / h.TH) * TA + Math.floor(x / h.TW)]; const v = t ? t[(y % h.TH) * h.TW + (x % h.TW)] : 0; return v > 0 && v < max ? v : 0; };
  const vals = []; for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const v = val(x, y); if (v) vals.push(v); }
  vals.sort((a, b) => a - b);
  const mLng = 1 / ATUtm.mpd(site.lat)[0], mLat = 1 / ATUtm.mpd(site.lat)[1];
  return { median: vals.length ? vals[vals.length >> 1] : 0, cells: vals.length, raw,
    at: (x, y) => val(Math.floor(px(site.lng + x * mLng)), Math.floor(py(site.lat + y * mLat))),
    // Every cell of the square: its middle in local metres and its value.
    each: fn => { for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const v = val(x, y); if (v) fn(((h.x0 + (x + 0.5) * h.sx) - site.lng) / mLng, (site.lat - (h.y0 - (y + 0.5) * h.sy)) / -mLat, v); } } };
}
// Residents per cell around the site (GHS-POP 2025).
const population = (site, R) => load(site, R, { url: POP, max: 1e6 });

// Mollweide (ESRI:54009, sphere of radius a): lat/lng → metres.
function moll(lat, lng) {
  const p = lat * rad, s = Math.PI * Math.sin(p); let t = p;
  for (let i = 0; i < 40; i++) { const f = 2 * t + Math.sin(2 * t) - s, d = 2 + 2 * Math.cos(2 * t); if (Math.abs(f) < 1e-12 || d < 1e-12) break; t -= f / d; }
  const A = 6378137; return [A * 2 * Math.SQRT2 / Math.PI * lng * rad * Math.cos(t), A * Math.SQRT2 * Math.sin(t)];
}
// The cells of a 10 m Mollweide file under the square of half-side R round the site: header, the step from local metres to
// file columns and rows (and back), the cell range and a reader of one cell. Reads only the tiles the square needs.
async function grid10(url, site, R) {
  const h = await header(url), mLng = 1 / ATUtm.mpd(site.lat)[0], mLat = 1 / ATUtm.mpd(site.lat)[1], e = 50;
  const [X, Y] = moll(site.lat, site.lng), [Xe, Ye] = moll(site.lat, site.lng + e * mLng), [Xn, Yn] = moll(site.lat + e * mLat, site.lng);
  const a = (Xe - X) / e, b = (Xn - X) / e, c = (Ye - Y) / e, d = (Yn - Y) / e, det = a * d - b * c;
  const raw = { h, X, Y, a, b, c, d, det }, { col, row } = stepsOf(raw);
  const cs = [[-R, -R], [R, -R], [-R, R], [R, R]], cx = cs.map(([x, y]) => col(x, y)), cy = cs.map(([x, y]) => row(x, y));
  const X0 = Math.floor(Math.min(...cx)), X1 = Math.floor(Math.max(...cx)), Y0 = Math.floor(Math.min(...cy)), Y1 = Math.floor(Math.max(...cy));
  const TA = Math.ceil(h.W / h.TW), keys = new Set();
  for (let ty = Math.floor(Y0 / h.TH); ty <= Math.floor(Y1 / h.TH); ty++) for (let tx = Math.floor(X0 / h.TW); tx <= Math.floor(X1 / h.TW); tx++) keys.add(ty * TA + tx);
  if (keys.size > 9) throw new Error('GHSL: area too large');
  const tiles = {}; await Promise.all([...keys].map(async k => { tiles[k] = await tile(h, k); }));
  return gridOf({ ...raw, X0, X1, Y0, Y1, TA, tiles });
}
function stepsOf({ h, X, Y, a, b, c, d, det }) {
  return { col: (x, y) => (X + a * x + b * y - h.x0) / h.sx, row: (x, y) => (h.y0 - (Y + c * x + d * y)) / h.sy,
    // File position (fractional column and row) → local metres.
    local: (C, Rw) => { const u = h.x0 + C * h.sx - X, v = h.y0 - Rw * h.sy - Y; return [(d * u - b * v) / det, (-c * u + a * v) / det]; } };
}
function gridOf(raw) {
  const { h, tiles, TA, X0, X1, Y0, Y1 } = raw, cell = (C, Rw) => { const t = tiles[Math.floor(Rw / h.TH) * TA + Math.floor(C / h.TW)]; return t ? t[(Rw % h.TH) * h.TW + (C % h.TW)] : 0; };
  return { ...stepsOf(raw), X0, X1, Y0, Y1, cell, raw };
}
// The 10 m classes around the site. Over a few kilometres Mollweide is near enough linear, so local metres (x east,
// y north, as ATFabric.xy) go to file cells by one affine step worked out at the site.
// → { cells (built cells), at(x, y) → class code, of(ring) → bin of the class most cells under the footprint have
//   (else of the cells round its middle) or null, share: { residential, 'non-residential' } built cells }.
const classes = async (site, R) => classesOf((await grid10(CLS, site, R)).raw);
function classesOf(raw) {
  const { col, row, X0, X1, Y0, Y1, cell } = gridOf(raw);
  const at = (x, y) => cell(Math.floor(col(x, y)), Math.floor(row(x, y)));
  const share = { residential: 0, 'non-residential': 0 }; let cells = 0;
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const v = bin(cell(x, y)); if (v) { cells++; share[v.use]++; } }
  const mode = n => { let best = 0, bn = 0; for (const k in n) if (n[k] > bn) { bn = n[k]; best = +k; } return best; };
  function of(ring) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, mx = 0, my = 0;
    ring.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); mx += x / ring.length; my += y / ring.length; });
    const n = {};
    for (let y = y0 + 5; y < y1; y += 10) for (let x = x0 + 5; x < x1; x += 10) if (inside([x, y], ring)) { const v = at(x, y); if (bin(v)) n[v] = (n[v] || 0) + 1; }
    let k = mode(n);
    if (!k) { for (let dy = -10; dy <= 10; dy += 10) for (let dx = -10; dx <= 10; dx += 10) { const v = at(mx + dx, my + dy); if (bin(v)) n[v] = (n[v] || 0) + (dx || dy ? 1 : 2); } k = mode(n); }
    return bin(k);
  }
  return { cells, share, at, of, raw };
}
// Built-up surface (GHS-BUILT-S, 10 m): the cells of the square with some building in them, each as its middle in local
// metres and the square metres of building (1–100) in it.
// → { total (m² of building in the square), count (cells), cells: [{ x, y, v, c, r }], local } or total 0 where nothing is built.
async function surface(site, R) {
  const g = await grid10(SRF, site, R), cells = []; let total = 0;
  for (let r = g.Y0; r <= g.Y1; r++) for (let c = g.X0; c <= g.X1; c++) {
    const v = g.cell(c, r); if (!(v > 0 && v <= 100)) continue;
    const [x, y] = g.local(c + 0.5, r + 0.5); if (Math.abs(x) > R || Math.abs(y) > R) continue;
    cells.push({ x, y, v, c, r }); total += v;
  }
  const { tiles, ...raw } = g.raw;
  return { total, count: cells.length, cells, local: g.local, raw };
}
// How much of the built-up land has a building outline. S is a surface() result, buildings are the model's footprints
// ({ outer, holes } in local metres, wall and bridge pieces ignored). Position errors of a few metres between the two
// sources are tolerated by comparing in blocks of 3 × 3 cells (30 m): a block counts as covered up to the footprint area in it.
// → { builtUp (m²), outlined (m²), share (0–1 of the built-up area that has an outline, null when there is too little
//   built-up land to say), footprint (m² of the outlines in the square), gap: [{ x, y, v }] cells of the blocks where less than
//   half of the built-up area has an outline }.
function coverage(S, buildings, R) {
  const BIN = 25, idx = new Map(), key = (i, j) => i + ',' + j; let footprint = 0;
  const rings = [];
  const area = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a) / 2; };
  (buildings || []).forEach(b => {
    if (b.wall || b.bridge || !b.outer || b.outer.length < 3) return;
    const all = [b.outer, ...(b.holes || [])]; footprint += area(b.outer) - (b.holes || []).reduce((t, h) => t + area(h), 0);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    b.outer.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const k = rings.push(all) - 1;
    for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++) for (let j = Math.floor(y0 / BIN); j <= Math.floor(y1 / BIN); j++) { const q = key(i, j); if (!idx.has(q)) idx.set(q, []); idx.get(q).push(k); }
  });
  const under = (x, y) => (idx.get(key(Math.floor(x / BIN), Math.floor(y / BIN))) || []).some(k => { const rs = rings[k]; let n = inside([x, y], rs[0]) ? 1 : 0; for (let h = 1; n && h < rs.length; h++) if (inside([x, y], rs[h])) n = 0; return n; });
  const blocks = new Map(), bk = c => key(Math.floor(c.c / 3), Math.floor(c.r / 3));
  S.cells.forEach(c => { const q = bk(c); let b = blocks.get(q); if (!b) blocks.set(q, b = { s: 0, f: 0, cells: [] }); b.s += c.v; b.cells.push(c); });
  // Footprint area in every cell of a block that has built-up land, sampled at nine points per cell.
  blocks.forEach((b, q) => {
    const [bi, bj] = q.split(',').map(Number);
    for (let r = bj * 3; r < bj * 3 + 3; r++) for (let c = bi * 3; c < bi * 3 + 3; c++) {
      let n = 0; for (const dr of [1 / 6, 0.5, 5 / 6]) for (const dc of [1 / 6, 0.5, 5 / 6]) { const [x, y] = S.local(c + dc, r + dr); if (under(x, y)) n++; }
      b.f += n / 9 * 100;
    }
  });
  let outlined = 0; const gap = [];
  blocks.forEach(b => { outlined += Math.min(b.s, b.f); if (b.f < 0.5 * b.s) b.cells.forEach(c => { if (c.v >= 20) gap.push({ x: c.x, y: c.y, v: c.v }); }); });
  return { builtUp: S.total, outlined, share: S.total >= 3000 ? Math.min(1, outlined / S.total) : null, footprint, gap };
}
function inside(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
// Heights and classes together, as ATFabric.masses takes them: the GHS-BUILT-H reader with the classes on .cls.
// Either part may fail; with only the classes, at() gives 0. null when neither has a built cell.
async function built(site, R) {
  const [H, C] = await Promise.allSettled([load(site, R), classes(site, R)]);
  const g = H.status === 'fulfilled' && H.value.cells ? H.value : null, c = C.status === 'fulfilled' && C.value.cells ? C.value : null;
  if (!g && !c) return null;
  return Object.assign(g || { median: 0, cells: 0, at: () => 0, each: () => {} }, { cls: c });
}
// A result without its functions, to hand to a worker, and the result again: the heights and classes as built() gives
// them, or a surface() result. null stays null.
const still = v => !v ? null : v.local ? { surface: { total: v.total, count: v.count, cells: v.cells }, raw: v.raw } : { heights: v.raw || null, classes: v.cls ? v.cls.raw : null };
const wake = p => !p ? null : p.surface ? { ...p.surface, local: stepsOf(p.raw).local, raw: p.raw } : Object.assign(p.heights ? heightsOf(p.heights) : { median: 0, cells: 0, at: () => 0, each: () => {} }, { cls: p.classes ? classesOf(p.classes) : null });
// The GHSL products behind a built() result, for credit lines: 'GHS-BUILT-H and GHS-BUILT-C' or one of them.
const names = g => !g ? '' : [g.cells ? 'GHS-BUILT-H' : '', g.cls ? 'GHS-BUILT-C' : ''].filter(Boolean).join(' and ');
const creditOf = g => g ? `${names(g)} R2023A (2018), European Commission JRC (CC BY 4.0)` : '';
window.ATGhsl = { still, wake, load, classes, surface, coverage, built, bin, moll, names, creditOf, population, url: URL_, clsUrl: CLS, srfUrl: SRF, popUrl: POP, popCredit: 'GHS-POP R2023A (2025), European Commission JRC (CC BY 4.0)', credit: 'GHS-BUILT-H R2023A, European Commission JRC (CC BY 4.0)', clsCredit: 'GHS-BUILT-C R2023A, European Commission JRC (CC BY 4.0)', srfCredit: 'GHS-BUILT-S R2023A (2018), European Commission JRC (CC BY 4.0)' };
})();
