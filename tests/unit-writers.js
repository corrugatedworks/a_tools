// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: cover classes, GeoTIFF, .dxf, packing of laser sheets, .glb, .dae, .3mf, .ifc, Overture tiles, drawing sheets, parcels. The list of parts is in unit.js.
const { ctx, EX, fs, GIS, LD, LZ, M, near, ok, OV, path, PM, root, TR, vm } = require('./unit-shared.js');
const { dxfOpening } = require('./unit-laser.js');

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
  // Clipper with the quicker lists (quicken in laser.js) against a copy as it is published: random shapes with many points
  // at the same height, flat edges and shared corners, some with open lines, trees and offsets. Every number is the same.
  {
    const one = [{ outer: [[0, 0], [9, 0], [9, 9]], holes: [] }]; LZ.intersect(one, one);   // the first use changes the library
    const id = require.resolve('clipper-lib'); delete require.cache[id]; const slow = require('clipper-lib'), fast = ctx.ClipperLib; let seed = 7, same = 0, threw = 0, n = 0;
    const rnd = m => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * m); };
    const shape = (R, k) => { const x = rnd(R), y = rnd(R); return rnd(3) ? Array.from({ length: k }, () => ({ X: x + rnd(R / 2), Y: y + rnd(R / 2) })) : [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => ({ X: x + u * (2 + Math.round(R / 5)), Y: y + v * (2 + Math.round(R / 7)) })); };
    const run = (C, o) => { try {
      if (o.kind === 3) { const co = new C.ClipperOffset(2, 0.25), out = []; co.AddPaths(o.a, o.join, C.EndType.etClosedPolygon); co.Execute(out, o.d); return JSON.stringify(out); }
      const c = new C.Clipper(o.simple ? C.Clipper.ioStrictlySimple : 0); c.AddPaths(o.a, 0, o.kind !== 2); c.AddPaths(o.b, 1, true);
      if (!o.kind) { const out = []; c.Execute(o.op, out, o.f, o.g); return JSON.stringify(out); }
      const t = new C.PolyTree(), walk = q => q.Childs().map(h => [h.Contour(), h.IsHole(), walk(h)]); c.Execute(o.op, t, o.f, o.g); return JSON.stringify(walk(t));
    } catch (e) { return 'threw'; } };
    for (let i = 0; i < 4000; i++) {
      const R = [12, 60, 1000, 200000][i % 4], many = () => Array.from({ length: 1 + rnd(6) }, () => shape(R, 3 + rnd(9))), o = { kind: rnd(4), a: many(), b: many(), op: rnd(4), f: rnd(2), g: rnd(2), simple: !rnd(6), join: rnd(3), d: (rnd(2) ? 1 : -1) * R / 20 };
      const u = run(slow, o); if (u === 'threw') { threw++; continue; } n++; if (u === run(fast, o)) same++;
    }
    ok(fast.quick && !slow.quick && n > 3500 && same === n, `Clipper with quicker lists: ${same} of ${n} random cases give the same numbers as the published library (it stops with an error in ${threw} more)`);
  }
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
    // A 3D printed piece has a flat foot: it stands on the highest plate that lies under all of it, and the plates above are
    // cut away under it, so one can fall in two; a courtyard keeps its board, a crumb goes, a street puts it one plate lower.
    { const reg = (...r) => ({ outer: r[0], holes: r.slice(1) }), A = l => l.reduce((a, g) => a + Math.abs(LZ.ringArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(LZ.ringArea(h)), 0), 0), up1 = [reg(sq(-40, -100, 140, 200))], up2 = [reg(sq(20, -100, 80, 200))], B = [base, up1, up2], go = (R, o = {}) => LZ.slotPlates({ board: B, prints: [R], gap: 3, fit: 0.1, half: 100, ...o }), over = (s, R) => s.board.map((b, k) => A(LZ.intersect(b, R)) / A(R));
      const wall = [reg(sq(-60, 0, 160, 2))], w = go(wall), flat = [reg(sq(40, 0, 20, 10))], f = go(flat), sunk = go(flat, { sink: true }), yard = [reg(sq(-60, -40, 120, 60), sq(-50, -30, 100, 40).reverse())], y = go(yard), side = go([reg(sq(-60, 97, 160, 2))]), road = LZ.slotPlates({ board: [base, up1, [reg(sq(20, -100, 80, 105)), reg(sq(20, 12, 80, 88))]], prints: [flat], gap: 3, fit: 0.1, half: 100 });
      ok(w.seat[0] === 0 && over(w, wall).map(v => v.toFixed(2)).join() === '1.00,0.00,0.00' && w.board.map(b => b.length).join() === '1,2,2' && Math.abs(A(up1) - A(w.board[1]) - 140 * 2.2) < 1 && f.seat[0] === 2 && f.board[2] === up2 && sunk.seat[0] === 1 && over(sunk, flat)[2] < 0.001 && y.seat[0] === 0 && y.board.map(b => b.length).join() === '1,2,2' && side.board[1].length === 1 && road.seat[0] === 1 && over(road, flat)[1] > 0.99,
        `laser: a 3D printed piece goes down to the plate under all of it (seats ${[w, f, sunk, y, road].map(s => s.seat[0])}); a wall parts the plates above it (${w.board.map(b => b.length)} pieces), a courtyard stays, a strip at the edge goes (${side.board[1].length})`); }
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
// Rhino: the file is of archive version 7 (Rhino 7 and newer open it), and layers, blocks, NURBS and the location come back.
// The writer runs as in the worker, with the library and its .wasm from node_modules instead of the network.
const rhinoChecks = (async () => {
  const dir = path.join(root, 'tests/node_modules/rhino3dm'), rhino3dm = require(dir), wasm = fs.readFileSync(path.join(dir, 'rhino3dm.wasm'));
  const c = { window: {}, console, Blob, URL: { createObjectURL: () => '' }, importScripts() {}, self: { rhino3dm }, fetch: async u => ({ ok: true, text: async () => '', arrayBuffer: async () => { if (!/\.wasm$/.test(u)) throw new Error(u); return wasm; } }) };
  vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(root, 'assets/lib/export3d.js'), 'utf8'), c);
  const n = 5, sq = [[0, 0], [10, 0], [10, 10], [0, 10]], XR = { ...X7, title: 'Test', site: { lat: 40.5, lng: 29.25 }, north: [0, 1], layers: [...X7.layers, ['Buildings', [230, 90, 40]]],
    meshes: [{ name: 'g', layer: 'Terrain', pos: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 1]), idx: new Uint32Array([0, 1, 2]) }],
    surfaces: [{ layer: 'Terrain', name: 'Ground', n, half: 20, step: 10, z: Float32Array.from({ length: n * n }, (_, i) => i % 7) }],
    extrusions: [{ layer: 'Buildings', name: 'Han', outer: sq, holes: [[[3, 3], [3, 6], [6, 6], [6, 3]]], z0: 2, z1: 14 }],
    lines: [{ layer: 'Terrain', pts: [[0, 0, 0], [5, 5, 1], [9, 2, 1]], name: 'c' }], points: [{ layer: 'Terrain', p: [1, 1, 1], name: 'p' }] };
  const bytes = await c.window.ATExport.write3dm(XR), head = Buffer.from(bytes.slice(0, 32)).toString('latin1'), rh = await rhino3dm(), doc = rh.File3dm.fromByteArray(new Uint8Array(bytes));
  ok(/^3D Geometry File Format +70$/.test(head) && doc.archiveVersion === 70, `Rhino .3dm: archive version 7 in the header and read back (${head.trim().split(/ +/).pop()}, ${doc.archiveVersion})`);
  const layers = Array.from({ length: doc.layers().count }, (_, i) => doc.layers().get(i)), kinds = {}, objs = doc.objects(); let ref = null, ext = null, srf = null, han = null;
  for (let i = 0; i < objs.count; i++) { const o = objs.get(i), g = o.geometry(), k = g.constructor.name; kinds[k] = (kinds[k] || 0) + 1; if (k === 'InstanceReference') ref = g; if (k === 'Extrusion') { ext = g; han = o.attributes(); } if (k === 'NurbsSurface') srf = g; }
  const trees = layers.find(l => l.fullPath === 'Vegetation::Trees'), bl = layers.find(l => l.name === 'Buildings'), bb = ext && ext.getBoundingBox();
  ok(layers.length === 4 && trees && trees.color.g === 140 && bl.color.r === 230 && han && han.name === 'Han' && layers[han.layerIndex].name === 'Buildings', `Rhino .3dm: layers, the sub-layer, colours and names come back (${layers.map(l => l.fullPath).join(', ')})`);
  const defs = doc.instanceDefinitions(), xf = ref && ref.xform;
  ok(defs.count === 1 && defs.get(0).name === 'TREE' && defs.get(0).getObjectIds().length === 1 && ref && ref.parentIdefId === defs.get(0).id && near(xf.m00, 2, 1e-9) && near(xf.m22, 8, 1e-9) && near(xf.m03, 1, 1e-9) && near(xf.m23, 3, 1e-9), 'Rhino .3dm: the tree block and its placed copy come back, with place and size');
  ok(srf && srf.degree(0) === 3 && srf.points().countU === n && ext && ext.profileCount === 2 && near(bb.min[2], 2, 1e-6) && near(bb.max[2], 14, 1e-6), `Rhino .3dm: the ground is a cubic NURBS surface, a building with a courtyard an extrusion (${JSON.stringify(kinds)})`);
  { // Courtyards: an L-shaped building with two of them, from every corner, both ways round, near 0, 0 and at UTM coordinates.
    const L = [[0, 0], [20, 0], [20, 20], [14, 20], [14, 10], [0, 10]], yards = [[[3, 3], [3, 6], [9, 6], [9, 3]], [[15, 12], [15, 18], [18, 18], [18, 12]]], all = [];
    const turn = (r, a) => r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]), low = r => [0, 1].map(k => Math.min(...r.map(q => q[k])));
    for (const a of [0, 0.6, 2.5]) for (const back of [0, 1]) L.forEach((_, i) => { const r = turn(L, a); if (back) r.reverse(); all.push({ layer: 'Buildings', name: 'L', outer: [...r.slice(i), ...r.slice(0, i)], holes: yards.map(h => turn(h, a)), z0: 2, z1: 14 }); });
    for (const [E, N] of [[0, 0], [668000, 4540000]]) {
      const d = rh.File3dm.fromByteArray(new Uint8Array(await c.window.ATExport.write3dm({ ...XR, P: (x, y, z) => [x + E, y + N, z], meshes: [], surfaces: [], lines: [], points: [], blocks: {}, inserts: [], extrusions: all }))); let good = 0;
      all.forEach((e, i) => { const g = d.objects().get(i).geometry(), b = g.getBoundingBox(), br = g.toBrep(false), at = (box, r) => low(r).every((v, k) => near(box.min[k], v + [E, N][k], 1e-4));
        if (g.profileCount === 3 && at(b, e.outer) && near(b.min[2], 2, 1e-6) && near(b.max[2], 14, 1e-6) && e.holes.every((h, k) => at(g.profile3d(k + 1, 0).getBoundingBox(), h)) && br && br.isValid && br.faces().count === 16) good++; });
      ok(good === all.length, `Rhino .3dm, NURBS: ${good} of ${all.length} buildings stand upright with both courtyards in their place (origin ${E}, ${N})`);
    }
  }
  { // Many block definitions: rhino3dm up to 8.17 broke its memory at the third one ("memory access out of bounds").
    const ball = { layer: 'Vegetation::Trees', pos: Float64Array.from({ length: 360 }, (_, i) => Math.sin(i)), idx: Uint32Array.from({ length: 120 }, (_, i) => i) }, N = 12; let said = '', back = 0;
    try { const d = rh.File3dm.fromByteArray(new Uint8Array(await c.window.ATExport.write3dm({ ...XR, blocks: Object.fromEntries(Array.from({ length: N }, (_, i) => ['B' + i, ball])), inserts: [] }))), t = d.instanceDefinitions();
      for (let i = 0; i < t.count; i++) { const o = d.objects().findId(t.get(i).getObjectIds()[0]); if (o && o.geometry().vertices().count === 120 && o.geometry().faces().count === 40) back++; } } catch (e) { said = e.message; }
    ok(back === N, `Rhino .3dm: ${back} of ${N} blocks come back whole ${said}`);
  }
  const ea = doc.settings().earthAnchorPoint;
  ok(near(ea.earthBasepointLatitude, 40.5, 1e-9) && near(ea.earthBasepointLongitude, 29.25, 1e-9) && doc.settings().modelUnitSystem.value === rh.UnitSystem.Meters.value, 'Rhino .3dm: the location of the model and the metres come back');
})();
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
  // OBJ: the lines are objects of their own, not a part of the last building.
  const oText = EX.writeObj(X).split(/^o /m).slice(1), lined = oText.filter(t => /^l /m.test(t));
  ok(X.lines.length > 0 && lined.length > 0 && lined.every(t => !/^f /m.test(t)), `OBJ: ${lined.length} objects hold the lines, none of them holds a surface`);
  const dae = EX.writeDae(X), gids = [...dae.matchAll(/<geometry id="(g\d+)"/g)].map(m => m[1]);
  ok(/<up_axis>Z_UP<\/up_axis>/.test(dae) && /<unit name="meter" meter="1"\/>/.test(dae) && gids.length === 4 && gids.every(id => dae.includes(`url="#${id}"`)) && /<lines material="m\d+" count="1">/.test(dae) && /449626\.300 E/.test(dae) && /Kadıköy/.test(dae),
    `COLLADA .dae: Z up in metres, ${gids.length} geometries each placed by a node, contours as lines, the UTM origin in the notes`);
  // 3MF: zip with the content types, the model in millimetres; each shell closed (every edge used twice, both ways).
  const z3 = await EX.write3mf([{ name: 'Ground', color: [205, 200, 188], shells: [M.walls([[[0, 0], [20, 0], [20, 20], [0, 20]]], 0, 5).concat(M.cap([[[0, 0], [20, 0], [20, 20], [0, 20]]], 5, true), M.cap([[[0, 0], [20, 0], [20, 20], [0, 20]]], 0, false))] },
    { name: 'Buildings', color: [235, 232, 225], shells: [bt, bt.map(t => t.map(p => [p[0] + 30, p[1], p[2]]))] }], { title: 't' }), u3 = Object.fromEntries((await GIS.unzip(z3)).map(f => [f.name, f.data])), mod = new TextDecoder().decode(u3['3D/3dmodel.model']);
  const objs = [...mod.matchAll(/<object id="(\d+)"[^>]*>(<mesh>.*?)<\/object>/gs)].map(m => { const tr = [...m[2].matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(t => t.slice(1).map(Number)), E = new Map(); tr.forEach(([a, b, c]) => [[a, b], [b, c], [c, a]].forEach(([p, q]) => E.set(p + '>' + q, (E.get(p + '>' + q) || 0) + 1))); return { tr: tr.length, closed: [...E.keys()].every(k => { const [p, q] = k.split('>'); return E.get(k) === 1 && E.get(q + '>' + p) === 1; }) }; });
  ok(u3['[Content_Types].xml'] && u3['_rels/.rels'] && /unit="millimeter"/.test(mod) && /displaycolor="#CDC8BCFF"/.test(mod) && objs.length === 2 && objs.every(o => o.closed && o.tr > 0) && (mod.match(/<item /g) || []).length === 1
    && /<object id="4" type="model" name="t"><components><component objectid="2"\/><component objectid="3"\/><\/components><\/object>\s*<\/resources>\s*<build><item objectid="4"\/><\/build>/.test(mod),
    `3MF: millimetres, two coloured bodies as the parts of one object, every shell closed with edges used once each way (${objs.map(o => o.tr + ' triangles').join(', ')})`);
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

module.exports = { packChecks, rhinoChecks, writerChecks };
