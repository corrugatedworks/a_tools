// Browser checks: what the tools share. The place in the panel (assets/lib/place.js), the area, the link, a phone, and what the
// maps say about things that are only estimated. The list of parts is in browser.js.
const { box, F, ok, page } = require('./browser-shared.js');
const PICKERS = ['climate', 'site-sheet', 'precedents'];

module.exports = async browser => {
  // 1. A tap on the map asks before the place moves; coordinates can be typed; a failed search says so without a window.
  {
    const p = await page(browser, 'tools/precedents/index.html'), at = () => p.evaluate(() => ATools.getSite()), s0 = await at(), asked = []; await p.evaluate(() => pmap.setView([site.lat, site.lng], 16, { animate: false }));
    p.on('dialog', d => { asked.push(d.message()); d.dismiss(); });
    const m = await (await p.$('#pmap')).boundingBox(), tap = () => p.mouse.click(m.x + m.width / 3, m.y + m.height / 2 + 40);
    await tap(); await p.waitForSelector('.pl-move'); const s1 = await at(); await p.click('.pl-move'); const s2 = await at(); await p.waitForFunction(() => !document.querySelector('.pl-move'));
    ok(s1.lat === s0.lat && s2.lat !== s0.lat && s2.name === s0.name && await p.evaluate(() => site.lat === ATools.getSite().lat), `Place: a tap on the map asks first, then the place moves and keeps the name it is near (${s0.lat} → ${s1.lat} → ${s2.lat.toFixed(5)})`);
    const go = async t => { await p.fill('#q', t); await p.click('#go'); await p.waitForFunction(() => !document.getElementById('go').disabled); return [await p.textContent('.pl-msg'), await at()]; };
    const far = await go('91, 20'), good = await go('37.3131, 40.7350'), none = await go('Nowhere');
    ok(/not on the map/.test(far[0]) && far[1].lat === s2.lat && !good[0] && good[1].lat === 37.3131 && good[1].lng === 40.735 && !good[1].name && /did not answer/.test(none[0]) && none[1].lat === 37.3131 && !asked.length, `Place: typed coordinates move it, wrong ones and a failed search say why ("${none[0]}")`);
    ok(await p.textContent('.pl-now b') === 'Chosen on the map' && await p.textContent('.pl-now button') === '37.31310, 40.73500', 'Place: the panel shows the name and the coordinates');
    await p.context().close();
  }
  for (const t of PICKERS) {
    const p = await page(browser, `tools/${t}/index.html`), r = await p.evaluate(() => ({ now: (document.querySelector('.pl-now b') || {}).textContent, link: !!document.querySelector('.link-btn') }));
    ok(/Kadıköy/.test(r.now) && r.link && !p.errs.length, `Place: ${t} has the shared place and "Copy link" ${p.errs.slice(0, 2).join(' ')}`); await p.context().close();
  }

  // 2. A link opens the page with the same place, area, view and settings, and the parcel in it does not replace your own.
  {
    const p = await page(browser, 'tools/climate/index.html'), read = q => q.evaluate(() => ({ year: document.getElementById('year').value, at: ATools.getSite(), area: ATools.getArea() }));
    const url = await p.evaluate(() => { ATools.setArea('c250'); const y = document.getElementById('year'); y.selectedIndex = 3; return ATools.link(); }), a = await read(p);
    const q = await page(browser, 'tools/climate/index.html' + url.slice(url.indexOf('#')), { site: { lat: 10, lng: 10, name: 'Elsewhere' } }), b = await read(q);
    ok(/^20/.test(a.year) && b.year === a.year && b.area === 'c250' && b.at.name === a.at.name && Math.abs(b.at.lat - a.at.lat) < 1e-4 && !q.errs.length, `Link: the place, the area and the settings come with it (${JSON.stringify(b)}) ${q.errs.slice(0, 2).join(' ')}`);
    await p.context().close(); await q.context().close();
    const z = await page(browser, 'tools/zoning/index.html#at=41.00000,29.00000&parcel=41,29;41,29.0003;41.0003,29.0003&_W=33&_plotMode=1'), c = await z.evaluate(() => [document.getElementById('W').value, poly && poly.length, localStorage.getItem('atools.parcel')]);
    ok(c[0] === '33' && c[1] === 3 && c[2] === null && !z.errs.length, `Link: Zoning opens the parcel of a link without keeping it (${JSON.stringify(c)}) ${z.errs.slice(0, 2).join(' ')}`); await z.context().close();
    const bad = await page(browser, 'tools/climate/index.html#at=999,abc&n=x&area=zz&view=<b>'); ok(await bad.evaluate(() => ATools.getSite().lat === 41 || /Kadıköy/.test(ATools.getSite().name)) && !bad.errs.length, 'Link: a broken one leaves the place alone'); await bad.context().close();
  }

  // 3. An area chosen in the Urban Analysis is the area of the Site Model, and the other way round; a polygon stays with its place.
  {
    const p = await page(browser, 'tools/urban-map/index.html'); await p.click('#shape [data-v=circle]'); await p.click('#size [data-v="2000"]');
    const u = p.url(), sm = async () => { await p.goto(u.replace(/urban-map.*/, 'terrain-model/index.html')); await p.waitForFunction(() => window.TM && TM.setArea, null, { timeout: 20000 }).catch(() => {}); return p.evaluate(() => window.TM ? TM.area : 'no page'); };
    const code = await p.evaluate(() => ATools.getArea()), poly = await p.evaluate(() => { ATools.setArea('p-200,-200;250,-200;0,300'); const a = ATools.getArea(), s = ATools.getSite(); ATools.setSite({ ...s, lat: s.lat + 0.01 }); const b = ATools.getArea(); ATools.setSite(s); return [a, b, ATools.getArea()]; });
    ok(code === 'c1000' && poly[0] && !poly[1] && poly[2] === poly[0], `Area: kept for the other tools, a polygon only for its own place (${code}, ${JSON.stringify(poly)})`);
    // The browser writes localStorage a moment after the page does; a page that opens in the same instant can still find it empty.
    await p.waitForTimeout(500); await p.goto(u); const back = await p.evaluate(() => AREA), kept = await p.evaluate(() => [localStorage.getItem('atools.area'), localStorage.getItem('atools.site')]); ok(back.t === 'poly' && back.p.length === 3, `Area: the Urban Analysis starts with the area that was kept (${JSON.stringify(back)})${back.t === 'poly' ? '' : ' storage: ' + JSON.stringify(kept)}`);
    await p.context().close();
  }

  // 4. A use that is not the building's own is marked as an estimate; a church in a garden is a church, a mural is no landmark.
  {
    const osm = { elements: [{ type: 'way', id: 1, tags: { landuse: 'residential' }, geometry: box(-240, -240, 240, 240) }, { type: 'way', id: 2, tags: { building: 'yes' }, geometry: box(0, 0, 20, 20) }, { type: 'way', id: 3, tags: { building: 'apartments' }, geometry: box(40, 0, 60, 20) },
      { type: 'way', id: 4, tags: { building: 'yes', amenity: 'place_of_worship', religion: 'christian', leisure: 'garden', name: 'Test Church' }, geometry: box(80, 0, 100, 20) }, { type: 'way', id: 5, tags: { tourism: 'artwork', artwork_type: 'mural', name: 'Test Mural' }, geometry: box(120, 0, 122, 20) }, { type: 'way', id: 6, tags: { highway: 'residential' }, geometry: box(-100, -50, 100, -49).slice(0, 2) }] };
    const p = await page(browser, 'tools/urban-map/index.html', { osm }); await p.click('#run'); await p.waitForFunction(() => !!data, null, { timeout: 30000 });
    const r = await p.evaluate(() => ({ g: data.buildings.map(b => !!b.guess), n: data.N.guess, row: rowsOf('landuse').groups[0].rows.some(x => /estimated/.test(x.label)), note: rowsOf('landuse').notes.some(t => /33 % of the buildings have no use of their own/.test(t)), marks: data.marks.map(m => m.name + ': ' + m.kind), geo: /"use_estimated":true/.test(geoText()) }));
    ok(r.n === 1 && r.g.filter(Boolean).length === 1 && r.row && r.note && r.geo && r.marks.join() === 'Test Church: church', `Urban Analysis: an estimated use is said and drawn as one, landmarks have the right kind (${JSON.stringify(r)})`);
    await p.context().close();
  }

  // Coordinates as people write them, one reader for every search box.
  {
    const p = await page(browser, 'tools/climate/index.html', { osm: { elements: [] } });   // no new random scene: the parts after keep theirs
    const r = await p.evaluate(() => ['41.01, 28.97', '49°57′35.43″K, 15°17′23.56″D', 'S 33.865 W 151.2', '15°17′E 49°57′N', '49°57′N, 15°17′O', '100, 20', 'Kadıköy', '49,95984 15,28988', '49 57 35 N 15 17 23 E', 'N 49 57 35 E 15 17 23', '41,29'].map(q => { const c = ATools.parseCoords(q); return !c ? 'name' : c.error ? (/letter O/.test(c.error) ? 'O' : 'off') : c.lat.toFixed(4) + ' ' + c.lng.toFixed(4); }));
    ok(r.join() === '41.0100 28.9700,49.9598 15.2899,-33.8650 -151.2000,49.9500 15.2833,O,off,name,49.9598 15.2899,49.9597 15.2897,49.9597 15.2897,41.0000 29.0000', `Search: coordinates in degrees, minutes and seconds, with letters; O is not guessed (${r.join()})`);
    await p.context().close();
  }

  // 5. On a phone nothing is wider than the screen, what is touched is at least 40 px high, and the map is on the first screen.
  for (const t of ['climate', 'site-sheet', 'urban-map', 'zoning', 'precedents']) {
    const p = await page(browser, `tools/${t}/index.html`); await p.setViewportSize({ width: 393, height: 760 }); await p.reload(); await p.waitForTimeout(300);
    const r = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, bar: document.querySelector('.topbar').scrollWidth - innerWidth, map: (e => (e ? Math.round(e.getBoundingClientRect().top) : null))(document.querySelector('.leaflet-container')),
      low: [...document.querySelectorAll('.topbar button:not(.theme-btn), .tool button, .tool select, .tool input')].filter(e => e.getClientRects().length && !/checkbox|radio|range|file/.test(e.type) && !e.closest('p') && e.id !== 'pull' && e.getBoundingClientRect().height < 40).map(e => e.id || e.className || e.textContent.slice(0, 12)) }));
    ok(r.wide <= 0 && r.bar <= 0 && !r.low.length && (/zoning|climate|site-sheet/.test(t) || (r.map != null && r.map < 300)), `Phone: ${t} fits and can be touched (${JSON.stringify(r)})`);
    // A message is seen: nothing lies over it (it lets the finger through, so it is made solid to ask).
    const top = await p.evaluate(async () => { ATools.toast('A message'); const e = document.getElementById('atToast'); e.style.pointerEvents = 'auto'; await new Promise(f => setTimeout(f, 400)); const q = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); });
    ok(top, `Phone: a message in ${t} is not hidden by the panel`); await p.context().close();
  }
};
