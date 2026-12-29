// Unit checks: bridges, aqueducts, town gates, dams, towers, open roofs, the walls of old sites and the roof of a stadium
// (assets/lib/structures.js), and what the map gives for them (land.js). The list of parts is in unit.js.
const { ctx, F, LD, near, ok, TR } = require('./unit-shared.js');
const S = ctx.window.ATStructures, flat = () => 0, box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const shut = l => l.every(b => !b.lod2 || F.closedSolid(b.lod2.tris)), sane = l => l.every(b => b.lod2 ? near(b.z1 - b.zm, b.lod2.h, 0.01) : b.z1 > b.z0);
const mid = b => [0, 1].map(k => b.outer.reduce((s, p) => s + p[k], 0) / b.outer.length);

// Bridges.
{
  const over = { pts: [[0, 0], [30, 0]], width: 8, bridge: true, car: true, layer: 1 }, a = { pts: [[-200, 0], [0, 0]], width: 8, car: true }, b = { pts: [[30, 0], [230, 0]], width: 8, car: true }, below = { pts: [[15, -100], [15, 100]], width: 10, car: true };
  const l = S.bridges([a, over, b, below], [], flat), deck = l.filter(q => !q.pier && !q.ramp), ramp = l.filter(q => q.ramp), under = Math.min(...deck.filter(q => Math.abs(mid(q)[0] - 15) < 5).map(q => q.z1)) - 1.2;
  const tops = l.filter(q => !q.pier).map(q => [mid(q)[0], q.z1]).sort((x, y) => x[0] - y[0]), steep = Math.max(...tops.slice(1).map((t, i) => Math.abs(t[1] - tops[i][1]) / Math.max(1, t[0] - tops[i][0])));
  ok(under >= 4.9 && under < 7 && ramp.length > 10 && steep < 0.15 && shut(l), `bridges: on flat ground a deck leaves ${under.toFixed(1)} m for the road below, and the roads that lead up to it climb (${ramp.length} pieces, no step)`);
  ok(!l.filter(q => q.pier).some(q => q.outer.some(p => Math.abs(p[0] - 15) < 5)), 'bridges: no pier stands on the road below');
  const free = S.bridges([over], [], flat); ok(free.length > 0 && Math.max(...free.map(q => q.z1)) < 1, 'bridges: with nothing below, the deck stays on the ground');
  const deep = S.bridges([{ pts: [[0, 0], [160, 0]], width: 10, bridge: true, car: true }], [], x => (x < 5 || x > 155 ? 40 : 0)), piers = deep.filter(q => q.pier);
  ok(piers.length >= 2 && piers.every(q => q.z0 < 1 && q.z1 > 30), `bridges: ${piers.length} piers carry a deck 40 m over a valley, from the ground to the deck`);
  const old = S.bridges([{ pts: [[0, 0], [60, 0]], width: 6, bridge: true, car: true, span: 'yes', historic: 'bridge' }], [], x => (x < 3 || x > 57 ? 12 : 0)), bays = old.filter(q => q.arch);
  ok(bays.length >= 5 && shut(old) && sane(bays), `bridges: an old bridge stands on ${bays.length} arches, each a closed solid`);
  const pylons = [[100, 8], [100, -8], [500, 8], [500, -8]].map(p => ({ p, h: 120, low: 0, pylon: true })), sus = S.bridges([{ pts: [[0, 0], [600, 0]], width: 20, bridge: true, car: true, structure: 'suspension' }], [], x => (x < 20 || x > 580 ? 50 : 0), { supports: pylons }), cable = sus.filter(q => q.cable);
  ok(cable.length > 10 && shut(cable) && Math.max(...cable.map(q => q.z1)) > 110, `bridges: a suspension bridge gets its cables from the towers on the map (${cable.length} pieces)`);
}

// Aqueducts, gates, dams.
{
  const ring = box(0, 0, 100, 5), l = S.arcade(ring, { historic: 'aqueduct' }, x => x * 0.05, { h: 20, known: true }), top = l.map(b => b.z1);
  ok(l.length > 8 && l.every(b => b.wall && b.work === 'aqueduct') && Math.max(...top) - Math.min(...top) < 0.01 && l.some(b => b.lod2) && shut(l), `aqueducts: ${l.length} arches with one level top on a slope`);
  ok(S.strip(ring) && near(S.strip(ring).w, 5, 0.6) && !S.strip(box(0, 0, 30, 25)), 'a long narrow outline has a middle line, a wide one has none');
  const road = { pts: [[0, -30], [0, 30]], width: 5, car: true }, vol = t => t.reduce((s, [p, q, r]) => s + (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6, 0);
  const shapes = [box(-6, -4, 6, 4), [[-6, -4], [0, -5], [6, -4], [6.5, 0], [6, 4], [-6, 4.5]], [[-6, -4], [6, -4], [6, 4], [1, 4], [1, 7], [-6, 7]]], ts = shapes.map(r => S.gateway(r, 12, [road]));
  ok(ts.every((t, i) => t && F.closedSolid(t) && vol(t) > 0 && vol(t) < 12 * Math.abs(TR.signedArea(shapes[i])) - 60), 'gates: an opening goes through the block along its road, in one closed solid');
  const g = [{ p: [0, 0], h: null, name: 'Test Gate' }], bs = [{ outer: box(-6, -4, 6, 4), holes: [], z0: 0, zm: 0, z1: 12, height: 12, tags: { building: 'yes' } }]; S.gates(g, bs, [], [road], flat); ok(bs[0].gate && bs[0].lod2 && shut(bs), 'gates: a building with the point of a gate in it gets the opening');
  const lake = [{ outer: box(-100, 0, 100, 300), holes: [] }], bank = (x, y) => (y > 0 ? 50 : 50 + y * 0.6), dam = { ring: box(-60, -12, 60, 0), name: 'Test Dam' }, d = S.dams([dam], lake, bank, 30);
  ok(d.length > 3 && d.every(b => b.work === 'dam' && near(b.z1, 54, 0.5) && b.est === 'dam rule') && !S.dams([dam], lake, bank, 5).length && !S.dams([{ ...dam, ring: box(-60, -90, 60, 0) }], lake, bank, 30).length, `dams: a thin one stands 4 m above its lake (${d.length} pieces); none on fine ground, none for a wide bank`);
}

// Towers of a kind, open roofs, the walls of an old site, stadiums.
{
  const kinds = ['lighthouse', 'water tower', 'chimney', 'windmill', 'cooling tower', 'wind turbine', 'silo', 'tank'], bs = [], t = S.towers(kinds.map((kind, i) => ({ kind, p: [i * 200, 0], h: 25, name: '' })), bs, flat);
  ok(t.length === kinds.length && shut(t) && sane(t) && t.every(b => near(b.z1 - b.z0, 25, 0.1)), `a ${kinds.join(', a ')} mapped as a point: closed solids of the mapped height`);
  const hall = [{ outer: box(0, 0, 40, 20), holes: [], z0: 0, zm: 0, z1: 6, height: 6, tags: { building: 'roof' } }]; S.canopies(hall); ok(hall[0].open && hall[0].lod2 && shut(hall), 'an open roof stands on posts');
  const walls = [{ pts: [[0, 0], [50, 0], [50, 30]] }, { pts: [[0, 60], [20, 60]], retaining: true }, { pts: [[0, 90], [12, 90]], h: 4 }], w = S.siteWalls(walls, [], x => x * 0.1), few = S.siteWalls(walls, [], flat, 60);
  ok(w.solids.length === 3 && shut(w.solids) && w.solids.every(b => b.site && b.wall) && w.solids.map(b => b.height).join() === '2,1.5,4' && w.solids[2].known, 'the walls of an old site follow the ground, 2 m high, 1.5 m for a retaining wall, or the mapped height');
  ok(few.lines.length === 3 && few.more === few.flat.length && few.more + few.solids.length === 3 && few.more > 0, 'where there are too many of them, the shortest stay lines on the ground');
  const field = box(-55, -37, 55, 37).reverse(), st = S.stadium(box(-110, -80, 110, 80), [field], 25); ok(st && F.closedSolid(st.tris) && F.closedSolid(st.solid) && st.tris.length < 3000 && !S.stadium(box(-110, -80, 110, 80), [], 25), `a stadium: stands with steps and a roof on posts (${st.tris.length} triangles), closed for the print too; none without a field`);
  const FO = ctx.window.ATForms, m = { gid: 'x', outer: box(-110, -80, 110, 80), holes: [field], z0: 0, zm: 0, z1: 25, height: 25, tags: { building: 'stadium' } }, o = FO.offers(m), r = FO.build(m, null, 'r');
  ok(o && o.ring && !FO.apply([m]).list[0].lod2 && r.length === 1 && r[0].lod2 && r[0].solid && FO.CODE.test('r') && !FO.CODE.test('ra'), 'a stadium gets its roof only when it is chosen');
}

// Heights by kind, and what is read from the map.
{
  const H = (t, r) => F.kindHeight(t, Math.abs(TR.signedArea(r)), r), sq = s => box(0, 0, s, s); ok(H({ man_made: 'lighthouse' }, sq(6)) === 22 && H({ building: 'greenhouse' }, sq(20)) === 4 && !H({ building: 'yes' }, sq(20)), 'heights by kind: a lighthouse and a greenhouse have a usual height, a plain building has none');
  const at = ([x, y]) => ({ lat: 40 + y / 111132, lon: 29 + x / 85394 }), way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts.map(at) }), sh = r => [...r, r[0]];
  const lay = LD.parse({ elements: [way(1, { historic: 'archaeological_site' }, sh(box(-80, -80, 80, 80))), way(2, { barrier: 'wall' }, [[0, 0], [40, 0]]), way(3, { barrier: 'wall' }, [[120, 0], [160, 0]]), way(4, { barrier: 'wall', height: '-1' }, [[0, 20], [40, 20]]), way(5, { historic: 'aqueduct', name: 'Test' }, sh(box(-100, 100, 100, 105))), way(6, { waterway: 'dam' }, sh(box(-100, 150, 100, 160))), { type: 'node', id: 7, lat: 40, lon: 29, tags: { historic: 'city_gate', name: 'Gate' } }] }, { lat: 40, lng: 29 }, 250);
  ok(lay.siteWalls.length === 2 && lay.siteWalls.every(w => !w.h) && lay.arcades.length === 1 && lay.dams.length === 1 && lay.gates.length === 1, 'the map: walls count only inside an old site, a height of -1 is no height; an aqueduct, a dam and a gate are read');
}
