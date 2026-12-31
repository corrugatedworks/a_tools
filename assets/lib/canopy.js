// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools tree heights from the Meta / WRI Global Canopy Height v2 (1 m, CC BY 4.0; tiles of zoom-10 web-mercator
// quadkeys, 8-bit metres, cloud-optimised GeoTIFFs). Meta's own bucket sends no CORS header; an open copy with CORS and
// range requests on Source Cooperative (ATCanopy.MIRROR, same file names) is read by default, or the owner's proxy
// (netlify/) when one is set.
// ATCanopy.load(site, half, base, { res }) → { n, step, half, h: Float32Array (m, row 0 north), tall: share of the cells of 2 m and more, res, tiles, via }
// ATCanopy.applyTo(trees, chm, { cover, max }) → { trees, changed, removed, added } (trees with measured heights)
(function () {
const rad = Math.PI / 180, R = 6378137, Z = 10;
const mx = lng => lng * rad * R, my = lat => Math.log(Math.tan((90 + lat) * rad / 2)) * R;
function quadkey(x, y, z) { let k = ''; for (let i = z; i > 0; i--) { const m = 1 << (i - 1); k += ((x & m) ? 1 : 0) + ((y & m) ? 2 : 0); } return k; }
const MIRROR = 'https://data.source.coop/tge-labs/meta-chm-v2';
const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z), ty = (lat, z) => { const s = Math.sin(lat * rad); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z); };

async function load(o, half, base = MIRROR, { res = null, onStep = () => {} } = {}) {
  base = (base || MIRROR).replace(/\/+$/, '');
  const via = base === MIRROR ? 'mirror' : 'proxy', who = via === 'mirror' ? 'The open copy of the tree heights (Source Cooperative)' : 'The tree height proxy';
  const L = ATUtm.local(o), sw = L.ll(-half, -half), ne = L.ll(half, half);
  res = res || Math.max(1, 2 * half / 1500);   // 1 m up to 1.5 km, coarser beyond (overviews)
  const n = Math.round(2 * half / res), step = 2 * half / n, h = new Float32Array(n * n).fill(NaN);
  const keys = [];
  for (let x = tx(sw.lng, Z); x <= tx(ne.lng, Z); x++) for (let y = ty(ne.lat, Z); y <= ty(sw.lat, Z); y++) keys.push(quadkey(x, y, Z));
  if (keys.length > 6) throw Object.assign(new Error('too big'), { why: 'The square is too big for the tree height tiles.' });
  let done = 0, got = 0, over2 = 0; const cos = Math.cos(o.lat * rad);
  for (const key of keys) {
    let img;
    try { img = await ATCog.open(`${base}/chm/${key}.tif`); } catch (e) { if (/404|403/.test(e.message)) continue; throw Object.assign(e, { why: `${who} did not answer.` }); }
    onStep(`tree heights ${++done}/${keys.length}`);
    // The coarsest overview that is still as fine as the grid. Its pixels are web-mercator metres, which are shorter on
    // the ground away from the equator (0.41 m at 65° N): without cos, squares from 2 km up were too many pixels there.
    let lv = img.levels[0]; for (const l of img.levels) if (Math.abs(l.sx) * cos <= res * 1.01) lv = l;
    // Cells of the grid inside this tile, in web-mercator metres.
    const pts = [], idx = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!isNaN(h[j * n + i])) continue;
      const ll = L.ll(-half + (i + 0.5) * step, half - (j + 0.5) * step), [px, py] = ATCog.pixel(lv, mx(ll.lng), my(ll.lat));
      if (px < 0 || py < 0 || px >= lv.W || py >= lv.H) continue;
      pts.push(px, py); idx.push(j * n + i);
    }
    if (!idx.length) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < pts.length; k += 2) { x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); y0 = Math.min(y0, pts[k + 1]); y1 = Math.max(y1, pts[k + 1]); }
    let win; try { win = await ATCog.read(lv, x0, y0, x1 + 1, y1 + 1, { maxTiles: 64 }); } catch (e) { throw Object.assign(e, { why: e.why || `${who} did not answer.` }); }
    idx.forEach((q, k) => {
      const u = Math.floor(pts[2 * k]) - win.x0, v = Math.floor(pts[2 * k + 1]) - win.y0;
      if (u < 0 || v < 0 || u >= win.w || v >= win.h) return;
      const val = win.data[v * win.w + u]; h[q] = val === 255 ? NaN : val; got++; if (val >= 2 && val < 255) over2++;
    });
  }
  if (!got) throw Object.assign(new Error('no tiles'), { none: true, why: 'There are no tree height tiles for this square.' });
  return { n, step, half, h, tall: over2 / got, res: step, tiles: keys.length, via, credit: 'Meta and World Resources Institute, Global Canopy Height v2 (2025), CC BY 4.0' + (via === 'mirror' ? ', copy on Source Cooperative' : '') };
}
// Highest canopy within r metres of x, y (NaN outside).
function maxNear(c, x, y, r) {
  const i0 = Math.max(0, Math.floor((x - r + c.half) / c.step)), i1 = Math.min(c.n - 1, Math.floor((x + r + c.half) / c.step));
  const j0 = Math.max(0, Math.floor((c.half - y - r) / c.step)), j1 = Math.min(c.n - 1, Math.floor((c.half - y + r) / c.step));
  let m = NaN; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = c.h[j * c.n + i]; if (!isNaN(v) && !(v <= m)) m = v; }
  return m;
}
// Trees take the measured canopy height under their crown; trees placed by rule where the canopy is under 1.5 m are
// dropped; tall canopy (over 4 m) with no tree within 6 m gets one at its local top.
function applyTo(trees, c, { cover = null, max = 60000 } = {}) {
  let changed = 0, removed = 0, added = 0;
  const out = [];
  trees.forEach(t => {
    const m = maxNear(c, t.x, t.y, Math.max(1.5, Math.min(t.r, 5)));
    if (isNaN(m)) { out.push(t); return; }
    if (m < 1.5 && t.src !== 'osm') { removed++; return; }
    if (m >= 2) {
      const h = Math.min(m, 45), k = t.kind === 'conifer' ? 0.28 : t.kind === 'shrub' ? 0.6 : 0.36;
      out.push({ ...t, h, r: Math.max(1, Math.min(10, h * k)), kind: t.kind === 'shrub' && h > 5 ? 'broad' : t.kind, measured: true }); changed++;
    } else out.push(t);
  });
  // Local tops of tall canopy with no tree near: a 5 m grid, highest cell of each 3 × 3 block of grid points.
  const sp = 5, grid = new Map(), key = (x, y) => Math.floor(x / 6) + ',' + Math.floor(y / 6);
  out.forEach(t => { const k = key(t.x, t.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); });
  const free = (x, y) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of grid.get((Math.floor(x / 6) + a) + ',' + (Math.floor(y / 6) + b)) || []) if (Math.hypot(t.x - x, t.y - y) < 6) return false; return true; };
  const BUILD = 12, ROAD = 11, WATER = 10, SPORT = 13;
  for (let y = -c.half + sp / 2; y < c.half && out.length < max; y += sp) for (let x = -c.half + sp / 2; x < c.half && out.length < max; x += sp) {
    const m = maxNear(c, x, y, sp / 2); if (!(m >= 4)) continue;
    if (maxNear(c, x, y, sp * 1.2) > m + 0.5) continue;   // not the local top
    if (cover) { const v = cover.at(x, y); if (v === BUILD || v === ROAD || v === WATER || v === SPORT) continue; }
    if (!free(x, y)) continue;
    const t = { x, y, h: Math.min(m, 45), r: Math.max(1, Math.min(10, m * 0.36)), kind: 'broad', src: 'chm', measured: true };
    out.push(t); added++; const k = key(x, y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t);
  }
  return { trees: out, changed, removed, added };
}

window.ATCanopy = { load, applyTo, maxNear, quadkey, MIRROR };
})();
