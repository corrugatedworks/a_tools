// a_tools shared data layer.
// ATData.overture(query) → Overpass-style JSON built from Overture Maps for the area of an Overpass query, used by
//   ATools.overpass when every Overpass server fails (buildings, roads, water, land use and places, as OSM tags).
// ATData.mergeBuildings(json, query) → the same JSON plus the Overture buildings OpenStreetMap does not have.
// ATData.heritage(site, R) → listed and historic buildings from Wikidata (with height and floors when known).
// ATData.context(site, R) → { ghsl, heritage } for ATFabric.masses: one height rule for every tool.
// Needs ATUtm, ATPmtiles and ATOverture (loaded on first use from the same folder).
(function () {
const rad = Math.PI / 180;
const here = (document.currentScript && document.currentScript.src) || '';
const libBase = here ? here.replace(/[^/]*$/, '') : '../../assets/lib/';
const loaded = {};
function need(name, global) {
  if (window[global]) return Promise.resolve();
  if (!loaded[name]) loaded[name] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = libBase + name + '.js'; s.onload = res; s.onerror = () => { loaded[name] = null; rej(new Error(name + '.js')); };
    document.head.appendChild(s);
  });
  return loaded[name];
}
async function deps() { await need('utm', 'ATUtm'); await need('pmtiles', 'ATPmtiles'); await need('overture', 'ATOverture'); }

// The area of an Overpass query: a [bbox:s,w,n,e] setting, an (s,w,n,e) filter or (around:r,lat,lng).
function areaOf(q) {
  let m = /\[bbox:\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/.exec(q) || /\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(q);
  if (m) {
    const [s, w, n, e] = m.slice(1, 5).map(Number), o = { lat: (s + n) / 2, lng: (w + e) / 2 };
    return { o, half: Math.max((n - s) * 110540, (e - w) * 111320 * Math.cos(o.lat * rad)) / 2 };
  }
  let r = 0, o = null;
  for (const a of q.matchAll(/around:\s*([\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)/g)) { r = Math.max(r, +a[1]); o = { lat: +a[2], lng: +a[3] }; }
  return o ? { o, half: r } : null;
}
// Overture themes a query asks for, from the OSM keys in it.
function themesOf(q) {
  const t = [];
  if (/"building"/.test(q)) t.push('buildings');
  if (/"highway"|"railway"|"public_transport"/.test(q)) t.push('transportation');
  if (/"natural"|"water"|"waterway"|"landuse"|"leisure"|"coastline"/.test(q)) t.push('base');
  if (/"amenity"|"shop"|"tourism"|"historic"|"healthcare"|"office"|"craft"/.test(q)) t.push('places');
  return t.length ? t : ['buildings'];
}
// Overture's sea polygons as OSM water relations.
const seaEls = (sea, id0) => sea.map((pg, k) => ({ type: 'relation', id: id0 + k, tags: { natural: 'water', water: 'sea', type: 'multipolygon' },
  members: [pg.outer, ...pg.holes].map((r, i) => ({ type: 'way', role: i ? 'inner' : 'outer', geometry: r.map(([lon, lat]) => ({ lat, lon })) })) }));

async function overture(q, { themes = null } = {}) {
  const a = areaOf(q); if (!a) throw Object.assign(new Error('no area'), { why: 'The map server did not answer.' });
  await deps();
  const r = await ATOverture.load(a.o, Math.min(a.half, 2500), { themes: themes || themesOf(q), allPlaces: true });
  return { version: 0.6, generator: 'a_tools Overture fallback', osm3s: { copyright: ATOverture.credit, timestamp_osm_base: r.release }, elements: [...r.elements, ...seaEls(r.sea || [], 9e9)], overture: r.release, fallback: true };
}
// OpenStreetMap first; Overture adds the buildings whose middle is not inside an OSM building.
async function mergeBuildings(j, q) {
  const a = areaOf(q); if (!a || !/"building"/.test(q)) return j;
  await deps();
  let ov; try { ov = await ATOverture.load(a.o, Math.min(a.half, 2500), { themes: ['buildings'] }); } catch (e) { return j; }
  const L = ATUtm.local(a.o), cell = 50, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  const inside = (p, r) => { let c = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++) if ((r[i][1] > p[1]) !== (r[k][1] > p[1]) && p[0] < (r[k][0] - r[i][0]) * (p[1] - r[i][1]) / (r[k][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const rings = e => (e.type === 'way' ? [e.geometry] : (e.members || []).filter(m => m.role !== 'inner').map(m => m.geometry)).filter(g => g && g.length > 3).map(g => g.map(p => L.xy(p.lat, p.lon)));
  j.elements.filter(e => e.tags && e.tags.building).forEach(e => rings(e).forEach(r => {
    const xs = r.map(p => p[0]), ys = r.map(p => p[1]);
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(r); }
  }));
  let added = 0;
  ov.elements.forEach(e => {
    if (!e.tags || !e.tags.building) return;
    const r = rings(e)[0]; if (!r) return;
    const c = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
    if ((grid.get(key(c[0], c[1])) || []).some(rr => inside(c, rr))) return;
    j.elements.push(e); added++;
  });
  j.overtureBuildings = added; j.overture = ov.release;
  return j;
}

// ---------- Wikidata: listed and historic buildings ----------
const WD = 'https://query.wikidata.org/sparql?format=json&query=';
const KINDS = /castle|fortress|fort\b|citadel|tower|mosque|church|cathedral|basilica|chapel|synagogue|monastery|madrasa|türbe|tomb|mausoleum|minaret|bridge|aqueduct|palace|lighthouse|monument|memorial|clock tower|bath|hammam|caravanserai|han\b|inn|theatre|museum|archaeological|ruin|city walls|gate|kiosk/i;
const wdCache = new Map();
async function heritage(o, R) {
  const dLat = R / 110540, dLng = R / (111320 * Math.cos(o.lat * rad)), B = { w: o.lng - dLng, s: o.lat - dLat, e: o.lng + dLng, n: o.lat + dLat };
  const ck = [B.w, B.s, B.e, B.n].map(v => v.toFixed(4)).join(','); if (wdCache.has(ck)) return wdCache.get(ck);
  const q = `SELECT ?item ?itemLabel ?coord ?heritage ?h ?floors (GROUP_CONCAT(DISTINCT ?instL; separator="|") AS ?kinds) WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?coord. bd:serviceParam wikibase:cornerSouthWest "Point(${B.w} ${B.s})"^^geo:wktLiteral. bd:serviceParam wikibase:cornerNorthEast "Point(${B.e} ${B.n})"^^geo:wktLiteral. }
  OPTIONAL { ?item wdt:P1435 ?heritage. }
  OPTIONAL { ?item p:P2048/psv:P2048 [ wikibase:quantityAmount ?h; wikibase:quantityUnit wd:Q11573 ]. }
  OPTIONAL { ?item wdt:P1101 ?floors. }
  OPTIONAL { ?item wdt:P31 ?inst. ?inst rdfs:label ?instL. FILTER(LANG(?instL) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
} GROUP BY ?item ?itemLabel ?coord ?heritage ?h ?floors LIMIT 3000`;
  const p = ATools.fetchJson(WD + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' } }, 25000).then(j => {
    const byId = new Map(), xy = (lat, lng) => [(lng - o.lng) * 111320 * Math.cos(o.lat * rad), (lat - o.lat) * 110540];
    (j.results && j.results.bindings || []).forEach(b => {
      const id = b.item.value.split('/').pop(), m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.coord.value); if (!m) return;
      const kinds = (b.kinds && b.kinds.value) || '', listed = !!b.heritage;
      if (!listed && !KINDS.test(kinds)) return;
      const name = b.itemLabel ? b.itemLabel.value : id; if (/^Q\d+$/.test(name)) return;
      const [x, y] = xy(+m[2], +m[1]); if (Math.abs(x) > R || Math.abs(y) > R) return;
      const prev = byId.get(id) || { id, name, x, y, lat: +m[2], lng: +m[1], kinds, listed, height: null, floors: null };
      if (b.h && +b.h.value > 0 && +b.h.value < 300) prev.height = Math.max(prev.height || 0, +b.h.value);
      if (b.floors && +b.floors.value > 0) prev.floors = +b.floors.value;
      prev.listed = prev.listed || listed; byId.set(id, prev);
    });
    return [...byId.values()].map(v => ({ ...v, kind: (v.kinds.split('|').find(k => KINDS.test(k)) || v.kinds.split('|')[0] || (v.listed ? 'listed building' : '')).toLowerCase() }));
  });
  wdCache.set(ck, p); p.catch(() => wdCache.delete(ck));
  return p;
}
// What ATFabric.masses needs for heights beyond OSM: GHSL (built height from satellite data) and Wikidata landmarks.
// Either part may be missing; heights then fall back as before.
async function context(o, R, { ghsl = true, wikidata = true } = {}) {
  const [g, h] = await Promise.allSettled([ghsl && window.ATGhsl ? ATGhsl.load(o, R) : null, wikidata ? heritage(o, R) : null]);
  const G = g.status === 'fulfilled' && g.value && g.value.cells ? g.value : null;
  return { ghsl: G, heritage: h.status === 'fulfilled' && h.value ? h.value : [], site: o };
}

window.ATData = { overture, mergeBuildings, heritage, context, areaOf, themesOf };
})();
