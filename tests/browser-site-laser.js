// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the laser page as it is used: the water lines in the view, the parts of the page, many thin
// plates, the window while the plates are worked out, and another place after a model. The list is in browser.js.
const { box, F, LL, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built } = await place(browser);
  const osm = F.osm(); osm.elements.push({ type: 'way', id: 880101, tags: { natural: 'water', name: 'Test Lake' }, geometry: box(-120, -120, -40, -40) });
  await ctx.route(/overpass|interpreter/, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(osm) }));
  const p = await open(), set = (id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
  const until = (f, a = null, ms = 30000) => p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false);
  await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await p.waitForTimeout(200); await built(p);
  await p.evaluate(() => { TM.job('export'); TM.setProg('laser'); }); await until(() => TM.parts.plates);

  // 13a. The fine lines on the water are in the view, inside the lake, and go away with their switch.
  {
    const lines = () => p.evaluate(() => { const l = TM.parts.plates && TM.parts.plates.children.find(o => o.name === 'water lines'); if (!l) return null; const a = l.geometry.attributes.position; let out = 0, n = 0; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i); if (x > -122 && x < -38 && y > -122 && y < -38) n++; else out++; } return { n, out }; });
    const a = await lines(); await set('lHatch', false); const off = await until(() => !TM.parts.plates.children.some(o => o.name === 'water lines')); await set('lHatch', true); const on = await until(() => TM.parts.plates.children.some(o => o.name === 'water lines'));
    ok(a && a.n > 10 && off && on, `Site Model laser: the fine lines on the water are drawn on the plates in the view (${JSON.stringify(a)}) and follow their switch`);
  }
  // 13f. Buildings cut in layers show every sheet: as tall as their sheets together, with one step of the picture on the walls
  // for each: a line, and no change of colour. Thicker material and a smaller scale give fewer. A wood block is one piece and has no sheets.
  {
    const look = () => p.evaluate(() => {
      const L = TM.made().L, o = TM.parts.plates.children.filter(q => q.name === 'building layers'), bt = +document.getElementById('lBThick').value, sheet = bt / 1000 * +document.getElementById('lScale').value, vx = +document.getElementById('vx').value; if (!o.length) return { none: true };
      const at = new Map(); o.forEach(q => { const P = q.geometry.attributes.position, V = q.geometry.attributes.uv; for (let i = 0; i < P.count; i++) { const k = `${P.getX(i).toFixed(2)},${P.getY(i).toFixed(2)}`, u = at.get(k) || at.set(k, []).get(k); u.push([P.getZ(i), V.getY(i)]); } });
      let bad = 0, most = 0, sum = 0; L.blocks.forEach(x => { const top = (L.base + (x.plate + 1) * L.stepM - TM.M.zRef) * vx, u = at.get(x.ring[0].map(v => Math.fround(v).toFixed(2)).join()) || []; most = Math.max(most, x.layers); sum += x.layers; if (!u.some(([z, v]) => Math.abs(z - top - x.layers * sheet) < 0.01 && Math.abs(v - x.layers) < 1e-3)) bad++; });
      return { n: L.blocks.length, bad, most, sum, map: o.every(q => { const d = q.material.map && [...q.material.map.image.data].filter((_, i) => i % 4 === 0); return !!d && d[0] < 200 && d.slice(1).every(v => v === 255); }) };
    });
    // One change at a time, until the view has new plates: on a busy computer the old ones stay for a while, and the window
    // that says so comes later still.
    const change = async (id, v) => { const was = await p.evaluate(() => TM.parts.plates.uuid); await set(id, v); if (!await until(u => TM.parts.plates && TM.parts.plates.uuid !== u && document.getElementById('lWait').hidden, was, 60000)) ok(false, `Site Model laser: no new plates in the view after ${id} = ${v}`); };
    const a = await look(); await change('lBThick', 4); const b = await look(); await change('lBThick', 2); await change('lScale', 2000); const c = await look(), said = await p.evaluate(() => TM.about('laser'));
    await change('lMake', 'wood'); const w = await look(); await change('lMake', 'layers'); await change('lScale', 1000);
    ok(a.n > 0 && ![a, b, c].some(q => q.bad || !q.map) && b.sum < a.sum && c.sum < a.sum && a.most > 2 && w.none, `Site Model laser: the view shows the buildings in their sheets, fewer of thicker material and at a smaller scale ${JSON.stringify([a, b, c, w])}`);
    ok(/One sheet of 2 mm is 4\.0 m of height at this scale/.test(said), 'Site Model laser: the page says how much height one sheet stands for');
  }
  // 13g. A corner of an outline is left out by its size on the model, not on the ground: the same step in a wall is cut at 1:200
  // and gone at 1:10 000.
  {
    const q = await p.evaluate(() => { const M = TM.M, keep = M.buildings, r = [[0, 0], [10, 0], [20, 0], [20, 10], [20, 20], [10, 20], [10, 19.8], [9, 19.8], [9, 20], [0, 20], [0, 10]], e = document.getElementById('lScale'), was = e.value;
      M.buildings = [{ outer: r, holes: [], z0: 0, z1: 10, tags: {} }]; const n = s => { e.value = s; const b = TM.laserBlocks(true); return b[0].ring.some(v => v[1] === 19.8); }, out = [n(200), n(10000)]; M.buildings = keep; e.value = was; return out; });
    ok(q[0] && !q[1], `Site Model laser: small steps of an outline follow the scale ${JSON.stringify(q)}`);
  }
  // 13b. Topography is a part of the page like the others, open at first, and says what is set when it is closed.
  {
    const t = await p.evaluate(() => { const d = document.getElementById('gLT'), names = [...document.querySelectorAll('.dl[data-tab="laser"] summary')].map(s => s.firstChild.textContent), was = d.open, others = [...document.querySelectorAll('.dl[data-tab="laser"] details')].filter(x => x !== d && x.open).length; d.querySelector('summary').click(); return { was, others, names, shut: !d.open, said: document.getElementById('gLTS').textContent, in: !!d.querySelector('#lThick') && !!d.querySelector('#lScale') }; }); await p.evaluate(() => document.querySelector('#gLT summary').click());
    ok(t.was && !t.others && t.shut && t.in && t.names[0] === 'Topography' && /^1:\d+, 2 mm$/.test(t.said), `Site Model laser: Topography is the first part of the page, open at first ${JSON.stringify(t)}`);
  }
  // 13c. Streets is one row. Not made hides what belongs to the buildings, and no opening is cut for a block that is not
  // there. Without water the print page says so and has no switches for it.
  {
    const q = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms)), set = async (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change', { bubbles: true })); await wait(300); }, gone = () => ['lBldBox', 'lBTurnRow', 'lBThickBox', 'lBSheetBox', 'lPickBox'].map(id => +$(id).hidden).join('');
      const out = { row: $('gLS').matches('.rw.part') && $('gLS').contains($('lRoad')) && $('gLS').innerText.startsWith('Streets'), made: gone() };
      await set('lBld', 'hole'); const n = () => { const L = TM.laser(); return TM.M.plates.open.flat().length; }; out.holes = n(); await set('lMake', 'off'); out.off = gone(); out.none = n(); await set('lMake', 'layers'); await set('lBld', 'score');
      const M = TM.M, keep = [M.lay.water, M.lay.waterways, M.hasSea], see = async () => { TM.setProg('print'); await wait(300); return [$('gWTS').textContent, $('xWaterInRow').hidden, $('xHatchRow').hidden].join(); };
      out.wet = await see(); TM.setProg('laser'); M.lay.water = []; M.lay.waterways = []; M.hasSea = false; out.dry = await see(); [M.lay.water, M.lay.waterways, M.hasSea] = keep; TM.setProg('laser'); await wait(300); return out;
    });
    await until(() => TM.parts.plates);
    ok(q.row && q.made === '00001' && q.off === '11111' && q.holes > 0 && q.none === 0 && q.wet === 'water lower, trees,false,false' && q.dry === 'no water, trees,true,true', `Site Model laser and print: Streets is a row, buildings that are not made have no options, no water has no switches ${JSON.stringify(q)}`);
  }
  const cutting = () => p.workers().filter(w => /plates-worker/.test(w.url())).length;   // other long work has workers of its own
  // 13d. The plates are worked out beside the page: the same ones as at once. A window shows how far it is; after some
  // seconds it offers Cancel, which stops the work and goes back to the settings of the plates in the view.
  {
    const same = await p.evaluate(() => { const T = TM.M.plates, s = JSON.stringify([T.regions, T.stacked, T.sea, T.open.length, T.front, [...T.seat.values()]]); TM.M.plates = null; TM.laser(); const N = TM.M.plates; return JSON.stringify([N.regions, N.stacked, N.sea, N.open.length, N.front, [...N.seat.values()]]) === s && T !== N; });
    // The lines on them come from a worker too: the pieces of the page's own work and of TM.laser(), made at once, are the same.
    const lines = await p.evaluate(async () => { const of = L => JSON.stringify(L.groups[0].sheets.map(s => s.items.map(i => [i.dx, i.dy, i.p.outer, i.p.holes, i.p.cut, i.p.score, i.p.next, i.p.lines, i.p.nums]))) + JSON.stringify([L.open, L.hatch]); return of(TM.made().L) === of(TM.laser()); });
    ok(lines, 'Site Model laser: the lines, numbers and water worked out beside the page are the same as at once');
    await p.evaluate(() => { window.WAITS = []; let l = performance.now(); window.TICK = setInterval(() => { const n = performance.now(); WAITS.push(n - l); l = n; }, 50); });
    const before = await p.evaluate(() => TM.parts.plates.uuid); await set('lThick', 0.6); await set('lScale', 420);
    const shown = await until(() => !document.getElementById('lWait').hidden), first = await p.evaluate(() => document.getElementById('lCancel').hidden), late = await until(() => !document.getElementById('lCancel').hidden), at = await p.evaluate(() => [document.getElementById('lWait').innerText.replace(/\s+/g, ' '), TM.parts.plates.uuid]), ran = cutting();
    const longest = await p.evaluate(() => { clearInterval(TICK); return Math.round(Math.max(...WAITS)); });
    await p.click('#lCancel'); await p.waitForTimeout(400);
    for (let i = 0; i < 20 && cutting(); i++) await p.waitForTimeout(250);   // a browser gives a worker that is busy about two seconds
    const r = await p.evaluate(() => ({ hidden: document.getElementById('lWait').hidden, thick: +document.getElementById('lThick').value, scale: +document.getElementById('lScale').value, plates: !!TM.parts.plates })), left = cutting();
    ok(same && shown && first && late && /Preparing the plates \d+ % This is taking longer than usual\. Cancel/.test(at[0]) && at[1] === before && ran === 1, `Site Model laser: the plates are worked out beside the page, the same as at once (${at[0]}; longest stop of the page ${longest} ms)`);
    ok(r.hidden && r.thick === 2 && r.scale === 1000 && r.plates && !left && longest < 2500, `Site Model laser: Cancel stops the work and brings the earlier settings back ${JSON.stringify({ ...r, left, longest })}`);
  }
  // 13c. Material of 0.5 mm is offered. More than 150 plates are not refused: a window says how many there are, and the
  // person goes on or takes thicker material. A flat place gets no window.
  {
    const t0 = Date.now(), D = () => p.evaluate(() => { const d = document.getElementById('dlg'); return { open: d.open, title: d.open ? d.querySelector('h2').textContent : '', plates: !!TM.parts.plates, thick: +document.getElementById('lThick').value, sum: document.getElementById('lInfo').innerText.replace(/\s+/g, ' ') }; });
    // An even slope in place of the rough ground of the test place, without streets and buildings on it: as many plates, in seconds.
    await set('lRoad', 'off'); await set('lBld', 'off');
    await p.evaluate(() => { const T = TM.M.T; for (let k = 0; k < T.z.length; k++) T.z[k] = 100 + 36 * (k % T.n) / (T.n - 1); ATTerrain.stats(T); TM.M.laserT = TM.M.plates = null; });
    const thin = await p.evaluate(() => ['lThick', 'lBThick'].every(id => document.querySelector(`[data-for="${id}"] [data-v="0.5"]`)));
    await p.click('[data-for="lThick"] [data-v="0.5"]'); await until(() => TM.parts.plates); const few = await D();
    await set('lScale', 200); const asked = await D(), n = +(asked.title.match(/[\d,]+/) || ['0'])[0].replace(',', '');
    await p.click('[data-many="less"]'); await until(() => TM.parts.plates); const less = await D();
    await p.click('[data-for="lThick"] [data-v="0.5"]'); const again = await D(); await p.keyboard.press('Escape'); await p.waitForTimeout(200); const shut = await D();
    await p.evaluate(() => setTimeout(() => document.querySelector('[data-make]').click())); const there = await until(() => TM.parts.plates), all = await D(), same = await p.evaluate(() => TM.laser().plates);
    ok(thin && !few.open && few.plates && asked.open && n > 150 && !asked.plates && !less.open && less.plates && less.thick > 0.5, `Site Model laser: 0.5 mm is offered, ${n} plates open a window first, and it offers ${less.thick} mm in place of it`);
    ok(again.open && again.title === asked.title && !shut.open && !shut.plates && /not worked out yet/.test(shut.sum) && there && same === n && !all.open && all.sum.includes(`${n} plates`), `Site Model laser: closed, the plates wait for “Work them out”, which makes all ${same} (${Math.round((Date.now() - t0) / 1000)} s)`);
    await set('lScale', 1000); await set('lThick', 2); await set('lRoad', 'lower'); await set('lBld', 'score'); await until(() => TM.parts.plates);
  }
  // 13e. Another place after a model: the button over the view opens the map at the place chosen last, with the land
  // around it, and the search box ready; the model stays. On a phone the notes leave the button free.
  {
    const at = () => p.evaluate(() => { const m = document.getElementById('map'), r = document.querySelector('.leaflet-overlay-pane path[stroke-dasharray]').getBoundingClientRect(), b = m.getBoundingClientRect(); return { map: !m.hidden, btn: !document.getElementById('chgPlace').hidden, q: document.activeElement.id === 'q', off: Math.round(Math.hypot(r.x + r.width / 2 - b.x - b.width / 2, r.y + r.height / 2 - b.y - b.height / 2)), part: +(r.width / b.width).toFixed(2), co: document.getElementById('where').dataset.copy, model: !!TM.M, go: document.getElementById('buildLabel').textContent }; });
    const seen = []; for (const j of ['explore', 'report', 'export']) { await p.evaluate(j => TM.job(j), j); seen.push((await at()).btn); }
    await p.click('#chgPlace'); await p.waitForTimeout(300); const a = await at(), box = await p.locator('#map').boundingBox();
    await p.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.7); await p.waitForTimeout(300); const moved = await at();
    // The panel closes: the map fills the room, also after zooming out; Back to model returns to the step from before.
    const room = () => p.evaluate(() => { const b = document.getElementById('pick').getBoundingClientRect(), l = [...document.querySelectorAll('#pick .leaflet-tile')].map(e => e.getBoundingClientRect().right); return { w: Math.round(b.width), gap: Math.round(b.right - Math.max(...l)) }; });
    const w0 = await room(); await p.click('#shut'); await p.waitForTimeout(400); await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6); await p.mouse.wheel(0, 300); await p.waitForTimeout(900); const w1 = await room(); await p.click('#shut'); await p.waitForTimeout(300);
    const look = () => p.evaluate(() => { const r = q => { const e = document.querySelector(q); return e.hidden ? '' : [e.getBoundingClientRect().x, e.getBoundingClientRect().y].map(Math.round).join(); }; return { back: r('#backModel'), chg: r('#chgPlace'), job: TM.job_ }; }), l0 = await look();
    await p.click('#backModel'); await p.waitForTimeout(300); const l1 = await look(), dark = await p.evaluate(() => { const c = () => getComputedStyle(document.getElementById('body')).colorScheme, b = document.querySelector('[data-do=theme]'), a = [c()]; b.click(); a.push(c()); b.click(); return a.join(); });
    ok(w1.w > w0.w + 200 && w1.gap <= 0, `Site Model: with the panel closed the map fills the room ${JSON.stringify([w0, w1])}`);
    ok(l0.back && !l0.chg && l0.job === 'place' && l1.job === 'export' && !l1.back && l1.chg === l0.back, `Site Model: “Back to model” stands where “Change location” was and returns to Export ${JSON.stringify([l0, l1])}`);
    ok(['light,dark', 'dark,light'].includes(dark), `Site Model: scroll bars and fields follow the dark mode (${dark})`);
    await p.evaluate(() => TM.job('explore')); await p.click('#chgPlace'); await p.waitForTimeout(300); const b = await at();
    ok(seen.every(Boolean) && a.map && !a.btn && a.q && a.off < 6 && a.part < 0.4 && a.go === 'Back to the model', `Site Model: “Change location” opens the map at the place, with the land around it ${JSON.stringify(a)}`);
    ok(moved.co !== a.co && moved.off > 50 && b.co === moved.co && b.off < 6 && b.model && b.go === 'Build the new place', `Site Model: the map opens again at the place chosen last ${JSON.stringify(b)}`);
    await p.setViewportSize({ width: 390, height: 800 }); await p.evaluate(() => TM.job('explore')); await p.waitForTimeout(400);
    const ph = await p.evaluate(() => { const r = document.getElementById('chgPlace').getBoundingClientRect(); return r.width > 90 && r.height >= 36 && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('#chgPlace'); });
    ok(ph, 'Site Model on a phone: “Change location” can be pressed, notes or not');
  }
  ok(!errs.length, `Site Model, the laser page in use: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
