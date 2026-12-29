// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: roof stripping, closed 3D meshes, roof shapes, the first writers (.obj, .dxf, .stl). The list of parts is in unit.js.
const { F, M, near, ok } = require('./unit-shared.js');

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
  // The glass facets of a tower (the Shard): a slope with a mapped direction lies over a triangle or a notched outline too,
  // from the ground to its tip; without a direction a notched outline keeps its flat top. The direction may be a compass point.
  const facet = (outer, tags) => { const m = mk({ 'building:part': 'yes', height: '252', 'roof:height': '252', 'roof:shape': 'skillion', ...tags }, 252, outer); F.roofs([m]); return m; };
  const tri = [[0, 0], [20, 0], [10, 20]], hook = [[0, 0], [20, 0], [20, 6], [8, 6], [8, 20], [0, 20]], fa = facet(tri, { 'roof:direction': '180' }), fb = facet(hook, { 'roof:direction': 'S' }), fc = facet(hook, {});
  ok([fa, fb].every(m => m.lod2 && !open(solid(m)) && near(top(m), 252, 1e-6) && solid(m).flat().filter(p => near(p[2], 252, 1e-6)).every(p => near(p[1], 20, 1e-6)) && near(Math.min(...solid(m).flat().filter(p => p[2] > 0.05).map(p => p[2])), 2.5, 1e-6)) && !fc.lod2,
    'glass facets: a slope with a direction leans from 2.5 m to the 252 m tip over a triangle and a notched outline, closed; without a direction the notched one stays flat');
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
// Holes in one row (the openings of a hollow plate, two courtyards side by side): the points on their common line stay in the
// top and the bottom. Turned and rounded to the millimetre, the points of a row are almost in a line, and no triangle of
// that line may face the wrong way (six open edges on a laser plate).
{
  const slab = R => [...M.walls(R, 0, 2), ...M.cap(R, 2, true), ...M.cap(R, 0, false)], size = R => R.reduce((s, r) => s + r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0), 0);
  const hole = (x, y, w, h) => [[x, y], [x, y + h], [x + w, y + h], [x + w, y]];
  const row = [[[0, 0], [60, 0], [60, 40], [0, 40]], hole(5, 5, 10, 10), hole(20, 5, 10, 10), hole(40, 5, 10, 10)];
  const turned = [[[0, 0], [9.691, 2.467], [19.382, 4.934], [14.448, 24.316], [-4.934, 19.382]], [[0.361, 0.608], [-0.132, 2.546], [2.775, 3.286], [3.268, 1.348]], [[-2.106, 10.299], [-2.599, 12.237], [1.277, 13.224], [1.77, 11.286]], [[10.052, 3.075], [9.065, 6.951], [14.88, 8.432], [15.867, 4.555]], [[7.585, 12.766], [5.611, 20.519], [11.426, 21.999], [13.4, 14.246]]];
  const l = [row, turned].map(R => [open(slab(R)), +vol(slab(R)).toFixed(3), +(2 * size(R)).toFixed(3)]);
  ok(l.every(([o, v, w]) => !o && near(v, w, 0.01)), `a plate with its holes in one row is closed, straight and turned (open edges, volume, area times height: ${JSON.stringify(l)})`);
}
// Writers
const m = { parts: [{ name: 'b', layer: 'Buildings', tris: M.building(box, { z0: 0, z1: 9, top: 9, rr: 0, domeH: 0, pyrH: 0 }) }], lines: [{ layer: 'Streets', pts: [[0, 0, 0], [5, 5, 0]] }], points: [{ layer: 'Trees', p: [1, 2, 0] }], note: 'test' };
ok(M.obj(m).split('\nf ').length - 1 === 12, 'OBJ has 12 faces');
const dx = M.dxf(m); ok(dx.split('3DFACE').length - 1 === 12 && dx.includes('POLYLINE') && dx.includes('POINT') && dx.trim().endsWith('EOF'), 'DXF has faces, polyline, point and EOF');
ok(M.stl(m).byteLength === 84 + 12 * 50, 'STL size is right');

module.exports = { open, vol };
