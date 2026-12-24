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
  // 13b. Topography is a part of the page like the others, open at first, and says what is set when it is closed.
  {
    const t = await p.evaluate(() => { const d = document.getElementById('gLT'), names = [...document.querySelectorAll('.dl[data-tab="laser"] summary')].map(s => s.firstChild.textContent), was = d.open, others = [...document.querySelectorAll('.dl[data-tab="laser"] details')].filter(x => x !== d && x.open).length; d.querySelector('summary').click(); return { was, others, names, shut: !d.open, said: document.getElementById('gLTS').textContent, in: !!d.querySelector('#lThick') && !!d.querySelector('#lScale') }; }); await p.evaluate(() => document.querySelector('#gLT summary').click());
    ok(t.was && !t.others && t.shut && t.in && t.names[0] === 'Topography' && /^1:\d+, 2 mm$/.test(t.said), `Site Model laser: Topography is the first part of the page, open at first ${JSON.stringify(t)}`);
  }
  // 13d. The plates are worked out beside the page: the same ones as at once. A window shows how far it is; after some
  // seconds it offers Cancel, which stops the work and goes back to the settings of the plates in the view.
  {
    const same = await p.evaluate(() => { const T = TM.M.plates, s = JSON.stringify([T.regions, T.stacked, T.sea, T.open.length, T.front, [...T.seat.values()]]); TM.M.plates = null; TM.laser(); const N = TM.M.plates; return JSON.stringify([N.regions, N.stacked, N.sea, N.open.length, N.front, [...N.seat.values()]]) === s && T !== N; });
    await p.evaluate(() => { window.WAITS = []; let l = performance.now(); window.TICK = setInterval(() => { const n = performance.now(); WAITS.push(n - l); l = n; }, 50); });
    const before = await p.evaluate(() => TM.parts.plates.uuid); await set('lThick', 0.6); await set('lScale', 420);
    const shown = await until(() => !document.getElementById('lWait').hidden), first = await p.evaluate(() => document.getElementById('lCancel').hidden), late = await until(() => !document.getElementById('lCancel').hidden), at = await p.evaluate(() => [document.getElementById('lWait').innerText.replace(/\s+/g, ' '), TM.parts.plates.uuid]), ran = p.workers().length;
    const longest = await p.evaluate(() => { clearInterval(TICK); return Math.round(Math.max(...WAITS)); });
    await p.click('#lCancel'); await p.waitForTimeout(400);
    for (let i = 0; i < 20 && p.workers().length; i++) await p.waitForTimeout(250);   // a browser gives a worker that is busy about two seconds
    const r = await p.evaluate(() => ({ hidden: document.getElementById('lWait').hidden, thick: +document.getElementById('lThick').value, scale: +document.getElementById('lScale').value, plates: !!TM.parts.plates })), left = p.workers().length;
    ok(same && shown && first && late && /Working out the plates \d+ % This takes longer than usual\. Cancel/.test(at[0]) && at[1] === before && ran === 1, `Site Model laser: the plates are worked out beside the page, the same as at once (${at[0]}; longest stop of the page ${longest} ms)`);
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
  ok(!errs.length, `Site Model, the laser page in use: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
