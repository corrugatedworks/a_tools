// a_tools land library for site models: one OpenStreetMap download of roads, rails, water, land cover and trees,
// multipolygons assembled from their member ways, a land-cover raster, and tree positions from OSM features and
// (optionally) Sentinel-2 vegetation. All geometry in local metres around the site (ATUtm.local).
(function () {
const rad = Math.PI / 180;

// Cover classes and their raster codes. Cover polygons are painted largest first, so a smaller polygon inside a
// larger one wins (a pitch or park inside a forest, a clearing inside woods); water, roads and buildings go on top.
// sport: pitches, stadiums, running tracks, sports centres and golf fairways and greens, never planted with trees.
const COVER = { none: 0, farmland: 1, grass: 2, park: 3, orchard: 4, vineyard: 5, scrub: 6, wood: 7, wetland: 8, sand: 9, water: 10, road: 11, building: 12, sport: 13 };
const COVER_NAMES = Object.keys(COVER);
// Raster code v is painted as the red and green of CODE_RGB[v]. Canvas edges are anti-aliased, so an edge pixel blends
// two codes; the points are spread so that no blend of two (a point on the segment between them) comes within 8 of a
// third, and a blended pixel never reads as another class (with red = v × 20, the edge of a pitch on empty ground was a
// line of vineyard).
const CODE_RGB = [[0, 0], [78, 58], [240, 128], [193, 224], [28, 203], [234, 49], [154, 252], [138, 41], [90, 127], [59, 228], [155, 148], [33, 91], [222, 38], [5, 156]];
const CODE_OF = new Map(CODE_RGB.map(([r, g], v) => [r * 256 + g, v]));
const codeColor = v => `rgb(${CODE_RGB[v][0]},${CODE_RGB[v][1]},0)`;

const ROAD_W = { motorway: 14, trunk: 12, primary: 10, secondary: 8.5, tertiary: 7, residential: 6, unclassified: 5.5, living_street: 5,
  service: 4, pedestrian: 5, track: 3, busway: 7, road: 5, motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 5,
  footway: 2, path: 1.5, cycleway: 2, bridleway: 2, steps: 2 };
const CAR = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service|pedestrian|busway|road)(_link)?$/;
const WATERWAY = { river: [15, 2.5], canal: [10, 2], stream: [3, 1], ditch: [1.5, 0.6], drain: [1.5, 0.6], tidal_channel: [6, 1] };
const num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) ? n : null; };

// Two Overpass queries run side by side: buildings, and everything else. Smaller queries get through busy servers
// more often, and one failing still leaves the other.
// Walls, towers and bridges: also asked on their own when the main answer came from a stand-in without them.
const FORTS = `(way["barrier"="city_wall"];way["historic"~"^(castle_wall|citywalls)$"];way["barrier"="wall"]["historic"];
     node["man_made"="tower"]["tower:type"="defensive"];node["historic"="tower"];
     node["tower:type"~"^(minaret|bell_tower|campanile)$"];node["historic"~"^(monument|memorial)$"];)->.f; .f out geom;`;
const FORTS_Q = bb => `[out:json][timeout:25][bbox:${bb}];${FORTS} way["highway"]["bridge"~"^(yes|viaduct|aqueduct)$"]; out geom;`;
function query(bb, { buildings = true, part = 'all' } = {}) {
  const head = `[out:json][timeout:90][bbox:${bb}];`;
  // Historic and religious areas with no building tag (a caravanserai, a monastery, a church or museum outline) too.
  const H = '^(caravanserai|monastery|church|mosque|building|manor|tomb|temple|palace|mansion|synagogue|chapel|cathedral|basilica|house|hammam|bath|madrasa|han|inn)$';
  const B = `(way["building"];relation["building"]["type"="multipolygon"];way["building:part"];
     way["historic"~"${H}"][!"building"];relation["historic"~"${H}"][!"building"]["type"="multipolygon"];
     way["amenity"="place_of_worship"][!"building"];relation["amenity"="place_of_worship"][!"building"]["type"="multipolygon"];
     way["tourism"="museum"][!"building"];relation["tourism"="museum"][!"building"]["type"="multipolygon"];)->.b; .b out geom;`;
  const rest = `way["highway"]["highway"!~"^(proposed|construction|platform|corridor|elevator|raceway|abandoned)$"]; out geom;
    way["railway"~"^(rail|light_rail|tram|subway|narrow_gauge|preserved)$"]; out geom;
    (way["natural"~"^(water|coastline|wetland|beach|sand|bare_rock|scree)$"];relation["natural"~"^(water|wetland)$"];
     way["waterway"~"^(river|stream|canal|ditch|drain|tidal_channel|riverbank|dock)$"];relation["waterway"="riverbank"];
     way["landuse"~"^(reservoir|basin)$"];relation["landuse"="reservoir"];)->.w; .w out geom;
    (node["natural"="tree"];way["natural"="tree_row"];
     way["natural"~"^(wood|scrub|heath|grassland)$"];relation["natural"~"^(wood|scrub|heath|grassland)$"];
     way["landuse"~"^(forest|orchard|vineyard|grass|meadow|cemetery|farmland|allotments|recreation_ground|village_green|plant_nursery)$"];
     relation["landuse"~"^(forest|orchard|vineyard|meadow|farmland|grass)$"];
     way["leisure"~"^(park|garden|pitch|stadium|track|sports_centre|golf_course|nature_reserve|playground)$"];
     relation["leisure"~"^(park|garden|pitch|stadium|track|sports_centre|golf_course)$"];way["golf"~"^(fairway|green|tee|driving_range)$"];)->.g; .g out geom;
    ${FORTS}`;
  if (part === 'buildings') return head + B;
  if (part === 'rest') return head + rest;
  return head + (buildings ? B : '') + rest;
}
// → { elements, osm3s, failed: ['buildings' | 'rest'] }; throws only when every part failed.
// opts.standInAfter (ms): use a stand-in for a part when OpenStreetMap has not answered by then and keep asking; the
// answer then has `late(cb)`: cb({ elements, osm3s, failed, fallback, from }, answered) is called once when OpenStreetMap
// has answered (or given up: then with null) for every part that used a stand-in; `late.parts` names them.
async function load(o, half, opts = {}) {
  const L = ATUtm.local(o), sw = L.ll(-half, -half), ne = L.ll(half, half);
  const bb = [sw.lat, sw.lng, ne.lat, ne.lng].map(x => x.toFixed(6)).join(',');
  const parts = opts.buildings === false ? ['rest'] : ['buildings', 'rest'];
  const early = opts.standInAfter != null, answers = {}, standEls = {};
  let waiter = null, pending = null, fortEls = [];
  const settle = (part, j) => { answers[part] = j || false; fire(); };
  const fire = () => {
    if (!waiter || !pending || !pending.every(p => p in answers)) return;
    const cb = waiter; waiter = null;
    const got = pending.filter(p => answers[p]);
    if (!got.length) return cb(null, []);
    const els = parts.flatMap(p => answers[p] ? answers[p].elements || [] : standEls[p] || []).concat(got.includes('rest') ? [] : fortEls);
    cb({ elements: els, osm3s: (answers[got[0]] || {}).osm3s, failed: [], fallback: got.length < pending.length ? out.fallback : undefined }, got);
  };
  const res = await Promise.allSettled(parts.map(part => ATools.overpass(query(bb, { part }), 60000, early ? { standInAfter: opts.standInAfter, onOsm: j => settle(part, j), onGiveUp: () => settle(part, false) } : {})));
  const ok = res.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw res[0].reason;
  const out = { elements: ok.flatMap(j => j.elements || []), osm3s: ok[0].osm3s, failed: parts.filter((_, i) => res[i].status !== 'fulfilled') };
  // The stand-ins (OpenFreeMap, Overture) have no castle walls and no bridge flags: ask OpenStreetMap for just those.
  const restJ = res[parts.indexOf('rest')], fb = restJ && restJ.status === 'fulfilled' && restJ.value.fallback;
  if (fb) {
    out.fallback = fb;
    try { const f = await ATools.overpass(FORTS_Q(bb), 30000, { direct: true }); const seen = new Set(out.elements.map(e => e.type + e.id)); (f.elements || []).forEach(e => { if (!seen.has(e.type + e.id)) { out.elements.push(e); fortEls.push(e); } }); out.forts = 'osm'; }
    catch (e) { out.forts = 'missing'; }
  }
  if (early) {
    parts.forEach((p, i) => { if (res[i].status === 'fulfilled') standEls[p] = res[i].value.elements || []; });
    pending = parts.filter((p, i) => res[i].status === 'fulfilled' && res[i].value.fallback);
    out.late = cb => { waiter = cb; fire(); };
    out.late.parts = pending;
  }
  return out;
}

// Join member ways of a multipolygon into closed rings (members are often split into several ways).
function assemble(ways) {
  const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3), rings = [];
  let open = [];
  ways.forEach(w => { if (w.length < 2) return; if (key(w[0]) === key(w[w.length - 1]) && w.length > 3) rings.push(w); else open.push(w.slice()); });
  while (open.length) {
    let cur = open.shift(), grew = true;
    while (grew && key(cur[0]) !== key(cur[cur.length - 1])) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const w = open[i], a = key(cur[cur.length - 1]);
        if (key(w[0]) === a) cur = cur.concat(w.slice(1));
        else if (key(w[w.length - 1]) === a) cur = cur.concat(w.slice().reverse().slice(1));
        else if (key(w[w.length - 1]) === key(cur[0])) cur = w.concat(cur.slice(1));
        else if (key(w[0]) === key(cur[0])) cur = w.slice().reverse().concat(cur.slice(1));
        else continue;
        open.splice(i, 1); grew = true; break;
      }
    }
    if (cur.length > 3) rings.push(cur);   // an unclosed ring (cut by the query box) is closed by its first point
  }
  return rings.map(r => key(r[0]) === key(r[r.length - 1]) ? r.slice(0, -1) : r);
}
const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
// Walls of castles and cities: [kind, height m, thickness m].
const WALL = { city: [10, 3], castle: [8, 2.5], wall: [4, 1] };
function wallKind(t) {
  if (t.barrier === 'city_wall' || t.historic === 'citywalls') return 'city';
  if (t.historic === 'castle_wall' || /^(castle|fort|fortress|citadel)$/.test(t.historic || '') || t.castle_type) return 'castle';
  return t.barrier === 'wall' && t.historic ? 'wall' : null;
}
const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
// Overpass element → polygons [{ outer, holes }] in local metres.
function polygons(el, P) {
  if (el.type === 'way') { if (!el.geometry || el.geometry.length < 4) return []; const r = el.geometry.map(P); r.pop(); return r.length >= 3 ? [{ outer: r, holes: [] }] : []; }
  const ms = (el.members || []).filter(m => m.type === 'way' && m.geometry);
  const outers = assemble(ms.filter(m => m.role !== 'inner').map(m => m.geometry.map(P)));
  const inners = assemble(ms.filter(m => m.role === 'inner').map(m => m.geometry.map(P)));
  const res = outers.map(r => ({ outer: r, holes: [] }));
  inners.forEach(h => { const host = res.find(p => inside(h[0], p.outer)); if (host) host.holes.push(h); });
  return res;
}

function coverClass(t) {
  if (t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock' || t.landuse === 'reservoir' || t.landuse === 'basin') return 'water';
  if (t.natural === 'wetland') return 'wetland';
  if (/^(pitch|stadium|track|sports_centre)$/.test(t.leisure || '') || /^(fairway|green|tee|driving_range)$/.test(t.golf || '')) return 'sport';
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood';
  if (t.natural === 'scrub' || t.natural === 'heath') return 'scrub';
  if (t.landuse === 'orchard' || t.landuse === 'plant_nursery') return 'orchard';
  if (t.landuse === 'vineyard') return 'vineyard';
  if (t.landuse === 'farmland' || t.landuse === 'allotments') return 'farmland';
  if (/^(park|garden|golf_course|nature_reserve|playground)$/.test(t.leisure || '') || t.landuse === 'cemetery' || t.landuse === 'recreation_ground' || t.landuse === 'village_green') return 'park';
  if (t.landuse === 'grass' || t.landuse === 'meadow' || t.natural === 'grassland') return 'grass';
  if (/^(beach|sand|bare_rock|scree)$/.test(t.natural || '')) return 'sand';
  return null;
}

// Overpass JSON → layers. half: half-size of the square (to keep only what touches it).
function parse(j, o, half) {
  const L = ATUtm.local(o), P = g => L.xy(g.lat, g.lon), out = { roads: [], rails: [], waterways: [], water: [], coast: [], cover: [], trees: [], rows: [], walls: [], towers: [], spires: [], monuments: [], metro: [] };
  const near = pts => pts.some(([x, y]) => Math.abs(x) <= half + 50 && Math.abs(y) <= half + 50);
  j.elements.forEach(el => {
    const t = el.tags || {};
    if (t.building || t['building:part']) return;   // buildings and their parts go through ATFabric.masses
    // Castle and city walls (a castle drawn as a closed wall stays a wall), and defensive towers.
    const wk = el.type === 'way' && el.geometry ? wallKind(t) : null;
    if (wk) { const pts = el.geometry.map(P); if (near(pts)) out.walls.push({ pts, closed: pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5, kind: wk, h: num(t.height) || WALL[wk][0], w: num(t.width) || WALL[wk][1], known: !!num(t.height), name: t.name || '' }); return; }
    // Minarets and bell towers (nodes, mostly without a height), and monuments.
    if (el.type === 'node' && /^(minaret|bell_tower|campanile)$/.test(t['tower:type'] || '')) { const p = L.xy(el.lat, el.lon); if (Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.spires.push({ p, kind: t['tower:type'] === 'minaret' ? 'minaret' : 'bell tower', h: num(t.height), name: t.name || '' }); return; }
    if (el.type === 'node' && /^(monument|memorial)$/.test(t.historic || '') && !t.building) {
      const p = L.xy(el.lat, el.lon), big = /^(obelisk|statue|monument|column|war_memorial|stele|sculpture)$/.test(t.memorial || t.monument || '') || t.historic === 'monument' || !!num(t.height);
      if (big && Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.monuments.push({ p, h: num(t.height), kind: t.memorial || t.monument || t.historic, name: t.name || '' });
      return;
    }
    if (el.type === 'node' && (t['tower:type'] === 'defensive' || t.historic === 'tower')) { const p = L.xy(el.lat, el.lon); if (Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.towers.push({ p, h: num(t.height) || 14, r: (num(t.diameter) || 9) / 2, name: t.name || '' }); return; }
    if (el.type === 'node') { if (t.natural === 'tree') { const p = L.xy(el.lat, el.lon); if (Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.trees.push({ p, h: num(t.height), crown: num(t.diameter_crown), leaf: t.leaf_type, src: 'osm' }); } return; }
    if (t.highway && el.geometry) {
      const pts = el.geometry.map(P); if (!near(pts) || pts.length < 2) return;
      const k = t.highway, lanes = num(t.lanes), w = num(t.width) || (lanes && CAR.test(k) ? lanes * 3.25 + 1 : ROAD_W[k] || 3);
      out.roads.push({ pts, kind: k, width: Math.min(40, w), car: CAR.test(k), bridge: !!t.bridge && t.bridge !== 'no', tunnel: !!t.tunnel && t.tunnel !== 'no', name: t.name || '', area: t.area === 'yes' });
      return;
    }
    // Metro lines under the ground: their own layer (not drawn as rails, not part of any model solid).
    if (t.railway === 'subway' && el.geometry && ((t.tunnel && t.tunnel !== 'no') || num(t.layer) < 0)) { const pts = el.geometry.map(P); if (near(pts)) out.metro.push({ pts, name: t.name || '', ref: t.ref || '', line: t.ref || t.name || '', layer: num(t.layer) }); return; }
    if (t.railway && el.geometry) { const pts = el.geometry.map(P); if (near(pts)) out.rails.push({ pts, kind: t.railway, bridge: !!t.bridge && t.bridge !== 'no', tunnel: !!t.tunnel && t.tunnel !== 'no' }); return; }
    if (t.natural === 'coastline' && el.geometry) { out.coast.push(el.geometry.map(P)); return; }
    if (t.natural === 'tree_row' && el.geometry) { const pts = el.geometry.map(P); if (near(pts)) out.rows.push({ pts, h: num(t.height), leaf: t.leaf_type }); return; }
    if (WATERWAY[t.waterway] && el.type === 'way' && el.geometry) {
      const pts = el.geometry.map(P); if (!near(pts)) return;
      const [w, d] = WATERWAY[t.waterway];
      out.waterways.push({ pts, kind: t.waterway, width: Math.min(200, num(t.width) || w), depth: d, tunnel: !!t.tunnel && t.tunnel !== 'no' || t.culvert === 'yes', name: t.name || '', intermittent: t.intermittent === 'yes' });
      return;
    }
    const cls = coverClass(t); if (!cls) return;
    // A running track drawn as an open line is not an area.
    if (cls === 'sport' && el.type === 'way' && el.geometry && (el.geometry.length < 4 || Math.hypot(el.geometry[0].lat - el.geometry[el.geometry.length - 1].lat, el.geometry[0].lon - el.geometry[el.geometry.length - 1].lon) > 1e-7)) return;
    polygons(el, P).forEach(pg => {
      if (!near(pg.outer)) return;
      if (cls === 'water') out.water.push({ ...pg, name: t.name || '', kind: t.water || (t.waterway === 'riverbank' ? 'river' : t.waterway) || t.landuse || 'water' });
      else out.cover.push({ ...pg, cls, leaf: t.leaf_type });
    });
  });
  out.sea = out.coast.length ? ATFabric.seaRings(out.coast, half) : [];
  return out;
}

// Cover polygons in painting order: largest area (outer minus holes) first, so smaller, more specific ones end on top.
const coverArea = p => Math.abs(area(p.outer)) - (p.holes || []).reduce((a, h) => a + Math.abs(area(h)), 0);
const paintOrder = cover => cover.map(p => [coverArea(p), p]).sort((a, b) => b[0] - a[0]).map(e => e[1]);

// Land-cover raster (size × size, row 0 = north) painted from the layers; buildings and roads on top.
function raster(layers, buildings, half, size) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d', { willReadFrequently: true }), k = size / (2 * half);
  const X = x => (x + half) * k, Y = y => (half - y) * k;
  const fill = (pg, v) => { g.beginPath(); [pg.outer, ...(pg.holes || [])].forEach(r => { r.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.closePath(); }); g.fillStyle = codeColor(v); g.fill('evenodd'); };
  g.fillStyle = 'rgb(0,0,0)'; g.fillRect(0, 0, size, size);
  paintOrder(layers.cover).forEach(p => fill(p, COVER[p.cls]));
  layers.sea.forEach(p => fill(p, COVER.water));
  layers.water.forEach(p => fill(p, COVER.water));
  g.lineCap = 'round'; g.lineJoin = 'round';
  layers.waterways.filter(w => !w.tunnel).forEach(w => { g.strokeStyle = codeColor(COVER.water); g.lineWidth = Math.max(1, w.width * k); g.beginPath(); w.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); });
  layers.roads.filter(r => !r.tunnel).forEach(r => { g.strokeStyle = codeColor(COVER.road); g.lineWidth = Math.max(1, r.width * k); g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); });
  buildings.forEach(b => fill({ outer: b.outer, holes: b.holes }, COVER.building));
  const d = g.getImageData(0, 0, size, size).data, cls = new Uint8Array(size * size);
  // Canvas paths are anti-aliased: an edge pixel blends two codes. Keep a pixel only when it is an exact code colour
  // that a neighbour shares; blended edge pixels become "none".
  const rg = q => d[4 * q] * 256 + d[4 * q + 1];
  for (let q = 0; q < cls.length; q++) {
    const c = rg(q), v = CODE_OF.get(c); if (!v) continue;
    const i = q % size, same = (i > 0 && rg(q - 1) === c) || (i < size - 1 && rg(q + 1) === c) || (q >= size && rg(q - size) === c) || (q < cls.length - size && rg(q + size) === c);
    if (same) cls[q] = v;
  }
  return { size, half, cls, at: (x, y) => { const i = Math.floor((x + half) * k), j = Math.floor((half - y) * k); return i < 0 || j < 0 || i >= size || j >= size ? 0 : cls[j * size + i]; } };
}

// Deterministic pseudo-random number in [0, 1) from a position.
const hash = (x, y, s = 0) => { let h = Math.imul(Math.round(x * 10) ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(Math.round(y * 10) + s * 7919, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };

// Trees and shrubs: [{ x, y, h, r, kind: 'broad' | 'conifer' | 'shrub', src: 'osm' | 'cover' | 'satellite' }].
// cover: the raster; s2: ATSentinel result or null; max: cap on the count (spacing grows to fit).
// lc: ATCover land cover (optional): trees and shrubs from it where nothing is mapped, and evergreen against deciduous
// from the winter scene picks conifer or broadleaf shapes.
function trees(layers, cover, half, { s2 = null, lc = null, max = 50000, satellite = true } = {}) {
  const out = [], code = COVER, lk = (l, x, y) => l === 'needleleaved' ? 'conifer' : l === 'broadleaved' ? 'broad' : (lc && window.ATCover && ATCover.leafAt(lc, x, y)) || 'broad';
  layers.trees.forEach(t => { const [x, y] = t.p, h = t.h || 7 + 4 * hash(x, y), r = (t.crown || h * 0.7) / 2; out.push({ x, y, h, r, kind: lk(t.leaf, x, y), src: 'osm' }); });
  layers.rows.forEach(rw => ATTerrain.densify(rw.pts, 7).forEach(([x, y]) => { if (Math.abs(x) > half || Math.abs(y) > half) return; const h = rw.h || 7 + 4 * hash(x, y); out.push({ x, y, h, r: h * 0.33, kind: lk(rw.leaf, x, y), src: 'osm' }); }));
  const ndvi = (x, y) => { if (!s2) return NaN; const i = Math.floor((x + s2.half) / s2.step), j = Math.floor((s2.half - y) / s2.step); return i < 0 || j < 0 || i >= s2.n || j >= s2.n ? NaN : s2.ndvi[j * s2.n + i]; };
  // Expected count at base spacings, to scale spacing under the cap.
  const base = { wood: 7, scrub: 4.5, orchard: 6, vineyard: 3, park: 9, sat: 7.5 };
  const tally = {}; let est = 0; const cs = cover.size, cell = (2 * half / cs) ** 2;
  for (let q = 0; q < cs * cs; q++) {
    const v = cover.cls[q]; const name = v === code.wood ? 'wood' : v === code.scrub ? 'scrub' : v === code.orchard ? 'orchard' : v === code.vineyard ? 'vineyard' : v === code.park ? 'park' : null;
    if (name) tally[name] = (tally[name] || 0) + cell;
  }
  Object.entries(tally).forEach(([k, a]) => est += a / base[k] ** 2 * (k === 'park' ? 0.25 : 1));
  if (lc && satellite) { let sat = 0; for (const v of lc.cls) if (v === 1) sat++; else if (v === 2) sat += 0.5; est += sat * lc.step * lc.step / base.sat ** 2 * 0.6; }
  else if (s2 && satellite) { let sat = 0; for (const v of s2.ndvi) if (v > 0.5) sat++; est += sat * s2.step * s2.step / base.sat ** 2 * 0.6; }
  const f = Math.max(1, Math.sqrt(est / Math.max(1, max - out.length)));
  const conif = new Set(layers.cover.filter(p => p.leaf === 'needleleaved').map(p => p));
  const isConifer = (x, y) => { for (const p of conif) if (inside([x, y], p.outer)) return true; return false; };
  const leaf = (x, y) => (lc && window.ATCover ? ATCover.leafAt(lc, x, y) : '');
  const kindAt = (x, y) => (conif.size && isConifer(x, y)) || leaf(x, y) === 'conifer' ? 'conifer' : 'broad';
  const grid = (sp, fn) => { for (let y = -half + sp / 2; y < half; y += sp) for (let x = -half + sp / 2; x < half; x += sp) { const jx = x + (hash(x, y, 1) - 0.5) * sp * 0.8, jy = y + (hash(x, y, 2) - 0.5) * sp * 0.8; fn(jx, jy, x, y); } };
  // Woods, scrub and parks from OSM.
  grid(base.wood * f, (x, y) => {
    const v = cover.at(x, y);
    if (v === code.wood) { const h = 9 + 7 * hash(x, y, 3); out.push({ x, y, h, r: h * (0.3 + 0.08 * hash(x, y, 4)), kind: kindAt(x, y), src: 'cover' }); }
    else if (v === code.park && hash(x, y, 5) < 0.25) { const h = 7 + 6 * hash(x, y, 3); out.push({ x, y, h, r: h * 0.36, kind: leaf(x, y) || 'broad', src: 'cover' }); }
  });
  grid(base.scrub * f, (x, y) => { if (cover.at(x, y) === code.scrub && hash(x, y, 6) < 0.7) { const h = 1.2 + 1.8 * hash(x, y, 3); out.push({ x, y, h, r: h * 0.6, kind: 'shrub', src: 'cover' }); } });
  // Orchards and vineyards in rows (no row direction in OSM: east–west).
  const rowGrid = (sx, sy, cls, mk) => { for (let y = -half + sy / 2; y < half; y += sy) for (let x = -half + sx / 2; x < half; x += sx) if (cover.at(x, y) === cls) out.push(mk(x, y)); };
  rowGrid(base.orchard * f, base.orchard * f, code.orchard, (x, y) => { const h = 3.5 + 1.5 * hash(x, y, 3); return { x, y, h, r: h * 0.45, kind: 'broad', src: 'cover' }; });
  rowGrid(base.vineyard * f * 0.7, base.vineyard * f, code.vineyard, (x, y) => ({ x, y, h: 1.4, r: 0.7, kind: 'shrub', src: 'cover' }));
  // Satellite: trees and maquis of the land cover (or dense green) where OSM maps nothing (or a park, or grass),
  // never on fields, sports grounds, roads, roofs or water. A "none" pixel can be the blended edge of a path across a
  // sports ground: none next to one counts as part of it.
  const AROUND = [1.5, 3].flatMap(d => [[d, 0], [-d, 0], [0, d], [0, -d], [d * 0.7, d * 0.7], [-d * 0.7, d * 0.7], [d * 0.7, -d * 0.7], [-d * 0.7, -d * 0.7]]);
  const nearSport = (x, y) => AROUND.some(([dx, dy]) => cover.at(x + dx, y + dy) === code.sport);
  const satOk = v => v === code.park || v === code.grass || v === code.none;
  if (lc && satellite && window.ATCover) {
    grid(base.sat * f, (x, y) => {
      const v = cover.at(x, y); if (!satOk(v) || (v === code.none && nearSport(x, y))) return;
      if (ATCover.clsAt(lc, x, y) !== 1 || hash(x, y, 7) > 0.8) return;
      if (v === code.park && hash(x, y, 5) < 0.25) return;   // already placed above
      const h = 6 + 7 * hash(x, y, 3), k = leaf(x, y); out.push({ x, y, h: k === 'conifer' ? h * 1.15 : h, r: h * (k === 'conifer' ? 0.3 : 0.36), kind: k || 'broad', src: 'satellite' });
    });
    grid(base.scrub * f * 1.4, (x, y) => {
      if (cover.at(x, y) !== code.none || ATCover.clsAt(lc, x, y) !== 2 || hash(x, y, 8) > 0.55 || nearSport(x, y)) return;
      const h = 1.2 + 2.2 * hash(x, y, 3); out.push({ x, y, h, r: h * 0.6, kind: 'shrub', src: 'satellite' });
    });
  } else if (s2 && satellite) grid(base.sat * f, (x, y) => {
    const v = cover.at(x, y); if (!satOk(v) || (v === code.none && nearSport(x, y))) return;
    const nd = ndvi(x, y); if (!(nd > 0.5)) return;
    if (hash(x, y, 7) > Math.min(1, (nd - 0.5) / 0.2) * 0.8) return;
    if (v === code.park && hash(x, y, 5) < 0.25) return;   // already placed above
    const h = 6 + 7 * hash(x, y, 3); out.push({ x, y, h, r: h * 0.36, kind: 'broad', src: 'satellite' });
  });
  return out.slice(0, Math.max(max, layers.trees.length));
}

// Solids that stand on the ground like buildings ({ outer, holes, z0, z1 } in local metres): walls cut into pieces
// of at most 8 m so their foot and top follow the slope, each piece lengthened by half its thickness so corners
// close; defensive towers as octagons. ground(x, y) gives the terrain height.
function wallSolids(walls, towers0, ground) {
  const out = [], towers = towers0.slice(), ccw = r => (area(r) < 0 ? r.slice().reverse() : r);
  walls.forEach(wl => {
    const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01, open = wl.closed && same(wl.pts[0], wl.pts[wl.pts.length - 1]) ? wl.pts.slice(0, -1) : wl.pts;
    const pts = wl.closed ? open.concat([open[0]]) : open, hw = wl.w / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L0 = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L0 < 0.2) continue;
      const ux = (b[0] - a[0]) / L0, uy = (b[1] - a[1]) / L0, nx = -uy, ny = ux, n = Math.max(1, Math.ceil(L0 / 8));
      for (let k = 0; k < n; k++) {
        const s0 = L0 * k / n - (k ? 0 : hw), s1 = L0 * (k + 1) / n + (k === n - 1 ? hw : 0.05), p = s => [a[0] + ux * s, a[1] + uy * s];
        const A = p(s0), B = p(s1), ring = ccw([[A[0] - nx * hw, A[1] - ny * hw], [B[0] - nx * hw, B[1] - ny * hw], [B[0] + nx * hw, B[1] + ny * hw], [A[0] + nx * hw, A[1] + ny * hw]]);
        const gs = ring.map(q => ground(q[0], q[1])), z0 = Math.min(...gs), top = (Math.max(...gs) + z0) / 2 + wl.h;
        out.push({ outer: ring, holes: [], z0, z1: top, height: wl.h, known: wl.known, est: 'wall rule', wall: true, tags: { name: wl.name, historic: 'wall' }, landmark: wl.name || '' });
        // Merlons along castle and city walls: 1.4 m teeth every 3.2 m, 1 m high.
        if (wl.kind !== 'wall') for (let m = s0 + 1.2; m + 1.4 <= s1 - 0.4; m += 3.2) {
          const M0 = p(m), M1 = p(m + 1.4), mr = ccw([[M0[0] - nx * hw, M0[1] - ny * hw], [M1[0] - nx * hw, M1[1] - ny * hw], [M1[0] + nx * hw, M1[1] + ny * hw], [M0[0] + nx * hw, M0[1] + ny * hw]]);
          out.push({ outer: mr, holes: [], z0: top - 0.1, z1: top + 1, height: 1.1, known: false, est: 'wall rule', wall: true, merlon: true, tags: { historic: 'wall' } });
        }
      }
      // A tower where a castle or city wall turns by more than 30°, and at the ends of an open wall.
      if (wl.kind !== 'wall') {
        const prev = i ? pts[i - 1] : wl.closed ? pts[pts.length - 2] : null, turn = prev ? Math.abs(((Math.atan2(uy, ux) - Math.atan2(a[1] - prev[1], a[0] - prev[0])) * 180 / Math.PI + 540) % 360 - 180) : 180;
        if (turn > 30) towers.push({ p: a, h: wl.h + 3, r: Math.max(2.5, wl.w * 1.4), name: '', auto: true });
        if (!wl.closed && i + 2 === pts.length) towers.push({ p: b, h: wl.h + 3, r: Math.max(2.5, wl.w * 1.4), name: '', auto: true });
      }
    }
  });
  towers.forEach(tw => {
    const ring = [...Array(8)].map((_, i) => [tw.p[0] + tw.r * Math.cos(i * Math.PI / 4 + Math.PI / 8), tw.p[1] + tw.r * Math.sin(i * Math.PI / 4 + Math.PI / 8)]);
    const gs = ring.map(q => ground(q[0], q[1])), z0 = Math.min(...gs);
    out.push({ outer: ring, holes: [], z0, z1: (Math.max(...gs) + z0) / 2 + tw.h, height: tw.h, known: false, est: 'tower rule', wall: true, tags: { name: tw.name, historic: 'tower' }, landmark: tw.name || '' });
  });
  return out;
}
// Minarets, bell towers and monuments as solids ({ outer, holes, z0, z1, lod2 } like the wall towers): a shaft and a
// cone or pyramid on top, from ATModel.spire. buildings are the model's solids (to find the mosque or church a tower
// belongs to), heritage the Wikidata items in local metres. Heights, in this order: the OpenStreetMap height; a minaret
// or bell tower next to a mosque or church with a Wikidata height (never lower than the rule); a rule by the span of the
// nearest mosque (minaret 30-45 m) or church (bell tower 20-30 m); a monument only by a height in the data (the tag, or
// a Wikidata item within 25 m), else a 2.5 m marker. A tower inside a building:part minaret, and a monument on a footprint,
// are left out.
const MONUMENT = /monument|memorial|obelisk|column|statue|anıt|abide|sütun|heykel/i;
function spireSolids({ spires = [], monuments = [] }, buildings, heritage, ground) {
  const out = [], bs = (buildings || []).filter(b => !b.bridge && !b.wall), mid = r => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
  const info = bs.map(b => ({ b, c: mid(b.outer), a: Math.abs(area(b.outer)), t: b.tags || {} }));
  const isMosque = i => i.t.building === 'mosque' || i.t.religion === 'muslim' || /mosque|cami|mescit/i.test((i.t.name || '') + ' ' + (i.b.landmark || ''));
  const isChurch = i => /^(church|cathedral|chapel|monastery)$/.test(i.t.building || '') || /christian/.test(i.t.religion || '') || /church|kilise|cathedral|chapel|monastery/i.test((i.t.name || '') + ' ' + (i.b.landmark || ''));
  const nearest = (p, pred, max) => { let best = null, bd = max; info.forEach(i => { if (!pred(i)) return; const d = Math.min(...i.b.outer.map(q => Math.hypot(q[0] - p[0], q[1] - p[1]))); if (d < bd) { bd = d; best = i; } }); return best; };
  const parts = info.filter(i => i.b.part && (i.t['tower:type'] === 'minaret' || i.t['building:part'] === 'minaret'));
  const add = (p, h, r, cone, n, est, name, kind) => {
    const ring = [...Array(n)].map((_, i) => [p[0] + r * Math.cos(i / n * 2 * Math.PI + (n === 4 ? Math.PI / 4 : 0)), p[1] + r * Math.sin(i / n * 2 * Math.PI + (n === 4 ? Math.PI / 4 : 0))]);
    const gs = ring.map(q => ground(q[0], q[1])), z0 = Math.min(...gs), zm = (Math.max(...gs) + z0) / 2, tris = window.ATModel.spire(p, r, 0, h - cone, cone, n);
    out.push({ outer: ring, holes: [], z0, zm, z1: zm + h, height: h, known: est === 'osm', est: est === 'osm' ? null : est, wall: true, spire: kind, lod2: { tris, h }, tags: { name, historic: kind === 'monument' ? 'monument' : 'tower', 'tower:type': kind === 'minaret' || kind === 'bell tower' ? kind.replace(' ', '_') : undefined }, landmark: name || '' });
  };
  // The same node twice (two queries both returning it) is one tower.
  const uniq = (arr, f) => arr.filter((m, i) => !arr.slice(0, i).some(o => Math.hypot(o.p[0] - m.p[0], o.p[1] - m.p[1]) < 0.5 && f(o, m)));
  spires = uniq(spires, () => true); monuments = uniq(monuments, () => true);
  spires.forEach(sp => {
    if (parts.some(i => inside(sp.p, i.b.outer))) return;
    const minaret = sp.kind === 'minaret', host = nearest(sp.p, minaret ? isMosque : isChurch, 150);
    let h = sp.h, est = 'osm';
    if (!h) {
      const span = host ? Math.sqrt(host.a) : 0;
      h = minaret ? Math.min(45, 30 + span * 0.15) : Math.min(30, 20 + span * 0.1); est = 'minaret rule';
      const wh = host && (host.b.towerH || (host.b.est === 'wikidata' && host.b.height));
      if (wh > h) { h = wh; est = 'wikidata'; }
    }
    if (est !== 'osm' && sp.kind === 'bell tower') est = est === 'wikidata' ? est : 'tower rule';
    const cone = minaret ? Math.max(4, h * 0.17) : h * 0.22;
    add(sp.p, h, minaret ? 1.6 : 2.6, cone, minaret ? 12 : 4, est, sp.name, sp.kind);
  });
  const items = monuments.map(m => ({ ...m, wd: null }));
  (heritage || []).forEach(w => { if (w.height > 3 && MONUMENT.test((w.kind || '') + ' ' + (w.name || '')) && w.x != null && !items.some(m => Math.hypot(m.p[0] - w.x, m.p[1] - w.y) < 25)) items.push({ p: [w.x, w.y], h: null, wd: w, name: w.name || '', kind: 'monument' }); });
  items.forEach(m => {
    if (info.some(i => inside(m.p, i.b.outer))) return;
    let h = m.h, est = 'osm';
    if (!h) { const w = m.wd || (heritage || []).find(w => w.height > 3 && w.x != null && Math.hypot(w.x - m.p[0], w.y - m.p[1]) < 25); if (w) { h = w.height; est = 'wikidata'; } }
    if (!h) { add(m.p, 2.5, 0.7, 0, 4, 'marker', m.name, 'monument'); return; }
    add(m.p, h, Math.max(0.8, h * 0.05), h * 0.15, 4, est, m.name, 'monument');
  });
  return out;
}
// Bridge decks: a bridge spans straight from where it leaves the ground to where it lands, never dipping under the
// banks; cut into pieces of at most 6 m, each a 1.2 m slab at the deck level of its middle.
function bridgeSolids(roads, ground) {
  const out = [];
  roads.filter(r => r.bridge && !r.tunnel).forEach(r => {
    const P = r.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const Lt = cum[cum.length - 1]; if (Lt < 1) return;
    const zA = ground(P[0][0], P[0][1]), zB = ground(P[P.length - 1][0], P[P.length - 1][1]), hw = Math.max(1, r.width / 2);
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1], L0 = cum[i + 1] - cum[i]; if (L0 < 0.2) continue;
      const ux = (b[0] - a[0]) / L0, uy = (b[1] - a[1]) / L0, nx = -uy, ny = ux, n = Math.max(1, Math.ceil(L0 / 6));
      for (let k = 0; k < n; k++) {
        const s0 = L0 * k / n, s1 = L0 * (k + 1) / n + (k === n - 1 ? 0 : 0.05), sm = cum[i] + (s0 + s1) / 2, p = s => [a[0] + ux * s, a[1] + uy * s];
        const A = p(s0), B = p(s1), m = p((s0 + s1) / 2), deck = Math.max(zA + (zB - zA) * sm / Lt, ground(m[0], m[1]) + 0.4) + 0.3;
        let ring = [[A[0] - nx * hw, A[1] - ny * hw], [B[0] - nx * hw, B[1] - ny * hw], [B[0] + nx * hw, B[1] + ny * hw], [A[0] + nx * hw, A[1] + ny * hw]];
        if (area(ring) < 0) ring = ring.reverse();
        out.push({ outer: ring, holes: [], z0: deck - 1.2, z1: deck, height: 1.2, known: true, est: 'bridge', bridge: true, tags: { name: r.name, bridge: 'yes' } });
      }
    }
  });
  return out;
}

window.ATLand = { wallSolids, spireSolids, bridgeSolids, wallKind, COVER, COVER_NAMES, CODE_RGB, coverClass, paintOrder, ROAD_W, query, load, parse, assemble, polygons, raster, trees, hash, area, inside };
})();
