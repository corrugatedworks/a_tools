// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools open data for the Site Model, all read live in the browser:
// - ATOpen.bathymetry(site, half, n): sea floor on the model's node grid (row 0 south). EMODnet Bathymetry DTM
//   (~115 m, European seas, CC BY 4.0) through its WCS when the browser may read it, else the AWS Terrain Tiles at
//   zoom 10, which carry ETOPO1 bathymetry (~1.8 km; finer zooms set the sea to 0).
// - ATOpen.heritage(site, half): Wikidata items in the square that are listed (P1435) or are castles, mosques,
//   churches, towers and the like, with height (P2048, metres) and floors (P1101) when known.
// - ATOpen.aerial(site, half): the best openly licensed drone or aerial image of OpenAerialMap over the square, as an
//   RGB grid (row 0 north), read from its cloud-optimised GeoTIFF (JPEG tiles).
// - ATOpen.national(site): small adapters for data one country publishes openly, used only where the site lies in that
//   country: { id, country, name, buildings3d?(site, half), parcel?(lat, lng) }. Netherlands: 3DBAG LoD2 roofs;
//   Türkiye: the TKGM parcel at a point. Elsewhere the list is empty and nothing changes.
// Needs ATUtm, ATCog, ATTerrain and ATools.
(function () {
const rad = Math.PI / 180;
const box = (o, half, pad = 0) => { const L = ATUtm.local(o), sw = L.ll(-half - pad, -half - pad), ne = L.ll(half + pad, half + pad); return { L, w: sw.lng, s: sw.lat, e: ne.lng, n: ne.lat }; };
async function timed(url, ms, opts = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ctl.signal }); if (!r.ok) throw new Error(String(r.status)); return r; } finally { clearTimeout(t); }
}

// ---------- Bathymetry ----------
const EMODNET = b => 'https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean&format=image/tiff' +
  `&subset=Lat(${b.s.toFixed(5)},${b.n.toFixed(5)})&subset=Long(${b.w.toFixed(5)},${b.e.toFixed(5)})`;
async function emodnet(o, half, n) {
  const B = box(o, half, 400), r = await timed(EMODNET(B), 20000), img = await ATCog.open(await r.arrayBuffer());
  const win = await ATCog.read(img, 0, 0, img.W, img.H, { maxTiles: 4096 }), step = 2 * half / (n - 1), z = new Float32Array(n * n);
  const nd = img.nodata; let ok = 0;
  const px = (i, j) => { if (i < 0 || j < 0 || i >= win.w || j >= win.h) return NaN; const v = win.data[j * win.w + i]; return v === nd || !(v > -12000 && v < 9000) ? NaN : v; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ll = B.L.ll(-half + i * step, -half + j * step), [gx, gy] = ATCog.pixel(img, ll.lng, ll.lat);
    const v = ATTerrain.bicubic(px, gx, gy); z[j * n + i] = v; if (!isNaN(v)) ok++;
  }
  if (ok < n * n * 0.5) throw new Error('outside EMODnet');
  return { z, src: 'EMODnet Bathymetry DTM (~115 m)', res: 115, credit: 'EMODnet Bathymetry Consortium, EMODnet Digital Bathymetry (DTM), CC BY 4.0' };
}
async function etopo(o, half, n) {
  const B = box(o, half, 1500), M = await ATTerrain.mosaic(ATTerrain.TERRARIUM, 10, B, 2), sc = 2 ** M.z * M.ts, step = 2 * half / (n - 1), z = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ll = B.L.ll(-half + i * step, -half + j * step);
    z[j * n + i] = ATTerrain.bicubic(M.px, (ll.lng + 180) / 360 * sc, ATTerrain.ty(ll.lat, M.z) / 2 ** M.z * sc);
  }
  return { z, src: 'ETOPO1 via AWS Terrain Tiles (~1.8 km)', res: 1800, credit: 'ETOPO1, NOAA NCEI (public domain), via AWS Terrain Tiles' };
}
async function bathymetry(o, half, n) {
  try { return await emodnet(o, half, n); } catch (e) { /* not reachable from this browser, or outside European seas */ }
  return etopo(o, half, n);
}
// Sea floor under the sea mask: the bathymetry, never above −0.5 m, and deepening off the shore at least 1:40 within
// the first cells (coarse data near the coast often reads as land).
function seaFloor(T, sea, B) {
  const n = T.n, N = n * n, dist = new Float32Array(N).fill(Infinity), q = [];
  for (let k = 0; k < N; k++) if (!sea[k]) { dist[k] = 0; q.push(k); }
  for (let h = 0; h < q.length; h++) {   // breadth-first distance in cells from the shore
    const k = q[h], i = k % n, j = (k - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a; if (dist[m] > dist[k] + 1) { dist[m] = dist[k] + 1; q.push(m); } }
  }
  let deepest = 0;
  for (let k = 0; k < N; k++) {
    if (!sea[k]) continue;
    const d = isFinite(dist[k]) ? dist[k] * T.step : 2000, shelf = -0.5 - Math.min(d / 40, 30), b = isNaN(B.z[k]) ? shelf : B.z[k];
    T.z[k] = Math.min(-0.5, b > shelf ? (d < 600 ? shelf : Math.min(-0.5, b)) : b); deepest = Math.min(deepest, T.z[k]);
  }
  return deepest;
}

// ---------- Wikidata ----------
const WD = 'https://query.wikidata.org/sparql?format=json&query=';
const KINDS = /castle|fortress|fort\b|citadel|tower|mosque|church|cathedral|basilica|chapel|synagogue|monastery|madrasa|türbe|tomb|mausoleum|minaret|bridge|aqueduct|palace|lighthouse|monument|memorial|clock tower|bath|hammam|caravanserai|han\b|inn|theatre|museum|archaeological|ruin|city walls|gate|kiosk/i;
async function heritage(o, half, opts) {
  if (window.ATData) return ATData.heritage(o, half, opts);   // the shared copy (assets/lib/data.js)
  const B = box(o, half);
  const q = `SELECT ?item ?itemLabel ?coord ?heritage ?h ?floors (GROUP_CONCAT(DISTINCT ?instL; separator="|") AS ?kinds) WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?coord. bd:serviceParam wikibase:cornerSouthWest "Point(${B.w} ${B.s})"^^geo:wktLiteral. bd:serviceParam wikibase:cornerNorthEast "Point(${B.e} ${B.n})"^^geo:wktLiteral. }
  OPTIONAL { ?item wdt:P1435 ?heritage. }
  OPTIONAL { ?item p:P2048/psv:P2048 [ wikibase:quantityAmount ?h; wikibase:quantityUnit wd:Q11573 ]. }
  OPTIONAL { ?item wdt:P1101 ?floors. }
  OPTIONAL { ?item wdt:P31 ?inst. ?inst rdfs:label ?instL. FILTER(LANG(?instL) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
} GROUP BY ?item ?itemLabel ?coord ?heritage ?h ?floors LIMIT 3000`;
  const j = await ATools.fetchJson(WD + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' } }, 25000);
  const byId = new Map();
  (j.results && j.results.bindings || []).forEach(b => {
    const id = b.item.value.split('/').pop(), m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.coord.value); if (!m) return;
    const kinds = (b.kinds && b.kinds.value) || '', listed = !!b.heritage;
    if (!listed && !KINDS.test(kinds)) return;
    const name = b.itemLabel ? b.itemLabel.value : id; if (/^Q\d+$/.test(name)) return;
    const [x, y] = B.L.xy(+m[2], +m[1]); if (Math.abs(x) > half || Math.abs(y) > half) return;
    const prev = byId.get(id) || { id, name, x, y, lat: +m[2], lng: +m[1], kinds, listed, height: null, floors: null };
    if (b.h && +b.h.value > 0 && +b.h.value < 300) prev.height = Math.max(prev.height || 0, +b.h.value);
    if (b.floors && +b.floors.value > 0) prev.floors = +b.floors.value;
    prev.listed = prev.listed || listed; byId.set(id, prev);
  });
  return [...byId.values()].map(v => ({ ...v, kind: (v.kinds.split('|').find(k => KINDS.test(k)) || v.kinds.split('|')[0] || (v.listed ? 'listed building' : '')).toLowerCase() }));
}

// ---------- OpenAerialMap ----------
// The catalogue that the Humanitarian OpenStreetMap Team keeps of OpenAerialMap (STAC): no key, any website may read it, and
// so are the images. The older api.openaerialmap.org answers its own website only.
const OAM = 'https://api.imagery.hotosm.org/stac/search?collections=openaerialmap';
const openLicence = l => /CC.?BY|CC0|public.domain|ODbL/i.test(l || '') && !/NC|ND/.test(l || '');
async function aerial(o, half, { px = 2048, minCover = 0.3 } = {}) {
  const B = box(o, half), j = await ATools.fetchJson(`${OAM}&bbox=${B.w},${B.s},${B.e},${B.n}&limit=200`, {}, 15000), area = (B.e - B.w) * (B.n - B.s);
  const cands = (j.features || []).map(f => {
    const p = f.properties || {}, a = f.assets && f.assets.visual, [w, s, e, n] = f.bbox || [0, 0, 0, 0], ix = Math.max(0, Math.min(e, B.e) - Math.max(w, B.w)) * Math.max(0, Math.min(n, B.n) - Math.max(s, B.s));
    return { url: a && a.href, cover: ix / area, gsd: p.gsd || 1, license: p.license || '', title: p.title || '', provider: p['oam:producer_name'] || (p.providers && p.providers[0] && p.providers[0].name) || '', date: (p.end_datetime || p.datetime || '').slice(0, 10), platform: p['oam:platform_type'] || '' };
  }).filter(c => c.url && openLicence(c.license) && c.cover >= minCover && c.gsd <= 2).sort((a, b) => (b.cover > 0.9) - (a.cover > 0.9) || b.cover - a.cover || new Date(b.date) - new Date(a.date));
  if (!cands.length) throw Object.assign(new Error('none'), { why: 'OpenAerialMap has no openly licensed image over this square.' });
  // The best one that can be read: some files are packed in a way the browser cannot open, or are empty here.
  for (const c of cands.slice(0, 4)) { try { return await aerialImage(c, B, half, px); } catch (e) { console.warn('OpenAerialMap', c.url, e); } }
  throw Object.assign(new Error('unread'), { why: 'OpenAerialMap has an image here, but it could not be read.' });
}
async function aerialImage(c, B, half, px) {
  const img = await ATCog.open(c.url);
  const epsg = img.epsg || 4326;
  const toImg = epsg === 4326 ? (lat, lng) => [lng, lat] : epsg === 3857 ? (lat, lng) => [lng * 20037508.34 / 180, Math.log(Math.tan((90 + lat) * rad / 2)) * 6378137]
    : (epsg >= 32601 && epsg <= 32760) ? (lat, lng) => { const u = ATUtm.toUtm(lat, lng, epsg % 100, epsg > 32700); return [u.e, u.n]; } : null;
  if (!toImg) throw new Error('EPSG:' + epsg);
  // The overview whose pixels are about one output pixel.
  const n = px, step = 2 * half / n, a = toImg(B.s, B.w), b2 = toImg(B.n, B.e), spanX = Math.abs(b2[0] - a[0]);
  let lv = img.levels[0]; for (const l of img.levels) if (Math.abs(l.sx) * 1.0001 <= spanX / n * 1.6) lv = l; else break;
  for (const l of img.levels) if (spanX / Math.abs(l.sx) <= n * 1.6) { lv = l; break; }
  const [x0, y0] = ATCog.pixel(lv, Math.min(a[0], b2[0]), Math.max(a[1], b2[1])), [x1, y1] = ATCog.pixel(lv, Math.max(a[0], b2[0]), Math.min(a[1], b2[1]));
  const win = await ATCog.read(lv, x0 - 1, y0 - 1, x1 + 2, y1 + 2, { maxTiles: 100 }), rgb = new Uint8ClampedArray(n * n * 4), sp = win.spp;
  let got = 0;
  for (let j2 = 0; j2 < n; j2++) for (let i = 0; i < n; i++) {
    const ll = B.L.ll(-half + (i + 0.5) * step, half - (j2 + 0.5) * step), [X, Y] = toImg(ll.lat, ll.lng), [gx, gy] = ATCog.pixel(lv, X, Y);
    const u = Math.floor(gx) - win.x0, v = Math.floor(gy) - win.y0; if (u < 0 || v < 0 || u >= win.w || v >= win.h) continue;
    const s0 = (v * win.w + u) * sp, r = win.data[s0], g = win.data[s0 + 1], bl = win.data[s0 + 2];
    if (sp > 3 && win.data[s0 + 3] === 0) continue;
    if (r === 0 && g === 0 && bl === 0) continue;   // the image's empty border
    const q = 4 * (j2 * n + i); rgb[q] = r; rgb[q + 1] = g; rgb[q + 2] = bl; rgb[q + 3] = 255; got++;
  }
  if (got < n * n * 0.05) throw new Error('empty');   // its frame covers the square, its pixels do not
  return { n, step, half, rgb, cover: got / (n * n), title: c.title, provider: c.provider, date: c.date, license: c.license, gsd: c.gsd, platform: c.platform, url: c.url,
    credit: `${c.title || 'Aerial image'} by ${c.provider || 'unknown'}, ${[c.date, c.license].filter(Boolean).join(', ')}, via OpenAerialMap` };
}

// ---------- National data: one small adapter per country ----------
// RD New (EPSG:28992, the Dutch grid) ↔ WGS 84 by the published polynomial approximation (about a metre).
const RDX = [[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -0.705], [3, 1, -2.34], [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]];
const RDY = [[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788], [0, 1, 0.433], [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]];
const RDK = [[0, 1, 3235.65389], [2, 0, -32.58297], [0, 2, -0.2475], [2, 1, -0.84978], [0, 3, -0.0655], [2, 2, -0.01709], [1, 0, -0.00738], [4, 0, 0.0053], [2, 3, -0.00039], [4, 1, 0.00033], [1, 1, -0.00012]];
const RDL = [[1, 0, 5260.52916], [1, 1, 105.94684], [1, 2, 2.45656], [3, 0, -0.81885], [1, 3, 0.05594], [3, 1, -0.05607], [0, 1, 0.01199], [3, 2, -0.00256], [1, 4, 0.00128], [0, 2, 0.00022], [2, 0, -0.00022], [5, 0, 0.00026]];
const poly2 = (T, a, b) => T.reduce((s, [p, q, c]) => s + c * a ** p * b ** q, 0);
const toRd = (lat, lng) => { const a = 0.36 * (lat - 52.1551744), b = 0.36 * (lng - 5.38720621); return [155000 + poly2(RDX, a, b), 463000 + poly2(RDY, a, b)]; };
const fromRd = (x, y) => { const a = (x - 155000) * 1e-5, b = (y - 463000) * 1e-5; return { lat: 52.1551744 + poly2(RDK, a, b) / 3600, lng: 5.38720621 + poly2(RDL, a, b) / 3600 }; };

// A planar face (outer ring and holes of [x, y, z]) in triangles: earcut on the plane the face is flattest in, each
// triangle turned the way the face is (its outside stays outside).
function faceTris(rings) {
  const o = rings[0]; if (!o || o.length < 3) return [];
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), [u, v] = az >= ax && az >= ay ? [0, 1] : ax >= ay ? [1, 2] : [0, 2];
  const pts = [], flat = [], holes = [];
  rings.forEach((r, k) => { if (k) holes.push(pts.length); r.forEach(p => { pts.push(p); flat.push(p[u], p[v]); }); });
  const idx = earcut(flat, holes.length ? holes : null, 2), out = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = pts[idx[i]], b = pts[idx[i + 1]], c = pts[idx[i + 2]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    out.push(d < 0 ? [a, c, b] : [a, b, c]);
  }
  return out;
}
// 3DBAG (TU Delft and 3DGI, CC BY 4.0): every building of the Netherlands with its LoD 2.2 roof shapes, from the BAG
// footprints and the AHN lidar. Its API answers CityJSON features by RD New box, 50 buildings a page, CORS open.
// bagParse turns one page into buildings in local metres: { id, outer, holes, ground (NAP), top (NAP), roof, year,
// tris: [[x, y, dz] × 3] with dz above the ground }.
const BAG = 'https://api.3dbag.nl/collections/pand/items';
function bagParse(j, L) {
  const tr = j.metadata && j.metadata.transform || { scale: [1, 1, 1], translate: [0, 0, 0] }, [sx, sy, sz] = tr.scale, [tx, ty, tz] = tr.translate, out = [];
  (j.features || []).forEach(f => {
    const V = (f.vertices || []).map(([x, y, z]) => { const ll = fromRd(x * sx + tx, y * sy + ty), [lx, ly] = L.xy(ll.lat, ll.lng); return [lx, ly, z * sz + tz]; });
    Object.entries(f.CityObjects || {}).forEach(([id, co]) => {
      if (co.type !== 'Building') return;
      const at = co.attributes || {}, ground = +at.b3_h_maaiveld, top = +at.b3_h_dak_max;
      const fp = (co.geometry || []).find(g => +g.lod === 0 && /Surface/.test(g.type));
      if (!fp || !isFinite(ground) || !isFinite(top)) return;
      const rings = fp.boundaries[0].map(r => r.map(i => [V[i][0], V[i][1]]));
      const sa = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
      const outer = sa(rings[0]) < 0 ? rings[0].slice().reverse() : rings[0];
      const tris = [];
      (co.children || []).forEach(cid => {
        const part = f.CityObjects[cid], g = part && (part.geometry || []).find(g => g.lod === '2.2' && g.type === 'Solid');
        if (!g) return;
        g.boundaries.forEach(shell => shell.forEach(face => { try { faceTris(face.map(r => r.map(i => [V[i][0], V[i][1], V[i][2] - ground]))).forEach(t => tris.push(t)); } catch (e) { /* a broken face */ } }));
      });
      if (!tris.length) return;
      out.push({ id: id.replace(/^NL\.IMBAG\.Pand\./, ''), outer, holes: rings.slice(1), ground, top, roof: at.b3_dak_type || '', year: at.b3_pw_datum || null, tris });
    });
  });
  return out;
}
// All 3DBAG buildings touching the square: the first page says how many there are, the rest are asked six at a time.
async function bag3d(o, half, { max = 4000, onStep = () => {} } = {}) {
  const L = ATUtm.local(o), C = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, y]) => { const ll = L.ll(x, y); return toRd(ll.lat, ll.lng); });
  const bb = [Math.min(...C.map(c => c[0])), Math.min(...C.map(c => c[1])), Math.max(...C.map(c => c[0])), Math.max(...C.map(c => c[1]))].map(v => v.toFixed(1)).join(',');
  const page = async off => (await timed(`${BAG}?bbox=${bb}&limit=100${off ? `&offset=${off}` : ''}`, 30000)).json();   // the server refuses offset=0
  const first = await page(0), objs = first.numberMatched || 0, buildings = bagParse(first, L);
  if (objs / 2 > max) throw Object.assign(new Error('too many'), { why: `3DBAG has ${Math.round(objs / 2).toLocaleString('en-US')} buildings in this square, more than this tool reads at once: choose a smaller square for the roof shapes.` });
  const offs = []; for (let off = 100; off < objs; off += 100) offs.push(off);
  let done = 1, failed = 0;
  for (let i = 0; i < offs.length; i += 6) {
    const got = await Promise.all(offs.slice(i, i + 6).map(off => page(off).catch(() => page(off)).catch(() => { failed++; return null; })));
    got.forEach(j => { if (j) bagParse(j, L).forEach(b => buildings.push(b)); });
    done += got.length; onStep(`${done}/${offs.length + 1} pages`);
  }
  const seen = new Set();
  return { buildings: buildings.filter(b => !seen.has(b.id) && seen.add(b.id)), pages: offs.length + 1, failed,
    credit: '3DBAG by the 3D geoinformation group, TU Delft, and 3DGI (CC BY 4.0), from BAG and AHN', src: '3DBAG LoD 2.2' };
}

// TKGM (Tapu ve Kadastro Genel Müdürlüğü) parcel query: the cadastral parcel at a point, as GeoJSON, CORS open. One
// parcel on request, read live and kept only in this browser (as a parcel file is). It allows only a few queries a day
// from one connection and then answers 403 ("Günlük sorgu limitini aştınız").
const TKGM = (lat, lng) => `https://cbsapi.tkgm.gov.tr/megsiswebapi.v3/api/parsel/${lat.toFixed(6)}/${lng.toFixed(6)}/`;
async function tkgmParcel(lat, lng) {
  let j;
  try { j = await (await timed(TKGM(lat, lng), 20000)).json(); } catch (e) {
    throw Object.assign(e, { why: e.message === '403' ? 'TKGM allows only a few parcel queries a day from one connection, and today\'s are used up. Try tomorrow, or add the parcel as a file (KML from parselsorgu.tkgm.gov.tr).'
      : 'The TKGM parcel service did not answer. Try again, or add the parcel as a file (KML from parselsorgu.tkgm.gov.tr).' });
  }
  const g = j && j.geometry, p = j && j.properties || {};
  if (!g || !/Polygon/.test(g.type)) throw Object.assign(new Error('none'), { why: 'TKGM has no parcel at this point.' });
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates, rings = polys.map(pg => pg[0].map(([x, y]) => [y, x]));
  const name = [p.mahalleAd, p.adaNo && p.parselNo ? `${p.adaNo}/${p.parselNo}` : ''].filter(Boolean).join(' ') || 'TKGM parcel';
  return { name, rings, area: parseFloat(String(p.alan || '').replace(/\./g, '').replace(',', '.')) || null, use: (p.nitelik || '').trim(),
    place: [p.ilceAd, p.ilAd].filter(Boolean).join(', '), ada: p.adaNo || '', parsel: p.parselNo || '', credit: 'Parcel: TKGM parcel query (Tapu ve Kadastro Genel Müdürlüğü)' };
}

const NATIONAL = [
  { id: 'nl-3dbag', country: 'NL', name: '3DBAG (Netherlands)', inside: (lat, lng) => lat > 50.74 && lat < 53.56 && lng > 3.3 && lng < 7.24, buildings3d: bag3d },
  { id: 'tr-tkgm', country: 'TR', name: 'TKGM parcels (Türkiye)', inside: (lat, lng) => lat > 35.8 && lat < 42.15 && lng > 25.65 && lng < 44.83, parcel: tkgmParcel },
];
const national = o => NATIONAL.filter(a => a.inside(o.lat, o.lng));

window.ATOpen = { bathymetry, emodnet, etopo, seaFloor, heritage, aerial, openLicence, national, NATIONAL, toRd, fromRd, faceTris, bagParse, bag3d, tkgmParcel };
})();
