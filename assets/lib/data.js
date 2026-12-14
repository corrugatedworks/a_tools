// a_tools shared data layer.
// ATData.openfreemap(query) → Overpass-style JSON for the area of an Overpass query from the OpenFreeMap vector
//   tiles (OpenStreetMap, OpenMapTiles schema, rebuilt every week; buildings with heights, roads, water, land cover,
//   parks and points of interest). ATools.overpass uses it when every Overpass server fails.
// ATData.overture(query) → the same from Overture Maps, the next fallback.
// ATData.mergeBuildings(json, query) → the same JSON plus the Overture buildings OpenStreetMap does not have.
// ATData.heritage(site, R) → listed and historic buildings from Wikidata (with height and floors when known).
// ATData.context(site, R) → { ghsl, heritage } for ATFabric.masses: one height rule for every tool.
// Needs ATUtm, ATPmtiles and ATOverture (loaded on first use from the same folder).
(function () {
const rad = Math.PI / 180;
const here = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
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
    return { o, half: Math.max((n - s) * ATUtm.mpd(o.lat)[1], (e - w) * ATUtm.mpd(o.lat)[0]) / 2 };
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
// ---------- OpenFreeMap (OpenMapTiles schema) → OSM tags ----------
const OFM = 'https://tiles.openfreemap.org/planet';
let ofmTiles = null;
const HW = { motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', minor: 'residential', service: 'service', track: 'track', raceway: null, busway: 'busway' };
const PATH = /^(footway|path|cycleway|steps|pedestrian|bridleway|living_street)$/;
const AMENITY = /^(cafe|restaurant|fast_food|bar|pub|school|kindergarten|childcare|college|university|pharmacy|hospital|clinic|doctors|dentist|library|theatre|cinema|place_of_worship|townhall|police|fire_station|post_office|bank|marketplace|bus_station|ferry_terminal|community_centre|arts_centre)$/;
const SHOP = /^(supermarket|convenience|bakery|greengrocer|butcher|clothes|mall|department_store|deli|florist|books|hardware|shoes)$/;
function ofmTags(layer, p, type) {
  const name = p['name:latin'] || p.name || '';
  if (layer === 'building') {
    const t = { building: 'yes' };
    if (p.render_height > 0 && p.render_height !== 5) t.height = String(p.render_height);   // 5 m is the schema's default for unknown
    if (p.render_min_height > 0) t.min_height = String(p.render_min_height);
    return t;
  }
  if (layer === 'transportation' && type === 2) {
    const t = {};
    if (p.class === 'rail' || p.class === 'transit') t.railway = p.subclass || 'rail';
    else if (p.class === 'path') t.highway = PATH.test(p.subclass || '') ? p.subclass : 'footway';
    else if (HW[p.class]) t.highway = HW[p.class];
    else return null;
    if (p.brunnel === 'bridge') t.bridge = 'yes'; if (p.brunnel === 'tunnel') t.tunnel = 'yes';
    return t;
  }
  if (layer === 'water' && type === 3) return /^(ocean|sea)$/.test(p.class) ? { natural: 'water', water: 'sea' } : p.class === 'river' ? { waterway: 'riverbank', natural: 'water' } : { natural: 'water', name };
  if (layer === 'waterway' && type === 2) return /^(river|stream|canal|drain|ditch)$/.test(p.class) ? { waterway: p.class, name } : null;
  if (layer === 'landcover' && type === 3) return { wood: { natural: 'wood' }, forest: { landuse: 'forest' }, grass: { landuse: 'grass' }, farmland: { landuse: 'farmland' }, wetland: { natural: 'wetland' }, sand: { natural: 'sand' }, rock: { natural: 'bare_rock' } }[p.class] || null;
  if (layer === 'landuse' && type === 3) return /^(residential|commercial|industrial|retail|cemetery|railway|school|hospital|stadium|pitch|playground|military|quarry)$/.test(p.class) ? (p.class === 'pitch' || p.class === 'playground' ? { leisure: p.class } : { landuse: p.class }) : null;
  if (layer === 'park' && type === 3) return { leisure: p.class === 'nature_reserve' ? 'nature_reserve' : 'park', name };
  if (layer === 'poi' && type === 1) {
    const sc = p.subclass || p.class || '', t = { name };
    if (AMENITY.test(sc)) t.amenity = sc; else if (SHOP.test(sc) || p.class === 'shop' || p.class === 'grocery') t.shop = SHOP.test(sc) ? sc : 'yes';
    else if (sc === 'bus_stop') t.highway = 'bus_stop'; else if (/^(station|halt|tram_stop|subway)$/.test(sc)) t.railway = sc === 'subway' ? 'station' : sc;
    else if (/^(park|playground|garden|pitch|sports_centre)$/.test(sc)) t.leisure = sc; else if (/^(museum|gallery|hotel|attraction|viewpoint)$/.test(sc)) t.tourism = sc;
    else if (/^(monument|memorial|castle|ruins)$/.test(sc)) t.historic = sc; else if (!name) return null;
    return t;
  }
  return null;
}
async function openfreemap(q) {
  const a = areaOf(q); if (!a) throw Object.assign(new Error('no area'), { why: 'The map server did not answer.' });
  await need('utm', 'ATUtm'); await need('pmtiles', 'ATPmtiles'); await need('overture', 'ATOverture');
  if (!ofmTiles) ofmTiles = ATools.fetchJson(OFM, {}, 15000).then(j => j.tiles[0]).catch(e => { ofmTiles = null; throw e; });
  const tpl = await ofmTiles, L = ATUtm.local(a.o), h = Math.min(a.half, 2500) + 30, sw = L.ll(-h, -h), ne = L.ll(h, h);
  const tiles = ATPmtiles.cover(sw.lng, sw.lat, ne.lng, ne.lat, 14);
  if (tiles.length > 64) throw Object.assign(new Error('too many tiles'), { why: 'The area is too big for the map tiles.' });
  const want = themesOf(q), layersOf = { buildings: ['building'], transportation: ['transportation'], base: ['water', 'waterway', 'landcover', 'landuse', 'park'], places: ['poi'] };
  const names = new Set(want.flatMap(t => layersOf[t] || []));
  const elements = []; let id = 1, got = 0;
  const G = r => r.map(([lon, lat]) => ({ lat, lon }));
  await Promise.all(tiles.map(async ([z, x, y]) => {
    let bytes;
    try { const r = await fetch(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok) return; bytes = new Uint8Array(await r.arrayBuffer()); } catch (e) { return; }
    got++;
    const layers = ATPmtiles.decode(bytes, z, x, y), b = ATPmtiles.bounds(z, x, y);
    names.forEach(ln => (layers[ln] || []).forEach(f => {
      if (ln === 'building' && f.props.hide_3d) return;   // an outline whose parts are drawn instead
      const t = ofmTags(ln, f.props, f.type); if (!t) return;
      if (f.type === 1) f.geom.forEach(([lon, lat]) => { if (lon >= b.west && lon < b.east && lat > b.south && lat <= b.north) elements.push({ type: 'node', id: id++, lat, lon, tags: t }); });
      else if (f.type === 2) f.geom.forEach(l => ATOverture.clipLine(l, b).forEach(pc => elements.push({ type: 'way', id: id++, tags: t, geometry: G(pc) })));
      else f.geom.forEach(rings => {
        const rs = rings.map(r => ATOverture.clipRing(r, b)).filter(r => r.length >= 4); if (!rs.length || rs[0].length < 4) return;
        if (rs.length === 1) elements.push({ type: 'way', id: id++, tags: t, geometry: G(rs[0]) });
        else elements.push({ type: 'relation', id: id++, tags: { ...t, type: 'multipolygon' }, members: rs.map((r, i) => ({ type: 'way', role: i ? 'inner' : 'outer', geometry: G(r) })) });
      });
    }));
  }));
  if (!got) throw Object.assign(new Error('no tiles'), { why: 'The map tiles could not be loaded.' });
  // Like Overpass: only what touches the queried area (tiles reach well beyond it).
  const S = L.ll(-a.half, -a.half), N = L.ll(a.half, a.half), inBox = (lat, lon) => lat >= S.lat && lat <= N.lat && lon >= S.lng && lon <= N.lng;
  const touches = e => e.type === 'node' ? inBox(e.lat, e.lon) : (e.geometry || (e.members || []).flatMap(m => m.geometry || [])).some(g => inBox(g.lat, g.lon));
  elements.splice(0, elements.length, ...elements.filter(touches));
  return { version: 0.6, generator: 'a_tools OpenFreeMap fallback', osm3s: { copyright: '© OpenStreetMap contributors (ODbL) via OpenFreeMap', timestamp_osm_base: (tpl.match(/planet\/(\d{8})/) || [])[1] || '' }, elements, fallback: 'openfreemap' };
}

// Overture's sea polygons as OSM water relations.
const seaEls = (sea, id0) => sea.map((pg, k) => ({ type: 'relation', id: id0 + k, tags: { natural: 'water', water: 'sea', type: 'multipolygon' },
  members: [pg.outer, ...pg.holes].map((r, i) => ({ type: 'way', role: i ? 'inner' : 'outer', geometry: r.map(([lon, lat]) => ({ lat, lon })) })) }));

async function overture(q, { themes = null } = {}) {
  const a = areaOf(q); if (!a) throw Object.assign(new Error('no area'), { why: 'The map server did not answer.' });
  await deps();
  const r = await ATOverture.load(a.o, Math.min(a.half, 2500), { themes: themes || themesOf(q), allPlaces: true });
  // Like Overpass: only what touches the queried area (the tiles reach well beyond it).
  const L = ATUtm.local(a.o), S = L.ll(-a.half, -a.half), N = L.ll(a.half, a.half), inBox = (lat, lon) => lat >= S.lat && lat <= N.lat && lon >= S.lng && lon <= N.lng;
  r.elements = r.elements.filter(e => e.type === 'node' ? inBox(e.lat, e.lon) : (e.geometry || (e.members || []).flatMap(m => m.geometry || [])).some(g => inBox(g.lat, g.lon)));
  return { version: 0.6, generator: 'a_tools Overture fallback', osm3s: { copyright: ATOverture.credit, timestamp_osm_base: r.release }, elements: [...r.elements, ...seaEls(r.sea || [], 9e9)], overture: r.release, fallback: 'overture' };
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
    if (Math.abs(c[0]) > a.half || Math.abs(c[1]) > a.half) return;   // Overture returns whole tiles: keep to the queried area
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
  const dLat = R / ATUtm.mpd(o.lat)[1], dLng = R / ATUtm.mpd(o.lat)[0], B = { w: o.lng - dLng, s: o.lat - dLat, e: o.lng + dLng, n: o.lat + dLat };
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
    const byId = new Map(), xy = (lat, lng) => [(lng - o.lng) * ATUtm.mpd(o.lat)[0], (lat - o.lat) * ATUtm.mpd(o.lat)[1]];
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
// What ATFabric.masses needs for heights beyond OSM: GHSL (90 m built height and the 10 m height and use classes, from
// satellite data, ATGhsl.built) and Wikidata landmarks. Any part may be missing; heights then fall back as before.
async function context(o, R, { ghsl = true, wikidata = true } = {}) {
  const [g, h] = await Promise.allSettled([ghsl && window.ATGhsl ? ATGhsl.built(o, R) : null, wikidata ? heritage(o, R) : null]);
  const G = g.status === 'fulfilled' && g.value ? g.value : null;
  return { ghsl: G, heritage: h.status === 'fulfilled' && h.value ? h.value : [], site: o };
}

// When Overpass fails: OpenFreeMap, then Overture.
async function fallback(q) { try { return await openfreemap(q); } catch (e) { return overture(q); } }

window.ATData = { fallback, openfreemap, ofmTags, overture, mergeBuildings, heritage, context, areaOf, themesOf };
})();
