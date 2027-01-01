// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: castles, walls and bridges, landmarks by rule, mosques, churches. The list of parts is in unit.js.
const { ctx, F, fs, M, near, ok, path, LD, TR, U } = require('./unit-shared.js');
const { open, vol } = require('./unit-mesh.js');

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
  const BR = (r, g, l = []) => ctx.window.ATStructures.bridges(r, l, g), D = BR([{ pts: [[0, 0], [40, 0]], width: 7, bridge: true }], (x, y) => x < 5 || x > 35 ? 50 : 38).filter(b => !b.pier);
  ok(D.length === 1 && D[0].z1 >= 50.2 && D[0].z1 < 51 && F.closedSolid(D[0].lod2.tris), `bridges: a 40 m deck stays at the level of its banks (${Math.min(...D.map(b => b.z1)).toFixed(1)}–${Math.max(...D.map(b => b.z1)).toFixed(1)} m) over a 12 m deep valley`);
  // A railway has a deck of its own, but not on the deck of a road.
  const road = { pts: [[0, 0], [40, 0]], width: 12, bridge: true }, R = BR([road], () => 0, [{ pts: [[0, 1], [40, 1]], bridge: true }, { pts: [[0, 30], [40, 30]], bridge: true }, { pts: [[0, 60], [40, 60]] }]);
  ok(R.length === 2 && R.filter(b => b.outer.every(q => q[1] >= 28 && q[1] <= 32)).length === 1, 'bridges: a railway bridge is a body of its own, a tram on a road bridge has none');
  // The outline of a fort is its grounds (Fort de Vaux, way 26334940; Douaumont, way 244501602); a wall is one that is mapped as a wall.
  const kind = [{ historic: 'fort', landuse: 'grass' }, { historic: 'fort', natural: 'grassland', military: 'fort' }, { historic: 'castle', castle_type: 'fortress' }, { historic: 'castle', barrier: 'wall' }, { castle_type: 'defensive', barrier: 'wall' }, { historic: 'castle_wall' }, { historic: 'fort', barrier: 'city_wall' }, { historic: 'yes', barrier: 'wall' }].map(LA.wallKind);
  ok(kind.join() === ',,,castle,castle,castle,city,wall', `walls stand only where a wall is mapped, not around the grounds of a fort (${kind.map(k => k || 'none').join(', ')})`);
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
  // The dome of a whole building is never as wide as the building, nor higher than its walls; a round outline is all dome.
  const sqr = [[-10, -8], [10, -8], [10, 8], [-10, 8]], rnd = [...Array(16)].map((_, i) => [9 * Math.cos(i * Math.PI / 8), 9 * Math.sin(i * Math.PI / 8)]), plan = (outer, tags, h, more = {}) => F.roofPlan({ outer, holes: [], tags, zm: 0, z1: h, ...more }, 3);
  const bath = plan(sqr, { building: 'yes', amenity: 'public_bath', 'roof:shape': 'dome', 'building:levels': '1' }, 3), low = plan(sqr, { building: 'mosque' }, 6, { domeRule: true }), tomb = plan(rnd, { building: 'yes', 'roof:shape': 'dome' }, 14);
  ok(bath.domeR < 6 && bath.roofH < 3 && bath.wallH === 3 && low.domeR < 6 && low.roofH < low.wallH && tomb.domeR > 8.5 && tomb.roofH > 8, `domes fit their building: a bath of 3 m gets ${bath.roofH.toFixed(1)} m of dome, ${(2 * bath.domeR).toFixed(1)} m wide on 16 m, a low mosque ${low.roofH.toFixed(1)} m on walls of ${low.wallH.toFixed(1)} m, a round tomb is all dome`);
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

// Tall landmarks mapped by their parts. A church outline split into several open member ways (Sagrada Família) is one
// outline, not a sliver for each way; its Wikidata height stays with its towers and never lands on a pillar of the same
// relation; what the parts leave open stays as a low body. building:part=no (the Shard's outline) is no volume.
{
  const site = { lat: 41.4036, lng: 2.1744 }, P = ([a, b]) => ({ lat: site.lat + b / 111000, lon: site.lng + a / 83000 }), g = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(P);
  const ring = [[0, 0], [60, 0], [90, 0], [90, 40], [40, 40], [0, 40], [0, 0]].map(P), part = (id, x, y, w, h, tags) => ({ type: 'way', id, tags: { 'building:part': 'yes', ...tags }, geometry: g(x, y, w, h) });
  const church = (tags, pillar) => ({ type: 'relation', id: 1, tags: { type: 'multipolygon', building: 'church', name: 'Bazilika', wikidata: 'Q1', ...tags }, members: [...(pillar ? [g(-8, 0, 2, 2)] : []), ring.slice(0, 3), ring.slice(4).reverse(), ring.slice(2, 5)].map(geometry => ({ type: 'way', role: 'outer', geometry })) });
  const run = (tags, parts) => F.masses({ elements: [church(tags, true), ...parts] }, site, 200, { heritage: [{ id: 'Q1', x: 45, y: 20, height: 172.5, name: 'Bazilika', kind: 'church' }] });
  // Stacked parts count more than once: 30 × 40 m five times over is 1.7 times the outline, and leaves two thirds of it open.
  const stack = [170, 150, 130, 110, 100].map((h, i) => part(10 + i, 30, 0, 30, 40, { height: '' + h })), ms = run({}, stack), body = ms.filter(b => !b.part), ar = b => Math.abs(F.signedArea(b.outer));
  const pillar = body.find(b => ar(b) < 5), rest = body.filter(b => b !== pillar);
  ok(body.length === 3 && pillar.height < 20 && rest.every(b => near(ar(b), 1200, 20) && b.est === 'landmark rule' && b.height >= 20 && b.height <= 32) && new Set(ms.map(b => b.gid)).size > 2,
    `a church outline in three ways: one body around its towers (${rest.map(b => Math.round(ar(b)) + ' m², ' + Math.round(b.height) + ' m').join('; ')}), its pillar ${pillar && pillar.height} m, nothing at the 172.5 m of its tower`);
  const tall = run({ height: '172' }, stack).filter(b => !b.part && ar(b) > 5), low = run({ height: '24' }, stack).filter(b => !b.part && ar(b) > 5);
  ok(tall.every(b => b.height <= 32 && !b.known) && low.every(b => b.height === 24 && b.known), 'a mapped height that is the tower\'s does not lift the body of the church; a lower one is its own and is kept');
  const full = run({}, [part(20, 0, 0, 70, 40, { height: '60' })]);
  ok(full.filter(b => !b.part).length === 1 && full.find(b => !b.part).height < 20, 'parts that cover most of the outline draw the church alone, and its Wikidata height goes nowhere else');
  // A church outline with an open yard at one end (Hagia Irene): the galleries around it are 8 m, the body stays; a yard
  // among its parts changes nothing. Parts cover 40 × 30 of the 100 × 40 m outline.
  const yardAt = x => F.masses({ elements: [{ type: 'relation', id: 40, tags: { type: 'multipolygon', building: 'church', name: 'Avlulu Kilise' }, members: [{ type: 'way', role: 'outer', geometry: g(0, 0, 100, 40) }, { type: 'way', role: 'inner', geometry: g(x, 10, 25, 20) }] }, part(41, 0, 5, 40, 30, { height: '35' }), part(42, 5, 10, 20, 20, { height: '40', min_height: '35' })] }, site, 200).filter(b => !b.part);
  const court = yardAt(65), cs = court.filter(b => b.court), hs = court.filter(b => !b.court), mid = yardAt(42.5);
  ok(cs.length === 1 && cs[0].height === 8 && near(Math.min(...cs[0].outer.map(p => p[0])), 65, 0.6) && hs.length && hs.every(b => b.height > 15 && Math.max(...b.outer.map(p => p[0])) < 65.6) && court.every(b => b.split === cs[0].split) && mid.some(b => !b.court),
    `a church with a forecourt: galleries ${cs[0] && cs[0].height} m around the open yard, body ${hs[0] && Math.round(hs[0].height)} m`);
  const alone = F.masses({ elements: [{ type: 'way', id: 50, tags: { building: 'yes', name: 'Saray' }, geometry: g(0, 0, 40, 30) }, { type: 'way', id: 51, tags: { building: 'kiosk', height: '3' }, geometry: g(36, -10, 3, 2) }] }, site, 200, { heritage: [{ id: 'Q5', x: 38, y: -7, height: null, name: 'Otel', kind: 'palace' }] });
  ok(alone.find(b => b.tags.name === 'Saray').est === 'landmark rule' && alone.find(b => b.tags.building === 'kiosk').height === 3, 'a landmark point beside a kiosk belongs to the building behind it');
  const no = F.masses({ elements: [{ type: 'way', id: 30, tags: { 'building:part': 'no', height: '310', 'roof:shape': 'pyramidal' }, geometry: g(0, 0, 60, 60) }, { type: 'way', id: 31, tags: { building: 'commercial', 'building:part': 'no', height: '20' }, geometry: g(80, 0, 20, 20) }, part(32, 0, 0, 30, 60, { height: '252' })] }, site, 200);
  ok(no.length === 2 && !no.some(b => b.height === 310), 'building:part=no adds no volume of its own; a building with that tag stays a building');
}

// Pieces that start above the ground (min_height) stand on something. The query asks for parts mapped as relations too (the
// drum under the dome of the Blue Mosque is one); where the map leaves out what carries a piece, it goes down to a hold.
{
  const site = { lat: 41, lng: 29 }, P = ([a, b]) => ({ lat: site.lat + b / 111000, lon: site.lng + a / 84000 }), g = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(P);
  const el = (id, x, y, w, h, tags) => ({ type: 'way', id, tags: { 'building:part': 'yes', ...tags }, geometry: g(x, y, w, h) }), slope = x => 0.1 * x;
  const run = (els, ground = () => 0) => { const ms = F.masses({ elements: els }, site, 300, { ground }); return id => ms.find(m => m.tags.ref === String(id)); }, r = (id, ...a) => { const e = el(id, ...a); e.tags.ref = String(id); return e; };
  const hall = r(1, 0, 0, 40, 40, { height: '30' }), pin = r(2, 19, 19, 2, 2, { height: '65' }), dome = r(3, 8, 8, 24, 24, { height: '62', min_height: '52', 'roof:shape': 'dome' }), drum = r(4, 8, 8, 24, 24, { height: '52', min_height: '30' });
  const lost = run([hall, pin, dome])(3), whole = run([hall, pin, dome, drum]);
  ok(lost.z0 === 30 && lost.up && whole(3).z0 === 52 && whole(4).z0 === 30, `a dome whose drum is not on the map goes down to the roof under it (from 52 to ${lost.z0} m), not to a finial; with its drum it keeps its floor (${whole(3).z0} m)`);
  const t = run([r(1, 0, 0, 20, 20, { height: '60' }), r(2, 50, 0, 20, 20, { height: '60' }), r(3, 20, 5, 30, 8, { height: '44', min_height: '40' }), r(4, 100, 0, 20, 20, { height: '30', min_height: '6' })]);
  ok(t(3).z0 === 40 && t(3).up && t(4).z0 === 0 && !t(4).up, 'a bridge held by two towers stays in the air, a piece with nothing around it stands on the ground');
  const s = run([hall, r(5, 30, 10, 8, 8, { height: '36', min_height: '30' }), r(6, 2, 10, 8, 8, { height: '36', min_height: '30' })], slope), top = s(1).z1;
  ok(near(s(5).z0, top, 0.01) && near(s(6).z0, top, 0.01) && near(s(5).z1, s(6).z1, 0.01), `on a slope the pieces of one building count from one ground: no gap (${(s(5).z0 - top).toFixed(2)} and ${(s(6).z0 - top).toFixed(2)} m)`);
  const L = m => M.levels(m, 3); ok(near(L(s(5)).foot, L(s(1)).top, 0.01) && near(L(s(5)).top - L(s(5)).foot, 6, 0.01), 'with the ground stretched three times a raised piece still stands on its building');
  ok(/relation\["building:part"\]\["type"="multipolygon"\]/.test(LD.query('1,2,3,4')), 'the map query asks for building parts mapped as relations');
}
// Ruins without a height: a low ring of walls, or only a line on the ground.
{
  const site = { lat: 38, lng: 27 }, k = U.mpd(site.lat), flat = () => 0;
  const g = pts => [...pts, pts[0]].map(([x, y]) => ({ lat: site.lat + y / k[1], lon: site.lng + x / k[0] })), box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const way = (id, tags, pts) => ({ type: 'way', id, tags: { ref: String(id), ...tags }, geometry: g(pts) }), size = r => Math.abs(TR.signedArea(r));
  const run = (els, more = {}) => { const lines = []; return { ms: F.masses({ elements: els }, site, 400, { ground: flat, trace: t => lines.push(t), ...more }), lines }; };
  const solid = (b, lo = b.z0, hi = b.z1) => [...M.walls([b.outer, ...b.holes], lo, hi), ...M.cap([b.outer, ...b.holes], hi, true), ...M.cap([b.outer, ...b.holes], lo, false)];
  const { ms, lines } = run([way(1, { building: 'ruins' }, box(0, 0, 10, 8)), way(2, { building: 'yes', ruins: 'yes' }, box(30, 0, 10, 8)), way(3, { building: 'yes', historic: 'ruins' }, [[60, 0], [72, 0], [72, 5], [65, 5], [65, 12], [60, 12]]),
    way(4, { building: 'ruins', 'building:levels': '2' }, box(90, 0, 10, 8)), way(5, { building: 'ruins', height: '7' }, box(120, 0, 10, 8)), way(6, { building: 'ruins', historic: 'fort', military: 'fort', name: 'Fort' }, box(-200, -200, 100, 60)),
    way(7, { building: 'ruins', historic: 'archaeological_site' }, box(0, 50, 10, 8)), way(8, { building: 'ruins' }, box(30, 50, 10, 1)), way(9, { building: 'yes', ruins: 'no' }, box(60, 50, 10, 8)), way(10, { historic: 'archaeological_site', tourism: 'museum' }, box(90, 50, 20, 20))]);
  const of = id => ms.find(m => m.tags.ref === String(id)), a = of(1), t = solid(a);
  ok([1, 2, 3].every(id => { const b = of(id); return b.ruin && b.holes.length === 1 && b.height === 2 && b.z1 - b.z0 === 2 && !b.known && b.est === 'ruin rule'; }), 'a ruin without a height is a ring of walls 2 m high, marked as an estimate');
  ok(near(size(a.outer) - size(a.holes[0]), 80 - 8.8 * 6.8, 0.05) && t.length === 32 && !open(t) && near(vol(t), 2 * (80 - 8.8 * 6.8), 0.1), `the ring is 0.6 m thick, closed, in 32 triangles (${t.length})`);
  ok(!open(solid(of(3))), 'the ring of an L-shaped ruin is closed');
  ok(of(4).height === 6 && of(5).height === 7 && [4, 5].every(id => of(id).shell && !of(id).ruin && of(id).holes.length === 1 && !open(solid(of(id)))) && !of(9).shell && !of(9).ruin && !of(9).holes.length, 'a ruin with floors or a height in the map has walls of that height, open inside; ruins=no stays a building');
  ok(!of(6) && !of(7) && !of(10) && lines.length === 3 && lines.some(l => l.name === 'Fort'), 'a ruined fort over 2000 m² and an archaeological site are only lines on the ground');
  ok(of(8).ruin && !of(8).holes.length && !open(solid(of(8))), 'a ruin too narrow to be open inside is a low block');
  const court = run([{ type: 'relation', id: 11, tags: { type: 'multipolygon', building: 'ruins' }, members: [{ type: 'way', role: 'outer', geometry: g(box(0, 0, 30, 30)) }, { type: 'way', role: 'inner', geometry: g(box(10, 10, 10, 10)) }] }]).ms;
  ok(court.length === 2 && court.every(b => b.holes.length === 1 && !open(solid(b))) && court[0].split === court[1].split && court[0].gid !== court[1].gid && near(size(court[1].holes[0]), 100, 0.1), 'a ruin with a courtyard has a wall around it and one around the courtyard');
  F.roofs(ms, { floorH: 3, guess: true }); ok([1, 2, 3, 8].every(id => !of(id).lod2 && of(id).height === 2), 'a ruin gets no roof, not even a guessed one');
  const named = run([way(13, { building: 'yes', ruins: 'castle' }, box(0, 0, 10, 8)), way(14, { building: 'yes', ruins: 'theatre', height: '6' }, box(30, 0, 10, 8)), way(15, { building: 'yes', historic: 'theatre', name: 'Theatre' }, box(60, 0, 40, 30))], { flat: new Set(['way15']) });
  ok(named.ms.length === 2 && named.ms[0].ruin && !named.ms[1].ruin && named.ms[1].height === 6 && named.lines.length === 1 && named.lines[0].name === 'Theatre', 'ruins=castle is a ruin like ruins=yes, a mapped height stays; a theatre shaped into the ground is only a line');
  // Star forts: walls along banks or moats, on fine ground, are the facing of the ramparts.
  const wl = (y, kind = 'city') => ({ kind, pts: [[0, y], [100, y]] }), edge = [[[0, 10], [100, 10]]];
  ok(LD.revetted([wl(0), wl(20), wl(200)], edge, 5) && !LD.revetted([wl(0), wl(200)], edge, 5) && !LD.revetted([wl(0)], edge, 30) && !LD.revetted([wl(0)], [], 5) && !LD.revetted([wl(0, 'wall'), wl(20, 'castle')], edge, 5), 'walls are left out when most of them face ramparts and the ground is finer than 10 m; the walls of a castle or a ruin beside a bank stay');
  // A wide river or a long line whose points all lie outside the square still runs through the model.
  const wide = LD.parse({ elements: [way(30, { natural: 'water', water: 'river' }, box(-2000, -2000, 4000, 4000)), way(31, { natural: 'water', water: 'river' }, box(-2000, -30, 4000, 60)), way(32, { natural: 'water' }, box(1000, -30, 4000, 60)), { ...way(33, { waterway: 'river' }, box(-2000, 0, 4000, 60)), geometry: g(box(-2000, 0, 4000, 60)).slice(0, 2) }] }, site, 250);
  ok(wide.water.length === 2 && wide.waterways.length === 1, `a river wider than the square is in the model (${wide.water.length} areas of 3, ${wide.waterways.length} line)`);
  const E = LD.parse({ elements: [way(16, { man_made: 'embankment' }, box(0, 0, 10, 8)), way(17, { barrier: 'ditch' }, box(0, 0, 50, 8)), { ...way(18, { barrier: 'ditch' }, box(0, 0, 50, 8)), geometry: g(box(0, 0, 50, 8)).slice(0, 4) }, way(19, { historic: 'fort', building: 'yes' }, box(0, 0, 90, 90)), way(20, { building: 'yes', ruins: 'odeon' }, box(0, 0, 40, 30)), way(21, { amenity: 'theatre', building: 'yes' }, box(0, 0, 40, 30))] }, site, 300).earth;
  ok(E.scarps.length === 1 && E.ditches.length === 1 && E.ditches[0].depth === 4 && E.edges.length === 3 && E.sites.length === 1 && E.theatres.length === 1 && E.theatres[0].key === 'way20', 'the map gives banks, closed ditches, the grounds of forts and antique theatres, no playhouse');
  // The ground shows the remains: walls 1 m high in lidar of 0.5 m, on a slope.
  const n = 81, step = 1, T = { n, step, half: 40, res: 0.5, z: new Float32Array(n * n) }, slope = (x, y) => 0.2 * x + 0.1 * y, ring = box(-8, -8, 16, 16);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i - 40, y = j - 40, d = Math.max(Math.abs(x), Math.abs(y)); T.z[j * n + i] = slope(x, y) + (d >= 6 && d <= 7 ? 1 : 0); }
  const bare = { ...T, z: T.z.map((_, q) => slope(q % n - 40, Math.floor(q / n) - 40)) };
  ok(TR.remains(T, ring) && !TR.remains(bare, ring) && !TR.remains({ ...T, res: 30 }, ring), 'remains show in fine data with walls in it; not on a plain slope, and not in coarse data');
  const seen = run([way(12, { building: 'ruins' }, ring)], { shown: (r, h) => TR.remains(T, r, h) }); ok(!seen.ms.length && seen.lines.length === 1, 'where the ground shows the remains no walls are drawn over them, only the line');
}
