// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, your own building: its outline drawn on the model, its height, what it takes the place of,
// the drawings, the files, the link, Undo; the mass that Zoning sends. The list is in browser.js.
const { LL, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built } = await place(browser), p = await open(), wait = ms => p.waitForTimeout(ms), tap = q => p.evaluate(q => document.querySelector(q).click(), q);
  await tap('#size [data-v="500"]'); await p.click('#build'); await built(p); await wait(600);
  // A house of the map; the outline is drawn around it, 2 m larger on every side.
  const B = await p.evaluate(() => { const l = TM.M.buildings.filter(b => !b.wall && !b.bridge && b.grp.pieces.length === 1 && b.outer.every(q => Math.max(Math.abs(q[0]), Math.abs(q[1])) < 150)), b = l[l.length >> 1], x = b.outer.map(q => q[0]), y = b.outer.map(q => q[1]); return [Math.min(...x) - 2, Math.min(...y) - 2, Math.max(...x) + 2, Math.max(...y) + 2]; });
  // The camera stands still: a click is worked out from it, and on a busy computer the turn takes longer than a fixed wait.
  const still = () => p.evaluate(async () => { for (let n = 0, i = 0, was = ''; n < 6 && i < 600; i++) { await new Promise(requestAnimationFrame); const c = TM.camera, now = [...c.position.toArray(), ...c.quaternion.toArray(), c.zoom].join(); n = now === was ? n + 1 : 0; was = now; } });
  const click = async ([x, y]) => { await still(); const s = await p.evaluate(([x, y]) => { const v = TM.camera.position.clone().set(x, y, ATTerrain.at(TM.M.T, x, y) - TM.M.zRef).project(TM.camera), r = TM.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y]); await p.mouse.click(...s); await wait(120); };
  const see = () => p.evaluate(() => { const M = TM.M, m = TM.mineIn()[0], a = b => Math.abs(ATTerrain.signedArea(b.outer)); return { v: document.getElementById('mine').value, n: M.buildings.length, map: M.before.buildings.length, trees: [M.trees.length, M.before.trees.length], note: document.getElementById('mineNote').textContent, card: document.getElementById('vInfo').hidden ? '' : document.getElementById('vInfo').textContent,
    m: m && { h: m.height, z: [m.z0, m.zm, m.z1], a: a(m), n: m.outer.length, right: m.outer.every((q, i, o) => { const b = o[(i + 1) % 4], c = o[(i + 2) % 4], u = [b[0] - q[0], b[1] - q[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.abs(u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v) < 0.06; }) }, over: m ? M.buildings.filter(b => b !== m && ATTerrain.inside(ATTerrain.interiorPoint(b.outer) || b.outer[0], m.outer)).length : -1, groups: M.groups.every(g => g.every(k => M.buildings[k])) && M.groups.flat().length === M.buildings.length }; });
  const [x0, y0, x1, y1] = B, corners = [[x0, y0], [x1, y0 + 0.4], [x1, y1], [x0, y1]], near = (a, b, d) => Math.abs(a - b) < d;

  // 16a. Four clicks and "Finish the outline": the building stands there and the house of the map is gone; the height typed; Esc.
  {
    const none = await see(); await p.evaluate(() => TM.job('explore')); await tap('#mineDraw'); await wait(900); await still(); const plan = await p.evaluate(() => { const c = TM.camera.position, t = TM.controls.target; return Math.hypot(c.x - t.x, c.y - t.y) < 0.01 * (c.z - t.z); }), ask = await p.evaluate(() => document.getElementById('msg').textContent);
    await click(corners[0]); await click(corners[1]); await p.keyboard.press('Escape'); await wait(800); await still(); const esc = await see(), back = await p.evaluate(() => document.querySelector('#view .on').dataset.v);
    await tap('#mineDraw'); await wait(900); for (const c of corners) await click(c); await tap('#msg [data-l]'); await wait(900); await still(); await p.waitForFunction(() => /You gave this height/.test(document.getElementById('vInfo').textContent), null, { timeout: 10000 }).catch(() => {}); const s = await see();
    ok(!none.v && none.n === none.map && plan && /corners of your building/.test(ask) && !esc.v && back === 'persp' && s.m && s.m.n === 4 && s.m.right && near(s.m.a, (x1 - x0) * (y1 - y0), 0.06 * s.m.a) && s.m.h === 12 && near(s.m.z[2] - s.m.z[1], 12, 1e-6) && s.over === 0 && /left out for it/.test(s.note) && s.groups && /You gave this height/.test(s.card) && /4 floors/.test(s.note),
      `Site Model, your building: four clicks give ${s.m && s.m.a.toFixed(0)} m² with square corners, 12 m high, ${s.map} buildings before and ${s.n} after; Esc draws nothing; "${s.note}"${plan && back === 'persp' && s.card ? '' : ` (plan ${plan}, view after Esc ${back}, card "${s.card}")`}`);
    await p.fill('#beF', '7'); await p.keyboard.press('Enter'); await wait(300); const f = await see(); await p.fill('#beM', '20.5'); await p.keyboard.press('Enter'); await wait(300); const h = await see();
    await p.evaluate(() => TM.undo()); const u1 = await see(); await p.evaluate(() => { TM.undo(); TM.undo(); }); await wait(100); const u3 = await see(); await p.evaluate(() => { TM.redo(); TM.redo(); TM.redo(); }); await wait(100); const r = await see();
    ok(f.m.h === 21 && /~7~d~|^21~7~d/.test(f.v) && h.m.h === 20.5 && u1.m.h === 21 && !u3.m && u3.n === u3.map && !u3.v && r.v === h.v && r.m.h === 20.5, `Site Model, your building: seven floors are ${f.m.h} m, a typed height of ${h.m.h} m; Undo takes back each step and the building, Redo brings them again`);
  }
  // 16b. The drawings colour it, the files name it, the print closes it; the link brings it back; "Take it off" gives the map's houses again.
  {
    const s = await see(), d = await p.evaluate(() => { const X = TM.modelExport ? TM.modelExport() : null, svg = TM.planSvg(), g = JSON.parse(TM.geoJson()).features.filter(f => f.properties.height_source === 'yours'); return { plan: svg.split('#d98670').length - 1, legend: /The proposed building/.test(svg), geo: g.length, h: g[0] && g[0].properties.height, link: TM.linkHash() }; });
    const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto('https://atools.test/tools/terrain-model/index.html#' + d.link); await built(q); await q.waitForTimeout(600);
    const back = await q.evaluate(() => ({ v: document.getElementById('mine').value, h: TM.mineIn().map(b => b.height), n: TM.M.buildings.length })); await q.close();
    await tap('#mineDel'); await wait(300); const off = await see();
    ok(d.plan >= 2 && d.legend && d.geo === 1 && near(d.h, s.m.z[2] - s.m.z[0], 0.06) && back.v === s.v && back.h.join() === '20.5' && back.n === s.n && !off.v && off.n === off.map && off.trees[0] === off.trees[1], `Site Model, your building: in its colour on the plan and in the legend, in the .geojson with ${d.h} m, in the link; without it the ${off.n} buildings of the map are back ${errs.slice(0, 2).join(' ')}`);
  }
  await p.close();
  // 16c. Zoning sends its mass: the same outline, height and floors stand in the Site Model.
  {
    const ring = [[-20, -14], [18, -14], [18, 16], [-20, 16]].map(q => { const c = LL(q); return [c.lat, c.lon]; }), z = await ctx.newPage(); z.on('pageerror', e => errs.push(e.message));
    await z.goto('https://atools.test/tools/zoning/index.html'); await z.evaluate(r => ATools.setParcel({ name: 'Test parcel', rings: [r], source: 'drawn' }), ring); await z.reload(); await z.waitForTimeout(700);
    const a = await z.evaluate(() => ({ foot: document.getElementById('rFoot').textContent, h: document.getElementById('rH').textContent, n: document.getElementById('rFloors').textContent, hidden: document.getElementById('toModel').hidden, warn: /first check/.test(document.body.textContent) }));
    await z.click('#toModel'); await z.waitForURL(/terrain-model/); await built(z); await z.waitForTimeout(600);
    const m = await z.evaluate(() => ({ n: TM.mineIn().length, h: TM.mineIn().map(b => b.height)[0], a: TM.mineIn().reduce((s, b) => s + Math.abs(ATTerrain.signedArea(b.outer)), 0), note: document.getElementById('mineNote').textContent, parcel: !!TM.M.parcel })); await z.close();
    ok(!a.hidden && a.warn && m.n >= 1 && near(m.a, parseFloat(a.foot.replace(/,/g, '')), 1.5) && near(m.h, parseFloat(a.h), 0.06) && m.note.includes(`${a.n} floors`) && /comes from Zoning/.test(m.note) && /always check the zoning certificate/.test(m.note) && m.parcel && !errs.length, `Zoning: its mass (${a.foot}, ${a.h}, ${a.n} floors) opens in the Site Model with ${m.a.toFixed(0)} m² and ${m.h} m, and the warning stays ${errs.slice(0, 2).join(' ')}`);
  }
  await ctx.close();
};
