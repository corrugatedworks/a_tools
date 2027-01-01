// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: covered markets that the map draws only as a market area, and buildings with many small domes
// (assets/lib/fabric.js). The list of parts is in unit.js.
const { ctx, F, LD, ok, near } = require('./unit-shared.js');
const { ATForms: FO } = ctx.window;

const site = { lat: 41, lng: 29 }, [kx, ky] = ctx.window.ATUtm.mpd(site.lat), LL = ([x, y]) => ({ lat: site.lat + y / ky, lon: site.lng + x / kx });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], turn = (r, a) => r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
let id = 0; const way = (ring, tags) => ({ type: 'way', id: ++id, tags, geometry: [...ring, ring[0]].map(LL) });
const make = (els, o = {}) => { const ms = F.masses({ elements: els }, site, 1000, o); return ms.masses || ms; }, area = m => Math.abs(F.signedArea(m.outer)) - m.holes.reduce((s, h) => s + Math.abs(F.signedArea(h)), 0);

// Which market areas are buildings.
{
  const M = { amenity: 'marketplace' }, is = t => F.landmarkArea({ ...M, ...t });
  const roofed = [{ name: 'Kapalı Çarşı', layer: '1' }, { name: 'Covered Market' }, { name: 'Halle', covered: 'yes' }, { name: 'X', 'building:levels': '1' }, { name: 'Kessaria' }, { name: 'Mercado Cubierto' }, { name: 'تیمچه امیر' }], open = [{}, { name: 'Pazar Yeri' }, { name: 'Marché Bastille' }, { name: 'Viktualienmarkt' }, { name: 'X', covered: 'no', layer: '1' }, { name: 'Covered Market', level: '0', indoor: 'room' }, { name: 'Kapalı Çarşı', highway: 'pedestrian' }, { name: 'Kapalı Çarşı', building: 'yes' }];
  ok(roofed.every(t => is(t) === 'bazaar') && is({ name: 'İç Bedesten' }) === 'bedesten' && is({ name: 'Evliya Hanı' }) === 'han' && open.every(t => is(t) === null), 'markets: a market area is a building when the map or its name says it is covered, and stays an open square otherwise');
  ok(/"amenity"="marketplace"\]\[!"building"\]/.test(LD.query('0,0,1,1')), 'markets: the query asks for the market areas');
}

// A covered market with what stands in it, on even ground and on a slope.
{
  const els = () => [way(box(-130, -100, 130, 100), { amenity: 'marketplace', name: 'Kapalı Çarşı', layer: '1' }), way(box(-20, -16, 20, 16), { amenity: 'marketplace', name: 'İç Bedesten' }), way(box(60, 60, 72, 72), { building: 'mosque', religion: 'muslim' })];
  const ms = make(els()), b = ms.filter(m => m.historicArea === 'bazaar'), sum = b.reduce((s, m) => s + area(m), 0);
  ok(b.length === 1 && near(sum, 52000 - 1280 - 144, 30) && b[0].holes.length === 2 && near(b[0].height, 7, 0.01) && ms.length === 3, `markets: the covered market is one block 7 m high, open where a bedesten and a mosque stand in it (${Math.round(sum)} m²)`);
  const g = x => 0.08 * x, s = make(els(), { ground: g }).filter(m => m.historicArea === 'bazaar'), flat = s.reduce((v, m) => v + area(m), 0);
  ok(s.length > 20 && s.every(m => m.split === s[0].split) && new Set(s.map(m => m.gid)).size === s.length && near(flat, sum, 120) && s.every(m => m.outer.every(p => m.z1 - g(p[0]) > 3)), `markets: on a slope it steps down with the ground in ${s.length} pieces of one building, and none is buried`);
  const full = make([way(box(-50, -50, 50, 50), { amenity: 'marketplace', covered: 'yes' }), way(box(-48, -48, 48, 48), { building: 'retail' })]); ok(full.length === 1 && !full[0].historicArea, 'markets: an outline that its own building fills adds nothing');
}

// Many small domes, and who keeps one.
{
  const mosque = (ring, more = {}) => way(ring, { building: 'mosque', religion: 'muslim', amenity: 'place_of_worship', ...more }), item = (qid, more) => ({ id: qid, name: '', x: 9999, y: 9999, kinds: 'mosque', listed: true, height: null, floors: null, ...more }), ott = { style: 'Ottoman architecture' };
  const one = (ring, tags, w, a = 0) => { const m = make([mosque(turn(ring, a), { wikidata: w ? 'Q1' : undefined, ...tags })], { heritage: w ? [item('Q1', w)] : [] }); F.roofs(m); return m.find(q => !q.court); }, many = m => (m.roof && m.roof.many) || 0;
  const ulu = [0, 0.3, 1.2].map(a => one(box(-35.5, -30.5, 35.5, 30.5), {}, { ...ott, year: 1396 }, a)), q = ulu[0];
  ok(ulu.every(m => many(m) === 20 && F.closedSolid(m.lod2.tris)) && q.roof.guessed && !q.roof.counted && near(q.height, 17.5, 2) && q.lod2.tris.length < 2200, `domes: a wide Ottoman mosque of 1396 (61 × 71 m) has 20 domes on any angle, in a closed solid of ${q.lod2.tris.length} faces`);
  ok(many(one(box(-30, -25, 30, 25), {}, { ...ott, year: 1402 })) === 12 && many(one(box(-30, -25, 30, 25), { name: 'Ulu Cami' }, {})) === 12, 'domes: so has one of 1402, and a listed Ulu Cami whose year is not known');
  const counted = one(box(-30, -13, 30, 13), {}, { domes: 3 }); ok(many(counted) === 3 && counted.roof.counted && !many(one(box(-30, -13, 30, 13), {}, { domes: 7 })), 'domes: a number from Wikidata is used where that many bays fit, and only there');
  const nine = one(box(-24, -24, 24, 24), {}, { domes: 9 }); ok(many(nine) === 9 && nine.roof.counted, 'domes: nine domes that Wikidata counts are nine domes');
  const keep = [one(box(-37, -28, 37, 28), {}, { ...ott, year: 2017 }), one(box(-27, -21, 27, 21), {}, { ...ott, year: 1488 }), one(box(-27, -21, 27, 21), {}), one(box(-37, -28, 37, 28), { name: 'Ulu Cami' }, { year: 1990 }), one(box(-27, -21, 27, 21), { name: 'Ulu Cami' }, { year: 1179 }), one(box(-10, -10, 10, 10), {}, { ...ott, year: 1400 }), one([[-20, -19], [20, -19], [20, 5], [10, 5], [10, 19], [-10, 19], [-10, 5], [-20, 5]], {}, { ...ott, year: 1400 })];
  ok(keep.every(m => !many(m)) && keep[5].roof.kind === 'dome', 'domes: a new or a later wide mosque, one from long before, one of unknown age, a small one and one with a T plan get none of them');
  const bed = make([way(box(-24, -16.5, 24, 16.5), { amenity: 'marketplace', name: 'İç Bedesten' })]); F.roofs(bed); ok(many(bed[0]) === 20 && F.closedSolid(bed[0].lod2.tris), 'domes: a bedesten has them too');

  // By hand on the card: many domes where there are none, none where they are estimated.
  const plain = one(box(-37, -28, 37, 28), {}, { ...ott, year: 2017 }), o = FO.offers(plain), set = FO.build(plain, null, 'g'), auto = { ...q, roof: null, lod2: null }, oa = FO.offers(auto);
  ok(FO.CODE.test('g') && o.many && !o.auto && set.length === 1 && many(set[0]) > 9 && F.closedSolid(set[0].lod2.tris) && near(set[0].z1, plain.z1, 0.01) && oa.auto && oa.dome && FO.choice('g').dome === 'g' && FO.choice('m12').wide === 12, 'domes: the card offers many small domes for a wide mosque, at the same height');
  const off = { ...auto, form: { kind: null, raw: auto, code: 'x' } }; ok(!!FO.offers(off) && FO.choice('x').plain, 'domes: the ones that were estimated can be taken off and put back');
}
