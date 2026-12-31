// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: how a DXF opens, laser files, sheets and boundary files. The list of parts is in unit.js.
const { GIS, IM, LZ, near, ok, TR, U } = require('./unit-shared.js');
const { T1 } = require('./unit-terrain.js');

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
  // Landmarks: their pieces lie together in a rectangle with a name, on layers of their own; ordinary cuts stay on CUT.
  { const lm = { ...piece, kind: 'MOSQUES', label: '5' }, d = LZ.dxf([{ items: [{ p: piece, dx: 5, dy: 5 }, { p: lm, dx: 50, dy: 5 }], notes: [{ x: 48, y: 3, w: 45, h: 40, text: 'Mosque' }] }], 100, 60), on = n => (d.match(new RegExp(`\\nPOLYLINE\\n8\\n${n}\\n`, 'g')) || []).length;
    ok(on('CUT') === 2 && on('CUT_MOSQUES') === 2 && on('SCORE_MOSQUES') === on('SCORE') && on(LZ.NOTES_LAYER) > 5 && new RegExp(`2\\n${LZ.NOTES_LAYER}\\n70\\n0\\n62\\n255`).test(d) && LZ.canWrite('Fatih Camii') && !LZ.canWrite('小寨天坑'), `laser DXF: ${on('CUT_MOSQUES')} cuts on CUT_MOSQUES, ${on(LZ.NOTES_LAYER)} lines on the white layer ${LZ.NOTES_LAYER}`); }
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
  // The bed of a 3D printer: pieces far apart on the model come side by side on the smallest bed that holds them, turned
  // straight, whole, on the bed and at least 2 mm apart; more than one bed can hold go on several, a larger one on its own.
  { const rot = (r, a) => r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]), at = (r, x, y) => r.map(q => [q[0] + x, q[1] + y]), rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
    const wall = [[0, 0], [90, 0], [90, 60], [88, 60], [88, 2], [0, 2]], P = [wall, ...Array.from({ length: 40 }, (_, i) => rect(5 + i % 7, 4 + i % 5))].map((r, i) => ({ outer: at(rot(r, i * 0.37), 40 * (i % 9), 60 * (i % 7)), holes: [], id: i }));
    const lay = (p, it) => rot(p.outer, it.a).map(q => [q[0] + it.dx, q[1] + it.dy]), far = (a, b) => { let m = Infinity; for (const [A, B] of [[a, b], [b, a]]) A.forEach(q => B.forEach((s, i) => { const e = B[(i + 1) % B.length], dx = e[0] - s[0], dy = e[1] - s[1], t = Math.max(0, Math.min(1, ((q[0] - s[0]) * dx + (q[1] - s[1]) * dy) / (dx * dx + dy * dy))); m = Math.min(m, Math.hypot(q[0] - s[0] - t * dx, q[1] - s[1] - t * dy)); })); return m; };
    const look = B => { let gap = Infinity, on = true; B.forEach(b => { const R = b.items.map(it => lay(it.p, it)); on = on && R.every(r => r.every(q => q[0] > 1 && q[1] > 1 && q[0] < b.W - 1 && q[1] < b.H - 1)); R.forEach((r, i) => R.slice(i + 1).forEach(s => { gap = Math.min(gap, far(r, s)); })); }); return { gap, on, n: new Set(B.flatMap(b => b.items.map(it => it.p))).size }; };
    const one = LZ.beds(P), o = look(one), many = LZ.beds([...P, ...Array.from({ length: 30 }, () => ({ outer: rect(80, 50), holes: [] }))]), m = look(many), big = LZ.beds([{ outer: rect(300, 20), holes: [] }, ...P.slice(0, 5)]), g = look(big);
    ok(one.length === 1 && one[0].W <= 100 && o.on && o.gap >= 2 && o.n === 41 && many.length === 3 && many[0].W === 256 && m.on && m.gap >= 2 && m.n === 71 && big.length === 2 && big.filter(b => b.over).length === 1 && g.on && g.n === 6 && !LZ.beds([]).length,
      `the bed of a 3D printer: 41 pieces from 360 x 420 mm on one bed of ${one[0].W} mm, ${o.gap.toFixed(1)} mm apart; 71 on ${many.length} of ${many[0].W} mm, ${m.gap.toFixed(1)} mm apart; one of 300 mm on a bed of its own`); }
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

module.exports = { dxfOpening, laserChecks };

// Courtyards of the buildings: cut where the wings stay wide enough, trimmed or left out where they do not.
{
  const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], cw = r => r.slice().reverse(), A = r => { let s = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s / 2; }, out = sq(0, 0, 40, 30), y = (h, gap = 3, min = 2) => LZ.courtyards(out, h.map(cw), gap, min), X = r => [Math.min(...r.map(q => q[0])), Math.max(...r.map(q => q[0]))];
  const a = y([sq(10, 10, 30, 20)]), b = y([sq(1, 10, 21, 20)]), c = y([sq(10, 10, 30, 20)], 12), d = y([sq(10, 10, 11, 20)]), e = y([sq(5, 8, 19, 22), sq(20, 8, 34, 22)]);
  ok(a.length === 1 && near(A(a[0]), -200, 0.5) && b.length === 1 && near(X(b[0])[0], 3, 0.05) && !c.length && !d.length && e.length === 2 && near(Math.max(X(e[0])[0], X(e[1])[0]) - Math.min(X(e[0])[1], X(e[1])[1]), 3, 0.05), `laser: a courtyard is cut whole, gives way to a wing of 3 mm (starts at ${X(b[0])[0].toFixed(1)}) and to another courtyard, and is left solid when too little stays`);
}
