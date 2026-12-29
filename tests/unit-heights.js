// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: shared building heights, GHSL, coverage of the outlines, bare ground, national adapters. The list of parts is in unit.js.
const { ctx, DA, F, GH, near, OD, ok, TR, U } = require('./unit-shared.js');

// Shared heights: the same building gets the same height whatever the radius of the call, the source (ids differ
// between Overpass, OpenFreeMap and Overture) and the tool; a Wikidata item lifts the building it stands in.
{
  const site = { lat: 40.99, lng: 29.03 }, mL = 1 / U.mpd(40.99)[1], mG = 1 / U.mpd(40.99)[0];
  const sq = (x, y, w, id, tags = { building: 'yes' }) => ({ type: 'way', id, tags, geometry: [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]].map(([a, b]) => ({ lat: site.lat + b * mL, lon: site.lng + a * mG })) });
  const els = k => [sq(0, 0, 20, 1 + k), sq(40, 10, 15, 2 + k), sq(-60, 30, 12, 3 + k, { building: 'mosque', name: 'Test Camii' }), sq(100, -80, 30, 4 + k, { building: 'yes', 'building:levels': '5' }), sq(-120, -40, 18, 5 + k)];
  const gh = { at: (x, y) => 9 + (x > 0 ? 3 : 0) }, her = [{ name: 'Test Camii', kind: 'mosque', lat: site.lat + 36 * mL, lng: site.lng - 54 * mG, height: 31 }];
  const A = F.masses({ elements: els(0) }, site, 150, { ghsl: gh, heritage: her }), B = F.masses({ elements: els(1000) }, site, 500, { ghsl: gh, heritage: her });
  const hs = ms => ms.map(m => +(m.z1 - m.z0).toFixed(2)).join(',');
  ok(hs(A) === hs(B), `heights: radius 150 m and 500 m, and other ids, give the same heights (${hs(A)})`);
  const cami = A.find(m => m.tags.name === 'Test Camii'), five = A.find(m => m.tags['building:levels'] === '5');
  ok(cami.est === 'wikidata' && cami.height === 31 && cami.landmark === 'Test Camii' && five.known && five.height === 15, 'heights: the Wikidata item gives the mosque 31 m; OSM levels stay as tagged');
  ok(A.map(m => m.gid).join() === B.map(m => m.gid).join() && new Set(A.map(m => m.gid)).size === A.length && A.every(m => /^[0-9a-z]{9}$/.test(m.gid)) && F.masses({ elements: els(0) }, { lat: site.lat + 0.001, lng: site.lng }, 400).map(m => m.gid).join() === A.map(m => m.gid).join(),
    `building ids from the outline: the same with another radius, site or source id, one per building (${A.map(m => m.gid).join(' ')})`);
  const C = F.masses({ elements: els(0) }, site, 150, { ghsl: gh, heritage: [{ ...her[0], height: null }] });
  ok(C.find(m => m.landmark).est === 'landmark rule' && Math.abs(C.find(m => m.landmark).height - 10) < 0.01, 'heights: without a Wikidata height, a small mosque takes the rule (10 m)');
  ok(DA.areaOf('[out:json][bbox:40.98,29.02,41.00,29.04];way["building"];out geom;').half > 800 && Math.round(DA.areaOf('way(around:300,40.99,29.03)').half) === 300 && DA.themesOf('nwr["amenity"="cafe"];way["highway"]').join() === 'transportation,places',
    'data layer: query area from a bbox or around:, themes from the OSM keys');
  const T = (l, p, ty) => DA.ofmTags(l, p, ty);
  ok(T('building', { render_height: 12 }, 3).height === '12' && !T('building', { render_height: 5 }, 3).height && T('transportation', { class: 'minor', brunnel: 'bridge' }, 2).highway === 'residential' && T('transportation', { class: 'path', subclass: 'steps' }, 2).highway === 'steps' &&
    T('poi', { subclass: 'cafe', name: 'X' }, 1).amenity === 'cafe' && T('poi', { class: 'shop', subclass: 'supermarket' }, 1).shop === 'supermarket' && T('water', { class: 'ocean' }, 3).water === 'sea',
    'data layer: OpenFreeMap features read as OSM tags (5 m is the unknown-height default, so it is dropped)');
}
// GHS-BUILT-C (10 m classes): a building with no OSM height stays inside the height band of its class and takes its use.
{
  const site = { lat: 40.99, lng: 29.03 }, mL = 1 / U.mpd(40.99)[1], mG = 1 / U.mpd(40.99)[0];
  const sq = (x, y, w, id, tags = { building: 'yes' }) => ({ type: 'way', id, tags, geometry: [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]].map(([a, b]) => ({ lat: site.lat + b * mL, lon: site.lng + a * mG })) });
  const els = [sq(0, 0, 20, 1), sq(100, 0, 20, 2), sq(-100, 0, 20, 3), sq(0, 100, 20, 4, { building: 'yes', 'building:levels': '7' }), sq(0, -100, 6, 5)];
  // Classes by x: east of 50 m non-residential 15–30 m, west of -50 m residential up to 3 m, else residential 6–15 m.
  const cls = { of: ring => GH.bin(ring[0][0] > 50 ? 24 : ring[0][0] < -50 ? 11 : 13) };
  const H = F.masses({ elements: els }, site, 300, { ghsl: { at: () => 9, cls } }), C = F.masses({ elements: els }, site, 300, { ghsl: { at: () => 0, cls } }), O = F.masses({ elements: els }, site, 300, { ghsl: { at: () => 9 } });
  const by = (ms, i) => ms.find(m => Math.abs(m.outer[0][0] - [0, 100, -100, 0, 0][i]) < 1 && Math.abs(m.outer[0][1] - [0, 0, 0, 100, -100][i]) < 1);
  ok(by(H, 1).height >= 15 && by(H, 1).height <= 30 && by(O, 1).height < 15 && by(H, 2).height === 3 && by(O, 2).height > 3 && by(H, 0).height === by(O, 0).height && by(H, 0).est === 'ghsl-c' && by(O, 0).est === 'ghsl',
    `GHS-BUILT-C bounds the 90 m estimate: a 15–30 m class lifts ${by(O, 1).height} m to ${by(H, 1).height} m, an up-to-3 m class lowers ${by(O, 2).height} m to 3 m, 6–15 m keeps ${by(H, 0).height} m`);
  ok(by(C, 0).height >= 6 && by(C, 0).height <= 15 && by(C, 1).height >= 15 && by(C, 1).height <= 30 && by(C, 4).height === 6 && by(C, 0).est === 'ghsl-c',
    `GHS-BUILT-C alone (no 90 m average): ${by(C, 0).height} m in 6–15 m, ${by(C, 1).height} m in 15–30 m, a 36 m² shed at the band's bottom (${by(C, 4).height} m)`);
  ok(by(H, 1).use === 'non-residential' && by(H, 0).use === 'residential' && by(H, 1).band === '15–30 m' && by(H, 3).known && by(H, 3).height === 21 && by(H, 3).use === 'residential' && !by(O, 0).use,
    'GHS-BUILT-C use: residential or non-residential on each building; OSM levels stay as tagged');
  const B = [11, 12, 13, 14, 15, 21, 25, 5, 0].map(GH.bin);
  ok(B[0].hi === 3 && B[2].lo === 6 && B[4].hi === Infinity && B[5].use === 'non-residential' && B[6].label === 'over 30 m' && !B[7] && !B[8] && F.band(B[2], 3).join() === '2,5' && F.band(B[3], 3.2).join() === '5,9',
    'GHS-BUILT-C classes: 11–15 residential, 21–25 non-residential, five height bands; open space and no data give none');
  const [x0, y0] = GH.moll(0, 0), [xe] = GH.moll(0, 180), [, yn] = GH.moll(90, 0);
  ok(x0 === 0 && y0 === 0 && near(xe, 18040095.7, 1) && near(yn, 9020047.8, 1), 'Mollweide (ESRI:54009): origin, the edge at 180°, the pole');
}
// A made-up 10 m GHSL file (Mollweide, 512 × 512 tiles, every tile the same) served by range requests through ctx.fetch.
// Returns how many requests were made so far.
function mockGhslFile(raw) {
  const file = require('./fixtures/ghsl-file.js').ghslFile(raw), state = { asked: 0 };
  ctx.fetch = async (u, o) => {
    const [a, b] = o.headers.Range.slice(6).split('-').map(Number); state.asked++;
    const buf = file.range(a, b);
    return { status: 206, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
  };
  return state;
}
// GHS-BUILT-C reader against a made-up 10 m file: tiles read by range, local metres to cells within a few metres.
const ghslChecks = (async () => {
  // Cells in 50 m stripes by column: 24 (non-residential 15–30 m), then 13 (residential 6–15 m).
  const raw = new Uint8Array(512 * 512); for (let i = 0; i < raw.length; i++) raw[i] = Math.floor((i % 512) / 5) % 2 ? 13 : 24;
  const mock = mockGhslFile(raw);
  try {
    const site = { lat: 40.9875, lng: 29.0263 }, R = 1200, c = await GH.classes(site, R), mG = 1 / U.mpd(site.lat)[0];
    // Points in the middle of a stripe (by the exact projection) must read that stripe's class.
    let n = 0, bad = 0;
    for (let y = -R + 50; y < R; y += 400) for (let x = -R + 10; x < R - 10; x += 1.3) {
      const [X] = GH.moll(site.lat + y / U.mpd(site.lat)[1], site.lng + x * mG), col = (X + 18041000) / 10, f = col % 5;
      if (f < 2 || f > 3) continue;
      n++; if (c.at(x, y) !== (Math.floor((Math.floor(col) % 512) / 5) % 2 ? 13 : 24)) bad++;
    }
    const b = c.of([[-8, -8], [8, -8], [8, 8], [-8, 8]]);
    ok(n > 500 && !bad && c.cells > 50000 && c.share.residential && c.share['non-residential'] && b && /^(residential|non-residential)$/.test(b.use) && mock.asked < 30,
      `GHS-BUILT-C reader: ${n} points mid-stripe all read their class over 2.4 km (${bad} wrong), ${c.cells} built cells, ${mock.asked} range requests`);
  } finally { delete ctx.fetch; }
})();
// Coverage of the building outlines against the GHS-BUILT-S built-up surface, on a made-up file: 100 m stripes of columns
// with 60 m² of building in every 10 m cell, every second stripe empty.
const coverChecks = ghslChecks.then(async () => {
  const raw = new Uint8Array(512 * 512); for (let i = 0; i < raw.length; i++) raw[i] = Math.floor((i % 512) / 10) % 2 ? 0 : 60;
  mockGhslFile(raw);
  try {
    const site = { lat: 40.9875, lng: 29.0263 }, R = 250, S = await GH.surface(site, R);
    const stripe = c => Math.floor((c.c % 512) / 10), built = S.cells.filter(c => stripe(c) % 2 === 0), sq = (x, y) => ({ outer: [[x - 5, y - 5], [x + 5, y - 5], [x + 5, y + 5], [x - 5, y + 5]], holes: [] });
    ok(S.count > 100 && S.count === built.length && near(S.total, 60 * S.count, 1e-6) && S.cells.every(c => Math.abs(c.x) <= R && Math.abs(c.y) <= R), `built-up surface: ${S.count} built cells of the 500 m square, ${Math.round(S.total)} m² of building, none outside the square`);
    const full = GH.coverage(S, S.cells.map(c => sq(c.x, c.y)), R), half = GH.coverage(S, S.cells.filter(c => Math.floor(stripe(c) / 2) % 2 === 0).map(c => sq(c.x, c.y)), R), none = GH.coverage(S, [], R);
    ok(full.share > 0.97 && full.gap.length === 0, `coverage: outlines on every built cell give ${Math.round(100 * full.share)} %, no gap cells`);
    const wrong = half.gap.filter(g => { const c = S.cells.reduce((m, q) => Math.hypot(q.x - g.x, q.y - g.y) < Math.hypot(m.x - g.x, m.y - g.y) ? q : m); return Math.floor(stripe(c) / 2) % 2 === 0; }).length;
    ok(half.share > 0.4 && half.share < 0.6 && half.gap.length > 0.3 * S.count && wrong <= 0.1 * half.gap.length, `coverage: outlines on half of the built land give ${Math.round(100 * half.share)} %, ${half.gap.length} gap cells (${wrong} on covered land)`);
    ok(none.share === 0 && none.gap.length === S.count && none.footprint === 0 && none.outlined === 0, 'coverage: no outlines at all give 0 % and every built cell as a gap');
    // Outlines shifted by 8 m (the two sources never agree to the metre) still count, a hole in a building does not cover.
    const shifted = GH.coverage(S, S.cells.map(c => sq(c.x + 8, c.y)), R), holed = GH.coverage(S, [{ outer: [[-R, -R], [R, -R], [R, R], [-R, R]], holes: [[[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, y]) => [x * 0.99, y * 0.99])] }], R);
    ok(shifted.share > 0.9, `coverage: outlines 8 m off still count (${Math.round(100 * shifted.share)} %)`);
    ok(holed.share < 0.1, `coverage: a building whose hole leaves only a thin rim covers little (${Math.round(100 * holed.share)} %)`);
    // Walls and bridges are not buildings; too little built-up land gives no share.
    const wall = GH.coverage(S, S.cells.map(c => ({ ...sq(c.x, c.y), wall: true })), R), tiny = GH.coverage({ ...S, total: 500 }, [], R);
    ok(wall.share === 0 && tiny.share === null, 'coverage: wall and bridge pieces are not outlines; under 3000 m² of built-up land no share is given');
  } finally { delete ctx.fetch; }
});

const { floatTiff } = require('./fixtures/tiff.js');
// Bare ground: GEM-15 (15 m, UTM) with a lake masked out, GEDTM30 (30 m, lat/lng, predictor 2) filling the lake.
const bareChecks = coverChecks.then(async () => {
  const site = { lat: 40.9875, lng: 29.0263 }, u = U.toUtm(site.lat, site.lng, 35, false), gx0 = Math.floor(u.e) - 3000, gy0 = Math.floor(u.n) + 3000;
  const Lc = U.local(site), lake = (lat, lng) => { const [x, y] = Lc.xy(lat, lng); return Math.hypot(x - 200, y) < 150; };
  const gemF = (i, j) => { const X = gx0 + (i + 0.5) * 15, Y = gy0 - (j + 0.5) * 15, ll = U.fromUtm(X, Y, 35, false); return lake(ll.lat, ll.lng) ? NaN : 50 + 0.01 * (X - gx0); };
  const files = { [TR.GEM15(site.lat, site.lng)]: floatTiff({ W: 400, H: 400, T: 128, f: gemF, epsg: 32635, sx: 15, x0: gx0, y0: gy0 }),
    [TR.GEDTM30]: floatTiff({ W: 400, H: 400, T: 128, f: i => 1000 + 0.001 * i, epsg: 4326, sx: 1 / 3600, x0: site.lng - 200 / 3600, y0: site.lat + 200 / 3600, pred: 2 }) };
  let asked = 0;
  ctx.fetch = async (url, o = {}) => {
    if (o.method === 'HEAD') return { ok: false, status: 404 };
    const b = files[url]; if (!b) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const [a, z] = o.headers.Range.slice(6).split('-').map(Number); asked++;
    return { ok: true, status: 206, arrayBuffer: async () => b.slice(a, Math.min(z + 1, b.byteLength)) };
  };
  try {
    const urls = [TR.GEM15(40.9875, 29.0263), TR.GEM15(52.0116, 4.3571), TR.GEM15(-0.5, -90.5)].map(s => s.split('gem-15_v1.1.0/')[1]).join(' ');
    ok(urls === 'p40_p20/w29s40/dtm/zall/mosaic.tif p50_p0/w4s52/dtm/zall/mosaic.tif m10_m100/wm91sm1/dtm/zall/mosaic.tif', 'GEM-15 cell addresses (ten-degree folder, then w<lng>s<lat>, minus as m): ' + urls);
    const T = await TR.load(site, 500, { n: 51, ground: 'bare' }), at = (x, y) => T.z[Math.round((y + 500) / T.step) * T.n + Math.round((x + 500) / T.step)];
    const ue = U.toUtm(Lc.ll(-300, 0).lat, Lc.ll(-300, 0).lng, 35, false).e, plane = 50 + 0.01 * (ue - gx0);
    ok(T.ground === 'bare' && /^GEM-15 DTM · bare ground, gaps from GEDTM30 \d+% \(15 m\)$/.test(T.src) && near(at(-300, 0), plane, 0.05) && near(at(200, 0), 1000.2, 0.1) && near(at(500, 400), 50 + 0.01 * (U.toUtm(Lc.ll(500, 400).lat, Lc.ll(500, 400).lng, 35, false).e - gx0), 0.05),
      `bare ground: GEM-15 gives the ground (${at(-300, 0).toFixed(2)} m, plane ${plane.toFixed(2)}), GEDTM30 (read with its float predictor) fills the lake GEM-15 masks (${at(200, 0).toFixed(2)} m); "${T.src}", ${asked} range requests`);
    delete files[TR.GEM15(site.lat, site.lng)];
    const T2 = await TR.load(site, 500, { n: 51, ground: 'bare' });
    ok(/^GEDTM30 · bare ground \(30 m\)$/.test(T2.src) && near(T2.z[25 * 51 + 25], 1000.2, 0.1), `bare ground: outside GEM-15 the grid is all GEDTM30 ("${T2.src}")`);
  } finally { delete ctx.fetch; }
});
// National adapters: RD New, 3DBAG pages in local metres with closed roof solids, the TKGM parcel (mocked services).
const nationalChecks = bareChecks.then(async () => {
  const [ax, ay] = OD.toRd(52.1551744, 5.38720621), back = OD.fromRd(...OD.toRd(52.0116, 4.3571)), dl = Math.hypot((back.lat - 52.0116) * 111200, (back.lng - 4.3571) * 68500);
  ok(near(ax, 155000, 0.01) && near(ay, 463000, 0.01) && dl < 0.5, `RD New: Amersfoort is the origin (${ax.toFixed(2)}, ${ay.toFixed(2)}); Delft there and back within ${dl.toFixed(3)} m`);
  const ids = s => OD.national(s).map(a => a.id).join();
  ok(ids({ lat: 52.0116, lng: 4.3571 }) === 'nl-3dbag' && ids({ lat: 40.9875, lng: 29.0263 }) === 'tr-tkgm' && ids({ lat: 40.6098, lng: 43.093 }) === 'tr-tkgm' && ids({ lat: 48.85, lng: 2.35 }) === '' && ids({ lat: -23.5, lng: -46.6 }) === '',
    'national adapters: 3DBAG in the Netherlands, TKGM in Türkiye, none in Paris or São Paulo');
  const hole = OD.faceTris([[[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]], [[4, 0, 4], [4, 0, 6], [6, 0, 6], [6, 0, 4]]]), area = hole.reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2, 0);
  ok(near(area, 96, 1e-6) && hole.every(([a, b, c]) => ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) < 0), `a vertical wall face with a window: ${hole.length} triangles, ${area} m², all turned the way the face is`);
  const site = { lat: 52.0116, lng: 4.3571 }, [cx, cy] = OD.toRd(site.lat, site.lng), L = U.local(site);
  const page = require('./fixtures/bag.js').bagPage({ cx, cy, houses: [{ id: '1', ox: 0, oy: 0, w: 12, d: 8, e: 6, r: 3 }, { id: '2', ox: 40, oy: -20, w: 8, d: 10, e: 9, r: 4 }] });
  const B = OD.bagParse(page, L), vol = t => t.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
  const sa = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2, c0 = B[0] && B[0].outer.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
  ok(B.length === 2 && B[0].id === '1' && near(vol(B[0].tris), sa(B[0].outer) * (6 + 3 / 2), 0.05) && near(vol(B[1].tris), sa(B[1].outer) * (9 + 4 / 2), 0.05) && near(B[0].top - B[0].ground, 9, 1e-6) && sa(B[0].outer) > 0 && near(sa(B[0].outer), 96, 0.1) && Math.hypot(...c0) < 1.5 && Math.min(...B[0].tris.flat().map(p => p[2])) > -1e-6,
    `3DBAG page: two houses in local metres (centre ${c0.map(v => v.toFixed(2))}), closed roof solids facing out (${vol(B[0].tris).toFixed(1)} and ${vol(B[1].tris).toFixed(1)} m³), heights above their ground, footprint anticlockwise`);
  let answer = { status: 200, body: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[29.02617, 40.98761], [29.02606, 40.98746], [29.02632, 40.98738], [29.02639, 40.98756], [29.02617, 40.98761]]] },
    properties: { ilAd: 'İstanbul', ilceAd: 'Kadıköy', mahalleAd: 'Caferağa', adaNo: '146', parselNo: '12', alan: '1.454,50', nitelik: 'Kargir Apartman ' } } }, asked = '';
  ctx.fetch = async u => { asked = u; return { ok: answer.status === 200, status: answer.status, json: async () => answer.body }; };
  try {
    const p = await OD.tkgmParcel(40.9875, 29.0263);
    ok(/parsel\/40\.987500\/29\.026300\/$/.test(asked) && p.name === 'Caferağa 146/12' && p.area === 1454.5 && p.use === 'Kargir Apartman' && near(p.rings[0][0][0], 40.98761, 1e-9) && near(p.rings[0][0][1], 29.02617, 1e-9) && /TKGM/.test(p.credit),
      `TKGM parcel: name, area (1.454,50 → ${p.area} m²), use and the ring as lat/lng`);
    answer = { status: 403, body: 'Günlük sorgu limitini aştınız.,.' };
    const e = await OD.tkgmParcel(40.9875, 29.0263).then(() => null, e => e);
    ok(e && /a few parcel queries a day/.test(e.why), 'TKGM parcel: the daily limit (403) is said plainly');
  } finally { delete ctx.fetch; }
});

module.exports = { bareChecks, coverChecks, ghslChecks, nationalChecks };
