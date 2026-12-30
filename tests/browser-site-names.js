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
  osm.elements.push({ type: 'relation', id: 870004, tags: { type: 'multipolygon', building: 'stadium', name: 'Halka', height: '24' }, members: [{ type: 'way', ref: 1, role: 'outer', geometry: box(10, 60, 180, 190) }, { type: 'way', ref: 2, role: 'inner', geometry: box(45, 92, 145, 158) }] });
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

  // A choice on the card shows what is chosen and takes itself back, so no Undo button comes with it; a new height has one.
  await p.keyboard.press('Escape'); await at(25, 125); const undo = () => p.evaluate(() => { const u = document.getElementById('beUndo'); return !!u && u.getClientRects().length > 0; });
  const u0 = await undo(); await p.selectOption('#bfShape', 'r'); const u1 = await undo(); await p.selectOption('#bfShape', ''); const u2 = await undo(); await p.fill('#beM', '30'); await p.press('#beM', 'Enter'); const u3 = await undo(); await p.evaluate(() => { TM.undo(); TM.undo(); TM.undo(); });
  ok(!u0 && !u1 && !u2 && u3, `Site Model card: the roof of a stadium is switched on and off without an Undo button, a new height has one (${[u0, u1, u2, u3]})`);

  // The card stays off the view bar, also when it grows and in a low window.
  const over = []; for (const height of [900, 560]) { await p.setViewportSize({ width: 1366, height }); await wait(300); await p.evaluate(() => TM.setView('plan')); await wait(900); await at(-40, -15); for (const more of [0, 300]) { await p.evaluate(h => { document.querySelector('#vInfo .facts').style.paddingBottom = h + 'px'; }, more); await wait(200);
    over.push(await p.evaluate(() => Math.round(document.getElementById('bar').getBoundingClientRect().top - document.getElementById('vInfo').getBoundingClientRect().bottom))); } }
  await p.setViewportSize({ width: 1366, height: 900 }); await wait(300);
  ok(over.every(d => d >= 0), `Site Model card: it leaves the view bar free, also when it grows and in a low window (${over.join(', ')} px between them)`);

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

  // The closed parts of the Place page say what is set inside; the note on the map lies at the lower left and covers nothing.
  const sum = () => p.evaluate(() => ['gDataS', 'gAdvS'].map(i => document.getElementById(i).textContent)), sums = [], hits = [];
  for (const [width, height] of [[375, 740], [740, 375], [1366, 900]]) {
    await p.setViewportSize({ width, height }); await p.evaluate(() => TM.job('place')); await wait(500);
    const m = await p.evaluate(() => { const q = [...document.querySelectorAll('#pick .at-auto, #pick .leaflet-control-scale, #pick .leaflet-control-zoom, #pick .leaflet-control-attribution, #mapBar, #backModel')].filter(e => e.getClientRects().length), n = q.find(e => e.matches('.at-auto')), r = n.getBoundingClientRect(), g = document.getElementById('stage').getBoundingClientRect();
      return { left: Math.round(r.left - g.left), inside: r.right <= g.right && r.bottom <= g.bottom, on: q.filter(e => { const x = e.getBoundingClientRect(); return e !== n && Math.min(x.right, r.right) - Math.max(x.left, r.left) > 1 && Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top) > 1; }).length }; });
    if (m.left || !m.inside || m.on) hits.push([width, m]);
  }
  ok(!hits.length, `Site Model: the note on the map lies at its lower left and covers no button, on a phone, on its side and on a wide screen ${JSON.stringify(hits)}`);
  const click = s => p.evaluate(s => document.querySelector(s).click(), s);
  await click('#detail [data-v="801"]'); sums.push(await sum()); await click('#dBathy'); await click('#detail [data-v="401"]'); await click('#ground [data-v="bare"]'); sums.push(await sum()); await click('#rPads'); await click('#dTrees'); await click('#dHist'); sums.push(await sum());
  ok(sums[0].join('|') === 'without ground under the sea|Fine' && sums[1].join('|') === 'everything|Standard, bare ground' && /^\d+ of \d+\|Standard, bare ground, other changes$/.test(sums[2].join('|')), `Site Model: the lines of “What to load” and “Advanced settings” say what is set ${JSON.stringify(sums)}`);
  await ctx.close();

  // The place search: a province and a city with one name, in the answers of both services.
  const h = await page(browser, 'index.html'), rows = { nominatim: [{ name: 'Sinop', addresstype: 'province', lat: '41.6', lon: '34.9', display_name: 'Sinop, Türkiye', boundingbox: ['41.2', '42.1', '34.2', '35.5'] }, { name: 'Sinop', addresstype: 'city', lat: '42.0266', lon: '35.1512', display_name: 'Sinop, Sinop Merkez, Sinop, Türkiye', boundingbox: ['41.9', '42.1', '35.0', '35.2'] }],
    photon: { features: [{ geometry: { coordinates: [34.9, 41.6] }, properties: { name: 'Sinop', osm_value: 'administrative', type: 'state', country: 'Türkiye', extent: [34.2, 42.1, 35.5, 41.2] } }, { geometry: { coordinates: [35.1512, 42.0266] }, properties: { name: 'Sinop', osm_value: 'city', type: 'city', state: 'Sinop', country: 'Türkiye', extent: [35.0, 42.1, 35.2, 41.9] } }, { geometry: { coordinates: [35.14, 42.024] }, properties: { name: 'Sinop Kalesi', osm_value: 'castle', type: 'house', city: 'Sinop', country: 'Türkiye' } }] } };
  let down = false; await h.route(/nominatim\.openstreetmap\.org/, r => (down ? r.fulfill({ status: 403, body: '' }) : json(r, rows.nominatim))); await h.route(/photon\.komoot\.io/, r => json(r, rows.photon));
  const find = () => h.evaluate(() => ATools.geocode('Sinop').then(x => [x.lat, x.lng, x.name])), n = await find(); down = true; await h.reload(); const f = await find();
  ok(n[0] === 42.0266 && f[0] === 42.0266, `Place search: the city of Sinop comes before the province, from both services ${JSON.stringify([n, f])}`);
  await h.context().close();

  // Suggestions while a place is typed: from Photon only, after a pause, by keys and by touch, on three pages.
  for (const [name, tool, width] of [['Climate', 'climate', 1366], ['Urban Analysis', 'urban-map', 1366], ['Site Model', 'terrain-model', 1366], ['Site Model on a phone', 'terrain-model', 375]]) {
    const own = tool === 'terrain-model' && await place(browser), s = own ? await own.open() : await page(browser, `tools/${tool}/index.html`, { osm: null }); let nom = 0, pho = 0, dead = false;
    await s.route(/nominatim\.openstreetmap\.org/, r => { nom++; return json(r, rows.nominatim); }); await s.route(/photon\.komoot\.io/, r => { pho++; return dead ? r.abort() : json(r, rows.photon); });
    await s.setViewportSize({ width, height: 740 }); await s.waitForTimeout(500); await s.evaluate(() => { const d = document.getElementById('dlg'); if (d && d.open) d.close(); const c = document.getElementById('change'); if (c && !c.hidden) c.click(); });
    const box = s.locator('#q'), see = () => s.evaluate(() => { const e = document.querySelector('.at-suggest'), r = e.getBoundingClientRect(), o = [...e.querySelectorAll('[role=option]')]; return { on: !e.hidden, rows: o.map(x => x.innerText.replace(/\n/g, ' | ')), sel: o.findIndex(x => x.getAttribute('aria-selected') === 'true'), fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, front: !e.hidden && e.contains(document.elementFromPoint(r.left + 20, r.top + 15)) }; }), site = () => s.evaluate(() => ATools.getSite().lat);
    const type = async t => { await box.fill(''); await box.pressSequentially(t, { delay: 30 }); await s.waitForTimeout(550); };
    await box.click(); await type('Si'); const few = pho; await type('41.2, 29.1'); const num = pho; await type('Sinop'); const a = await see(), once = pho;
    if (process.env.SHOT) await s.screenshot({ path: process.env.SHOT.replace('.png', `-${tool}-${width}.png`) });
    await box.press('Escape'); const b = await see(); await type('Sinop'); await box.press('ArrowDown'); await box.press('ArrowDown'); const c = await see(); await box.press('ArrowUp'); await box.press('Enter'); await s.waitForTimeout(300); const k = [await site(), (await see()).on, nom];
    await s.evaluate(() => { const c = document.getElementById('change'); if (c && !c.hidden) c.click(); }); await box.click(); await type('Sinop'); await s.locator('.at-suggest [role=option]').nth(1).click(); await s.waitForTimeout(300); const t = [await site(), (await see()).on];
    await s.evaluate(() => { const c = document.getElementById('change'); if (c && !c.hidden) c.click(); }); dead = true; await box.click(); await type('Sinop'); const d = await see(), quiet = nom; await box.press('Enter'); await s.waitForTimeout(500); const e = [await site(), nom];
    ok(!few && !num && once === 1 && a.on && a.fits && a.front && a.rows.length === 2 && a.rows[0] === 'Sinop | Türkiye' && a.rows[1] === 'Sinop Kalesi | Sinop, Türkiye' && a.sel === -1 && !b.on && c.sel === 1 && k[0] === 42.0266 && !k[1] && t[0] === 42.024 && !t[1] && !quiet && !d.on && e[0] === 42.0266 && e[1] === 1,
      `Place suggestions, ${name}: from three letters on, one request to Photon after a pause and none to Nominatim, the city first, by the keys and by a tap, Escape closes, without Photon Enter still searches ${JSON.stringify({ few, num, once, a, b: b.on, c: c.sel, k, t, quiet, d: d.on, e })}`);
    await (own ? own.ctx : s.context()).close();
  }
};
