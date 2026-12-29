// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, bridges, an aqueduct, a town gate, a water tower, the walls of an old site and a stadium with
// the roof chosen on its card: the model, the card, Undo, the link, the 3D files, the laser, the print, the report. The list
// is in browser.js.
const { LL, box, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, osm } = await place(browser), way = (id, tags, geometry) => osm.elements.push({ type: 'way', id, tags, geometry }), line = (...p) => p.map(LL);
  osm.elements = osm.elements.filter(e => !(e.geometry && e.tags && (e.tags.building || e.tags.highway || e.tags.railway)));
  way(880001, { highway: 'primary', bridge: 'yes', layer: '1', name: 'Test Bridge' }, line([-15, 150], [15, 150])); way(880002, { highway: 'primary' }, line([-220, 150], [-15, 150])); way(880003, { highway: 'primary' }, line([15, 150], [220, 150])); way(880004, { highway: 'secondary' }, line([0, 80], [0, 230]));
  way(880005, { historic: 'aqueduct', name: 'Test Kemer', height: '18' }, box(-200, -100, -80, -95)); way(880006, { building: 'yes', historic: 'city_gate', name: 'Test Gate', height: '12' }, box(150, -110, 162, -100)); way(880007, { highway: 'residential' }, line([156, -160], [156, -60]));
  way(880008, { historic: 'archaeological_site', name: 'Old Town' }, box(60, -60, 220, 60)); way(880009, { barrier: 'wall' }, line([80, -40], [140, -40], [140, 20])); way(880010, { barrier: 'wall' }, line([-200, 0], [-160, 0]));

  osm.elements.push({ type: 'relation', id: 880012, tags: { type: 'multipolygon', building: 'stadium', name: 'Test Stadium', height: '24' }, members: [{ type: 'way', ref: 1, role: 'outer', geometry: box(-130, -70, 40, 60) }, { type: 'way', ref: 2, role: 'inner', geometry: box(-95, -38, 5, 28) }] });
  osm.elements.push({ type: 'node', id: 880013, lat: LL([-180, 60]).lat, lon: LL([-180, 60]).lon, tags: { man_made: 'water_tower', name: 'Test Tower' } });
  const p = await open(), wait = ms => p.waitForTimeout(ms); await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await wait(200); await built(p);
  const a = await p.evaluate(() => {
    const B = TM.M.buildings, g = b => ATTerrain.at(TM.M.T, ...[0, 1].map(k => b.outer.reduce((s, q) => s + q[k], 0) / b.outer.length)), deck = B.filter(b => b.bridge);
    return { shut: B.every(b => !b.lod2 || ATFabric.closedSolid(b.lod2.tris)), up: deck.length ? Math.max(...deck.map(b => b.z1 - g(b))) : 0, ramps: B.filter(b => b.ramp).length, aq: B.filter(b => b.work === 'aqueduct').length, gate: B.filter(b => b.gate && b.lod2).length, site: B.filter(b => b.site).length, tower: B.filter(b => b.spire === 'water tower').length, stad: B.filter(b => (b.tags || {}).name === 'Test Stadium').map(b => !!b.lod2).join() };
  });
  ok(a.shut && a.up > 5 && a.ramps === 1 && a.aq > 5 && a.gate === 1 && a.site === 1 && a.tower === 1 && a.stad === 'false' && !errs.length, `Site Model structures: the bridge leaves room for the road below (${a.up.toFixed(1)} m) and is one body with its ramps, ${a.aq} arches, a gate, a water tower, the wall inside the old site only; the stadium stays plain ${errs.join(' ')}`);

  // The roof of the stadium, on its card.
  await p.evaluate(() => { TM.job('explore'); TM.setView('plan'); }); await wait(1200);
  const s = await p.evaluate(() => { const v = TM.camera.position.clone().set(-115, 0, ATTerrain.at(TM.M.T, -115, 0) - TM.M.zRef + 24).project(TM.camera), r = TM.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }); await p.mouse.click(...s); await p.waitForSelector('#bfShape', { timeout: 5000 }).catch(e => errs.push(e.message));
  const see = (q = p) => q.evaluate(() => { const b = TM.M.buildings.find(b => (b.tags || {}).name === 'Test Stadium'); return { roof: !!b.lod2, print: !!b.solid, shut: !b.lod2 || (ATFabric.closedSolid(b.lod2.tris) && ATFabric.closedSolid(b.solid)), h: b.z1 - b.zm, card: document.getElementById('vInfo').innerText }; });
  await p.selectOption('#bfShape', 'r'); const r = await see(), hash = await p.evaluate(() => TM.linkHash()); await p.fill('#beM', '30'); await p.press('#beM', 'Enter'); const h = await see(); await p.keyboard.press('Escape'); await p.evaluate(() => { TM.undo(); TM.undo(); }); const u = await see(); await p.evaluate(() => TM.redo && TM.redo());
  ok(r.roof && r.print && r.shut && /You added a roof over the stands/.test(r.card) && h.roof && Math.abs(h.h - 30) < 0.05 && !u.roof && /bf=[^&]*-r/.test(hash), `Site Model structures: the card gives the stadium a roof over its stands, a new height keeps it, Undo takes it off, the link has it`);
  const q = await open('#' + hash.replace(/^#/, '')); await built(q); ok((await see(q)).roof && !errs.length, 'Site Model structures: opened from the link, the stadium has its roof');

  // The files, the laser, the print, the report.
  const f = await q.evaluate(async () => {
    const names = TM.exportScene().meshes.map(m => m.name), geo = JSON.parse(TM.geoJson()).features.filter(x => x.properties.structure).map(x => x.properties.structure), l = TM.laserBlocks(); await TM.joinReady; const s = TM.printStl(1000);
    document.getElementById('aboutModel').click(); return { names: names.filter(n => /Test (Kemer|Bridge|Gate|Tower|Stadium)/.test(n)).length, geo: [...new Set(geo)].join(), site: l.filter(x => x.b.site).length, aq: l.filter(x => x.b.wall && x.kind === 'MONUMENTS').length, stl: s && (s.byteLength || s.length), rows: [...document.querySelectorAll('.dq-row')].map(e => e.textContent).filter(t => /^(Bridges|Other structures)/.test(t)).join(' ') };
  });
  ok(f.names >= 5 && f.geo === 'aqueduct' && f.site === 0 && f.aq > 0 && f.stl > 1000 && /5 m/.test(f.rows) && /arches of aqueducts/.test(f.rows) && !errs.length, `Site Model structures: the files name them, the walls of the old site are no parts of the laser, the print closes, the report says what is an estimate (${JSON.stringify({ ...f, rows: f.rows.length })}) ${errs.join(' ')}`);
  await ctx.close();
};
