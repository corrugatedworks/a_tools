// a_tools open data for the Terrain Model, all read live in the browser:
// - ATOpen.bathymetry(site, half, n): sea floor on the model's node grid (row 0 south). EMODnet Bathymetry DTM
//   (~115 m, European seas, CC BY 4.0) through its WCS when the browser may read it, else the AWS Terrain Tiles at
//   zoom 10, which carry ETOPO1 bathymetry (~1.8 km; finer zooms set the sea to 0).
// - ATOpen.heritage(site, half): Wikidata items in the square that are listed (P1435) or are castles, mosques,
//   churches, towers and the like, with height (P2048, metres) and floors (P1101) when known.
// - ATOpen.aerial(site, half): the best openly licensed drone or aerial image of OpenAerialMap over the square, as an
//   RGB grid (row 0 north), read from its cloud-optimised GeoTIFF (JPEG tiles).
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
async function heritage(o, half) {
  if (window.ATData) return ATData.heritage(o, half);   // the shared copy (assets/lib/data.js)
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
const OAM = 'https://api.openaerialmap.org/meta';
const openLicence = l => /CC.?BY|CC0|public domain|ODbL/i.test(l || '') && !/NC|ND/.test(l || '');
async function aerial(o, half, { px = 2048, minCover = 0.3 } = {}) {
  const B = box(o, half), j = await ATools.fetchJson(`${OAM}?bbox=${B.w},${B.s},${B.e},${B.n}&limit=100&order_by=acquisition_end&sort=desc`, {}, 15000);
  const area = (B.e - B.w) * (B.n - B.s);
  const cands = (j.results || []).filter(r => openLicence(r.properties && r.properties.license) && r.uuid && r.bbox).map(r => {
    const [w, s, e, n] = r.bbox, ix = Math.max(0, Math.min(e, B.e) - Math.max(w, B.w)) * Math.max(0, Math.min(n, B.n) - Math.max(s, B.s));
    return { r, cover: ix / area, gsd: r.gsd || 1 };
  }).filter(c => c.cover >= minCover && c.gsd <= 2).sort((a, b) => (b.cover > 0.9) - (a.cover > 0.9) || b.cover - a.cover || new Date(b.r.acquisition_end) - new Date(a.r.acquisition_end));
  if (!cands.length) throw Object.assign(new Error('none'), { why: 'OpenAerialMap has no openly licensed image over this square.' });
  const c = cands[0], url = c.r.uuid;
  let img;
  try { img = await ATCog.open(url); } catch (e) { img = await ATCog.open(url.replace(/^https:\/\/oin-hotosm\.s3\.amazonaws\.com\//, 'https://oin-hotosm-temp.s3.us-east-1.amazonaws.com/')); }
  const epsg = img.epsg || 4326;
  const toImg = epsg === 4326 ? (lat, lng) => [lng, lat] : epsg === 3857 ? (lat, lng) => [lng * 20037508.34 / 180, Math.log(Math.tan((90 + lat) * rad / 2)) * 6378137]
    : (epsg >= 32601 && epsg <= 32760) ? (lat, lng) => { const u = ATUtm.toUtm(lat, lng, epsg % 100, epsg > 32700); return [u.e, u.n]; } : null;
  if (!toImg) throw Object.assign(new Error('crs'), { why: `The OpenAerialMap image is in EPSG:${epsg}, which this tool does not read.` });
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
  if (got < n * n * 0.05) throw Object.assign(new Error('empty'), { why: 'The OpenAerialMap image did not cover the square.' });
  const p = c.r;
  return { n, step, half, rgb, cover: got / (n * n), title: p.title || '', provider: p.provider || '', date: (p.acquisition_end || '').slice(0, 10), license: p.properties.license, gsd: p.gsd, url: p.uuid,
    credit: `${p.title || 'Aerial image'} by ${p.provider || 'unknown'}, ${(p.acquisition_end || '').slice(0, 10)}, ${p.properties.license}, via OpenAerialMap` };
}

window.ATOpen = { bathymetry, emodnet, etopo, seaFloor, heritage, aerial, openLicence };
})();
