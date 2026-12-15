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
    if (t.building) out.buildings.push(rings(el));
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
  if (t.man_made === 'tower' || t.building === 'tower') return tt === 'clock' ? 18 : 14;
  if (t.historic === 'castle' || t.building === 'castle') return 20;
  if (t.building === 'mosque' || (t.amenity === 'place_of_worship' && t.religion === 'muslim')) return Math.round(Math.min(24, Math.max(9, 4 + Math.sqrt(a) * 0.2)));
  if (/^(church|cathedral|chapel|synagogue)$/.test(t.building || '')) return 14;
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
  [/castle|fortress|fort\b|citadel|kale/i, () => 14], [/clock tower|saat kulesi/i, () => 18], [/lighthouse|fener/i, () => 16], [/water tower|su terazisi/i, () => 14], [/tower|kule/i, () => 20],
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

// Overpass JSON → [{ gid, outer, holes, z0, z1, known, est, landmark }] in local metres; ground(x, y) gives the terrain height;
// ghsl (from ATGhsl.built or .load) estimates unknown heights, est says which source was used: 'ghsl' (90 m average),
// 'ghsl-c' (the 10 m class, alone or bounding the average), 'default', 'wikidata' or 'landmark rule'; use and band are
// the 10 m class's use ('residential' / 'non-residential') and height band ('6–15 m'), or null; heritage (from ATData.heritage, items in the same local metres or with lat/lng) lifts landmarks.
// ATData.context(site, R) gives { ghsl, heritage } for one call.
function masses(j, site, R, { defH = 9, floorH = 3, ground = () => 0, ghsl = null, heritage = null } = {}) {
  const P = g => xy(g.lat, g.lon, site), polys = [];
  const inBox = r => r.some(([x, y]) => Math.abs(x) <= R && Math.abs(y) <= R);
  j.elements.forEach(el => {
    const t = el.tags || {};
    if (!t.building) return;
    let ps = [];
    if (el.type === 'way' && el.geometry && el.geometry.length > 3) ps = [{ outer: el.geometry.map(P), holes: [], g: el.geometry }];
    else if (el.type === 'relation') {
      const ms = (el.members || []).filter(m => m.geometry && m.geometry.length > 3);
      ps = ms.filter(m => m.role !== 'inner').map(m => ({ outer: m.geometry.map(P), holes: [], g: m.geometry }));
      ms.filter(m => m.role === 'inner').forEach(m => {
        const hole = m.geometry.map(P), p = ps.find(p => inside(hole[0], p.outer));
        if (p) p.holes.push(hole);
      });
    }
    ps.forEach(p => {
      const outer = clean(p.outer, true);
      if (outer.length < 3 || !inBox(outer) || Math.abs(signedArea(outer)) < 2) return;
      polys.push({ outer, holes: p.holes.map(hh => clean(hh, false)).filter(hh => hh.length >= 3), t, a: Math.abs(signedArea(outer)), gid: outlineId(p.g) });
    });
  });
  // Each landmark item goes to the building it stands in, else the nearest within 15 m, among those with no height.
  const claim = new Map();
  (heritage || []).forEach(w => {
    const [wx, wy] = w.lat != null ? xy(w.lat, w.lng, site) : [w.x, w.y];
    let best = null, bd = 15;
    polys.forEach(pg => {
      if (osmHeight(pg.t, defH, floorH).known || claim.has(pg)) return;
      if (inside([wx, wy], pg.outer)) { best = pg; bd = -1; return; }
      if (bd < 0) return;
      const d = Math.min(...pg.outer.map(q => Math.hypot(q[0] - wx, q[1] - wy))); if (d < bd) { bd = d; best = pg; }
    });
    if (best && (w.height || landmarkRule(w, best.a))) claim.set(best, w);
  });
  return polys.map(pg => {
    const { outer, holes, t, a, gid } = pg, oh = osmHeight(t, defH, floorH), minH = num(t.min_height) || 0;
    // Base at the lowest ground under the footprint; the height counts from the middle ground, so on a slope the uphill side is not buried.
    const gs = outer.map(([x, y]) => ground(x, y)), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2;
    let h = oh.h, est = null, landmark = null;
    const bin = ghsl && ghsl.cls ? ghsl.cls.of(outer) : null;
    if (!oh.known) {
      const cx = outer.reduce((s, q) => s + q[0], 0) / outer.length, cy = outer.reduce((s, q) => s + q[1], 0) / outer.length;
      const w = claim.get(pg);
      if (w) { h = w.height || landmarkRule(w, a); est = w.height ? 'wikidata' : 'landmark rule'; landmark = w.name; }
      else {
        const g = ghsl ? ghsl.at(cx, cy) : 0;
        h = estimate(t, a, posKey(site.lat + cy / ATUtm.mpd(site.lat)[1], site.lng + cx / ATUtm.mpd(site.lat)[0]), g, defH, floorH, bin); est = bin ? 'ghsl-c' : g > 0 ? 'ghsl' : 'default';
      }
    }
    return { gid, outer, holes, z0: z0 + minH, z1: zm + Math.max(h, minH + 1), height: h, known: oh.known, est, tags: t, landmark, use: bin ? bin.use : null, band: bin ? bin.label : null };
  });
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

window.ATFabric = { LANDMARK, landmarkRule, posKey, outlineId, seaRings, estimate, band, inBand, bandFloors, genericName, destair, destairGrid, openProfile, openGrid, load, parse, svg, stats, area, xy, signedArea, clean, inside, osmHeight, fetchMasses, masses };
})();
