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
  const open = async (site, answer, hash = '') => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); if (site) await ctx.addInitScript(s => { if (!localStorage.getItem('atools.site')) localStorage.setItem('atools.site', JSON.stringify(s)); }, site);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('**/*', r => { const u = r.request().url();
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' }); if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.startsWith('file:')) return r.continue(); return answer(r, u); });
    await p.goto(ROOT + 'tools/precedents/index.html' + hash); await p.waitForTimeout(400); return p;
  };
  {
    const p = await open(null, (r, u) => (u.includes('query.wikidata.org') ? undefined : r.abort()));   // Wikidata never answers: the search runs until it is cancelled
    const lay = await p.evaluate(() => { const m = document.getElementById('pmap').getBoundingClientRect(), c = document.getElementById('rcard').getBoundingClientRect(); return { map: Math.round(m.width), card: Math.round(c.width), leaflet: !!document.querySelector('#pmap.leaflet-container'), panel: Math.round(document.querySelector('.panel').getBoundingClientRect().width) }; });
    await p.click('#rcMax'); await p.waitForTimeout(450);   // the card grows with a short animation
    const max = await p.evaluate(() => Math.round(document.getElementById('rcard').getBoundingClientRect().width)); await p.click('#rcMax'); await p.waitForTimeout(450);
    await p.mouse.click(600, 500); await p.waitForTimeout(300);
    const picked = await p.evaluate(() => [!!localStorage.getItem('atools.site'), document.querySelector('.pl-now').textContent, pmap.getBounds().contains(L.latLng(site.lat, site.lng).toBounds(4000)) && pmap.getZoom() > 11]);
    const during = await p.evaluate(() => document.getElementById('run').textContent);   // it starts by itself when the place is chosen
    await p.click('#run'); await p.waitForTimeout(300);
    const after = await p.evaluate(() => [document.getElementById('run').textContent, document.getElementById('status').textContent]);
    ok(lay.leaflet && lay.map > 900 && lay.card < 420 && max > 900 && lay.panel >= 300 && /^Cancel/.test(during) && /^Find buildings/.test(after[0]) && /cancelled/.test(after[1]) && picked[0] && /^Chosen on the map-?\d/.test(picked[1]) && picked[2] && !p.errs.length,
      `Precedents: the map fills the view with the results card on it (${lay.map} / ${lay.card} px), ⤢ widens the card over the map (${max} px) beside the panel, a tap on the map sets the site ("${picked[1]}"), shows its surroundings and starts the search; Cancel stops it ("${after[1]}") ${p.errs.slice(0, 2).join(' ')}`);
    await p.context().close();
  }
  // 11. Precedents around the site: what makes a building worth a look, the right names and years, OpenStreetMap and Wikipedia
  //     added to the same buildings; the map does not move for a search, a sorting or results far away; the link keeps the choices.
  {
    const S = { lat: lat0, lng: lng0, name: 'Kadıköy' }, U = 'http://www.wikidata.org/entity/', D = 'http://www.wikidata.org/prop/direct/', uri = v => ({ type: 'uri', value: v }), lit = (v, l) => ({ type: 'literal', value: v, ...(l ? { 'xml:lang': l } : {}) });
    // Q1 a school by an architect, from a competition; Q2 a mosque with a Turkish name only; Q3 a library whose institution is from 1607; Q4 a company; Q5 an office block; Q6 a library far away.
    const at = { Q1: 0.004, Q2: 0.002, Q3: 0.006, Q4: 0.001, Q5: 0.003, Q6: 30 }, F1 = [['Q1', 'P31', 'Q3914'], ['Q1', 'P84', 'Q900'], ['Q1', 'P571', '1960-01-01T00:00:00Z'], ['Q2', 'P31', 'Q32815'], ['Q2', 'P31', 'Q12377751'], ['Q2', 'P571', '1612-01-01T00:00:00Z'], ['Q3', 'P31', 'Q7075'], ['Q3', 'P84', 'Q900'], ['Q3', 'P571', '1607-01-01T00:00:00Z'], ['Q4', 'P31', 'Q4830453'], ['Q5', 'P31', 'Q1021645'], ['Q6', 'P31', 'Q7075'], ['Q6', 'P84', 'Q900'], ['Q6', 'P571', '1995-01-01T00:00:00Z']];
    const names = { Q1: 'Test School', Q3: 'Test Library', Q4: 'Test Company', Q5: 'Test Office', Q6: 'Far Library' }, label = { Q900: 'Test Architect', Q3914: 'school', Q32815: 'mosque', Q12377751: 'building or structure under construction', Q7075: 'library', Q1021645: 'office building', Q4830453: 'business', Q43: 'Turkey' };
    const answer = (r, u) => {
      const rows = b => json(r, { results: { bindings: b } }), q = u.includes('query.wikidata.org') ? new URL(u).searchParams.get('query') : '';
      if (q) {
        const far = !/wikibase:around/.test(q), ids = Object.keys(at).filter(i => (i === 'Q6') === far);
        if (/ORDER BY DESC\(\?sl\)/.test(q)) return rows([{ b: uri(U + 'Q6'), sl: lit('9') }]);
        if (/SELECT \?b \?p \?v/.test(q)) return rows(ids.flatMap(i => [{ b: uri(U + i), p: uri(D + 'P625'), v: lit(`Point(${lng0} ${lat0 + at[i]})`) }, { b: uri(U + i), p: uri(D + 'P17'), v: uri(U + 'Q43') }, ...F1.filter(f => f[0] === i).map(f => ({ b: uri(U + i), p: uri(D + f[1]), v: /^Q/.test(f[2]) ? uri(U + f[2]) : lit(f[2]) }))]));
        if (/SELECT \?b \?sl \?n/.test(q)) return rows(ids.map(i => ({ b: uri(U + i), sl: lit('3'), ...(names[i] ? { n: lit(names[i], 'en') } : {}) })));
        if (/\?t \?r WHERE/.test(q)) return rows(['Q3914', 'Q32815', 'Q12377751', 'Q7075', 'Q1021645'].filter(t => q.includes('wd:' + t + ' ')).map(t => ({ t: uri(U + t), r: uri(U + 'Q41176') })));
        if (/P424/.test(q)) return rows([{ c: lit('tr') }]);
        if (/\?x \?l \?bo/.test(q)) return rows(/IN \("en"/.test(q) ? Object.keys(label).filter(i => q.includes('wd:' + i + ' ')).map(i => ({ x: uri(U + i), l: lit(label[i], 'en'), ...(i === 'Q900' ? { bo: lit('1920-01-01T00:00:00Z') } : {}) })) : [{ x: uri(U + 'Q2'), l: lit('Moschee', 'de') }, { x: uri(U + 'Q2'), l: lit('Deneme Camii', 'tr') }]);
        return rows([]);
      }
      if (/interpreter/.test(u)) return json(r, { elements: [{ type: 'way', id: 7, center: { lat: lat0 + 0.0021, lon: lng0 }, tags: { historic: 'yes', name: 'DENEME CAMİİ', architect: 'Mimar Deneme' } }, { type: 'way', id: 8, center: { lat: lat0 + 0.005, lon: lng0 }, tags: { historic: 'tomb', heritage: '2', name: 'Test Tomb' } }, { type: 'node', id: 9, lat: lat0, lon: lng0, tags: { historic: 'memorial', name: 'Test Plaque' } }] });
      if (/wikipedia\.org\/w\/api/.test(u)) return json(r, { query: { pages: { 1: { title: 'Test Okulu', pageprops: { wikibase_item: 'Q1' } } } } });
      return r.abort();
    };
    const p = await open(S, answer), ready = () => p.waitForFunction(() => started && search === null, null, { timeout: 20000 }); await ready();
    const list = () => p.evaluate(() => sorted().map(i => [i.name, i.architects, i.year, i.yearKind, i.type, i.kinds.join('+')].join('|'))), view = () => p.evaluate(() => [pmap.getCenter().lat, pmap.getCenter().lng, pmap.getZoom()].join());
    const v0 = await view(), a = await list(), st = await p.textContent('#status'); await p.selectOption('#sort', 'old'); await p.click('[data-kind=other]'); const n1 = (await list()).length;
    await p.selectOption('#type', { label: 'Office building' }); const link = await p.evaluate(() => { setArch({ id: 'Q900', label: 'Test Architect' }); return ATools.link(); }); await p.evaluate(() => setArch(null));
    await p.click('#where [data-v=world]'); await p.selectOption('#type', { label: 'Library' }); await p.click('#run'); await ready(); const w = await list(), v1 = await view();
    ok(a.join(' / ') === 'Deneme Camii|Mimar Deneme|1612|Built or founded|mosque|arch+hist / Test School|Test Architect|1960|Built|school|arch+prize / Test Tomb||||tomb|listed+hist / Test Library|Test Architect|1607|First dated|library|arch+hist' && n1 === 5 && /^4 buildings worth a look within 2 km, and 1 other\./.test(st) && !p.errs.length, `Precedents around the site: the nearest first, with local names, one entry for a building known to both sources, no company, no plaque, and a founding year that is not called the year of the building (${a.join(' / ')}; "${st}") ${p.errs.slice(0, 2).join(' ')}`);
    ok(v0 === v1 && w.length === 1 && /^Far Library/.test(w[0]) && !(await p.isVisible('#kinds')), `Precedents: the map stays where it is for a sorting, a kind that is switched on and a search in the whole world (${v0} → ${v1}; ${w})`);
    const p2 = await open(null, answer, link.slice(link.indexOf('#'))); await p2.waitForFunction(() => started && search === null, null, { timeout: 20000 });
    const l2 = await p2.evaluate(() => [picked.arch && picked.arch.label, $('type').selectedOptions[0].textContent, on.other, $('sort').value, site.name].join()); ok(l2 === 'Test Architect,Office building,true,old,Kadıköy' && !p2.errs.length, `Precedents: a link keeps the chosen architect, the type, the kinds and the order (${l2}) ${p2.errs.slice(0, 2).join(' ')}`);
    await p.context().close(); await p2.context().close();
  }
};
