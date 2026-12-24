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
  ok(!errs.length, `Site Model, the laser page in use: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
