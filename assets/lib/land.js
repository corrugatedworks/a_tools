// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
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
const tall = v => { const n = num(v); return n > 0 ? n : null; };   // (a height of 0 or less is a mistake in the map)

// Two Overpass queries run side by side: buildings, and everything else. Smaller queries get through busy servers
// more often, and one failing still leaves the other.
// Antique theatres are tagged in many ways.
const THEATRE = ['["historic"~"^(theatre|amphitheatre)$"]', '["archaeological_site"~"^(theatre|amphitheatre)$"]', '["ruins"~"^(theatre|odeon)$"]', '["theatre:type"="amphi"]'];
// Works that stand by themselves, mostly without a building tag: aqueducts, town gates, dams, the piers and pylons of bridges,
// lighthouses, water towers, chimneys and the like (see ATStructures).
const WORKS = `way["bridge"="aqueduct"]["highway"!~"."];relation["bridge"="aqueduct"]["type"="multipolygon"];way["historic"="aqueduct"];relation["historic"="aqueduct"]["type"="multipolygon"];way["man_made"="aqueduct"];
     node["historic"="city_gate"];way["historic"~"^(city_gate|triumphal_arch)$"][!"building"];way["waterway"="dam"];relation["waterway"="dam"]["type"="multipolygon"];
     node["bridge:support"];way["bridge:support"];node["generator:source"="wind"];node["man_made"~"^(lighthouse|water_tower|chimney|windmill|cooling_tower)$"];way["man_made"~"^(lighthouse|water_tower|chimney|windmill|cooling_tower|silo|storage_tank|gasometer)$"][!"building"];`;
// The walls of old sites, forts and castles: only near one, as most of the millions of walls on the map are garden walls.
const SITE_WALLS = `(way["historic"~"^(fort|fortress|castle|citadel|archaeological_site)$"];relation["historic"~"^(fort|fortress|castle|citadel|archaeological_site)$"]["type"="multipolygon"];)->.s; way["barrier"~"^(wall|retaining_wall)$"](around.s:300); out geom;`;
// The grounds of an old town, and the walls around it up to 700 m beyond the square: they say that its houses are old ones.
const TOWN = '(city|town|village|district|quarter|old_town|old_city)';
const AROUND = bb => { const [s, w, n, e] = bb.split(',').map(Number), a = 0.0063, b = a / Math.max(0.1, Math.cos((s + n) / 2 * Math.PI / 180)), box = [s - a, w - b, n + a, e + b].map(v => v.toFixed(6)).join(','); return `(way["barrier"="city_wall"](${box});way["historic"="citywalls"](${box});); out geom;`; };
// Walls, towers and bridges: also asked on their own when the main answer came from a stand-in without them.
// With them the earthworks: banks, ditches and moats, the grounds of forts and old sites, and antique theatres.
const FORTS = `(way["barrier"="city_wall"];way["historic"~"^(castle_wall|citywalls)$"];way["barrier"="wall"]["historic"];way["barrier"="wall"]["wall"="castle_wall"];
     node["man_made"="tower"]["tower:type"="defensive"];node["historic"="tower"];
     node["tower:type"~"^(minaret|bell_tower|campanile)$"];node["historic"~"^(monument|memorial)$"];
     way["man_made"="embankment"];way["barrier"="ditch"];relation["barrier"="ditch"]["type"="multipolygon"];
     way["water"="moat"];relation["water"="moat"]["type"="multipolygon"];
     way["historic"~"^(fort|fortress|castle|citadel|archaeological_site)$"];relation["historic"~"^(fort|fortress|castle|citadel|archaeological_site)$"]["type"="multipolygon"];
     way["historic"~"^${TOWN}$"][!"building"];relation["historic"~"^${TOWN}$"]["type"="multipolygon"];way["place"~"^(neighbourhood|quarter|suburb|city_block)$"]["historic"];relation["barrier"="city_wall"]["type"="multipolygon"];
     way["military"="fort"];relation["military"="fort"]["type"="multipolygon"];
     ${WORKS}
     ${THEATRE.map(f => `way${f};relation${f}["type"="multipolygon"];`).join('')})->.f; .f out geom; ${SITE_WALLS}`;
const FORTS_Q = bb => `[out:json][timeout:25][bbox:${bb}];${FORTS} ${AROUND(bb)} way["highway"]["bridge"~"^(yes|viaduct|aqueduct)$"]; out geom;`;
function query(bb, { buildings = true, part = 'all' } = {}) {
  const head = `[out:json][timeout:90][bbox:${bb}];`;
  // Historic and religious areas with no building tag (a caravanserai, a monastery, a church or museum outline) too.
  const H = '^(bedesten|caravanserai|monastery|church|mosque|building|manor|tomb|temple|palace|mansion|synagogue|chapel|cathedral|basilica|house|hammam|bath|madrasa|han|inn)$';
  const B = `(way["building"];relation["building"]["type"="multipolygon"];way["building:part"];relation["building:part"]["type"="multipolygon"];
     way["historic"~"${H}"][!"building"];relation["historic"~"${H}"][!"building"]["type"="multipolygon"];
     way["amenity"="place_of_worship"][!"building"];relation["amenity"="place_of_worship"][!"building"]["type"="multipolygon"];
     way["amenity"="marketplace"][!"building"];relation["amenity"="marketplace"][!"building"]["type"="multipolygon"];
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
    ${FORTS} ${AROUND(bb)}`;
  if (part === 'buildings') return head + B;
  if (part === 'rest') return head + rest;
  return head + (buildings ? B : '') + rest;
}
// An element that more than one query asks for (a museum in a castle, a moat that is a lake) is taken once.
const once = els => { const seen = new Set(); return els.filter(e => !e.id || (!seen.has(e.type + e.id) && seen.add(e.type + e.id))); };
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
    cb({ elements: once(els), osm3s: (answers[got[0]] || {}).osm3s, failed: [], fallback: got.length < pending.length ? out.fallback : undefined }, got);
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
  out.elements = once(out.elements);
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
// Walls of castles and cities: [kind, height m, thickness m]. Only where a wall is mapped: the outline of a fort or a castle
// alone is its grounds (Fort de Vaux: earthworks and a ditch, no wall).
// plain: a wall that is only said to be of a castle's kind (wall=castle_wall), mostly in ruins: no towers and no merlons, and
// 2.5 m high (the middle of the 443 mapped ones with a height).
const WALL = { city: [10, 3], castle: [8, 2.5], wall: [4, 1], plain: [2.5, 1] };
function wallKind(t) {
  if (t.barrier === 'city_wall' || t.historic === 'citywalls') return 'city';
  if (t.historic === 'castle_wall') return 'castle';
  return t.barrier === 'wall' && (t.historic || t.castle_type) ? (/^(castle|fort|fortress|citadel)$/.test(t.historic || '') || t.castle_type ? 'castle' : 'wall') : t.barrier === 'wall' && t.wall === 'castle_wall' ? 'plain' : null;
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

// The earthworks of forts and old sites, for ATTerrain.earthworks: banks (lines whose right side is the low one), ditches
// and moats (areas), the grounds they lie in, antique theatres, and the edges of all banks and ditches (see revetted).
const ANTIQUE = t => (/^(theatre|amphitheatre)$/.test(t.historic || '') || /^(theatre|amphitheatre)$/.test(t.archaeological_site || '') || /^(theatre|odeon)$/.test(t.ruins || '') ? 1 : t['theatre:type'] === 'amphi' ? (t.historic || (t.ruins && t.ruins !== 'no') || t['historic:civilization'] ? 1 : 2) : 0);
function earthOf(el, t, P, near, out) {
  if (t.barrier === 'city_wall' || t.historic === 'citywalls') (el.type === 'way' ? [el] : el.members || []).filter(m => m.geometry).forEach(m => out.town.push(m.geometry.map(P)));
  if (!t.building && (new RegExp('^' + TOWN + '$').test(t.historic || '') || (t.historic && t.historic !== 'no' && /^(neighbourhood|quarter|suburb|city_block)$/.test(t.place || '')))) polygons(el, P).forEach(pg => out.olds.push(pg.outer));
  const bank = t.man_made === 'embankment', wet = t.water === 'moat', dug = wet || t.barrier === 'ditch';
  if (bank || dug) {
    const lines = (el.type === 'way' ? [el] : el.members || []).filter(m => m.geometry).map(m => m.geometry.map(P)).filter(near);
    out.edges.push(...lines); if (bank && el.type === 'way') out.scarps.push(...lines);
    const g = el.geometry, closed = el.type !== 'way' || (g && g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon);
    if (dug && closed) polygons(el, P).forEach(pg => { if (near(pg.outer)) out.ditches.push({ ...pg, depth: wet ? 2 : 4 }); });
  }
  if (/^(fort|fortress|castle|citadel|archaeological_site)$/.test(t.historic || '') || t.military === 'fort') polygons(el, P).forEach(pg => out.sites.push({ outer: pg.outer, castle: /^(castle|fortress|citadel)$/.test(t.historic || '') && !(t.ruins && t.ruins !== 'no'), old: t.historic === 'archaeological_site' && t.military !== 'fort' }));
  const th = ANTIQUE(t); if (th) polygons(el, P).forEach(pg => { if (near(pg.outer)) out.theatres.push({ outer: pg.outer, key: el.type + el.id, sure: th === 1, tags: t, gid: ATFabric.outlineId(el.geometry || el.members.find(m => m.geometry).geometry) }); });
}
// Does a point lie in an old town or in a castle that stands? In the grounds that the map gives for one, or with the walls of a town
// on three sides of it or more, at most 700 m away. Old sites in ruins are none. → a function of the point.
function oldTown(earth, far = 700) {
  const box = r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]), in_ = (p, b, e = 0) => p[0] > b[0] - e && p[0] < b[2] + e && p[1] > b[1] - e && p[1] < b[3] + e;
  const areas = [...(earth.olds || []), ...(earth.sites || []).filter(s => s.castle).map(s => s.outer)].filter(r => Math.abs(area(r)) < 4e6).map(r => ({ r, b: box(r) })), not = (earth.sites || []).filter(s => !s.castle).map(s => ({ r: s.outer, b: box(s.outer) })), within = (p, l) => l.some(a => in_(p, a.b) && inside(p, a.r));
  const segs = (earth.town || []).flatMap(l => l.slice(1).map((q, i) => [l[i], q])), all = segs.length ? box(segs.flat()) : null, N = 16, rays = Array.from({ length: N }, (_, k) => [Math.cos(2 * Math.PI * (k + 0.5) / N), Math.sin(2 * Math.PI * (k + 0.5) / N)]);
  return p => {
    if (within(p, not)) return false; if (within(p, areas)) return true; if (!all || !in_(p, all)) return false; const hit = new Uint8Array(N); let n = 0;
    for (const [a, b] of segs) {
      const ax = a[0] - p[0], ay = a[1] - p[1], dx = b[0] - a[0], dy = b[1] - a[1]; if (Math.hypot(ax, ay) > far + Math.hypot(dx, dy)) continue;
      for (let k = 0; k < N; k++) { if (hit[k]) continue; const [ux, uy] = rays[k], d = ux * dy - uy * dx; if (Math.abs(d) < 1e-9) continue; const t = (ax * dy - ay * dx) / d, s = (ax * uy - ay * ux) / d; if (t > 0 && t <= far && s >= 0 && s <= 1) { hit[k] = 1; if (++n >= 0.75 * N) return true; } }
    }
    return false;
  };
}
// Are the city walls of a place the facing of earth ramparts (a star fort), so that no wall with merlons and towers stands on
// them? So when most of their lines run along banks, ditches or moats, and the ground (finer than 10 m) shows the ramparts.
// Only the walls of a town are asked: the walls of a castle or a ruin stand free, also beside a bank.
function revetted(all, edges, res) {
  const walls = all.filter(w => w.kind === 'city');
  if (!walls.length || !edges.length || !(res < 10)) return false;
  const R = 30, segs = edges.flatMap(l => l.slice(1).map((b, i) => [l[i], b]));
  const by = p => segs.some(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1e-9))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy) < R; });
  return walls.filter(w => { const d = ATTerrain.densify(w.pts, 6); return d.filter(by).length > d.length / 2; }).length > walls.length / 2;
}

// What the map says about a bridge, for ATStructures.bridges.
const spanOf = t => (t.bridge && t.bridge !== 'no' ? { span: t.bridge, layer: num(t.layer), height: tall(t.height), structure: t['bridge:structure'] || '', historic: t.historic || '', material: t.material || t['bridge:material'] || '', ...(/^Q\d+$/.test(t.wikidata || '') ? { wd: t.wikidata } : {}) } : num(t.layer) ? { layer: num(t.layer) } : {});
// A pier or a tower of a bridge. built: it is a building in the map, which is drawn as one.
function supportOf(el, t, P, near, out) {
  const it = { h: tall(t.height), low: num(t.min_height) || 0, pylon: /pylon|tower/.test(t['bridge:support']) || tall(t.height) > 60, built: !!(t.building || t['building:part']) };
  if (el.type === 'node') { const p = P({ lat: el.lat, lng: el.lon, lon: el.lon }); if (near([p])) out.supports.push({ ...it, p }); return; }
  polygons(el, P).forEach(g => { if (near(g.outer)) out.supports.push({ ...it, ring: g.outer, p: [0, 1].map(k => g.outer.reduce((s, q) => s + q[k], 0) / g.outer.length) }); });
}
// Aqueducts, town gates, dams, lighthouses, water towers and the like, and the walls that may belong to an old site. True
// when the element is nothing else.
function workOf(el, t, P, near, out) {
  const S = window.ATStructures; if (!S) return false;
  const node = el.type === 'node', p = node ? P({ lat: el.lat, lng: el.lon, lon: el.lon }) : null, name = t.name || '', areas = () => polygons(el, P).filter(g => near(g.outer) && Math.abs(area(g.outer)) > 1), g = el.geometry, shut = !node && (el.type !== 'way' || (g && g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon)), gone = /^(razed|demolished)$/.test(t.historic || '');
  if (node && !near([p])) return false; if (gone) return false;
  if (!node && !t.highway && !t.railway && S.isArcade(t)) {
    if (shut) { areas().forEach(a => out.arcades.push({ ring: a.outer, tags: t })); return true; }
    if (t.bridge && t.bridge !== 'no' && g) { const pts = g.map(P); if (near(pts)) out.spans.push({ pts, kind: 'canal', canal: true, width: num(t.width) || (WATERWAY[t.waterway] ? 6 : 3), bridge: true, tunnel: false, name, ...spanOf(t) }); return true; }
    return t.historic === 'aqueduct';   // a line without a bridge is the course, mostly under the ground
  }
  if (S.isGate(t) && !t.highway && (node || shut)) { if (node) out.gates.push({ p, h: tall(t.height), name }); else areas().forEach(a => out.gates.push({ ring: a.outer, p, h: tall(t.height), name })); return true; }
  if (t.waterway === 'dam') { if (shut) areas().forEach(a => out.dams.push({ ring: a.outer, name })); return true; }
  const k = t.power !== 'generator' || node ? S.kindOf(t) : null;
  if (k && !/^(ruins|demolished|razed)$/.test(t.ruins || '')) { const it = { kind: k, h: tall(t.height) || num(t['height:hub']), name }; if (node) out.uprights.push({ ...it, p, r: num(t.diameter) && num(t.diameter) < 80 && k !== 'wind turbine' ? num(t.diameter) / 2 : null }); else if (shut) areas().forEach(a => out.uprights.push({ ...it, ring: a.outer })); return true; }
  if (/^(wall|retaining_wall)$/.test(t.barrier || '') && el.type === 'way' && g && !wallKind(t)) { const pts = g.map(P); if (near(pts)) out.siteWalls.push({ pts, h: tall(t.height), w: num(t.width) && num(t.width) < 6 ? num(t.width) : null, retaining: t.barrier === 'retaining_wall', name }); return true; }
  return false;
}

// Overpass JSON → layers. half: half-size of the square (to keep only what touches it).
function parse(j, o, half) {
  const L = ATUtm.local(o), P = g => L.xy(g.lat, g.lon), out = { roads: [], rails: [], waterways: [], water: [], coast: [], cover: [], trees: [], rows: [], walls: [], siteWalls: [], towers: [], spans: [], supports: [], arcades: [], gates: [], dams: [], uprights: [], spires: [], monuments: [], metro: [], earth: { scarps: [], ditches: [], sites: [], theatres: [], edges: [], town: [], olds: [] } };
  // On the square with 50 m around it: a point of the line lies there, or the line runs through between two points far apart.
  const R = half + 50, through = (a, b) => { let t0 = 0, t1 = 1; for (const k of [0, 1]) { const d = b[k] - a[k]; if (!d) { if (Math.abs(a[k]) > R) return false; continue; } const u = (-R - a[k]) / d, v = (R - a[k]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } return t0 <= t1; };
  const near = pts => pts.some(([x, y]) => Math.abs(x) <= R && Math.abs(y) <= R) || pts.some((p, i) => i > 0 && through(pts[i - 1], p));
  j.elements.forEach(el => {
    const t = el.tags || {};
    if (el.type !== 'node') earthOf(el, t, P, near, out.earth);
    if (t['bridge:support'] && t['bridge:support'] !== 'no') supportOf(el, t, P, near, out);
    if (t.building || t['building:part']) return;   // buildings and their parts go through ATFabric.masses
    // Castle and city walls (a castle whose outline is tagged as a wall stays a wall), and defensive towers.
    const wk = el.type === 'way' && el.geometry ? wallKind(t) : null;
    if (wk) { const pts = el.geometry.map(P); if (near(pts)) out.walls.push({ pts, closed: pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5, kind: wk, h: tall(t.height) || WALL[wk][0], w: num(t.width) || WALL[wk][1], known: !!tall(t.height), name: t.name || '', area: t.area === 'yes' }); return; }
    if (workOf(el, t, P, near, out)) return;
    // Minarets and bell towers (nodes, mostly without a height), and monuments.
    if (el.type === 'node' && /^(minaret|bell_tower|campanile)$/.test(t['tower:type'] || '')) { const p = L.xy(el.lat, el.lon); if (Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.spires.push({ p, kind: t['tower:type'] === 'minaret' ? 'minaret' : 'bell tower', h: tall(t.height), name: t.name || '' }); return; }
    if (el.type === 'node' && /^(monument|memorial)$/.test(t.historic || '') && !t.building) {
      const p = L.xy(el.lat, el.lon), big = /^(obelisk|statue|monument|column|war_memorial|stele|sculpture)$/.test(t.memorial || t.monument || '') || /^(obelisk|column)$/.test(t.man_made || '') || t.historic === 'monument' || !!tall(t.height);
      if (big && Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.monuments.push({ p, h: tall(t.height), kind: t.memorial || t.monument || t.historic, form: window.ATForms ? ATForms.monumentKind(t) : null, name: t.name || '' });
      return;
    }
    if (el.type === 'node' && (t['tower:type'] === 'defensive' || t.historic === 'tower')) { const p = L.xy(el.lat, el.lon); if (Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.towers.push({ p, h: tall(t.height) || 14, r: (num(t.diameter) || 9) / 2, name: t.name || '' }); return; }
    if (el.type === 'node') { if (t.natural === 'tree') { const p = L.xy(el.lat, el.lon); if (Math.abs(p[0]) <= half && Math.abs(p[1]) <= half) out.trees.push({ p, h: tall(t.height), crown: num(t.diameter_crown), leaf: t.leaf_type, src: 'osm' }); } return; }
    if (t.highway && el.geometry) {
      const pts = el.geometry.map(P); if (!near(pts) || pts.length < 2) return;
      const k = t.highway, lanes = num(t.lanes), w = num(t.width) || (lanes && CAR.test(k) ? lanes * 3.25 + 1 : ROAD_W[k] || 3);
      out.roads.push({ pts, kind: k, width: Math.min(40, w), car: CAR.test(k), bridge: !!t.bridge && t.bridge !== 'no', tunnel: !!t.tunnel && t.tunnel !== 'no', name: t.name || '', area: t.area === 'yes', ...(t.covered === 'yes' ? { covered: true } : {}), ...spanOf(t) });
      return;
    }
    // Metro lines under the ground: their own layer (not drawn as rails, not part of any model solid).
    if (t.railway === 'subway' && el.geometry && ((t.tunnel && t.tunnel !== 'no') || num(t.layer) < 0)) { const pts = el.geometry.map(P); if (near(pts)) out.metro.push({ pts, name: t.name || '', ref: t.ref || '', line: t.ref || t.name || '', layer: num(t.layer) }); return; }
    if (t.railway && el.geometry) { const pts = el.geometry.map(P); if (near(pts)) out.rails.push({ pts, kind: t.railway, bridge: !!t.bridge && t.bridge !== 'no', tunnel: !!t.tunnel && t.tunnel !== 'no', name: t['bridge:name'] || t.name || '', ...spanOf(t) }); return; }
    if (t.natural === 'coastline' && el.geometry) { out.coast.push(el.geometry.map(P)); return; }
    if (t.natural === 'tree_row' && el.geometry) { const pts = el.geometry.map(P); if (near(pts)) out.rows.push({ pts, h: tall(t.height), leaf: t.leaf_type }); return; }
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
      if (!near([...pg.outer, pg.outer[0]]) && !inside([0, 0], pg.outer)) return;   // or the whole square lies in it, as in a wide river
      if (cls === 'water') out.water.push({ ...pg, name: t.name || '', kind: t.water || (t.waterway === 'riverbank' ? 'river' : t.waterway) || t.landuse || 'water' });
      else out.cover.push({ ...pg, cls, leaf: t.leaf_type });
    });
  });
  // Only the walls that lie inside an old site: any other wall is one of a garden.
  const old = out.earth.sites.filter(s => !s.castle).map(s => s.outer); out.siteWalls = out.siteWalls.filter(w => { const m = w.pts[w.pts.length >> 1]; return old.some(r => inside(m, r)); });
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
  return coverOf({ size, half, cls });
}
// A raster with its reader (which a worker cannot hand over).
function coverOf({ size, half, cls }) {
  const k = size / (2 * half);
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

// Solids that stand on the ground like buildings ({ outer, holes, z0, z1 } in local metres) for castle and city walls and
// their towers. No two of them overlap in plan, whatever the map holds, and pieces of one wall touch, so they join into
// one closed surface (ATModel.shell). ground(x, y) gives the terrain height; buildings are the model's solids.
// - A wall drawn as a line is a band of its thickness in pieces of at most 8 m, so foot and top follow the slope.
// - A closed line no thicker than three walls (or area=yes, up to eight) is the outline of the wall itself, bastions
//   included: it is raised as it is drawn (a stretch drawn thinner than a metre gets a metre, or it would stand as a
//   sheet), in pieces only where the ground under it varies by more than a metre.
//   A loop in a line (a tower drawn in one stroke with its wall) is taken out of it and read the same way.
// - A wall that is mostly covered by another one is the same wall mapped twice and is left out.
// - Towers by rule stand where a line turns by more than 30° and at its free ends, one for corners closer than a tower.
//   Three or more corners in close steps are a bastion drawn by the line itself and get none, and neither does a corner
//   where the map has a tower, a wall outline or a building.
// - Mapped buildings stay whole and walls stop at them; then come mapped towers, wall outlines, rule towers and lines.
// Merlons (1.4 m teeth, 1 m high) stand on their piece: z0 is the foot of the piece, lift where the tooth starts above it.
function wallSolids(walls, towers0, ground, buildings = []) {
  const C = ClipperLib, K = 1000, out = [], ccw = r => (area(r) < 0 ? r.slice().reverse() : r), dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const box = r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) })), back = q => q.map(p => [p.X / K, p.Y / K]);
  const paths = s => [ccw(s.outer), ...s.holes.map(h => ccw(h).slice().reverse())].map(path);
  // Shape(s) of a after a boolean operation with the shapes bs, as [{ outer, holes }].
  const clip = (op, as, bs) => {
    const c = new C.Clipper(), tree = new C.PolyTree(), res = []; as.forEach(s => c.AddPaths(paths(s), 0, true)); bs.forEach(s => c.AddPaths(paths(s), 1, true));
    c.Execute(op, tree, 1, 1);
    const walk = ns => ns.forEach(n => { res.push({ outer: ccw(back(n.Contour())), holes: n.Childs().map(h => ccw(back(h.Contour())).reverse()) }); n.Childs().forEach(h => walk(h.Childs())); });
    walk(tree.Childs()); return res;
  };
  const size = ss => ss.reduce((s, p) => s + Math.abs(area(p.outer)) - p.holes.reduce((a, h) => a + Math.abs(area(h)), 0), 0);
  const girth = s => [s.outer, ...s.holes].reduce((a, r) => a + r.reduce((l, p, i) => l + dist(p, r[(i + 1) % r.length]), 0), 0);
  const grow = (ss, d) => { const co = new C.ClipperOffset(2, 25), res = new C.Paths(); ss.forEach(s => co.AddPaths(paths(s), C.JoinType.jtMiter, C.EndType.etClosedPolygon)); co.Execute(res, d * K); return res.map(p => ({ outer: back(p), holes: [] })); };
  const shape = r => ({ outer: ccw(r), holes: [] }), covered = (s, list) => { const b = box(s.outer), near = list.filter(o => meet(b, o.box)); return near.length ? size(clip(0, [s], near)) : 0; };
  // What is taken: every solid adds its plan; a new one keeps only what is free, without crumbs and slivers.
  const taken = []; const take = s => taken.push({ outer: s.outer, holes: s.holes, box: box(s.outer) });
  const free = s => { const b = box(s.outer), near = taken.filter(o => meet(b, o.box)); if (!near.length || size(clip(0, [s], near)) < 0.01) return [s];
    return clip(2, [s], near).filter(p => { const a = size([p]); return a > 0.5 && 2 * a / girth(p) > 0.3; }); };
  const tooth = (ps, q) => {   // on the piece that carries the whole tooth, never over its edge
    const t = shape(q), bb = box(q), a = size([t]);
    for (const b of ps) { if (!meet(bb, box(b.outer))) continue; const c = clip(0, [t], [b]);
      if (c.length === 1 && size(c) > 0.98 * a) return { ...c[0], z0: b.z0, z1: b.z1 + 1, lift: b.z1 - b.z0, height: b.height + 1, known: false, est: 'wall rule', wall: true, merlon: true, tags: { historic: 'wall' } }; }
    return null;
  };
  const bare = wl => wl.kind === 'wall' || wl.kind === 'plain';   // no towers, no merlons
  const wallPiece = (s, z0, z1, wl) => ({ ...s, z0, z1, height: wl.h, known: wl.known, est: 'wall rule', wall: true, tags: { name: wl.name, historic: 'wall' }, landmark: wl.name || '' });

  // Outlines and lines. Open lines of one kind that meet end to end are one line.
  const thick = s => { const thin = clip(2, [s], grow(grow([s], -0.5), 0.52)).filter(p => size([p]) > 0.5); return thin.length ? clip(1, [s], grow(thin, 0.4)) : [s]; };
  const areas = [], lines = [], add = (pts, wl) => {
    pts = pts.filter((p, i) => !i || dist(p, pts[i - 1]) > 0.05); if (pts.length < 2) return;
    for (let j = 3; j < pts.length; j++) for (let i = 0; i <= j - 3; i++) if (dist(pts[i], pts[j]) < 0.05) {
      const r = pts.slice(i, j), t = 2 * Math.abs(area(r)) / r.reduce((l, p, k) => l + dist(p, r[(k + 1) % r.length]), 0);
      if (t > 0.3) (t <= (wl.area ? 8 : 3) * wl.w ? thick(shape(r)).forEach(s => areas.push({ ...wl, s, t })) : lines.push({ ...wl, pts: [...r, r[0]], closed: true }));
      if (i) add(pts.slice(0, i + 1), wl); if (j + 1 < pts.length) add(pts.slice(j), wl);
      return;
    }
    lines.push({ ...wl, pts, closed: false });
  };
  walls.forEach(wl => add(wl.closed ? [...wl.pts.slice(0, -1), wl.pts[0]] : wl.pts, wl));
  for (let i = 0; i < lines.length; i++) for (let j = 0; j < lines.length; j++) {
    const a = lines[i], b = lines[j]; if (i === j || !a || !b || a.closed || b.closed || a.kind !== b.kind || a.h !== b.h || a.w !== b.w) continue;
    const e = l => [l.pts[0], l.pts[l.pts.length - 1]], [a0, a1] = e(a), [b0, b1] = e(b), rev = l => l.pts.slice().reverse();
    const pts = dist(a1, b0) < 0.05 ? [...a.pts, ...b.pts.slice(1)] : dist(a1, b1) < 0.05 ? [...a.pts, ...rev(b).slice(1)] : dist(a0, b1) < 0.05 ? [...b.pts, ...a.pts.slice(1)] : dist(a0, b0) < 0.05 ? [...rev(b), ...a.pts.slice(1)] : null;
    if (!pts) continue;
    lines[i] = { ...a, pts, closed: dist(pts[0], pts[pts.length - 1]) < 0.05, name: a.name || b.name }; lines.splice(j, 1); i = -1; break;
  }
  // The band of a line: one quad a segment, mitred where it turns, so neighbours share their edge. At a very sharp turn
  // both run on by half the thickness instead.
  lines.forEach(wl => {
    const P = wl.closed ? wl.pts.slice(0, -1) : wl.pts, n = P.length, hw = wl.w / 2, segs = wl.closed ? n : n - 1;
    const dir = i => { const a = P[i], b = P[(i + 1) % n], L = dist(a, b); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    const mitre = (i, d) => { const has = wl.closed || (i > 0 && i < n - 1); if (!has) return null; const u = dir((i - 1 + n) % n), v = dir(i), k = 1 + u[0] * v[0] + u[1] * v[1]; return k < 0.5 ? null : [(-u[1] - v[1]) / k * hw, (u[0] + v[0]) / k * hw]; };
    wl.quads = [];
    for (let i = 0; i < segs; i++) {
      const a = P[i], b = P[(i + 1) % n], L = dist(a, b), u = dir(i), nn = [-u[1] * hw, u[0] * hw], N = Math.max(1, Math.ceil(L / 8));
      const end = (p, m, sg) => m ? [[p[0] + m[0], p[1] + m[1]], [p[0] - m[0], p[1] - m[1]]] : [[p[0] + u[0] * hw * sg + nn[0], p[1] + u[1] * hw * sg + nn[1]], [p[0] + u[0] * hw * sg - nn[0], p[1] + u[1] * hw * sg - nn[1]]];
      const cut = k => k === 0 ? end(a, mitre(i), -1) : k === N ? end(b, mitre((i + 1) % n), 1) : (p => [[p[0] + nn[0], p[1] + nn[1]], [p[0] - nn[0], p[1] - nn[1]]])([a[0] + u[0] * L * k / N, a[1] + u[1] * L * k / N]);
      for (let k = 0; k < N; k++) { const [l0, r0] = cut(k), [l1, r1] = cut(k + 1); wl.quads.push({ s: shape([r0, r1, l1, l0]), a, u, nn, s0: L * k / N, s1: L * (k + 1) / N }); }
    }
  });
  // The same wall mapped twice: outlines first (the larger one stays), then lines (the longer one stays).
  const plan = [], once = (list, shapes, len) => list.sort((a, b) => len(b) - len(a)).filter(wl => {
    const ss = shapes(wl), all = size(ss), dup = ss.reduce((s, x) => s + covered(x, plan), 0) > 0.6 * all; if (!dup) ss.forEach(x => plan.push({ ...x, box: box(x.outer) })); return !dup; });
  const A = once(areas, wl => [wl.s], wl => size([wl.s])), L = once(lines, wl => wl.quads.map(q => q.s), wl => wl.quads.length);

  // Towers by rule along the lines.
  const auto = [];
  L.filter(wl => !bare(wl)).forEach(wl => {
    const P = wl.closed ? wl.pts.slice(0, -1) : wl.pts, n = P.length, r = Math.max(2.5, wl.w * 1.4), cs = []; let s = 0;
    const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;
    P.forEach((p, i) => { if (i) s += dist(P[i - 1], p);
      const tip = !wl.closed && (i === 0 || i === n - 1), turn = tip ? 180 : Math.abs((ang(p, P[(i + 1) % n]) - ang(P[(i - 1 + n) % n], p) + 540) % 360 - 180);
      if (turn > 30) cs.push({ p, s }); });
    if (!cs.length) return;
    const total = s + (wl.closed ? dist(P[n - 1], P[0]) : 0), runs = [[cs[0]]];
    for (let i = 1; i < cs.length; i++) (cs[i].s - cs[i - 1].s < 4 * r ? runs[runs.length - 1] : (runs.push([]), runs[runs.length - 1])).push(cs[i]);
    if (wl.closed && runs.length > 1 && cs[0].s + total - cs[cs.length - 1].s < 4 * r) runs[0] = runs.pop().concat(runs[0]);
    runs.forEach(run => {
      const m = [0, 1].map(k => run.reduce((a, c) => a + c.p[k], 0) / run.length), far = Math.max(...run.map(c => dist(c.p, m)));
      const at = run.length === 1 || far <= r ? [m] : run.length === 2 ? run.map(c => c.p) : [];
      at.forEach(p => auto.push({ p, r, h: wl.h + 3, name: '', auto: true }));
    });
  });
  const oct = tw => shape([...Array(8)].map((_, i) => [tw.p[0] + tw.r * Math.cos(i * Math.PI / 4 + Math.PI / 8), tw.p[1] + tw.r * Math.sin(i * Math.PI / 4 + Math.PI / 8)]));
  const tower = tw => { const s = oct(tw), gs = s.outer.map(q => ground(q[0], q[1])), z0 = Math.min(...gs), z1 = (Math.max(...gs) + z0) / 2 + tw.h;
    free(s).forEach(p => { take(p); out.push({ ...p, z0, z1, height: tw.h, known: false, est: 'tower rule', wall: true, tags: { name: tw.name, historic: 'tower' }, landmark: tw.name || '' }); }); };

  const zone = [...A.map(wl => wl.s.outer), ...L.flatMap(wl => wl.quads.map(q => q.s.outer)), ...towers0.concat(auto).map(tw => oct(tw).outer)].map(box);
  buildings.forEach(b => { const bb = box(b.outer); if (!b.bridge && zone.some(z => meet(z, bb))) take({ outer: b.outer, holes: b.holes || [] }); });
  towers0.filter((t, i) => !towers0.slice(0, i).some(o => dist(o.p, t.p) < Math.max(o.r, t.r))).forEach(tower);
  // Wall outlines: halved across their longest reach until the ground under a piece is even enough.
  A.forEach(wl => {
    const pieces = [], split = s => {
      const r = s.outer, gs = r.flatMap((p, i) => { const q = r[(i + 1) % r.length], k = Math.max(1, Math.ceil(dist(p, q) / 4)); return [...Array(k)].map((_, j) => ground(p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k)); });
      let a = r[0], b = r[0]; for (const p of r) if (dist(r[0], p) > dist(r[0], a)) a = p; b = a; for (const p of r) if (dist(a, p) > dist(a, b)) b = p;
      const z0 = Math.min(...gs), zt = Math.max(...gs), D = dist(a, b);
      if (zt - z0 > 1 && D > 8) {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], u = [(b[0] - a[0]) / D * 2 * D, (b[1] - a[1]) / D * 2 * D], v = [-u[1], u[0]];
        const half = shape([[m[0] + v[0], m[1] + v[1]], [m[0] - v[0], m[1] - v[1]], [m[0] - v[0] + u[0], m[1] - v[1] + u[1]], [m[0] + v[0] + u[0], m[1] + v[1] + u[1]]]);
        [...clip(0, [s], [half]), ...clip(2, [s], [half])].forEach(split); return;
      }
      free(s).forEach(p => pieces.push(wallPiece(p, z0, (zt + z0) / 2 + wl.h, wl)));
    };
    split(wl.s); pieces.forEach(take); out.push(...pieces);
    if (bare(wl)) return;
    // Merlons along the outline's own edges.
    const r = wl.s.outer, d = Math.min(0.8, wl.t * 0.3), teeth = [];
    r.forEach((a, i) => { const b = r[(i + 1) % r.length], len = dist(a, b), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], at = (m, k) => [a[0] + u[0] * m - u[1] * k, a[1] + u[1] * m + u[0] * k];
      for (let m = 0.4; m + 1.4 <= len - 0.2; m += 3.2) { const q = [at(m, 0), at(m + 1.4, 0), at(m + 1.4, d), at(m, d)], t = tooth(pieces, q), bb = box(q);
        if (t && !teeth.some(o => meet(bb, box(o.outer)) && size(clip(0, [t], [o])) > 1e-4)) teeth.push(t); } });
    out.push(...teeth);
  });
  auto.forEach(tw => { const s = oct(tw); if (covered(s, taken) < 0.1 * size([s]) && !out.some(b => b.auto && dist(b.auto, tw.p) < 2 * tw.r)) { const k = out.length; tower(tw); out.slice(k).forEach(b => { b.auto = tw.p; }); } });
  out.forEach(b => { delete b.auto; });
  L.forEach(wl => {
    wl.quads.forEach(q => {
      const gs = q.s.outer.map(p => ground(p[0], p[1])), z0 = Math.min(...gs), top = (Math.max(...gs) + z0) / 2 + wl.h, ps = free(q.s).map(p => wallPiece(p, z0, top, wl));
      ps.forEach(take); out.push(...ps);
      const at = (m, k) => [q.a[0] + q.u[0] * m + q.nn[0] * k, q.a[1] + q.u[1] * m + q.nn[1] * k];
      if (!bare(wl)) for (let m = q.s0 + 1.2; m + 1.4 <= q.s1 - 0.4; m += 3.2) { const t = tooth(ps, [at(m, -1), at(m + 1.4, -1), at(m + 1.4, 1), at(m, 1)]); if (t) out.push(t); }
    });
  });
  return out;
}
// Minarets, bell towers and monuments as solids ({ outer, holes, z0, z1, lod2 } like the wall towers): a shaft and a
// cone or pyramid on top, from ATModel.spire. buildings are the model's solids (to find the mosque or church a tower
// belongs to), heritage the Wikidata items in local metres. Heights, in this order: the OpenStreetMap height; a minaret
// or bell tower next to a mosque or church with a Wikidata height (never lower than the rule); a rule by the span of the
// nearest mosque (minaret 30-45 m) or church (bell tower 20-30 m); a monument only by a height in the data (the tag, or
// a Wikidata item within 25 m) or, when its kind is known (a rider, a statue, an obelisk …), the usual one of the kind, and
// then with the figure of its kind (ATForms.monument); else a 2.5 m marker. A tower inside a building:part minaret, and a monument on a footprint,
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
    // A bell tower on a church ends above its roof.
    const on = !minaret && est !== 'osm' && host && bs.filter(b => inside(sp.p, b.outer) && !['dome', 'tower', 'lantern'].includes(b.role)).reduce((m, b) => Math.max(m, b.z1 - b.zm), 0); if (on && h < on + 4) h = on + 4;
    if (est !== 'osm' && sp.kind === 'bell tower') est = est === 'wikidata' ? est : 'tower rule';
    const cone = minaret ? Math.max(4, h * 0.17) : h * 0.22;
    add(sp.p, h, minaret ? 1.6 : 2.6, cone, minaret ? 12 : 4, est, sp.name, sp.kind);
  });
  const items = monuments.map(m => ({ ...m, wd: null }));
  (heritage || []).forEach(w => { if (w.height > 3 && MONUMENT.test((w.kind || '') + ' ' + (w.name || '')) && w.x != null && !items.some(m => Math.hypot(m.p[0] - w.x, m.p[1] - w.y) < 25)) items.push({ p: [w.x, w.y], h: null, wd: w, name: w.name || '', kind: 'monument', form: window.ATForms ? ATForms.monumentKind({ kind: w.kind }) : null }); });
  items.forEach(m => {
    if (info.some(i => inside(m.p, i.b.outer))) return;
    let h = m.h, est = 'osm';
    if (!h) { const w = m.wd || (heritage || []).find(w => w.height > 3 && w.x != null && Math.hypot(w.x - m.p[0], w.y - m.p[1]) < 25); if (w) { h = w.height; est = 'wikidata'; } }
    if (m.form) {
      if (!h) { h = ATForms.TALL[m.form]; est = 'monument rule'; }
      const { outer, tris } = ATForms.monument(m.form, m.p, h), gs = outer.map(q => ground(q[0], q[1])), z0 = Math.min(...gs), zm = (Math.max(...gs) + z0) / 2;
      out.push({ outer, holes: [], z0, zm, z1: zm + h, height: h, known: est === 'osm', est: est === 'osm' ? null : est, wall: true, spire: 'monument', figure: m.form, lod2: { tris, h }, tags: { name: m.name, historic: 'monument' }, landmark: m.name || '' }); return;
    }
    if (!h) { add(m.p, 2.5, 0.7, 0, 4, 'marker', m.name, 'monument'); return; }
    add(m.p, h, Math.max(0.8, h * 0.05), h * 0.15, 4, est, m.name, 'monument');
  });
  return out;
}

window.ATLand = { oldTown, revetted, coverOf, wallSolids, spireSolids, wallKind, COVER, COVER_NAMES, CODE_RGB, coverClass, paintOrder, ROAD_W, WATERWAY, query, load, parse, assemble, polygons, raster, trees, hash, area, inside };
})();
