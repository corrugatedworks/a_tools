// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: the estimated forms of historic buildings (assets/lib/forms.js): churches, hipped roofs, courtyards, stage
// buildings, monuments, plain castle walls, and what is chosen by hand. The list of parts is in unit.js.
const { ctx, F, LD, ok, near } = require('./unit-shared.js');
const { ATForms: FO } = ctx.window;

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], round = (cx, cy, r, a0, a1, n = 9) => [...Array(n)].map((_, i) => { const a = a0 + (a1 - a0) * i / (n - 1); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const area = r => Math.abs(F.signedArea(r)), vol = t => t.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
const turn = (r, a) => r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a) + 40, x * Math.sin(a) + y * Math.cos(a) - 25]);
const mass = (outer, tags, more = {}) => ({ gid: 'abcdefghi', outer, holes: [], z0: 99, zm: 100, z1: 114, height: 14, known: false, est: 'landmark rule', tags, landmark: tags.name || null, ...more });
const roles = l => l.map(p => p.role).join(), closed = l => l.every(p => F.closedSolid(p.lod2 ? p.lod2.tris : p.tris));

// Churches: a hall, a hall with a choir, a basilica with a transept; each at five angles.
{
  const hall = box(-12, -5, 12, 5), choir = [[-14, -6], [12, -6], ...round(12, 0, 4.5, -Math.PI / 2, Math.PI / 2), [12, 6], [-14, 6]];
  const cross = [[-35, -12], [5, -12], [5, -19], [16, -19], [16, -12], [24, -12], [24, -6], ...round(24, 0, 6, -Math.PI / 2, Math.PI / 2).slice(1, -1), [24, 6], [24, 12], [16, 12], [16, 19], [5, 19], [5, 12], [-35, 12]];
  const res = [0, 0.4, 1.1, 2, 2.9].map(a => [hall, choir, cross].map(r => FO.church(turn(r, a))));
  ok(res.every(l => l.every(c => c && closed(c.parts))) && res.every(([a, b, c]) => roles(a.parts) === 'nave' && /nave.*apse/.test(roles(b.parts)) && /aisles.*nave.*apse.*transept/.test(roles(c.parts))), `church: a hall is one nave, a choir gets an apse, a basilica aisles and a transept (${roles(res[0][2].parts)}), closed at five angles`);
  const h = [hall, choir, cross].map(r => [FO.church(r).h, FO.ridge(area(r))]); ok(h.every(([a, b]) => near(a, b, 0.01)) && FO.ridge(10) === 7 && FO.ridge(20000) === 40, `church: the roof is as high as the rule says (${h.map(q => q[0].toFixed(1)).join(', ')} m), between 7 and 40 m`);
  ok(res.every(l => l.every(c => c.parts.every(p => p.role !== 'tower' && p.role !== 'dome'))), 'church: no tower and no dome that nobody chose');
  const t = ['a', 'b', 'c'].map(tower => FO.church(cross, { tower })), n = t.map(c => c.parts.filter(p => p.role === 'tower')), x = q => q.outer.reduce((s, p) => s + p[0], 0) / 4;
  ok(n.map(l => l.length).join() === '1,2,1' && x(n[0][0]) < -25 && near(x(n[2][0]), 10.5, 2) && n.flat().every(q => q.h > 1.5 * t[0].h) && t.every(c => closed(c.parts)), 'church: a tower chosen by hand stands in front, away from the choir, as a pair, or over the crossing');
  const d = [false, true].map(front => FO.church(cross, { dome: 10, front }).parts.find(p => p.role === 'dome')).map(p => p.outer.map(q => q[0])), w = l => Math.max(...l) - Math.min(...l); ok(near(w(d[0]), 10, 0.1) && Math.min(...d[1]) < -28 && Math.min(...d[0]) > 0, 'church: a dome of 10 m over the crossing or at the entrance');
  ok(!FO.church([[-40, -8], [40, -8], [40, 40], [26, 40], [26, 8], [-26, 8], [-26, 40], [-40, 40]]), 'church: a monastery around a court gets no nave');
}

// For the laser the overlapping pieces stand side by side, without holes.
{
  const cross = [[-35, -12], [5, -12], [5, -19], [16, -19], [16, -12], [24, -12], [24, -6], ...round(24, 0, 6, -Math.PI / 2, Math.PI / 2).slice(1, -1), [24, 6], [24, 12], [16, 12], [16, 19], [5, 19], [5, 12], [-35, 12]];
  const res = [{}, { tower: 'b' }, { tower: 'c' }, { dome: 9 }].map(o => { const c = FO.church(cross, o), l = FO.apart(cross, c.parts, 0.8), A = l.reduce((s, q) => s + area(q.ring), 0); let over = 0; l.forEach((p, i) => l.slice(i + 1).forEach(q => { const C = ctx.ClipperLib, x = new C.Clipper(), out = new C.Paths(), P = r => r.map(v => ({ X: Math.round(v[0] * 1000), Y: Math.round(v[1] * 1000) })); x.AddPath(P(p.ring), 0, true); x.AddPath(P(q.ring), 1, true); x.Execute(0, out, 1, 1); over += out.reduce((s, r) => s + Math.abs(C.Clipper.Area(r)) / 1e6, 0); })); return { n: l.length, share: A / area(cross), over, top: Math.max(...l.map(q => q.h)), low: Math.min(...l.map(q => q.h)) }; });
  ok(res.every(r => r.n > 1 && r.n < 12 && near(r.share, 1, 0.03) && r.over < 0.5 && r.low > 5 && r.top > r.low + 2), `laser: the nave, the aisles, towers and a dome stand side by side and fill the outline (${res.map(r => r.n).join(', ')} blocks)`);
}

// Which building gets which form; heights.
{
  const m = (r, t, x) => FO.kindOf(mass(r, t, x)), R = box(-20, -8, 20, 8), big = box(-25, -20, 25, 20);
  ok(m(R, { building: 'church' }) === 'church' && m(R, { building: 'yes', amenity: 'place_of_worship', religion: 'christian' }) === 'church' && !m(R, { building: 'mosque', amenity: 'place_of_worship', religion: 'muslim' }) && !m(R, { building: 'church', 'roof:shape': 'gabled' }) && !m(R, { building: 'church' }, { ruin: true }) && !m(R, { building: 'church' }, { holds: 12 }) && m(R, { building: 'church' }, { holds: 60 }) === 'church', 'forms: churches by their tags; not a mosque, a mapped roof, a ruin or one with mapped parts, but one with only its tower mapped');
  ok(m(big, { building: 'yes', name: 'Çukur Han', historic: 'yes' }) === 'yard' && m(big, { building: 'caravanserai' }) === 'yard' && !m(big, { building: 'yes', name: 'Çukur Han' }) && !m(box(-9, -8, 9, 8), { building: 'caravanserai' }), 'forms: a courtyard for a historic han and a caravanserai, not for a shop called han nor a small one');
  ok(m(big, { building: 'palace' }) === 'hall' && !m(R, { building: 'palace' }) && !m(big, { building: 'yes' }) && FO.kindOf(mass(big, { building: 'yes' }), [box(-90, -90, 90, 90)]) === 'hall', 'forms: a hipped roof for large palaces and the large buildings of a castle');
  const P = mass(big, { building: 'palace' }), roof = (code, hips) => { const r = FO.build(P, 'hall', code, { hips }); return r ? r.map(q => q.role || 'flat').join() : 'flat'; };
  ok(FO.pitched(50, 14) && FO.pitched(37, -5) && FO.pitched(38, 23) && !FO.pitched(41, 29) && !FO.pitched(36.8, 10.2) && !FO.pitched(27, 78) && roof('', true) === 'roof' && roof('x', true) === 'flat' && roof('', false) === 'flat' && roof('h', false) === 'roof' && roof('m', false) === 'flat,dome', 'forms: the hipped roof comes by itself in Europe, elsewhere only when it is chosen');
  const S = FO.ridge(area(R)), b = (x, code) => FO.build(mass(R, { building: 'church' }, x), 'church', code), top = l => Math.max(...l.map(p => p.z1 - p.zm));
  const none = b({}), wiki = b({ est: 'wikidata', z1: 162, height: 62 }), own = b({ known: true, z1: 116, height: 16, tags: { building: 'church', height: '16' } }), tall = b({ known: true, z1: 162, height: 62, tags: { building: 'church', height: '62' } });
  ok(near(top(none), S, 0.01) && near(top(wiki), S, 0.01) && near(top(own), 16, 0.01) && near(top(tall), S, 0.01) && wiki[0].towerH === 62 && tall[0].towerH === 62 && !own[0].towerH, `church: the body is ${S.toFixed(1)} m with and without a Wikidata height; a mapped 16 m stays, a mapped 62 m is the tower's`);
  ok(near(top(b({ est: 'wikidata', z1: 162, height: 62 }, 'a')), 62, 0.01), 'church: a tower chosen by hand is as high as the known height');
  const plain = b({}, 'x'), codes = ['x', 'a', 'xb', 'cm12', 'f', 'm8'], bad = ['z', 'ma', 'm123', 'ab', '<b>']; ok(plain === null && codes.every(c => FO.CODE.test(c)) && !bad.some(c => FO.CODE.test(c)), 'forms: the choice "as on the map" gives the plain block; only known choices are read from a link');
  // A dome is offered where such buildings have one, not wherever the map knows a name (a tower of flats in New York had it).
  const dome = (t, x, about, r = big) => { const o = FO.offers(mass(r, t, x), about); return !!(o && o.dome); }, high = h => ({ known: true, height: h, z1: 100 + h });
  const yes = [[{ building: 'mosque' }], [{ building: 'church' }], [{ building: 'cathedral' }, high(120)], [{ building: 'synagogue', name: 'A' }], [{ building: 'yes', amenity: 'place_of_worship', religion: 'muslim' }], [{ building: 'palace' }], [{ building: 'yes', historic: 'tomb' }], [{ building: 'yes', amenity: 'public_bath' }], [{ building: 'yes', tourism: 'museum', name: 'Ankara Palas' }], [{ building: 'yes', amenity: 'theatre' }], [{ building: 'public', amenity: 'townhall' }], [{ building: 'yes', name: 'Şehzade Türbesi' }], [{ building: 'yes', name: 'Atik Ali Paşa Medresesi' }], [{ building: 'hotel', heritage: '2', name: 'Le Negresco' }, high(25)], [{ building: 'yes', name: 'Test', wikidata: 'Q1' }, {}, { kinds: 'opera house', listed: false }], [{ building: 'retail', name: 'Galeries' }, high(33), { kinds: 'department store', listed: true }]];
  const no = [[{ building: 'house' }], [{ building: 'apartments', name: 'Trump Parc', wikidata: 'Q1' }], [{ building: 'yes', name: 'Steinway Hall', height: '67' }, high(67)], [{ building: 'yes', name: 'Empire State Building', historic: 'yes', heritage: '2' }, high(381)], [{ building: 'office', name: 'HSBC', amenity: 'bank' }], [{ building: 'hotel', name: 'Palace Hotel', tourism: 'hotel' }], [{ building: 'yes', name: 'Hôtel Volney Opéra', tourism: 'hotel' }], [{ building: 'apartments', heritage: '2', historic: 'building' }], [{ building: 'school', name: 'Okul', amenity: 'school' }], [{ building: 'yes', amenity: 'theatre' }, high(180)], [{ building: 'apartments', amenity: 'place_of_worship', religion: 'christian' }], [{ building: 'yes', heritage: '2', name: 'U Zlatého zvonku' }, {}, null, R]];
  const lost = yes.filter(a => !dome(...a)), odd = no.filter(a => dome(...a)); ok(!lost.length && !odd.length, `forms: a dome can be chosen on ${yes.length} kinds that have one, not on ${no.length} towers, flats, offices, hotels and shops ${JSON.stringify([lost, odd])}`);
  const old = mass(big, { building: 'apartments', name: 'A' }), kept = FO.build(old, null, 'm8'); ok(FO.roomy(old) && kept.some(p => p.role === 'dome') && FO.offers(kept[0]).dome, 'forms: a dome that an older link or project has is still drawn, and can be taken off');
}

// Hipped roofs, courtyards, stage buildings, monuments.
{
  const L = [[-30, -20], [30, -20], [30, -4], [-10, -4], [-10, 25], [-30, 25]], U = [[-30, -20], [30, -20], [30, 22], [16, 22], [16, -5], [-14, -5], [-14, 18], [-30, 18]], rs = [box(-25, -14, 25, 14), box(-20, -20, 20, 20), L, U].flatMap(r => [0, 0.7, 2.2].map(a => turn(r, a))), hs = rs.map(r => FO.hipped(r, 14));
  ok(hs.every((s, i) => s && F.closedSolid(s.tris) && Math.max(...s.tris.flat().map(p => p[2])) <= 14.001 && vol(s.tris) < area(rs[i]) * 14 && vol(s.tris) > area(rs[i]) * 14 * 0.6), 'hipped roof: a block, a square, an L and a U close at three angles and stay under their height');
  const han = turn(box(-25, -20, 25, 20), 0.5), y = FO.yard(han), Y = FO.build(mass(han, {}), 'yard')[0]; ok(y && near(area(y), (50 - 19.2) * (40 - 19.2), 2) && Y.holes.length === 1 && F.signedArea(Y.holes[0]) < 0, `courtyard: wings a quarter of the width deep (${area(y).toFixed(0)} m² open)`);
  const st = FO.stage(turn([...round(0, 0, 50, 0, Math.PI, 25)], 0), [0, -1]); const ys = st.map(p => p[1]), xs = st.map(p => p[0]); ok(st && near(Math.max(...xs) - Math.min(...xs), 70, 1) && near(Math.max(...ys) - Math.min(...ys), 10, 0.5) && near(Math.min(...ys), -25, 0.1), 'stage building: across the open side, 70 % of the width, 10 m deep');
  const kinds = Object.keys(FO.TALL), ms = kinds.map(k => FO.monument(k, [5, 5], FO.TALL[k])); ok(ms.every((s, i) => F.closedSolid(s.tris) && near(Math.max(...s.tris.flat().map(p => p[2])), FO.TALL[kinds[i]], 0.01) && vol(s.tris) > 0), `monuments: ${kinds.join(', ')} close and have their height`);
  const k = t => FO.monumentKind(t); ok(k({ historic: 'monument', artwork_type: 'statue', statue: 'equestrian' }) === 'rider' && k({ monument: 'obelisk' }) === 'obelisk' && k({ memorial: 'bust' }) === 'bust' && k({ memorial: 'statue' }) === 'statue' && k({ memorial: 'vehicle' }) === null && k({ historic: 'monument' }) === null, 'monuments: the kind comes from the tags; one without a kind keeps its marker');
}

// Walls said to be of a castle's kind: plain, low, without towers.
{
  const g = pts => pts.map(([x, y]) => ({ lat: 40 + y / 111132, lon: 29 + x / 85394 })), way = (id, tags) => ({ type: 'way', id, tags, geometry: g([[0, 0], [60, 0], [60, 45]]) });
  const lay = LD.parse({ elements: [way(1, { barrier: 'wall', wall: 'castle_wall' }), way(2, { barrier: 'wall', wall: 'castle_wall', height: '4' }), way(3, { barrier: 'wall' }), way(4, { barrier: 'city_wall' })] }, { lat: 40, lng: 29 }, 200), w = lay.walls;
  const s = LD.wallSolids(w.filter(q => q.kind === 'plain').slice(0, 1), [], () => 10, []);
  ok(w.map(q => q.kind).join() === 'plain,plain,city' && w[0].h === 2.5 && w[1].h === 4 && s.length > 0 && s.every(b => !b.merlon && near(b.z1 - b.z0, 2.5, 0.01)) && w[0].w === 1, `castle walls: 2.5 m or the mapped height, no towers and no merlons (${s.length} pieces)`);
}

// Domes, lanterns and towers that the map draws on a church without a height (Sant'Andrea della Valle, Sant'Agnese in Agone).
{
  const at = ([x, y]) => ({ lat: 41.9 + y / 111195, lon: 12.47 + x / (111320 * Math.cos(41.9 * Math.PI / 180)) }), way = (id, r, tags) => ({ type: 'way', id, tags, geometry: [...r, r[0]].map(at) }), site = { lat: 41.9, lng: 12.47 };
  const nave = box(-40, -15, 40, 15), dome = way(2, round(10, 0, 11, 0, 2 * Math.PI * 23 / 24, 24), { 'building:part': 'dome' }), lamp = way(3, round(10, 0, 2, 0, 2 * Math.PI * 11 / 12, 12), { 'building:part': 'lantern' }), tower = way(4, box(-39, -14, -33, -8), { 'building:part': 'tower' });
  const ms = F.masses({ elements: [way(1, nave, { building: 'church', name: 'San Test' }), dome, lamp, tower] }, site, 200), by = r => ms.find(m => m.role === r), H = m => m.z1 - m.zm, body = ms.find(m => m.tops);
  ok(ms.length === 4 && near(area(body.outer), 2400, 5) && H(by('dome')) > H(body) + 15 && H(by('lantern')) > H(by('dome')) + 3 && near(H(by('tower')), 1.55 * H(body), 0.1), `a dome without a height rises above its church (${H(body).toFixed(0)} m, dome ${H(by('dome')).toFixed(0)}, lantern ${H(by('lantern')).toFixed(0)}, tower ${H(by('tower')).toFixed(0)}); the outline stays whole`);
  const r = FO.apply(ms), l = r.list; ok(r.n.church === 1 && ['nave', 'dome', 'lantern', 'tower'].every(k => l.filter(m => m.role === k).length === 1) && closed(l) && l.every(m => m.form === l[0].form && isFinite(m.z1)), `forms: the church takes them into its form, on the ridge of its nave (${roles(l)})`);
  const plain = FO.build(body, 'church', 'x'); ok(roles(plain.slice(1)).split(',').sort().join() === 'dome,lantern,tower' && !plain[0].lod2, 'forms: as a plain block the church keeps the domes and towers of the map');
  const o = FO.offers(l[0]); ok(!o.tower && !o.dome, 'forms: no second dome or tower is offered where the map has one');
  const known = F.masses({ elements: [way(1, nave, { building: 'church' }), way(2, box(0, -10, 20, 10), { 'building:part': 'yes', height: '50' }), dome] }, site, 200); ok(near(Math.max(...known.filter(m => m.role !== 'dome').map(H)), 50, 0.1) && known.some(m => m.role === 'dome'), 'a church with a mapped height on a part keeps that part');
  // At a scale that would leave parts under 3 mm the body is one block, then the whole church is.
  const cross = [[-20, -5], [4, -5], [4, -12], [14, -12], [14, -5], [20, -5], [20, 5], [14, 5], [14, 12], [4, 12], [4, 5], [-20, 5]], c = FO.church(cross), n = [0, 1, 2].map(k => FO.apart(cross, c.parts, 1.6, k)), v = q => q.reduce((s, x) => s + area(x.ring) * x.h, 0); ok(n[2].length === 1 && near(area(n[2][0].ring), area(cross), 1) && near(v(n[1]), v(n[2]), 0.03 * v(n[2])), `laser: a church can be one block of the same volume (${n.map(q => q.length).join(', ')} parts)`);
}
// A dome with a round opening (the Pantheon), and the names of things inside.
{
  const ring = (r, n = 24) => round(0, 0, r, 0, 2 * Math.PI * (n - 1) / n, n), m = { outer: ring(27), holes: [ring(4.5, 12).reverse()], zm: 0, z0: 0, z1: 44, tags: { 'building:part': 'yes', 'roof:shape': 'dome', height: '44', 'roof:height': '40' } };
  const r = F.roofs([m]), z = m.lod2 && m.lod2.tris.flat().map(p => p[2]); ok(r.n === 1 && F.closedSolid(m.lod2.tris) && Math.max(...z) > 42 && m.lod2.tris.every(t => t.every(p => Math.hypot(p[0], p[1]) > 4)) && vol(m.lod2.tris) > 0.5 * Math.PI * 27 * 27 * 40 && vol(m.lod2.tris) < 0.8 * Math.PI * 27 * 27 * 44, 'a dome drawn with a hole in its middle is a dome with a round opening, not a drum');
  const at = ([x, y]) => ({ lat: 41.9 + y / 111195, lon: 12.47 + x / 82858 }), way = (id, r, tags) => ({ type: 'way', id, tags, geometry: [...r, r[0]].map(at) });
  const claim = w => F.masses({ elements: [way(1, box(-20, -8, 20, 8), { building: 'church', name: 'San Test', wikidata: 'Q1' })] }, { lat: 41.9, lng: 12.47 }, 100, { heritage: [w] })[0].landmark;
  ok(claim({ id: 'Q1', name: 'Test Church', kind: 'church', kinds: 'church', x: 0, y: 0, lat: 41.9, lng: 12.47 }) === 'Test Church' && claim({ id: 'Q2', name: 'Memorial', kind: 'memorial', x: 0, y: 0, lat: 41.9, lng: 12.47 }) !== 'Memorial', 'a memorial inside a church does not give the church its name');
  const parts = F.masses({ elements: [way(1, box(-20, -8, 20, 8), { building: 'temple', name: 'Panteon', wikidata: 'Q9' }), way(2, box(-20, -8, 20, 8), { 'building:part': 'yes', height: '20' })] }, { lat: 41.9, lng: 12.47 }, 100, { heritage: [{ id: 'Q9', name: 'Pantheon', kind: 'temple', lat: 41.9, lng: 12.47 }] });
  ok(parts.length === 1 && parts[0].whole.name === 'Pantheon', 'a building that is drawn by its parts alone keeps its name');
  const o = FO.apply([mass(box(0, 0, 2, 2), { building: 'yes', man_made: 'obelisk', name: 'Obelisk' })]).list[0]; ok(o.figure === 'obelisk' && near(o.z1 - o.zm, 18, 0.1), 'an obelisk drawn as a small building is an obelisk, as high as its width says');
}
// What a building with seats is, from all its tags; the rows of seats; houses of old towns; a shape cut by the edge.
{
  const V = F.venue; ok(V({ building: 'yes', leisure: 'stadium' }) === 'stadium' && V({ building: 'stadium' }) === 'stadium' && V({ building: 'yes', amenity: 'theatre', 'theatre:type': 'amphi' }) === 'theatre' && V({ building: 'yes', historic: 'theatre' }) === 'theatre' && V({ building: 'grandstand', historic: 'amphitheatre' }) === 'arena' && !V({ building: 'yes', amenity: 'theatre' }) && !V({ leisure: 'stadium' }) && !V({ building: 'house' }), 'stadiums, antique theatres and amphitheatres are known by all their tags, a modern theatre is none');
  const half = [...round(0, 0, 40, Math.PI, 2 * Math.PI, 16), [40, 14], [-40, 14]], t = FO.theatre(half, 15), z = t && t.tris.flat().map(p => p[2]);
  ok(t && F.closedSolid(t.tris) && Math.max(...z) === 15 && Math.min(...z) === 0 && vol(t.tris) < 0.75 * area(half) * 15 && t.tiers.length === 2 && F.inside([0, -2], t.hole.slice().reverse()), `an antique theatre: rows of seats around an open orchestra, closed (${t && t.tris.length} triangles)`);
  const r = FO.apply([mass(half, { building: 'yes', historic: 'theatre', name: 'T' })]).list[0]; ok(r.form.kind === 'theatre' && r.form.open === 0, 'the theatre opens to its straight side, the north');
  const turned = FO.build(r.form.raw, 'theatre', 'o2')[0], plain = FO.build(r.form.raw, 'theatre', 'x')[0]; ok(turned.lod2 && F.closedSolid(turned.lod2.tris) && turned.lod2.tris.length !== 0 && !plain.lod2, 'its open side can be chosen, and a plain block');
  const oval = k => Array.from({ length: 36 }, (_, i) => [60 * k * Math.cos(i * Math.PI / 18), 48 * k * Math.sin(i * Math.PI / 18)]), a1 = FO.arena(oval(1), [oval(0.5).reverse()], 20), a2 = FO.arena(oval(1), [], 20); ok(a1 && a2 && F.closedSolid(a1.tris) && F.closedSolid(a2.tris), 'an amphitheatre has rows of seats all around, with its field in the map or without');

  const old = p => p[0] < 100, list = [mass(box(0, 0, 12, 8), { building: 'yes' }), mass(box(200, 0, 212, 8), { building: 'yes' }), mass(box(0, 20, 12, 28), { building: 'yes', start_date: '1985' }), mass(box(0, 40, 12, 48), { building: 'ruins' }), mass(box(0, 60, 12, 68), { building: 'garage' }), mass(box(0, 80, 12, 88), { building: 'house', 'roof:shape': 'flat' })].map((m, i) => ({ ...m, gid: 'h' + i }));
  const g = FO.apply(list, { old }), h = g.list[0]; ok(g.n.old === 1 && h.roof.guessed && h.roof.shape === 'gabled' && F.closedSolid(h.lod2.tris) && g.list.slice(1).every(m => !m.lod2), 'a house of an old town gets a pitched roof as an estimate; not one outside it, a new one, a ruin, a garage, nor one whose roof the map gives');
  ok(FO.apply(list, { old, hips: false }).list.every(m => !m.lod2) && !FO.apply(list, { old, roofs: false }).n.old, 'where pitched roofs are unusual, or roofs are off, it stays flat');
  const wall = (...p) => p, town = { town: [wall([-100, -100], [100, -100], [100, 100]), wall([100, 100], [-100, 100])] }, T = LD.oldTown(town); ok(T([50, 0]) && !T([300, 0]) && !LD.oldTown({ town: [wall([-100, -100], [100, -100])] })([0, 0]) && LD.oldTown({ olds: [box(0, 0, 50, 50)] })([10, 10]) && !LD.oldTown({ olds: [box(0, 0, 50, 50)], sites: [{ outer: box(0, 0, 20, 20), castle: false }] })([10, 10]), 'an old town: walls on three sides, or its grounds in the map, but not a site in ruins');

  const S = ctx.window.ATStructures, L = [[0, 0], [40, 0], [40, 15], [20, 15], [20, 35], [0, 35]], R = FO.hipped(L, 12).tris, notch = [[-50, -50], [10, -50], [10, 5], [60, 5], [60, 50], [-50, 50]], sq = S.trim(R, L, box(-10, -10, 10, 10)), nt = S.trim(R, L, notch), rest = S.trim(R, L, [[10, -50], [60, -50], [60, 5], [10, 5]]);
  const seats = [t.tris, a1.tris, a2.tris], cuts = [-31, -12.5, 0, 7.3, 22].flatMap(v => [box(v, -99, 99, 99), box(-99, -99, 99, v), box(v, v, v + 25, v + 25)]), part = seats.flatMap((T, i) => cuts.map(e => S.trim(T, i ? oval(1) : half, e))); ok(part.every(q => q && (!q.length || F.closedSolid(q))) && part.filter(q => q.length).length > 35, `rows of seats stay closed wherever the edge cuts them (${part.filter(q => q && q.length && F.closedSolid(q)).length} of ${part.length} cuts have a part inside)`);
  ok(F.closedSolid(sq) && F.closedSolid(nt) && sq.flat().every(p => p[0] <= 10 + 1e-6 && p[1] <= 10 + 1e-6) && near(vol(nt) + vol(rest), vol(R), 0.5) && !S.trim(R, L, box(100, 100, 120, 120)).length && near(vol(S.trim(R, L, box(-99, -99, 99, 99))), vol(R), 1e-6), 'a shape cut by the edge stays closed, also where the edge turns inwards, and the two sides add up to the whole');
}

