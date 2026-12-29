// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, what a building is called (English name / local name) and where its card leads, the window of a
// build folded to a strip, the wheel in a level view, the panel on a phone; the place search takes a city before the province
// of the same name. The list is in browser.js.
const { LL, box, ok, json, page, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, osm } = await place(browser), way = (id, tags, geometry) => osm.elements.push({ type: 'way', id, tags: { building: 'yes', height: '20', ...tags }, geometry });
  osm.elements = osm.elements.filter(e => !(e.geometry && e.tags && e.tags.building));
  way(870001, { name: 'Deneme Kütüphanesi', 'name:en': 'Test Library', wikipedia: 'tr:Deneme Kütüphanesi' }, box(-60, -20, -20, 20));
  way(870002, { name: 'Yalnız Yerel' }, box(20, -20, 60, 20)); way(870003, { name: 'Çarşı', int_name: 'Bazaar', wikidata: 'Q99999999' }, box(-60, 60, -20, 100));
  const p = await open(), wait = ms => p.waitForTimeout(ms);

  // The window of a build: a strip while the page behind can be used, and the whole window again.
  await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await p.waitForSelector('#pHide');
  const w = await p.evaluate(async () => { const f = () => { const c = document.getElementById('progress'), r = c.getBoundingClientRect(); return { h: Math.round(r.height), stop: c.querySelector('[data-do="stop"]').getClientRects().length > 0, behind: !document.elementFromPoint(innerWidth * 0.7, innerHeight * 0.7).closest('#load'), pct: /%/.test(c.innerText), open: document.getElementById('pHide').getAttribute('aria-expanded') }; };
    const a = f(); document.getElementById('pHide').click(); const b = f(); document.getElementById('pHide').click(); const c = f(); return { a, b, c }; });
  ok(w.a.stop && !w.a.behind && w.a.open === 'true' && w.b.h < 90 && !w.b.stop && w.b.behind && w.b.pct && w.b.open === 'false' && w.c.stop && w.c.h === w.a.h, `Site Model: the window of a build folds to a strip of ${w.b.h} px with its per cent, the page behind can be used, and it opens again ${JSON.stringify(w)}`);
  await built(p); await wait(1200);

  // The names and the link, on the card, in the list of names, in the files.
  const at = async (x, y) => { await p.keyboard.press('Escape'); const s = await p.evaluate(([x, y]) => { const v = TM.camera.position.clone().set(x, y, ATTerrain.at(TM.M.T, x, y) - TM.M.zRef + 20).project(TM.camera), r = TM.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y]); await p.mouse.click(...s); await p.waitForSelector('#beM', { timeout: 5000 }).catch(e => errs.push(e.message));
    return p.evaluate(() => { const v = document.getElementById('vInfo'), a = document.getElementById('beLink'), i = v.querySelector('i.loc'); return { text: v.innerText, local: i && i.textContent, slant: i && getComputedStyle(i).fontStyle, link: a && a.href, says: a && a.textContent.trim(), tab: a && a.target + a.rel, line: a && getComputedStyle(a).textDecorationLine }; }); };
  await p.evaluate(() => { TM.job('explore'); TM.setView('plan'); }); await wait(1200);
  const a = await at(-40, 0), b = await at(40, 0), c = await at(-40, 80); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  ok(a.text.includes('Test Library / Deneme Kütüphanesi') && a.local === 'Deneme Kütüphanesi' && a.slant === 'italic' && b.local === 'Yalnız Yerel' && !b.text.includes(' / ') && c.text.includes('Bazaar / Çarşı') && !errs.length,
    `Site Model names: English / local, the local one in italics; the local one alone when there is no English name ${JSON.stringify([a.local, a.slant, b.local, c.local])} ${errs.join(' ')}`);
  ok(/^https:\/\/tr\.wikipedia\.org\/wiki\/Deneme_/.test(a.link) && a.says === 'Read about it on Wikipedia (in Turkish)' && c.link === 'https://www.wikidata.org/wiki/Q99999999' && c.says === 'See it on Wikidata' && b.link === 'https://www.openstreetmap.org/way/870002' && b.says === 'See it on OpenStreetMap' && /_blank.*noopener/.test(a.tab) && a.line === 'none',
    `Site Model names: the button of the card leads to Wikipedia, else Wikidata, else OpenStreetMap ${JSON.stringify([a.link, c.link, b.link])}`);
  const files = await p.evaluate(() => JSON.parse(TM.geoJson()).features.map(f => f.properties.name).filter(Boolean).join('|'));
  ok(/Test Library \/ Deneme Kütüphanesi/.test(files) && /Bazaar \/ Çarşı/.test(files), 'Site Model names: the files have both names too');

  // A level view: a step of the wheel moves the camera and does not turn it, wherever the mouse is.
  await p.keyboard.press('Escape'); await p.evaluate(() => TM.setView('axo')); await wait(1200);
  const cv = await p.evaluate(() => { const r = TM.renderer.domElement.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), pt = (x, y) => [cv[0] + cv[2] * x, cv[1] + cv[3] * y];
  const cam = () => p.evaluate(() => { const c = TM.camera, d = c.getWorldDirection(c.position.clone()); return { d: d.toArray(), p: c.position.toArray() }; }), far = (u, v) => Math.hypot(...u.map((x, i) => x - v[i]));
  await p.mouse.move(...pt(0.5, 0.5)); await p.mouse.down(); await p.mouse.move(...pt(0.52, 0.1), { steps: 6 }); await p.mouse.move(...pt(0.52, 0.02), { steps: 4 }); await p.mouse.up(); await wait(700);
  const c0 = await cam(), turn = [], moved = [];
  for (const q of [[0.25, 0.5], [0.8, 0.45], [0.6, 0.35]]) { const x = await cam(); await p.mouse.move(...pt(...q)); await p.mouse.wheel(0, -200); await wait(700); const y = await cam(); turn.push(far(x.d, y.d)); moved.push(far(x.p, y.p)); }
  ok(Math.abs(c0.d[2]) < 0.25 && Math.max(...turn) < 1e-4 && Math.min(...moved) > 1, `Site Model mouse: in a level view the wheel comes nearer (${moved.map(x => Math.round(x) + ' m').join(', ')}) and does not turn the view (${Math.max(...turn).toExponential(1)})`);

  // A phone: each step opens the panel, with the model above it, also after the panel was shut or pulled.
  await p.setViewportSize({ width: 375, height: 740 }); await wait(400);
  const bad = [];
  for (const was of ['shut', 'tall', 'low']) for (const j of ['report', 'export', 'explore']) {
    await p.evaluate(w => { document.getElementById('app').classList.toggle('shut', w === 'shut'); if (w !== 'shut') document.documentElement.style.setProperty('--sh2', w === 'tall' ? '518px' : '120px'); }, was); await p.click(`#jobs [data-job="${j}"]`); await wait(350);
    const s = await p.evaluate(() => ({ panel: document.getElementById('panel').offsetHeight, model: document.getElementById('stage').offsetHeight })); if (!(s.panel > 250 && s.model > 250)) bad.push([was, j, s]);
  }
  await p.click('#jobs [data-job="explore"]'); await wait(300); const still = await p.evaluate(() => !document.getElementById('app').classList.contains('shut'));
  ok(!bad.length && still, `Site Model on a phone: View, Report and Export open the panel each time and leave the model in sight ${JSON.stringify(bad)}`);
  await ctx.close();

  // The place search: a province and a city with one name, in the answers of both services.
  const h = await page(browser, 'index.html'), rows = { nominatim: [{ name: 'Sinop', addresstype: 'province', lat: '41.6', lon: '34.9', display_name: 'Sinop, Türkiye', boundingbox: ['41.2', '42.1', '34.2', '35.5'] }, { name: 'Sinop', addresstype: 'city', lat: '42.0266', lon: '35.1512', display_name: 'Sinop, Sinop Merkez, Sinop, Türkiye', boundingbox: ['41.9', '42.1', '35.0', '35.2'] }],
    photon: { features: [{ geometry: { coordinates: [34.9, 41.6] }, properties: { name: 'Sinop', osm_value: 'administrative', type: 'state', extent: [34.2, 42.1, 35.5, 41.2] } }, { geometry: { coordinates: [35.1512, 42.0266] }, properties: { name: 'Sinop', osm_value: 'city', type: 'city', state: 'Sinop', extent: [35.0, 42.1, 35.2, 41.9] } }] } };
  let down = false; await h.route(/nominatim\.openstreetmap\.org/, r => (down ? r.fulfill({ status: 403, body: '' }) : json(r, rows.nominatim))); await h.route(/photon\.komoot\.io/, r => json(r, rows.photon));
  const find = () => h.evaluate(() => ATools.geocode('Sinop').then(x => [x.lat, x.lng, x.name])), n = await find(); down = true; await h.reload(); const f = await find();
  ok(n[0] === 42.0266 && f[0] === 42.0266, `Place search: the city of Sinop comes before the province, from both services ${JSON.stringify([n, f])}`); await h.context().close();
};
