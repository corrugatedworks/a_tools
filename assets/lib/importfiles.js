// a_tools files from the user, read in the browser (nothing is uploaded):
// - ATImport.boundary(file, site) → { name, rings: [[[lat, lng]]] } from KML, KMZ, GeoJSON or DXF. DXF coordinates
//   are read as degrees (when they look like longitude and latitude), as UTM in the site's zone (when they are
//   large), else as metres from the site.
// - ATImport.underlay(file) → { canvas, w, h, name } from an image or the first page of a PDF (pdf.js, loaded on
//   first use from cdnjs).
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

// ---------- Underlays ----------
// isEvalSupported: false below keeps a crafted PDF from running script through its fonts (CVE-2024-4367 in pdf.js 3.x).
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfP = null;
function pdfjs() {
  if (!pdfP) pdfP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js'; s.crossOrigin = 'anonymous';
    s.integrity = 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e';   // the exact 3.11.174 file
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; res(window.pdfjsLib); };
    s.onerror = () => { pdfP = null; rej(Object.assign(new Error('pdf.js'), { why: 'The PDF reader could not be loaded. Export the plan as PNG or JPG instead.' })); };
    document.head.appendChild(s);
  });
  return pdfP;
}
async function underlay(file, { px = 2400 } = {}) {
  const name = file.name;
  if (/\.pdf$/i.test(name)) {
    const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, page = await doc.getPage(1);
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

window.ATImport = { boundary, underlay, fromGeoJson, fromKml, fromDxf };
})();
