// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools Overture Maps reader: buildings (OpenStreetMap plus footprints traced from satellite imagery by Microsoft,
// Google and others), roads and rail, water, land use and land cover, read from Overture's monthly PMTiles with range
// requests (assets/lib/pmtiles.js). Features come back as OpenStreetMap-style elements, so the same parsers read them.
// ATOverture.load(site, half, { themes: ['buildings', 'transportation', 'base'], onStep }) →
//   { release, elements: [{ type, id, tags, geometry | members }], sea: [{ outer, holes }] (lng/lat), counts }
(function () {
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com/';
const FALLBACK = '2026-10-21.0';
const ZOOM = { buildings: 14, transportation: 14, base: 13, places: 14 };
const credit = 'Overture Maps Foundation (ODbL and CDLA Permissive 2.0; buildings include OpenStreetMap and Microsoft, Google and Esri footprints traced from imagery)';

let releaseP = null;
// The newest release folder (tiles/YYYY-MM-DD.N/), from the public bucket listing.
function release() {
  if (!releaseP) releaseP = fetch(BUCKET + '?list-type=2&prefix=tiles/&delimiter=/').then(r => r.ok ? r.text() : '').then(t => {
    const v = [...t.matchAll(/<Prefix>tiles\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/g)].map(m => m[1]).sort();
    return v.length ? v[v.length - 1] : FALLBACK;
  }).catch(() => FALLBACK);
  return releaseP;
}

// ---------- Clipping to a tile, so pieces from neighbouring tiles meet without overlap ----------
function clipRing(r, b) {
  const edges = [[p => p[0] >= b.west, (a, c) => cut(a, c, 0, b.west)], [p => p[0] <= b.east, (a, c) => cut(a, c, 0, b.east)],
    [p => p[1] >= b.south, (a, c) => cut(a, c, 1, b.south)], [p => p[1] <= b.north, (a, c) => cut(a, c, 1, b.north)]];
  let out = r.slice(0, -1);
  for (const [ins, x] of edges) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], c = inp[(i + 1) % inp.length];
      if (ins(c)) { if (!ins(a)) out.push(x(a, c)); out.push(c); } else if (ins(a)) out.push(x(a, c));
    }
    if (!out.length) return [];
  }
  return out.length >= 3 ? [...out, out[0]] : [];
}
function cut(a, c, k, v) { const t = (v - a[k]) / (c[k] - a[k]); return k === 0 ? [v, a[1] + t * (c[1] - a[1])] : [a[0] + t * (c[0] - a[0]), v]; }
function clipLine(l, b) {
  const out = []; let cur = null;
  for (let i = 0; i + 1 < l.length; i++) {
    let [x0, y0] = l[i], [x1, y1] = l[i + 1], t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
    const ok = [[-dx, x0 - b.west], [dx, b.east - x0], [-dy, y0 - b.south], [dy, b.north - y0]].every(([p, q]) => {
      if (p === 0) return q >= 0; const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } return true; });
    if (!ok) { cur = null; continue; }
    const A = [x0 + t0 * dx, y0 + t0 * dy], B = [x0 + t1 * dx, y0 + t1 * dy];
    if (!cur || t0 > 0) { cur = [A]; out.push(cur); }
    cur.push(B); if (t1 < 1) cur = null;
  }
  return out.filter(p => p.length >= 2);
}
const area = r => { let s = 0; for (let i = 0; i + 1 < r.length; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };
const G = r => r.map(([lon, lat]) => ({ lat, lon }));
const json = s => { try { return typeof s === 'string' ? JSON.parse(s) : s; } catch (e) { return null; } };
const flags = s => (json(s) || []).flatMap(f => f.values || []);

// ---------- Overture properties → OpenStreetMap tags ----------
const ROAD = /^(motorway|trunk|primary|secondary|tertiary|residential|service|unclassified|living_street|pedestrian|footway|steps|path|track|cycleway|bridleway)$/;
const RAIL = { standard_gauge: 'rail', narrow_gauge: 'narrow_gauge', light_rail: 'light_rail', subway: 'subway', tram: 'tram', monorail: 'monorail', funicular: 'funicular' };
function segmentTags(p) {
  const f = flags(p.road_flags), t = { name: p['@name'] || '' };
  if (f.includes('is_bridge')) t.bridge = 'yes';
  if (f.includes('is_tunnel')) t.tunnel = 'yes';
  if (p.subtype === 'road') { t.highway = ROAD.test(p.class) ? p.class : 'road'; return t; }
  if (p.subtype === 'rail') { t.railway = RAIL[p.class] || 'rail'; return t; }
  return null;
}
const LANDUSE = /^(farmland|orchard|vineyard|grass|meadow|cemetery|allotments|recreation_ground|village_green|plant_nursery|forest|greenhouse_horticulture)$/;
const LEISURE = /^(park|garden|pitch|golf_course|nature_reserve|playground|dog_park)$/;
const NATURAL = { forest: ['landuse', 'forest'], wood: ['natural', 'wood'], scrub: ['natural', 'scrub'], shrub: ['natural', 'scrub'], heath: ['natural', 'heath'], grass: ['natural', 'grassland'], grassland: ['natural', 'grassland'],
  wetland: ['natural', 'wetland'], marsh: ['natural', 'wetland'], swamp: ['natural', 'wetland'], bog: ['natural', 'wetland'], reedbed: ['natural', 'wetland'], sand: ['natural', 'sand'], beach: ['natural', 'beach'], dune: ['natural', 'sand'],
  bare_rock: ['natural', 'bare_rock'], scree: ['natural', 'scree'], shingle: ['natural', 'beach'] };
const COVER = { forest: ['natural', 'wood'], shrub: ['natural', 'scrub'], grass: ['natural', 'grassland'], crop: ['landuse', 'farmland'], wetland: ['natural', 'wetland'], mangrove: ['natural', 'wetland'] };
const WATERWAY = /^(river|stream|canal|ditch|drain)$/;
function baseTags(layer, p, type) {
  const c = p.class || '', name = p['@name'] || '';
  if (layer === 'land_use') {
    if (LEISURE.test(c)) return { leisure: c, name };
    if (LANDUSE.test(c)) return { landuse: c, name };
    if (c === 'nature_reserve' || p.subtype === 'protected') return null;
    return null;
  }
  if (layer === 'land') {
    if (type === 1) return c === 'tree' ? { natural: 'tree' } : null;
    if (type === 2) return c === 'tree_row' ? { natural: 'tree_row' } : null;
    const m = NATURAL[c]; return m ? { [m[0]]: m[1], name } : null;
  }
  if (layer === 'land_cover') { const m = COVER[p.subtype]; return m ? { [m[0]]: m[1], 'overture:cover': 'yes' } : null; }
  if (layer === 'water') {
    if (type === 2) return WATERWAY.test(c) ? { waterway: c, name, intermittent: p.is_intermittent ? 'yes' : undefined } : null;
    if (type === 3 && !/^(ocean|sea)$/.test(c) && !/^(physical|human_made)$/.test(p.subtype)) return { natural: 'water', name };
  }
  return null;
}
function buildingTags(p) {
  const t = { building: p.class || (p.subtype && p.subtype !== 'outbuilding' ? p.subtype : 'yes'), name: p['@name'] || '', 'overture:source': p['@geometry_source'] || '' };
  if (p.height) t.height = String(p.height);
  if (p.num_floors) t['building:levels'] = String(p.num_floors);
  if (p.min_height) t.min_height = String(p.min_height);
  if (p.roof_shape) t['roof:shape'] = p.roof_shape;
  if (p.roof_height) t['roof:height'] = String(p.roof_height);
  if (p.roof_direction != null) t['roof:direction'] = String(p.roof_direction);
  if (p.roof_orientation) t['roof:orientation'] = p.roof_orientation;
  if (p.subtype === 'religious') { t.amenity = 'place_of_worship'; if (p.class === 'mosque') t.religion = 'muslim'; }
  return t;
}

// Places (points of interest) worth a label: landmarks, heritage, worship, culture, parks, civic buildings; the rest
// (shops, offices, services) are dropped.
const PLACE = /^(landmark|monument|memorial|castle|fort|palace|historic|archaeological|ruin|museum|art_gallery|theatre|theater|opera|concert_hall|cultural_center|library|mosque|church|cathedral|synagogue|temple|place_of_worship|religious|university|college|school|hospital|stadium|sports_complex|park|garden|plaza|square|beach|lighthouse|bridge|harbor|harbour|marina|ferry_terminal|train_station|bus_station|airport|city_hall|town_hall|government|courthouse|tower|viewpoint|lookout|attraction|tourist_attraction|zoo|aquarium|cemetery|market|bazaar)/;
function placeOf(p, lon, lat) {
  const tax = json(p.taxonomy) || {}, cats = [p.basic_category || '', ...(tax.hierarchy || []), tax.primary || ''].join(' ');
  const m = cats.match(PLACE); if (!m) return null;
  const nm = json(p.names), name = p['@name'] || (nm && nm.primary) || ''; if (!name) return null;
  const rank = /landmark|monument|memorial|castle|fort|palace|historic|archaeolog|ruin|museum|mosque|church|cathedral|synagogue|lighthouse|tower|bridge/.test(m[1]) ? 3 : /university|hospital|stadium|park|plaza|square|theat|library|station|terminal|town_hall|city_hall|market|bazaar|beach|harbo|marina/.test(m[1]) ? 2 : 1;
  const many = (nm && nm.common) || {}, en = Array.isArray(many) ? (many.find(x => Array.isArray(x) ? x[0] === 'en' : x && x.key === 'en') || []) : many.en, eng = Array.isArray(en) ? en[1] : en && en.value || en;   // a map, or a list of pairs
  return { name, ...(typeof eng === 'string' && eng ? { en: eng } : {}), kind: m[1].replace(/_/g, ' '), lat, lon, conf: +p.confidence || 0, rank };
}

// Every place as an OpenStreetMap-style point (for tools that read amenities and shops when Overpass is down): the
// category of the place mapped to the usual OSM tag; unmapped categories keep only the name.
const OSMTAG = [
  [/^(restaurant|.*_restaurant)$/, { amenity: 'restaurant' }], [/^(cafe|coffee_shop|tea_room|coffee_roastery)$/, { amenity: 'cafe' }], [/fast_food|burger|pizza|kebab|doner/, { amenity: 'fast_food' }],
  [/bakery|patisserie/, { shop: 'bakery' }], [/supermarket|grocery|hypermarket/, { shop: 'supermarket' }], [/convenience|corner_store|kiosk/, { shop: 'convenience' }],
  [/greengrocer|fruit_and_vegetable|produce/, { shop: 'greengrocer' }], [/butcher/, { shop: 'butcher' }],
  [/kindergarten|preschool|nursery_school/, { amenity: 'kindergarten' }], [/child_care|day_care/, { amenity: 'childcare' }], [/school/, { amenity: 'school' }], [/university|college/, { amenity: 'university' }],
  [/pharmacy|drugstore/, { amenity: 'pharmacy' }], [/^hospital/, { amenity: 'hospital' }], [/clinic|medical_center|health_center/, { amenity: 'clinic' }], [/doctor|physician|dentist/, { amenity: 'doctors' }],
  [/bus_station/, { amenity: 'bus_station' }], [/bus_stop/, { highway: 'bus_stop' }], [/train_station|railway_station|metro_station|subway_station/, { railway: 'station' }], [/tram/, { railway: 'tram_stop' }], [/ferry/, { amenity: 'ferry_terminal' }],
  [/playground/, { leisure: 'playground' }], [/^park|national_park|dog_park/, { leisure: 'park' }], [/garden/, { leisure: 'garden' }],
  [/mosque/, { amenity: 'place_of_worship', religion: 'muslim' }], [/church|cathedral|chapel/, { amenity: 'place_of_worship', religion: 'christian' }], [/synagogue/, { amenity: 'place_of_worship', religion: 'jewish' }], [/place_of_worship|religious|temple/, { amenity: 'place_of_worship' }],
  [/museum/, { tourism: 'museum' }], [/art_gallery/, { tourism: 'gallery' }], [/theatre|theater|opera|concert_hall/, { amenity: 'theatre' }], [/cinema|movie/, { amenity: 'cinema' }], [/library/, { amenity: 'library' }],
  [/hotel|hostel|guest_house/, { tourism: 'hotel' }], [/bank/, { amenity: 'bank' }], [/post_office/, { amenity: 'post_office' }], [/police/, { amenity: 'police' }], [/fire_station/, { amenity: 'fire_station' }],
  [/town_hall|city_hall|government|municipal/, { amenity: 'townhall' }], [/marketplace|farmers_market|bazaar|market$/, { amenity: 'marketplace' }], [/castle|fort/, { historic: 'castle' }], [/monument|memorial/, { historic: 'monument' }],
  [/sports|stadium|gym|fitness/, { leisure: 'sports_centre' }], [/shopping_mall|mall/, { shop: 'mall' }], [/clothing|fashion|shoe/, { shop: 'clothes' }], [/bar$|pub|night_club/, { amenity: 'bar' }]];
function placeTags(p) {
  const tax = json(p.taxonomy) || {}, cats = [p.basic_category || '', tax.primary || '', ...(tax.hierarchy || []).slice().reverse()];
  const nm = json(p.names), name = p['@name'] || (nm && nm.primary) || '';
  for (const c of cats) for (const [re, t] of OSMTAG) if (c && re.test(c)) return { ...t, name, 'overture:category': cats[0] || cats[1] };
  return name ? { name, 'overture:category': cats[0] || cats[1] || '' } : null;
}

async function load(o, half, { themes = ['buildings', 'transportation', 'base'], release: pin = null, allPlaces = false, onStep = () => {} } = {}) {
  const L = ATUtm.local(o), sw = L.ll(-half - 30, -half - 30), ne = L.ll(half + 30, half + 30);
  // A saved project pins its release; Overture keeps recent releases in the bucket for a while, so try it first.
  let rel = await release();
  if (pin && pin !== rel) { try { await ATPmtiles.open(`${BUCKET}tiles/${pin}/${themes[0]}.pmtiles`); rel = pin; } catch (e) { /* gone: use the newest */ } }
  const elements = [], counts = {}, seaPieces = [], landRings = [], landCover = [], places = []; let bathy = false, id = 1;
  for (const theme of themes) {
    const a = await ATPmtiles.open(`${BUCKET}tiles/${rel}/${theme}.pmtiles`), tiles = ATPmtiles.cover(sw.lng, sw.lat, ne.lng, ne.lat, ZOOM[theme]);
    if (tiles.length > 64) throw Object.assign(new Error('too many tiles'), { why: 'The area is too big.' });
    let done = 0;
    await Promise.all(tiles.map(async ([z, x, y]) => {
      const bytes = await ATPmtiles.tile(a, z, x, y); onStep(`${theme} ${++done}/${tiles.length}`); if (!bytes) return;
      const layers = ATPmtiles.decode(bytes, z, x, y), b = ATPmtiles.bounds(z, x, y);
      const poly = (geom, tags) => geom.forEach(rings => {
        const rs = rings.map(r => clipRing(r, b)).filter(r => r.length >= 4); if (!rs.length || rs[0].length < 4) return;
        if (rs.length === 1) elements.push({ type: 'way', id: id++, tags, geometry: G(rs[0]) });
        else elements.push({ type: 'relation', id: id++, tags: { ...tags, type: 'multipolygon' }, members: rs.map((r, i) => ({ type: 'way', role: i ? 'inner' : 'outer', geometry: G(r) })) });
      });
      const line = (geom, tags) => geom.forEach(l => clipLine(l, b).forEach(p => elements.push({ type: 'way', id: id++, tags, geometry: G(p) })));
      if (theme === 'buildings') (layers.building || []).forEach(f => { if (f.type === 3 && !f.props.is_underground) { poly(f.geom, buildingTags(f.props)); const [lon, lat] = f.geom[0][0][0], [px, py] = L.xy(lat, lon); if (Math.abs(px) <= half && Math.abs(py) <= half) counts.buildings = (counts.buildings || 0) + 1; } });
      if (theme === 'transportation') (layers.segment || []).forEach(f => { const t = f.type === 2 && segmentTags(f.props); if (t) { line(f.geom, t); counts.roads = (counts.roads || 0) + 1; } });
      if (theme === 'places') (layers.place || []).forEach(f => { if (f.type !== 1) return; f.geom.forEach(([lon, lat]) => {
        if (lon < b.west || lon >= b.east || lat <= b.south || lat > b.north) return;
        const pl = placeOf(f.props, lon, lat); if (pl && pl.conf >= 0.5) places.push(pl);
        if (allPlaces && (+f.props.confidence || 0) >= 0.4) { const t = placeTags(f.props); if (t) elements.push({ type: 'node', id: id++, lat, lon, tags: t }); }
      }); counts.places = places.length; });
      if (theme === 'base') {
        // ESA WorldCover 2021 as Overture's land_cover (simplified polygons), kept apart for the comparison map.
        (layers.land_cover || []).forEach(f => { if (f.type === 3) f.geom.forEach(rings => { const rs = rings.map(r => clipRing(r, b)).filter(r => r.length >= 4); if (rs.length) landCover.push({ cls: f.props.subtype, outer: rs[0], holes: rs.slice(1) }); }); });
        ['land_use', 'land', 'land_cover', 'water'].forEach(ln => (layers[ln] || []).forEach(f => {
          const t = baseTags(ln, f.props, f.type); if (!t) return;
          if (f.type === 1) f.geom.forEach(([lon, lat]) => { if (lon >= b.west && lon < b.east && lat > b.south && lat <= b.north) elements.push({ type: 'node', id: id++, lat, lon, tags: t }); });
          else if (f.type === 2) line(f.geom, t); else poly(f.geom, t);
          counts[ln] = (counts[ln] || 0) + 1;
        }));
        (layers.water || []).forEach(f => { if (f.type === 3 && /^(ocean|sea)$/.test(f.props.class || '')) f.geom.forEach(rings => { const rs = rings.map(r => clipRing(r, b)).filter(r => r.length >= 4); if (rs.length) seaPieces.push({ outer: rs[0], holes: rs.slice(1) }); }); });
        if ((layers.bathymetry || []).length) bathy = true;
        (layers.land || []).forEach(f => { if (f.type === 3 && f.props.subtype === 'land') f.geom.forEach(rings => { const r = clipRing(rings[0], b); if (r.length >= 4) landRings.push(r, ...rings.slice(1).map(h => clipRing(h, b)).filter(h => h.length >= 4)); }); });
      }
    }));
  }
  // Sea: Overture's ocean polygons, else (along coasts mapped only as land) the square minus the land polygons.
  let sea = seaPieces;
  if (!sea.length && bathy && landRings.length) sea = [{ outer: [[sw.lng, sw.lat], [ne.lng, sw.lat], [ne.lng, ne.lat], [sw.lng, ne.lat], [sw.lng, sw.lat]], holes: landRings }];
  return { release: rel, elements, sea, counts, credit, landCover, places };
}

window.ATOverture = { load, release, credit, clipRing, clipLine, area, placeTags };
})();
