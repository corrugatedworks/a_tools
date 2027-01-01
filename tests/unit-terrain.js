// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: UTM, contours, plates, the ground mesh, shaping, flow, land cover, sea floor, sun and wind. The list of parts is in unit.js.
const { fs, vm, path, root, CV, EX, LD, near, OD, ok, SW, TR, U } = require('./unit-shared.js');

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
// Two lines of one river that lie on each other dig one bed, not two.
{ const flat = () => cone(101, 4, () => 50), w = { pts: [[-180, 0], [180, 0]], width: 8, depth: 2 }, one = flat(), two = flat(); TR.channels(one, [w]); TR.channels(two, [w, { ...w, pts: [[-100, 0], [180, 0]] }]);
  ok(near(TR.at(one, 0, 0), 48, 0.2) && near(TR.at(two, 0, 0), 48, 0.2), `two lines on one river dig one bed (at ${TR.at(two, 0, 0).toFixed(2)} m in ground at 50 m)`); }
// The bed of a mapped river: a copy of the ground, the full depth 10 m off the bank, the bank and the land as they were.
{ const T = cone(101, 4, () => 50), n = T.n, deep = Float32Array.from(T.z, (_, k) => (Math.abs(((k / n) | 0) - 50) <= 10 ? 2.5 : 0)), B = TR.riverBed(T, [], deep), wet = B.wet.reduce((s, v) => s + v, 0);
  ok(near(TR.at(B, 0, 0), 47.5, 0.01) && near(TR.at(B, 0, 60), 50, 0.01) && TR.at(T, 0, 0) === 50 && wet === 21 * n && B.z.every((z, k) => z <= T.z[k] && z >= T.z[k] - 2.5001), `river bed: 2.5 m under the surface in the middle, ${wet} nodes under water, the ground itself is not changed`); }
// The level of the water: a river that falls 1 m, with boats and a bridge measured on it and a weir of 2 m; a lake with waves;
// a "lake" on a slope, which keeps its heights.
{ const T = cone(201, 4, (x, y) => (Math.abs(y) > 42 ? 20 : 10 - x / 400 + (x > 100 ? 2 : 0) + (Math.abs(x) < 8 ? 9 : Math.sin(x) * Math.cos(y) > 0.8 ? 2 : 0))), n = T.n, y = k => -T.half + ((k / n) | 0) * T.step, x = k => -T.half + (k % n) * T.step, river = Uint8Array.from(T.z, (_, k) => (Math.abs(y(k)) <= 40 ? 1 : 0));
  const L = TR.waterLevels(T, null, river), at = (a, b) => L[Math.round((b + T.half) / T.step) * n + Math.round((a + T.half) / T.step)];
  ok(near(at(0, 0), 10, 0.4) && near(at(-300, 20), 10.75, 0.4) && near(at(300, -20), 11.25, 0.4) && L.every((v, k) => (v === v) === !!river[k]), `water level: under a bridge and boats ${at(0, 0).toFixed(2)} m of 10, the weir stays (${at(-60, 0).toFixed(1)} and ${at(180, 0).toFixed(1)} m)`);
  const lake = r => Uint8Array.from(T.z, (_, k) => (Math.hypot(x(k), y(k) - 200) < r ? 1 : 0)), W = cone(201, 4, (a, b) => 5 + (Math.sin(a * 3) > 0.7 ? 1 : 0)), S = cone(201, 4, a => a / 10), one = [...TR.waterLevels(W, lake(80), null)].filter(v => v === v), none = [...TR.waterLevels(S, lake(80), null)].filter(v => v === v);
  ok(one.length > 1000 && one.every(v => v === 5) && !none.length, 'water level: a lake has one level; an area on a slope that says it is a lake keeps its heights'); }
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
// Earthworks of forts and old sites: a bank and a ditch the ground does not show, only inside the grounds of the site.
{
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], sites = [{ outer: box(-90, -90, 180, 180), old: false }];
  const T = cone(201, 2, (x, y) => 100 + 0.01 * x), line = [[-60, 0], [60, 0]], road = [[-150, 120], [150, 120]], ditch = { outer: box(-40, 40, 80, 20), holes: [], depth: 4 }, pond = { outer: box(-40, -160, 60, 40), holes: [], depth: 2 };
  const W = TR.earthworks(T, { scarps: [line, road], ditches: [ditch, pond], sites }), G = { ...T, z: Float32Array.from(T.z) }; W.apply(G); const d = (x, y) => TR.at(G, x, y) - TR.at(T, x, y);
  ok(W.scarps === 1 && W.ditches === 1 && near(d(0, 4), 1.5, 0.01) && near(d(0, -4), -1.5, 0.01) && near(d(0, 16), 0, 1e-4) && Math.abs(d(-60, 4)) < 0.2 && near(d(0, 50), -4, 0.01) && !d(0, 120) && !d(-10, -140),
    'earthworks: a bank rises on its left and falls on its right, fading out at its ends; a ditch goes down 4 m; a road bank and a pond outside the site stay');
  const old = res => TR.earthworks({ ...T, res }, { scarps: [line], ditches: [ditch], sites: [{ ...sites[0], old: true }] });
  ok(old(1).scarps + old(1).ditches === 0 && old(30).scarps === 1 && old(30).ditches === 1, 'on fine data the low banks of an archaeological site stay as measured; on coarse data they are shaped');
  const S = cone(201, 2, (x, y) => (y > 0 ? 103 : 100)), V = TR.earthworks(S, { scarps: [line, [[-60, 30], [60, 30]]], sites }), H = { ...S, z: Float32Array.from(S.z) }; V.apply(H);
  ok(V.scarps === 0 && H.z.every((z, k) => z === S.z[k]), 'where half of the banks show in the ground, none is shaped');
  // A theatre open downhill on 30 m data becomes a half bowl; open uphill, round, or on fine data it stays.
  const half = (r, up) => [...Array(19)].map((_, i) => [r * Math.cos(i * Math.PI / 18), (up ? 1 : -1) * r * Math.sin(i * Math.PI / 18)]), ring = [...Array(24)].map((_, i) => [50 * Math.cos(i * Math.PI / 12), 50 * Math.sin(i * Math.PI / 12)]);
  const hill = { ...cone(201, 2, (x, y) => 100 + 0.3 * y), res: 30 }, th = (outer, G = hill, sure = true) => TR.earthworks(G, { theatres: [{ outer, key: 'way1', sure }] }), B = th(half(50, true)), K = { ...hill, z: Float32Array.from(hill.z) }; B.apply(K);
  ok(B.theatres[0] === 'way1' && near(TR.at(K, 0, 12), TR.at(K, 0, 18), 0.01) && TR.at(K, 0, 45) - TR.at(K, 0, 15) > 8 && near(TR.at(K, 35, 30), TR.at(K, -35, 30), 0.3) && TR.at(K, 0, 70) === TR.at(hill, 0, 70), 'an antique theatre on a slope becomes a half bowl around a flat orchestra, the ground outside it stays');
  ok([th(half(50, false)), th(ring), th(half(50, true), { ...hill, res: 1 }), th(half(50, true), hill, false)].every(r => !r.theatres.length), 'not one that is open uphill, round, in fine data, or a modern stage without a historic tag');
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
// The same valley with a flat lake across it (y from 0 to 150 m): the line ends at the shore, runs on below the outlet,
// and no line crosses the lake. Without the lake mask it does.
{
  const lake = new Uint8Array(81 * 81), T = cone(81, 10, (x, y) => (y >= 0 && y <= 150 ? 200 - 0.05 * 150 + 0.002 * x * x * (Math.abs(x) > 100 ? 1 : 0) : 200 - 0.05 * y + 0.002 * x * x));
  for (let k = 0; k < 81 * 81; k++) { const x = -400 + (k % 81) * 10, y = -400 + Math.floor(k / 81) * 10; if (y >= 0 && y <= 150 && Math.abs(x) <= 100) lake[k] = 1; }
  const inside = p => p[1] >= 0 && p[1] <= 150 && Math.abs(p[0]) <= 100, deep = S => S.filter(l => l.pts.slice(1, -1).some(inside)).length;
  const A = TR.analyse(T, { streamArea: 5e4, open: lake }).streams, B = TR.analyse(T, { streamArea: 5e4 }).streams;
  ok(deep(A) === 0 && deep(B) > 0 && A.some(l => inside(l.pts[l.pts.length - 1])) && A.some(l => !inside(l.pts[0]) && l.pts[l.pts.length - 1][1] > 300),
    `flow lines end at a lake's shore and run on below it (${deep(B)} crossed it before, ${deep(A)} now)`);
}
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
  ok(ch.cls[35 * nC + 35] === 1 && ch.cls[25 * nC + 25] === 7 && ch.cls[5 * nC + 30] === 2 && ch.cls[5 * nC + 5] === 0, `change: green turned to a mapped building is new building, to bare ground is works, thinned woods are vegetation lost (${ch.count})`);
  // Cleared ground: a mapped block that turns much brighter; not a single bright cell, not fields; marks of the map count.
  {
    const flat = v => new Float32Array(N2).fill(v), on = q => q % nC >= 31 && q % nC < 38 && q >= 31 * nC && q < 38 * nC, lone = 32 * nC + 5, band = (a, b) => Float32Array.from({ length: N2 }, (_, q) => (on(q) || q === lone ? b : a));
    const s0 = { ...sum, ndvi: flat(0.1), ndwi: flat(-0.2), ndbi: flat(0.05), b: { red: flat(0.12), nir: flat(0.16), swir16: flat(0.18) } }, s1 = { ...s0, b: { red: band(0.12, 0.25), nir: band(0.16, 0.3), swir16: band(0.18, 0.35) } };
    const all = { at: () => 12 }, marks = { gone: Uint8Array.from({ length: N2 }, (_, q) => (q === 0 ? 1 : 0)), works: Uint8Array.from({ length: N2 }, (_, q) => (q === 2 ? 1 : 0)) }, c = CV.change(s0, s1, all, { marks });
    ok(c.cls[34 * nC + 34] === 6 && c.cls[lone] === 0 && c.cls[0] === 6 && c.cls[2] === 7 && c.count[6] === 46, `change: a block that turned bright is cleared, one lone cell is not, demolished buildings and works of the map count (${c.count})`);
    const dry = { ...s0, ndvi: flat(0.6) }; ok(CV.change(dry, s0, { at: () => 1 }).count[7] === 0 && CV.change(dry, s0, { at: () => 0 }).count[7] === N2, 'change: a harvested field is no change, other green ground that went bare is works');
  }
  const pre = { ...sum, nbr: quad({ NW: 0.55, NE: 0.6, SW: 0, SE: 0 }) }, post = { ...sum, nbr: quad({ NW: 0.5, NE: -0.2, SW: 0, SE: 0 }) };
  const bu = CV.burn(pre, post, cov);
  ok(bu.cls[5 * nC + 30] === 4 && bu.cls[5 * nC + 5] === 0, 'burn: dNBR 0.8 is high severity, 0.05 is unburnt');
  ok(CV.burn(pre, post, cov, { only: q => q % nC < 25 }).count[4] < bu.count[4] / 2 && CV.burn(pre, post, cov, { fields: () => true }).valid === 0, 'burn: only inside the edge of a fire, and never on fields');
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
  await zoneChecks();
  const E = SW.exposure(S, R, { reach: 200 });
  ok(E[at(0, 10)] < 0.6 && E[at(0, -10)] > 0.95, `wind from the south: ${Math.round(100 * E[at(0, 10)])}% just north of the wall, ${Math.round(100 * E[at(0, -10)])}% on its windward side`);
})();

// Time zones: the hours of the clocks on 15 January and 15 July, summer time included, and the clock time of the
// highest sun. The name of the zone is what the mocked service says.
async function zoneChecks() {
  const places = [['Istanbul', 41.01, 28.98, 'Europe/Istanbul', 3, 3], ['Barcelona', 41.39, 2.17, 'Europe/Madrid', 1, 2], ['New York', 40.71, -74.01, 'America/New_York', -5, -4], ['Sydney', -33.87, 151.21, 'Australia/Sydney', 11, 10], ['Delhi', 28.61, 77.21, 'Asia/Kolkata', 5.5, 5.5]];
  const own = { window: {}, AbortController, setTimeout, clearTimeout };   // the sun library by itself, so that its mocked network meets no other check
  own.fetch = u => { const q = new URL(u).searchParams, p = places.find(x => x[1] === +q.get('latitude') && x[2] === +q.get('longitude')); return p ? Promise.resolve({ json: async () => ({ timezone: p[3] }) }) : Promise.reject(new Error('offline')); };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/lib/sun.js'), 'utf8'), own);
  const SUN = own.window.ATSun;
  const jan = { Y: 2026, M: 1, D: 15 }, jul = { Y: 2026, M: 7, D: 15 }, got = [];
  for (const [name, lat, lng] of places) { await SUN.zone(lat, lng); got.push([name, SUN.guessTz(lat, lng, jan), SUN.guessTz(lat, lng, jul)]); }
  ok(got.every((g, i) => g[1] === places[i][4] && g[2] === places[i][5]), `time zones, January and July: ${got.map(g => g.join(' ')).join(', ')}`);
  const noon = (lat, lng, d) => { let best = -9, at = 0; for (let m = 0; m < 1440; m++) { const a = SUN.position(new Date(Date.UTC(d.Y, d.M - 1, d.D) + (m - SUN.guessTz(lat, lng, d) * 60) * 6e4), lat, lng).alt; if (a > best) { best = a; at = m; } } return at / 60; };
  const n = [noon(41.39, 2.17, jan), noon(41.39, 2.17, jul), noon(40.71, -74.01, jul), noon(-33.87, 151.21, jan)];
  ok(near(n[0], 13, 0.15) && near(n[1], 14, 0.15) && near(n[2], 13, 0.15) && near(n[3], 13.1, 0.15), `highest sun by the clock: Barcelona ${n[0].toFixed(2)} and ${n[1].toFixed(2)} h, New York in July ${n[2].toFixed(2)} h, Sydney in January ${n[3].toFixed(2)} h`);
  ok(await SUN.zone(48.86, 2.35) === null && SUN.guessTz(48.86, 2.35, jul) === 0 && SUN.guessTz(39.9, 32.8, jan) === 3, 'time zone without an answer: estimated from the longitude, Türkiye UTC+3');
}

module.exports = { sunChecks, T1 };
