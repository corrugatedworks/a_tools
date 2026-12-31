// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools files from the user, read in the browser (nothing is uploaded):
// - ATImport.boundary(file, site) → { name, rings: [[[lat, lng]]] } from KML, KMZ, GeoJSON or DXF. DXF coordinates
//   are read as degrees (when they look like longitude and latitude), as UTM in the site's zone (when they are
//   large), else as metres from the site.
// - ATImport.buildings(file, site, { crs }) → { name, items: [{ rings: [outer, ...holes] of [lat, lng], height, levels, label }], crs }
//   from GeoJSON, KML, KMZ or DXF: your own building outlines. The coordinates are lat/lng, or projected (UTM) when the
//   file says so; crs says what was used and whether it is a guess ({ mode, text, assumed }).
// - ATImport.underlay(file) → { canvas, w, h, name } from an image or the first page of a PDF (pdf.js, loaded on
//   first use from jsDelivr, checked by its SHA-384).
// Needs ATUtm and ATGis.
(function () {
const dec = new TextDecoder();
async function text(file) { return dec.decode(await file.arrayBuffer()); }

// ---------- Boundaries ----------
function fromGeoJson(j) {
  const rings = [], take = g => {
    if (!g) return;
    if (g.type === 'Polygon') g.coordinates.slice(0, 1).forEach(r => rings.push(r));
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(pg => rings.push(pg[0]));
    else if (g.type === 'LineString') rings.push(g.coordinates);
    else if (g.type === 'MultiLineString') g.coordinates.forEach(l => rings.push(l));
    else if (g.type === 'GeometryCollection') g.geometries.forEach(take);
  };
  (j.type === 'FeatureCollection' ? j.features.map(f => f.geometry) : j.type === 'Feature' ? [j.geometry] : [j]).forEach(take);
  return rings.map(r => r.map(c => [c[1], c[0]]));
}
function fromKml(x) {
  // Outer boundaries and lines; inner boundaries (holes) are left out.
  const doc = x.replace(/<innerBoundaryIs>[\s\S]*?<\/innerBoundaryIs>/g, ''), rings = [];
  for (const m of doc.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/g)) {
    const r = m[1].trim().split(/\s+/).map(t => t.split(',').map(Number)).filter(c => c.length >= 2 && isFinite(c[0]) && isFinite(c[1])).map(c => [c[1], c[0]]);
    if (r.length >= 2) rings.push(r);
  }
  return rings;
}
function fromDxf(x, site) {
  const L = x.split(/\r?\n/).map(s => s.trim()), rings = [];
  let cur = null, mode = '';
  const end = () => { if (cur && cur.length >= 2) rings.push(cur); cur = null; };
  for (let i = 0; i + 1 < L.length; i += 2) {
    const code = L[i], v = L[i + 1];
    if (code === '0') {
      if (v === 'LWPOLYLINE') { end(); cur = []; mode = 'lw'; continue; }
      if (v === 'POLYLINE') { end(); cur = []; mode = 'pl'; continue; }
      if (v === 'VERTEX' && mode === 'pl') { cur.push([NaN, NaN]); continue; }
      if (v === 'SEQEND') { end(); mode = ''; continue; }
      if (mode === 'lw') { end(); mode = ''; }
      continue;
    }
    if (!cur) continue;
    if (mode === 'lw' && code === '10') cur.push([+v, NaN]);
    else if (mode === 'lw' && code === '20' && cur.length) cur[cur.length - 1][1] = +v;
    else if (mode === 'pl' && cur.length && code === '10') cur[cur.length - 1][0] = +v;
    else if (mode === 'pl' && cur.length && code === '20') cur[cur.length - 1][1] = +v;
  }
  end();
  const pts = rings.map(r => r.filter(p => isFinite(p[0]) && isFinite(p[1]))).filter(r => r.length >= 2);
  if (!pts.length) return [];
  const all = pts.flat(), big = all.some(p => Math.abs(p[0]) > 1e5 || Math.abs(p[1]) > 1e5), deg = all.every(p => Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) && Math.max(...all.map(p => p[0])) - Math.min(...all.map(p => p[0])) < 1;
  const Lc = ATUtm.local(site), z = ATUtm.toUtm(site.lat, site.lng);
  return pts.map(r => r.map(([X, Y]) => {
    if (deg) return [Y, X];
    if (big) { const g = ATUtm.fromUtm(X, Y, z.zone, z.south); return [g.lat, g.lng]; }
    const g = Lc.ll(X, Y); return [g.lat, g.lng];
  }));
}
async function boundary(file, site) {
  const name = file.name, ext = name.toLowerCase().split('.').pop();
  let rings;
  if (ext === 'kmz') { const files = await ATGis.unzip(await file.arrayBuffer()), k = files.find(f => /\.kml$/i.test(f.name)); if (!k) throw Object.assign(new Error('kmz'), { why: 'The .kmz has no .kml inside.' }); rings = fromKml(dec.decode(k.data)); }
  else if (ext === 'kml') rings = fromKml(await text(file));
  else if (ext === 'dxf') rings = fromDxf(await text(file), site);
  else rings = fromGeoJson(JSON.parse(await text(file)));
  rings = rings.filter(r => r.length >= 3 || (r.length === 2));
  if (!rings.length) throw Object.assign(new Error('empty'), { why: 'No outline was found in the file (polygons, lines or polylines).' });
  return { name, rings };
}

// ---------- Building footprints (your own file) ----------
// Height and levels from the properties of a feature: height / building:height (metres, "12", "12 m", "12,5"), and
// building:levels / levels / floors / storeys.
const numOf = v => { if (v == null) return null; const n = parseFloat(String(v).replace(',', '.').replace(/[^\d.\-]/g, '')); return isFinite(n) && n > 0 ? n : null; };
function heightOf(props) {
  const p = {}; Object.keys(props || {}).forEach(k => { p[k.toLowerCase().trim()] = props[k]; });
  const first = ks => { for (const k of ks) { const n = numOf(p[k]); if (n != null) return n; } return null; };
  return { height: first(['height', 'building:height', 'h', 'height_m']), levels: first(['building:levels', 'levels', 'floors', 'storeys', 'stories', 'floor_count', 'num_floors']), label: String(p.name || p['addr:housename'] || p.label || '').trim() };
}
// A coordinate reference system named in a GeoJSON "crs" member or a .prj-like string: UTM zones only.
function utmOf(name) {
  const s = String(name || ''), m = s.match(/EPSG(?:::|:)(\d{4,5})/i) || s.match(/CRS84|WGS ?84/i);
  if (!m) return null;
  if (/CRS84|WGS ?84/i.test(m[0])) return { wgs84: true };
  const c = +m[1];
  if (c === 4326) return { wgs84: true };
  if (c >= 32601 && c <= 32660) return { zone: c - 32600, south: false, code: c };
  if (c >= 32701 && c <= 32760) return { zone: c - 32700, south: true, code: c };
  if (c >= 25828 && c <= 25838) return { zone: c - 25800, south: false, code: c };
  return { unknown: c };
}
// Points as the file gives them ([x, y]) to [lat, lng]. mode: 'auto' (lat/lng when the numbers are small, else UTM in the
// zone of the site), 'wgs84', 'utm' (the zone of the site, or declared.zone), 'local' (metres from the site centre).
// scale turns drawing units into metres (DXF). → { rings, crs }
function place(rings, site, { mode = 'auto', declared = null, scale = 1 } = {}) {
  const all = rings.flat(), small = all.length && all.every(p => Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
  const sz = ATUtm.toUtm(site.lat, site.lng), Lc = ATUtm.local(site);
  let use = mode, assumed = false, zone = sz.zone, south = sz.south, why = '';
  if (declared && declared.wgs84) use = 'wgs84';
  else if (declared && declared.zone) { use = 'utm'; zone = declared.zone; south = declared.south; why = `The file says EPSG:${declared.code}, UTM zone ${zone}${south ? 'S' : 'N'}. `; }
  else if (declared && declared.unknown) { if (mode === 'auto') throw Object.assign(new Error('crs'), { why: `The file says it uses EPSG:${declared.unknown}, which this tool cannot read yet. Choose the coordinates below (UTM zone of the site, or metres from the site centre) and add the file again.` }); }
  else if (mode === 'auto') { use = small ? 'wgs84' : 'utm'; assumed = !small; }
  const name = use === 'wgs84' ? 'WGS 84 longitude and latitude' : use === 'utm' ? `UTM zone ${zone}${south ? 'S' : 'N'}` : 'metres from the site centre';
  const text = `${why}Coordinates read as ${name}${assumed ? ' (the file does not say; this is a guess, so check that the outlines sit on the right streets)' : ''}${scale !== 1 ? `, drawing units of ${scale} m` : ''}.`;
  const f = ([x, y]) => {
    if (use === 'wgs84') return [y, x];
    if (use === 'utm') { const g = ATUtm.fromUtm(x * scale, y * scale, zone, south); return [g.lat, g.lng]; }
    const g = Lc.ll(x * scale, y * scale); return [g.lat, g.lng];
  };
  return { rings: rings.map(r => r.map(f)), crs: { mode: use, text, assumed } };
}
function geoJsonBuildings(j) {
  const out = [], take = (g, props) => {
    if (!g) return;
    if (g.type === 'Polygon') out.push({ rings: g.coordinates, props });
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(pg => out.push({ rings: pg, props }));
    else if (g.type === 'GeometryCollection') g.geometries.forEach(x => take(x, props));
  };
  if (j.type === 'FeatureCollection') j.features.forEach(f => take(f.geometry, f.properties || {})); else if (j.type === 'Feature') take(j.geometry, j.properties || {}); else take(j, {});
  return out;
}
function kmlBuildings(x) {
  const out = [], ring = c => c.trim().split(/\s+/).map(t => t.split(',').map(Number)).filter(q => q.length >= 2 && isFinite(q[0]) && isFinite(q[1])).map(q => [q[0], q[1]]);
  for (const pm of x.matchAll(/<Placemark[\s\S]*?<\/Placemark>/g)) {
    const props = {}, name = pm[0].match(/<name>([\s\S]*?)<\/name>/); if (name) props.name = name[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    for (const m of pm[0].matchAll(/<SimpleData\s+name="([^"]+)">([\s\S]*?)<\/SimpleData>/g)) props[m[1]] = m[2].trim();
    for (const m of pm[0].matchAll(/<Data\s+name="([^"]+)">\s*<value>([\s\S]*?)<\/value>/g)) props[m[1]] = m[2].trim();
    for (const pg of pm[0].matchAll(/<Polygon>[\s\S]*?<\/Polygon>/g)) {
      const outer = pg[0].match(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/), rs = outer ? [ring(outer[1])] : [];
      for (const h of pg[0].matchAll(/<innerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g)) rs.push(ring(h[1]));
      if (rs.length) out.push({ rings: rs, props });
    }
  }
  return out;
}
// Closed polylines of a DXF (LWPOLYLINE, or POLYLINE with its VERTEX lines): the closed flag (70, bit 1) or a last point equal to the first. A
// thickness (39) is read as the height. unit: metres per drawing unit from $INSUNITS (1 inch, 2 foot, 4 mm, 5 cm, 6 m), else 1.
function dxfBuildings(x) {
  const L = x.split(/\r?\n/).map(s => s.trim()), out = [], UN = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 14: 0.1 };
  let cur = null, unit = 1;
  const end = () => { if (cur) { const pts = cur.pts.filter(p => isFinite(p[0]) && isFinite(p[1])), same = pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    if (pts.length >= 3 && (cur.closed || same)) out.push({ rings: [same ? pts.slice(0, -1) : pts], props: cur.h ? { height: cur.h } : {} }); } cur = null; };
  for (let i = 0; i + 1 < L.length; i += 2) {
    const code = L[i], v = L[i + 1];
    if (code === '9' && v === '$INSUNITS' && L[i + 2] === '70') { unit = UN[+L[i + 3]] || 1; continue; }
    if (code === '0') {
      if (v === 'LWPOLYLINE') { end(); cur = { pts: [], closed: false, h: 0, kind: 'lw' }; continue; }
      if (v === 'POLYLINE') { end(); cur = { pts: [], closed: false, h: 0, kind: 'pl' }; continue; }
      if (v === 'VERTEX' && cur && cur.kind === 'pl') { cur.pts.push([NaN, NaN]); cur.vx = true; continue; }
      if (v === 'SEQEND') { end(); continue; }
      if (cur && cur.kind === 'lw') end(); continue;
    }
    if (!cur) continue;
    if (code === '70' && !cur.vx) cur.closed = (+v & 1) === 1;
    else if (code === '39' && !cur.vx) cur.h = +v > 0 ? +v : 0;
    else if (cur.kind === 'lw' && code === '10') cur.pts.push([+v, NaN]);
    else if (cur.kind === 'lw' && code === '20' && cur.pts.length) cur.pts[cur.pts.length - 1][1] = +v;
    else if (cur.kind === 'pl' && cur.vx && code === '10') cur.pts[cur.pts.length - 1][0] = +v;
    else if (cur.kind === 'pl' && cur.vx && code === '20') cur.pts[cur.pts.length - 1][1] = +v;
  }
  end(); out.unit = unit; return out;
}
async function buildings(file, site, { crs = 'auto' } = {}) {
  const name = file.name, ext = name.toLowerCase().split('.').pop();
  let feats, declared = null, scale = 1, kml = false;
  if (ext === 'kmz') { const files = await ATGis.unzip(await file.arrayBuffer()), k = files.find(f => /\.kml$/i.test(f.name)); if (!k) throw Object.assign(new Error('kmz'), { why: 'The .kmz has no .kml inside.' }); feats = kmlBuildings(dec.decode(k.data)); kml = true; }
  else if (ext === 'kml') { feats = kmlBuildings(await text(file)); kml = true; }
  else if (ext === 'dxf') { feats = dxfBuildings(await text(file)); scale = feats.unit || 1; }
  else if (ext === 'zip' || ext === 'shp') throw Object.assign(new Error('shp'), { why: 'Shapefiles cannot be read yet. Save the layer as GeoJSON (or KML) and add that.' });
  else { const j = JSON.parse(await text(file)); declared = j.crs && j.crs.properties ? utmOf(j.crs.properties.name) : null; feats = geoJsonBuildings(j); }
  feats = feats.filter(f => f.rings && f.rings[0] && f.rings[0].length >= 3);
  if (!feats.length) throw Object.assign(new Error('empty'), { why: ext === 'dxf' ? 'No closed polylines were found in the file. Each building has to be a closed polyline.' : 'No building outlines were found in the file (it needs polygons).' });
  const flat = feats.flatMap(f => f.rings), P = kml ? place(flat, site, { mode: 'wgs84' }) : place(flat, site, { mode: crs, declared, scale });
  let k = 0;
  const items = feats.map(f => { const rings = f.rings.map(r => P.rings[k++]), h = heightOf(f.props); return { rings, ...h }; });
  return { name, items, crs: P.crs };
}

// ---------- Underlays ----------
// pdf.js (Apache 2.0) from jsDelivr, both files checked against their SHA-384 before use: the module and its worker
// are fetched with fetch()'s integrity check and run from blob: copies, so a changed file on the CDN is refused.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/';
const PDF_SRI = { 'pdf.min.mjs': 'sha384-6MTG6VynDVMfHzijur0VKc9BdrA6HaXHZd+pK6iGWh2acDj3CibR0CRwHizMoy1N',
  'pdf.worker.min.mjs': 'sha384-/+r9qqXFj/8aZJ0d2yiuf6sqAR9T1UyN6NdZoI8cMvzccicdUNx62wDS8JsPedce' };
let pdfP = null;
async function checkedBlob(file) {
  const r = await fetch(PDFJS + file, { integrity: PDF_SRI[file], credentials: 'omit' });
  if (!r.ok) throw new Error(String(r.status));
  return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'text/javascript' }));
}
function pdfjs() {
  if (!pdfP) pdfP = (async () => {
    const [lib, worker] = await Promise.all([checkedBlob('pdf.min.mjs'), checkedBlob('pdf.worker.min.mjs')]);
    const m = await import(lib);
    m.GlobalWorkerOptions.workerSrc = worker;
    return m;
  })().catch(e => { pdfP = null; throw Object.assign(e, { why: 'The PDF reader could not be loaded. Export the plan as PNG or JPG instead.' }); });
  return pdfP;
}
async function underlay(file, { px = 2400 } = {}) {
  const name = file.name;
  if (/\.pdf$/i.test(name)) {
    const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, page = await doc.getPage(1);
    const v0 = page.getViewport({ scale: 1 }), sc = px / Math.max(v0.width, v0.height), v = page.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: v }).promise;
    return { canvas: c, w: c.width, h: c.height, name, pageMm: [v0.width * 25.4 / 72, v0.height * 25.4 / 72] };
  }
  const bmp = await createImageBitmap(file), k = Math.min(1, px / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return { canvas: c, w: c.width, h: c.height, name };
}

window.ATImport = { boundary, buildings, underlay, fromGeoJson, fromKml, fromDxf };
})();
