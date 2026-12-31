// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, what a click means: the walls of a building, a slim tower next to the pointer, your own building
// drawn from the plan view and taken off in its card, the mark at a point; no road on the ground under a bridge; the cut
// through a building of several pieces is one outline. The list is in browser.js.
const { box, LL, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  // An open field with a bridge and a railway bridge, a minaret, a tower on a hall, and a house.
  const osm = { elements: [] }, way = (id, tags, geometry) => osm.elements.push({ type: 'way', id, tags, geometry }), line = l => l.map(LL);
  way(890001, { highway: 'primary', bridge: 'yes', width: '12' }, line([[-60, 90], [60, 90]])); way(890002, { highway: 'primary', width: '12' }, line([[-160, 90], [-60, 90]]));
  way(890003, { railway: 'rail', bridge: 'yes' }, line([[-60, 130], [60, 130]])); way(890004, { railway: 'tram', bridge: 'yes' }, line([[-60, 90], [60, 90]]));
  way(890005, { building: 'yes', height: '12' }, box(60, -60, 80, -40)); osm.elements.push({ type: 'node', id: 890006, ...LL([-70, -40]), tags: { 'tower:type': 'minaret', height: '40' } });
  way(890007, { building: 'mosque', name: 'Test Camii', height: '10' }, box(-20, -100, 20, -70)); way(890008, { 'building:part': 'yes', height: '10' }, box(-20, -100, 20, -70)); way(890009, { 'building:part': 'yes', min_height: '10', height: '16', 'roof:shape': 'dome', 'roof:height': '6' }, Array.from({ length: 17 }, (_, i) => LL([12 * Math.cos(i * Math.PI / 8), -85 + 12 * Math.sin(i * Math.PI / 8)])));
  for (const phone of [false, true]) {
    const { ctx, errs, open, built } = await place(browser); await ctx.route(/overpass|interpreter/, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(osm) }));
    const p = await open(), wait = ms => p.waitForTimeout(ms), tap = q => p.evaluate(q => document.querySelector(q).click(), q), as = phone ? '375 px' : 'desktop';
    if (phone) await p.setViewportSize({ width: 375, height: 812 }); await tap('#size [data-v="500"]'); await tap('#build'); await built(p); await wait(700);
    await p.addStyleTag({ content: '#msg{pointer-events:none}' });   // offline many sources are missing: their list would lie over the model
    const still = () => p.evaluate(async () => { for (let n = 0, i = 0, was = ''; n < 6 && i < 600; i++) { await new Promise(requestAnimationFrame); const c = TM.camera, now = [...c.position.toArray(), ...c.quaternion.toArray(), c.zoom].join(); n = now === was ? n + 1 : 0; was = now; } });
    const at = async (x, y, up = 0) => { await still(); return p.evaluate(([x, y, up]) => { const v = TM.camera.position.clone().set(x, y, ATTerrain.at(TM.M.T, x, y) - TM.M.zRef + up).project(TM.camera), r = TM.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y, up]); };
    const hit = async (x, y, up, dx = 0) => { const s = await at(x, y, up); await p.mouse.click(s[0] + dx, s[1]); await wait(450); const t = await p.evaluate(() => document.getElementById('vInfo').hidden ? '' : document.getElementById('vInfo').textContent); await p.keyboard.press('Escape'); await wait(80); return t; };
    // The view close to the middle, from the south-west.
    const look = (k = 1) => p.evaluate(k => { const c = TM.camera, t = TM.controls.target; t.set(0, 0, 0); c.position.set(-260 * k, -420 * k, 300 * k); c.lookAt(t); TM.controls.update(); }, k);

    // 17a. Drawn from the plan view: the 3D view comes with its button and the arrow; every wall opens the card; its button takes it off.
    const g = phone ? 2 : 1;   // on a phone two corners have to be 22 pixels apart
    await tap('#view [data-v="plan"]'); await wait(700); await tap('#mineDraw'); await wait(700);
    for (const c of [[-15, -20], [15, -20], [15, 10], [-15, 10]]) { const s = await at(c[0] * g, c[1] * g); await p.mouse.click(...s); await wait(150); } await tap('#msg [data-l]'); await wait(900);
    const drawn = await p.evaluate(() => ({ view: document.querySelector('#view .on').dataset.v, arrow: !document.getElementById('bArrow').hidden, n: TM.mineIn().length })); await p.keyboard.press('Escape'); await look(); await wait(200);
    const walls = []; for (const q of [[0, -20, 5], [-8, -20, 8], [9, -20, 3], [-15, -5, 6], [-15, 3, 4]]) walls.push(await hit(q[0] * g, q[1] * g, q[2]));
    ok(drawn.view === 'persp' && drawn.arrow && drawn.n === 1 && walls.every(t => /My building/.test(t)), `Site Model, your building (${as}): begun in the plan it ends in 3D with its arrow, and a click on each of ${walls.length} places of its walls opens its card (${walls.filter(t => /My building/.test(t)).length})`);
    const s = await at(0, -20 * g, 5); await p.mouse.click(...s); await wait(450); await tap('#beOff'); await wait(300);
    const off = await p.evaluate(() => ({ n: TM.mineIn().length, v: document.getElementById('mine').value, card: document.getElementById('vInfo').hidden })); await p.evaluate(() => TM.undo()); await wait(200); const back = await p.evaluate(() => TM.mineIn().length); await p.evaluate(() => TM.setMine(''));
    ok(off.n === 0 && !off.v && off.card && back === 1, `Site Model, your building (${as}): its card takes it off the model, and Undo brings it back`);

    // 17b. A minaret 3 m wide: a click some pixels beside it finds it; far beside it is the ground.
    await look(1.6); await wait(200); const beside = [await hit(-70, -40, 25, 6), await hit(-70, -40, 25, -6)], far = await hit(-70, -40, 25, 30);
    ok(beside.every(t => /Minaret/.test(t)) && /Ground/.test(far), `Site Model, a slim tower (${as}): a click 6 pixels beside it finds it ("${beside[0].slice(0, 30)}"), 30 pixels beside it is the ground`);

    // 17c. The mark at a point keeps its size on the screen, near and far.
    const mark = async k => { await look(k); await wait(150); const q = await at(30, 25); await p.mouse.click(...q); await wait(500); return p.evaluate(async () => { await new Promise(requestAnimationFrame); let m = null; TM.scene.traverse(o => { if (o.geometry && o.geometry.type === 'SphereGeometry' && o.renderOrder === 12) m = o; }); if (!m) return 0; const c = TM.camera, a = m.position.clone().project(c), r = m.position.clone().add(c.position.clone().set(1, 0, 0).applyQuaternion(c.quaternion).multiplyScalar(m.scale.x)).project(c); return (r.x - a.x) / 2 * TM.renderer.domElement.clientWidth; }); };
    if (phone) { await p.evaluate(() => document.getElementById('app').classList.add('shut')); await wait(500); }   // the panel came up with a card
    const near = await mark(0.6); await p.keyboard.press('Escape'); const wide = await mark(1.6); await p.keyboard.press('Escape');
    ok(Math.abs(near - 5) < 0.4 && Math.abs(wide - 5) < 0.4, `Site Model, the mark of a click (${as}): ${near.toFixed(1)} pixels in radius near, ${wide.toFixed(1)} from afar`);

    if (!phone) {
      // 17d. The ground under a bridge has no road or rails while the decks stand; without the buildings the map has the road again.
      const ink = () => p.evaluate(() => { const c = TM.parts.ground.material.map.image, g = c.getContext('2d'), k = c.width / (2 * TM.M.half), px = (x, y) => [...g.getImageData(Math.round((x + TM.M.half) * k), Math.round((TM.M.half - y) * k), 1, 1).data], off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), row = (x, y) => { let n = 0; for (let v = -7; v <= 7; v += 0.1) n = Math.max(n, off(px(x, y + v), px(x, y + 9))); return n; }; const foot = TM.parts.lines.children[2].geometry.attributes.position.array; let lines = 0; for (let i = 0; i < foot.length; i += 3) if (Math.abs(foot[i]) < 55 && foot[i + 1] > 80 && foot[i + 1] < 140) lines++; return { lines, under: row(20.3, 90), rail: row(20.3, 130), beside: row(-120.3, 90), decks: TM.M.buildings.filter(b => b.bridge).length, own: TM.M.buildings.filter(b => b.bridge && b.outer.every(q => q[1] > 120)).length, tram: TM.M.buildings.filter(b => b.bridge && !b.pier && b.outer.every(q => Math.abs(q[1] - 90) < 4)).length }; });
      // Each change is read from the ground that was drawn after it, however slow the machine is: never the one from before.
      const redrawn = async act => { const was = await p.evaluateHandle(() => TM.parts.ground.material.map.image); await act(); await p.waitForFunction(w => TM.parts.ground.material.map.image !== w, was, { timeout: 30000 }); await was.dispose(); };
      await redrawn(() => p.evaluate(() => { document.getElementById('cInt').value = '0'; document.getElementById('cInt').dispatchEvent(new Event('change', { bubbles: true })); })); const on = await ink(); await redrawn(() => tap('#sBuild')); const without = await ink(); await redrawn(() => tap('#sBuild'));
      ok(on.lines === 0 && on.under < 4 && on.rail < 4 && on.beside > 8 && without.under > 8 && without.rail > 8 && on.own === 1 && on.decks === 2 && on.tram === 0, `Site Model, bridges: no road and no rails on the ground under ${on.decks} bridges, ${on.own} of them of the railway; the tram on the road bridge has none of its own ${JSON.stringify([on, without])}`);
      // 17e. The cut through a hall with a dome: one outline in the drawing and the .dxf, round at the top in the view.
      const cut = await p.evaluate(() => { document.querySelector('#view [data-v="section"]').click(); document.querySelector('#secDir [data-v="ns"]').click(); const e = document.getElementById('secPos'); e.value = -85 / (TM.M.half * 0.98); e.dispatchEvent(new Event('input', { bubbles: true }));
        const d = new DOMParser().parseFromString(TM.sectionSvg(), 'image/svg+xml').getElementById('Cut buildings'), a = TM.parts.cut.children[0].geometry.attributes.position.array, zs = (x0, x1) => { let m = -1e9; for (let i = 0; i < a.length; i += 3) if (a[i] >= x0 && a[i] <= x1) m = Math.max(m, a[i + 2]); return m; };
        return { n: d.children.length, rings: (d.children[0].getAttribute('d').match(/M/g) || []).length, pts: (d.children[0].getAttribute('d').match(/L/g) || []).length, mid: zs(-1.5, 1.5), side: zs(10.5, 11.9), dxf: TM.sectionDxf().split('POLYLINE\r\n8\r\nCUT').length - 1 }; });
      ok(cut.n === 1 && cut.rings === 1 && cut.pts > 12 && cut.dxf === 1 && cut.mid - cut.side > 1.5, `Site Model, the section of a hall with a dome: one outline of ${cut.pts} points, also in the .dxf; in the view the cut dome is ${(cut.mid - cut.side).toFixed(1)} m lower at its side ${errs.slice(0, 2).join(' ')}`);
    }
    ok(!errs.length, `Site Model, clicks (${as}): no errors ${errs.slice(0, 3).join(' ')}`); await ctx.close();
  }
};
