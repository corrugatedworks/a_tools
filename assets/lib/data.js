// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools shared data layer.
// ATData.openfreemap(query) → Overpass-style JSON for the area of an Overpass query from the OpenFreeMap vector
//   tiles (OpenStreetMap, OpenMapTiles schema, rebuilt every week; buildings with heights, roads, water, land cover,
//   parks and points of interest). ATools.overpass uses it when every Overpass server fails.
// ATData.overture(query) → the same from Overture Maps, the next fallback.
// ATData.mergeBuildings(json, query) → the same JSON plus the Overture buildings OpenStreetMap does not have.
// ATData.heritage(site, R, { ids, at }) → listed and historic buildings from Wikidata (with height and floors when known):
//   the items named in the map data (ATData.wikidataIds(elements), entity API) and the SPARQL box query as a second source.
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
  const tpl = await ofmTiles, L = ATUtm.local(a.o), h = ATools.clampHalf(a.half, ATools.MAX_DRAWN) + 30, sw = L.ll(-h, -h), ne = L.ll(h, h);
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
  const r = await ATOverture.load(a.o, ATools.clampHalf(a.half, ATools.MAX_DRAWN), { themes: themes || themesOf(q), allPlaces: true });
  // Like Overpass: only what touches the queried area (the tiles reach well beyond it).
  const L = ATUtm.local(a.o), S = L.ll(-a.half, -a.half), N = L.ll(a.half, a.half), inBox = (lat, lon) => lat >= S.lat && lat <= N.lat && lon >= S.lng && lon <= N.lng;
  r.elements = r.elements.filter(e => e.type === 'node' ? inBox(e.lat, e.lon) : (e.geometry || (e.members || []).flatMap(m => m.geometry || [])).some(g => inBox(g.lat, g.lon)));
  return { version: 0.6, generator: 'a_tools Overture fallback', osm3s: { copyright: ATOverture.credit, timestamp_osm_base: r.release }, elements: [...r.elements, ...seaEls(r.sea || [], 9e9)], overture: r.release, fallback: 'overture' };
}
// OpenStreetMap first; Overture adds the buildings whose middle is not inside an OSM building.
async function mergeBuildings(j, q) {
  const a = areaOf(q); if (!a || !/"building"/.test(q)) return j;
  await deps();
  let ov; try { ov = await ATOverture.load(a.o, ATools.clampHalf(a.half, ATools.MAX_DRAWN), { themes: ['buildings'] }); } catch (e) { return j; }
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
// Two sources, merged by item id. The main one reads the items that OpenStreetMap and Overture name in their `wikidata`
// tags through the entity API (fast, answers to any page: height P2048, heritage P1435, label, coordinates). The second is
// the items in the box for landmarks the map has no tag for (the geosearch, else the SPARQL box query; both only list the
// items and their points, the details come from the entity API too): a shorter limit, one retry and a week's cache in localStorage per site. A landmark is { id, name, x, y, lat, lng, kinds, kind, listed,
// height, floors, en, local, wiki } (x, y in metres east and north of the site; en: its English name; local: its name in
// Turkish when it stands in Türkiye, the only other language that is asked for; wiki: [language, title] of its article).
const WD = 'https://query.wikidata.org/sparql?format=json&query=';
const WDGEO = 'https://www.wikidata.org/w/api.php?action=query&list=geosearch&format=json&origin=*&gslimit=500&gscoord=';
const WDAPI = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&languages=';
const KINDS = /castle|fortress|fort\b|citadel|tower|mosque|church|cathedral|basilica|chapel|synagogue|monastery|madrasa|türbe|tomb|mausoleum|minaret|bridge|aqueduct|palace|lighthouse|monument|memorial|clock tower|bath|hammam|caravanserai|han\b|inn|theatre|museum|archaeological|ruin|city walls|gate|kiosk/i;
const DOME = 'Q12493';   // the item "dome"
const WD_TTL = 7 * 24 * 3600 * 1000, WD_TIMEOUT = 12000, WD_MAX_IDS = 400;
const wdCache = new Map();
const kindOf = v => (v.kinds.split('|').find(k => KINDS.test(k)) || v.kinds.split('|')[0] || (v.listed ? 'listed building' : '')).toLowerCase();
// The Wikidata ids in the tags of map elements, with a point for each (for items that have no coordinates of their own).
function wikidataIds(elements) {
  const ids = new Set(), at = {};
  (elements || []).forEach(e => {
    const id = e.tags && e.tags.wikidata; if (!/^Q\d+$/.test(id || '')) return;
    ids.add(id);
    const g = e.type === 'node' ? [{ lat: e.lat, lon: e.lon }] : e.geometry || (e.members || []).flatMap(m => m.geometry || []);
    if (g.length && !at[id]) at[id] = { lat: g.reduce((s, q) => s + q.lat, 0) / g.length, lng: g.reduce((s, q) => s + q.lon, 0) / g.length };
  });
  return { ids: [...ids], at };
}
// One question to Wikidata. When it is busy it says so in a normal answer (200 with { error }: the geosearch does this for
// minutes at a time, "cirrussearch-too-busy-error"), with 429 or by dropping the connection. All of these are asked
// again after a short wait; a server that let us wait to the end is asked only once more, a wrong question never.
const WD_WAIT = [1500, 4000];
const pause = ms => new Promise(r => setTimeout(r, window.ATOOLS_WD_RETRY != null ? window.ATOOLS_WD_RETRY : ms));
async function askWd(url, { ms = WD_TIMEOUT, tries = 3, headers = null, onFail = () => {}, over = () => false } = {}) {
  for (let k = 0, slow = 0; ; k++) {
    try {
      const j = await ATools.fetchJson(url, headers ? { headers } : {}, ms);
      if (j && j.error) throw Object.assign(new Error(j.error.code || 'error'), { why: 'Wikidata is busy.', wrong: !/busy|limit|lag|internal|readonly|timeout|timedout|backend/i.test(j.error.code || '') });
      return j;
    } catch (e) {
      onFail(e); if (e.name === 'AbortError') slow++;
      if (k + 1 >= tries || slow > 1 || e.wrong || /^4(?!08|29)\d\d$/.test(e.message) || over()) throw e;
      await pause(WD_WAIT[k] || 4000); if (over()) throw e;
    }
  }
}
// At most three questions to the entity API at a time.
let wdOpen = 0; const wdQueue = [];
async function inTurn(fn) {
  if (wdOpen >= 3) await new Promise(r => wdQueue.push(r)); else wdOpen++;
  try { return await fn(); } finally { const next = wdQueue.shift(); if (next) next(); else wdOpen--; }
}
// Is this an old bridge of stone or brick, which stands on arches? Asked of its kinds, material and style (English names) and the
// year it was built. An iron or concrete one is not, nor one of a kind that has no arches; with no word on either, no.
const STONE = /stone|brick|masonry|marble|granite|basalt|tuff|travertine/i, NOT_STONE = /iron|steel|concrete|wood|timber/i, OLD_STYLE = /ottoman|roman|gothic|renaissance|baroque|medieval|seljuk|byzantine|mughal|safavid/i;
const oldArches = ({ kinds = '', material = '', style = '', year = null }) => /bridge|viaduct|aqueduct/i.test(kinds) && !/suspension|cantilever|truss|girder|cable|bascule|swing|lift|tubular|beam/i.test(kinds) && !NOT_STONE.test(material)
  && (/stone (arch )?bridge/i.test(kinds) || STONE.test(material) || style.split('|').some(s => OLD_STYLE.test(s) && !/neo|revival/i.test(s)) || (year != null && year < 1800));
// wbgetentities in chunks of 50 ids; { got: { Q…: entity }, lost: true when a chunk did not answer }. An item is asked for
// once, also when the map data and the box search both name it; only the claims used here are kept.
const wbKept = new Map(), CLAIMS = ['P31', 'P625', 'P1435', 'P2048', 'P1101', 'P17', 'P186', 'P149', 'P571', 'P1314', 'P527'];
const slim = e => (e && e.claims ? { id: e.id, labels: e.labels, sitelinks: e.sitelinks, claims: Object.fromEntries(CLAIMS.filter(p => e.claims[p]).map(p => [p, e.claims[p]])) } : e);
async function wbGet(ids, props, langs) {
  const key = id => props + langs + id, fresh = ids.filter(id => !wbKept.has(key(id)));
  for (let i = 0; i < fresh.length; i += 50) {
    const c = fresh.slice(i, i + 50);
    const p = inTurn(() => askWd(`${WDAPI}${langs}&props=${props}&ids=${c.join('|')}`, { ms: 15000 })).then(j => {
      if (!j || !j.entities) throw Object.assign(new Error('no entities'), { why: 'Wikidata answered without data.' });
      return j.entities;
    });
    c.forEach(id => { const one = p.then(es => slim(es[id])); wbKept.set(key(id), one); one.catch(() => wbKept.delete(key(id))); });
  }
  const all = await Promise.allSettled(ids.map(id => wbKept.get(key(id)))), bad = all.filter(r => r.status === 'rejected');
  if (ids.length && bad.length === ids.length) throw bad[0].reason;
  const got = {}; all.forEach((r, i) => { if (r.status === 'fulfilled' && r.value) got[ids[i]] = r.value; });
  return { got, lost: bad.length > 0 };
}
// The names and the article of every item that was read, also of those that are no landmark: { en, local, wiki } by id.
const wdSeen = new Map(), wdInfo = id => wdSeen.get(id) || null, seen = l => l.forEach(({ id, en, local, wiki }) => { if (!wdSeen.has(id)) wdSeen.set(id, { en, local, wiki }); });
// The article to link to: the English one, in Türkiye else the Turkish one, else the only one there is.
function articleOf(e, turkish) {
  const S = e.sitelinks || {}, own = Object.keys(S).filter(k => /^[a-z_]+wiki$/.test(k) && !/^(commons|species|meta|wikidata|sources|mediawiki|incubator)wiki$/.test(k)), k = S.enwiki ? 'enwiki' : turkish && S.trwiki ? 'trwiki' : own.length === 1 ? own[0] : null;
  return k ? [k.slice(0, -4).replace(/_/g, '-'), S[k].title] : null;
}
const claimVals = (e, p) => ((e.claims || {})[p] || []).filter(c => c.rank !== 'deprecated' && c.mainsnak && c.mainsnak.datavalue).map(c => c.mainsnak.datavalue.value);
async function fromEntities(ids, o, R, at = {}) {
  const { got: ents, lost } = await wbGet(ids, 'claims|labels|sitelinks', 'tr|en|mul'), M = ATUtm.mpd(o.lat), inst = new Set();
  Object.values(ents).forEach(e => ['P31', 'P186', 'P149'].forEach(p => claimVals(e, p).forEach(v => v && v.id && inst.add(v.id))));
  // Without the names of the kinds, a castle or a mosque that is not listed cannot be told from a shop: the list is then not whole.
  let labs = {}, noKinds = false; if (inst.size) { try { const r = await wbGet([...inst], 'labels', 'en'); labs = r.got; noKinds = r.lost; } catch (e) { noKinds = true; } }
  const out = []; out.partial = lost || noKinds;
  Object.values(ents).forEach(e => {
    if (!e || !e.id || e.missing !== undefined) return;
    const lab = e.labels || {}, tur = claimVals(e, 'P17').some(v => v && v.id === 'Q43'), en = (lab.en || lab.mul || {}).value || '', local = (tur && lab.tr || {}).value || '', wiki = articleOf(e, tur); wdSeen.set(e.id, { en, local, wiki });
    const c = claimVals(e, 'P625')[0], pt = c && c.latitude != null ? { lat: +c.latitude, lng: +c.longitude } : at[e.id]; if (!pt) return;
    const x = (pt.lng - o.lng) * M[0], y = (pt.lat - o.lat) * M[1], away = Math.abs(x) > R || Math.abs(y) > R;
    const name = local || en; if (!name && !lab.tr) return;   // In Türkiye (Q43) a place goes by its Turkish name here. One with only a Turkish name elsewhere gives its kind and height, and the map gives the name.
    const names = p => claimVals(e, p).map(v => v && v.id && labs[v.id] && labs[v.id].labels && labs[v.id].labels.en && labs[v.id].labels.en.value).filter(Boolean).join('|'), kinds = names('P31'), listed = claimVals(e, 'P1435').length > 0;
    if (!listed && !KINDS.test(kinds)) return;
    const hs = claimVals(e, 'P2048').filter(v => v && /Q11573$/.test(v.unit || '') && +v.amount > 0 && +v.amount < 300).map(v => +v.amount);
    const fl = claimVals(e, 'P1101').map(v => v && +v.amount).filter(v => v > 0);
    const it = { id: e.id, name, x, y, lat: pt.lat, lng: pt.lng, kinds, listed, height: hs.length ? Math.max(...hs) : null, floors: fl.length ? Math.max(...fl) : null, en, local, wiki };
    const yr = claimVals(e, 'P571').map(v => /^([+-]\d+)-/.exec((v && v.time) || '')).filter(Boolean).map(m => +m[1]), sp = claimVals(e, 'P1314').map(v => v && +v.amount).filter(v => v > 0 && v < 200);
    // For the domes of a mosque: its year, its style and how many domes the item counts.
    if (/mosque|bedesten/i.test(kinds)) {
      if (yr.length) it.year = Math.min(...yr); if (names('P149')) it.style = names('P149');
      const dm = ((e.claims || {}).P527 || []).filter(c => c.rank !== 'deprecated' && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value.id === DOME).map(c => ((c.qualifiers || {}).P1114 || []).map(q => q.datavalue && +q.datavalue.value.amount)[0]).find(n => n > 0); if (dm) it.domes = dm;
    }
    if (oldArches({ kinds, material: names('P186'), style: names('P149'), year: yr.length ? Math.min(...yr) : null })) { it.arches = true; if (sp.length) it.spans = sp[0]; }
    if (away && !(it.arches && at[e.id])) return;   // (the middle of a long bridge may lie outside when a part of it is in the model)
    out.push({ ...it, kind: kindOf(it) });
  });
  return out;
}
const boxKey = (o, R) => [o.lng.toFixed(3), o.lat.toFixed(3), Math.round(R)].join(',');
const store = () => { try { return window.localStorage || null; } catch (e) { return null; } };
async function heritageBox(o, R) {
  const dLat = R / ATUtm.mpd(o.lat)[1], dLng = R / ATUtm.mpd(o.lat)[0], B = { w: o.lng - dLng, s: o.lat - dLat, e: o.lng + dLng, n: o.lat + dLat };
  const ck = boxKey(o, R), lk = 'atools.wd5.' + ck, ls = store();
  if (wdCache.has(ck)) return wdCache.get(ck);
  try { const c = ls && JSON.parse(ls.getItem(lk) || 'null'); if (c && Date.now() - c.t < WD_TTL && Array.isArray(c.v)) { seen(c.v); return c.v; } } catch (e) {}
  // The box query asks only for the items and their points: any join in it (heritage status, height, kinds) makes the
  // service take 8 to 40 s or time out (measured at Sinop, 1 km: 1 to 40 s with the joins, 0.3 to 4 s without). Everything
  // else about those items comes from the entity API, which answers in about half a second.
  const q = `SELECT ?item ?coord WHERE { SERVICE wikibase:box { ?item wdt:P625 ?coord. bd:serviceParam wikibase:cornerSouthWest "Point(${B.w} ${B.s})"^^geo:wktLiteral. bd:serviceParam wikibase:cornerNorthEast "Point(${B.e} ${B.n})"^^geo:wktLiteral. } } LIMIT 3000`;
  const p = (async () => {
    // The items in the box: the Wikidata geosearch first (0.4 to 3.5 s in nine of ten tries at Sinop; one try hung). When it has not
    // answered after 4 s or its first try fails, the SPARQL box query (one retry) is asked as well, while the geosearch is
    // tried again, and the first answer is used. A full geosearch (500 items) is topped up from the SPARQL query when that answers.
    const at = {}, ids = [], add = x => { if (/^Q\d+$/.test(x.id) && !at[x.id] && isFinite(x.lat) && isFinite(x.lng)) { at[x.id] = { lat: +x.lat, lng: +x.lng }; ids.push(x.id); } };
    let listed = false, geoFailed; const failedOnce = new Promise(r => { geoFailed = () => r(null); }), over = () => listed;
    const geoSearch = async () => {
      const g = await askWd(`${WDGEO}${encodeURIComponent(o.lat + '|' + o.lng)}&gsradius=${Math.min(10000, Math.ceil(R * Math.SQRT2) + 10)}`, { onFail: geoFailed, over });
      if (!g || !g.query || !Array.isArray(g.query.geosearch)) throw new Error('geosearch');
      return g.query.geosearch.map(x => ({ id: x.title, lat: x.lat, lng: x.lon }));
    };
    const sparqlList = async () => {
      const j = await askWd(WD + encodeURIComponent(q), { tries: 2, headers: { Accept: 'application/sparql-results+json' }, over });
      return (j.results && j.results.bindings || []).map(b => { const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.coord.value); return m ? { id: b.item.value.split('/').pop(), lat: +m[2], lng: +m[1] } : null; }).filter(Boolean);
    };
    let sp = null; const startSparql = () => sp || (sp = sparqlList(), sp.catch(() => {}), sp);
    const anyOf = ps => new Promise((res, rej) => { let n = 0; ps.forEach(x => x.then(res, e => { if (++n === ps.length) rej(e); })); });
    const geoP = geoSearch(); geoP.catch(() => {});
    const first = await Promise.race([geoP.then(r => r, () => null), failedOnce, new Promise(r => setTimeout(() => r('slow'), window.ATOOLS_WD_HEDGE != null ? window.ATOOLS_WD_HEDGE : 4000))]);
    const list = Array.isArray(first) ? first : await anyOf([geoP, startSparql()]);
    list.forEach(add);
    if (list.length >= 500) { try { (await startSparql()).forEach(add); } catch (e) {} }
    listed = true;   // whoever is still trying stops
    const v = ids.length ? await fromEntities(ids.slice(0, WD_MAX_IDS), o, R, at) : [];
    if (v.partial) { wdCache.delete(ck); return v; }   // a list with gaps is not kept: Retry asks for it again
    try { if (ls) ls.setItem(lk, JSON.stringify({ t: Date.now(), v })); } catch (e) {}
    return v;
  })();
  wdCache.set(ck, p); p.catch(() => wdCache.delete(ck));
  return p;
}
// opts.ids / opts.at: the Wikidata ids found in the map data and a point for each (wikidataIds); opts.box = false skips
// the SPARQL query. Resolves with the landmarks; the array's `partial` names a part that did not answer ('entities' or
// 'box'); throws when nothing could be read.
async function heritage(o, R, opts = {}) {
  const ids = [...new Set((opts.ids || []).filter(id => /^Q\d+$/.test(id)))];
  const a = ids.length ? fromEntities(ids, o, R, opts.at || {}) : Promise.resolve([]), b = opts.box === false ? Promise.resolve([]) : heritageBox(o, R);
  const [ra, rb] = await Promise.allSettled([a, b]);
  if ((ra.status === 'rejected' && rb.status === 'rejected') || (!ids.length && rb.status === 'rejected')) throw (rb.reason || ra.reason);
  if (ra.status === 'rejected' && !ids.length) throw ra.reason;
  const byId = new Map();
  (rb.status === 'fulfilled' ? rb.value : []).forEach(it => byId.set(it.id, it));
  (ra.status === 'fulfilled' ? ra.value : []).forEach(it => { const old = byId.get(it.id); byId.set(it.id, old ? { ...old, ...it, height: it.height || old.height, floors: it.floors || old.floors, kinds: it.kinds || old.kinds, listed: it.listed || old.listed } : it); });
  const out = [...byId.values()];
  const gaps = r => r.status === 'rejected' || r.value.partial;
  out.partial = gaps(ra) ? 'entities' : gaps(rb) ? 'box' : null;
  return out;
}
// What ATFabric.masses needs for heights beyond OSM: GHSL (90 m built height and the 10 m height and use classes, from
// satellite data, ATGhsl.built) and Wikidata landmarks. Any part may be missing; heights then fall back as before.
async function context(o, R, { ghsl = true, wikidata = true, ids = null } = {}) {
  const [g, h] = await Promise.allSettled([ghsl && window.ATGhsl ? ATGhsl.built(o, R) : null, wikidata ? heritage(o, R, ids || {}) : null]);
  const G = g.status === 'fulfilled' && g.value ? g.value : null;
  return { ghsl: G, heritage: h.status === 'fulfilled' && h.value ? h.value : [], site: o };
}

// When Overpass fails: OpenFreeMap, then Overture.
async function fallback(q) { try { return await openfreemap(q); } catch (e) { return overture(q); } }

window.ATData = { fallback, openfreemap, ofmTags, overture, mergeBuildings, heritage, wikidataIds, wdInfo, oldArches, context, areaOf, themesOf };
})();
