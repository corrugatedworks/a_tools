// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the estimated shapes of historic buildings: a church, a caravanserai, a palace and a monument
// that the map gives only as an outline or a point; the choices on their card (tower, dome, plain), Undo, the height, the
// project file, the link, the 3D files, the report. The list is in browser.js.
const { LL, box, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, osm } = await place(browser), way = (id, tags, geometry) => osm.elements.push({ type: 'way', id, tags, geometry });
  const C = LL([0, 0]); osm.elements = osm.elements.filter(e => !(e.tags && e.tags.building) || [e, ...(e.members || [])].every(m => (m.geometry || []).every(g => Math.hypot((g.lat - C.lat) * 111000, (g.lon - C.lon) * 84000) > 150)));   // the blocks with a courtyard too: a monument inside a house is left out
  way(870001, { building: 'church', name: 'Saint George' }, box(-70, -9, -30, 9)); way(870002, { building: 'caravanserai', name: 'Test Han' }, box(10, -20, 60, 20)); way(870003, { building: 'palace', name: 'Test Palace' }, box(-60, 40, -10, 75));
  osm.elements.push({ type: 'node', id: 870004, lat: LL([0, -60]).lat, lon: LL([0, -60]).lon, tags: { historic: 'monument', name: 'Test Rider', artwork_type: 'statue', statue: 'equestrian' } });
  // A slender tower drawn by its parts, with no name of its own, wall to wall with a larger building that has one (New York).
  way(870010, { building: 'yes', name: 'Test Hall', height: '67' }, box(70, 40, 110, 80)); way(870011, { building: 'apartments', height: '300', 'building:levels': '84', alt_name: 'Test Tower', wikidata: 'Q99999998' }, box(110, 50, 130, 70));
  way(870012, { 'building:part': 'yes', height: '30', 'building:levels': '1' }, box(110, 50, 130, 63)); way(870013, { 'building:part': 'yes', height: '300' }, box(110, 63, 130, 70));
  const p = await open(), wait = ms => p.waitForTimeout(ms); await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await wait(200); await built(p);
  const see = (q = p) => q.evaluate(() => {
    const of = n => TM.M.buildings.filter(b => (b.tags || {}).name === n), one = l => ({ gid: l[0] && l[0].gid, roles: l.map(b => b.role || '').sort().join(), top: l.length ? +Math.max(...l.map(b => b.z1 - b.zm)).toFixed(1) : 0, closed: l.every(b => !b.lod2 || ATFabric.closedSolid(b.lod2.tris)), holes: l.reduce((a, b) => a + b.holes.length, 0), grp: new Set(l.map(b => b.grp)).size });
    return { church: one(of('Saint George')), han: one(of('Test Han')), palace: one(of('Test Palace')), rider: TM.M.buildings.filter(b => b.figure === 'rider').length, n: TM.M.buildings.length, groups: TM.M.groups.every(g => g.every(k => TM.M.buildings[k])) && TM.M.groups.flat().length === TM.M.buildings.length, card: document.getElementById('vInfo').hidden ? '' : document.getElementById('vInfo').innerText };
  });
  const a = await see(); ok(a.church.roles === 'nave' && a.church.closed && a.han.holes === 1 && a.palace.roles === '' && a.rider === 1 && a.groups && !errs.length, `Site Model shapes: the church has a nave and a roof (${a.church.top} m), the caravanserai a courtyard, the palace of Istanbul stays flat, the monument is a rider ${errs.join(' ')}`);

  const nb = await p.evaluate(() => { const at = (x, y) => TM.M.buildings.find(b => ATTerrain.inside([x, y], b.outer)), low = at(120, 55), high = at(120, 67), hall = at(90, 60), text = (x, y) => { const d = document.createElement('div'); d.innerHTML = TM.infoAt({ x, y }); return d; }, t = text(120, 55), h = text(90, 60);
    return { one: low.grp === high.grp && low.grp.pieces.length === 2, apart: low.grp !== hall.grp, tower: t.textContent, hall: h.textContent, dome: !!(t.querySelector('#bfDome') || h.querySelector('#bfDome')) }; });
  ok(nb.one && nb.apart && !/Test Hall/.test(nb.tower) && /300 m high/.test(nb.tower) && /84 floors/.test(nb.tower) && /Test Hall/.test(nb.hall) && !nb.dome, `Site Model: a tower of two parts is not one with the hall it touches: not its name, its own 300 m and 84 floors, and neither is offered a dome ${JSON.stringify(nb)}`);

  // The card, opened with a click on the building.
  await p.evaluate(() => { TM.job('explore'); TM.setView('plan'); }); await wait(1200);
  const click = async ([x, y]) => { const s = await p.evaluate(([x, y]) => { const v = TM.camera.position.clone().set(x, y, ATTerrain.at(TM.M.T, x, y) - TM.M.zRef + 9).project(TM.camera), r = TM.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y]); await p.mouse.click(...s); await p.waitForSelector('#vInfo.edit:not([hidden])', { timeout: 5000 }).catch(() => {}); };
  await click([-50, 0]); const c0 = await see(); await p.selectOption('#bfTower', 'b'); const c1 = await see(); await p.selectOption('#bfDome', 'm'); const c2 = await see(); await p.fill('#bfWide', '9'); await p.press('#bfWide', 'Enter'); const c3 = await see();
  const wide = await p.evaluate(() => { const d = TM.M.buildings.find(b => b.role === 'dome').outer.map(q => q[0]); return Math.max(...d) - Math.min(...d); });
  ok(/The nave and the roof are an estimate/.test(c0.card) && c1.church.roles === 'nave,tower,tower' && c1.church.top > 1.4 * a.church.top && /You added the towers/.test(c1.card) && c2.church.roles === 'dome,nave,tower,tower' && c3.church.grp === 1 && c3.church.closed && Math.abs(wide - 9) < 0.2 && c3.groups && !errs.length, `Site Model shapes: the card says what is an estimate; two towers and a dome of ${wide.toFixed(1)} m chosen by hand stand on the church ${errs.join(' ')}`);
  await p.fill('#beM', '20'); await p.press('#beM', 'Enter'); const h = await see(), nave = await p.evaluate(() => { const b = TM.M.buildings.find(q => q.role === 'nave'); return b.z1 - b.zm; }); ok(Math.abs(nave - 20) < 0.05 && h.church.top > 28 && /You changed this height/.test(h.card) && Object.values(await p.evaluate(() => TM.edits)).join() === '20', `Site Model shapes: a new height is that of the roof (${nave.toFixed(1)} m); the towers grow with it (${h.church.top} m)`);

  // The project file and the link keep the choice; the files have one building with one outline.
  const out = await p.evaluate(() => { const g = JSON.parse(TM.geoJson()).features.filter(f => f.properties.layer === 'building' && f.properties.name === 'Saint George'), X = TM.exportScene().meshes.filter(m => /Saint George/.test(m.name)); return { json: JSON.parse(TM.projectJson()).forms, hash: TM.linkHash(), g: g.map(f => f.properties.height), pts: g[0] && g[0].geometry.coordinates[0].length, mesh: X.length, report: document.body.textContent.match(/The map gives only the outline of some historic[^.]*\./) }; });
  const code = out.json && out.json[a.church.gid], q = await open('#' + out.hash.replace(/^#/, '')); await built(q); const l = await see(q); ok(code === 'bm9' && out.hash.includes(`bf=${a.church.gid}-bm9`) && l.church.roles === h.church.roles && Math.abs(l.church.top - h.church.top) < 0.2 && !errs.length, `Site Model shapes: the project file and the link keep them (bf=…-${code}); opened again the church is the same ${errs.join(' ')}`); await q.close();
  ok(out.g.length === 1 && out.g[0] >= 19 && out.pts === 5 && out.mesh === 1, `Site Model shapes: in the GeoJSON the church is one outline of ${out.g.join()} m, in the 3D files one object`);
  ok(out.report && /1 church with/.test(out.report[0]) && /1 inn or school/.test(out.report[0]) && !/large historic building/.test(out.report[0]), `Site Model shapes: the report counts them: ${out.report && out.report[0]}`);

  // The laser: the parts side by side, one number with letters.
  const cut = await p.evaluate(() => { const l = TM.laserBlocks().filter(x => (x.b.tags || {}).name === 'Saint George'), a = r => Math.abs(ATTerrain.signedArea(r)); return { no: l.map(x => String(x.no)), sum: l.reduce((s, x) => s + a(x.ring), 0), h: l.map(x => +x.h.toFixed(1)), same: TM.laserBlocks().filter(x => (x.b.tags || {}).name === 'Saint George').every((x, i) => x.b === l[i].b) }; });
  ok(cut.no.length > 2 && new Set(cut.no.map(n => parseInt(n, 10))).size === 1 && Math.abs(cut.sum - 720) < 25 && cut.same, `Site Model shapes: for the laser the church is ${cut.no.join(', ')}, side by side on ${cut.sum.toFixed(0)} m² (${cut.h.join(', ')} m)`);

  // The courtyard of the caravanserai is open in the laser files, in every layer, and in the block to print.
  const yard = await p.evaluate(async () => {
    const l = TM.laserBlocks().find(x => (x.b.tags || {}).name === 'Test Han'), area = r => Math.abs(ATTerrain.signedArea(r)), mk = document.getElementById('lMake'), was = mk.value, sheets = [];
    mk.value = 'layers'; for (const g of [TM.blockSheets()]) { await g.ready(() => {}); sheets.push(...g.sheets); }
    const pcs = sheets.flatMap(s => s.items.flatMap(it => it.p.parts ? it.p.parts.map(q => q.p) : [it.p])).filter(q => q.label === String(l.no)); mk.value = was;
    return { holes: l.holes.length, open: l.holes.reduce((a, r) => a + area(r), 0), map: l.b.holes.reduce((a, r) => a + area(r), 0), layers: l.layers, pcs: pcs.length, cut: pcs.filter(q => q.holes.length === 1 && area(q.holes[0]) > 100).length, num: pcs.every(q => q.nums.every(t => !ATTerrain.inside(t.at, q.holes[0]))) };
  });
  ok(yard.holes === 1 && Math.abs(yard.open - yard.map) < 0.03 * yard.map && yard.pcs === yard.layers && yard.cut === yard.pcs && yard.num, `Site Model shapes: the laser cuts the courtyard out of all ${yard.pcs} layers of the caravanserai (${yard.open.toFixed(0)} m²), with the number on a wing`);

  // Plain again, Undo; the caravanserai without its courtyard; a dome on the palace; the 3D print closes.
  await p.selectOption('#bfShape', 'x'); const x = await see(); await p.keyboard.press('Escape'); await p.evaluate(() => TM.undo()); const u = await see(); ok(x.church.roles === ',dome' && !/nave and the roof/.test(x.card) && u.church.roles === h.church.roles, 'Site Model shapes: the plain block of the map by choice (the dome stays on it), and Undo brings the church back');
  await click([20, 15]); await p.selectOption('#bfShape', 'x'); const y = await see(); await p.keyboard.press('Escape'); await click([-35, 57]); const flat = await see(); await p.selectOption('#bfShape', 'h'); const hip = await see(); await p.selectOption('#bfDome', 'f'); const d = await see(); await p.keyboard.press('Escape');
  const stl = await p.evaluate(async () => { await TM.joinReady; const s = TM.printStl(1000); return s && (s.byteLength || s.length); }); ok(y.han.holes === 0 && /so it is drawn flat/.test(flat.card) && hip.palace.roles === 'roof' && hip.palace.closed && /hipped roof is an estimate/.test(hip.card) && d.palace.roles === 'dome,roof' && d.palace.grp === 1 && d.groups && stl > 1000 && !errs.length, `Site Model shapes: the courtyard taken off, a hipped roof chosen by hand and a dome at the entrance of the palace, and the 3D print is made ${errs.join(' ')}`);
  await ctx.close();
};
