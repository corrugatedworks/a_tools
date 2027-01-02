// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools urban fabric library: buildings, roads, water and green space from OpenStreetMap (Overpass),
// drawn as a 1000 × 1000 figure-ground. Used by tools/figure-ground and tools/site-sheet.
(function () {
const rad = Math.PI / 180;

// Square area of half-size R metres around the site, in local metres (y up).
async function load(site, R) {
  const dLat = R / ATUtm.mpd(site.lat)[1], dLng = R / ATUtm.mpd(site.lat)[0];
  const bb = [site.lat - dLat, site.lng - dLng, site.lat + dLat, site.lng + dLng].map(x => x.toFixed(6)).join(',');
  const q = `[out:json][timeout:60][bbox:${bb}];
    (way["building"];relation["building"]["type"="multipolygon"];)->.b; .b out geom;
    way["highway"]["highway"!~"^(proposed|construction|platform|corridor|elevator|steps)$"]; out geom;
    (way["natural"="water"];relation["natural"="water"];way["waterway"="riverbank"];way["natural"="coastline"];)->.w; .w out geom;
    (way["leisure"~"^(park|garden|playground|pitch)$"];way["landuse"~"^(grass|forest|recreation_ground|cemetery|meadow)$"];relation["leisure"="park"];)->.g; .g out geom;`;
  const j = await ATools.overpass(q, 60000, { merge: true }), geo = parse(j, site, R);
  geo.raw = j;   // kept so callers can build masses from the same download
  return geo;
}

function parse(j, site, R) {
  const xy = (lat, lng) => [(lng - site.lng) * ATUtm.mpd(site.lat)[0], (lat - site.lat) * ATUtm.mpd(site.lat)[1]];
  const rings = el => el.type === 'way'
    ? (el.geometry ? [el.geometry.map(g => xy(g.lat, g.lon))] : [])
    : (el.members || []).filter(m => m.geometry).map(m => m.geometry.map(g => xy(g.lat, g.lon)));
  const out = { R, buildings: [], roads: [], water: [], coast: [], green: [] };
  j.elements.forEach(el => {
    const t = el.tags || {};
    if (t.building) { if (!underground(t)) out.buildings.push(rings(el)); }
    else if (t.highway) out.roads.push({ line: rings(el)[0], kind: t.highway });
    else if (t.natural === 'coastline') out.coast.push(rings(el)[0]);
    else if (t.natural === 'water' || t.waterway) out.water.push(rings(el));
    else out.green.push(rings(el));
  });
  return out;
}

function area(ring) { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); }

const ROAD_W = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3.2, residential: 2.4, unclassified: 2.4, service: 1.4,
                 living_street: 2, pedestrian: 2, footway: .9, path: .9, cycleway: .9, track: 1 };

// Inner markup for <svg viewBox="0 0 1000 1000">. style: figure | inverse | context.
function svg(geo, { style = 'figure', roads = true, water = true, green = true, site = true, id = 'fg' } = {}) {
  const R = geo.R, S = 1000 / (2 * R);
  const P = ([x, y]) => ((x + R) * S).toFixed(1) + ',' + ((R - y) * S).toFixed(1);
  const path = rs => rs.filter(r => r && r.length > 2).map(r => 'M' + r.map(P).join('L') + 'Z').join('');
  const line = r => r && r.length > 1 ? 'M' + r.map(P).join('L') : '';
  const inv = style === 'inverse';
  const bg = inv ? '#111' : '#fff', fig = inv ? '#fff' : '#111';
  const ctx = style === 'context';
  let s = `<defs><clipPath id="${id}-clip"><rect width="1000" height="1000"/></clipPath></defs><rect width="1000" height="1000" fill="${bg}"/><g clip-path="url(#${id}-clip)">`;
  if (green) s += `<g id="green" fill="${inv ? '#2d3a26' : '#dfe8d6'}">${geo.green.map(g => `<path d="${path(g)}" fill-rule="evenodd"/>`).join('')}</g>`;
  if (water) s += `<g id="water" fill="${inv ? '#1d2c3a' : '#d6e3ee'}">${geo.water.map(g => `<path d="${path(g)}" fill-rule="evenodd"/>`).join('')}</g>` +
    `<g id="coast" fill="none" stroke="${inv ? '#4a6a8a' : '#8fb0cc'}" stroke-width="1.2">${geo.coast.map(c => `<path d="${line(c)}"/>`).join('')}</g>`;
  if (roads) s += `<g id="roads" fill="none" stroke="${inv ? '#555' : '#c9c6bd'}" stroke-linecap="round" stroke-linejoin="round">` +
    geo.roads.map(r => `<path d="${line(r.line)}" stroke-width="${((ROAD_W[r.kind] || 1.2) * (500 / R)).toFixed(2)}"/>`).join('') + '</g>';
  s += `<g id="buildings" fill="${ctx ? '#b8b4aa' : fig}">${geo.buildings.map(b => `<path d="${path(b)}" fill-rule="evenodd"/>`).join('')}</g>`;
  if (site) s += `<g id="site"><circle cx="500" cy="500" r="${Math.max(10, 40 * 500 / R)}" fill="none" stroke="#c8553d" stroke-width="3"/><circle cx="500" cy="500" r="4" fill="#c8553d"/></g>`;
  s += '</g>';
  // scale bar + north arrow
  const bar = R >= 1000 ? 500 : R >= 500 ? 200 : 100, bw = bar * S, ink = inv ? '#fff' : '#111';
  s += `<g font-family="Inter, sans-serif" fill="${ink}"><rect x="30" y="952" width="${bw}" height="6" fill="${ink}"/><rect x="${30 + bw / 2}" y="952" width="${bw / 2}" height="6" fill="${bg}" stroke="${ink}" stroke-width="1"/>` +
       `<text x="30" y="944" font-size="14">0</text><text x="${30 + bw}" y="944" font-size="14" text-anchor="end">${bar} m</text>` +
       `<path d="M960 30 L972 66 L960 58 L948 66 Z" fill="${ink}"/><text x="960" y="86" font-size="14" text-anchor="middle" font-weight="600">N</text>` +
       `<text x="970" y="958" font-size="11" text-anchor="end" opacity=".7">© OpenStreetMap contributors</text></g>`;
  return s;
}

// Building count, built coverage (0–1), median footprint (m²) and grain label.
function stats(geo) {
  const areas = geo.buildings.map(b => b.reduce((a, r, i) => a + (i === 0 ? area(r) : -area(r)), 0)).filter(a => a > 4).sort((a, b) => a - b);
  const total = areas.reduce((a, b) => a + b, 0), median = areas[Math.floor(areas.length / 2)] || 0;
  return { count: areas.length, coverage: total / (4 * geo.R * geo.R), median,
    grain: !median ? '–' : median < 150 ? 'Fine' : median < 600 ? 'Medium' : 'Coarse' };
}

// ---------- Building masses (footprint + height) for 3D and shadow tools ----------
const xy = (lat, lng, o) => [(lng - o.lng) * ATUtm.mpd(o.lat)[0], (lat - o.lat) * ATUtm.mpd(o.lat)[1]];
const num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) ? n : null; };
function signedArea(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
// Drop the closing duplicate point and orient: outer rings counter-clockwise, holes clockwise.
function clean(r, ccw) {
  r = r.slice(); if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  if ((signedArea(r) > 0) !== ccw) r.reverse();
  return r;
}
function inside(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
function osmHeight(t, defH, floorH) {
  const h = num(t.height);
  if (h) return { h, known: true };
  const lv = num(t['building:levels']);
  if (lv) return { h: (lv + (num(t['roof:levels']) || 0)) * floorH, known: true };
  return { h: defH, known: false };
}

// Height for a building with no height in OSM. Type defaults for monuments and small buildings first, then the
// GHSL average building height of its 90 m cell (g, metres, 0 when unknown) scaled by footprint area a, with ±1 floor
// of jitter from the id so blocks don't look uniform; else defH. Returns metres.
// A name that only repeats the feature type ("feribot", "cami", "park") is not a landmark name.
const GENERIC = /^(feribot|ferry|iskele|pier|cami|camii|mescit|mosque|kilise|church|park|parkı|otopark|parking|meydan|meydanı|square|okul|school|kütüphane|library|müze|museum|kule|tower|anıt|monument|memorial|çeşme|fountain|heykel|statue|büst|bust|türbe|tomb|mezarlık|cemetery|bahçe|garden|playground|oyun parkı|çay bahçesi|wc|tuvalet|toilets)$/i;
function genericName(n = '') { const s = n.trim().toLocaleLowerCase('tr'); return GENERIC.test(s) || (/^[a-zçğıöşüâîû]+$/.test(n.trim()) && n.trim().length < 12); }

// bin (from ATGhsl.classes .of, the 10 m GHS-BUILT-C class under the footprint) bounds the result to its height band;
// with no GHSL-H average it gives the floors on its own (the middle of the band, ±1 floor).
function estimate(t, a, id, g, defH, floorH = 3, bin = null) {
  const tt = t['tower:type'] || '';
  if (tt === 'minaret' || t['building:part'] === 'minaret') return 45;
  if (t.man_made === 'tower' || t.building === 'tower') return tt === 'clock' ? 18 : /^(bell_tower|campanile)$/.test(tt) ? 22 : 14;
  if (t.historic === 'castle' || t.building === 'castle') return 20;
  if (t.building === 'mosque' || (t.amenity === 'place_of_worship' && t.religion === 'muslim')) return Math.round(Math.min(24, Math.max(9, 4 + Math.sqrt(a) * 0.2)));
  if (/^(church|cathedral|chapel|synagogue)$/.test(t.building || '')) return Math.round(areaHeight('church', a));   // (as the landmark rule: the same whether Wikidata answers or not)
  if (/^(garage|garages|shed|kiosk|roof|hut|carport)$/.test(t.building || '')) return Math.min(3, defH);
  if (!(g > 0) && !bin) return defH;
  const r = Math.abs(Math.round(+String(id).replace(/\D/g, '').slice(-6) || 0)) % 3;
  let fl;
  if (g > 0) {
    const k = a < 50 ? 0.6 : a < 150 ? 0.9 : a < 600 ? 1 : 1.1;
    fl = Math.max(a >= 80 ? 2 : 1, Math.round(Math.min(12, Math.max(1, g / 3.1 * k))) + r - 1);
    // Under 5 m GHSL averages houses with empty ground (villages read about 3 m): a house there is two storeys.
    if (g < 5) fl = a >= 40 ? 2 : 1;
  } else fl = bandFloors(bin, floorH, a, r);
  fl = inBand(fl, bin, floorH);
  if (/^(house|bungalow|detached|semidetached_house)$/.test(t.building || '')) fl = Math.min(fl, 2);
  return fl * floorH;
}
// What an outline with seats in it is, from everything the map says about it and not from `building` alone: 'stadium', 'arena' (an
// amphitheatre, seats all around), 'theatre' (an antique one, seats on three sides), or null.
function venue(t) {
  const B = t.building || ''; if (!B || B === 'no') return null; const said = (re, ...k) => k.some(v => re.test(v || ''));
  if (said(/^amphitheatre$/, B, t.historic, t.archaeological_site, t.ruins, t.leisure)) return 'arena';
  if (said(/^(theatre|odeon)$/, t.historic, t.archaeological_site, t.ruins) || ((t.amenity === 'theatre' || /^(yes|theatre)$/.test(B)) && said(/^(amphi|amphitheatre|antique|ancient|roman|greek)$/, t['theatre:type']))) return 'theatre';
  return said(/^(stadium|arena)$/, B, t['building:use']) || t.leisure === 'stadium' ? 'stadium' : null;
}
// The usual height of a building of a kind that a satellite average says nothing about, or null. Tanks, chimneys and
// cooling towers go with their diameter, a stadium with the length of its outline. a: the area, ring: the outline.
function kindHeight(t, a, ring = null) {
  const B = t.building || '', M = t.man_made || '', is = (...k) => k.includes(B) || k.includes(M), d = 2 * Math.sqrt(a / Math.PI), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  if (is('lighthouse')) return 22; if (is('water_tower')) return 32; if (is('wind_turbine')) return 80; if (is('windmill')) return 11;
  if (is('chimney')) return a > 0 ? Math.round(clamp(12 * d, 10, 180)) : 30;
  if (is('cooling_tower')) return a > 0 ? Math.round(clamp(1.3 * d, 8, 180)) : 80;
  if (is('storage_tank', 'gasometer')) return a > 0 ? Math.round(clamp(0.9 * d, 3, 12)) : 9;
  if (is('silo')) return 14; if (B === 'greenhouse') return 4; if (is('bunker', 'bunker_silo')) return 3; if (B === 'houseboat') return 4; if (B === 'hangar') return a < 400 ? 6 : 10;
  if (B === 'grandstand' && a < 200) return 3; if (B === 'roof' && a >= 150) return 4.5;
  const V = ring && venue(t); if (V === 'arena' && a >= 800) { const o = obb(ring); return o ? Math.round(clamp(0.16 * 2 * o.hl, 6, 45)) : null; } if (V === 'theatre' && t['theatre:type'] && a >= 800) return Math.round(clamp(0.17 * 2 * Math.sqrt(a), 6, 24));
  if (V === 'stadium' && (B === 'stadium' || a >= 4000)) { const o = obb(ring); return o ? Math.round(clamp(0.12 * 2 * Math.max(o.hl, o.hw), 10, 35)) : null; }
  return null;
}
// Floors a GHS-BUILT-C height band allows: ≤3 m one, 3–6 m one or two, 6–15 m two to five (3 m floors)…
function band(bin, floorH = 3) {
  const lo = Math.max(1, Math.ceil(bin.lo / floorH - 0.05)), hi = bin.hi === Infinity ? Infinity : Math.max(lo, Math.floor(bin.hi / floorH + 0.05));
  return [lo, hi];
}
const inBand = (fl, bin, floorH = 3) => { if (!bin) return fl; const [lo, hi] = band(bin, floorH); return Math.min(hi, Math.max(lo, fl)); };
// Floors from the band alone: its middle (over 30 m: two floors above the bottom), small footprints at the bottom, ±1 floor of jitter r (0–2).
function bandFloors(bin, floorH = 3, a = 100, r = 1) {
  const [lo, hi] = band(bin, floorH);
  if (a < 50) return lo;
  return inBand((hi === Infinity ? lo + 2 : Math.round((lo + hi) / 2)) + r - 1, bin, floorH);
}

// Buildings (and optionally streets) with tags, in a square of half-size R metres.
async function fetchMasses(site, R, { roads = false } = {}) {
  const dLat = R / ATUtm.mpd(site.lat)[1], dLng = R / ATUtm.mpd(site.lat)[0];
  const bb = [site.lat - dLat, site.lng - dLng, site.lat + dLat, site.lng + dLng].map(x => x.toFixed(6)).join(',');
  const q = `[out:json][timeout:60][bbox:${bb}];
    (way["building"];relation["building"]["type"="multipolygon"];); out geom;
    ${roads ? 'way["highway"]["highway"!~"^(proposed|construction|platform|corridor|elevator|steps)$"]; out geom;' : ''}`;
  return ATools.overpass(q, 60000, { merge: true });
}

// Landmarks: a building with no height of its own that holds a Wikidata item (ATData.heritage) takes the item's
// height (P2048), else a rule for its kind: castles and fortresses 14 m, mosques and churches from the span of the
// hall (a dome rises with it), clock towers 18 m, towers 20 m, tombs and baths 7 m. Shared by every tool.
const LANDMARK = [
  [/castle|fortress|fort\b|citadel|kale/i, () => 14], [/clock tower|saat kulesi/i, () => 18], [/lighthouse|fener/i, () => 22], [/water tower/i, () => 32], [/su terazisi/i, () => 14], [/tower|kule/i, () => 20],
  [/mosque|cami|mescit/i, a => Math.min(28, Math.max(10, 5 + Math.sqrt(a) * 0.3))], [/cathedral|basilica|church|kilise|chapel|synagogue|monastery/i, a => Math.min(32, Math.max(10, 6 + Math.sqrt(a) * 0.35))],
  [/türbe|tomb|mausoleum|bath|hammam|hamam|kiosk|köşk|fountain|çeşme/i, () => 7], [/madrasa|medrese|caravanserai|han\b|inn/i, () => 9], [/theatre|opera|palace|saray/i, a => Math.min(24, Math.max(12, 6 + Math.sqrt(a) * 0.25))]];
const landmarkRule = (w, a) => { const r = LANDMARK.find(([re]) => re.test(w.kind + ' ' + w.name)); return r ? r[1](a) : null; };
// A position key (about 10 m) for the ±1 floor jitter, so a building gets the same height whichever source and tool
// it comes from.
const posKey = (lat, lng) => Math.abs(Math.round(lat * 1e4) * 7919 + Math.round(lng * 1e4) * 104729) % 1000003;
// A building's id from its outline as the data gives it (lat/lon of the outer ring), the same in every build of the same
// data whatever the site, size or source order: 9 characters of base 36 (two FNV-1a hashes, about 42 bits).
function outlineId(g) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  const s = g.map(q => q.lat.toFixed(7) + ',' + q.lon.toFixed(7)).join(';');
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x01000193) + 0x9e3779b9 | 0; }
  return (a >>> 0).toString(36).padStart(7, '0') + ((b >>> 0) % 1296).toString(36).padStart(2, '0');
}

// Things OpenStreetMap maps as buildings that lie under the ground (a metro station, an underground car park, a
// tunnel): never extruded. layer below 0, location=underground or tunnel=yes.
const underground = t => num(t.layer) < 0 || num(t['building:layer']) < 0 || t.location === 'underground' || t['building:location'] === 'underground' || t.tunnel === 'yes';
// Historic and religious areas that carry no building tag (a caravanserai drawn as a multipolygon, a monastery, a
// church or museum outline): drawn as buildings with a landmark rule height. Castles and forts are left out, their walls
// and towers are made from the wall lines. Places of worship and museums only up to 2500 m² (larger ones are the precinct).
const HIST_AREA = /^(bedesten|caravanserai|monastery|church|mosque|building|manor|tomb|temple|palace|mansion|synagogue|chapel|cathedral|basilica|house|hammam|bath|madrasa|han|inn)$/;
// A covered market is often drawn only as a market area (amenity=marketplace). It is a building when the map or its name says
// so: a roof, a height or floors, a layer above the streets, or a name that is used for covered markets only. A plain market
// area is an open square, and one that is a street or a place inside a building (highway, indoor, level) never counts.
const COVERED = /kapal[ıi] ?çarş[ıi]|bedesten|bezist[ae]n|covered (market|bazaar|souk|souq)|grand bazaar|market hall|markthalle|(marché|mercado|mercato|mercat) (couvert|cubierto|coperto|cobert)|halles? couvertes?|kess?aria|qa[iy]sar[iy]+y?a|قیصریه|قيسارية|تیمچه|سرای|سراسی|کاروانسرا/i, BEDESTEN = /bedesten|bezist[ae]n/i;
const HAN = /(^|\s)han[ıi]?$/i;
function marketArea(t) {
  if (t.amenity !== 'marketplace' || t.highway || t.indoor || t.level || t.parking || t.covered === 'no' || num(t.height) === 0) return null;
  const n = [t.name, t.alt_name, t['name:en']].filter(Boolean).join(' | '), roofed = /^(yes|roof|arcade)$/.test(t.covered || '') || num(t.height) > 0 || num(t['building:levels']) > 0 || !!t['roof:shape'] || num(t.layer) > 0;
  return BEDESTEN.test(n) ? 'bedesten' : HAN.test(t.name || '') ? 'han' : roofed || COVERED.test(n) ? 'bazaar' : null;
}
function landmarkArea(t) {
  if (t.building || t['building:part']) return null;
  if (HIST_AREA.test(t.historic || '')) return t.historic;
  if (t.amenity === 'place_of_worship') return t.religion === 'muslim' ? 'mosque' : /^(christian|jewish)$/.test(t.religion || '') ? 'church' : 'temple';
  if (t.tourism === 'museum') return 'museum';
  return marketArea(t);
}
// A rule height for a landmark area by its kind (metres), or null.
const AREA_H = [[/bedesten/, () => 11], [/bazaar/, () => 7], [/caravanserai|^han\b|^inn\b/, () => 9], [/mosque/, a => Math.min(28, Math.max(10, 5 + Math.sqrt(a) * 0.3))], [/church|chapel|cathedral|basilica|synagogue|monastery|temple/, a => Math.min(32, Math.max(10, 6 + Math.sqrt(a) * 0.35))],
  [/tomb|hammam|bath/, () => 7], [/madrasa/, () => 9], [/palace|mansion|manor/, a => Math.min(24, Math.max(10, 6 + Math.sqrt(a) * 0.25))], [/museum|building|house/, a => Math.min(18, Math.max(8, 5 + Math.sqrt(a) * 0.15))]];
// Small things mapped as buildings that no landmark item can mean when it stands beside them (a palace behind a newsstand).
const MINOR = /^(kiosk|roof|carport|garage|garages|shed|hut|bridge|toilets|container)$/;
const CHURCH = /^(church|cathedral|basilica|chapel)$/, WORSHIP = /^(church|cathedral|basilica|chapel|mosque|synagogue|temple)$/, INSIDE = /tomb|memorial|monument|statue|sculpture|fountain|painting|altar/i;
const areaHeight = (kind, a) => { const r = AREA_H.find(([re]) => re.test(kind)); return r ? r[1](a) : null; };

// The rings of a multipolygon ([{ lat, lon }] in, the same out): member ways that are open (a large outline is often split
// into several) are joined end to end, in either direction; closed ones stay as they are. Without this each piece would
// stand as a sliver of its own, and the parts of the building would find no outline around them.
function joinRings(ways) {
  const key = p => p.lat.toFixed(7) + ',' + p.lon.toFixed(7), shut = w => key(w[0]) === key(w[w.length - 1]), rings = [], open = [];
  ways.forEach(w => { if (w && w.length > 1) (shut(w) ? rings : open).push(w); });
  while (open.length) {
    let cur = open.shift();
    while (!shut(cur)) {
      const a = key(cur[cur.length - 1]), z = key(cur[0]), i = open.findIndex(w => [key(w[0]), key(w[w.length - 1])].some(k => k === a || k === z)); if (i < 0) break;
      const w = open.splice(i, 1)[0], back = () => w.slice().reverse(), w0 = key(w[0]), w1 = key(w[w.length - 1]);
      cur = w0 === a ? cur.concat(w.slice(1)) : w1 === a ? cur.concat(back().slice(1)) : w1 === z ? w.concat(cur.slice(1)) : back().concat(cur.slice(1));
    }
    rings.push(cur);   // one that never closes is closed by its first point
  }
  return rings.filter(r => r.length > 3);
}

// The bays of a building with many small domes (an early great mosque, a bedesten): { nu, nv, cell } along the long and the
// short side of the rectangle around it, as near to the usual width of a bay as the two sides allow; with a known number of
// domes, the grid of that number whose bays are nearest to squares. Null when the building is not a plain rectangle.
function domeGrid(outer, bay, count = 0) {
  const B = obb(outer); if (!B || B.fill < 0.9 || B.hw < 5) return null; const L = 2 * B.hl, W = 2 * B.hw; let nu = Math.max(1, Math.round(L / bay)), nv = Math.max(1, Math.round(W / bay));
  if (count > 1) { let best = 2.2; nu = nv = 0; for (let k = 1; k <= count; k++) { if (count % k) continue; const a = L / k, b = W / (count / k), q = Math.max(a / b, b / a); if (q < best) { best = q; nu = k; nv = count / k; } } }
  const cell = Math.min(L / nu, W / nv); return nu * nv > 1 && nu * nv <= 120 && cell >= 4 && cell <= 20 ? { nu, nv, cell } : null;
}
// The usual height of such a building: walls nearly as high as a bay is wide, and the domes on them.
const domeGridHeight = g => Math.min(14, Math.max(6, 0.9 * g.cell)) + domeRise(g), domeRise = g => 0.34 * g.cell;

// A covered market in pieces that step down a slope with the ground, each at most 45 m wide; what stands in it on its own (a
// mosque, an inn, a bedesten) is left out. One piece on even ground. → [{ outer, holes }]
function bazaarPieces(pg, inner, ground) {
  const gs = pg.outer.map(p => ground(p[0], p[1])), B = obb(pg.outer), steep = Math.max(...gs) - Math.min(...gs) > 3, nu = steep ? Math.ceil(B.hl / 22.5) : 1, nv = steep ? Math.ceil(B.hw / 22.5) : 1;
  const far = 4 * B.hl, box = (a0, a1, b0, b1) => ({ outer: [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => [B.c[0] + B.u[0] * a + B.v[0] * b, B.c[1] + B.u[1] * a + B.v[1] * b]) }), out = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a0 = i ? -B.hl + 2 * B.hl * i / nu : -far, a1 = i < nu - 1 ? -B.hl + 2 * B.hl * (i + 1) / nu : far, b0 = j ? -B.hw + 2 * B.hw * j / nv : -far, b1 = j < nv - 1 ? -B.hw + 2 * B.hw * (j + 1) / nv : far;
    const rest = [a0 > -far && box(-2 * far, a0, -2 * far, 2 * far), a1 < far && box(a1, 2 * far, -2 * far, 2 * far), b0 > -far && box(-2 * far, 2 * far, -2 * far, b0), b1 < far && box(-2 * far, 2 * far, b1, 2 * far), ...inner].filter(Boolean);
    const l = rest.length ? uncovered(pg, rest) : null; if (!rest.length || !l) return [{ outer: pg.outer, holes: pg.holes }]; out.push(...l);
  }
  return out;
}

// What the parts leave of an outline: [{ outer, holes }] with the pieces under 10 m² and the strips under 1 m left out, or
// null without the clipping library (only the pages that build 3D models load it).
function uncovered(pg, parts) {
  const C = window.ClipperLib || (typeof ClipperLib !== 'undefined' ? ClipperLib : null); if (!C) return null;
  const K = 1000, path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) })), ring = r => r.map(p => [p.X / K, p.Y / K]);
  const c = new C.Clipper(), res = new C.PolyTree();
  c.AddPaths([pg.outer, ...pg.holes].map(path), C.PolyType.ptSubject, true);
  const all = new C.Paths(), u = new C.Clipper(); u.AddPaths(parts.map(q => path(clean(q.outer, true))), C.PolyType.ptSubject, true); u.Execute(C.ClipType.ctUnion, all, 1, 1);
  c.AddPaths(all, C.PolyType.ptClip, true);
  const left = new C.Paths(); c.Execute(C.ClipType.ctDifference, left, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftNonZero);
  const grow = (ps, d) => { const o = new C.ClipperOffset(), r = new C.Paths(); o.AddPaths(ps, C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(r, d * K); return r; };
  const f = new C.Clipper(); f.AddPaths(grow(grow(left, -0.5), 0.5), C.PolyType.ptSubject, true); f.Execute(C.ClipType.ctUnion, res, 1, 1);
  return C.JS.PolyTreeToExPolygons(res).map(e => ({ outer: clean(ring(e.outer), true), holes: e.holes.map(h => clean(ring(h), false)).filter(h => h.length >= 3) }))
    .filter(e => e.outer.length >= 3 && Math.abs(signedArea(e.outer)) - e.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0) >= 10).sort((a, b) => Math.abs(signedArea(b.outer)) - Math.abs(signedArea(a.outer)));
}

// Ruins. A ruin is not a block: its walls stand as a ring, open inside. With no height or floors in the map they are 0.6 m thick
// and 2 m high; with one they are that high, and thicker (shell). An outline over 2000 m², or one of an archaeological site, is the edge of the grounds and only a line on them.
const RUIN = { w: 0.6, h: 2, max: 2000 };
const isRuin = t => t.building === 'ruins' || (t.ruins && t.ruins !== 'no') || t.historic === 'ruins' || (!t.building && t.historic === 'archaeological_site');
const lowRuin = t => isRuin(t) && !osmHeight(t).known, tallRuin = t => isRuin(t) && osmHeight(t).known && !t['roof:shape'] && !t['building:part'];
// The walls along an outline and its courtyards: [{ outer, holes }]. Where the outline is too narrow to be open inside, and
// without the clipping library, it stays a low block.
function wallRing(pg, w = RUIN.w) {
  const C = window.ClipperLib || (typeof ClipperLib !== 'undefined' ? ClipperLib : null), solid = [{ outer: pg.outer, holes: pg.holes }]; if (!C) return solid;
  const K = 1000, path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) })), ring = r => r.map(p => [p.X / K, p.Y / K]);
  const o = new C.ClipperOffset(4), room = new C.Paths(); o.AddPaths([pg.outer, ...pg.holes].map(path), C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(room, -w * K);
  const open = room.filter(r => Math.abs(C.Clipper.Area(r)) > K * K); if (!open.length) return solid;
  if (!pg.holes.length) return [{ outer: pg.outer, holes: open.map(r => clean(ring(r), false)).filter(r => r.length >= 3) }];
  const c = new C.Clipper(), res = new C.PolyTree(); c.AddPaths([pg.outer, ...pg.holes].map(path), C.PolyType.ptSubject, true); c.AddPaths(open, C.PolyType.ptClip, true); c.Execute(C.ClipType.ctDifference, res, 0, 0);
  return C.JS.PolyTreeToExPolygons(res).map(e => ({ outer: clean(ring(e.outer), true), holes: e.holes.map(h => clean(ring(h), false)).filter(h => h.length >= 3) })).filter(e => e.outer.length >= 3)
    .sort((a, b) => Math.abs(signedArea(b.outer)) - Math.abs(signedArea(a.outer)));
}

// The forecourt of a church (an atrium, a cloister): the end of its outline around an open yard that the data draws as a hole,
// when none of its parts stands there. Two large rectangles, { court, hall }, on the two sides of the yard's inner edge; null without one.
function forecourt(pg, parts) {
  const yard = pg.holes.reduce((b, h) => !b || Math.abs(signedArea(h)) > Math.abs(signedArea(b)) ? h : b, null), B = yard && obb(pg.outer);
  if (!B || Math.abs(signedArea(yard)) < 50 || !parts.length) return null;
  const mid = r => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length], mp = parts.map(q => mid(q.outer)), c = mid(mp), y = mid(yard);
  const d = [B.u, B.v].map(a => [a, (y[0] - c[0]) * a[0] + (y[1] - c[1]) * a[1]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0], n = d[0].map(v => v * Math.sign(d[1] || 1)), at = p => p[0] * n[0] + p[1] * n[1];
  const edge = Math.min(...yard.map(at)); if (mp.some(p => at(p) > edge)) return null;
  const o = B.c.map((v, i) => v + n[i] * (edge - at(B.c))), L = 4 * B.hl, box = k => ({ outer: [[-L, 0], [L, 0], [L, k * L], [-L, k * L]].map(([a, b]) => [o[0] - n[1] * a + n[0] * b, o[1] + n[0] * a + n[1] * b]) });
  return { court: box(1), hall: box(-1) };
}

// Domes, lanterns and towers that the map draws on a building without a height ("building:part=dome", "tower"): they rise
// above it, and never stand as a low block or a pit in its roof. What such a part is, or null for any other part.
function topRole(t) {
  if (!t['building:part'] || t['building:part'] === 'no' || t.building || osmHeight(t).known || num(t.min_height) > 0) return null; const p = t['building:part'];
  if (p === 'minaret' || t['tower:type'] === 'minaret') return null;
  return /^(cupola|lantern)$/.test(p) ? 'lantern' : roofKind(t) === 'dome' ? 'dome' : /^(tower|steeple|belfry|bell_tower)$/.test(p) || t.man_made === 'tower' || t['tower:type'] ? 'tower' : null;
}
// Their heights over a building of height H: [{ outer, role, h, foot, r }]. A dome of width D stands on a drum, half as high as
// D on a church (what the large churches with known heights have) and a fifth of D elsewhere; a small one beside the
// middle of a church is that of a chapel, on the lower roof. A lantern ends 1.2 of its width above its dome; a church tower is
// half as high again as the roof. top: the known height of the whole building, which the main dome or tower then reaches.
function topHeights(H, list, { church = false, area: a = 0, top = 0 } = {}) {
  const mid = r => [0, 1].map(k => r.reduce((s, q) => s + q[k], 0) / r.length), wide = r => 2 * Math.sqrt(Math.abs(signedArea(r)) / Math.PI);
  const out = list.map(q => ({ ...q, on: null, D: wide(q.outer), c: mid(q.outer) })), domes = out.filter(q => q.role === 'dome').sort((p, q) => q.D - p.D);
  out.filter(q => q.role === 'lantern').forEach(q => { q.on = domes.find(d => d.D > q.D && inside(q.c, d.outer)); if (!q.on) { q.role = 'dome'; domes.push(q); } });
  domes.forEach(q => { const B = obb(q.outer), chapel = church && q.D < 0.3 * Math.sqrt(a); q.r = Math.min(0.48 * q.D, B ? B.hw : Infinity); q.foot = (chapel ? 0.7 : 1) * H + (church && !chapel ? 0.5 : 0.2) * q.D; q.h = q.foot + q.r; });
  const towers = out.filter(q => q.role === 'tower'); towers.forEach(q => { q.h = church ? 1.55 * H : Math.max(1.2 * H, H + q.D); });
  const lead = towers.length && !domes.length ? towers : towers.length ? [] : domes.slice(0, 1); if (top) lead.forEach(q => { if (top > Math.max(H + 0.4 * q.D, 0.8 * q.h)) { if (q.r) q.foot = top - q.r; q.h = top; } });
  out.filter(q => q.on).forEach(q => { q.foot = q.on.h - 0.15 * q.on.r; q.h = q.on.h + 1.2 * q.D; }); return out;
}

// Overpass JSON → [{ gid, outer, holes, z0, z1, known, est, landmark }] in local metres; ground(x, y) gives the terrain height;
// ghsl (from ATGhsl.built or .load) estimates unknown heights, est says which source was used: 'ghsl' (90 m average),
// 'ghsl-c' (the 10 m class, alone or bounding the average), 'default', 'wikidata' or 'landmark rule'; use and band are
// the 10 m class's use ('residential' / 'non-residential') and height band ('6–15 m'), or null; heritage (from ATData.heritage, items in the same local metres or with lat/lng) lifts landmarks.
// ATData.context(site, R) gives { ghsl, heritage } for one call. holds: the height of the tallest mapped part on an outline; body: what the parts leave of one.
// Ruins without a height become low walls (est 'ruin rule', ruin: true); those that are only a line on the ground go to
// trace({ outer, holes, name }) instead, also where shown(outer, holes) says that the ground itself shows the remains.
// flat: the elements (type and id) that the shaped ground shows already (an antique theatre); only their line is given.
function masses(j, site, R, { defH = 9, floorH = 3, ground = () => 0, ghsl = null, heritage = null, shown = null, trace = null, flat = null, fields = false } = {}) {
  const P = g => xy(g.lat, g.lon, site), polys = [];
  const inBox = r => r.some(([x, y]) => Math.abs(x) <= R && Math.abs(y) <= R);
  j.elements.forEach(el => {
    const t = el.tags || {};
    const lmKind = landmarkArea(t);
    // building:part=no says that the shape is not a volume (the outline around a tower whose facets are mapped one by one).
    if ((!t.building && (!t['building:part'] || t['building:part'] === 'no') && !lmKind) || underground(t)) return;
    let ps = [];
    if (el.type === 'way' && el.geometry && el.geometry.length > 3) ps = [{ outer: el.geometry.map(P), holes: [], g: el.geometry }];
    else if (el.type === 'relation') {
      const ms = (el.members || []).filter(m => m.geometry), rings = inner => joinRings(ms.filter(m => (m.role === 'inner') === inner).map(m => m.geometry));
      ps = rings(false).map(g => ({ outer: g.map(P), holes: [], g }));
      rings(true).forEach(g => {
        const hole = g.map(P), p = ps.find(p => inside(hole[0], p.outer));
        if (p) p.holes.push(hole);
      });
    }
    ps.forEach(p => {
      const outer = clean(p.outer, true);
      if (outer.length < 3 || !inBox(outer) || Math.abs(signedArea(outer)) < 2) return;
      const a = Math.abs(signedArea(outer));
      if (lmKind && a > (/^(bazaar|bedesten)$/.test(lmKind) ? 120000 : t.historic && !/^(mosque|church|chapel|synagogue)$/.test(t.historic) ? 20000 : 2500)) return;
      polys.push({ outer, holes: p.holes.map(hh => clean(hh, false)).filter(hh => hh.length >= 3), t, a, gid: outlineId(p.g), part: !lmKind && (!t.building || t.building === 'no'), lm: lmKind, flat: !!(flat && flat.has(el.type + el.id)), osm: t['overture:source'] == null && el.id > 0 ? el.type + '/' + el.id : '' });
    });
  });
  // A stadium whose outline covers its field: the pitch that the map draws in it is open to the sky.
  if (fields) polys.forEach(pg => {
    const t = pg.t; if (pg.part || pg.holes.length || pg.a < 4000 || venue(t) !== 'stadium' || t['roof:shape'] || /^(sports_hall|ice_rink)$/.test(t.building) || t.covered === 'yes' || t.indoor === 'yes') return; let best = null;
    j.elements.forEach(e => { const q = e.tags || {}; if (q.leisure !== 'pitch' || q.indoor === 'yes' || q.covered === 'yes' || q.building || !e.geometry || e.geometry.length < 4) return; const r = clean(e.geometry.map(P), false), a = Math.abs(signedArea(r)); if (a > 3000 && a < 0.7 * pg.a && (!best || a > best.a) && r.every(p => inside(p, pg.outer))) best = { r, a }; });
    if (best) { pg.holes = [best.r]; pg.field = true; }
  });
  // A landmark area that has real buildings on it (a museum outline around its halls, a mosque outline drawn twice) adds
  // nothing: only the ones that stand alone become buildings.
  const mid0 = r => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
  polys.filter(pg => pg.lm).forEach(pg => {
    const c = mid0(pg.outer), real = polys.filter(q => !q.lm && !q.part);
    const covered = real.reduce((s, q) => s + (inside(mid0(q.outer), pg.outer) ? q.a : 0), 0);
    if (pg.lm === 'bazaar' ? covered >= pg.a * 0.6 || real.some(q => q.a > 0.9 * pg.a && inside(c, q.outer)) : covered >= pg.a * 0.25 || real.some(q => inside(c, q.outer))) pg.drop = true;
  });
  for (let k = polys.length - 1; k >= 0; k--) if (polys[k].drop) polys.splice(k, 1);
  for (let k = polys.length - 1; k >= 0; k--) {
    const pg = polys[k]; if (pg.lm !== 'bazaar') continue;
    const l = bazaarPieces(pg, polys.filter(q => q !== pg && !q.part && q.a < pg.a && inside(mid0(q.outer), pg.outer)), ground);
    polys.splice(k, 1, ...l.map((s, i) => ({ ...pg, ...s, a: Math.abs(signedArea(s.outer)) - s.holes.reduce((v, h) => v + Math.abs(signedArea(h)), 0), gid: pg.gid + (i ? 'm' + i : ''), ...(l.length > 1 ? { split: pg.gid } : {}) })));
  }
  // Building parts (building:part) give a landmark its real volumes (a dome on its drum, minarets, wings). An outline
  // whose parts cover a third of it or more is drawn by its parts alone; with fewer, both stay. A church is mapped tower by
  // tower more often than nave by nave: when its parts leave a third of the outline or more open, that rest stays as the
  // body of the church, low among them (see partTop below), so the towers do not stand on bare ground.
  // Tops without a height leave the list here and come back on the height of their building. A church of which no part has
  // a height keeps its whole outline: a plain part says nothing more, but a large one is the church without its side rooms (core).
  const midOf = r => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length], topped = [];
  polys.filter(pg => pg.part).some(pg => topRole(pg.t)) && polys.filter(pg => !pg.part && !pg.lm && !lowRuin(pg.t) && pg.t.building !== 'mosque' && pg.t.religion !== 'muslim').forEach(pg => {
    const inn = polys.filter(q => q.part && !q.top && q.a < pg.a && inside(midOf(q.outer), pg.outer)), tops = inn.filter(q => topRole(q.t)); if (!tops.length) return;
    tops.forEach(q => { q.top = true; }); pg.tops = tops.map(q => ({ outer: q.outer, role: topRole(q.t), pg: q })); topped.push(pg);
    const rest = inn.filter(q => !q.top); if (!CHURCH.test(pg.t.building || '') || rest.some(q => osmHeight(q.t).known || num(q.t.min_height) > 0 || q.t['roof:shape'])) return;
    const core = rest.filter(q => q.a > 0.5 * pg.a && !q.holes.length).sort((p, q) => q.a - p.a)[0]; if (core) pg.core = core.outer; rest.forEach(q => { q.top = true; });
  });
  for (let k = polys.length - 1; k >= 0; k--) if (polys[k].top) polys.splice(k, 1);
  // The outlines that a part stands in (homes, by their id on the map): what touches it from outside is another building.
  polys.forEach(pg => { if (!pg.part) pg.home = pg.osm || pg.gid; });
  polys.filter(pg => pg.part).forEach(q => { const c = midOf(q.outer); q.homes = polys.filter(pg => !pg.part && !pg.lm && pg.a >= q.a * 0.99 && inside(c, pg.outer)).map(pg => pg.home); });
  const onHeight = l => Math.max(0, ...l.map(q => osmHeight(q.t, defH, floorH)).filter(o => o.known).map(o => o.h));
  const parts = polys.filter(pg => pg.part), gone = [];
  if (parts.length) {
    const mid = r => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
    const pm = parts.map(pg => ({ c: mid(pg.outer), a: pg.a }));
    const drop = new Set(polys.filter(pg => !pg.part && pm.reduce((s, q) => s + (inside(q.c, pg.outer) ? q.a : 0), 0) >= pg.a / 3));
    for (let k = polys.length - 1; k >= 0; k--) if (drop.has(polys[k])) {
      const pg = polys[k], onIt = CHURCH.test(pg.t.building || '') ? parts.filter(q => !(num(q.t.min_height) > 3) && inside(mid(q.outer), pg.outer)) : null, left = (onIt && uncovered(pg, onIt)) || [];
      const areaOf = e => Math.abs(signedArea(e.outer)) - e.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0), body = left.reduce((s, e) => s + areaOf(e), 0) >= pg.a / 3 ? left : [];
      if (!body.length) gone.push(pg);
      // The galleries around a forecourt are low (8 m, as at a mosque), not as high as the body.
      const fc = body.length ? forecourt(pg, onIt) : null, piece = (e, i) => ({ ...pg, ...e, body: pg.outer, bodyA: pg.a, a: areaOf(e), gid: pg.gid + (i ? 'b' + i : ''), ...(fc ? { split: pg.gid } : {}) });
      const main = (fc ? uncovered(pg, [...onIt, fc.court]) : body).map(piece), low = fc && main.length ? uncovered(pg, [...onIt, fc.hall]).map((e, i) => ({ ...piece(e, 0), gid: pg.gid + 'c' + (i || ''), court: true, hall: main[0] })) : [];
      const now = main.length ? [...main, ...low] : body.map(piece); now.slice(1).forEach(q => { q.tops = null; });
      // An outline that is drawn by its parts alone: each top stands on the part under it.
      if (!now.length && pg.tops) pg.tops.forEach(q => { const c = midOf(q.outer), under = onHeight(parts.filter(x => inside(c, x.outer))) || 0.6 * onHeight(parts.filter(x => inside(midOf(x.outer), pg.outer))); if (under) (pg.lone = pg.lone || []).push({ ...q, under }); });
      polys.splice(k, 1, ...now);
    }
  }
  // A mosque with no roof shape and no volumes of its own in the data gets a central dome by rule (see roofPlan).
  const isMinaret = q => q.t['tower:type'] === 'minaret' || q.t['building:part'] === 'minaret';
  const bigParts = parts.filter(q => !isMinaret(q)), mosque = t => t.building === 'mosque' && t.religion === 'muslim' && !lowRuin(t);
  const partsIn = r => bigParts.filter(q => inside(mid0(q.outer), r));
  polys.forEach(pg => { if (!pg.part && mosque(pg.t) && !pg.t['roof:shape'] && !partsIn(pg.outer).length) pg.domeRule = true; });
  // A mosque whose volumes are mapped as parts but none of them as a dome: the tallest part, when it is nearly square or
  // round and has no roof shape of its own, is the domed hall and gets its dome by rule (its height stays the top).
  polys.forEach(pg => {
    if (pg.part || !mosque(pg.t)) return;
    const inn = partsIn(pg.outer); if (!inn.length || inn.some(q => q.t['roof:shape'] === 'dome')) return;
    const top = q => osmHeight(q.t, defH, floorH).known ? osmHeight(q.t, defH, floorH).h : 0;
    const hi = inn.reduce((b, q) => !b || top(q) > top(b) || (top(q) === top(b) && q.a > b.a) ? q : b, null), B = obb(hi.outer);
    if (!hi.t['roof:shape'] && B && B.hw >= 4 && B.hw <= 20 && B.hw / B.hl >= 0.75 && B.fill >= 0.75) hi.domeRule = true;
  });
  // A long mosque outline (hall and courtyard drawn as one, 1200 m² and up, about twice as long as wide) is cut into a
  // square hall at the end that faces Mecca and the courtyard behind it (8 m); the hall gets the central dome. Which end
  // faces Mecca comes from the bearing to the Kaaba. Halls that fill a squarish outline are left alone. An outline whose
  // courtyard is mapped as a hole (an inner ring) is cut along the courtyard's edge, and the hall is the end away from
  // the courtyard; such an outline may hold parts (the dome, the minarets), which then stand on the hall.
  const halfPlane = (r, f) => { const o = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], fp = f(p), fq = f(q); if (fp >= 0) o.push(p); if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); return o; };
  const qibla = (() => { const d = Math.PI / 180, f1 = site.lat * d, f2 = 21.4225 * d, dl = (39.8262 - site.lng) * d; return Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)); })();
  for (let k = polys.length - 1; k >= 0; k--) {
    const pg = polys[k], t = pg.t;
    if (pg.part || pg.lm || !mosque(t) || t['roof:shape'] || pg.a < 1200 || (!pg.holes.length && (heritage || []).some(w => w.id && w.id === t.wikidata && w.domes > 1))) continue;
    const B = obb(pg.outer); if (!B) continue;
    const pr = p => (p[0] - B.c[0]) * B.u[0] + (p[1] - B.c[1]) * B.u[1];
    let sg, edge;
    if (pg.holes.length) {
      const yard = pg.holes.reduce((b, h) => Math.abs(signedArea(h)) > Math.abs(signedArea(b)) ? h : b), ys = yard.map(pr), y0 = Math.min(...ys), y1 = Math.max(...ys);
      sg = y0 + y1 < 0 ? 1 : -1; edge = sg > 0 ? y1 : -y0;
      const len = B.hl - edge;   // the hall's length along the outline, against its width 2·hw
      if (B.hl / B.hw < 1.25 || B.hw < 12 || B.hw > 45 || len < 1.2 * B.hw || len > 2.8 * B.hw || pg.holes.some(h => h.some(p => sg * pr(p) > edge + 0.01))) continue;
    } else {
      if (partsIn(pg.outer).length || B.hl / B.hw < 1.4 || B.fill < 0.8 || B.hw < 12 || B.hw > 30) continue;
      sg = (B.u[0] * Math.sin(qibla) + B.u[1] * Math.cos(qibla)) >= 0 ? 1 : -1; edge = B.hl - 2 * B.hw;
    }
    const hall = halfPlane(pg.outer, p => sg * pr(p) - edge), court = halfPlane(pg.outer, p => edge - sg * pr(p));
    if (hall.length < 3 || court.length < 3 || Math.abs(signedArea(court)) < 20) continue;
    const H = { ...pg, outer: hall, holes: [], a: Math.abs(signedArea(hall)), gid: pg.gid + 'h', domeRule: !partsIn(hall).length, domeWide: true, split: pg.gid };
    polys.splice(k, 1, H, { ...pg, outer: court, a: Math.abs(signedArea(court)), gid: pg.gid + 'c', court: true, domeRule: false, hall: H, split: pg.gid });
  }
  // A mosque outline that holds a dome part with no height of its own is the whole complex (hall, courtyard, arcades):
  // the dome part gets the hall's height (about 1.25 × the dome's diameter, at most 45 m), the outline stays low (9 m).
  // A Wikidata height on a mosque with minarets or such a dome belongs to the tallest part (the minarets), not to the footprint.
  // Any outline (a mosque, a church, a castle) that holds parts of its own keeps below its tallest part (at most 0.6 of
  // its top), so the outline never buries the dome, the towers or the apse that stand on it.
  const minaretPts = j.elements.filter(e => e.type === 'node' && (e.tags || {})['tower:type'] === 'minaret').map(e => xy(e.lat, e.lon, site))
    .concat(parts.filter(isMinaret).map(q => mid0(q.outer)));
  polys.forEach(pg => {
    if (pg.part || pg.t.building !== 'mosque') return;
    const doms = parts.filter(q => (q.t['roof:shape'] === 'dome' || q.domeRule) && !osmHeight(q.t, defH, floorH).known && inside(mid0(q.outer), pg.outer));
    doms.forEach(q => { q.domeH = Math.min(45, 1.25 * 2 * Math.sqrt(q.a / Math.PI)); });
    pg.complex = doms.length > 0;
    pg.towers = pg.complex || minaretPts.some(m => pg.outer.some(q => Math.hypot(q[0] - m[0], q[1] - m[1]) < 80));
  });
  polys.forEach(pg => {
    if (pg.part) return;
    const inn = parts.filter(q => inside(mid0(q.outer), pg.body || pg.outer)); if (!inn.length) return;
    pg.holds = true;
    pg.partTop = Math.max(...inn.map(q => { const o = osmHeight(q.t, defH, floorH); return o.known ? o.h : q.domeH || 0; }));
  });
  // Each landmark item belongs to one building: the one that names it (its wikidata tag), else the one it stands in, else
  // the nearest within 15 m that is not a kiosk, a shelter or the like. That building takes the item's height only when it has none of its own; otherwise the item
  // adds nothing, so a landmark never lands on the building next door (a tower mapped with its height and a hotel
  // beside it raised to the tower's height). A point in a courtyard belongs to its hall, one in a part to its outline. Of
  // several shapes with the item's tag (one outline in pieces, a cathedral and its free-standing pillars) the largest takes
  // it; the item of an outline that is drawn by its parts alone is spent: its height is in the parts.
  const claim = new Map(), base = pg => (pg.court && pg.hall ? pg.hall : pg);
  const free = pg => !pg.flat && pg.lm !== 'bazaar' && !pg.part && !pg.court && !lowRuin(pg.t) && !osmHeight(pg.t, defH, floorH).known && !claim.has(pg);
  const tagged = new Set(polys.map(pg => pg.t.wikidata).filter(Boolean)), items = (heritage || []).slice().sort((p, q) => tagged.has(q.id) - tagged.has(p.id));   // those the map names come first
  items.forEach(w => {
    const [wx, wy] = w.lat != null ? xy(w.lat, w.lng, site) : [w.x, w.y];
    const pick = list => list.find(pg => !pg.part && !pg.court) || list.find(pg => !pg.part) || list[0];
    let best = null;
    const named = w.id ? polys.filter(pg => pg.t.wikidata === w.id) : [], at = polys.filter(pg => inside([wx, wy], pg.outer));
    const lost = gone.find(pg => (w.id && pg.t.wikidata === w.id) || (!named.length && inside([wx, wy], pg.outer))); if (lost) { if (w.id && lost.t.wikidata === w.id) lost.item = w.name; return; }
    if (named.length) best = pick(named.sort((p, q) => q.a - p.a));
    else if (at.length) best = pick(at);
    else { let bd = 15; polys.forEach(pg => { if (pg.part || MINOR.test(pg.t.building || '')) return; const d = Math.min(...pg.outer.map(q => Math.hypot(q[0] - wx, q[1] - wy))); if (d < bd) { bd = d; best = pg; } }); }
    if (best) best = base(best);
    // An item inside a building that names another one, or has a name of its own on the map, gives its kind and height, not its name; a tomb or a statue in a church gives nothing.
    if (best && !named.length && WORSHIP.test(best.t.building || '') && INSIDE.test(w.kind || '')) return;
    if (best && !named.length && ((/^Q\d+$/.test(best.t.wikidata || '') && best.t.wikidata !== w.id) || (best.t.name && !genericName(best.t.name)))) w = { ...w, name: '' };
    if (best && free(best) && (w.height || landmarkRule(w, best.a))) claim.set(best, w);
  });
  // Many small domes: where Wikidata counts them, on the covered market halls called bedesten, and on the wide mosques of the
  // Ottomans from before 1437, when the first large central dome was built (Edirne, Üç Şerefeli); also on a listed one that
  // is called great mosque (Ulu Cami), which is the name of this kind (older ones, from before 1300, have flat roofs or vaults). Newer wide mosques have one large dome, so nothing is guessed for them.
  polys.forEach(pg => {
    const t = pg.t; if (pg.part || pg.court || pg.split || pg.flat || lowRuin(t) || pg.holes.length || t['roof:shape'] || partsIn(pg.outer).length) return;
    const w = (heritage || []).find(w => w.id && w.id === t.wikidata) || {}, bed = pg.lm === 'bedesten' || ((BEDESTEN.test(t.name || '') || /bedesten/i.test(w.kinds || '')) && !!(t.historic || t.wikidata)), B = obb(pg.outer); if (!B || (!bed && !mosque(t))) return;
    const ulu = /(^|\s)ulu cam[iı]/i.test(t.name || '') && !!(t.historic || t.wikidata), early = w.year != null && w.year < 1437, old = early && /ottoman/i.test(w.style || ''), wide = B.hw >= 18 && B.hw <= 45 && B.hl / B.hw < 1.4 && B.fill >= 0.92;
    const g = w.domes > 1 ? domeGrid(pg.outer, 14, w.domes) : bed ? (B.hw <= 21 ? domeGrid(pg.outer, 9.3) : null) : wide && (old || (ulu && (w.year == null || (early && w.year >= 1300)))) ? domeGrid(pg.outer, 15) : null;
    if (g) { pg.domes = { ...g, counted: w.domes > 1 }; pg.domeRule = false; }
  });
  const stands = polys.flatMap(pg => {
    if (pg.flat) { if (trace) trace({ outer: pg.outer, holes: pg.holes, name: pg.t.name || '' }); return []; }
    if (!pg.part && !pg.lm && tallRuin(pg.t) && !partsIn(pg.outer).length) return wallRing(pg, Math.min(1.5, Math.max(RUIN.w, 0.12 * osmHeight(pg.t, defH, floorH).h))).map((s, i, all) => ({ ...pg, ...s, shell: true, domeRule: false, gid: pg.gid + (i ? 'r' + i : ''), ...(all.length > 1 ? { split: pg.gid } : {}) }));
    if (pg.part || !lowRuin(pg.t)) return [pg];
    if (pg.a > RUIN.max || pg.t.historic === 'archaeological_site' || (shown && shown(pg.outer, pg.holes))) { if (trace) trace({ outer: pg.outer, holes: pg.holes, name: pg.t.name || '' }); return []; }
    return wallRing(pg).map((s, i, all) => ({ ...pg, ...s, ruin: true, gid: pg.gid + (i ? 'r' + i : ''), ...(all.length > 1 ? { split: pg.gid } : {}) }));
  });
  // The tags of the building that is drawn by its parts alone: they carry its name.
  gone.forEach(pg => { pg.tag = { ...pg.t, name: pg.item || pg.t.name, '@name': pg.t.name || '', '@osm': pg.osm }; });
  const of = q => { const c = mid0(q.outer), pg = gone.find(g => inside(c, g.outer)); return pg && pg.tag; };
  const list = stands.map(pg => {
    // The floors of a stadium say little about it: its stands are higher than so many storeys of a house.
    let oh = osmHeight(pg.t, defH, floorH); if (venue(pg.t) === 'stadium' && oh.known && !num(pg.t.height) && kindHeight(pg.t, pg.a, pg.outer) > oh.h) oh = { h: defH, known: false };
    const { outer, holes, t, a, gid } = pg, minH = num(t.min_height) || 0;
    // Base at the lowest ground under the footprint; the height counts from the middle ground, so on a slope the uphill side is not buried.
    const gs = outer.map(([x, y]) => ground(x, y)), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2;
    let h = oh.h, est = null, landmark = null, towerH = null;
    // A mapped height on a church drawn by its parts is often that of its highest tower: the body between them takes it
    // only when it stays well below that tower.
    if (pg.ruin) { h = RUIN.h; est = 'ruin rule'; }
    else if (pg.body && pg.court && oh.known) { h = Math.min(h, 8); est = 'landmark rule'; landmark = t.name || null; }
    else if (pg.body && oh.known && pg.partTop && h > 0.6 * pg.partTop) { h = Math.min(areaHeight('church', pg.bodyA), 0.6 * pg.partTop); est = 'landmark rule'; landmark = t.name || null; }
    const bin = ghsl && ghsl.cls ? ghsl.cls.of(outer) : null;
    if (pg.ruin) ;
    else if (!oh.known && pg.court) { h = 8; est = 'landmark rule'; landmark = t.name || null; }
    else if (!oh.known && pg.domeH) { h = pg.domeH; est = 'dome rule'; }
    else if (!oh.known) {
      const cx = outer.reduce((s, q) => s + q[0], 0) / outer.length, cy = outer.reduce((s, q) => s + q[1], 0) / outer.length;
      const w = claim.get(pg), ah = pg.lm ? areaHeight(pg.lm + ' ' + (t.historic || ''), a) : null;
      if (!w && pg.lm) { h = ah || defH; est = ah ? 'landmark rule' : 'default'; landmark = t.name || null; }
      else if (w && (pg.towers || pg.holds) && w.height) { h = pg.complex && !pg.domeWide ? 9 : (areaHeight(t.building || '', pg.bodyA || a) || defH); est = 'landmark rule'; landmark = w.name || t.name || null; towerH = w.height; }
      else if (pg.body) { h = areaHeight('church', pg.bodyA); est = 'landmark rule'; landmark = (w && w.name) || t.name || null; }
      else if (w) { h = w.height || kindHeight(t, a, outer) || landmarkRule(w, a); est = w.height ? 'wikidata' : 'landmark rule'; landmark = w.name || t.name || null; }
      else if (kindHeight(t, a, outer)) { h = kindHeight(t, a, outer); est = 'type rule'; if (/^(lighthouse|water_tower|windmill)$/.test(t.man_made || '') || venue(t)) landmark = t.name || null; }
      else {
        const g = ghsl ? ghsl.at(cx, cy) : 0;
        h = estimate(t, a, posKey(site.lat + cy / ATUtm.mpd(site.lat)[1], site.lng + cx / ATUtm.mpd(site.lat)[0]), g, defH, floorH, bin); est = bin ? 'ghsl-c' : g > 0 ? 'ghsl' : 'default';
        if (pg.domeWide) { h = areaHeight('mosque', a); est = 'landmark rule'; landmark = t.name || null; }
      }
      if (pg.domes && est !== 'wikidata') { h = domeGridHeight(pg.domes); est = 'landmark rule'; landmark = landmark || t.name || null; }
      if (pg.partTop && !pg.court) h = Math.min(h, Math.max(3, 0.6 * pg.partTop));
    }
    if (pg.lm && !landmark) landmark = t.name || null;
    return { gid, outer, holes, z0: z0 + minH, zm, z1: zm + Math.max(h, minH + 1), height: h, known: oh.known && !est, est, tags: t, osm: pg.osm, landmark, use: bin ? bin.use : null, band: bin ? bin.label : null, ...(pg.part ? { part: true, homes: pg.homes || [] } : { home: pg.home }), ...(pg.ruin ? { ruin: true } : {}), ...(pg.shell ? { shell: true } : {}), ...(pg.field ? { field: true } : {}), ...(pg.body ? { body: true } : {}), ...(pg.holds ? { holds: pg.partTop || 1 } : {}), ...(pg.domeRule ? { domeRule: true } : {}), ...(pg.domeWide ? { domeWide: true } : {}), ...(pg.domes ? { domes: pg.domes } : {}), ...(pg.court ? { court: true } : {}), ...(pg.split ? { split: pg.split } : {}), ...(towerH ? { towerH } : {}), ...(pg.lm ? { historicArea: pg.lm } : {}), ...(pg.tops ? { tops: pg.tops } : {}), ...(pg.core ? { core: pg.core } : {}), ...(pg.part && of(pg) ? { whole: of(pg) } : {}) };
  });
  // The tops, each as a piece of its building (on: its id).
  const topsOn = (host, H, tops, opts, more) => topHeights(H, tops, opts).map(({ pg: q, outer, role, h, foot, r }) => ({ ...host, tops: undefined, core: undefined, holds: undefined, split: undefined, body: undefined, towerH: undefined, gid: q.gid, outer, holes: q.holes, z1: host.zm + h, height: h, known: false, est: role === 'tower' ? 'landmark rule' : 'dome rule', tags: q.t, landmark: null, part: true, role, top: { foot, r }, ...more }));
  const extra = list.flatMap(m => { if (!m.tops) return []; const H = m.z1 - m.zm, church = CHURCH.test(m.tags.building || ''); m.tops = topsOn(m, H, m.tops, { church, area: Math.abs(signedArea(m.outer)), top: m.towerH || 0 }, { on: m.gid }); return m.tops; });
  topped.filter(pg => pg.lone).forEach(pg => pg.lone.forEach(q => { const gs = q.outer.map(([x, y]) => ground(x, y)), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2; extra.push(...topsOn({ z0, zm, use: null, band: null }, q.under, [q], { church: CHURCH.test(pg.t.building || ''), area: pg.a }, {})); }));
  list.push(...extra);
  return stand(list, ground);
}
// Pieces that start above the ground (min_height: a dome on its drum, the upper floors of a tower) stand on what is under
// them. The pieces of such a stack count their heights from one ground (zr), that of its largest piece on the ground: on a
// slope each piece had its own, and gaps opened between them. A piece keeps its floor when a sixth of its footprint rests
// on lower pieces, or when a tenth of its outline is held at the side by one (a bridge between two towers; not a dome).
// Otherwise the map leaves out what carries it: it goes down to the highest level where a third of it finds a hold, or to
// the ground. up: the piece starts above the ground. Heights in the model come from these through ATModel.levels.
function stand(ms, ground) {
  const foot = ms.map(m => Math.max(0, num(m.tags.min_height) || 0)), high = ms.map((_, i) => i).filter(i => foot[i] > 0); if (!high.length) return ms;
  const C = 50, cells = new Map(), key = (i, j) => i * 100003 + j, top = ms.map(m => m.z1 - m.zm), span = (r, k) => r.reduce((s, p) => [Math.min(s[0], p[k]), Math.max(s[1], p[k])], [Infinity, -Infinity]);
  const box = ms.map(m => [...span(m.outer, 0), ...span(m.outer, 1)]), size = m => Math.abs(signedArea(m.outer));
  const each = (b, f) => { for (let x = Math.floor((b[0] - 0.5) / C); x <= Math.floor((b[1] + 0.5) / C); x++) for (let y = Math.floor((b[2] - 0.5) / C); y <= Math.floor((b[3] + 0.5) / C); y++) f(key(x, y)); };
  box.forEach((b, i) => each(b, k => (cells.get(k) || cells.set(k, []).get(k)).push(i)));
  const near = i => { const s = new Set(), a = box[i]; each(a, k => (cells.get(k) || []).forEach(j => { const b = box[j]; if (j !== i && b[0] < a[1] + 0.5 && a[0] < b[1] + 0.5 && b[2] < a[3] + 0.5 && a[2] < b[3] + 0.5) s.add(j); })); return [...s]; };
  const on = (p, m) => inside(p, m.outer) && !m.holes.some(h => inside(p, h));
  const samples = i => { const [x0, x1, y0, y1] = box[i], d = Math.max(x1 - x0, y1 - y0) / 14, out = []; for (let x = x0 + d / 2; x < x1; x += d) for (let y = y0 + d / 2; y < y1; y += d) if (on([x, y], ms[i])) out.push([x, y]); return out.length ? out : ms[i].outer; };
  const toEdge = (p, r) => { let d = Infinity; r.forEach((a, k) => { const b = r[(k + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)); }); return d; };
  // What stands together, and on which ground.
  const root = ms.map((_, i) => i), find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, S = new Map();
  high.forEach(i => { const pts = samples(i), under = near(i).map(j => [j, pts.map(p => on(p, ms[j]))]).filter(u => u[1].some(Boolean)); S.set(i, { n: pts.length, under }); under.forEach(([j]) => { root[find(j)] = find(i); }); });
  high.sort((a, b) => foot[a] - foot[b]).forEach(i => {
    const { n, under } = S.get(i), f = foot[i], lower = under.filter(([j]) => foot[j] < f - 0.01), hold = Array.from({ length: n }, (_, k) => lower.reduce((h, [j, u]) => (u[k] ? Math.max(h, top[j]) : h), 0)), held = hold.filter(h => h >= f - 0.5);
    if (held.length >= n / 6) { foot[i] = held.reduce((a, h) => Math.min(a, h), f); return; }
    if (roofKind(ms[i].tags) !== 'dome') {
      const side = near(i).filter(j => foot[j] < f - 0.01 && top[j] >= f + 0.5), r = ms[i].outer; let all = 0, tied = 0; const by = new Set();
      const at = (p, j) => inside(p, ms[j].outer) || toEdge(p, ms[j].outer) < 0.3;
      r.forEach((p, k) => { const q = r[(k + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; all += l; const j = side.find(j => at(p, j) && at(m, j) && at(q, j)); if (j != null) { tied += l; by.add(j); } });
      if (tied >= all / 10) { by.forEach(j => { root[find(j)] = find(i); }); return; }
    }
    foot[i] = Math.min(f, hold.sort((a, b) => b - a)[Math.ceil(n / 3) - 1]);
  });
  const stacks = new Map(), stacked = new Set(high.map(find)); ms.forEach((_, i) => { const r = find(i); if (stacked.has(r)) (stacks.get(r) || stacks.set(r, []).get(r)).push(i); });
  stacks.forEach(l => {
    const down = l.filter(i => !foot[i]), base = (down.length ? down : l).reduce((a, b) => (size(ms[b]) > size(ms[a]) ? b : a)), zr = ms[base].zm;
    l.forEach(i => {
      const m = ms[i], gs = m.outer.map(p => ground(p[0], p[1])), g0 = Math.min(...gs); if (foot[i] < 0.01) foot[i] = 0;
      if (!foot[i] && (l.length === 1 || zr + top[i] < Math.max(...gs) + 1)) { m.z0 = g0; return; }   // alone, or so far down a slope that it would be buried
      m.zr = m.zm = zr; m.z1 = zr + top[i]; if (foot[i]) { m.z0 = zr + foot[i]; m.up = true; } else m.z0 = Math.min(g0, m.z1 - 1);
    });
  });
  return ms;
}

// The Open-Meteo elevation model (Copernicus GLO-90) is a surface model: in dense blocks it rides over the roofs.
// A morphological opening (running minimum, then running maximum) removes bumps narrower than the window and keeps
// real slopes, so the ground follows the streets. openProfile: samples along a line, step in metres.
// openGrid: a row-major n × n grid with spacing step.
// Open-Meteo returns the nearest 90 m cell, so dense samples come back as flat treads with cliffs between them.
// destair: each run of equal values becomes one point at the run's middle, joined by straight lines.
function destair(z) {
  const n = z.length, mid = [];
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && z[j + 1] === z[i]) j++; mid.push([(i + j) / 2, z[i]]); i = j + 1; }
  if (mid.length < 2) return z.slice();
  return z.map((_, i) => {
    if (i <= mid[0][0]) return mid[0][1];
    if (i >= mid[mid.length - 1][0]) return mid[mid.length - 1][1];
    let k = 0; while (mid[k + 1][0] < i) k++;
    const [a, za] = mid[k], [b, zb] = mid[k + 1];
    return za + (zb - za) * (i - a) / (b - a);
  });
}
// The same on a row-major n × n grid: rows first, then columns.
function destairGrid(e, n) {
  const a = e.slice();
  for (let j = 0; j < n; j++) destair(a.slice(j * n, j * n + n)).forEach((v, i) => a[j * n + i] = v);
  for (let i = 0; i < n; i++) destair([...Array(n)].map((_, j) => a[j * n + i])).forEach((v, j) => a[j * n + i] = v);
  return a;
}
// keep: never lower a point by more than this many metres, so narrow real summits survive (Ankara Kalesi).
function openProfile(z, step, win = 60, keep = 12) {
  z = destair(z);
  const w = Math.max(1, Math.round(win / 2 / step)), n = z.length;
  const run = (a, f) => a.map((_, i) => f(...a.slice(Math.max(0, i - w), Math.min(n, i + w + 1))));
  return run(run(z, Math.min), Math.max).map((v, i) => Math.max(v, z[i] - keep));
}
function openGrid(e, n, step, win = 200, keep = 12) {
  e = destairGrid(e, n);
  const w = Math.max(1, Math.round(win / 2 / step));
  const pass = (a, f) => a.map((_, k) => { const i = k % n, j = Math.floor(k / n), v = [];
    for (let b = Math.max(0, j - w); b <= Math.min(n - 1, j + w); b++) for (let c = Math.max(0, i - w); c <= Math.min(n - 1, i + w); c++) v.push(a[b * n + c]);
    return f(...v); });
  return pass(pass(e, Math.min), Math.max).map((v, k) => Math.max(v, e[k] - keep));
}

// OSM coastlines run with land on the left. Join the ways into chains, cut them to the square, and close each
// piece along the square's edge clockwise (keeping the sea on the right).
function seaRings(ways, R) {   // ways in local metres; R = half-size of the square
  if (!ways.length) return [];
  const key = p => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  let chains = ways.map(w => w.slice());
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < chains.length && !merged; i++) for (let k = 0; k < chains.length; k++) {
      if (i === k) continue;
      if (key(chains[i][chains[i].length - 1]) === key(chains[k][0])) { chains[i] = chains[i].concat(chains[k].slice(1)); chains.splice(k, 1); merged = true; break; }
    }
  }
  const ins = p => Math.abs(p[0]) < R && Math.abs(p[1]) < R;   // strict: a vertex on the edge counts as outside, so the piece still gets an entry
  const per = p => { const [x, y] = p, e = 1e-6;   // position along the edge, counter-clockwise from the south-west corner
    if (Math.abs(y + R) < e) return x + R; if (Math.abs(x - R) < e) return 2 * R + y + R; if (Math.abs(y - R) < e) return 4 * R + (R - x); return 6 * R + (R - y); };
  const cross = (p, q) => {   // first point where segment p→q meets the square's edge, with its t
    let best = null;
    for (const [ax, v] of [[0, R], [0, -R], [1, R], [1, -R]]) {
      if (q[ax] === p[ax]) continue;
      const t = (v - p[ax]) / (q[ax] - p[ax]); if (t < 0 || t > 1) continue;
      const pt = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])], o = 1 - ax;
      if (Math.abs(pt[o]) <= R + 1e-9 && (!best || t < best.t)) best = { t, pt: [Math.max(-R, Math.min(R, pt[0])), Math.max(-R, Math.min(R, pt[1]))] };
    }
    return best;
  };
  const pieces = [], islands = [];
  chains.forEach(c0 => {
    let c = c0; const closed = key(c[0]) === key(c[c.length - 1]);
    if (closed && c.every(ins)) { islands.push(c); return; }
    if (!closed && c.length > 1) {   // a chain that stops inside the square (data cut short): extend its end segments outwards
      const ext = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L0 = Math.hypot(dx, dy) || 1; return [b[0] + dx / L0 * 4 * R, b[1] + dy / L0 * 4 * R]; };
      if (ins(c[0])) c = [ext(c[1], c[0]), ...c];
      if (ins(c[c.length - 1])) c = [...c, ext(c[c.length - 2], c[c.length - 1])];
    }
    let cur = ins(c[0]) ? null : null;
    for (let i = 0; i + 1 < c.length; i++) {
      const p = c[i], q = c[i + 1], pi = ins(p), qi = ins(q);
      if (pi && cur) cur.push(p);
      if (pi && !qi) { const x = cross(q, p); if (cur && x) { cur.push(x.pt); cur.exit = x.pt; pieces.push(cur); } cur = null; }
      else if (!pi && qi) { const x = cross(p, q); cur = x ? [x.pt] : null; if (cur) cur.entry = x.pt; }
      else if (!pi && !qi) {   // a segment may pass through the square without a vertex inside
        const a = cross(p, q), b = cross(q, p);
        if (a && b && Math.hypot(a.pt[0] - b.pt[0], a.pt[1] - b.pt[1]) > 0.01) { const pc = [a.pt, b.pt]; pc.entry = a.pt; pc.exit = b.pt; pieces.push(pc); }
      }
    }
  });
  if (!pieces.length) {   // no coastline crosses the square: either all land, or open sea around islands
    if (!islands.length) return [];
    return [{ outer: [[-R, -R], [R, -R], [R, R], [-R, R]], holes: islands }];
  }
  const corners = [[-R, -R, 0], [R, -R, 2 * R], [R, R, 4 * R], [-R, R, 6 * R]];
  const used = new Set(), rings = [];
  pieces.forEach((pc, i0) => {
    if (used.has(i0)) return;
    const ring = []; let i = i0, guard = 0;
    while (guard++ < 50) {
      used.add(i); const cur = pieces[i]; ring.push(...cur);
      // Walk clockwise (decreasing perimeter position) from this exit to the nearest entry.
      const se = per(cur.exit);
      let bestJ = -1, bestD = Infinity;
      pieces.forEach((pj, j) => { const d = ((se - per(pj.entry)) % (8 * R) + 8 * R) % (8 * R); if (d < bestD) { bestD = d; bestJ = j; } });
      corners.slice().sort((a, b) => b[2] - a[2]).concat(corners.slice().sort((a, b) => b[2] - a[2]).map(c => [c[0], c[1], c[2] - 8 * R]))
        .forEach(c => { const d = se - c[2]; if (d > 1e-6 && d < bestD) ring.push([c[0], c[1]]); });
      if (bestJ === i0 || used.has(bestJ)) break;
      i = bestJ;
    }
    rings.push({ outer: ring, holes: islands.filter(s => inside(s[0], ring)) });
  });
  return rings;
}

// ---------- Roof shapes ----------
// OpenStreetMap roof:shape values folded into the five shapes drawn here (Overture carries the same values).
const ROOF_KIND = { gabled: 'gabled', gambrel: 'gabled', saltbox: 'gabled', round: 'gabled', hipped: 'hipped', 'half-hipped': 'hipped',
  side_hipped: 'hipped', mansard: 'hipped', pyramidal: 'pyramidal', cone: 'pyramidal', skillion: 'skillion', lean_to: 'skillion', dome: 'dome', onion: 'dome' };
const roofKind = t => ROOF_KIND[String(t['roof:shape'] || '').toLowerCase()] || (!t['roof:shape'] && (/^(dome|cupola)$/.test(t['building:part'] || '') || t['building:shape'] === 'dome') ? 'dome' : !t['roof:shape'] && t.man_made === 'obelisk' ? 'pyramidal' : null);
// Buildings with no roof:shape that may take a guessed hipped roof when small and low (30–300 m², 4–10 m).
const HOUSE = /^(house|detached|semidetached_house|bungalow|residential|farm|cabin|terrace|villa|yes)$/;

// The smallest rectangle around a ring (rotating calipers on its convex hull): centre c, unit vectors u (long side)
// and v, half-length hl, half-width hw, and fill = ring area / rectangle area.
function obb(r) {
  const P = r.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  P.forEach(p => { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
  P.slice().reverse().forEach(p => { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); });
  const H = lo.slice(0, -1).concat(hi.slice(0, -1));
  let best = null;
  H.forEach((p, i) => {
    const q = H[(i + 1) % H.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1e-6) return;
    const u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], v = [-u[1], u[0]];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    H.forEach(s => { const a = s[0] * u[0] + s[1] * u[1], b = s[0] * v[0] + s[1] * v[1]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); });
    const A = (a1 - a0) * (b1 - b0);
    if (!best || A < best.A) best = { A, u, v, a: (a0 + a1) / 2, b: (b0 + b1) / 2, ha: (a1 - a0) / 2, hb: (b1 - b0) / 2 };
  });
  if (!best) return null;
  const c = [best.u[0] * best.a + best.v[0] * best.b, best.u[1] * best.a + best.v[1] * best.b];
  const long = best.ha >= best.hb, u = long ? best.u : best.v, v = long ? best.v : [-best.u[0], -best.u[1]];
  return { c, u, v, hl: Math.max(best.ha, best.hb), hw: Math.min(best.ha, best.hb), fill: Math.abs(signedArea(r)) / Math.max(best.A, 1e-9) };
}

// The area centre of a ring, when every edge of the (anticlockwise) ring faces it, so a fan from it stays inside; else null.
function starCentre(r) {
  let a = 0, cx = 0, cy = 0;
  r.forEach((p, i) => { const q = r[(i + 1) % r.length], k = p[0] * q[1] - q[0] * p[1]; a += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k; });
  if (Math.abs(a) < 1e-9) return null;
  const c = [cx / (3 * a), cy / (3 * a)], s = a > 0 ? 1 : -1;
  return r.every((p, i) => { const q = r[(i + 1) % r.length]; return s * ((q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0])) > 1e-9; }) ? c : null;
}
// roof:direction in degrees from north, from a number or a compass point ("NNE"), or null.
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const bearing = v => { const i = COMPASS.indexOf(String(v || '').trim().toUpperCase()); return i >= 0 ? i * 22.5 : num(v); };
// The roof plan of a mass: { kind, roofH, wallH, guessed } or null (flat). total is its height from the middle
// ground (z1 − zm). A height that comes from building:levels alone counts the walls, so the roof goes on top (OSM:
// height runs to the top of the roof); a mapped or estimated height keeps its top and the walls get shorter.
const DOME_PART = 0.72;   // the dome of a whole building against its width
function roofPlan(m, floorH = 3, guess = false) {
  const t = m.tags || {}, r = m.outer;
  const eye = domeEye(m);
  if (!r || r.length < 3 || (m.holes && m.holes.length && !eye && !roofKind(t)) || m.wall || m.bridge || m.ruin || m.shell || m.lod2) return null;
  let kind = roofKind(t), guessed = false;
  if (m.domes && !kind && !(m.holes && m.holes.length)) {   // a dome on every bay; the height of the building is that of the domes
    const g = m.domes, total = m.z1 - m.zm, roofH = Math.min(domeRise(g), 0.45 * total); return roofH < 0.5 ? null : { kind: 'dome', roofH, wallH: total - roofH, guessed: true, B: obb(r), across: false, domeR: 0.42 * g.cell, grid: g, fan: null, eye: 0 };
  }
  if (!kind && guess && !t['roof:shape'] && !m.part && HOUSE.test(t.building || '')) {
    const total = m.z1 - m.zm, area = Math.abs(signedArea(r));
    if (area >= 30 && area <= 300 && total >= 4 && total <= 10) { kind = 'hipped'; guessed = true; }
  }
  let ruleDome = false;
  if (!kind && m.domeRule && !t['roof:shape']) { const Bd = obb(r); if (Bd && Bd.hw >= 5 && (Bd.hw <= 14 || m.domeWide || (m.part && Bd.hw <= 20)) && Bd.hw / Bd.hl >= 0.6 && Bd.fill >= 0.75) { kind = 'dome'; guessed = ruleDome = true; } }
  if (!kind) return null;
  const B = obb(r); if (!B) return null;
  // A pyramid or cone rises from every edge to one apex over the outline's centre (an eight-sided spire stays eight-sided,
  // a thin rib or pinnacle gets its point), when every edge can see that centre. A mapped roof that cannot be drawn
  // leaves a flat top at the height that keeps its volume (a pyramid a third of its height above the eaves, other
  // roofs half), not a block up to the ridge or the tip.
  const fan = kind === 'pyramidal' && starCentre(r);
  const flatTop = () => { const k = kind === 'pyramidal' ? 1 / 3 : 0.5, tot = m.z1 - m.zm, rh = num(t['roof:height']); return !guessed && rh && rh < tot ? { flat: tot - rh * (1 - k) } : null; };
  // One slope with a mapped direction is a single plane: it lies over any outline (the glass facets of a tower that leans
  // in from the ground to its tip, a triangle, a notched wing).
  const plane = kind === 'skillion' && bearing(t['roof:direction']) != null;
  if (m.holes && m.holes.length && !eye) return flatTop();   // around a courtyard only a flat roof is drawn
  if (!fan && !plane && (B.hw < 1 || kind === 'pyramidal')) return flatTop();   // (planes over a notched outline fold into each other)
  if (!fan && !plane && kind !== 'dome' && B.fill < (guessed ? 0.85 : 0.7)) return flatTop();   // pitched roofs only on outlines close to a rectangle
  const across = String(t['roof:orientation'] || '') === 'across';
  const pitch = Math.min(60, Math.max(5, num(t['roof:angle']) || (kind === 'skillion' ? 15 : guessed ? 25 : 30))) * rad;
  const span = kind === 'gabled' && across ? B.hl : B.hw;
  let roofH = num(t['roof:height']) || (num(t['roof:levels']) ? num(t['roof:levels']) * floorH : null), given = roofH != null;
  if (!given) roofH = kind === 'dome' ? Math.min(B.hw, B.hl) : kind === 'skillion' ? 2 * B.hw * Math.tan(pitch) : kind === 'pyramidal' ? Math.min(B.hw, B.hl) * Math.tan(pitch) : span * Math.tan(pitch);
  // The dome of a mosque by rule. On a large hall (a mosque cut from its courtyard) the
  // dome is the central one, about 0.45 of the hall's width across and nearly a half sphere, set on top of the walls
  // unless the hall's height is the dome's top (a Wikidata height). A part that is the domed hall of a mosque carries a
  // dome over its whole footprint, nearly a half sphere too.
  let domeR = Math.min(B.hw, B.hl), wide = false;
  if (ruleDome && m.domeWide && B.hw > 10) { domeR = Math.max(0.45 * B.hw, 10); roofH = Math.min(0.8 * domeR, 20); wide = true; }
  else if (ruleDome && m.part) roofH = Math.min(0.8 * domeR, 20);
  // Any other whole building (a small mosque, a bath) keeps a strip of flat roof around its dome, whose rise is less than
  // a half sphere, so the dome never looks larger than the building. An outline that is round itself is all dome.
  if (m.top && kind === 'dome') { domeR = m.top.r; roofH = Math.min(domeR, m.z1 - m.zm - m.top.foot + 0.01); given = true; }
  const whole = kind === 'dome' && !m.part && !wide && !t['building:part'], round = !ruleDome && r.length >= 8 && (d => Math.max(...d) < 1.12 * Math.min(...d))(r.map(q => Math.hypot(q[0] - B.c[0], q[1] - B.c[1])));
  if (whole && !round) { domeR = given ? Math.min(domeR, Math.max(DOME_PART * domeR, roofH)) : DOME_PART * domeR; if (!given) roofH = 0.8 * domeR; }
  // A roof height from the data is kept (a spire's 60 m); only a height worked out here is held to 14 m (domes 30 m).
  if (!given || ruleDome) roofH = Math.min(roofH, kind === 'dome' ? 30 : 14);
  let total = m.z1 - m.zm, wallH;
  const onTop = (!num(t.height) && num(t['building:levels']) && !num(t['roof:levels']) && !num(t['roof:height']) && !guessed) || (wide && m.est !== 'wikidata' && !m.known);
  // The walls keep at least 2.5 m, and on a part that starts high (min_height) they reach above its floor, so the roof
  // never turns the solid inside out.
  const low = Math.max(2.5, (num(t.min_height) || 0) + 0.5);
  if (whole && !round && !given) roofH = Math.min(roofH, onTop ? Math.max(1.5, 0.9 * total) : 0.45 * total);   // the walls stay the larger part
  if (onTop) wallH = total; else { wallH = total - roofH; if (wallH < low) { roofH = total - low; wallH = low; } }
  if (roofH < 0.5) return null;
  return { kind, roofH, wallH, guessed, B, across, domeR, fan: fan || null, eye };
}
// The round opening in the middle of a dome (the Pantheon): its radius, for a dome drawn with one small hole there; else 0.
function domeEye(m) {
  if (roofKind(m.tags || {}) !== 'dome' || !m.holes || m.holes.length !== 1) return 0;
  const B = obb(m.outer), h = m.holes[0], r = Math.sqrt(Math.abs(signedArea(h)) / Math.PI); return B && inside(B.c, h) && r < 0.6 * B.hw && h.every(p => Math.hypot(p[0] - B.c[0], p[1] - B.c[1]) < 0.7 * B.hw) ? r : 0;
}
// A dome with an opening: the walls and their top with the hole of the map, and a shell of its own from the edge to the rim.
function eyeDome(m, { wallH, roofH, domeR, eye, B }) {
  const n = 24, nv = 8, R = domeR, out = [...window.ATModel.walls([m.outer, ...m.holes], 0, wallH), ...window.ATModel.cap([m.outer, ...m.holes], 0, false), ...window.ATModel.cap([m.outer, ...m.holes], wallH, true)], r0 = Math.max(eye, Math.max(...m.holes[0].map(p => Math.hypot(p[0] - B.c[0], p[1] - B.c[1]))));
  const a1 = Math.acos(Math.min(0.95, r0 / R)), prof = [...Array(nv + 1)].map((_, k) => [R * Math.cos(a1 * k / nv), wallH + roofH * Math.sin(a1 * k / nv)]); prof.push([prof[nv][0], wallH]);   // up the shell, down the opening, back along the foot
  prof.forEach(([ra, za], k) => { const [rb, zb] = prof[(k + 1) % prof.length], at = (r, i, z) => [B.c[0] + r * Math.cos(i / n * 2 * Math.PI), B.c[1] + r * Math.sin(i / n * 2 * Math.PI), z]; for (let i = 0; i < n; i++) { const p = at(ra, i, za), q = at(ra, (i + 1) % n, za), s = at(rb, (i + 1) % n, zb), t = at(rb, i, zb); out.push([p, q, s], [p, s, t]); } });
  return out;
}

// The building as triangles of [x, y, dz] (dz above its middle ground; dz 0 is the floor), the way a LoD2 roof is
// stored (ATFabric.roofSolid → m.lod2.tris). Pitched shapes are the lowest of a few planes over the footprint (gabled 2,
// hipped and pyramidal 4, skillion 1): every plane's piece of the footprint is a planar roof face, and the walls follow
// the roof line along the outline. Domes stand on a flat top. Needs earcut.
// The middles of the bays and the radius of their domes, a little smaller where the outline cuts in (a cut corner has none).
function domesOn(ring, { grid: { nu, nv }, B, domeR }) {
  const out = [], at = (a, b) => [B.c[0] + B.u[0] * a + B.v[0] * b, B.c[1] + B.u[1] * a + B.v[1] * b];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = B.hl * ((2 * i + 1) / nu - 1), b = B.hw * ((2 * j + 1) / nv - 1); const r = [1, 0.9, 0.8, 0.7].map(k => k * domeR).find(r => [0, 1, 2, 3, 4, 5, 6, 7].every(k => inside(at(a + r * Math.cos(k * Math.PI / 4), b + r * Math.sin(k * Math.PI / 4)), ring))); if (r) out.push([...at(a, b), r]); }
  return out;
}
function roofSolid(m, plan) {
  const { kind, roofH, wallH, B, across, domeR } = plan, t = m.tags || {}, { c, hl, hw } = B, ATModel = window.ATModel;
  let u = B.u, v = B.v, a = hl, b = hw;
  if (kind === 'gabled' && across) { u = B.v; v = [-B.u[0], -B.u[1]]; a = hw; b = hl; }
  const A = p => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1], Bv = p => (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1];
  // Linear pieces f(p) = k0 + ka·A(p) + kb·B(p), each the roof's height above the eaves.
  let F;
  if (kind === 'gabled') F = [[roofH, 0, -roofH / b], [roofH, 0, roofH / b]];
  else if (kind === 'hipped') { const s = roofH / b; F = [[s * b, 0, -s], [s * b, 0, s], [s * a, -s, 0], [s * a, s, 0]]; }
  else if (kind === 'pyramidal') F = [[roofH, 0, -roofH / b], [roofH, 0, roofH / b], [roofH, -roofH / a, 0], [roofH, roofH / a, 0]];
  else if (kind === 'skillion') {
    const dir = bearing(t['roof:direction']);   // the way the slope faces (downhill), degrees from north
    if (dir != null) { const d = [Math.sin(dir * rad), Math.cos(dir * rad)], s = m.outer.map(p => (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]), s0 = Math.min(...s), s1 = Math.max(...s);
      v = d; b = Math.max(0.5, (s1 - s0) / 2); const mid = (s0 + s1) / 2; F = [[roofH / 2 + roofH * mid / (2 * b), 0, -roofH / (2 * b)]]; }
    else F = [[roofH / 2, 0, -roofH / (2 * b)]];
  }
  const out = [], z = p => wallH + Math.max(0, Math.min(...F.map(f => f[0] + f[1] * A(p) + f[2] * Bv(p))));
  const ring = m.outer;
  if (plan.fan) {   // walls up to the eaves, then a face from every edge to the apex
    const [ax, ay] = plan.fan, top = wallH + roofH;
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; out.push([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], wallH]], [[p[0], p[1], 0], [q[0], q[1], wallH], [p[0], p[1], wallH]], [[p[0], p[1], wallH], [q[0], q[1], wallH], [ax, ay, top]]); });
    out.push(...ATModel.cap([ring], 0, false));
    return out;
  }
  if (kind === 'dome' && plan.eye) return eyeDome(m, plan);
  if (kind === 'dome') {
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; out.push([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], wallH]], [[p[0], p[1], 0], [q[0], q[1], wallH], [p[0], p[1], wallH]]); });
    // The dome is its own closed shell (with its base disc) standing on the closed walls.
    out.push(...ATModel.cap([ring], 0, false), ...ATModel.cap([ring], wallH, true), ...(plan.grid ? domesOn(ring, plan).flatMap(q => ATModel.dome(q[0], q[1], wallH, q[2], roofH, 12, 4)) : ATModel.dome(c[0], c[1], wallH, domeR || Math.min(hw, hl), roofH, 24, 8)));
    return out;
  }
  // Where the roof line bends along the outline (two pieces meet as the lowest): those points go into the outline, so
  // the wall tops follow the roof; the floor and the wall feet keep the outline as it is (no points in a straight line,
  // which the triangulation would drop, leaving gaps).
  const lin = (f, p) => f[0] + f[1] * A(p) + f[2] * Bv(p), low = p => Math.min(...F.map(f => lin(f, p))), pairs = [];
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) pairs.push([F[i], F[j]]);
  const dense = [], bends = ring.map(() => []);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]; dense.push(p);
    const ts = [];
    pairs.forEach(([f, g]) => { const dp = lin(f, p) - lin(g, p), dq = lin(f, q) - lin(g, q); if (dp * dq >= 0) return;
      const s = dp / (dp - dq), x = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
      if (s > 1e-6 && s < 1 - 1e-6 && Math.abs(lin(f, x) - low(x)) < 1e-6) ts.push(s); });
    ts.sort((x, y) => x - y).forEach(s => { const x = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]; dense.push(x); bends[i].push(x); });
  });
  ring.forEach((p, i) => {   // each wall as a fan from its foot at p: foot p → foot q → top q → bends back → top p
    const q = ring[(i + 1) % ring.length], tops = [[q[0], q[1], z(q)], ...bends[i].slice().reverse().map(x => [x[0], x[1], z(x)]), [p[0], p[1], z(p)]], a0 = [p[0], p[1], 0];
    out.push([a0, [q[0], q[1], 0], tops[0]]);
    for (let k = 0; k + 1 < tops.length; k++) out.push([a0, tops[k], tops[k + 1]]);
  });
  out.push(...ATModel.cap([ring], 0, false));
  // Each piece's face: the outline clipped to where that piece is the lowest (Sutherland–Hodgman, half-plane by half-plane).
  F.forEach((f, i) => {
    let poly = dense;
    F.forEach((g, j) => {
      if (j === i || poly.length < 3) return;
      const d = p => lin(f, p) - lin(g, p), res = [];
      poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], dp = d(p), dq = d(q);
        if (dp <= 1e-9) res.push(p);
        if ((dp < -1e-9 && dq > 1e-9) || (dp > 1e-9 && dq < -1e-9)) { const s = dp / (dp - dq); res.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]); } });
      poly = res;
    });
    if (poly.length < 3 || Math.abs(signedArea(poly)) < 0.01) return;
    if (signedArea(poly) < 0) poly = poly.slice().reverse();
    ATModel.cap([poly], 0, true).forEach(tr => out.push(tr.map(q => [q[0], q[1], z(q)])));
  });
  return out;
}
// Every edge of the triangles used once each way (a closed, consistently turned shell); points matched to 0.1 mm.
function closedSolid(tris) {
  const E = new Map(), k = p => Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4) + ',' + Math.round(p[2] * 1e4);
  tris.forEach(t => { const K = t.map(k); for (let i = 0; i < 3; i++) { const e = K[i] + '>' + K[(i + 1) % 3]; E.set(e, (E.get(e) || 0) + 1); } });
  for (const [e, n] of E) { const [a, b] = e.split('>'); if (a !== b && (E.get(b + '>' + a) || 0) !== n) return false; }
  return true;
}
// Gives masses their roof shape: m.roof = { kind, guessed, h }, m.lod2 = { tris, h } (drawn like a LoD2 building) and
// the top m.z1 when the roof goes on top of the walls. keep(m) says which may take one (e.g. those not cut by the edge).
function roofs(ms, { floorH = 3, guess = false, keep = () => true } = {}) {
  let n = 0, g = 0;
  ms.forEach(m => {
    if (m.zm == null || !keep(m)) return;
    const plan = roofPlan(m, floorH, guess); if (!plan) return;
    if (plan.flat) { m.z1 = m.zm + plan.flat; m.height = plan.flat; return; }
    let tris; try { tris = roofSolid(m, plan); } catch (e) { return; }
    if (!tris.length) return;
    // Only a closed solid is kept: on an outline whose notches fold the roof planes into each other, a guessed roof is
    // left out and a mapped one gives a flat top at the height that keeps its volume.
    if (!closedSolid(tris)) { if (!plan.guessed) { const f = plan.wallH + plan.roofH * (plan.kind === 'pyramidal' ? 1 / 3 : 0.5); m.z1 = m.zm + f; m.height = f; } return; }
    const h = plan.wallH + plan.roofH;
    m.z1 = m.zm + h; m.height = h; m.lod2 = { tris, h }; m.roof = { kind: plan.kind, guessed: plan.guessed, shape: m.tags['roof:shape'] || (plan.kind === 'dome' ? 'dome' : 'hipped'), h: plan.roofH, ...(plan.grid ? { many: domesOn(m.outer, plan).length, counted: !!plan.grid.counted } : {}) };
    n++; if (plan.guessed) g++;
  });
  return { n, guessed: g };
}

window.ATFabric = { venue, isRuin, wallRing, domeGrid, domeRise, joinRings, topRole, topHeights, starCentre, underground, landmarkArea, areaHeight, roofKind, roofPlan, roofSolid, roofs, closedSolid, obb, LANDMARK, landmarkRule, posKey, outlineId, seaRings, estimate, kindHeight, band, inBand, bandFloors, genericName, destair, destairGrid, openProfile, openGrid, load, parse, svg, stats, area, xy, signedArea, clean, inside, osmHeight, fetchMasses, masses };
})();
