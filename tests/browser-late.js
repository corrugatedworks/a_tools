// Browser checks: OpenStreetMap busy, Sun Study by hand; Precedents. The list of parts is in browser.js.
const { F, json, lat0, LEAF, lng0, ok, page, ROOT, runBtn } = require('./browser-shared.js');

module.exports = async browser => {
  // 8. OpenStreetMap busy (last: it calls the fixture again, which moves the shared random seed) for a moment: the tool waits and tries again instead of falling back; busy for longer:
  //      it draws from the stand-in and redraws when OpenStreetMap answers in the background.
  for (const [failN, wait, label] of [[3, 60000, 'waits'], [6, 0, 'redraws']]) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(([s, els, wait]) => { localStorage.setItem('atools.site', JSON.stringify(s)); window.ATOOLS_OSM_WAIT = wait; window.ATOOLS_OSM_RETRY = 400;
      window.ATData = { fallback: async () => ({ elements: els.filter((_, i) => i % 3 === 0), fallback: 'openfreemap' }), mergeBuildings: async j => j }; }, [{ lat: lat0, lng: lng0, name: 'Kadıköy' }, F.osm().elements, wait]);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    let calls = 0; const full = F.osm();
    await p.route('**/*', r => { const u = r.request().url();
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' }); if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (/overpass|interpreter/.test(u)) return ++calls <= failN ? r.fulfill({ status: 504, body: '' }) : json(r, full);
      if (u.startsWith('file:')) return r.continue(); return r.abort(); });
    await p.goto(ROOT + 'tools/urban-map/index.html'); await p.waitForTimeout(400);
    await runBtn(p).catch(e => p.errs.push(e.message));
    const first = await p.evaluate(() => ({ fb: data && data.fallback || null, n: data && data.buildings.length, toast: (document.getElementById('atToast') || {}).textContent || '' }));
    const noteBefore = await p.evaluate(() => document.getElementById('osmNote').hidden ? '' : document.getElementById('osmNote').textContent);
    await p.waitForTimeout(label === 'redraws' ? 2500 : 0);
    const kept = await p.evaluate(() => data && data.fallback || null), hasBtn = !!(await p.$('#osmUpdate'));
    if (hasBtn) { await p.click('#osmUpdate'); await p.waitForTimeout(200); }
    const after = await p.evaluate(() => ({ fb: data && data.fallback || null, n: data && data.buildings.length, st: document.getElementById('status').textContent, note: !document.getElementById('osmNote').hidden }));
    if (label === 'waits') ok(!first.fb && first.n > 100 && calls === 4 && !p.errs.length, `OpenStreetMap busy for a moment: the Urban Map waits and tries again rather than drawing from the stand-in (${calls} requests, ${first.n} buildings, "${first.toast.slice(0, 50)}")`);
    else ok(first.fb === 'openfreemap' && /less detail/.test(noteBefore) && kept === 'openfreemap' && hasBtn && !after.fb && after.n > first.n && /OpenStreetMap\)/.test(after.st) && !after.note && !p.errs.length, `OpenStreetMap busy for longer: the Urban Map draws from the stand-in (${first.n} buildings) and says so in the card; when OpenStreetMap answers it keeps the sheets until “Update the sheets” is pressed (${after.n}) ${p.errs.slice(0, 2).join(' ')}`);
    await ctx.close();
  }

  // 9. Sun Study by hand (late: page() calls the fixture, which moves its random seed): pick a mapped building and analyse its facades with the default weather year (the weather
  //      stand-in has no radiation: the analysis still ends, on sun hours); the sun hours square sits on the
  //      building and moves with its corner handle; while drawing, a click on a neighbour places a corner.
  {
    const p = await page(browser, 'tools/sun-study/index.html');
    await p.waitForFunction(() => window.SS && SS.nb.list.length > 0, null, { timeout: 30000 }).catch(e => p.errs.push('neighbours: ' + e.message));
    await p.click('#pick'); await p.waitForFunction(() => /Tap yours/.test(document.getElementById('nbInfo').textContent), null, { timeout: 30000 });
    const pt = await p.evaluate(() => { const r = [...document.querySelectorAll('.leaflet-overlay-pane path[stroke="#1b1b19"]')].map(x => x.getBoundingClientRect()).find(r => r.width > 25 && r.x > 420 && r.x < 900 && r.y > 150 && r.y < 800); return r && [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.click(pt[0], pt[1]); await p.waitForTimeout(500);
    await p.evaluate(() => SS.setMode('facades')); await p.click('#runFacades');
    await p.waitForFunction(() => !document.getElementById('runFacades').disabled, null, { timeout: 60000 }).catch(e => p.errs.push('facades: ' + e.message));
    const fa = await p.evaluate(() => ({ rows: document.querySelectorAll('#tbody tr').length, st: document.getElementById('fStatus').textContent }));
    await p.waitForTimeout(600);   // the facades zoom the map in; let that finish before the next view
    await p.evaluate(() => SS.setMode('hours')); await p.waitForTimeout(900);   // the map zooms to the whole square
    const box = () => p.evaluate(() => { const r = document.querySelector('.box-handle').getBoundingClientRect(), own = [...document.querySelectorAll('.leaflet-overlay-pane path[stroke="#1b1b19"][stroke-width="3"]')][0].getBoundingClientRect(); return { hx: r.x + r.width / 2, hy: r.y + r.height / 2, ox: own.x + own.width / 2, oy: own.y + own.height / 2, at: SS.H.at }; });
    const b0 = await box();
    await p.mouse.move(b0.hx, b0.hy); await p.mouse.down(); await p.mouse.move(b0.hx - 80, b0.hy + 40, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
    const b1 = await box();
    // the square is 200 m: its centre lies as far right and down of the handle as it did before the move
    ok(fa.rows >= 3 && /facades/.test(fa.st) && b1.at && Math.abs(b1.hx - b0.hx + 80) < 3 && !p.errs.length, `Sun Study: a picked building's facades are analysed (${fa.rows} facades: ${fa.st.slice(0, 70)}); the sun hours square moves with its handle ${p.errs.slice(0, 2).join(' ')}`);
    await p.evaluate(() => SS.setMode('shadows')); await p.click('#draw');
    const nbPt = await p.evaluate(() => { const r = [...document.querySelectorAll('.leaflet-overlay-pane path[stroke="#4a4945"], .leaflet-overlay-pane path[stroke="#a09d95"]')].map(x => x.getBoundingClientRect()).find(r => r.width > 20 && r.x > 420 && r.x < 900 && r.y > 150 && r.y < 800); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.click(nbPt[0], nbPt[1]); await p.waitForTimeout(200);
    const corners = await p.evaluate(() => document.querySelectorAll('.leaflet-overlay-pane path[stroke="#c8553d"]').length);
    ok(corners >= 1 && !p.errs.length, `Sun Study: while drawing, a click on a neighbour places a corner and does not pick it (${corners} draft marks)`);
    await p.context().close();
  }

  // 10. Precedents: the map fills the view and the results sit in the card over it; the card's ⤢ makes it cover the
  //     map (the panel stays); while a search runs the button reads Cancel and stops it.
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('**/*', r => { const u = r.request().url();
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' }); if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.includes('query.wikidata.org')) return;   // never answers: the search runs until it is cancelled
      if (u.startsWith('file:')) return r.continue(); return r.abort(); });
    await p.goto(ROOT + 'tools/precedents/index.html'); await p.waitForTimeout(400);
    const lay = await p.evaluate(() => { const m = document.getElementById('pmap').getBoundingClientRect(), c = document.getElementById('rcard').getBoundingClientRect(); return { map: Math.round(m.width), card: Math.round(c.width), leaflet: !!document.querySelector('#pmap.leaflet-container'), panel: Math.round(document.querySelector('.panel').getBoundingClientRect().width) }; });
    await p.click('#rcMax'); await p.waitForTimeout(450);   // the card grows with a short animation
    const max = await p.evaluate(() => Math.round(document.getElementById('rcard').getBoundingClientRect().width)); await p.click('#rcMax'); await p.waitForTimeout(450);
    await p.mouse.click(600, 500); await p.waitForTimeout(200);
    const picked = await p.evaluate(() => [!!localStorage.getItem('atools.site'), document.querySelector('.pl-now').textContent]);
    await p.selectOption('#type', { label: 'Library' }); await p.click('#run'); await p.waitForTimeout(300);
    const during = await p.evaluate(() => document.getElementById('run').textContent);
    await p.click('#run'); await p.waitForTimeout(300);
    const after = await p.evaluate(() => [document.getElementById('run').textContent, document.getElementById('status').textContent]);
    ok(lay.leaflet && lay.map > 900 && lay.card < 420 && max > 900 && lay.panel >= 300 && /^Cancel/.test(during) && /^Find precedents/.test(after[0]) && /cancelled/.test(after[1]) && picked[0] && /^Chosen on the map-?\d/.test(picked[1]) && !p.errs.length,
      `Precedents: the map fills the view with the results card on it (${lay.map} / ${lay.card} px), ⤢ widens the card over the map (${max} px) beside the panel, a tap on the map sets the site ("${picked[1]}"), Find turns into Cancel and stops the search ("${after[1]}") ${p.errs.slice(0, 2).join(' ')}`);
    await ctx.close();
  }
};
