// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the surface or the bed of a river and the sea, chosen after the build: the ground, a stone
// bridge in the river, the section, the 3D print, the laser plates, the report, the link and the project file; the ground
// under the sea is loaded when it is asked for. The list is in browser.js.
const { LL, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, osm, DEM } = await place(browser), way = (id, tags, pts) => osm.elements.push({ type: 'way', id, tags, geometry: pts.map(LL) });
  osm.elements = osm.elements.filter(e => !(e.tags && (e.tags.building || e.tags['building:part'] || e.tags.highway || e.tags.railway || e.tags.natural || e.tags.waterway)));
  way(870001, { natural: 'water', water: 'river' }, [[-400, -30], [400, -30], [400, 30], [-400, 30], [-400, -30]]); way(870002, { waterway: 'river', name: 'Test River' }, [[400, 0], [-400, 0]]);
  way(870003, { highway: 'pedestrian', bridge: 'yes', historic: 'bridge', 'bridge:structure': 'arch', material: 'stone', name: 'Test Bridge' }, [[60, -50], [60, 50]]);
  way(870004, { building: 'yes', height: '9' }, [[100, 60], [130, 60], [130, 80], [100, 80], [100, 60]]);
  way(870005, { natural: 'coastline' }, [[-160, 400], [-150, 0], [-160, -400]]);   // the sea lies to the west
  // The depth of the sea: no service answers until depth is set.
  let depth = false, asked = 0; await ctx.route(/emodnet|\/terrarium\/(8|9|10)\//, r => { asked++; return depth && /terrarium/.test(r.request().url()) ? r.fulfill({ path: DEM, contentType: 'image/png' }) : r.abort(); });
  const p = await open(), wait = ms => p.waitForTimeout(ms); await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await wait(200); await built(p);
  const pick = async (q, v) => { await q.evaluate(v => [...document.querySelectorAll('.wsel button')].find(b => b.dataset.v === v).click(), v); await q.waitForFunction(() => document.getElementById('progress').hidden, null, { timeout: 60000 }).catch(e => errs.push(e.message)); await wait(700); };
  const see = q => q.evaluate(() => {
    const M = TM.M, T = M.T, S = M.ground.surface.T, n = T.n, low = f => { let a = Infinity, b = -Infinity; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -T.half + i * T.step, y = -T.half + j * T.step; if (f(x, y)) { const z = T.z[j * n + i]; a = Math.min(a, z); b = Math.max(b, z); } } return [a, b]; };
    const bridge = M.buildings.find(b => b.bridge), o = { scale: 2000, vx: 1 }, P = TM.printParts(2000, { ...TM.printOpts(), ...o, stl: true }), L = TM.laser();
    let vol = 0; for (const t of P.ground.tris || P.ground) { const [a, b, c] = t; vol += (a[0] * (b[1] * c[2] - c[1] * b[2]) - a[1] * (b[0] * c[2] - c[0] * b[2]) + a[2] * (b[0] * c[1] - c[0] * b[1])) / 6; }
    const [across, was] = [T, M.T0].map(G => { let m = 0; for (let x = -60; x <= 220; x += 10) { const l = [-20, -10, 0, 10, 20].map(y => ATTerrain.at(G, x, y)); m = Math.max(m, Math.max(...l) - Math.min(...l)); } return m; });
    let dry = 0; for (let k = 0; k < n * n; k++) if (!M.ground.bed.T.wet[k] && !(M.sea && M.sea[k]) && Math.abs(M.ground.bed.T.z[k] - S.z[k]) > 0.02) dry++;
    return { water: M.water, floor: !!M.floor, bathy: !!M.bathy, river: low((x, y) => x > -100 && x < 240 && Math.abs(y) < 12), sea: low((x, y) => x < -200 && Math.abs(y) > 60), dry, vol: Math.round(vol), foot: bridge && bridge.z0, shut: M.buildings.every(b => !b.lod2 || ATFabric.closedSolid(b.lod2.tris)),
      plates: L.plates.length, cuts: L.sheets.reduce((s, l) => s + JSON.stringify(l.items.map(i => i.p.outer)).length, 0), report: document.getElementById('dq').textContent, across, was, rows: [...document.querySelectorAll('.wsel')].map(e => e.hidden), link: TM.linkHash(), plan: TM.planSvg().length, text: document.body.innerText };
  }), short = ({ report, link, text, ...o }) => JSON.stringify(o);

  const a = await see(p);
  ok(a.water === 'surface' && a.rows.length === 5 && a.rows.every(h => !h) && a.across < 0.3 * a.was && Math.abs(a.sea[0]) < 0.01 && Math.abs(a.sea[1]) < 0.01 && !a.dry && !asked, `Site Model water: a model starts with the water surface, the river is level from bank to bank and the sea is flat, and the choice stands on every page that shows or makes the model ${short(a)}`);

  await pick(p, 'bed'); const b = await see(p);
  ok(b.water === 'bed' && !b.floor && asked && b.river[0] < a.river[0] - 2 && b.river[0] > a.river[0] - 3.2 && Math.abs(b.sea[0]) < 0.01 && /ground under the sea could not be loaded/i.test(b.text), `Site Model water: the bed lies about 2.5 m under the river; without depth data the sea stays flat and the page says so ${short(b)}`);
  ok(b.foot < a.foot - 1 && a.shut && b.shut, `Site Model water: the piers of a stone bridge go down to the bed (${a.foot.toFixed(1)} to ${b.foot.toFixed(1)} m), its body stays closed`);

  depth = true; await pick(p, 'surface'); const c = await see(p); await pick(p, 'bed'); const d = await see(p);
  ok(c.vol === a.vol && c.foot === a.foot && c.cuts === a.cuts && c.river.join() === a.river.join(), 'Site Model water: back on the surface the ground, the bridge, the print and the plates are as they were');
  ok(d.floor && d.bathy && d.sea[1] <= -0.5 && d.vol !== a.vol && d.cuts !== a.cuts && /estimate/.test(d.report) && !/estimate: 2\.5 m/.test(a.report), `Site Model water: the ground under the sea is loaded when it is asked for, and the print, the plates and the report follow ${short(d)}`);

  await p.evaluate(() => TM.undo && TM.job('explore')); const q = await open('#' + d.link.replace(/^#/, '')); await built(q); const e = await see(q);
  const P = await p.evaluate(() => TM.projectJson()), old = JSON.parse(P); delete old.settings.water; old.settings.dBathy = true;
  await q.evaluate(P => TM.openProject(P), JSON.stringify(old)); await wait(300); await built(q); const f = await see(q);
  ok(e.water === 'bed' && e.floor && Math.abs(e.river[0] - d.river[0]) < 0.05 && f.water === 'bed' && f.floor, `Site Model water: the link opens with the bed, and so does a project from before this choice that had the sea floor ${short(e)}`);

  // No river and no sea: nothing to choose.
  osm.elements = osm.elements.filter(x => ![870001, 870002, 870005].includes(x.id)); const r = await open(); await r.evaluate(() => { TM.build(); }); await wait(200); await built(r);
  ok(await r.evaluate(() => [...document.querySelectorAll('.wsel')].every(e => e.hidden)) && !errs.length, `Site Model water: without a river or the sea there is no choice to make ${errs.join(' ')}`);
  await ctx.close();
};
