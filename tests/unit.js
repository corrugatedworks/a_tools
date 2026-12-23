// Unit checks for shared libraries (no browser). Run: node tests/unit.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console, setTimeout, clearTimeout, AbortController, Blob, Response, CompressionStream, DecompressionStream, earcut: require('earcut'), ClipperLib: require('clipper-lib'), Math, TextEncoder, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, ArrayBuffer, DataView, Map, Set, TextDecoder };
vm.createContext(ctx);
['assets/lib/fabric.js', 'assets/lib/model.js', 'assets/lib/utm.js', 'assets/lib/cog.js', 'assets/lib/terrain.js', 'assets/lib/land.js', 'assets/lib/export3d.js', 'assets/lib/pmtiles.js', 'assets/lib/overture.js', 'assets/lib/gisfiles.js', 'assets/lib/sentinel.js', 'assets/lib/landcover.js', 'assets/lib/opendata.js', 'assets/lib/sun.js', 'assets/lib/sunwind.js', 'assets/lib/laser.js', 'assets/lib/importfiles.js', 'assets/lib/data.js', 'assets/lib/sheet.js', 'assets/lib/parcel.js', 'assets/lib/ghsl.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
const { ATGhsl: GH, ATFabric: F, ATModel: M, ATUtm: U, ATTerrain: TR, ATLand: LD, ATExport: EX, ATPmtiles: PM, ATOverture: OV, ATGis: GIS, ATSentinel: S2, ATCover: CV, ATOpen: OD, ATSun: SUN, ATSunWind: SW, ATLaser: LZ, ATImport: IM, ATData: DA } = ctx.window;
ctx.ATUtm = U; ctx.ATGis = GIS;
ctx.ATSun = SUN;
ctx.ATSentinel = S2; ctx.ATTerrain = TR; ctx.ATCog = ctx.window.ATCog;
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const near = (a, b, e) => Math.abs(a - b) <= e;

// Roof stripping: a 20 m slope with +12 m building bumps 40 m wide every 100 m (5 m samples).
const step = 5, ground = i => 20 + i * step * 0.03, dsm = [...Array(120)].map((_, i) => ground(i) + ((i * step) % 100 < 40 ? 12 : 0));
const op = F.openProfile(dsm, step, 60);
const left = Math.max(...op.slice(10, 110).map((z, i) => z - ground(i + 10)));   // the ends keep a bump when a building sits on them
ok(left < 2.5, 'openProfile removes 12 m roof bumps (max left ' + left.toFixed(1) + ' m)');
const hill = [...Array(120)].map((_, i) => 80 * Math.exp(-(((i - 60) * step) ** 2) / (2 * 120 ** 2)));
ok(near(Math.max(...F.openProfile(hill, step, 60)), 80, 3), 'openProfile keeps a real hill');
const n = 12, g = [...Array(n * n)].map((_, k) => { const i = k % n, j = Math.floor(k / n); return 10 + i + ((i % 3 === 1 && j % 3 === 1) ? 12 : 0); });
const og = F.openGrid(g, n, 40, 100);
ok(og.every((z, k) => z - (10 + (k % n)) < 1.5), 'openGrid removes single-cell 12 m bumps');
const peak = [...Array(n * n)].map((_, k) => (k === 5 * n + 5 ? 90 : 0)), op2 = F.openGrid(peak, n, 90, 200);
ok(op2[5 * n + 5] >= 78, `openGrid keeps a narrow summit within 12 m (90 m peak → ${op2[5 * n + 5]} m; Ankara Kalesi was flattened)`);

// GHSL in villages reads about 3 m (houses averaged with empty ground): houses are two storeys there (Şirince).
ok(F.estimate({ building: 'house' }, 70, 12345, 3, 9, 3) === 6 && F.estimate({ building: 'yes' }, 120, 7, 4.2, 9, 3) === 6, 'GHSL under 5 m gives two-storey houses');
ok(F.estimate({ building: 'yes' }, 30, 7, 3, 9, 3) === 3, 'GHSL under 5 m keeps a small shed at one storey');
// Landmark names that only repeat the feature type are dropped (Çanakkale "feribot").
ok(['feribot', 'Cami', 'park', 'otopark', 'çay bahçesi'].every(F.genericName) && !['Güvenpark', 'Kızılay Meydanı', 'Yalı Camii', 'Anıtkabir', '天坛'].some(F.genericName), 'generic landmark names filtered, real names kept');

// Nearest-cell staircase: treads of equal values become a straight slope.
const stairs = [...Array(60)].map((_, i) => 100 + 10 * Math.floor(i / 10));   // 10 m steps every 10 samples
const ds = F.destair(stairs), jump = Math.max(...ds.slice(1).map((z, i) => Math.abs(z - ds[i])));
ok(jump < 1.5, `destair turns 10 m cliffs into a slope (largest step ${jump.toFixed(2)} m)`);
const sg = [...Array(144)].map((_, k) => 50 + 8 * Math.floor((k % 12) / 4) + 8 * Math.floor(Math.floor(k / 12) / 4)), dg = F.destairGrid(sg, 12);
ok(Math.max(...dg.map((z, k) => k % 12 ? Math.abs(z - dg[k - 1]) : 0)) < 3.5, 'destairGrid smooths a blocky grid');

// Meshes: closed solids with the right volume.
const vol = t => t.reduce((v, [a, b, c]) => v + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
const open = t => { const E = new Map(), k = p => p.map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(','); t.forEach(tr => { for (let i = 0; i < 3; i++) { const e = k(tr[i]) + '|' + k(tr[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); } });
  let bad = 0; E.forEach((v, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== v) bad++; }); return bad; };
const box = { outer: [[0, 0], [10, 0], [10, 20], [0, 20]], holes: [], c: [5, 10] };
let t = M.building(box, { z0: 0, z1: 9, top: 9, rr: 0, domeH: 0, pyrH: 0 });
ok(near(vol(t), 1800, 0.01) && !open(t), 'box building is closed, 1800 m³');
t = M.building(box, { z0: 0, z1: 9, top: 13, rr: 0, domeH: 0, pyrH: 4 });
ok(near(vol(t), 1800 + 800 / 3, 0.01) && !open(t), 'pyramid roof is closed, volume right');
const court = { outer: [[0, 0], [30, 0], [30, 30], [0, 30]], holes: [[[10, 10], [10, 20], [20, 20], [20, 10]]], c: [15, 15] };
t = M.building(court, { z0: 0, z1: 6, top: 6, rr: 0, domeH: 0, pyrH: 0 });
ok(near(vol(t), 800 * 6, 0.01) && !open(t), 'courtyard building is closed, hole subtracted');

// Roof shapes from OSM roof:shape (ATFabric.roofs): closed solids, ridge at the right height, the right volume.
{
  const r30 = 5 * Math.tan(Math.PI / 6), mk = (tags, z1 = 9, outer = [[0, 0], [10, 0], [10, 20], [0, 20]]) => ({ outer, holes: [], z0: 0, zm: 0, z1, tags, est: null });
  const top = m => Math.max(...m.lod2.tris.flat().map(p => p[2])), solid = m => m.lod2.tris;
  const g = mk({ building: 'house', height: '9', 'roof:shape': 'gabled' }); F.roofs([g]);
  ok(g.roof && g.roof.kind === 'gabled' && near(top(g), 9, 1e-6) && !open(solid(g)) && near(vol(solid(g)), 200 * (9 - r30) + 0.5 * 10 * r30 * 20, 0.05),
    `gabled roof: closed, ridge at the mapped 9 m, ${vol(solid(g)).toFixed(1)} m³`);
  const ridge = solid(g).flat().filter(p => near(p[2], 9, 1e-6));
  ok(ridge.every(p => near(p[0], 5, 1e-6)), 'gabled ridge runs along the long side (x = 5)');
  const hp = mk({ building: 'yes', height: '9', 'roof:shape': 'hipped' }); F.roofs([hp]);
  ok(!open(solid(hp)) && near(vol(solid(hp)), 200 * (9 - r30) + 10 * r30 * (3 * 20 - 10) / 6, 0.05), `hipped roof: closed, ${vol(solid(hp)).toFixed(1)} m³`);
  const py = mk({ building: 'yes', height: '9', 'roof:shape': 'pyramidal' }); F.roofs([py]);
  ok(!open(solid(py)) && near(vol(solid(py)), 200 * (9 - r30) + 200 * r30 / 3, 0.05), 'pyramidal roof: closed, volume right');
  const lv = mk({ building: 'house', 'building:levels': '3', 'roof:shape': 'gabled' }); F.roofs([lv], { floorH: 3 });
  ok(near(lv.z1, 9 + r30, 1e-6) && near(lv.height, 9 + r30, 1e-6), 'levels without a height: the roof goes on top of 9 m walls');
  const sk = mk({ building: 'yes', height: '9', 'roof:shape': 'skillion', 'roof:direction': '90' }); F.roofs([sk]);
  const zAt = (m, x) => Math.max(...solid(m).flat().filter(p => near(p[0], x, 1e-6)).map(p => p[2]));
  ok(!open(solid(sk)) && near(zAt(sk, 0), 9, 1e-6) && zAt(sk, 10) < 9 - 2, 'skillion facing east: high on the west wall, low on the east');
  const dm = mk({ building: 'mosque', height: '12', 'roof:shape': 'dome' }, 12, [[0, 0], [10, 0], [10, 10], [0, 10]]); F.roofs([dm]);
  ok(dm.roof && dm.roof.kind === 'dome' && near(top(dm), 12, 0.01), 'dome roof: top at the mapped 12 m');
  const rot = ([x, y]) => [x * Math.cos(0.5) - y * Math.sin(0.5) + 100, x * Math.sin(0.5) + y * Math.cos(0.5) - 40];
  const rh = mk({ building: 'yes', height: '9', 'roof:shape': 'hipped' }, 9, [[0, 0], [10, 0], [10, 20], [5, 20.02], [0, 20]].map(rot)); F.roofs([rh]);
  ok(rh.lod2 && !open(solid(rh)) && near(vol(solid(rh)), 1463.2, 1), `hipped roof on a turned outline with an extra corner: closed, ${vol(solid(rh)).toFixed(1)} m³`);
  const ell = mk({ building: 'yes', height: '9', 'roof:shape': 'gabled' }, 9, [[0, 0], [20, 0], [20, 5], [5, 5], [5, 20], [0, 20]]); F.roofs([ell]);
  ok(!ell.lod2, 'an L-shaped outline keeps a flat roof');
  // Landmark parts (Cologne Cathedral): a spire's mapped roof height is kept (not held to 14 m); an eight-sided spire
  // stays eight-sided; a thin triangular rib gets its point; a part that starts high keeps its walls above its floor;
  // a mapped pyramid on a notched outline gives a flat top at a third of its height above the eaves.
  const oct = [...Array(8)].map((_, i) => [6 * Math.cos(i * Math.PI / 4), 6 * Math.sin(i * Math.PI / 4)]);
  const sp = mk({ 'building:part': 'yes', height: '157', min_height: '71', 'roof:height': '61.6', 'roof:shape': 'pyramidal' }, 157, oct); F.roofs([sp]);
  const spLow = Math.min(...solid(sp).flat().filter(p => p[2] > 0.05).map(p => p[2]));
  ok(sp.lod2 && !open(solid(sp)) && near(sp.roof.h, 61.6, 1e-6) && near(top(sp), 157, 1e-6) && spLow > 71 && solid(sp).flat().filter(p => near(p[2], 157 - 61.6, 1e-6)).length >= 8,
    `a spire keeps its mapped 61.6 m roof over eight sides, closed, eaves at ${(157 - 61.6).toFixed(1)} m above its 71 m floor`);
  const rib = mk({ 'building:part': 'yes', height: '155', min_height: '71', 'roof:height': '61.6', 'roof:shape': 'pyramidal' }, 155, [[0, 0], [4, 0], [0, 3]]); F.roofs([rib]);
  ok(rib.lod2 && !open(solid(rib)) && near(top(rib), 155, 1e-6) && solid(rib).flat().filter(p => near(p[2], 155, 1e-6)).every(p => near(p[0], 4 / 3, 1e-6) && near(p[1], 1, 1e-6)), 'a thin triangular rib rises to one point over its centre, closed');
  const hi = mk({ 'building:part': 'yes', height: '30', min_height: '25', 'roof:height': '20', 'roof:shape': 'gabled' }, 30); F.roofs([hi]);
  ok(hi.lod2 && !open(solid(hi)) && Math.min(...solid(hi).flat().filter(p => p[2] > 0.05).map(p => p[2])) > 25, 'a roof taller than a high part leaves its walls above the part\'s floor (no solid turned inside out)');
  const notch = mk({ building: 'yes', height: '30', 'roof:height': '12', 'roof:shape': 'pyramidal' }, 30, [[0, 0], [10, 0], [10, 4], [6, 4], [6, 2], [4, 2], [4, 6], [10, 6], [10, 10], [0, 10]]); F.roofs([notch]);
  ok(!notch.lod2 && near(notch.z1, 18 + 4, 1e-6), `a mapped pyramid on a notched outline: a flat top at ${notch.z1} m (eaves 18 m + a third of 12 m)`);
  const hs = mk({ building: 'house' }, 6.5), ap = mk({ building: 'apartments' }, 6.5), big = mk({ building: 'house' }, 24);
  const rg = F.roofs([hs, ap, big], { guess: true });
  ok(rg.guessed === 1 && hs.roof && hs.roof.guessed && hs.roof.kind === 'hipped' && near(hs.z1, 6.5, 1e-6) && !ap.lod2 && !big.lod2, 'guessed hipped roofs only on small low houses, keeping their height');
  const none = mk({ building: 'house' }, 6.5); F.roofs([none]);
  ok(!none.lod2, 'no guessing unless asked');
  // Building parts: an outline covered by its parts is drawn by them (a dome on a drum, minarets).
  const el = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts.map(([x, y]) => ({ lat: 40 + y / 111000, lon: 29 + x / 85000 })) });
  const sq = (x0, y0, s) => [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s], [x0, y0]];
  const pm = F.masses({ elements: [el(1, { building: 'mosque', height: '25' }, sq(0, 0, 30)), el(2, { 'building:part': 'yes', height: '12' }, sq(0, 0, 30)),
    el(3, { 'building:part': 'yes', height: '25', min_height: '12', 'roof:shape': 'dome' }, sq(5, 5, 20))] }, { lat: 40, lng: 29 }, 200, {});
  ok(pm.length === 2 && pm.every(m => m.part) && pm.some(m => near(m.z0, 12, 0.5)), `building parts replace the outline they cover (${pm.length} masses, the dome part from 12 m)`);
}
const gm = M.ground((x, y) => 0.1 * x + 5, 50, 10, 5);
ok(near(vol([...gm.top, ...gm.base]), 100000, 0.1) && !open([...gm.top, ...gm.base]), 'printable ground slab is closed');
ok(near(vol(M.dome(0, 0, 0, 10, 10)), 2 / 3 * Math.PI * 1000, 120), 'dome volume close to a hemisphere');
ok(vol(M.spire([0, 0], 2, 0, 30, 5)) > 0, 'spire faces point outwards');
// Writers
const m = { parts: [{ name: 'b', layer: 'Buildings', tris: M.building(box, { z0: 0, z1: 9, top: 9, rr: 0, domeH: 0, pyrH: 0 }) }], lines: [{ layer: 'Streets', pts: [[0, 0, 0], [5, 5, 0]] }], points: [{ layer: 'Trees', p: [1, 2, 0] }], note: 'test' };
ok(M.obj(m).split('\nf ').length - 1 === 12, 'OBJ has 12 faces');
const dx = M.dxf(m); ok(dx.split('3DFACE').length - 1 === 12 && dx.includes('POLYLINE') && dx.includes('POINT') && dx.trim().endsWith('EOF'), 'DXF has faces, polyline, point and EOF');
ok(M.stl(m).byteLength === 84 + 12 * 50, 'STL size is right');

// ---------- Site Model libraries ----------
// UTM round trip and Sentinel-2 tile names (35TMK covers 25.7–27.1 E, 44.2–45.1 N).
const u = U.toUtm(40.1467, 26.4086), back = U.fromUtm(u.e, u.n, u.zone, u.south);
ok(u.zone === 35 && near(back.lat, 40.1467, 1e-7) && near(back.lng, 26.4086, 1e-7) && near(u.e, 449626.3, 0.5), `UTM forward and back (${u.e.toFixed(1)} E ${u.n.toFixed(1)} N)`);
// The local plane's scale against known lengths of a degree on WGS84 (latitude: 110 574 m at the equator, 111 132 m
// at 45°, 111 694 m at the pole; longitude: 111 320 m at the equator, 78 847 m at 45°, 55 800 m at 60°), and against
// UTM: 2 km north and 2 km east of Kadıköy and of Delft, UTM distance over its point scale (k0 (1 + x² / 2R²)).
const deg = [[0, 111320, 110574], [45, 78847, 111132], [60, 55800, 111412], [90, 0, 111694]];
ok(deg.every(([la, x, y]) => near(U.mpd(la)[0], x, 1) && near(U.mpd(la)[1], y, 1)), 'metres per degree on the WGS84 ellipsoid (equator, 45°, 60°, pole)');
const plane = [{ lat: 40.9875, lng: 29.0263 }, { lat: 52.0116, lng: 4.3571 }].map(o => {
  const L = U.local(o), z = U.zoneOf(o.lat, o.lng), u0 = U.toUtm(o.lat, o.lng, z), k = u => 0.9996 * (1 + ((u.e - 500000) / 6371000) ** 2 / 2);
  return [[0, 2000], [2000, 0]].map(([x, y]) => { const g = L.ll(x, y), u1 = U.toUtm(g.lat, g.lng, z); return Math.hypot(u1.e - u0.e, u1.n - u0.n) / k(u0) / 2000 - 1; });
}).flat();
ok(plane.every(d => Math.abs(d) < 2e-4), `local plane 2 km north and east within 0.02% of UTM (${plane.map(d => (d * 100).toFixed(3) + '%').join(', ')}; it was 0.45–0.64% short north–south)`);
const Lk = U.local({ lat: 40.9875, lng: 29.0263 }), rt = Lk.xy(...Object.values(Lk.ll(1234.5, -2345.6)));
ok(near(rt[0], 1234.5, 1e-6) && near(rt[1], -2345.6, 1e-6), 'local plane round trip');
ok(U.mgrs(45.1, 25.8).id === '35TMK' &&U.mgrs(-33.9, 18.4).zone === 34, 'Sentinel-2 tile name from a point');
// A cone 50 m high, radius 400 m, on a 101 × 101 grid of 10 m: contours are closed circles of the right size.
const cone = (n, st, f) => { const h = (n - 1) * st / 2, z = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = f(-h + i * st, -h + j * st); return TR.stats({ n, step: st, half: h, z }); };
const T1 = cone(101, 10, (x, y) => Math.max(0, 50 - Math.hypot(x, y) / 8));
const cl = TR.contours(T1, 10), c20 = cl.filter(l => l.z === 20);
const rad20 = c20.length === 1 ? Math.sqrt(Math.abs(TR.signedArea(c20[0].pts)) / Math.PI) : 0;
ok(c20.length === 1 && c20[0].closed && near(rad20, 240, 4), `contour at 20 m is one closed ring of radius 240 m (${rad20.toFixed(1)})`);
ok(cl.every(l => l.closed) && [...new Set(cl.map(l => l.z))].join() === '10,20,30,40,50', 'cone contours at 10 to 50 m, all closed');
// Plates: the region above 20 m is one piece of area π·240²; the base plate cut at the edge closes along the square.
const pl = TR.plateRegions(T1, 20);
ok(pl.length === 1 && near(Math.abs(TR.signedArea(pl[0].outer)), Math.PI * 240 * 240, 3000) && !pl[0].holes.length, 'plate above 20 m: one piece, right area');
const T2 = cone(101, 10, (x, y) => 30 + x / 20 - 20 * Math.exp(-(x * x + y * y) / 2e4));   // a slope with a hollow: plate with a hole
const pl2 = TR.plateRegions(T2, 25);
ok(pl2.length >= 1 && pl2.some(p => p.holes.length === 1 || p.outer.some(([x]) => near(Math.abs(x), 500, 1e-6))), 'plate on a slope closes along the square edge');
// Plates on rough ground: every grid point clearly above the level is on the plate and none clearly below it is. (A
// big outline was once mistaken for a hole and the whole plate lost.)
{
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const bumps = [...Array(60)].map(() => [rnd() * 200 - 100, rnd() * 200 - 100, 3 + rnd() * 9, rnd() * 8 - 4]);
  const T = cone(161, 1.25, (x, y) => 12 + x / 12 + bumps.reduce((a, [u, v, r, h]) => a + h * Math.exp(-((x - u) ** 2 + (y - v) ** 2) / (r * r)), 0));
  let wrong = 0, levels = 0;
  for (let L = Math.ceil(T.min) + 1; L < T.max; L += 0.5, levels++) {
    const rg = TR.plateRegions(T, L);
    for (let j = 2; j < T.n; j += 5) for (let i = 2; i < T.n; i += 5) {
      const z = T.z[j * T.n + i], q = [-T.half + i * T.step, -T.half + j * T.step];
      if (Math.abs(z - L) > 0.4 && rg.some(g => TR.inside(q, g.outer) && !g.holes.some(h => TR.inside(q, h))) !== z > L) wrong++;
    }
  }
  ok(!wrong && levels > 20, `plates on rough ground: ${levels} levels, no grid point on the wrong side (${wrong})`);
}
// The ground mesh for the files: within the tolerance of every grid point, no cracks, far fewer triangles; thinned lines.
{
  const n = 129, T = cone(n, 2, (x, y) => (x < 0 ? 0 : x * x / 400 + 3 * Math.sin(y / 17) * Math.min(1, x / 30)));
  const g = EX.gridMesh(T.z, n, 2, T.half, 0.05), edges = new Map(), nv = g.pos.length / 3; let area = 0, worst = 0, down = 0;
  for (let t = 0; t < g.idx.length; t += 3) {
    const v = [0, 1, 2].map(c => { const k = g.idx[t + c]; return [(g.pos[3 * k] + T.half) / 2, (g.pos[3 * k + 1] + T.half) / 2, g.pos[3 * k + 2]]; }), [a, b, c] = v;
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (d <= 0) down++; area += d / 2;
    for (let y = Math.min(a[1], b[1], c[1]); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.min(a[0], b[0], c[0]); x <= Math.max(a[0], b[0], c[0]); x++) {
      const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) worst = Math.max(worst, Math.abs(a[2] + u * (b[2] - a[2]) + w * (c[2] - a[2]) - T.z[y * n + x]));
    }
    for (let e = 0; e < 3; e++) { const p = g.idx[t + e], q = g.idx[t + (e + 1) % 3]; edges.set(p * nv + q, (edges.get(p * nv + q) || 0) + 1); }
  }
  const border = (p, q) => [0, 1].some(c => Math.abs(g.pos[3 * p + c]) === T.half && g.pos[3 * p + c] === g.pos[3 * q + c]);
  const cracks = [...edges].filter(([k, c]) => c > 1 || (!edges.has(k % nv * nv + Math.floor(k / nv)) && !border(Math.floor(k / nv), k % nv))).length;
  const full = 2 * (n - 1) ** 2;
  ok(area === (n - 1) ** 2 && !down && !cracks && worst <= 0.05 && g.idx.length / 3 < full / 3, `ground mesh for the files: ${g.idx.length / 3} of ${full} triangles, at most ${(worst * 100).toFixed(1)} cm off, no cracks`);
  const line = [...Array(101)].map((_, i) => [i, 0, i === 50 ? 2 : 0.001 * (i % 2)]), thin = EX.thinLine(line, false, 0.05);
  const ring = EX.thinLine([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]], true, 0.05);
  ok(thin.length === 5 && thin.some(p => p[2] === 2) && ring.length === 4, `lines thinned within 5 cm (${line.length} → ${thin.length} points), a ring stays a ring`);
}
// Shaping: a pad levels the ground under a building, a bench levels a road across a slope, a bed never rises downstream.
const T3 = cone(101, 4, (x, y) => 100 + 0.1 * x);
const bld = { outer: [[-20, -10], [20, -10], [20, 10], [-20, 10]], holes: [] };
TR.pads(T3, [bld], 4);
ok(near(TR.at(T3, -19, 0), TR.at(T3, 19, 0), 0.01) && near(bld.pad, 100, 0.5), `building pad is flat at the median ground (${bld.pad.toFixed(2)} m)`);
const T4 = cone(101, 4, (x, y) => 100 + 0.2 * y);
TR.benches(T4, [{ pts: [[-150, 0], [150, 0]], width: 8 }]);
ok(near(TR.at(T4, 0, -3), TR.at(T4, 0, 3), 0.05), 'road bench is level across the road');
const T5 = cone(101, 4, (x, y) => 100 - 0.05 * x + 3 * Math.sin(x / 15));
TR.channels(T5, [{ pts: [[-180, 0], [180, 0]], width: 4, depth: 1 }]);
const bed = [...Array(36)].map((_, i) => TR.at(T5, -175 + i * 10, 0));
ok(bed.every((z, i) => !i || z <= bed[i - 1] + 0.05), 'stream bed never rises downstream');
// Sudden jumps: land at 8 m beside a flat sea whose mask steps node by node along a diagonal coast becomes a bank that
// follows the real coastline (no node of the wall left at full height next to the sea), the sea stays at 0 m, ground
// away from the coast keeps its height; a 3 m step on a plain slope is eased, the slope itself is not changed.
{
  const n = 61, st = 2.5, h = (n - 1) * st / 2, T8 = cone(n, st, () => 8), sea = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -h + i * st, y = -h + j * st; if (x + 0.5 * y < -10) { sea[j * n + i] = 1; T8.z[j * n + i] = 0; } }
  const coast = [{ outer: [[-h - 50, -h - 50], [-10 + 0.5 * (h + 50), -h - 50], [-10 - 0.5 * (h + 50), h + 50], [-h - 50, h + 50]], holes: [] }];
  const B = TR.shoreBank(T8, sea, coast, 5), E = TR.easeJumps({ ...T8, z: B }, { thr: 0.5, fixed: sea }).z;
  let wall = 0, far = true, seaOk = true;
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) { const k = j * n + i, x = -h + i * st, y = -h + j * st, d = (x + 0.5 * y + 10) / Math.hypot(1, 0.5);
    if (sea[k]) { if (E[k] !== 0) seaOk = false; continue; }
    if (d < 1.5 && E[k] > 6) wall++;
    if (d > 15 && Math.abs(E[k] - 8) > 1e-6) far = false; }
  const T9 = cone(n, st, (x, y) => 0.3 * x + (y > 0 ? 3 : 0)), E9 = TR.easeJumps(T9, { thr: 0.5 }), row = j => T9.z[j * n + 40] - T9.z[j * n + 20];
  let step = 0; for (let j = 1; j < n; j++) step = Math.max(step, Math.abs(E9.z[j * n + 30] - E9.z[(j - 1) * n + 30])); const slope = Math.abs((E9.z[10 * n + 40] - E9.z[10 * n + 20]) - row(10));
  ok(wall === 0 && seaOk && far && step < 1.5 && slope < 1e-4 && E9.eased > 0,
    `sudden jumps: the coast wall becomes a bank (${wall} nodes left at the top next to the sea), the sea at 0 m, ground 15 m inland unchanged; a 3 m step eased to at most ${step.toFixed(2)} m between neighbours, the plain slope unchanged`);
}
// Capped easing on a coarse grid: a 100 m cliff above the sea on a 6.25 m grid moves no node more than half a step.
{
  const n = 41, st = 6.25, T = cone(n, st, x => x > 0 ? 100 : 0), sea = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) if (!T.z[k]) sea[k] = 1;
  const E = TR.easeJumps(T, { thr: Math.max(0.5, 0.02 * st * st), fixed: sea, cap: st / 2 });
  let most = 0; for (let k = 0; k < n * n; k++) most = Math.max(most, Math.abs(E.z[k] - T.z[k]));
  ok(E.eased > 0 && most <= st / 2 + 1e-4 && most > 1, `capped easing: a 100 m cliff on a 6.25 m grid changes at most ${most.toFixed(2)} m at a node (cap ${st / 2} m)`);
}
// Flow: on a tilted valley the main flow line runs down the valley floor.
const T6 = cone(81, 10, (x, y) => 200 - 0.05 * y + 0.002 * x * x);
const A6 = TR.analyse(T6, { streamArea: 5e4 });
const main = A6.streams.sort((a, b) => b.area - a.area)[0];
ok(main && main.pts.every(([x]) => Math.abs(x) <= 30) && main.pts[main.pts.length - 1][1] > 300, 'flow line follows the valley floor downhill (north)');
ok(near(A6.slope[40 * 81 + 40], Math.atan(0.05) * 180 / Math.PI, 0.1) && near(A6.aspect[40 * 81 + 40], 0, 1) && near(A6.aspect[40 * 81 + 50], 270, 15), 'slope and aspect: valley floor faces north, east side faces west');
// Two valleys side by side (floors at x = ±200 m, ridges at 0 and the edges): two catchments, HAND zero on the floors
// and rising up the sides, TPI and curvature read the floors as valleys and hollows, the ridge as a crest.
const T10 = TR.stats({ n: 81, step: 10, half: 400, z: Float32Array.from({ length: 81 * 81 }, (_, k) => { const i = k % 81, j = Math.floor(k / 81), x = -400 + i * 10, y = -400 + j * 10; return 100 - 0.05 * y + 8 * Math.abs(Math.cos(x * Math.PI / 400)); }) });
const A10 = TR.analyse(T10, { streamArea: 2e4, floodArea: 2e4 }), K = (i, j) => j * 81 + i;
ok(A10.basins.length >= 2 && A10.basin[K(20, 40)] > 0 && A10.basin[K(60, 40)] > 0 && A10.basin[K(20, 40)] !== A10.basin[K(60, 40)], `two valleys, ${A10.basins.length} catchments (${A10.basins.map(b => Math.round(b.area / 1e4) + ' ha').join(', ')})`);
ok(A10.hand[K(20, 40)] < 0.5 && A10.hand[K(30, 40)] > 3 && A10.hand[K(30, 40)] < A10.hand[K(38, 40)], `HAND: valley floor ${A10.hand[K(20, 40)].toFixed(2)} m, side ${A10.hand[K(30, 40)].toFixed(1)} m, near the ridge ${A10.hand[K(38, 40)].toFixed(1)} m`);
ok(A10.tpi[K(20, 40)] < -A10.tpiSd && A10.tpi[K(40, 40)] > 0 && A10.curv[K(20, 40)] > 0 && A10.curv[K(40, 40)] < 0 && A10.tri[K(30, 40)] > 0, 'TPI: floor below its surroundings, ridge above; curvature: floor a hollow, ridge a crest');
// Sea level rise floods only low ground connected to the sea: a hollow behind a ridge stays dry.
const zS = new Float32Array(9 * 9).fill(5); for (let i = 0; i < 9; i++) { zS[i] = 0; zS[9 + i] = 0.5; zS[18 + i] = 3; zS[27 + i] = 0.4; }
const seaM = new Uint8Array(81); for (let i = 0; i < 9; i++) seaM[i] = 1;
const fl = TR.inundate({ n: 9, z: zS }, seaM, 1);
ok(fl[9 + 4] === 1 && fl[27 + 4] === 0 && fl[4] === 0, 'sea level rise: the shore floods, the hollow behind the ridge stays dry, the sea itself is not counted');
// Land cover by rule on a 40 × 40 Sentinel-2 grid (10 m): evergreen woods (NW), deciduous woods on a slope (NE),
// water (SW), bare ground with a mapped building block (SE); then outlines, change and burn classes.
{
  const nC = 40, N2 = nC * nC, mk = f => { const a = new Float32Array(N2); for (let j = 0; j < nC; j++) for (let i = 0; i < nC; i++) a[j * nC + i] = f(i < 20 ? 'W' : 'E', j < 20 ? 'N' : 'S'); return a; };
  const quad = (o) => mk((ew, ns) => o[ns + ew]);
  const sum = { n: nC, step: 10, half: 200, scl: new Uint8Array(N2).fill(4), ndvi: quad({ NW: 0.75, NE: 0.7, SW: -0.2, SE: 0.1 }), ndwi: quad({ NW: -0.5, NE: -0.5, SW: 0.4, SE: -0.1 }), ndbi: quad({ NW: -0.3, NE: -0.3, SW: -0.5, SE: 0.1 }), nbr: quad({ NW: 0.5, NE: 0.5, SW: 0, SE: 0 }) };
  const win = { ...sum, ndvi: quad({ NW: 0.7, NE: 0.2, SW: -0.2, SE: 0.1 }) };
  const Tn = { n: 41, step: 10, half: 200 }, An = { slope: new Float32Array(41 * 41).fill(10), twi: new Float32Array(41 * 41).fill(5) };
  const cov = { at: (x, y) => (x > 100 && y < -100 ? 12 : 0) };
  const lc = CV.classify({ s2: sum, winter: win, T: Tn, A: An, cover: cov });
  const at = (x, y) => CV.clsAt(lc, x, y);
  ok(at(-100, 100) === 1 && at(100, 100) === 1 && at(-100, -100) === 9 && at(150, -150) === 8 && [6, 7].includes(at(50, -50)),
    `land cover: woods, water, a mapped building and bare or paved ground (${[at(-100, 100), at(100, 100), at(-100, -100), at(150, -150), at(50, -50)]})`);
  ok(CV.leafAt(lc, -100, 100) === 'conifer' && CV.leafAt(lc, 100, 100) === 'broad', 'land cover: green in winter is evergreen (conifer shapes), bare in winter is deciduous');
  ok(!lc.cls.some((c, q) => c === 8 && !(q % nC >= 30 && Math.floor(q / nC) >= 30)), 'land cover: buildings only where they are mapped');
  const vp = CV.vectorize(lc, { minArea: 100 }), tr = vp.find(c => c.key === 'tree'), trA = tr ? tr.polys.reduce((a, pg) => a + Math.abs(TR.signedArea(pg.outer)), 0) : 0;
  ok(tr && near(trA, 80000, 2500) && vp.find(c => c.key === 'water'), `land cover outlines: the woods cover 8 ha (${(trA / 1e4).toFixed(2)} ha)`);
  // Neighbouring classes share one border after simplifying: on a patchwork of five classes no two outlines cross.
  {
    let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, n = 60, seeds = Array.from({ length: 90 }, () => [rnd() * n, rnd() * n, 1 + Math.floor(rnd() * 5)]), cls = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cls[j * n + i] = seeds.reduce((b, s) => { const d = Math.hypot(s[0] - i, s[1] - j); return d < b[0] ? [d, s[2]] : b; }, [1e9, 0])[1];
    const rs = CV.regions({ n, step: 10, half: 300, cls }, [1, 2, 3, 4, 5], { minArea: 1 }).flatMap(c => c.polys.flatMap(pg => [pg.outer, ...pg.holes])), sg = rs.flatMap((r, k) => r.map((q, i) => [q, r[(i + 1) % r.length], k]));
    const sd3 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let cross = 0;
    for (let i = 0; i < sg.length; i++) for (let j = i + 1; j < sg.length; j++) { const [a, b, k] = sg[i], [c, d, l] = sg[j]; if (k !== l && sd3(a, b, c) * sd3(a, b, d) < -1e-6 && sd3(c, d, a) * sd3(c, d, b) < -1e-6) cross++; }
    ok(rs.length > 20 && cross === 0, `land cover outlines: ${rs.length} outlines of a patchwork, ${cross} crossings between neighbours`);
  }
  // A sports ground (code 13) is grass however green: a watered pitch reads as dense as woods.
  const lcS = CV.classify({ s2: sum, winter: win, T: Tn, A: An, cover: { at: (x, y) => (y > 0 ? LD.COVER.sport : 0) } });
  ok(CV.clsAt(lcS, -100, 100) === 3 && CV.clsAt(lcS, 100, 100) === 3 && !lcS.cls.some((c, q) => q < 20 * nC && c === 1), `land cover: a green sports ground stays grass, never trees (${[CV.clsAt(lcS, -100, 100), CV.clsAt(lcS, 100, 100)]})`);
  const old = { ...sum, ndvi: quad({ NW: 0.75, NE: 0.7, SW: -0.2, SE: 0.7 }), ndbi: quad({ NW: -0.3, NE: -0.3, SW: -0.5, SE: -0.3 }) };
  const now2 = { ...sum, ndvi: quad({ NW: 0.75, NE: 0.35, SW: -0.2, SE: 0.1 }) }, ch = CV.change(old, now2, cov);
  ok(ch.cls[35 * nC + 35] === 1 && ch.cls[25 * nC + 25] === 1 && ch.cls[5 * nC + 30] === 2 && ch.cls[5 * nC + 5] === 0, `change: green turned to roofs and paving is new building, thinned woods are vegetation lost (${ch.count})`);
  const pre = { ...sum, nbr: quad({ NW: 0.55, NE: 0.6, SW: 0, SE: 0 }) }, post = { ...sum, nbr: quad({ NW: 0.5, NE: -0.2, SW: 0, SE: 0 }) };
  const bu = CV.burn(pre, post, cov);
  ok(bu.cls[5 * nC + 30] === 4 && bu.cls[5 * nC + 5] === 0, 'burn: dNBR 0.8 is high severity, 0.05 is unburnt');
}
// Sea floor: the bathymetry under the sea mask, never above -0.5 m, deepening off the shore; land untouched.
{
  const n = 21, T = { n, step: 50, half: 500, z: new Float32Array(n * n).fill(12) }, sea = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) if (k % n < 10) { sea[k] = 1; T.z[k] = 0; }
  const B = { z: new Float32Array(n * n).map((_, k) => (k % n < 10 ? 3 - (10 - k % n) * 4 : 5)) };   // coarse data: +3 m at the shore, -37 m far out
  const d = OD.seaFloor(T, sea, B), row = [...Array(10)].map((_, i) => T.z[10 * n + i]);
  ok(d < -30 && row.every(v => v <= -0.5) && row.every((v, i) => !i || v >= row[i - 1] - 1e-6) && T.z[10 * n + 15] === 12, `sea floor: below -0.5 m everywhere, deepening offshore to ${d.toFixed(1)} m, land kept (${row.map(v => v.toFixed(1)).join(' ')})`);
}
// Sun and wind: a 20 m high east–west wall across a flat 400 m square (4 m cells).
const sunChecks = (async () => {
  const nT = 101, Tf = { n: nT, step: 4, half: 200, z: new Float32Array(nT * nT) };
  const wall = { outer: [[-200, -2], [200, -2], [200, 2], [-200, 2]], holes: [], z0: 0, z1: 20 };
  const S = SW.surface({ T: Tf, buildings: [wall], trees: [], n: 100 }), at = (x, y) => (Math.floor((200 - y) / 4)) * 100 + Math.floor((x + 200) / 4);
  const L = SW.lit(S, 30 * Math.PI / 180, Math.PI, new Uint8Array(100 * 100));   // sun in the south, 30° high: shadow 34.6 m to the north
  ok(L[at(0, -20)] === 1 && L[at(0, 20)] === 0 && L[at(0, 30)] === 0 && L[at(0, 42)] === 1, 'sun: a 20 m wall shades 35 m to the north of it with the sun 30° high in the south, not the south side');
  const r = await SW.sun(S, 40, 26, [{ Y: 2026, M: 6, D: 21 }], { tz: 3, stepMin: 30 }), w = await SW.sun(S, 40, 26, [{ Y: 2026, M: 12, D: 21 }], { tz: 3, stepMin: 30 });
  const open = r.hours[at(0, -150)], wOpen = w.hours[at(0, -150)], behind = w.hours[at(0, 10)];
  ok(open > 14 && open < 15.6 && wOpen > 8.5 && wOpen < 9.8 && behind < 0.6 && r.kwh[at(0, -150)] > 6 && w.kwh[at(0, -150)] < r.kwh[at(0, -150)] / 2,
    `sun at 40° N: ${open.toFixed(1)} h on open ground on 21 June, ${wOpen.toFixed(1)} h on 21 December and ${behind.toFixed(1)} h just north of the wall; ${r.kwh[at(0, -150)].toFixed(1)} against ${w.kwh[at(0, -150)].toFixed(1)} kWh/m²`);
  const R = SW.rose([{ month: 0, ws: 6, wd: 180 }, { month: 0, ws: 6, wd: 175 }, { month: 6, ws: 3, wd: 0 }, { month: 0, ws: 0.2, wd: 90 }], [11, 0, 1]);
  ok(Math.abs(R.freq[4] - 2 / 3) < 1e-9 && Math.abs(R.calm - 1 / 3) < 1e-9 && R.speed[4] === 6, 'wind rose: winter hours only, eight directions, calm hours apart');
  const E = SW.exposure(S, R, { reach: 200 });
  ok(E[at(0, 10)] < 0.6 && E[at(0, -10)] > 0.95, `wind from the south: ${Math.round(100 * E[at(0, 10)])}% just north of the wall, ${Math.round(100 * E[at(0, -10)])}% on its windward side`);
})();
// The opening view of a DXF: the header's extents hold every point in the entities (block copies aside) and touch them,
// and the *ACTIVE viewport looks straight down on their middle, tall enough for a window 1.7 times as wide as tall.
function dxfOpening(s) {
  const L = s.split('\n'), prs = []; for (let i = 0; i + 1 < L.length; i += 2) prs.push([+L[i], L[i + 1]]);
  const hv = n => { const i = prs.findIndex(p => p[0] === 9 && p[1] === n); return prs.slice(i + 1, i + 4).filter(p => [10, 20, 30].includes(p[0])).map(p => +p[1]); };
  const lo = hv('$EXTMIN'), hi = hv('$EXTMAX'), at = prs.findIndex(p => p[0] === 2 && p[1] === '*ACTIVE'), v = {}; for (let i = at + 1; prs[i][0] !== 0; i++) v[prs[i][0]] = +prs[i][1];
  const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity]; let ent = '', c = {}, flag = 0, on = false;
  const put = () => { if (on && (ent === 'VERTEX' && !(flag & 128 && !(flag & 64)) || ent === 'POINT' || ent === 'INSERT') && c[10] !== undefined) [10, 20, 30].forEach((g, k) => { a[k] = Math.min(a[k], c[g]); b[k] = Math.max(b[k], c[g]); }); };
  prs.forEach(([g, t]) => { if (g === 0) { put(); ent = t; c = {}; flag = 0; } else if (g === 2 && ent === 'SECTION') on = t === 'ENTITIES'; else if (g === 70) flag = +t; else if (g === 10 || g === 20 || g === 30) c[g] = +t; });
  const holds = [0, 1, 2].every(k => lo[k] <= a[k] + 0.002 && hi[k] >= b[k] - 0.002), w = hi[0] - lo[0], h = hi[1] - lo[1];
  return { lo, hi, a, b, h: v[40], ok: at > 0 && holds && near(v[12], (lo[0] + hi[0]) / 2, 0.01) && near(v[22], (lo[1] + hi[1]) / 2, 0.01) && v[16] === 0 && v[26] === 0 && v[36] === 1 && v[51] === 0 && v[40] >= h && v[40] * 1.7 >= w && v[40] < 1.2 * Math.max(h, w / 1.7) && !s.includes('[object') };
}
// Laser files: single-stroke numbers, LightBurn layers and paths, a vector PDF with one page per sheet; boundary files.
const laserChecks = (async () => {
  const sq = [[0, 0], [40, 0], [40, 30], [0, 30]], piece = { outer: sq, holes: [[[5, 5], [10, 5], [10, 10], [5, 10]]], score: [[[20, 5], [35, 5], [35, 25], [20, 25]]], lines: [[[2, 28], [38, 28]]], cut: [], label: '12a', labelAt: [20, 15], nums: [{ text: '7', at: [30, 10], h: 2 }] };
  const sheets = [{ items: [{ p: piece, dx: 5, dy: 5 }] }, { items: [{ p: { ...piece, label: '3' }, dx: 5, dy: 5 }] }];
  const Ly = LZ.layers(sheets[0]), nums = LZ.strokeText('12a', 0, 0, 6);
  ok(Ly.cut.length === 2 && Ly.score.length === 2 && Ly.num.length === nums.length + LZ.strokeText('7', 0, 0, 2).length && nums.every(l => l.every(([x, y]) => Math.abs(x) < 9 && Math.abs(y) <= 3.1)), `laser layers: 2 cuts, 2 scores, ${Ly.num.length} number strokes, centred on the label point`);
  const lb = LZ.lbrn2(sheets, 100, 60, { title: 'Test' }), shapes = (lb.match(/<Shape Type="Path"/g) || []).length;
  ok(/^<\?xml/.test(lb) && (lb.match(/<CutSetting /g) || []).length === 3 && /<name Value="Numbers"\/>/.test(lb) && shapes === sheets.map(LZ.layers).reduce((a, L) => a + L.cut.length + L.score.length + L.num.length, 0) && /V40\.000 10\.000c0x1c1x1/.test(lb) && lb.includes('<PrimList>L0 1L1 2L2 3L3 0</PrimList>'), `LightBurn file: three layers (Cut, Score, Numbers) and ${shapes} paths, closed rings close`);
  const pdf = new Uint8Array(await (await LZ.pdf(sheets, 100, 60, { title: 'Test' })).arrayBuffer()), txt = new TextDecoder('latin1').decode(pdf);
  const xrefAt = +txt.match(/startxref\n(\d+)/)[1], offs = [...txt.slice(xrefAt).matchAll(/^(\d{10}) 00000 n /gm)].map(m => +m[1]);
  ok(txt.startsWith('%PDF-1.4') && (txt.match(/\/Type \/Page /g) || []).length === 2 && txt.slice(xrefAt).startsWith('xref') && offs.every((o, i) => txt.slice(o).startsWith(`${i + 1} 0 obj`)) && /MediaBox \[0 0 283\.46 170\.08\]/.test(txt), 'laser PDF: one page per sheet at the sheet size, cross-reference offsets point at their objects');
  // Preview beside the sheets (never cut): grey PREVIEW layer in the DXF, tool layer T1 in LightBurn, page 1 of the PDF,
  // with the credit drawn in single-stroke letters (ş, U, C and © included; ö and ı fall back to o and i).
  const pv = { lines: [{ pts: [[0, 0], [50, 0], [50, 50], [0, 50]], closed: true }], w: 50, h: 50, title: ['Kadıköy · 1:1000', 'preview, do not cut'] };
  const dx = LZ.dxf(sheets, 100, 60, { preview: pv }), lbp = LZ.lbrn2(sheets, 100, 60, { title: 'T', preview: pv }), svp = LZ.svg(sheets, 100, 60, 'T', { preview: pv });
  const pdp = new TextDecoder('latin1').decode(new Uint8Array(await (await LZ.pdf(sheets, 100, 60, { title: 'T', preview: pv })).arrayBuffer()));
  const credit = LZ.strokeText(LZ.CREDIT, 0, 0, 6, 'left'), sheetX = [...dx.matchAll(/\n8\nSHEET\n10\n([\d.]+)/g)].map(m => +m[1]);
  ok(/\n2\nPREVIEW\n/.test(dx) && /8\nPREVIEW/.test(dx) && sheetX[0] >= 110 && /CutIndex="30"/.test(lbp) && /id="preview"/.test(svp) && svp.includes('Utku Coşkuner') && (pdp.match(/\/Type \/Page /g) || []).length === 3 && pdp.includes('/Author (\\(c\\) 2026 Utku Coskuner)'),
    `laser preview: a PREVIEW layer left of the sheets (first sheet at x ${sheetX[0]}), T1 in LightBurn, page 1 of the PDF, the credit in the files`);
  const vw = dxfOpening(dx);
  ok(vw.ok && near(vw.hi[0], sheetX[0] + 100 + 30 + 100, 0.01), `laser DXF opens in plan on the whole drawing: extents ${vw.lo.map(v => v.toFixed(0))} to ${vw.hi.map(v => v.toFixed(0))}, view ${vw.h.toFixed(0)} mm high`);
  ok(credit.length >= 20 && LZ.strokeText('Kadıköy', 0, 0, 4).length === LZ.strokeText('kadikoy', 0, 0, 4).length && LZ.strokeText('ş', 0, 0, 4).length === 2, `single-stroke credit (${credit.length} strokes) and Turkish letters folded`);
  // Streets one plate down on the cone (plates at 10, 20, 30, 40 m: radii 320, 240, 160, 80) with a 20 m street
  // through the middle: on each plate the street is cut away where the next plate does not cover it; the top plate
  // falls in two; the base keeps it; a hollow plate keeps a rim under the next one.
  const levels = [10, 20, 30, 40], regs = [[{ outer: [[-500, -500], [500, -500], [500, 500], [-500, 500]], holes: [] }], ...levels.map(z => TR.plateRegions(T1, z))];
  const road = LZ.strips([{ pts: [[-500, 0], [500, 0]], hw: 10 }]), low = LZ.lowerRoads(regs, road);
  const inReg = (rg, p) => rg.some(g => TR.inside(p, g.outer) && !g.holes.some(h => TR.inside(p, h)));
  const areaOf = rg => rg.reduce((a, g) => a + Math.abs(LZ.ringArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(LZ.ringArea(h)), 0), 0);
  const lowOk = [1, 2, 3].every(k => { const r = [320, 240, 160, 80][k - 1], r2 = [320, 240, 160, 80][k]; return !inReg(low[k], [(r + r2) / 2, 0]) && inReg(low[k], [(r + r2) / 2, 30]) && inReg(low[k], [r2 / 2, 0]) && inReg(low[k - 1], [(r + r2) / 2, 0]); });
  const cutA = areaOf(regs[2]) - areaOf(low[2]);
  ok(lowOk && low[4].length === 2 && !inReg(low[4], [0, 0]) && areaOf(low[0]) === 1e6 && near(cutA, 2 * 20 * 80, 160), `streets one plate down: cut on each plate up to the next one's contour (plate 2 loses ${Math.round(cutA)} m², 3200 expected), the top plate in two, the base whole`);
  const hol = LZ.hollow(low, 20);
  ok(!inReg(hol[1], [0, 120]) && inReg(hol[1], [0, 230]) && inReg(hol[1], [0, 280]) && inReg(hol[1], [200, 0]) && hol[0].length === 1 && !hol[0][0].holes.length && areaOf(hol[4]) === areaOf(low[4]),
    'hollow plates: cut away under the next plate but for a 20 m rim (and under its street notch), the base and the top plate whole');
  const rib = LZ.hollow(low, 20, [], { pitch: 120, width: 10 });
  ok(inReg(rib[1], [0, 60]) && inReg(rib[1], [120, 60]) && inReg(rib[1], [-120, 60]) && inReg(rib[1], [60, 120]) && !inReg(rib[1], [60, 60]) && !inReg(rib[1], [-60, 60]) && !inReg(rib[1], [60, 165]) && inReg(rib[1], [0, 230]) && areaOf(rib[1]) > areaOf(hol[1]) && areaOf(rib[4]) === areaOf(hol[4]),
    'hollow plates with ribs: bars of 10 m cross the 440 m opening every 120 m from the middle of the model, the openings between them stay cut away, the rim and the top plate are as before');
  // Ribs of all the plates on one grid: on an egg-shaped hill off the middle, with a block standing in the hollow, every
  // rib of a plate lies on board of the plate below.
  const hill = [430, 330, 210, 120].map((r, k) => [{ outer: Array.from({ length: 72 }, (_, i) => { const a = i / 36 * Math.PI, e = r * (1 + 0.25 * Math.cos(2 * a + k)); return [37 + 13 * k + e * Math.cos(a), -21 + e * 0.8 * Math.sin(a)]; }), holes: [] }]);
  const eggs = [[{ outer: [[-600, -600], [600, -600], [600, 600], [-600, 600]], holes: [] }], ...hill], blk = []; blk[2] = [[[90, 40], [130, 40], [130, 70], [90, 70]]];
  const bare = LZ.hollow(eggs, 15, blk), grid = LZ.hollow(eggs, 15, blk, { pitch: 70, width: 8 }); let ribPts = 0, air = 0;
  for (let k = 2; k < 5; k++) for (let x = -500; x <= 600; x += 3) for (let y = -500; y <= 500; y += 3) { const q = [x + 0.3, y + 0.7]; if (q.some(v => Math.abs(v - 70 * Math.round(v / 70)) < 4) && inReg(grid[k], q) && !inReg(bare[k], q)) { ribPts++; if (!inReg(grid[k - 1], q)) air++; } }
  ok(ribPts > 300 && air === 0, `ribs on one grid: ${ribPts} points on the ribs of three plates, ${air} of them without board under them`);
  // A loop street (first point = last point) is cut all the way round, and a street leaving the square at a slant or
  // meeting another at an angle leaves no wedge of board.
  const loop = [[0, 0], [60, 0], [60, 50], [0, 50], [0, 0]], st = LZ.lowerRoads([eggs[0], eggs[0]], LZ.strips([{ pts: loop, hw: 4 }, { pts: [[100, 0], [200, 0]], hw: 6 }, { pts: [[200, 0], [260, 80]], hw: 6 }, { pts: [[300, 300], [600, 520]], hw: 6 }]))[1];
  ok(loop.slice(1).every((b, i) => !inReg(st, [(loop[i][0] + b[0]) / 2, (loop[i][1] + b[1]) / 2])) && inReg(st, [30, 25]) && !inReg(st, [201.5, -4]) && !inReg(st, [599.5, 524.5]), 'streets one plate down: a loop street loses all its sides, no wedge is left at a bend between two streets or at the edge of the square');
  // Water on the plates: a lake on plate 1 drawn twice, partly under plate 2 and with a building in it.
  const sqr = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], lakeR = { outer: sqr(-100, -100, 100, 100).reverse(), holes: [sqr(-20, -20, 20, 20)] }, up1 = [{ outer: sqr(0, -200, 200, 200), holes: [] }];
  const wt = LZ.waterTops([eggs[0], [{ outer: sqr(-300, -300, 300, 300), holes: [] }], up1], [eggs[0], [{ outer: sqr(-300, -300, 300, 300), holes: [] }], up1], [lakeR, { ...lakeR }], LZ.outlines([sqr(-80, 60, -60, 80)]));
  ok(wt[0].length === 0 && near(areaOf(wt[1]), 20000 - 800 - 400, 1) && near(areaOf(wt[2]), 20000 - 800, 1), `water on the plates: the part in sight on each (${wt.map(g => Math.round(areaOf(g))).join(', ')} m²), without the island and the building, a lake drawn twice counted once`);
  const lp = LZ.labelPoint(hol[1][0].outer, hol[1][0].holes, 3);
  ok(inReg(hol[1], lp), 'a plate label sits on the plate, not in its hollow');
  // Guide lines: open polylines, never on a cut line, never over a hole or outside the piece.
  const gp = LZ.guides({ outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [[[40, 40], [40, 60], [60, 60], [60, 40]]], cut: [], score: [[[10, 10], [30, 10], [30, 30], [10, 30]], [[0, 0], [100, 0], [100, 100], [0, 100]]], lines: [[[5, 50], [95, 50]], [[50, 0], [50, 100]]] });
  const gs = gp.lines, ringL = gs.find(l => l.length === 5);
  ok(gp.score.length === 0 && ringL && ringL[0].join() === '10,10' && ringL[4].join() === '10,10' && gs.length === 5 && !gs.some(l => l.some(([x, y]) => x < 0.1 || x > 99.9 || y < 0.1 || y > 99.9)),
    'guide lines: a building ring becomes an open line from its first point back to it; the plate edge, copied as a guide, is dropped');
  ok(gs.filter(l => l[0][1] === 50).length === 2 && !gs.some(l => l.some(([x, y]) => x > 40.2 && x < 59.8 && y > 40.2 && y < 59.8)) && gs.filter(l => l[0][0] === 50).length === 2, 'guide lines stop at a hole of the piece and start again on the far side');
  // No two lines on each other: two buildings with a wall in common, the outline of the next plate along both and along
  // the edge of this plate, a line 0.3 beside that edge, and a line that crosses the buildings.
  {
    const g = LZ.guides({ outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [], cut: [], score: [[[20, 20], [30, 20], [30, 30], [20, 30]], [[30, 20], [40, 20], [40, 30], [30, 30]]], next: [[[0, 0], [60, 0], [60, 30], [20, 30], [0, 30]]], lines: [[[10, 99.7], [90, 99.7]], [[10, 25], [50, 25]]] });
    const len = g.lines.reduce((s, l) => s + l.reduce((t, q, i) => t + (i ? Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0), 0);
    // Buildings 40 + 30, the next plate 30 + 20 + 20 (not its 60 + 30 on the edge, nor 20 along the buildings), the crossing line 40.
    ok(near(len, 180, 1.5) && !g.lines.some(l => l.some(q => q[1] > 99)) && g.lines.some(l => l[0].join() === '10,25' && l[l.length - 1].join() === '50,25'),
      `guide lines: no line lies on another one (${len.toFixed(1)} of 180 drawn), a cut line wins, and lines that cross stay whole`);
  }
  const kml = '<kml><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>26.40,40.14,0 26.41,40.14,0 26.41,40.15,0 26.40,40.14,0</coordinates></LinearRing></outerBoundaryIs><innerBoundaryIs><LinearRing><coordinates>1,1 2,2 3,3</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark></kml>';
  const kr = IM.fromKml(kml), gj = IM.fromGeoJson({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[[[26.4, 40.1], [26.5, 40.1], [26.5, 40.2], [26.4, 40.1]]]] } }] });
  const site = { lat: 40.1467, lng: 26.4086 }, z = U.toUtm(site.lat, site.lng);
  const dxfL = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LWPOLYLINE', '8', 'P', '90', '3', '70', '1', '10', '0', '20', '0', '10', '100', '20', '0', '10', '100', '20', '50', '0', 'ENDSEC', '0', 'EOF'].join('\n');
  const dxfU = ['0', 'LWPOLYLINE', '10', String(z.e), '20', String(z.n), '10', String(z.e + 100), '20', String(z.n), '10', String(z.e + 100), '20', String(z.n + 100), '0', 'EOF'].join('\n');
  const dl = IM.fromDxf(dxfL, site), du = IM.fromDxf(dxfU, site), back = U.local(site).xy(...du[0][2]);
  ok(kr.length === 1 && kr[0].length === 4 && kr[0][1][0] === 40.14 && kr[0][1][1] === 26.41 && gj.length === 1 && dl.length === 1 && dl[0].length === 3 && near(U.local(site).xy(...dl[0][1])[0], 100, 0.01) && near(back[0], 100, 1.5) && near(back[1], 100, 1.5),
    'boundaries: KML outer ring (holes left out), GeoJSON multipolygon, DXF in metres from the site and in UTM');
  const zz = await GIS.zip([{ name: 'doc.kml', data: kml }, { name: 'files/a.txt', data: 'x'.repeat(500) }]), un = await GIS.unzip(zz);
  ok(un.length === 2 && new TextDecoder().decode(un[0].data) === kml && un[1].data.length === 500, 'KMZ: the ZIP reader gets back what the writer stored and deflated');
  {
  // Your own building outlines: GeoJSON, KML and DXF, heights and levels, coordinates found out or declared.
  const file = (name, str) => ({ name, arrayBuffer: async () => { const b = Buffer.from(str); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  const osn = { lat: 42.026058, lng: 35.147468 }, Ls = U.local(osn), bsq = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]], llOf = ring => ring.map(([e, n]) => { const g = Ls.ll(e, n); return [g.lng, g.lat]; });
  const gjb = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: 'Hall', Height: '12,5 m' }, geometry: { type: 'Polygon', coordinates: [llOf(bsq(0, 0, 40)), llOf(bsq(10, 10, 10))] } },
    { type: 'Feature', properties: { 'building:levels': 4 }, geometry: { type: 'MultiPolygon', coordinates: [[llOf(bsq(60, 0, 20))], [llOf(bsq(90, 0, 20))]] } }] };
  const o1 = await IM.buildings(file('own.geojson', JSON.stringify(gjb)), osn), back1 = Ls.xy(...o1.items[0].rings[0][1]);
  ok(o1.items.length === 3 && o1.items[0].rings.length === 2 && o1.items[0].height === 12.5 && o1.items[0].label === 'Hall' && o1.items[1].levels === 4 && !o1.items[1].height && o1.crs.mode === 'wgs84' && !o1.crs.assumed && near(back1[0], 40, 0.05) && near(back1[1], 0, 0.05),
    'own buildings (GeoJSON): polygons with a hole and multipolygons, height "12,5 m" and levels read, WGS 84 found, positions exact');
  const zS = U.toUtm(osn.lat, osn.lng), proj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [bsq(0, 0, 30).map(([e, n]) => [zS.e + e, zS.n + n])] } }] };
  const o2 = await IM.buildings(file('p.geojson', JSON.stringify(proj)), osn), o3 = await IM.buildings(file('p.geojson', JSON.stringify({ ...proj, crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::32636' } } })), osn);
  ok(o2.crs.mode === 'utm' && o2.crs.assumed && /guess/.test(o2.crs.text) && near(Math.hypot(...Ls.xy(...o2.items[0].rings[0][2])), 42.43, 0.1) && o3.crs.mode === 'utm' && !o3.crs.assumed && /EPSG:32636/.test(o3.crs.text),
    'own buildings: projected numbers without a crs are read as UTM of the site and said to be a guess; a declared UTM crs is used and not a guess');
  let why = ''; try { await IM.buildings(file('x.geojson', JSON.stringify({ ...proj, crs: { type: 'name', properties: { name: 'EPSG:5254' } } })), osn); } catch (e) { why = e.why; }
  const o4 = await IM.buildings(file('x.geojson', JSON.stringify({ ...proj, crs: { type: 'name', properties: { name: 'EPSG:5254' } } })), osn, { crs: 'utm' });
  ok(/EPSG:5254.*cannot read/.test(why) && o4.items.length === 1, 'own buildings: a crs this tool cannot read is said plainly, and the user can still choose the coordinates');
  const kmlb = '<kml><Document><Placemark><name>Shop</name><ExtendedData><SchemaData><SimpleData name="floors">3</SimpleData></SchemaData></ExtendedData><MultiGeometry>' +
    [bsq(0, 0, 20), bsq(40, 0, 20)].map((r, k) => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${llOf(r).map(c => c.join(',') + ',0').join(' ')}</coordinates></LinearRing></outerBoundaryIs>${k ? '' : `<innerBoundaryIs><LinearRing><coordinates>${llOf(bsq(5, 5, 5)).map(c => c.join(',')).join(' ')}</coordinates></LinearRing></innerBoundaryIs>`}</Polygon>`).join('') + '</MultiGeometry></Placemark></Document></kml>';
  const o5 = await IM.buildings(file('own.kml', kmlb), osn);
  ok(o5.items.length === 2 && o5.items[0].rings.length === 2 && o5.items[1].rings.length === 1 && o5.items.every(i => i.levels === 3 && i.label === 'Shop') && o5.crs.mode === 'wgs84', 'own buildings (KML): two polygons of one placemark, the hole, the name and floors from its data');
  const dx = (pairs, extra = [], head = []) => [...head, '0', 'SECTION', '2', 'ENTITIES', ...pairs, ...extra, '0', 'ENDSEC', '0', 'EOF'].join('\n');
  const lw = (r, flag, thick) => ['0', 'LWPOLYLINE', '8', 'B', '90', String(r.length), '70', String(flag), ...(thick ? ['39', String(thick)] : []), ...r.flatMap(([x, y]) => ['10', String(x), '20', String(y)])];
  const plv = r => ['0', 'POLYLINE', '8', 'B', '66', '1', '70', '1', ...r.flatMap(([x, y]) => ['0', 'VERTEX', '8', 'B', '10', String(x), '20', String(y)]), '0', 'SEQEND'];
  const dxfb = dx([...lw(bsq(0, 0, 30).slice(0, 4), 1, 9), ...lw(bsq(50, 0, 30), 0), ...plv(bsq(100, 0, 20).slice(0, 4)), ...lw(bsq(150, 0, 20).slice(0, 3), 0)]);
  const o6 = await IM.buildings(file('own.dxf', dxfb), osn, { crs: 'local' });
  ok(o6.items.length === 3 && o6.items[0].height === 9 && !o6.items[1].height && near(Ls.xy(...o6.items[1].rings[0][0])[0], 50, 0.05) && o6.crs.mode === 'local' && /metres from the site centre/.test(o6.crs.text),
    'own buildings (DXF): closed polylines (flag, repeated first point, POLYLINE with vertices) are buildings, open ones are not, a thickness is the height');
  const dmm = dx([...lw(bsq(0, 0, 20000).slice(0, 4), 1)], [], ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC']);
  const o7 = await IM.buildings(file('mm.dxf', dmm), osn, { crs: 'local' });
  ok(near(Ls.xy(...o7.items[0].rings[0][1])[0], 20, 0.05) && /0\.001 m/.test(o7.crs.text), 'own buildings (DXF): a drawing in millimetres is scaled to metres, and the text says so');
  let w1 = '', w2 = '', w3 = ''; try { await IM.buildings(file('o.dxf', dx(lw(bsq(0, 0, 9).slice(0, 4), 0))), osn); } catch (e) { w1 = e.why; } try { await IM.buildings(file('o.zip', 'x'), osn); } catch (e) { w2 = e.why; } try { await IM.buildings(file('o.geojson', JSON.stringify({ type: 'Point', coordinates: [1, 2] })), osn); } catch (e) { w3 = e.why; }
  ok(/closed polylines/.test(w1) && /Shapefiles cannot be read/.test(w2) && /polygons/.test(w3), 'own buildings: files with no building outline say so in plain words');
  }
})();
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
// Shapefile and ZIP writers.
ok(GIS.crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'CRC-32 check value');
const shpFiles = GIS.shapefiles([
  { type: 'Feature', properties: { layer: 'building', height: 9.5, name: 'Yalı Camii' }, geometry: { type: 'Polygon', coordinates: [[[26.4, 40.1], [26.401, 40.1], [26.401, 40.101], [26.4, 40.101], [26.4, 40.1]], [[26.4002, 40.1002], [26.4002, 40.1004], [26.4004, 40.1004], [26.4004, 40.1002], [26.4002, 40.1002]]] } },
  { type: 'Feature', properties: { layer: 'tree', kind: 'broad', height: 8 }, geometry: { type: 'Point', coordinates: [26.4005, 40.1005] } }], 'x_');
const shpB = shpFiles.find(f => f.name === 'x_building.shp').data, shpV = new DataView(shpB.buffer, shpB.byteOffset), dbfB = shpFiles.find(f => f.name === 'x_building.dbf').data;
const ring0 = [...Array(5)].map((_, q) => [shpV.getFloat64(100 + 8 + 52 + 16 * q, true), shpV.getFloat64(100 + 8 + 60 + 16 * q, true)]);
const sa = ring0.slice(0, -1).reduce((a, p, q) => a + p[0] * ring0[q + 1][1] - ring0[q + 1][0] * p[1], 0);
ok(shpFiles.length === 10 && shpV.getInt32(0) === 9994 && shpV.getInt32(24) * 2 === shpB.length && shpV.getInt32(32, true) === 5 && shpV.getInt32(100 + 8 + 36, true) === 2 && sa < 0, 'shapefile: header, file length, polygon with a hole, outer ring clockwise');
ok(new DataView(dbfB.buffer, dbfB.byteOffset).getUint32(4, true) === 1 && new TextDecoder().decode(dbfB).includes('Yalı Camii'), 'dBASE table: one record, UTF-8 name kept');
GIS.zip([{ name: 'a.txt', data: 'hello' }, { name: 'b/c.txt', data: 'world' }]).then(z => {
  const v = new DataView(z.buffer), e = z.length - 22;
  ok(v.getUint32(0, true) === 0x04034b50 && v.getUint32(e, true) === 0x06054b50 && v.getUint16(e + 10, true) === 2 && v.getUint32(14, true) === GIS.crc32(new TextEncoder().encode('hello')), 'ZIP: local header, CRC and central directory with two entries');
// Site context lines of the Site Model report (assets/lib/sitecontext.js).
{
  const c = { window: {}, console }; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(root, 'assets/lib/sitecontext.js'), 'utf8'), c);
  const SC = c.window.ATContext, n = SC.count({ each: fn => { fn(0, 0, 40); fn(800, 0, 100); fn(2000, 0, 7); } }, 500);
  ok(n.square === 40 && n.near === 140 && /1 km × 1 km/.test(SC.popText(n, 500)), 'site context: residents counted in the model square and within 1 km');
}
// Data source registry: every entry complete, ids unique, probes on https (tests/sources-check.js reads it).
{
  const SRC = require(path.join(root, 'assets/lib/sources.js')), ids = new Set(SRC.map(s => s.id));
  ok(SRC.length > 20 && ids.size === SRC.length && SRC.every(s => s.id && s.name && s.licence && s.tools.length && /^https:\/\//.test(s.probe.url)),
    `data source registry: ${SRC.length} sources, unique ids, each with a name, licence, tools and an https probe`);
}
// Content-Security-Policy: every page has one, scripts only from the site and jsDelivr (and the visit counter), no
// inline script or handler but the Site Model's import map, whose hash in the policy must match it (change the map →
// put the hash this check prints into the policy).
{
  const crypto = require('crypto'), pages = ['index.html', 'sources.html', ...fs.readdirSync(path.join(root, 'tools')).map(t => `tools/${t}/index.html`)]
    .filter(f => fs.existsSync(path.join(root, f))), bad = [];
  const okToken = t => ["'self'", 'https://cdn.jsdelivr.net', 'https://gc.zgo.at', 'blob:', "'unsafe-eval'", "'wasm-unsafe-eval'"].includes(t) || /^'sha256-[A-Za-z0-9+/]+=*'$/.test(t);
  for (const f of pages) {
    const s = fs.readFileSync(path.join(root, f), 'utf8'), csp = (/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(s) || [])[1] || '';
    const src = ((/script-src ([^;]*)/.exec(csp) || [])[1] || '').trim();
    if (!src || !src.split(/\s+/).every(okToken) || !/object-src 'none'/.test(csp) || !/base-uri 'self'/.test(csp)) bad.push(f + ': policy');
    for (const m of s.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\ssrc=/.test(m[1])) continue;
      if (!/type="importmap"/.test(m[1])) { bad.push(f + ': inline script'); continue; }
      const h = crypto.createHash('sha256').update(m[2].replace(/\r\n?/g, '\n')).digest('base64');
      if (!src.includes(`'sha256-${h}'`)) bad.push(f + `: import map hash, now 'sha256-${h}'`);
    }
    if (/<[a-z][^>]*\son[a-z]+=["']/i.test(s.replace(/<script[\s\S]*?<\/script>/g, ''))) bad.push(f + ': inline handler');
  }
  ok(pages.length >= 18 && !bad.length, `content security policy: ${pages.length} pages, scripts from the site and jsDelivr only, no inline script or handler, import map hash in step ${bad.join('; ')}`);
}

// OpenStreetMap time budget and stand-in (assets/atools.js overpass) and its use in ATLand.load, against mocked servers.
const osmChecks = (async () => {
  const noop = () => {}, el = () => new Proxy(function () {}, { get: (t, k) => k === 'style' || k === 'classList' || k === 'dataset' ? new Proxy({}, { get: () => noop }) : el(), apply: () => el(), set: () => true });
  const doc = new Proxy({ currentScript: null, readyState: 'complete', documentElement: el(), body: el(), head: el() }, { get: (t, k) => k in t ? t[k] : k === 'querySelector' ? () => null : k === 'querySelectorAll' ? () => [] : k === 'getElementById' ? () => null : k === 'createElement' ? () => el() : noop });
  const w = { dispatchEvent: noop, addEventListener: noop }, x = { window: w, document: doc, navigator: { onLine: true }, console, setTimeout, clearTimeout, AbortController, CustomEvent: function () {}, Event: function () {},
    location: { hostname: 'localhost', search: '', hash: '', href: 'http://localhost/' }, localStorage: { getItem: () => null, setItem: noop }, addEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), URL };
  x.self = x; vm.createContext(x);
  vm.runInContext(fs.readFileSync(path.join(root, 'assets/atools.js'), 'utf8'), x, { filename: 'assets/atools.js' });
  const AT = w.ATools, sleep = t => new Promise(r => setTimeout(r, t));
  const Q = '[out:json];way["building"];out geom;', good = (n = 3) => ({ elements: [...Array(n)].map((_, i) => ({ type: 'way', id: i + 1, tags: { building: 'yes' }, geometry: [] })), osm3s: { timestamp_osm_base: 'now' } });
  const answer = j => ({ ok: true, status: 200, json: async () => j });
  const standIn = { elements: [{ type: 'way', id: 9, tags: { building: 'yes' }, geometry: [] }], fallback: 'overture' };
  w.ATData = { fallback: async () => standIn };
  Object.assign(w, { ATOOLS_OSM_STAGGER: 15, ATOOLS_OSM_RETRY: 15, ATOOLS_OSM_WAIT: 0 });
  const B = AT.overpassBudget();
  ok(B.first === 60000 && B.mirror === 30000 && B.standIn === 21000 && B.retries === 10 && AT.overpassServers.length >= 2 && AT.overpassServers.every(u => /^https:/.test(u)) && !AT.overpassServers.some(u => /private\.coffee|kumi/.test(u)),
    'OpenStreetMap time budget in one place: first server 60 s, mirrors 30 s, stand-in after 21 s; the servers with a missing database are not asked');
  ok(AT.MAX_HALF === 2500 && AT.clampHalf(9999) === 2500 && AT.clampHalf(2500) === 2500 && AT.clampHalf(500) === 500 && AT.clampHalf(NaN) === 1 && AT.clampHalf(-5) === 1,
    'size guard: no area is larger than a 5 km square (half 2500 m); anything bigger or not a number is brought back');
  const withFetch = async (fn, run) => { x.fetch = fn; try { return await run(); } finally { delete x.fetch; } };
  // An XML page and a runtime error answered with 200 are failures: the next server's answer is used.
  let calls = [];
  let r = await withFetch(async u => { calls.push(u); return calls.length === 1 ? { ok: true, status: 200, json: async () => { throw new SyntaxError('xml'); } } : calls.length === 2 ? answer({ remark: 'runtime error: open64: 2 No such file', elements: [] }) : answer(good()); },
    () => AT.overpass(Q, 60000, { direct: true }));
  ok(r.elements.length === 3 && calls.length === 3, `an XML answer and a "runtime error" answer count as failures (${calls.length} servers asked, the third answered)`);
  // Hedging: the first server hangs, the second answers; the stand-in is not used when OpenStreetMap answers in time.
  calls = [];
  r = await withFetch(async (u, o) => { calls.push(u); return calls.length === 1 ? new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('abort'), { name: 'AbortError' })))) : answer(good(4)); },
    () => AT.overpass(Q, 60000, { standInAfter: 400 }));
  ok(r.elements.length === 4 && !r.fallback && calls.length === 2, 'standInAfter: a server that does not answer is passed over after the stagger; OpenStreetMap answered, no stand-in');
  // Slow OpenStreetMap: the stand-in is used after standInAfter, the answer comes later through onOsm.
  let late = null, gaveUp = false, t0 = Date.now();
  r = await withFetch(async () => { await sleep(300); return answer(good(5)); }, async () => {
    const j = await AT.overpass(Q, 60000, { standInAfter: 60, onOsm: v => { late = v; }, onGiveUp: () => { gaveUp = true; } });
    const used = Date.now() - t0, early = late; await sleep(900); return { j, used, early };
  });
  ok(r.j.fallback === 'overture' && r.early === null && late && late.elements.length === 5 && !gaveUp, `a slow OpenStreetMap: the stand-in is used after the wait, before OpenStreetMap has answered (${r.used} ms), the OpenStreetMap answer follows through onOsm`);
  // OpenStreetMap never answers: onGiveUp after the retries; a stand-in that fails too throws the OpenStreetMap error.
  late = null; gaveUp = false;
  r = await withFetch(async () => { throw new TypeError('down'); }, async () => { const j = await AT.overpass(Q, 60000, { standInAfter: 30, onOsm: v => { late = v; }, onGiveUp: () => { gaveUp = true; } }); await sleep(1500); return j; });
  ok(r.fallback === 'overture' && !late && gaveUp, 'OpenStreetMap that never answers: the stand-in stays and onGiveUp is called after the retries');
  w.ATData = { fallback: async () => { throw new Error('none'); } };
  let threw = false; await withFetch(async () => { throw new TypeError('down'); }, () => AT.overpass(Q, 60000, { standInAfter: 20 })).catch(() => { threw = true; });
  ok(threw, 'neither OpenStreetMap nor the stand-in answers: an error, not an empty model');
  // ATLand.load with standInAfter: both parts use the stand-in; late() gives the OpenStreetMap elements once both have answered.
  const LA = ctx.window.ATLand; ctx.ATools = { overpass: null };
  const cbs = {};
  ctx.ATools.overpass = async (q, ms, o) => {
    if (o && o.direct) throw new Error('no forts');
    const part = /building/.test(q) && !/highway/.test(q) ? 'buildings' : 'rest';
    cbs[part] = o;
    return { elements: [{ type: 'way', id: part === 'rest' ? 100 : 200, tags: part === 'rest' ? { highway: 'residential' } : { building: 'yes' }, geometry: [] }], fallback: 'openfreemap' };
  };
  const site = { lat: 41.6778, lng: 26.5559 };
  const L = await LA.load(site, 500, { standInAfter: 20000 });
  ok(L.late && L.late.parts.length === 2 && L.fallback === 'openfreemap' && L.elements.length === 2, 'ATLand.load with a stand-in names the parts waiting for OpenStreetMap');
  let got = null; L.late((j, parts) => { got = { j, parts }; });
  cbs.buildings.onOsm({ elements: [{ type: 'way', id: 1, tags: { building: 'yes' }, geometry: [] }, { type: 'way', id: 2, tags: { building: 'yes' }, geometry: [] }], osm3s: { timestamp_osm_base: 't' } });
  ok(got === null, 'the update waits until every part that used a stand-in has answered');
  cbs.rest.onOsm({ elements: [{ type: 'way', id: 3, tags: { highway: 'service' }, geometry: [] }], osm3s: { timestamp_osm_base: 't' } });
  ok(got && got.parts.length === 2 && got.j.elements.length === 3 && !got.j.fallback && got.j.failed.length === 0 && !got.j.elements.some(e => e.id === 100 || e.id === 200), 'when both answered, the OpenStreetMap elements replace the stand-in ones (no stand-in left)');
  const L2 = await LA.load(site, 500, { standInAfter: 20000 });
  let got2 = 'x'; L2.late((j, parts) => { got2 = { j, parts }; });
  cbs.buildings.onOsm({ elements: [{ type: 'way', id: 1, tags: { building: 'yes' }, geometry: [] }] }); cbs.rest.onGiveUp();
  ok(got2 && got2.parts.length === 1 && got2.j.fallback === 'openfreemap' && got2.j.elements.length === 2, 'one part answered and one gave up: the answered part replaces its stand-in, the other stays');
  const L3 = await LA.load(site, 500, { standInAfter: 20000 });
  let got3 = 'x'; L3.late((j, parts) => { got3 = { j, parts }; });
  cbs.buildings.onGiveUp(); cbs.rest.onGiveUp();
  ok(got3 && got3.j === null, 'both gave up: null, the model keeps its stand-in');
})();

// Wikidata landmarks: the entity API for the ids that the map data names (main path), the SPARQL box query as a second
// source with one retry and a cache, and a failure that is reported instead of an empty list.
const wikidataChecks = (async () => {
  const D = ctx.window.ATData, site = { lat: 41.6778, lng: 26.5559 }, mpd = U.mpd(site.lat);
  const store = {}; ctx.window.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  ctx.window.ATOOLS_WD_RETRY = 0;
  const els = [{ type: 'relation', id: 1, tags: { building: 'mosque', wikidata: 'Q184534' }, members: [{ role: 'outer', geometry: [{ lat: 41.6778, lon: 26.5559 }, { lat: 41.6780, lon: 26.5561 }] }] },
    { type: 'node', id: 2, lat: 41.678, lon: 26.556, tags: { wikidata: 'Q2' } }, { type: 'way', id: 3, tags: { building: 'yes', wikidata: 'bad' }, geometry: [] }, { type: 'way', id: 4, tags: { building: 'yes' }, geometry: [] }];
  const W = D.wikidataIds(els);
  ok(W.ids.join() === 'Q184534,Q2' && Math.abs(W.at.Q184534.lat - 41.6779) < 1e-6 && W.at.Q2.lng === 26.556, 'wikidataIds: the ids in the tags of relations and nodes (not a malformed one), each with a point');
  const claim = (p, value, rank) => ({ [p]: [{ rank: rank || 'normal', mainsnak: { datavalue: { value } } }] });
  const ent = (id, label, claims) => ({ id, labels: label ? { tr: { value: label } } : {}, claims });
  const entities = {
    Q184534: ent('Q184534', 'Selimiye Camii', { ...claim('P625', { latitude: 41.6779, longitude: 26.5560 }), ...claim('P2048', { amount: '+71', unit: 'http://www.wikidata.org/entity/Q11573' }), ...claim('P1435', { id: 'Q1' }), ...claim('P31', { id: 'Q32815' }) }),
    Q2: ent('Q2', 'A hotel', { ...claim('P31', { id: 'Q27686' }), ...claim('P2048', { amount: '+30', unit: 'http://www.wikidata.org/entity/Q11573' }) }),
    Q3: ent('Q3', 'Feet tower', { ...claim('P625', { latitude: 41.6781, longitude: 26.5562 }), ...claim('P2048', { amount: '+200', unit: 'http://www.wikidata.org/entity/Q3710' }), ...claim('P31', { id: 'Q200' }) }),
    Q4: ent('Q4', 'Far castle', { ...claim('P625', { latitude: 41.70, longitude: 26.60 }), ...claim('P31', { id: 'Q23413' }) }),
    Q5: ent('Q5', null, { ...claim('P625', { latitude: 41.6779, longitude: 26.5560 }), ...claim('P1435', { id: 'Q1' }) }),
    Q77: ent('Q77', 'Box Hamam', { ...claim('P31', { id: 'Q90' }), ...claim('P2048', { amount: '+14', unit: 'http://www.wikidata.org/entity/Q11573' }) }) };
  const labels = { Q32815: 'mosque', Q27686: 'hotel', Q200: 'tower', Q23413: 'castle', Q90: 'hammam' };
  let urls = [], sparql = 0, sparqlFail = 1, geo = 0, geoFail = true, geoHang = false;
  const sparqlAnswer = { results: { bindings: [{ item: { value: 'http://www.wikidata.org/entity/Q77' }, coord: { value: `Point(${site.lng + 30 / mpd[0]} ${site.lat + 20 / mpd[1]})` } }] } };
  ctx.ATools = { fetchJson: async url => {
    urls.push(url);
    if (/list=geosearch/.test(url)) { geo++; if (geoHang) return new Promise(() => {}); if (geoFail) throw Object.assign(new Error('timeout'), { why: 'The data server took too long to answer.' });
      const [la, ln] = decodeURIComponent(/gscoord=([^&]*)/.exec(url)[1]).split('|').map(Number); return { query: { geosearch: [{ title: 'Q77', lat: la + 20 / mpd[1], lon: ln + 30 / mpd[0] }, { title: 'bad', lat: 1, lon: 1 }] } }; }
    if (/query\.wikidata\.org/.test(url)) { sparql++; if (sparql <= sparqlFail) throw Object.assign(new Error('timeout'), { why: 'The data server took too long to answer.' });
      const pts = [...decodeURIComponent(url).matchAll(/Point\(([-\d.]+) ([-\d.]+)\)/g)].map(m => [+m[1], +m[2]]); sparqlAnswer.results.bindings[0].coord.value = `Point(${(pts[0][0] + pts[1][0]) / 2} ${(pts[0][1] + pts[1][1]) / 2})`; return sparqlAnswer; }
    const ids = decodeURIComponent((/ids=([^&]*)/.exec(url) || [])[1] || '').split('|'), claimsOn = /props=claims/.test(url), out = {};
    ids.forEach(id => { if (claimsOn && entities[id]) out[id] = entities[id]; else if (!claimsOn && labels[id]) out[id] = { id, labels: { en: { value: labels[id] } } }; else out[id] = { id, missing: '' }; });
    return { entities: out };
  } };
  // Entity API first; the SPARQL box query fails twice (the retry too): the list still has the landmark, the gap is named.
  sparqlFail = 99;
  let r = await D.heritage(site, 500, { ids: ['Q184534', 'Q2', 'Q3', 'Q4', 'Q5'], at: W.at });
  const sel = r.find(i => i.id === 'Q184534');
  ok(r.length === 2 && sel && sel.height === 71 && sel.listed && sel.kind === 'mosque' && sel.name === 'Selimiye Camii' && r.partial === 'box' && sparql === 2,
    `Wikidata entity API: Selimiye Camii with 71 m, listed, a mosque; a hotel, a height in feet, a far castle and an unnamed item are left out; the box query tried twice and its failure is named (partial: ${r.partial})`);
  ok(r.some(i => i.id === 'Q3') === false || r.find(i => i.id === 'Q3').height === null, 'a height not in metres is ignored');
  // The entity API fails: both parts need it, so the whole step fails.
  sparql = 0; sparqlFail = 0; const site2 = { lat: 41.0, lng: 28.9 };
  const savedFetch = ctx.ATools.fetchJson; ctx.ATools.fetchJson = async (url, o) => { if (/wbgetentities/.test(url)) throw Object.assign(new Error('x'), { why: 'down' }); return savedFetch(url, o); };
  let down = false; await D.heritage(site2, 500, { ids: ['Q184534'], at: {} }).catch(() => { down = true; });
  ok(down, 'the entity API down: the items of the box query cannot be named either, so it is an error (the step shows "not reached" and Retry), not an empty list');
  ctx.ATools.fetchJson = savedFetch;
  // The box query alone (no ids in the map data): one retry after a failure, then it is cached for the next call and in localStorage.
  sparql = 0; sparqlFail = 1; urls = []; const site3 = { lat: 41.6778, lng: 26.5559 };
  r = await D.heritage({ lat: 41.1, lng: 29.1 }, 500, {});
  ok(sparql === 2 && r.length === 1 && r[0].name === 'Box Hamam' && r[0].height === 14 && r[0].kind === 'hammam' && !/OPTIONAL|P1435|P2048/.test(decodeURIComponent(urls.find(u => /query\.wikidata/.test(u)))) && !r.partial && Object.keys(store).some(k => /^atools\.wd\./.test(k)), `the SPARQL box query lists only items and points (no joins, which time out), is retried once (${sparql} calls), the entity API names them (Box Hamam, 14 m, a hammam) and the answer is kept in localStorage`);
  const n0 = urls.length; r = await D.heritage({ lat: 41.1, lng: 29.1 }, 500, {});
  ok(urls.length === n0 && r.length === 1, 'the same site again does not ask Wikidata again');
  // The geosearch answers: the SPARQL service is not asked at all.
  geoFail = false; sparql = 0; geo = 0; urls = [];
  r = await D.heritage({ lat: 41.2, lng: 29.2 }, 500, {});
  ok(geo === 1 && sparql === 0 && r.length === 1 && r[0].name === 'Box Hamam' && r[0].height === 14 && !r.partial && /gsradius=7\d\d(&|$)/.test(urls[0]), `the geosearch lists the items in the box (radius ${(/gsradius=(\d+)/.exec(urls[0]) || [])[1]} m for a 1 km square), the entity API names them, the SPARQL service is not asked (${sparql} calls)`);
  // The geosearch hangs: after the hedge delay the SPARQL box query is asked too, and its answer is used.
  geoHang = true; ctx.window.ATOOLS_WD_HEDGE = 15; sparql = 0; sparqlFail = 0; geo = 0;
  r = await D.heritage({ lat: 41.3, lng: 29.3 }, 500, {});
  ok(geo === 1 && sparql === 1 && r.length === 1 && r[0].name === 'Box Hamam', 'a geosearch that does not answer: the SPARQL box query is asked as well after a short wait and the first answer is used');
  geoHang = false; delete ctx.window.ATOOLS_WD_HEDGE; geoFail = true;
  // Nothing answers: an error, so that the step shows "not reached" and Retry.
  sparql = 0; sparqlFail = 99; let threw = false; await D.heritage({ lat: 40.5, lng: 27.5 }, 500, {}).catch(() => { threw = true; });
  ok(threw, 'no ids and the box query failing: an error, not an empty list');
  // More than 50 ids go in chunks of 50.
  urls = []; await D.heritage(site, 500, { ids: [...Array(120)].map((_, i) => 'Q' + (1000 + i)), box: false });
  ok(urls.filter(u => /props=claims/.test(u)).length === 3, '120 Wikidata ids are read in three requests of at most 50');
})();
  Promise.all([sunChecks, laserChecks, ghslChecks, coverChecks, bareChecks, nationalChecks, writerChecks, osmChecks, wikidataChecks, packChecks]).then(() => { console.log(fails ? `\n${fails} failed` : '\nall unit checks passed'); process.exit(fails ? 1 : 0); });
});
// Multipolygon rings assembled from split member ways.
// Cover classes: pitches, stadiums, tracks, sports centres and golf greens are sports grounds; polygons paint largest first.
ok(['pitch', 'stadium', 'track', 'sports_centre'].every(l => LD.coverClass({ leisure: l }) === 'sport') && LD.coverClass({ golf: 'fairway' }) === 'sport' && LD.coverClass({ leisure: 'park' }) === 'park' && LD.coverClass({ landuse: 'grass' }) === 'grass' ,
  'cover classes: sports grounds are their own class, parks and grass stay');
{ // Raster code colours: no blend of two codes (an anti-aliased edge) comes within 6 of a third.
  const P = LD.CODE_RGB, segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  let worst = 1e9; P.forEach((a, i) => P.forEach((b, j) => { if (j > i) P.forEach((c, k) => { if (k !== i && k !== j) worst = Math.min(worst, segD(c, a, b)); }); }));
  ok(P.length === Object.keys(LD.COVER).length && P.every(([r, g]) => r <= 255 && g <= 255) && worst >= 6, `cover raster: a blended edge pixel never reads as another class (closest ${worst.toFixed(1)})`); }
{ const sq = (r, cls, h) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]], holes: h ? [[[-h, -h], [h, -h], [h, h], [-h, h]]] : [], cls });
  ok(LD.paintOrder([sq(10, 'sport'), sq(100, 'wood'), sq(40, 'park'), sq(60, 'farmland', 55)]).map(p => p.cls).join() === 'wood,park,farmland,sport', 'cover polygons paint largest area first (holes counted out), so a pitch inside a forest ends on top'); }
const rings = LD.assemble([[[0, 0], [10, 0]], [[10, 0], [10, 10], [0, 10]], [[0, 0], [0, 10]]]);
ok(rings.length === 1 && rings[0].length === 4, 'multipolygon ways joined into one ring');
// GeoTIFF header and geo keys.
const gt = new DataView(EX.geotiff(new Float32Array([1, 2, 3, 4]), 2, 2, 26, 40, 0.001, 0.001));
ok(gt.getUint16(0) === 0x4949 && gt.getUint16(2, true) === 42 && gt.getFloat32(8, true) === 1 && gt.getFloat32(20, true) === 4, 'GeoTIFF: little-endian, float pixels in order');
// DXF: polyface meshes split under 32767 vertices, tree blocks inserted.
const n7 = 200, pos7 = new Float64Array(n7 * n7 * 3), idx7 = [];
for (let j = 0; j < n7; j++) for (let i = 0; i < n7; i++) pos7.set([i, j, 0], 3 * (j * n7 + i));
for (let j = 0; j + 1 < n7; j++) for (let i = 0; i + 1 < n7; i++) { const a = j * n7 + i; idx7.push(a, a + 1, a + n7 + 1, a, a + n7 + 1, a + n7); }
const X7 = { note: 't', P: (x, y, z) => [x, y, z], layers: [['Terrain', [200, 200, 200]], ['Vegetation::Trees', [100, 140, 90]]], meshes: [{ name: 'g', layer: 'Terrain', pos: pos7, idx: Uint32Array.from(idx7) }], lines: [], points: [],
  blocks: { TREE: { layer: 'Vegetation::Trees', pos: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 1]), idx: new Uint32Array([0, 1, 2]) } }, inserts: [{ block: 'TREE', layer: 'Vegetation::Trees', p: [1, 2, 3], s: [2, 2, 8] }] };
const d7 = EX.writeDxf(X7), counts = [...d7.matchAll(/\n70\n64\n71\n(\d+)\n72\n(\d+)/g)].map(m => +m[1]), faceCounts = [...d7.matchAll(/\n70\n64\n71\n(\d+)\n72\n(\d+)/g)].map(m => +m[2]);
ok(faceCounts.length >= 2 && faceCounts.every(c => c <= 32767), `DXF: no polyface chunk has more than 32767 faces (the face count is 16-bit; AutoCAD refuses the file otherwise): ${faceCounts.join(', ')}`);
ok(counts.length >= 2 && counts.every(c => c <= 32767) && /INSERT\n8\nVegetation-Trees\n2\nTREE/.test(d7), `DXF: ${counts.length} polyface chunks under 32767 vertices, tree inserted as a block`);
{ // AutoCAD refuses an R12 layer name with a space ("Improper table entry name"): no layer name in the file may hold one.
  const Xs = { note: 't', P: (x, y, z) => [x, y, z], layers: [['Terrain::Contours index', [90, 84, 74]], ['Buildings::Walls and towers', [205, 190, 165]], ['Metro (underground)', [180, 80, 60]], ['Analysis::Flood (under 2 m above water)', [60, 100, 160]], ['Analysis::Flood (under 2 m above wave)', [60, 100, 160]], ['Land cover::Bare ground, sand, rock', [200, 190, 150]]], meshes: [], points: [], lines: [{ layer: 'Terrain::Contours index', pts: [[0, 0, 0], [1, 1, 0]] }] };
  const v7 = dxfOpening(d7); ok(v7.ok && [0, 1].every(k => v7.hi[k] - v7.b[k] < 60), `3D DXF opens in plan on the whole drawing: extents ${v7.lo.map(v => v.toFixed(0))} to ${v7.hi.map(v => v.toFixed(0))}, trees with their crowns`);
  const dd = EX.writeDxf(Xs).split('\n'), names = dd.filter((v, i) => dd[i - 1] === '2' && dd[i - 2] === 'LAYER' || dd[i - 1] === '8');
  ok(names.length >= 4 && names.every(v => /^[A-Za-z0-9_-]{1,31}$/.test(v)) && new Set(dd.filter((v, i) => dd[i - 1] === '2' && dd[i - 2] === 'LAYER').map(v => v.toUpperCase())).size === 7, `DXF: layer names have only letters, digits, _ and -, at most 31 characters, and stay unique (${[...new Set(names)].join(', ')})`);
}
// Laser sheets: every piece lands inside a sheet.
{
  const rect = (w, h, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], at = it => { const xs = it.p.outer.map(q => q[0] + it.dx), ys = it.p.outer.map(q => q[1] + it.dy); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
  // Small pieces go into the opening of a big one, tall pieces are turned to fit, and nothing touches anything else.
  const frame = { outer: rect(200, 200), holes: [rect(150, 150, 25, 25).reverse()], label: 'f' }, smalls = [0, 1, 2].map(k => ({ outer: rect(40, 40), holes: [], label: 's' + k }));
  const nest = EX.pack([frame, ...smalls], 210, 210, 4, { mode: 'shape' }), bx = nest[0].items.map(at), fr = bx.find(b => b.x1 - b.x0 > 190);
  ok(nest.length === 1 && bx.length === 4 && bx.filter(b => b !== fr).every(b => b.x0 > fr.x0 + 25 && b.x1 < fr.x1 - 25 && b.y0 > fr.y0 + 25 && b.y1 < fr.y1 - 25), 'true-shape nesting: three small pieces sit in the opening of a frame, all on one sheet');
  const tall = EX.pack([{ outer: rect(100, 250), holes: [], label: 't' }], 300, 120, 4, { mode: 'shape' }), tall2 = EX.pack([{ outer: rect(100, 250), holes: [], label: 't' }], 300, 120, 4, { mode: 'rect' });
  ok([tall, tall2].every(t => t.length === 1 && !t[0].over && (b => b.x1 <= 296 && b.y1 <= 116 && b.x0 >= 4 && b.y0 >= 4)(at(t[0].items[0]))), 'packing turns a long piece by 90° so it fits the sheet (shape and rectangle packing)');
  const many = [...Array(14)].map((_, k) => ({ outer: rect(20 + (k * 7) % 31, 15 + (k * 11) % 37), holes: [], label: String(k) }));
  ['shape', 'rect'].forEach(mode => {
    const r = EX.pack(many, 160, 140, 4, { mode }), bs = r.flatMap(sheet => sheet.items.map(it => ({ sheet, ...at(it) })));
    const clash = bs.some((a, i) => bs.some((b, j) => j > i && a.sheet === b.sheet && a.x0 < b.x1 + 3 && b.x0 < a.x1 + 3 && a.y0 < b.y1 + 3 && b.y0 < a.y1 + 3)), inside = bs.every(b => b.x0 >= 3.9 && b.y0 >= 3.9 && b.x1 <= 156.1 && b.y1 <= 136.1);
    ok(bs.length === 14 && !clash && inside && r.length <= EX.pack(many, 160, 140).length, `${mode} packing: 14 rectangles, none closer than the gap, all inside the margins, on ${r.length} sheets (shelves: ${EX.pack(many, 160, 140).length})`);
  });
  const sh = EX.pack([...Array(9)].map((_, k) => ({ outer: [[0, 0], [150, 0], [150, 100], [0, 100]], holes: [], label: String(k) })), 400, 300);
  ok(sh.length === 3 && sh.every(s => s.items.every(it => it.p.outer.every(([x, y]) => x + it.dx >= 0 && x + it.dx <= 400 && y + it.dy >= 0 && y + it.dy <= 300))), `laser pieces packed on ${sh.length} sheets inside the edges`);
  const tilt = 0.52, tr = [[0, 0], [40, 0], [40, 10], [0, 10]].map(([x, y]) => [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)]), A = LZ.rectAngle(tr);
  const rr = tr.map(([x, y]) => [x * Math.cos(-A) - y * Math.sin(-A), x * Math.sin(-A) + y * Math.cos(-A)]), bw = Math.max(...rr.map(q => q[0])) - Math.min(...rr.map(q => q[0])), bh = Math.max(...rr.map(q => q[1])) - Math.min(...rr.map(q => q[1]));
  ok(Math.abs(bw * bh - 400) < 1e-6, 'a tilted block is turned onto its minimum-area rectangle (40 × 10 mm, area 400)');
  // A number fits inside its piece at the roomiest point; a turned piece turns its numbers.
  const L8 = [[0, 0], [30, 0], [30, 8], [8, 8], [8, 30], [0, 30]], rp = LZ.roomPoint(L8), h8 = LZ.fitH('123', rp.d), strokes = LZ.strokeText('123', rp.at[0], rp.at[1], h8);
  const turned = EX.turnPiece({ outer: L8, holes: [], nums: [{ text: '7', at: [4, 4], h: 1 }] }, Math.PI / 2);
  ok(h8 > 1 && h8 <= 1.6 && strokes.every(l => l.every(q => TR.inside(q, L8))) && Math.abs(turned.nums[0].a - Math.PI / 2) < 1e-9, `numbers: "123" fits inside an L-shaped piece at ${h8.toFixed(2)} mm (room ${rp.d.toFixed(1)} mm), and turns with its piece`);
  // Contours and buildings: behind a building where the plate allows it, in front where it would break; 3 between cut lines.
  {
    const sq = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], base = [{ outer: sq(-100, -100, 200, 200), holes: [] }];
    const ar = g => g.reduce((s, q) => s + Math.abs(TR.signedArea(q.outer)) - q.holes.reduce((t, h) => t + Math.abs(TR.signedArea(h)), 0), 0);
    const part = (g, ring) => ar(LZ.intersect(g, [{ outer: ring, holes: [] }])) / Math.abs(TR.signedArea(ring));
    const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
    const apart = rings => { let m = Infinity; rings.forEach((A, i) => rings.forEach((B, j) => { if (i !== j) A.forEach(q => B.forEach((b, n) => { m = Math.min(m, seg(q, b, B[(n + 1) % B.length])); })); })); return m; };
    // The upper plate covers the left half; one building across its edge, one well inside, one on the lower ground.
    const half = [{ outer: sq(-100, -100, 100, 200), holes: [] }], three = [sq(-4, 20, 14, 12), sq(-60, 20, 14, 12), sq(40, 20, 14, 12)];
    const be = LZ.seatPlates({ plates: [base, half], blocks: three.map((ring, i) => ({ ring, k: i === 2 ? 0 : 1 })), gap: 3, half: 100 });
    ok(be.seat.join() === '0,1,0' && be.front === 0 && part(be.plates[1], three[0]) < 1e-3 && part(be.plates[1], three[1]) > 0.999 && near(ar(be.plates[1]), 20000 - 48, 5),
      `laser: the contour passes behind a building across it, so the plate has a notch of ${(20000 - ar(be.plates[1])).toFixed(0)} and the building stands on the plate below`);
    // A tongue of board as wide as the building: a notch would cut it in two.
    const neck = [{ outer: sq(-60, -6, 120, 12), holes: [] }], mid = sq(-6, -7, 12, 14), fr = LZ.seatPlates({ plates: [base, neck], blocks: [{ ring: mid, k: 1 }], gap: 3, half: 100 });
    ok(fr.seat[0] === 1 && fr.front === 1 && fr.plates[1].length === 1 && part(fr.plates[1], mid) > 0.999, 'laser: where a notch would break the plate apart the contour passes in front and the building stands on the plate');
    // A long building across a plate takes the contour to its far end, but not over the neighbour there.
    const by = sq(60, 7.2, 10, 6), far = LZ.seatPlates({ plates: [base, [{ outer: sq(-60, -20, 20, 40), holes: [] }]], blocks: [{ ring: sq(-65, -7, 133, 14), k: 1 }, { ring: by, k: 0 }], gap: 3, half: 100 });
    ok(far.seat.join() === '1,0' && part(far.plates[1], by) < 1e-3, 'laser: the contour in front of a long building leaves the neighbour at its far end alone');
    // Openings: two buildings 2 apart share one, a third is 2 from the plate's edge (a notch), a fourth stands free.
    const four = [sq(-60, -60, 12, 12), sq(-46, -60, 12, 12), sq(-14, 40, 12, 12), sq(-60, 40, 12, 12)];
    const op = LZ.seatPlates({ plates: [base, half], blocks: four.map(ring => ({ ring, k: 1 })), gap: 3, half: 100, holes: true });
    const cuts = [...op.board[1].flatMap(g => [g.outer, ...g.holes]), ...op.open[1].map(g => g.outer)];
    ok(op.open[1].map(g => g.of.join('+')).sort().join() === '0+1,3' && op.seat.join() === '1,1,0,1' && !op.scored.length && apart(cuts) >= 2.98,
      `laser: openings less than 3 apart become one, one too near the edge becomes a notch, and no two cut lines are nearer than ${apart(cuts).toFixed(1)}`);
    // A street 6 wide through the plate, a building 1 beside it: the strip between them is not left standing.
    const st = LZ.seatPlates({ plates: [base, half], blocks: [{ ring: sq(-60, 4, 14, 12), k: 1 }], roads: LZ.strips([{ pts: [[-120, 0], [120, 0]], hw: 3 }]), gap: 3, half: 100, holes: true });
    ok(st.board[1].length === 2 && apart([...st.board[1].flatMap(g => [g.outer, ...g.holes]), ...st.open[1].map(g => g.outer)]) >= 2.98 && part(st.board[1], sq(-60, 3.1, 14, 0.8)) < 0.01,
      'laser: no thin strip of board is left between a street that is cut and a building beside it');
    ok(LZ.slim(sq(0, 0, 20, 2.8), 3) && !LZ.slim(sq(0, 0, 20, 3.4), 3), 'laser: a building narrower than 3 is told from a wider one');
  }
  // The sea hatch: straight lines cut to a region, its hole left out.
  const hatch = LZ.clipLines([[[-10, 15], [60, 15]], [[-10, 45], [60, 45]]], [{ outer: rect(50, 50), holes: [rect(10, 10, 20, 10).reverse()] }]);
  ok(hatch.length === 3 && hatch.every(l => l.every(([x]) => x >= -1e-6 && x <= 50 + 1e-6)), `sea hatch: two lines over a square with a hole give ${hatch.length} pieces, none outside`);
  // Real text in the DXF: a TEXT entity centred on its point (72 = 1, 73 = 2), turned with the piece.
  const sheetT = [{ items: [{ p: { outer: rect(20, 20), holes: [], nums: [{ text: '42 ×3', at: [10, 10], h: 1.5, a: Math.PI / 2 }] }, dx: 5, dy: 5 }] }];
  const dT = LZ.dxf(sheetT, 100, 100, { text: true }).split('\n'), ti = dT.indexOf('TEXT');
  ok(ti > 0 && dT[dT.indexOf('1', ti) + 1] === '42 x3' && dT[dT.indexOf('50', ti) + 1] === '90' && dT[dT.indexOf('72', ti) + 1] === '1' && dT[dT.indexOf('73', ti) + 1] === '2' && !LZ.dxf(sheetT, 100, 100).includes('\nTEXT\n'), 'laser DXF: numbers as editable TEXT when asked (centred, turned 90°), single-stroke lines otherwise');
}
// Packing a building's layers (copies of one outline) and reporting progress without freezing the page.
const packChecks = (async () => {
  const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]], pcs = [];
  for (let k = 0; k < 40; k++) { const r = rect(6 + (k % 7) * 3, 5 + (k % 5) * 2); for (let i = 0; i < 1 + (k % 4); i++) pcs.push({ outer: r, holes: [], nums: [] }); }
  const prog = [], S = await EX.packAsync(pcs, 120, 90, 2, { mode: 'shape' }, f => prog.push(f)), S2 = EX.pack(pcs, 120, 90, 2, { mode: 'shape' });
  const boxes = S.flatMap((s, si) => s.items.map(it => { const xs = it.p.outer.map(q => q[0] + it.dx), ys = it.p.outer.map(q => q[1] + it.dy); return { si, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }));
  const clash = boxes.some((a, i) => boxes.some((b, j) => j > i && a.si === b.si && a.x0 < b.x1 + 1 && b.x0 < a.x1 + 1 && a.y0 < b.y1 + 1 && b.y0 < a.y1 + 1));
  ok(boxes.length === pcs.length && !clash && S.length === S2.length && prog[prog.length - 1] === 1, `packing copies of one outline: ${pcs.length} pieces on ${S.length} sheets, none touching, the same as without pauses, progress up to 1`);
})();

// glTF, COLLADA, 3MF and IFC from one small scene: a 3 × 3 ground, a 10 × 8 × 12 m building, a contour, a label, a
// tree; with a made-up UTM origin, so the centred writers take it off and record it.
const writerChecks = (async () => {
  const g = new Float64Array(27), gi = []; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) g.set([-10 + 10 * i, -10 + 10 * j, 50 + i], 3 * (j * 3 + i));
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; gi.push(a, a + 1, a + 4, a, a + 4, a + 3); }
  const ring = [[0, 0], [10, 0], [10, 8], [0, 8]], bt = [...M.walls([ring], 50, 62), ...M.cap([ring], 62, true), ...M.cap([ring], 50, false)];
  const bp = Float64Array.from(bt.flat(2)), bi = Uint32Array.from(bt.flatMap((t, k) => [3 * k, 3 * k + 1, 3 * k + 2]));
  const O = [449626.3, 4444444.4], X = { note: 'a_tools test, Kadıköy', title: 'Kadıköy', site: { lat: 40.9875, lng: 29.0263 }, origin: O, crs: 'EPSG:32635', crsName: 'WGS 84 / UTM zone 35N', zone: '35N', north: [0.03, 0.9995],
    P: (x, y, z) => [x + O[0], y + O[1], z], layers: [['Terrain', [205, 200, 188]], ['Terrain::Contours', [150, 144, 132]], ['Buildings', [235, 232, 225]], ['Labels', [70, 66, 58]], ['Vegetation::Trees', [110, 140, 90]]],
    meshes: [{ name: 'terrain', layer: 'Terrain', pos: g, idx: Uint32Array.from(gi) }, { name: 'Test Han · 12 m', layer: 'Buildings', pos: bp, idx: bi, props: { height: 12, base: 50, source: 'osm', edited: false } }],
    lines: [{ layer: 'Terrain::Contours', pts: [[-10, 0, 51], [10, 0, 51]], name: '51 m' }], points: [{ layer: 'Labels', p: [5, 4, 62], name: 'Test Han' }],
    blocks: { TREE: { layer: 'Vegetation::Trees', pos: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1]), idx: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]) } }, inserts: [{ block: 'TREE', layer: 'Vegetation::Trees', p: [-5, -5, 50], s: [2, 2, 6] }] };
  // GLB: header, JSON and binary chunks; positions near 0 with Y up and north −Z; a material per layer used.
  const glb = new Uint8Array(EX.writeGlb(X)), gv = new DataView(glb.buffer), jl = gv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl)));
  const bpos = J.accessors[J.meshes.find(m => m.name === 'Test Han · 12 m').primitives[0].attributes.POSITION];
  ok(gv.getUint32(0, true) === 0x46546C67 && gv.getUint32(8, true) === glb.length && gv.getUint32(24 + jl, true) === 0x004E4942 && J.buffers[0].byteLength === gv.getUint32(20 + jl, true)
    && near(bpos.max[1], 62, 1e-4) && near(bpos.min[2], -8, 1e-4) && near(bpos.max[0], 10, 1e-4) && J.materials.length === 4 && J.nodes[0].extras.crs === 'EPSG:32635' && J.nodes.some(n => n.name === 'Test Han' && n.translation)
    && J.nodes.some(n => n.extras && n.extras.height === 12) && J.meshes.some(m => m.primitives[0].mode === 1),
    `glTF .glb: valid chunks, metres near 0 with Y up (building ${bpos.min.map(v => +v.toFixed(1))} to ${bpos.max.map(v => +v.toFixed(1))}), ${J.materials.length} layer materials, label empty, contour lines, height in extras`);
  // COLLADA: Z up, metres, every geometry used by a node, materials bound.
  const dae = EX.writeDae(X), gids = [...dae.matchAll(/<geometry id="(g\d+)"/g)].map(m => m[1]);
  ok(/<up_axis>Z_UP<\/up_axis>/.test(dae) && /<unit name="meter" meter="1"\/>/.test(dae) && gids.length === 4 && gids.every(id => dae.includes(`url="#${id}"`)) && /<lines material="m\d+" count="1">/.test(dae) && /449626\.300 E/.test(dae) && /Kadıköy/.test(dae),
    `COLLADA .dae: Z up in metres, ${gids.length} geometries each placed by a node, contours as lines, the UTM origin in the notes`);
  // 3MF: zip with the content types, the model in millimetres; each shell closed (every edge used twice, both ways).
  const z3 = await EX.write3mf([{ name: 'Ground', color: [205, 200, 188], shells: [M.walls([[[0, 0], [20, 0], [20, 20], [0, 20]]], 0, 5).concat(M.cap([[[0, 0], [20, 0], [20, 20], [0, 20]]], 5, true), M.cap([[[0, 0], [20, 0], [20, 20], [0, 20]]], 0, false))] },
    { name: 'Buildings', color: [235, 232, 225], shells: [bt, bt.map(t => t.map(p => [p[0] + 30, p[1], p[2]]))] }], { title: 't' }), u3 = Object.fromEntries((await GIS.unzip(z3)).map(f => [f.name, f.data])), mod = new TextDecoder().decode(u3['3D/3dmodel.model']);
  const objs = [...mod.matchAll(/<object id="(\d+)"[^>]*>(.*?)<\/object>/gs)].map(m => { const tr = [...m[2].matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(t => t.slice(1).map(Number)), E = new Map(); tr.forEach(([a, b, c]) => [[a, b], [b, c], [c, a]].forEach(([p, q]) => E.set(p + '>' + q, (E.get(p + '>' + q) || 0) + 1))); return { tr: tr.length, closed: [...E.keys()].every(k => { const [p, q] = k.split('>'); return E.get(k) === 1 && E.get(q + '>' + p) === 1; }) }; });
  ok(u3['[Content_Types].xml'] && u3['_rels/.rels'] && /unit="millimeter"/.test(mod) && /displaycolor="#CDC8BCFF"/.test(mod) && objs.length === 2 && objs.every(o => o.closed && o.tr > 0) && (mod.match(/<item /g) || []).length === 2,
    `3MF: millimetres, two coloured objects, every shell closed with edges used once each way (${objs.map(o => o.tr + ' triangles').join(', ')})`);
  // IFC4: every reference defined, unique 22-character GlobalIds, site with the ground, a proxy with its height, the map conversion.
  const ifc = EX.writeIfc(X, { file: 't.ifc' }), defs = new Set([...ifc.matchAll(/^#(\d+)=/gm)].map(m => m[1])), refs = [...ifc.replace(/'[^']*'/g, '').matchAll(/#(\d+)/g)].map(m => m[1]), gids2 = [...ifc.matchAll(/^#\d+=IFC\w+\('([^']{22})'/gm)].map(m => m[1]);
  ok(/FILE_SCHEMA\(\('IFC4'\)\)/.test(ifc) && refs.every(r => defs.has(r)) && gids2.length > 6 && new Set(gids2).size === gids2.length && gids2.every(g => /^[0-3][0-9A-Za-z_$]{21}$/.test(g))
    && (ifc.match(/=IFCSITE\(/g) || []).length === 1 && /IFCSITE\([^;]*,#\d+,#\d+,\$,\.ELEMENT\.,\(40,59,15,0\),\(29,1,34,680000\)/.test(ifc) && /IFCBUILDINGELEMENTPROXY\('[^']+',\$,'Test Han \\X2\\00B7\\X0\\ 12 m'/.test(ifc)
    && /IFCMAPCONVERSION\(#\d+,#\d+,449626\.3,4444444\.4,0\.,1\.,0\.,1\.\)/.test(ifc) && /IFCPROPERTYSINGLEVALUE\('Height',\$,IFCLENGTHMEASURE\(12\.\),\$\)/.test(ifc) && /IFCGEOGRAPHICELEMENT/.test(ifc) && /Kad\\X2\\0131\\X0\\k\\X2\\00F6\\X0\\y/.test(ifc),
    `IFC4: ${defs.size} entities, every reference defined, ${gids2.length} unique GlobalIds, the site at 40°59'15" N with the ground, a building proxy with its height, IfcMapConversion to UTM`);
  ok(EX.writeIfc({ ...X, origin: null, crs: null }).indexOf('IFCMAPCONVERSION') < 0, 'IFC4: no map conversion with local coordinates');
})();

// ---------- Overture / PMTiles ----------
ok(PM.tileId(0, 0, 0) === 0 && [[0, 0], [0, 1], [1, 1], [1, 0]].map(([x, y]) => PM.tileId(1, x, y)).join() === '1,2,3,4' && PM.tileId(2, 0, 0) === 5, 'PMTiles tile ids follow the Hilbert curve');
// A hand-made vector tile: layer "building" with one square (keys/values) and layer "segment" with one line.
const vint = v => { const o = []; while (v > 127) { o.push((v & 127) | 128); v = Math.floor(v / 128); } o.push(v); return o; };
const zzE = v => (v << 1) ^ (v >> 31), fld = (f, w) => vint(f * 8 + w), lenD = (f, b) => [...fld(f, 2), ...vint(b.length), ...b], str = t => [...new TextEncoder().encode(t)];
const feat = (type, geom, tags) => lenD(2, [...lenD(2, tags.flatMap(vint)), ...fld(3, 0), ...vint(type), ...lenD(4, geom.flatMap(vint))]);
const sq = [9, zzE(1024), zzE(1024), 26, zzE(1024), 0, 0, zzE(1024), zzE(-1024), 0, 15];   // MoveTo, LineTo ×3, ClosePath: clockwise in tile space = exterior
const ln = [9, zzE(0), zzE(2048), 10, zzE(4096), 0];
const layer = (name, f, keys, vals) => lenD(3, [...fld(15, 0), 2, ...lenD(1, str(name)), ...f, ...keys.flatMap(k => lenD(3, str(k))), ...vals.flatMap(v => lenD(4, lenD(1, str(v)))), ...fld(5, 0), ...vint(4096)]);
const mvt = Uint8Array.from([...layer('building', feat(3, sq, [0, 0]), ['class'], ['mosque']), ...layer('segment', feat(2, ln, [0, 0, 1, 1]), ['subtype', 'class'], ['road', 'primary'])]);
const lay = PM.decode(mvt, 1, 1, 0), bf = lay.building && lay.building[0], sf = lay.segment && lay.segment[0];
ok(bf && bf.type === 3 && bf.props.class === 'mosque' && bf.geom.length === 1 && near(bf.geom[0][0][0][0], 45, 1e-9) && OV.area(bf.geom[0][0]) < 0, 'vector tile: polygon decoded with its tags, exterior ring clockwise on the map');
ok(sf && sf.type === 2 && sf.props.class === 'primary' && near(sf.geom[0][1][0], 180, 1e-9) && near(sf.geom[0][0][1], 66.5133, 1e-3), 'vector tile: line decoded to longitude / latitude');
const b9 = { west: 0, east: 10, south: 0, north: 10 };
const cr = OV.clipRing([[-5, 2], [5, 2], [5, 8], [-5, 8], [-5, 2]], b9);
ok(cr.length === 5 && near(Math.abs(OV.area(cr)), 30, 1e-9), 'Overture pieces clipped to their own tile, so neighbours meet without overlap');
const cl2 = OV.clipLine([[-5, 5], [5, 5], [5, 15], [8, 5], [15, 5]], b9);
ok(cl2.length === 2 && near(cl2[0][0][0], 0, 1e-9) && near(cl2[1][cl2[1].length - 1][0], 10, 1e-9), `a line leaving and re-entering a tile splits into ${cl2.length} pieces`);

// Drawing sheets: paper sizes, the drawing area in both orientations, the smallest paper for a scale, layout.
{
  const SH = ctx.window.ATSheet;
  const [lw, lh] = SH.size('A3', 'landscape'), [pw, ph] = SH.size('A1', 'portrait'), La = SH.area(lw, lh), Pa = SH.area(pw, ph), Pl = SH.area(pw, ph, { legend: true });
  ok(lw === 420 && lh === 297 && pw === 594 && ph === 841 && La.w < 300 && La.h > 260 && Pa.w > 540 && Pa.h < 780 && Pl.w < Pa.w - 60, `sheets: A3 landscape keeps a title column (${La.w.toFixed(0)} × ${La.h.toFixed(0)} mm drawing), A1 portrait a title strip (${Pa.w.toFixed(0)} × ${Pa.h.toFixed(0)} mm) and a legend column`);
  ok(SH.paperFor(250, 250, 1000) === 'A3' && SH.paperFor(500, 500, 1000) === 'A1' && SH.paperFor(250, 250, 500) === 'A1' && SH.paperFor(5000, 5000, 1000) === null, 'sheets: a 250 m square at 1:1000 fits A3, 500 m needs A1, nothing holds 5 km');
  const pf = SH.pageFor({ paper: 'auto', orient: 'landscape' }, 580, 120); ok(pf.w === 841 && pf.fits, `sheets: Auto picks the smallest paper for a 580 mm section (${pf.w} mm wide)`);
  const fr = SH.frame({ w: 297, h: 420, title: 'Test', sheet: '03', of: '07', scale: 500, scaleBar: { scale: 500 }, sources: 'OSM', notes: ['One'] });
  ok(/viewBox="0 0 297 420"/.test(fr.svg) && /a_t<\/text>/.test(fr.svg) && />03<tspan/.test(fr.svg) && /1:500/.test(fr.svg), 'sheets: the frame carries the stamp, the sheet number and the scale');
  const t = SH.table([['Space', 'Area'], ['Hall', '120 m²'], [], ['Total', '300 m²']]);
  ok(/data-table/.test(t) && /text-anchor="end">120 m²/.test(t), 'sheets: tables right-align numbers');
  const pn = SH.panels([{ title: 'A', body: '<svg viewBox="0 0 200 100"></svg>' }, { title: 'B', body: '<svg viewBox="0 0 100 100"></svg>' }, { title: 'C', body: '<svg viewBox="0 0 100 300"></svg>' }], { x: 10, y: 10, w: 300, h: 200 });
  const boxes = [...pn.matchAll(/<svg viewBox="[^"]*" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map(m => m.slice(1).map(Number));
  ok(boxes.length === 3 && boxes.every(([x, y, w, h]) => x >= 9.9 && y >= 9.9 && x + w <= 310.1 && y + h <= 210.1) && boxes.every((b, i) => boxes.every((c, j) => i === j || b[0] + b[2] <= c[0] + 0.1 || c[0] + c[2] <= b[0] + 0.1 || b[1] + b[3] <= c[1] + 0.1 || c[1] + c[3] <= b[1] + 0.1)), `sheets: drawings laid out in rows inside the area without overlapping ${JSON.stringify(boxes.map(b => b.map(v => Math.round(v))))}`);
}

// Parcels: setbacks per edge (front on the street edge, rear opposite, sides between), the buildable area of a
// rectangle and of an L-shaped plot, and the even inset that meets site coverage.
{
  const PC = ctx.window.ATParcel, rect = [[0, 0], [24, 0], [24, 32], [0, 32]];
  const sb = PC.setbacks(rect, 0, { front: 5, side: 3, rear: 3 }), B = PC.buildable(rect, sb), I = PC.inset(B, 0.4 * 768);
  ok(sb.join() === '5,3,3,3' && near(B.area, 432, 2) && near(I.area, 307.2, 1.5), `parcel: a 24 × 32 m plot with 5 / 3 / 3 m setbacks leaves ${B.area.toFixed(1)} m² (18 × 24 = 432), coverage 0.4 trims it to ${I.area.toFixed(1)} m²`);
  const L = [[0, 0], [30, 0], [30, 12], [12, 12], [12, 30], [0, 30]], B2 = PC.buildable(L, L.map(() => 2));
  ok(near(B2.area, 352, 3) && B2.regions.length === 1, `parcel: an L-shaped plot keeps both arms inside 2 m setbacks (${B2.area.toFixed(1)} m², exact 352)`);
  const geo = { rings: [[[40.0, 29.0], [40.0, 29.0003], [40.0002, 29.0003], [40.0002, 29.0], [40.0, 29.0]]] }, lp = PC.local(geo, PC.middle(geo));
  ok(lp.length === 4 && near(Math.abs(PC.area(lp)), 25.57 * 22.11, 6) && PC.area(lp) > 0, `parcel: a lat/lng ring becomes a counter-clockwise polygon in metres around its middle (${Math.abs(PC.area(lp)).toFixed(0)} m²)`);
}

// Castles and bridges: a castle drawn as a closed wall stands as wall pieces with merlons and corner towers on
// the slope; a bridge deck spans straight between its ends over a valley instead of following the ground.
{
  const LA = ctx.window.ATLand, sq = [[0, 0], [60, 0], [60, 40], [0, 40], [0, 0]];
  const W = LA.wallSolids([{ pts: sq, closed: true, kind: LA.wallKind({ barrier: 'wall', historic: 'castle' }), h: 8, w: 2.5, known: false, name: 'Test Kalesi' }], [], (x, y) => 100 + x * 0.1);
  const pieces = W.filter(b => !b.merlon && b.tags.historic === 'wall'), mer = W.filter(b => b.merlon), tw = W.filter(b => b.tags.historic === 'tower');
  ok(pieces.length >= 26 && mer.length > 40 && tw.length === 4 && pieces.every(b => b.z1 - b.z0 >= 8 && b.z1 - b.z0 < 9.5) && Math.max(...pieces.map(b => b.z0)) - Math.min(...pieces.map(b => b.z0)) > 5,
    `castle walls: ${pieces.length} pieces 8 m high following a 6 m slope, ${mer.length} merlons, ${tw.length} corner towers`);
  // Real walls as they are mapped: nothing overlaps in plan, no tower where the map already draws one, one closed surface.
  const CL = ctx.ClipperLib, toP = r => r.map(p => ({ X: Math.round(p[0] * 1000), Y: Math.round(p[1] * 1000) })), ar = b => Math.abs(LA.area(b.outer)) - b.holes.reduce((s, h) => s + Math.abs(LA.area(h)), 0);
  const union = bs => { const c = new CL.Clipper(), r = new CL.Paths(); bs.forEach(b => c.AddPaths([b.outer, ...b.holes].map(toP), 0, true)); c.Execute(1, r, 1, 1); return r.reduce((s, p) => s + CL.Clipper.Area(p), 0) / 1e6; };
  const isT = b => b.tags.historic === 'tower', body = bs => bs.filter(b => !b.merlon), over = bs => body(bs).reduce((s, b) => s + ar(b), 0) - union(body(bs));
  const wall = (pts, o = {}) => ({ pts, closed: pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1], kind: 'city', h: 10, w: 3, known: false, name: '', ...o });
  const closedUp = (bs, foot = 0.3) => { const t = M.shell(bs, b => b.z0 - foot, b => b.z1), v = bs.reduce((s, b) => s + ar(b) * (b.merlon ? b.z1 - b.z0 - b.lift : b.z1 - b.z0 + foot), 0); return !!t && !open(t) && near(vol(t), v, v * 0.003); };
  const hill = (x, y) => 20 + x * 0.12 + 3 * Math.sin(y / 15);
  ok(over(W) < 0.1 && closedUp(W), 'castle walls: walls and towers do not overlap and join into one closed surface with the volume of the pieces');
  // The wall's own outline, 4 m thick with a 10 m bastion, mapped twice (the second a little off).
  const own = [[0, 0], [60, 0], [60, -3], [70, -3], [70, 7], [60, 7], [60, 4], [0, 4], [0, 0]], O1 = LA.wallSolids([wall(own)], [], hill), O2 = LA.wallSolids([wall(own), wall(own.map(p => [p[0] + 0.3, p[1] + 0.2]))], [], hill);
  ok(!O1.some(isT) && near(body(O1).reduce((s, b) => s + ar(b), 0), 340, 0.5) && near(body(O2).reduce((s, b) => s + ar(b), 0), 340, 0.5) && !O2.some(isT) && over(O1) < 0.1 && over(O2) < 0.1 && closedUp(O1), `a wall mapped by its outline is raised as drawn (${body(O1).length} pieces, no added tower), and only once when it is mapped twice`);
  // A line that draws its bastions corner by corner; one whose two corners are closer than a tower; a sheet-thin outline.
  const zig = LA.wallSolids([wall([[0, 0], [40, 0], [40, 6], [50, 6], [50, 0], [90, 0]])], [], hill), step = LA.wallSolids([wall([[0, 0], [40, 0], [40, 3], [90, 3]])], [], hill);
  const sheet = LA.wallSolids([wall([[0, 0], [10, 0], [10, 8], [40, 8], [40, 8.2], [10, 8.2], [10, 10], [0, 10], [0, 0]])], [], () => 0);
  ok(zig.filter(isT).length === 2 && step.filter(isT).length === 3 && over(zig) < 0.1 && over(step) < 0.1 && closedUp(zig) && closedUp(step), 'a bastion drawn by the line gets no towers of its own (only the two ends), two corners closer than a tower share one');
  ok(body(sheet).reduce((s, b) => s + ar(b), 0) > 100 + 28 * 0.9 && closedUp(sheet), 'a stretch of an outline drawn 20 cm thick gets about a metre');
  // Mapped things first: a building on the line, a tower node at a corner.
  const house = { outer: [[30, -5], [45, -5], [45, 5], [30, 5]], holes: [], z0: 0, z1: 8, tags: { building: 'yes' } }, withH = LA.wallSolids([wall([[0, 0], [80, 0], [80, 50]])], [{ p: [80, 1], h: 14, r: 5, name: 'Kule' }], () => 0, [house]);
  ok(near(union([...body(withH), house]), body(withH).reduce((s, b) => s + ar(b), 0) + 150, 0.1) && withH.filter(isT).length === 3 && withH.some(b => isT(b) && b.tags.name === 'Kule' && near(ar(b), 70.7, 0.1)), 'walls stop at a mapped building, and a mapped tower takes the place of the one by rule');
  const D = LA.bridgeSolids([{ pts: [[0, 0], [40, 0]], width: 7, bridge: true }], (x, y) => x < 5 || x > 35 ? 50 : 38);
  ok(D.length >= 7 && D.every(b => b.z1 >= 50.2 && b.z1 < 51) && D.every(b => b.z1 - b.z0 > 1), `bridges: a 40 m deck stays at the level of its banks (${Math.min(...D.map(b => b.z1)).toFixed(1)}–${Math.max(...D.map(b => b.z1)).toFixed(1)} m) over a 12 m deep valley`);
}


// Landmarks by rule: historic and religious areas with no building tag, minaret and monument nodes, underground
// buildings left out, domes on plain mosques, and the metro as its own layer.
{
  const LA = ctx.window.ATLand, site = { lat: 41.6781, lng: 26.5592 }, J = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'selimiye.json'), 'utf8'));
  const flat = () => 0, ms = F.masses(J, site, 400, { ground: flat });
  const lay = LA.parse(J, site, 400);
  ok(lay.spires.length === 4 && lay.spires.every(s => s.kind === 'minaret' && !s.h), `Selimiye: four minaret nodes are read (${lay.spires.length})`);
  const sp = LA.spireSolids(lay, ms, [], flat);
  ok(sp.length === 4 && sp.every(s => s.spire === 'minaret' && s.height >= 30 && s.height <= 71 && s.lod2.tris.length > 40 && s.est), `Selimiye: four minarets next to the dome, ${sp.map(s => Math.round(s.height)).join(', ')} m, estimated (${sp[0] && sp[0].est})`);
  const wd = LA.spireSolids(lay, [{ outer: [[-20, -20], [20, -20], [20, 20], [-20, 20]], holes: [], tags: { building: 'mosque' }, est: 'wikidata', height: 71, z0: 0, z1: 71 }, ...ms.slice(0, 0)], [], flat);
  ok(wd.every(s => s.height <= 71) && LA.spireSolids({ spires: [{ p: [0, 0], kind: 'minaret', h: 52, name: '' }] }, [], [], flat)[0].known, 'a minaret height in the data wins; a Wikidata mosque height lifts the rule');
  ok(LA.spireSolids({ spires: [{ p: [3, 3], kind: 'minaret', h: null, name: '' }] }, [{ outer: [[0, 0], [10, 0], [10, 10], [0, 10]], holes: [], tags: { building: 'yes', 'building:part': 'yes', 'tower:type': 'minaret' }, part: true }], [], flat).length === 0, 'a node inside a minaret building part is not built twice');

  // A caravanserai multipolygon with no building tag becomes a building with a landmark rule height; the metro
  // station under the ground and a historic outline around real buildings do not.
  const sq = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]].map(([a, b]) => ({ lat: site.lat + b / 111000, lon: site.lng + a / 83000 }));
  const rel = (tags, g) => ({ type: 'relation', id: 1, tags: { type: 'multipolygon', ...tags }, members: [{ type: 'way', role: 'outer', geometry: g }] });
  const way = (tags, g) => ({ type: 'way', id: 2, tags, geometry: g });
  const j2 = { elements: [rel({ historic: 'caravanserai', name: 'Test Han' }, sq(0, 0, 60)), way({ building: 'train_station', layer: '-1', name: 'Deep Station' }, sq(100, 0, 50)), way({ building: 'yes', location: 'underground' }, sq(200, 0, 30)), way({ building: 'yes', tunnel: 'yes' }, sq(300, 0, 30)),
    way({ historic: 'monastery', name: 'Big Yard' }, sq(-200, -200, 100)), way({ building: 'yes' }, sq(-180, -180, 30)), way({ building: 'yes' }, sq(-160, -150, 40)),
    way({ building: 'mosque', religion: 'muslim', name: 'Plain Cami' }, sq(-300, 100, 24)), way({ building: 'mosque', religion: 'muslim', 'roof:shape': 'flat' }, sq(-300, 200, 24)), way({ building: 'mosque' }, sq(-300, 300, 24)), way({ building: 'yes' }, sq(100, 100, 20))] };
  const m2 = F.masses(j2, site, 600, { ground: flat });
  const han = m2.find(b => b.tags.historic === 'caravanserai');
  ok(han && han.est === 'landmark rule' && han.height === 9 && han.landmark === 'Test Han' && !han.known, `a caravanserai relation without a building tag is a 9 m building by rule (${han && han.height} m, ${han && han.est})`);
  ok(!m2.some(b => b.tags.name === 'Deep Station' || b.tags.location === 'underground' || b.tags.tunnel === 'yes'), 'underground buildings (layer -1, location=underground, tunnel=yes) are not extruded');
  ok(!m2.some(b => b.tags.historic === 'monastery') && m2.filter(b => b.tags.building === 'yes').length === 3, 'a historic outline around real buildings adds no block');
  ok(F.underground({ layer: '-2' }) && !F.underground({ layer: '1' }) && !F.underground({ building: 'yes' }) && !F.underground({ tunnel: 'building_passage' }), 'underground() reads layer, location and tunnel');
  // Domes by rule: only a mosque with religion=muslim, no roof:shape and a nearly square hall.
  const withRoofs = F.roofs(m2, { floorH: 3, guess: false });
  const cami = m2.find(b => b.tags.name === 'Plain Cami'), flatM = m2.find(b => b.tags['roof:shape'] === 'flat'), noRel = m2.find(b => b.tags.building === 'mosque' && !b.tags.religion);
  ok(cami && cami.roof && cami.roof.kind === 'dome' && cami.roof.guessed && cami.lod2 && !flatM.roof && !noRel.roof, `a plain square mosque gets a dome by rule (rise ${cami && cami.roof && cami.roof.h.toFixed(1)} m), flagged guessed; others stay as mapped`);
  // Monuments: a height in the data makes an obelisk, none a small marker; nothing on a footprint.
  const mon = LA.parse({ elements: [{ type: 'node', id: 5, lat: site.lat, lon: site.lng, tags: { historic: 'monument', height: '25', name: 'Test Anıtı' } }, { type: 'node', id: 6, lat: site.lat + 0.001, lon: site.lng, tags: { historic: 'memorial', memorial: 'plaque' } }, { type: 'node', id: 7, lat: site.lat + 0.002, lon: site.lng, tags: { historic: 'monument' } }] }, site, 400);
  const ms3 = LA.spireSolids(mon, [], [], flat);
  ok(mon.monuments.length === 2 && ms3.length === 2 && ms3.find(m => m.known).height === 25 && ms3.find(m => !m.known).height === 2.5 && ms3.find(m => !m.known).est === 'marker', 'monuments: tagged height gives a 25 m obelisk, no height only a 2.5 m marker, plaques are skipped');
  ok(LA.spireSolids({ monuments: [{ p: [0, 0], h: 25, kind: 'monument', name: '' }] }, [{ outer: [[-5, -5], [5, -5], [5, 5], [-5, 5]], holes: [], tags: {} }], [], flat).length === 0, 'a monument that stands on a building footprint is not drawn');
  const wdm = LA.spireSolids({ monuments: [{ p: [0, 0], h: null, kind: 'monument', name: '' }] }, [], [{ x: 4, y: 3, height: 40, name: 'Test Obelisk', kind: 'obelisk' }], flat);
  ok(wdm.length === 1 && wdm[0].height === 40 && wdm[0].est === 'wikidata', 'a monument with no height takes the Wikidata height within 25 m');
  // Metro: subway ways in a tunnel are their own layer, not rails.
  const mt = LA.parse({ elements: [{ type: 'way', id: 9, tags: { railway: 'subway', tunnel: 'yes', layer: '-3', ref: 'M1', name: 'Kızılay' }, geometry: [{ lat: site.lat, lon: site.lng }, { lat: site.lat + 0.001, lon: site.lng }] }, { type: 'way', id: 10, tags: { railway: 'rail' }, geometry: [{ lat: site.lat, lon: site.lng }, { lat: site.lat + 0.001, lon: site.lng }] }] }, site, 400);
  ok(mt.metro.length === 1 && mt.metro[0].line === 'M1' && mt.rails.length === 1, 'metro lines under the ground are a separate layer from rails');
  const q = LA.query('1,2,3,4');
  ok(/historic/.test(q) && /place_of_worship/.test(q) && /minaret/.test(q) && /monument/.test(q), 'the building query asks for historic areas, minaret and monument nodes');
}

// A mosque complex with a heightless dome part and a Wikidata height (the minaret height, 71 m): the height goes to the
// minarets, the dome part stands at the hall height, the outline stays low (Selimiye).
{
  const LA = ctx.window.ATLand, site = { lat: 41.6781, lng: 26.5592 }, g = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => ({ lat: site.lat + b / 111000, lon: site.lng + a / 83000 }));
  const J2 = { elements: [{ type: 'way', id: 1, tags: { building: 'mosque', religion: 'muslim', name: 'Kompleks Camii' }, geometry: g(-40, -40, 80, 70) }, { type: 'way', id: 2, tags: { 'building:part': 'yes', 'roof:shape': 'dome' }, geometry: g(-17, -17, 34, 34) },
    { type: 'node', id: 3, lat: site.lat + 45 / 111000, lon: site.lng + 45 / 83000, tags: { man_made: 'tower', 'tower:type': 'minaret' } }] };
  const ms = F.masses(J2, site, 300, { ground: () => 0, heritage: [{ x: 0, y: 0, height: 71, name: 'Kompleks Camii', kind: 'mosque' }] }), out = ms.find(b => !b.part), dome = ms.find(b => b.part);
  ok(out.height === 9 && out.towerH === 71 && dome.height > 35 && dome.height <= 45, `mosque complex: outline ${out.height} m, dome part ${Math.round(dome.height)} m (a 71 m Wikidata height goes to the minarets)`);
  const sp = LA.spireSolids({ spires: [{ p: [45, 45], kind: 'minaret', h: null, name: '' }] }, ms, [], () => 0);
  ok(sp.length === 1 && sp[0].height === 71, `the minaret takes the Wikidata height (${sp[0] && sp[0].height} m)`);
}

// A long mosque outline (hall + courtyard, Üç Şerefeli): a square hall at the end facing Mecca (south-east here) with a
// rule dome, and an 8 m courtyard behind it. A squarish large outline (Eski Cami) is left as one block without a dome.
{
  const site = { lat: 41.6781, lng: 26.5592 }, g = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => ({ lat: site.lat + b / 111000, lon: site.lng + a / 83000 }));
  const J3 = { elements: [{ type: 'way', id: 1, tags: { building: 'mosque', religion: 'muslim', name: 'Uzun Cami' }, geometry: g(-35, -20, 70, 40) }, { type: 'way', id: 2, tags: { building: 'mosque', religion: 'muslim', name: 'Kare Cami' }, geometry: g(200, 0, 55, 55) }] };
  const ms = F.masses(J3, site, 400, { ground: () => 0 }); F.roofs(ms, { floorH: 3 });
  const hall = ms.find(b => b.domeRule), court = ms.find(b => b.court), sq = ms.find(b => b.tags.name === 'Kare Cami');
  ok(hall && court && Math.min(...hall.outer.map(p => p[0])) > -5.5 && Math.max(...court.outer.map(p => p[0])) < -4.5 && court.height === 8 && hall.roof && hall.roof.kind === 'dome' && hall.height > 12, `long mosque: hall at the Mecca end (${hall && Math.round(hall.outer[0][0])} m), ${hall && Math.round(hall.height)} m with a rule dome, courtyard ${court && court.height} m`);
  ok(sq && !sq.roof && !sq.court && ms.filter(b => b.tags.name === 'Kare Cami').length === 1, 'a large squarish mosque outline stays one block with no rule dome');
}

// Imperial mosques (Süleymaniye, Şehzade, Fatih, Mihrimah): the outline holds the courtyard as a hole. It is cut along
// the courtyard's edge: the hall away from it gets the central dome (or, when its volumes are mapped as parts, the
// tallest squarish part gets the dome), the courtyard stays 8 m around its open middle, and a Wikidata height never
// raises the outline over its parts. A church outline with parts keeps below them too.
{
  const site = { lat: 41.0150, lng: 28.9580 }, P = ([a, b]) => ({ lat: site.lat + b / 111000, lon: site.lng + a / 83000 }), g = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(P);
  const mp = (id, tags, outer, inner) => ({ type: 'relation', id, tags: { type: 'multipolygon', ...tags }, members: [{ type: 'way', role: 'outer', geometry: outer }, { type: 'way', role: 'inner', geometry: inner }] });
  // Hall 50 × 48 at the east end, courtyard 46 × 48 with a 30 × 30 hole at the west end.
  const J = { elements: [mp(1, { building: 'mosque', religion: 'muslim', name: 'Avlulu Cami' }, g(-46, -24, 96, 48), g(-38, -15, 30, 30)),
    mp(2, { building: 'mosque', religion: 'muslim', name: 'Parçalı Cami' }, g(254, -24, 96, 48), g(262, -15, 30, 30)),
    { type: 'way', id: 3, tags: { 'building:part': 'yes', height: '53' }, geometry: g(312, -13, 26, 26) },
    { type: 'way', id: 4, tags: { 'building:part': 'yes', height: '55', 'tower:type': 'minaret' }, geometry: g(256, 20, 3, 3) },
    { type: 'way', id: 5, tags: { building: 'church', name: 'Parçalı Kilise' }, geometry: g(500, 0, 40, 25) },
    { type: 'way', id: 6, tags: { 'building:part': 'yes', height: '30', 'roof:shape': 'dome' }, geometry: g(505, 5, 10, 10) }] };
  const ms = F.masses(J, site, 700, { ground: () => 0, heritage: [{ x: 0, y: 0, height: 37, name: 'Avlulu Cami', kind: 'mosque' }, { x: 300, y: 0, height: 53, name: 'Parçalı Cami', kind: 'mosque' }, { x: 520, y: 12, height: 60, name: 'Parçalı Kilise', kind: 'church' }] });
  F.roofs(ms, { floorH: 3 });
  const by = n => ms.filter(b => b.tags.name === n), [h1, c1] = [by('Avlulu Cami').find(b => !b.court), by('Avlulu Cami').find(b => b.court)];
  ok(h1 && c1 && Math.min(...h1.outer.map(p => p[0])) > -9 && h1.roof && h1.roof.kind === 'dome' && !h1.holes.length && Math.abs(h1.height - 37) < 0.01 && c1.height === 8 && c1.holes.length === 1,
    `courtyard as a hole: hall ${h1 && Math.round(Math.min(...h1.outer.map(p => p[0])))}…50 m with a dome to the Wikidata top (${h1 && h1.height} m, rise ${h1 && h1.roof && h1.roof.h.toFixed(1)} m), courtyard ${c1 && c1.height} m around its hole`);
  const h2 = by('Parçalı Cami').find(b => !b.court), dome = ms.find(b => b.part && b.tags.height === '53');
  ok(h2 && !h2.roof && h2.height < 53 * 0.6 + 0.01 && !h2.known && dome.roof && dome.roof.kind === 'dome' && dome.roof.guessed && Math.abs(dome.height - 53) < 0.01,
    `mosque with parts: the hall stays ${h2 && Math.round(h2.height)} m under its parts (not the 53 m Wikidata height), the tallest squarish part gets the dome (rise ${dome.roof && dome.roof.h.toFixed(1)} m, top ${dome.height} m)`);
  const ch = by('Parçalı Kilise')[0];
  // Landmark twins (Galata Tower): a Wikidata item standing in a tower that has its own height adds nothing; it is not
  // given to the building beside it. An item named by a building's wikidata tag goes to that building wherever its point is.
  const T2 = { elements: [{ type: 'way', id: 7, tags: { building: 'yes', 'man_made': 'tower', height: '62.6', name: 'Kule' }, geometry: [[0, 0], [16, 0], [16, 16], [0, 16], [0, 0]].map(P) },
    { type: 'way', id: 8, tags: { building: 'yes', name: 'Otel' }, geometry: [[-18, 0], [-1, 0], [-1, 16], [-18, 16], [-18, 0]].map(P) },
    { type: 'way', id: 9, tags: { building: 'yes', name: 'Han', wikidata: 'Q9' }, geometry: [[40, 0], [60, 0], [60, 20], [40, 20], [40, 0]].map(P) },
    { type: 'way', id: 10, tags: { building: 'yes' }, geometry: [[62, 0], [70, 0], [70, 8], [62, 8], [62, 0]].map(P) }] };
  const mt = F.masses(T2, site, 300, { ground: () => 0, heritage: [{ id: 'Q1', x: 8, y: 8, height: 62.6, name: 'Kule', kind: 'tower' }, { id: 'Q9', x: 66, y: 4, height: 15, name: 'Han', kind: 'han' }] });
  const kule = mt.find(b => b.tags.name === 'Kule'), otel = mt.find(b => b.tags.name === 'Otel'), han = mt.find(b => b.tags.name === 'Han'), next = mt.find(b => b.tags.building === 'yes' && !b.tags.name);
  ok(kule.height === 62.6 && otel.est !== 'wikidata' && otel.height < 30 && han.est === 'wikidata' && han.height === 15 && next.est !== 'wikidata',
    `landmark twins: the tower keeps its own ${kule.height} m and the hotel beside it stays ${otel.height} m (${otel.est}); an item named by a wikidata tag goes to that building (${han.height} m), not to the one its point falls in`);
  ok(ch && ch.height <= 18 && ch.towerH === 60, `a church outline with a dome part keeps below it (${ch && Math.round(ch.height)} m), its 60 m Wikidata height goes to the towers`);
}
