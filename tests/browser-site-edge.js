// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, buildings with a shape of their own that the edge of the model cuts (the square, and an area drawn
// with a corner that turns inwards); an antique theatre, a stadium known by its use with the pitch in its outline, houses of an
// old town, the ruin of a castle: the model, the card, the files, the laser, the print, the report. The list is in browser.js.
const { LL, box, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, osm } = await place(browser), way = (id, tags, geometry) => osm.elements.push({ type: 'way', id, tags, geometry });
  osm.elements = osm.elements.filter(e => !(e.tags && (e.tags.building || e.tags.highway || e.tags.railway)));
  way(890001, { building: 'church', name: 'Edge Church' }, box(215, -9, 275, 11)); way(890002, { building: 'church', name: 'Corner Church' }, box(-30, 60, 30, 80));
  const arc = Array.from({ length: 17 }, (_, i) => { const a = Math.PI + Math.PI * i / 16; return [-130 + 45 * Math.cos(a), -130 + 45 * Math.sin(a)]; });
  way(890003, { building: 'yes', amenity: 'theatre', 'theatre:type': 'amphi', name: 'Old Theatre' }, [...arc, [-85, -115], [-175, -115], arc[0]].map(LL));
  way(890004, { building: 'yes', leisure: 'stadium', name: 'Use Stadium' }, box(40, -210, 200, -90)); way(890005, { leisure: 'pitch', sport: 'soccer' }, box(75, -182, 165, -118));
  way(890006, { historic: 'city', name: 'Old Quarter' }, box(-230, 100, -120, 200)); way(890007, { building: 'yes', name: 'Old House', height: '9' }, box(-210, 130, -190, 142)); way(890008, { building: 'yes', name: 'New House', height: '9' }, box(-90, 150, -70, 162));
  way(890009, { building: 'yes', ruins: 'yes', height: '8', name: 'Old Keep' }, box(100, 150, 118, 164));
  const p = await open(); const build = async a => { await p.evaluate(a => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }, a); await p.waitForTimeout(200); await built(p); };
  await build();
  const see = () => p.evaluate(() => {
    const M = TM.M, of = n => M.buildings.filter(b => (b.tags || {}).name === n), out = b => [...b.outer, ...(b.lod2 ? b.lod2.tris.flat() : [])].some(q => Math.abs(q[0]) > M.half + 1e-3 || Math.abs(q[1]) > M.half + 1e-3);
    const one = n => { const l = of(n); return { kind: l[0] && l[0].form ? l[0].form.kind : '', shape: l.filter(b => b.lod2).length, n: l.length, holes: l.reduce((s, b) => s + b.holes.length, 0), roof: !!(l[0] && l[0].roof && l[0].roof.guessed) }; };
    return { edge: one('Edge Church'), touch: of('Edge Church').some(b => b.lod2 && b.lod2.tris.flat().some(q => Math.abs(q[0] - M.half) < 1e-4)), theatre: one('Old Theatre'), stadium: one('Use Stadium'), old: one('Old House'), fresh: one('New House'), ruin: one('Old Keep'), out: M.buildings.filter(b => !b.bridge && out(b)).length, shut: M.buildings.every(b => !b.lod2 || ATFabric.closedSolid(b.lod2.tris)) };
  });
  const a = await see();
  ok(a.edge.kind === 'church' && a.edge.shape > 0 && a.touch && a.out === 0 && a.shut && !errs.length, `Site Model edge: a church cut by the edge keeps its nave and its roof up to the edge, closed, and nothing stands out of the square ${JSON.stringify(a.edge)} ${errs.join(' ')}`);
  ok(a.theatre.kind === 'theatre' && a.theatre.shape === 1 && a.stadium.holes === 1, `Site Model edge: an antique theatre has rows of seats, a stadium known by its use has the pitch of the map open ${JSON.stringify([a.theatre, a.stadium])}`);
  ok(a.old.kind === 'old' && !a.fresh.kind && a.ruin.holes === 1 && !a.ruin.shape, `Site Model edge: a house in an old town is known as one and another is not, a ruin with a height is open inside, without a roof ${JSON.stringify([a.old, a.fresh, a.ruin])}`);

  // The cards.
  const card = (x, y) => p.evaluate(([x, y]) => { const d = document.createElement('div'); d.innerHTML = TM.infoAt({ x, y }); return { text: d.textContent, shape: [...d.querySelectorAll('#bfShape option')].map(o => o.textContent).join(), open: !!d.querySelector('#bfOpen') }; }, [x, y]);
  const ct = await card(-130, -165), cs = await card(50, -150), ch = await card(-200, 136), cr = await card(100.3, 157);
  ok(/estimate/.test(ct.text) && ct.open && /Over the stands/.test(cs.shape) && /pitch/.test(cs.text) && /Pitched roof, estimated/.test(ch.shape) && /ruin/.test(cr.text) && !cr.shape, `Site Model edge: the cards say what is an estimate, offer the open side of the theatre, a roof over the stands and one for the old house, none for the ruin ${JSON.stringify([ct, cs, ch, cr].map(c => c.shape))}`);

  // The files, the laser and the print have nothing outside either.
  const f = await p.evaluate(async () => {
    const H = TM.M.half + 0.01, X = TM.exportScene(); let far = 0; X.meshes.filter(m => /Church|Theatre|Stadium|House|Keep/.test(m.name)).forEach(m => { for (let i = 0; i < m.pos.length; i += 3) far = Math.max(far, Math.abs(m.pos[i]), Math.abs(m.pos[i + 1])); });
    const l = TM.laserBlocks(), on = n => l.filter(x => x.name === n), laser = Math.max(...l.flatMap(x => x.ring.flat().map(Math.abs))); await TM.joinReady; const s = TM.printStl(1000);
    const c = TM.M.site, gj = JSON.parse(TM.geoJson()).features.filter(q => q.properties.name === 'Edge Church').flatMap(q => q.geometry.coordinates[0].map(z => (z[0] - c.lng) * 111320 * Math.cos(c.lat * Math.PI / 180)));
    return { far: far <= H, laser: laser <= H, church: on('Edge Church').length, theatre: on('Old Theatre').length, stl: (s && (s.byteLength || s.length)) || 0, gj: gj.length > 3 && Math.max(...gj) < H + 1 };
  });
  ok(f.far && f.laser && f.church > 0 && f.theatre > 1 && f.stl > 1000 && f.gj && !errs.length, `Site Model edge: the 3D files, the laser, the print and the GeoJSON end at the edge, and the theatre is cut as rings ${JSON.stringify(f)} ${errs.join(' ')}`);

  // A shape that is chosen on the card of a cut building is made from the whole outline and cut again.
  const h = await p.evaluate(() => { const g = TM.M.buildings.find(b => (b.tags || {}).name === 'Edge Church').gid; return { hash: TM.linkHash(), g }; });
  const q = await open('#' + h.hash.replace(/^#/, '').replace(/&bf=[^&]*/, '') + `&bf=${h.g}-a`); await built(q);
  const t = await q.evaluate(() => { const M = TM.M, l = M.buildings.filter(b => (b.tags || {}).name === 'Edge Church'); return { n: l.length, code: l[0] && l[0].form.code, in: l.every(b => [...b.outer, ...(b.lod2 ? b.lod2.tris.flat() : [])].every(z => Math.abs(z[0]) <= M.half + 1e-3)), shut: l.every(b => !b.lod2 || ATFabric.closedSolid(b.lod2.tris)) }; });
  ok(t.n && t.code === 'a' && t.in && t.shut && !errs.length, `Site Model edge: a tower chosen for the cut church keeps it inside ${JSON.stringify(t)} ${errs.join(' ')}`);

  // An area with a corner that turns inwards, in the middle of a church.
  const k = await open('#' + h.hash.replace(/^#/, '').replace(/&area=[^&]*/, '')); await built(k); await k.evaluate(ring => { TM.setArea({ t: 'poly', p: ring }); document.querySelector('#detail [data-v="201"]').click(); document.getElementById('build').click(); }, [[-200, -50], [200, -50], [200, 70], [0, 70], [0, 200], [-200, 200]]); await k.waitForTimeout(200); await built(k);
  const r = await k.evaluate(() => { const M = TM.M, l = M.buildings.filter(b => (b.tags || {}).name === 'Corner Church'), z = l.flatMap(b => (b.lod2 ? b.lod2.tris : [])); return { area: !!M.area, n: l.length, shape: z.length, shut: l.every(b => !b.lod2 || ATFabric.closedSolid(b.lod2.tris)), notch: z.every(t => { const x = (t[0][0] + t[1][0] + t[2][0]) / 3, y = (t[0][1] + t[1][1] + t[2][1]) / 3, c = TM.cut; return ATTerrain.inside([x, y], c) || c.some((a, i) => { const b = c[(i + 1) % c.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / L < 0.05; }); }) }; });
  ok(r.area && r.n && r.shape && r.shut && r.notch && !errs.length, `Site Model edge: in a drawn area with a corner that turns inwards the church keeps its shape and leaves the corner free ${JSON.stringify(r)} ${errs.join(' ')}`);
  await ctx.close();
};
