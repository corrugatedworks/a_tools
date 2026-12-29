// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: what is loaded from OpenStreetMap, and how it is sorted: the use of a building, its floors, streets, stops,
// open spaces and landmarks, in metres around the middle of the area.

// ---------- The use of a building ----------
const LU = [
  ['residential', 'Residential'], ['mixed', 'Residential with shops'], ['commercial', 'Commercial, retail, food'],
  ['office', 'Office'], ['education', 'Education'], ['health', 'Health'], ['religious', 'Religious'],
  ['civic', 'Public, civic, culture'], ['hotel', 'Hotel, tourism'], ['industrial', 'Industrial, storage'],
  ['transport', 'Transport, parking'], ['sport', 'Sport'], ['unknown', 'Use not in OpenStreetMap']
];
const LUN = Object.fromEntries(LU);
const RES = /^(house|residential|apartments|detached|semidetached_house|terrace|dormitory|bungalow|farm|cabin)$/;
function classify(t) {
  const b = t.building || '', a = t.amenity || '';
  if (/^(school|university|college|kindergarten)$/.test(b) || /^(school|university|college|kindergarten)$/.test(a)) return 'education';
  if (b === 'hospital' || /^(hospital|clinic|doctors)$/.test(a)) return 'health';
  if (/^(mosque|church|chapel|cathedral|synagogue|temple|religious|shrine)$/.test(b) || a === 'place_of_worship') return 'religious';
  if (/^(public|civic|government|townhall|museum|library)$/.test(b) || /^(townhall|courthouse|police|fire_station|library|theatre|cinema|arts_centre|community_centre|post_office|social_facility)$/.test(a) || t.tourism === 'museum' || t.office === 'government') return 'civic';
  if (b === 'hotel' || /^(hotel|hostel|guest_house|motel)$/.test(t.tourism || '')) return 'hotel';
  if (/^(industrial|warehouse|factory|manufacture|storage_tank|hangar)$/.test(b)) return 'industrial';
  if (/^(train_station|transportation|parking|garage|garages)$/.test(b) || /^(parking|bus_station|ferry_terminal)$/.test(a)) return 'transport';
  if (/^(sports_hall|stadium|sports_centre)$/.test(b) || /^(sports_centre|stadium)$/.test(t.leisure || '')) return 'sport';
  if (b === 'office' || t.office) return 'office';
  if (/^(commercial|retail|kiosk|supermarket|shop)$/.test(b) || t.shop || /^(restaurant|cafe|bar|fast_food|marketplace|bank|pub)$/.test(a)) return RES.test(b) ? 'mixed' : 'commercial';
  if (RES.test(b)) return 'residential';
  return 'unknown';
}
// What a landmark is, in plain words. A church with a garden or a famous one is a church first.
const FAITH = { muslim: 'mosque', christian: 'church', jewish: 'synagogue', buddhist: 'Buddhist temple', hindu: 'Hindu temple', sikh: 'gurdwara', shinto: 'shrine' };
const KIND = { townhall: 'town hall', arts_centre: 'arts centre', concert_hall: 'concert hall', attraction: 'sight', wayside_shrine: 'shrine', building: '', heritage: '', architecture: '', yes: '', no: '' };
const PLAIN = /^(yes|office|apartments|residential|house|commercial|retail|public|civic)$/;   // says nothing about a landmark
function kindOf(t, square) {
  const word = v => (v in KIND ? KIND[v] : String(v || '').replace(/_/g, ' ')), b = t.building || '';
  const own = t.amenity === 'place_of_worship' ? (/^(mosque|church|chapel|cathedral|synagogue|temple|shrine|monastery)$/.test(b) ? b : FAITH[t.religion] || 'place of worship') : '';
  const civic = /^(townhall|theatre|arts_centre|library|university|courthouse|concert_hall)$/.test(t.amenity || '') ? word(t.amenity) : '', see = /^(museum|gallery|viewpoint)$/.test(t.tourism || '') ? t.tourism : '';
  const what = own || word(t.historic) || civic || see || (t.tourism === 'artwork' ? word(t.artwork_type) : '') || word(t.man_made) || (square ? 'square' : '') || word(t.leisure) || word(t.tourism) || word(t.amenity) || (PLAIN.test(b) ? '' : word(b)) || 'building';
  return t.historic && t.historic !== 'no' ? 'historic ' + what : t.heritage ? 'listed ' + what : what;
}
const POI_COM = t => t.shop || /^(restaurant|cafe|bar|fast_food|bank|pharmacy|pub)$/.test(t.amenity || '') || t.office;
// Distances in a straight line: to a stop, and to a public green space of half a hectare or more (WHO Europe, 2017).
const TO_STOP = 400, TO_GREEN = 300, GREEN_MIN = 5000, PUBLIC_GREEN = /^(park|garden|nature_reserve|common|recreation_ground|village_green|forest|wood)$/;

// ---------- The question to OpenStreetMap ----------
// Stops and public green spaces are asked for a little further out, because people walk over the edge of the sheet.
function query(o, w, h) {
  const bb = more => { const dLat = (h / 2 * 1.05 + more) / ATUtm.mpd(o.lat)[1], dLng = (w / 2 * 1.05 + more) / ATUtm.mpd(o.lat)[0]; return [o.lat - dLat, o.lng - dLng, o.lat + dLat, o.lng + dLng].map(x => x.toFixed(6)).join(','); };
  const far = `(${bb(TO_STOP)})`;
  return `[out:json][timeout:120][bbox:${bb(0)}];
    (nwr["building"];way["highway"];way["railway"~"^(rail|tram|subway|light_rail|narrow_gauge)$"];
     node["highway"="bus_stop"]${far};node["public_transport"]${far};node["railway"~"^(station|halt|tram_stop|subway_entrance)$"]${far};nwr["amenity"~"^(ferry_terminal|bus_station)$"]${far};
     nwr["leisure"~"^(park|garden|nature_reserve|common|recreation_ground)$"]${far};nwr["landuse"~"^(forest|recreation_ground|village_green)$"]${far};nwr["natural"="wood"]${far};
     nwr["landuse"];nwr["leisure"];nwr["natural"~"^(water|wood|scrub|grassland|beach|tree|tree_row)$"];nwr["place"="square"];nwr["waterway"="riverbank"];
     nwr["historic"];nwr["heritage"];way["natural"="coastline"];nwr["amenity"~"^(place_of_worship|townhall|theatre|arts_centre|library|university|courthouse|concert_hall)$"]["name"];nwr["tourism"~"^(attraction|museum|viewpoint|artwork|gallery)$"];nwr["man_made"~"^(tower|lighthouse)$"];
     node["amenity"];node["shop"];node["office"];); out geom;`;
}

// ---------- Sorting ----------
const boxOf = r => boundsOf(r), inBox = (p, q, d = 0) => p[0] >= q[0] - d && p[0] <= q[1] + d && p[1] >= q[2] - d && p[1] <= q[3] + d;
const pause = () => new Promise(r => setTimeout(r));
// j: the answer; o: the site; w, h: the metres that were asked for; a: the area. The page stays awake: it rests after each part.
async function build(j, o, w, h, a, ghsl, pop, tell = () => {}) {
  const P = g => ATFabric.xy(g.lat, g.lon, o), still = g => (g ? g : null);
  const rings = el => (el.type === 'way' ? (el.geometry ? [el.geometry.filter(still).map(P)] : []) : outline(el)).filter(r => r.length > 2);
  // A large outline (a river, a park) is often stored in pieces: they are joined, the outer edges first and then the holes.
  const outline = el => [false, true].flatMap(inner => ATFabric.joinRings((el.members || []).filter(m => m.geometry && (m.role === 'inner') === inner).map(m => m.geometry.filter(still)))).map(g => g.map(P));
  const mid = r => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
  const ring = ringOf(a), rb = boxOf(ring), inArea = p => p && inBox(p, rb) && (a.t === 'square' || a.t === 'rect' || ATFabric.inside(p, ring));
  const D = { o, w, h, area: a, ring, inArea, m2: m2(a), ghsl: !!ghsl, coast: [], buildings: [], landuse: [], green: [], water: [], squares: [], roads: [], rails: [], stops: [], trees: [], marks: [], pois: [] };
  let turn = 0;
  for (const el of j.elements) {
    if (!(++turn % 4000)) { tell(0.5 * turn / j.elements.length); await pause(); }
    const t = el.tags || {};
    if (el.type === 'node') {
      const p = P(el);
      if (t.highway === 'bus_stop' || t.public_transport === 'platform' || t.public_transport === 'stop_position' || /^(station|halt|tram_stop|subway_entrance)$/.test(t.railway || '') || /^(ferry_terminal|bus_station)$/.test(t.amenity || '')) {
        const kind = /ferry/.test(t.amenity || '') || t.ferry === 'yes' ? 'ferry' : t.railway === 'subway_entrance' || t.subway === 'yes' || t.station === 'subway' ? 'metro'
          : t.railway === 'tram_stop' || t.tram === 'yes' ? 'tram' : /station|halt/.test(t.railway || '') || t.train === 'yes' ? 'rail' : t.share_taxi === 'yes' || /dolmu/i.test(t.name || '') ? 'dolmus' : 'bus';
        if (!(t.public_transport === 'stop_position' && kind === 'bus')) D.stops.push({ p, kind, name: t.name || '' });   // the platform is enough for buses
        else continue;
      }
      if (t.natural === 'tree') D.trees.push(p);
      if (POI_COM(t) || t.amenity) D.pois.push({ p, t });
    }
    const rs = el.type === 'node' ? [] : rings(el);
    if (t.building) { if (rs.length) D.buildings.push({ r: rs, t, c: mid(rs[0]), id: `${el.type}/${el.id}` }); }
    else if (t.highway && el.type === 'way' && el.geometry) {
      if (t.area === 'yes' && t.highway === 'pedestrian') D.squares.push({ r: rs, t });
      else D.roads.push({ line: el.geometry.filter(still).map(P), k: t.highway, t });
    }
    else if (t.railway && el.type === 'way' && el.geometry) D.rails.push({ line: el.geometry.filter(still).map(P), k: t.railway });
    else if (t.place === 'square') { if (el.type !== 'node') D.squares.push({ r: rs, t }); }
    else if (t.natural === 'coastline' && el.geometry) D.coast.push(el.geometry.filter(still).map(P));
    else if (t.natural === 'water' || t.waterway === 'riverbank' || t.landuse === 'reservoir' || t.landuse === 'basin') D.water.push({ r: rs, t });
    else if (/^(park|garden|playground|pitch|nature_reserve|common|dog_park|recreation_ground)$/.test(t.leisure || '') || /^(grass|forest|recreation_ground|cemetery|meadow|village_green|allotments)$/.test(t.landuse || '') || /^(wood|scrub|grassland|beach)$/.test(t.natural || '')) D.green.push({ r: rs, t, kind: t.leisure || t.landuse || t.natural });
    else if (t.landuse) D.landuse.push({ r: rs, t, kind: t.landuse });
    if (t.natural === 'tree_row' && el.geometry) el.geometry.forEach((g, i) => i % 2 || !g || D.trees.push(P(g)));
    const civic = /^(place_of_worship|townhall|theatre|arts_centre|library|university|courthouse|concert_hall)$/.test(t.amenity || '');
    // Squares and named parks of half a hectare or more are landmarks too (Kızılay had none: Güvenpark, Kızılay Meydanı).
    const square = t.place === 'square' || (t.highway === 'pedestrian' && t.area === 'yes'), park = /^(park|garden)$/.test(t.leisure || '') && rs.length && Math.abs(ATFabric.signedArea(rs[0])) >= 5000;
    // A Wikidata or Wikipedia entry only lifts places that already qualify (otherwise hotels, party offices and the strait won).
    // Of the works of art only statues and the like are places to find the way by: a mural or a mosaic is not.
    const wiki = !!(t.wikidata || t.wikipedia), statue = t.tourism === 'artwork' && /^(statue|sculpture|monument|obelisk|fountain|installation)$/.test(t.artwork_type || '');
    if ((t.historic || t.heritage || /^(attraction|museum|viewpoint|gallery)$/.test(t.tourism || '') || statue || /^(tower|lighthouse)$/.test(t.man_made || '') || civic || square || park) && t.name && !ATFabric.genericName(t.name) && !t.natural) {
      const base = t.heritage || t.historic ? 3 : t.tourism || t.man_made ? 2 : square || park ? 1.5 : 1;
      const c = el.type === 'node' ? P(el) : rs.length ? mid(rs[0]) : null; if (inArea(c)) D.marks.push({ p: c, name: t.name, rank: base + (wiki ? 1.5 : 0),
        kind: kindOf(t, square), listed: !!(t.heritage || t['heritage:operator']), wd: t.wikidata || '' });
    }
  }
  // Only what reaches the sheet; green spaces and stops further out stay for the distances.
  const near = r => { const q = boxOf(r); return q[1] > -w / 2 - 25 && q[0] < w / 2 + 25 && q[3] > -h / 2 - 25 && q[2] < h / 2 + 25; };
  D.buildings = D.buildings.filter(b => { b.box = boxOf(b.r[0]); return near(b.r[0]); }); for (const l of [D.green, D.squares, D.water, D.landuse]) for (let i = l.length; i--;) { if (!l[i].r.length) l.splice(i, 1); else l[i].box = boxOf(l[i].r.flat()); }
  // Buildings: class from their own tags, then shops inside a residential building make it mixed, then landuse below fills the gaps.
  const of = re => D.landuse.filter(l => re.test(l.kind)), resLU = of(/^residential$/), indLU = of(/industrial|railway|port/), comLU = of(/commercial|retail/);
  const inAny = (p, list) => list.some(l => inBox(p, l.box) && l.r.some(r => ATFabric.inside(p, r)));
  const G = 50, grid = new Map(), cell = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
  D.buildings.forEach(b => { for (let x = Math.floor(b.box[0] / G); x <= Math.floor(b.box[1] / G); x++) for (let y = Math.floor(b.box[2] / G); y <= Math.floor(b.box[3] / G); y++) { const k = x + ',' + y; (grid.get(k) || grid.set(k, []).get(k)).push(b); } });
  D.pois.filter(x => POI_COM(x.t)).forEach(x => { const b = (grid.get(cell(...x.p)) || []).find(b => inBox(x.p, b.box) && ATFabric.inside(x.p, b.r[0])); if (b) b.shops = (b.shops || 0) + 1; });
  tell(0.6); await pause(); turn = 0;
  for (const b of D.buildings) {
    if (!(++turn % 3000)) { tell(0.6 + 0.2 * turn / D.buildings.length); await pause(); }
    let c = classify(b.t); const own = c !== 'unknown';
    if ((c === 'residential' || c === 'unknown') && b.shops) c = c === 'residential' || inAny(b.c, resLU) ? 'mixed' : 'commercial';
    if (c === 'unknown') c = inAny(b.c, resLU) ? 'residential' : inAny(b.c, indLU) ? 'industrial' : inAny(b.c, comLU) ? 'commercial' : 'unknown';
    // Not from the building: from the land use drawn around it. The maps and the numbers say so.
    b.cls = c; b.guess = !own && c !== 'unknown' && !(c === 'commercial' && b.shops); b.area = Math.abs(ATFabric.signedArea(b.r[0])) - b.r.slice(1).reduce((s, r) => s + (ATFabric.inside(r[0], b.r[0]) ? Math.abs(ATFabric.signedArea(r)) : -Math.abs(ATFabric.signedArea(r))), 0); b.in = inArea(b.c);
    const lv = parseFloat(String(b.t['building:levels'] || '').replace(',', '.')), hh = parseFloat(String(b.t.height || '').replace(',', '.'));
    b.fl = lv > 0 ? Math.max(1, Math.round(lv + (parseFloat(b.t['roof:levels']) || 0))) : hh > 0 ? Math.max(1, Math.round(hh / 3)) : null;
    if (b.fl == null && ghsl) { const g = ghsl.at(b.c[0], b.c[1]); if (g > 0) { b.fl = Math.max(1, Math.round(ATFabric.estimate(b.t, b.area, b.c[0] * 7 + b.c[1], g, 9, 3) / 3)); b.flEst = true; } }
  }
  // Mapping gaps: share of 90 m cells GHSL calls built that hold no building of OpenStreetMap. Then the floor area ratio is a minimum.
  if (ghsl) { const has = new Set(D.buildings.map(b => Math.round(b.c[0] / 90) + ',' + Math.round(b.c[1] / 90))); let built = 0, empty = 0; for (let x = Math.ceil(rb[0] / 90); x * 90 < rb[1]; x++) for (let y = Math.ceil(rb[2] / 90); y * 90 < rb[3]; y++) if (inArea([x * 90, y * 90]) && ghsl.at(x * 90, y * 90) > 0) { built++; if (!has.has(x + ',' + y)) empty++; }
    D.gap = built >= 4 ? empty / built : 0; }
  // Stops of the same kind and name within 40 m are one (platforms on both sides of a street).
  D.stopsU = []; D.stops.forEach(s => { if (!D.stopsU.some(u => u.kind === s.kind && u.name === s.name && Math.hypot(u.p[0] - s.p[0], u.p[1] - s.p[1]) < 40)) D.stopsU.push(s); });
  tell(0.8); await pause(); turn = 0;
  const parks = D.green.filter(g => PUBLIC_GREEN.test(g.kind) && g.t.access !== 'private' && Math.abs(ATFabric.signedArea(g.r[0])) >= GREEN_MIN);
  const toRing = (p, r) => { let m = Infinity; for (let i = 0; i < r.length; i++) { const u = r[i], v = r[(i + 1) % r.length], dx = v[0] - u[0], dy = v[1] - u[1], q = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(p[0] - u[0] - q * dx, p[1] - u[1] - q * dy)); } return m; };
  for (const b of D.buildings) {
    if (!(++turn % 1000)) { tell(0.8 + 0.15 * turn / D.buildings.length); await pause(); }
    b.stop = D.stopsU.some(s => Math.hypot(s.p[0] - b.c[0], s.p[1] - b.c[1]) <= TO_STOP);
    b.green = parks.some(g => inBox(b.c, g.box, TO_GREEN) && g.r.some(r => ATFabric.inside(b.c, r) || toRing(b.c, r) <= TO_GREEN));
  }
  D.parks = parks.length;
  // The 30 most notable landmarks (heritage and Wikidata entries first, then attractions, squares and parks, then civic buildings),
  // as many as the legend can name, numbered from the top, left to right.
  const seen = new Set(); D.marks = D.marks.sort((x, y) => y.rank - x.rank).filter(m => { const k = m.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30)
    .sort((x, y) => x.p[1] === y.p[1] ? x.p[0] - y.p[0] : y.p[1] - x.p[1]);
  // Sea from the coastline (land on the left), closed along the edge; seaRings works on a square, so scale to it and back.
  const sx = w / 2, sy = h / 2;
  ATFabric.seaRings(D.coast.map(l => l.map(([x, y]) => [x / sx, y / sy])), 1).forEach(s => {
    const r = [s.outer, ...s.holes].map(q => q.map(([x, y]) => [x * sx, y * sy])); D.water.push({ r, box: boxOf(r[0]), t: { natural: 'sea' } });
  });
  D.N = numbers(D, pop); return D;
}
