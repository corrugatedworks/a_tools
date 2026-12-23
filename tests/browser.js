// Browser regression checks with all network calls mocked. Run: node tests/browser.js
// Needs Playwright with Chromium, plus leaflet and earcut from npm (see tests/package.json).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const F = require('./fixtures/dense.js'), ROOT = 'file://' + path.join(__dirname, '..') + '/';
const LEAF = path.dirname(require.resolve('leaflet/dist/leaflet.js')), EARCUT = require.resolve('earcut/dist/earcut.min.js');
const { lat0, lng0 } = F, [kx0, ky0] = require('./fixtures/utm.js').mpd(lat0), mLat = 1 / ky0, mLng = 1 / kx0;
const LL = ([x, y]) => ({ lat: lat0 + y * mLat, lon: lng0 + x * mLng });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(LL);
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const json = (r, o) => r.fulfill({ body: JSON.stringify(o), contentType: 'application/json' });

// Climate projection 1991–2050 warming 0.04 °C a year, and three months of air quality (PM2.5 over the WHO guideline).
const FUT = (() => { const time = [], tm = [], tx = [], pr = []; for (let d = Date.UTC(1991, 0, 1); d <= Date.UTC(2050, 11, 31); d += 864e5) { const t = new Date(d), y = t.getUTCFullYear(), doy = (d - Date.UTC(y, 0, 1)) / 864e5, base = 15 + 0.04 * (y - 1991) - 10 * Math.cos(2 * Math.PI * doy / 365);
  time.push(t.toISOString().slice(0, 10)); tm.push(+base.toFixed(1)); tx.push(+(base + 7).toFixed(1)); pr.push(doy % 7 ? 0 : 12); } return { daily: { time, temperature_2m_mean: tm, temperature_2m_max: tx, precipitation_sum: pr } }; })();
const AIR = (() => { const time = [], h = { pm2_5: [], pm10: [], nitrogen_dioxide: [], ozone: [] }; for (let i = 0; i < 93 * 24; i++) { time.push(new Date(Date.UTC(2026, 7, 1) + i * 36e5).toISOString().slice(0, 16)); h.pm2_5.push(18 + (i % 24 < 8 ? 6 : 0)); h.pm10.push(30); h.nitrogen_dioxide.push(20); h.ozone.push(50 + (i % 24)); } return { hourly: { time, ...h } }; })();
async function page(browser, file, { osm = F.osm(), elev = F.elevation, site = { lat: lat0, lng: lng0, name: 'Kadıköy, İstanbul' } } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), site);
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text()) && p.errs.push(m.text()));
  await p.route('**/*', r => {
    const u = r.request().url();
    if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
    if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
    if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
    if (/overpass|interpreter/.test(u)) return osm ? json(r, osm) : r.abort();
    if (u.includes('/v1/elevation')) return elev ? json(r, elev(u)) : r.abort();
    if (u.includes('archive-api.open-meteo')) return json(r, F.meteo(2024));
    if (u.includes('climate-api.open-meteo')) { const q = new URL(u).searchParams, a = q.get('start_date'), b = q.get('end_date'), D = FUT.daily, ix = D.time.map((t, i) => t >= a && t <= b ? i : -1).filter(i => i >= 0); return json(r, { daily: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, ix.map(i => v[i])])) }); }
    if (u.includes('air-quality-api.open-meteo')) return json(r, AIR);
    if (u.includes('earthquake.usgs.gov')) return json(r, { type: 'FeatureCollection', features: [[7.4, 1999, 0.6, 0.4], [6.1, 1963, 0.3, -0.2], [4.8, 2019, -0.1, 0.1]].map(([mag, y, dlng, dlat]) => ({ type: 'Feature', properties: { mag, time: Date.UTC(y, 7, 17), place: 'test' }, geometry: { type: 'Point', coordinates: [lng0 + dlng, lat0 + dlat, 10] } })) });
    if (u.includes('gem-global-active-faults')) return json(r, { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'Test Fault', slip_type: 'Dextral', net_slip_rate: '(20,,)' }, geometry: { type: 'LineString', coordinates: [[lng0 - 1, lat0 - 0.15], [lng0 + 1, lat0 - 0.15]] } }] });
    if (u.startsWith('file:')) return r.continue();
    return r.abort();   // tiles, GHSL, Wikidata, fonts: offline
  });
  await p.goto(ROOT + file); await p.waitForTimeout(300);
  return p;
}
const runBtn = async (p, id = 'run') => { await p.click('#' + id); await p.waitForFunction(i => !document.getElementById(i).disabled, id, { timeout: 90000 }); await p.waitForTimeout(300); };

(async () => {
  const browser = await chromium.launch();

  // 1. Every tool opens, runs its main action on the dense fixture and throws no errors.
  for (const t of ['index.html', 'sun-study', 'climate', 'zoning', 'walkability', 'site-sheet', 'precedents', 'site-section', 'urban-map', 'iso-map']) {
    const p = await page(browser, t.endsWith('.html') ? t : `tools/${t}/index.html`);
    for (const id of ['load', 'run']) if (await p.$(`#${id}:not([disabled])`)) { await runBtn(p, id).catch(e => p.errs.push('run: ' + e.message)); break; }
    ok(!p.errs.length, `${t} opens and runs without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    await p.context().close();
  }

  // 1b. Overpass down: a tool still draws, from the shared data layer's fallback (stand-in here), and says so.
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(([s, els]) => { localStorage.setItem('atools.site', JSON.stringify(s)); window.ATOOLS_OSM_WAIT = 0; window.ATOOLS_OSM_RETRY = 60000; window.ATData = { fallback: async () => ({ elements: els, fallback: 'openfreemap' }), mergeBuildings: async j => (j.merged = true, j) }; }, [{ lat: lat0, lng: lng0, name: 'Kadıköy' }, F.osm().elements]);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('**/*', r => { const u = r.request().url();
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' }); if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.startsWith('file:')) return r.continue(); return r.abort(); });
    await p.goto(ROOT + 'tools/figure-ground/index.html'); await p.waitForTimeout(600);
    await runBtn(p, 'run').catch(e => p.errs.push(e.message));
    const fg = await p.evaluate(() => ({ url: location.pathname.split('/').slice(-2).join('/') + location.hash, st: document.getElementById('status').textContent, toast: (document.getElementById('atToast') || {}).textContent || '', tab: document.querySelector('#tabs button.on').dataset.t }));
    ok(fg.url === 'urban-map/index.html#figure' && fg.tab === 'figure' && /\d+ buildings/.test(fg.st) && /OpenFreeMap/.test(fg.toast) && !p.errs.length, `Overpass down: the old Figure-Ground address opens the Urban Map's figure-ground sheet, drawn from the fallback, which it names (${fg.st} · "${fg.toast.slice(0, 50)}…")`);
    const fv = await p.evaluate(async () => { const out = {}; for (const v of ['figure', 'inverse', 'context']) { document.querySelector(`#fgVar button[data-v="${v}"]`).click(); await new Promise(r => setTimeout(r, 100)); const svg = document.querySelector('#sheet svg'); out[v] = svg.querySelector('g[clip-path] > rect').getAttribute('fill'); } document.getElementById('fgRoads').checked = true; document.getElementById('fgRoads').dispatchEvent(new Event('change')); out.png = !document.getElementById('png').disabled; out.opts = !document.getElementById('fgGroup').hidden; return out; });
    ok(fv.figure !== fv.inverse && fv.opts && fv.png, `Urban Map figure-ground: black on white, inverse and context drawings, with its options and a PNG export ${JSON.stringify(fv)}`);
    await ctx.close();
  }

  // 1c. Sun Study: the three old sun tools in one; a footprint, then shadows, sun hours and facades on the same
  //     neighbours; the old addresses open the right tab.
  {
    const p = await page(browser, 'tools/sun-study/index.html');
    await p.waitForFunction(() => window.SS && SS.nb.list.length > 0, null, { timeout: 30000 }).catch(e => p.errs.push('neighbours: ' + e.message));
    const ss = await p.evaluate(async () => {
      const c = ATools.getSite(), d = 12 / ATUtm.mpd(c.lat)[1], e = 12 / ATUtm.mpd(c.lat)[0], out = {};
      SS.setFootprint([[c.lat - d, c.lng - e], [c.lat - d, c.lng + e], [c.lat + d, c.lng + e], [c.lat + d, c.lng - e]]);
      await new Promise(r => setTimeout(r, 400));
      document.getElementById('t').value = 720; document.getElementById('t').dispatchEvent(new Event('input')); out.shadows = SS.shadowCount();
      out.nb = SS.nb.list.length;
      SS.setMode('hours'); await SS.runHours(); out.rule = document.getElementById('sRule').textContent; out.legend = !document.getElementById('legend').hidden; out.overlay = !!SS.H.overlay;
      document.getElementById('year').value = ''; SS.setMode('facades'); await SS.runFacades(); out.rows = document.querySelectorAll('#tbody tr').length; out.notes = document.querySelectorAll('#notes li').length;
      SS.setMode('shadows'); out.backToShadows = SS.shadowCount() > 0 && document.getElementById('legend').hidden;
      return out;
    });
    ok(ss.nb > 20 && ss.shadows > 20 && /Passes|Fails/.test(ss.rule) && ss.legend && ss.overlay && ss.rows === 4 && ss.notes >= 2 && ss.backToShadows, `Sun Study: one footprint and the same neighbours give shadows, sun hours and four facades ${JSON.stringify(ss)}`);
    ok(!p.errs.length, `Sun Study without errors ${p.errs.slice(0, 2).join(' ')}`);
    for (const [old, tab] of [['sun-shadow', 'shadows'], ['sun-hours', 'hours'], ['facade-sun', 'facades']]) {
      await p.goto(ROOT + `tools/${old}/index.html`); await p.waitForTimeout(600);
      const at = await p.evaluate(() => [location.pathname.split('/').slice(-2).join('/'), location.hash, document.querySelector('#modeSeg button.on').dataset.v]);
      ok(at[0] === 'sun-study/index.html' && at[1] === '#' + tab && at[2] === tab, `Sun Study: the old ${old} address opens the ${tab} tab`);
    }
    await p.context().close();
  }

  // 1d. 3D Context now opens the Site Model; the Site Model links to the isometric drawing of the same size.
  {
    const p = await page(browser, 'tools/context-3d/index.html'); await p.waitForTimeout(600);
    ok(/terrain-model\/index\.html$/.test(p.url()), `3D Context opens the Site Model (${p.url().split('/').slice(-2).join('/')})`);
    await p.context().close();
  }

  // 1d2. Place search: Nominatim first; Photon when Nominatim fails, finds nothing or is slow, with a toast.
  {
    const ctx = await browser.newContext(); let mode = 'ok', photon = 0;
    await ctx.addInitScript(() => { window.ATOOLS_GEO_SLOW = 300; });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('**/*', async r => { const u = r.request().url();
      if (u.includes('nominatim.openstreetmap.org')) {
        if (mode === 'down') return r.abort();
        if (mode === 'slow') await new Promise(res => setTimeout(res, 1500));
        return json(r, mode === 'none' ? [] : [{ lat: '40.6098', lon: '43.0930', display_name: 'Kars Kalesi, Kaleiçi, Kars' }]);
      }
      if (u.includes('photon.komoot.io')) { photon++; const F_ = (name, osm_value, x, y, more = {}) => ({ type: 'Feature', properties: { name, osm_value, ...more }, geometry: { type: 'Point', coordinates: [x, y] } });
        return json(r, { type: 'FeatureCollection', features: /Kad/.test(decodeURIComponent(u)) ? [F_('Kadıköy', 'village', 32.48, 39.47, { state: 'Ankara' }), F_('Kadıköy', 'town', 29.02, 40.99, { state: 'İstanbul' })]
          : [F_('Kars Kalesi', 'castle', 43.0899, 40.6134, { district: 'Kaleiçi', city: 'Kars' }), F_('Kars Kalesi', 'village', 43.5, 40.5)] }); }
      if (u.startsWith('file:')) return r.continue(); return r.abort(); });
    await p.goto(ROOT + 'index.html'); await p.waitForTimeout(300);
    const ask = async m => { mode = m; const res = await p.evaluate(async () => { const el = document.getElementById('atToast'); if (el) el.textContent = ''; const s = await ATools.geocode('Kars Kalesi'); return { s, toast: (document.getElementById('atToast') || {}).textContent || '' }; }); return res; };
    const A = await ask('ok'), nA = photon, B = await ask('down'), C = await ask('none'), D = await ask('slow');
    mode = 'down'; const K = await p.evaluate(() => ATools.geocode('Kadıköy'));
    ok(A.s.by === 'nominatim' && !nA && !A.toast && B.s.by === 'photon' && B.s.name === 'Kars Kalesi, Kaleiçi' && /busy.*Photon/.test(B.toast) && C.s.by === 'photon' && /found nothing.*Photon/.test(C.toast) && D.s.by === 'photon' && Math.abs(D.s.lat - 40.6134) < 1e-6 && K.lng === 29.02 && !p.errs.length,
      `Place search: Nominatim when it answers (Photon not asked); Photon when Nominatim is down, finds nothing or is slow, with a toast ("${B.toast}"); Photon's "Kadıköy" is the town, not the village (${K.name})`);
    mode = 'none'; await p.route(/photon/, r => r.abort());
    ok(await p.evaluate(() => ATools.geocode('nowhere')) === null, 'Place search: nothing found anywhere gives null ("Place not found")');
    await ctx.close();
  }

  // 1d2. A site name can come from a shared link (#…&n=) or a place search: the hub shows it as text, never as markup.
  {
    const p = await page(browser, 'index.html', { osm: null, site: { lat: lat0, lng: lng0, name: '<img src=x onerror="window.__xss=1">' } });   // osm: null keeps the fixture's random seed for the later checks await p.waitForTimeout(300);
    const r = await p.evaluate(() => ({ img: !!document.querySelector('#siteNow img'), text: document.getElementById('siteNow').textContent, xss: !!window.__xss }));
    ok(!r.img && !r.xss && /Your site: <img src=x/.test(r.text), `Hub: a site name with markup in it is shown as text ${JSON.stringify(r)}`);
    await p.context().close();
  }

  // 1e. The hub in the order of a project, Brief linked: a programme template opens the precedent search for that type.
  {
    const p = await page(browser, 'index.html');
    const hub = await p.evaluate(() => ({ groups: [...document.querySelectorAll('.hub-row .lab h2')].map(h => h.textContent.trim()), cards: [...document.querySelectorAll('a.htool')].map(a => a.getAttribute('href').split('/')[1]), live: document.querySelectorAll('.tag.live').length, imgs: [...document.querySelectorAll('a.htool img')].map(i => i.getAttribute('src')), headline: document.querySelector('h1').textContent, foot: document.querySelector('footer').textContent, cellH: Math.round(document.querySelector('a.htool').getBoundingClientRect().height), grip: !!document.querySelector('.panel-grip') }));
    ok(hub.groups.join('|') === 'Understand the site|Model the site|Test the design|Present|Brief' && hub.cards.length === 11 && hub.cards.includes('programme') && !hub.cards.includes('figure-ground') && !hub.cards.includes('context-3d') && !hub.live && hub.imgs.length === 11 && hub.imgs.every(s => /^assets\/hub\/\w+\.jpg$/.test(s)) && /Site analysisin seconds/.test(hub.headline) && /open data - read live - nothing stored/.test(hub.foot) && hub.cellH < 420 && !hub.grip, `Hub: "Site analysis in seconds", five steps of a project, eleven tools each with a picture of its output, no New/Live badges ${JSON.stringify(hub.cards)}`);
    const cr = await p.evaluate(() => ({ link: (document.querySelector('.topbar .src-link') || {}).getAttribute && document.querySelector('.topbar .src-link').getAttribute('href'), foot: document.querySelector('footer').textContent }));
    await p.goto(ROOT + 'sources.html'); await p.waitForTimeout(300);
    const sp = await p.evaluate(() => ({ groups: document.querySelectorAll('main section').length, items: document.querySelectorAll('.item').length, credit: /© 2026 Utku Coşkuner/.test(document.querySelector('footer').textContent) }));
    ok(/sources\.html$/.test(cr.link) && /© 2026 Utku Coşkuner/.test(cr.foot) && sp.groups === 9 && sp.items >= 23 && sp.credit && !p.errs.length, `Credit and data sources: the hub links the sources page, which lists ${sp.items} sources in ${sp.groups} groups ${JSON.stringify(cr.link)}`);
    await p.goto(ROOT + 'tools/programme/index.html'); await p.waitForTimeout(300);
    const href = await p.evaluate(() => { const s = document.getElementById('template'); s.value = 'library'; s.dispatchEvent(new Event('change')); return document.getElementById('precLink').getAttribute('href'); });
    await p.goto(ROOT + 'tools/precedents/index.html?type=library'); await p.waitForTimeout(500);
    const ty = await p.evaluate(() => document.getElementById('type').selectedOptions[0].textContent);
    const q = await p.evaluate(() => { document.getElementById('award').checked = true; document.getElementById('listed').checked = true; const s1 = sparql(filters()); document.getElementById('type').value = ''; document.getElementById('needArch').checked = false; return { typed: s1, all: sparql(filters()) }; });
    ok(/P279\* \?ty/.test(q.typed) && /P166/.test(q.typed) && /P1435/.test(q.typed) && /P279\? \?ty/.test(q.all), 'Precedents: a chosen type takes every subclass; award winners and listed heritage filters reach the query');
    ok(href === '../precedents/index.html?type=library' && ty === 'Library', `Brief: the library programme links to library precedents (${href} → ${ty})`);
    await p.context().close();
  }

  // 1f. One sheet language: the sheet window in the Brief and design tools draws the a_tools frame around the
  //     tool's drawings, and changing the paper redraws it at that size.
  {
    const p = await page(browser, 'tools/programme/index.html');
    await p.click('#print'); await p.waitForSelector('dialog.at-sheet .pages svg', { timeout: 10000 });
    const a = await p.evaluate(() => { const sv = document.querySelector('dialog.at-sheet .pages svg'); return { vb: sv.getAttribute('viewBox'), stamp: /a_t</.test(sv.outerHTML), panels: sv.querySelectorAll(':scope > svg').length, meta: document.querySelector('.at-sheet .sh-meta').textContent }; });
    await p.click('dialog.at-sheet [data-p="A1"]'); await p.click('dialog.at-sheet [data-o="portrait"]'); await p.waitForTimeout(400);
    const b = await p.evaluate(() => ({ vb: document.querySelector('dialog.at-sheet .pages svg').getAttribute('viewBox'), meta: document.querySelector('.at-sheet .sh-meta').textContent }));
    const credit = await p.evaluate(() => ({ panel: /© 2026 Utku Coşkuner/.test((document.querySelector('.panel .credit') || {}).textContent || ''), sheet: /© 2026 Utku Coşkuner/.test(document.querySelector('dialog.at-sheet .pages svg').outerHTML) }));
    ok(credit.panel && credit.sheet, `Credit on the tool panel and on the sheet ${JSON.stringify(credit)}`);
    ok(a.stamp && a.panels === 3 && /A3 landscape/.test(a.meta) && b.vb === '0 0 594 841' && /A1 portrait/.test(b.meta) && !p.errs.length, `Sheets: the programme sheet has the frame and three drawings (bubbles, schedule, matrix), A3 then A1 portrait ${JSON.stringify([a, b])}`);
    await p.goto(ROOT + 'tools/zoning/index.html'); await p.waitForTimeout(300);
    await p.click('#print'); await p.waitForSelector('dialog.at-sheet .pages svg', { timeout: 10000 });
    const z = await p.evaluate(() => { const sv = document.querySelector('dialog.at-sheet .pages svg'); return { panels: sv.querySelectorAll(':scope > svg').length, notes: /FOOTPRINT|Footprint/.test(sv.outerHTML) }; });
    ok(z.panels === 2 && z.notes && !p.errs.length, `Sheets: zoning plan and massing on the sheet with the figures as notes ${JSON.stringify(z)}`);
    // The board: "+ Site board" keeps the drawing; the Site Board lists it and composes a sheet with it.
    await p.click('dialog.at-sheet .sh-board'); await p.waitForFunction(() => /On the site board/.test(document.querySelector('.sh-board').textContent), null, { timeout: 5000 });
    await p.goto(ROOT + 'tools/site-sheet/index.html'); await p.waitForFunction(() => document.querySelectorAll('#plist li.ext').length === 1 && document.querySelector('#view > svg'), null, { timeout: 10000 });
    const bd = await p.evaluate(() => ({ items: [...document.querySelectorAll('#plist li')].length, ext: document.querySelector('#plist li.ext .nm').textContent, drawn: document.querySelectorAll('#view > svg > svg').length }));
    await p.click('#plist li.ext [data-a="rm"]'); await p.waitForTimeout(300);
    const left = await p.evaluate(() => document.querySelectorAll('#plist li.ext').length);
    ok(bd.items === 8 && /Zoning/.test(bd.ext) && bd.drawn === 1 && left === 0 && !p.errs.length, `Site Board: a drawing kept from Zoning is listed with the seven built-in panels, drawn on the board, and can be removed ${JSON.stringify({ ...bd, left })}`);
    await p.context().close();
  }

  // 1g. Zoning on a real parcel: a GeoJSON as TKGM gives it is read, shared with the other tools, and the setbacks,
  //     coverage and FAR work on its outline (a pentagon of 1,452 m², its area in UTM: coverage 0.40 → 581 m², FAR 2 → 2,903 m²; 1,444 m² before the local plane took
  //     the ellipsoid's scale).
  {
    const p = await page(browser, 'tools/zoning/index.html');
    await p.click('#plotMode [data-m=parcel]'); await p.setInputFiles('#fParcel', path.join(__dirname, 'fixtures', 'parcel.geojson')); await p.waitForTimeout(1200);
    const z = await p.evaluate(() => ({ area: $('plotA').textContent, foot: $('rFoot').textContent, gfa: $('rGFA').textContent, floors: $('rFloors').textContent, edges: $('front').options.length, shared: !!ATools.getParcel(), plan: document.querySelectorAll('#plan path').length, axo: /c8553d|rgb\(2/.test($('axo').innerHTML) }));
    ok(z.area === '1,452 m²' && z.foot === '581 m²' && z.gfa === '2,903 m²' && z.floors === '5' && z.edges === 5 && z.shared && z.plan >= 3 && z.axo && !p.errs.length, `Zoning: a TKGM-style parcel file gives its own area, footprint, floor area and 5 floors, in plan and 3D, and is shared ${JSON.stringify(z)}`);
    await p.context().close();
  }

  // 1h. Walkability on stand-in data: ways with geometry but no node ids (OpenFreeMap, Overture) still make a network.
  {
    const mLat = ky0, mLng = kx0, g = (x, y) => ({ lat: lat0 + y / mLat, lon: lng0 + x / mLng }), els = [];
    for (let k = -6; k <= 6; k++) { els.push({ type: 'way', id: 7000 + k, tags: { highway: 'residential' }, geometry: [-600, -300, 0, 300, 600].map(x => g(x, k * 100)) }); els.push({ type: 'way', id: 8000 + k, tags: { highway: 'residential' }, geometry: [-600, -300, 0, 300, 600].map(y => g(k * 100, y)) }); }
    [[50, 50, { amenity: 'cafe' }], [-120, 80, { shop: 'supermarket' }], [200, -150, { amenity: 'school' }], [-250, -60, { amenity: 'pharmacy' }], [30, -220, { highway: 'bus_stop' }], [400, 300, { leisure: 'park' }]].forEach(([x, y, t], i) => els.push({ type: 'node', id: 9000 + i, ...g(x, y), lat: g(x, y).lat, lon: g(x, y).lon, tags: t }));
    const p = await page(browser, 'tools/walkability/index.html', { osm: { elements: els } });
    await runBtn(p, 'load');
    const w = await p.evaluate(() => ({ st: document.getElementById('status').textContent, score: document.getElementById('score').textContent }));
    ok(/street segments/.test(w.st) && w.score === '6/6' && !p.errs.length, `Walkability: streets without node ids (stand-in sources) still form a network that reaches all six needs (${w.st} · ${w.score})`);
    await p.context().close();
    // Stand-in streets lose the shared point at a T-junction and are cut at tile edges: the side street ends 2 m off the
    // main road (not on a point of it) and is cut in two, 0.7 m apart; the café on it is still reached.
    const t = [{ type: 'way', id: 1, tags: { highway: 'primary' }, geometry: [[-600, 0], [0, 0], [600, 0]].map(([x, y]) => g(x, y)) },
      { type: 'way', id: 2, tags: { highway: 'residential' }, geometry: [[300, 2], [300, 200]].map(([x, y]) => g(x, y)) },
      { type: 'way', id: 3, tags: { highway: 'residential' }, geometry: [[300.5, 200.5], [300, 400]].map(([x, y]) => g(x, y)) },
      { type: 'node', id: 4, lat: g(300, 390).lat, lon: g(300, 390).lon, tags: { amenity: 'cafe' } }];
    const p2 = await page(browser, 'tools/walkability/index.html', { osm: { elements: t } });
    await runBtn(p2, 'load');
    const food = await p2.evaluate(() => [...document.querySelectorAll('#cats .cat')].find(c => /Food/.test(c.textContent)).textContent);
    ok(!/none/.test(food) && /min/.test(food) && !p2.errs.length, `Walkability: a T-junction without a shared point and a street cut at a tile edge still connect (${food.replace(/\s+/g, ' ').trim()})`);
    await p2.context().close();
  }

  // 1i. The tool panel widens by dragging its edge, between 300 px and half the window, and remembers its width.
  {
    const p = await page(browser, 'tools/zoning/index.html');
    const g = await (await p.$('.panel-grip')).boundingBox();
    await p.mouse.move(g.x + 5, 400); await p.mouse.down(); await p.mouse.move(1300, 400, { steps: 6 }); await p.mouse.up();
    const wide = await p.evaluate(() => document.querySelector('.panel').getBoundingClientRect().width);
    await p.mouse.move(wide, 400); await p.mouse.down(); await p.mouse.move(20, 400, { steps: 6 }); await p.mouse.up();
    const narrow = await p.evaluate(() => document.querySelector('.panel').getBoundingClientRect().width);
    const kept = await p.evaluate(() => +localStorage.getItem('atools.panelW'));
    ok(wide === 683 && narrow === 300 && kept === 300 && !p.errs.length, `Panel: drag widens it up to half the window (${wide} px), not below 300 px (${narrow}), remembered (${kept})`);
    await p.context().close();
  }

  // 1k. Shared layout (fixtures/layout.html): the theme follows the system until the switch picks one, which is kept;
  // pages without data-themes stay light; prints are light; switches toggle; only the steps scroll, the main action
  // stays at the foot; the results card shows one tab, folds to its title and tabs, and a fold shows its summary; a step gets a tick.
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: 'dark' });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
    const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await p.goto(ROOT + 'tests/fixtures/layout.html');
    const sys = await p.evaluate(() => ATools.theme()), sysBg = await bg();
    await p.click('.theme-btn');
    const picked = await p.evaluate(() => [ATools.theme(), localStorage.getItem('atools.theme')]), lightBg = await bg();
    await p.reload();
    const kept = await p.evaluate(() => ATools.theme());
    await p.emulateMedia({ media: 'print' }); await p.evaluate(() => ATools.setTheme('dark'));
    const printBg = await bg(); await p.emulateMedia({ media: 'screen' }); await p.evaluate(() => ATools.setTheme('light'));
    ok(sys === 'light' && sysBg === 'rgb(246, 245, 241)' && picked[0] === 'dark' && picked[1] === 'dark' && lightBg === 'rgb(28, 27, 25)' && kept === 'dark' && printBg === 'rgb(255, 255, 255)',
      `Theme: light even with a dark system setting (${sys}, ${sysBg}), the switch picks dark (${picked}) and keeps it (${kept}); print stays white (${printBg})`);
    const sw = await p.evaluate(() => { const i = document.getElementById('dTrees'); i.parentNode.click(); const s = getComputedStyle(i); return [i.checked, s.width, s.appearance]; });
    ok(sw[0] && sw[1] === '26px' && sw[2] === 'none', `Switches: a label click turns it on, drawn as a 26 px switch (${sw})`);
    const fixed = await p.evaluate(() => { const b = document.getElementById('build'), y = b.getBoundingClientRect().top, body = document.querySelector('.panel-body'); body.scrollTop = 600;
      return [body.scrollTop > 0, Math.round(b.getBoundingClientRect().top) === Math.round(y), b.getBoundingClientRect().bottom <= innerHeight, !!document.querySelector('.action-bar .credit')]; });
    ok(fixed.every(Boolean), `Panel: the steps scroll, the main action stays at the foot, the credit stays under it (${fixed})`);
    const rcHidden = await p.evaluate(() => document.getElementById('rc').offsetParent === null);
    await p.click('#build');
    const rc = await p.evaluate(() => { const el = document.getElementById('rc'), r = el.getBoundingClientRect(), v = el.parentNode.getBoundingClientRect(), panes = [...el.querySelectorAll('.rc-pane')].filter(x => !x.hidden).map(x => x.dataset.tab);
      return { panes, inside: r.bottom <= v.bottom - 11 && r.right <= v.right - 11, scrolls: el.querySelector('.rc-body').scrollHeight > el.querySelector('.rc-body').clientHeight,
        sum: getComputedStyle(document.querySelector('#fLines .fold-sum')).display !== 'none' && document.querySelector('#fLines .fold-sum').textContent, tick: document.querySelector('#g1 .step').classList.contains('done') }; });
    await p.click('.rc-tabs [data-tab="report"]');
    const tab = await p.evaluate(() => [ATools.resultsCard('#rc').tab(), [...document.querySelectorAll('.rc-pane')].filter(x => !x.hidden).map(x => x.dataset.tab).join()]);
    await p.click('.rc-tabs [data-tab="layers"]');
    await p.click('#fLines > summary'); await p.waitForTimeout(100);   // the toggle event comes after the click
    const opened = await p.evaluate(() => [document.getElementById('fLines').open, localStorage.getItem('atools.fold.test.lines')]);
    await p.click('.rc-min'); const short = await p.evaluate(() => getComputedStyle(document.querySelector('#rc .rc-body')).display === 'none' ? document.getElementById('rc').getBoundingClientRect().height : 999);
    ok(rcHidden && rc.panes.join() === 'layers' && rc.inside && rc.scrolls && rc.sum === 'contours 2 m' && rc.tick && tab.join('|') === 'report|report' && opened.join() === 'true,1' && short < 110 && !p.errs.length,
      `Results card: hidden before the model, one tab at a time (${rc.panes}, then ${tab[1]}), inside the view and scrolling inside, a shut fold says "${rc.sum}", opened it is remembered (${opened}), folds to its title and tabs (${Math.round(short)} px); step 1 ticked ${p.errs.slice(0, 2).join(' ')}`);
    await p.goto(ROOT + 'sources.html');
    ok(await p.evaluate(() => !document.documentElement.dataset.theme && !document.querySelector('.theme-btn')) && await bg() === 'rgb(246, 245, 241)', 'Theme: a page without data-themes stays light and has no switch');
    await ctx.close();
  }

  // 1j. Climate: the climate to 2050 and the air quality cards, with their readings.
  {
    const p = await page(browser, 'tools/climate/index.html');
    await runBtn(p, 'load'); await p.waitForSelector('#futLoad'); await p.click('#futLoad'); await p.waitForFunction(() => document.querySelector('#cFuture svg') && document.querySelector('#cAir svg'), null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector('#cHaz .notes'), null, { timeout: 15000 });
    const hz = await p.evaluate(() => document.querySelector('#cHaz .notes').textContent);
    ok(/3 earthquakes/.test(hz) && /M7\.4 in 1999/.test(hz) && /Nearest active fault 16\.\d km away: Test Fault \(dextral\), slipping about 20 mm/.test(hz) && /AFAD/.test(hz), `Climate: ground hazards read the earthquakes and the nearest fault (${hz.slice(0, 120)}…)`);
    const c = await p.evaluate(() => ({ fut: document.querySelector('#cFuture .notes').textContent, air: document.querySelector('#cAir .hint').textContent, bars: document.querySelectorAll('#cAir svg rect[rx]').length }));
    ok(/\+1\.\d °C warmer/.test(c.fut) && /PM2\.5 is the main concern/.test(c.air) && c.bars === 4 && !p.errs.length, `Climate: ${c.fut.slice(0, 60)}… · ${c.air.slice(0, 50)}… (${c.bars} pollutants)`);
    await p.context().close();
  }

  // 2. Site Section: a 580 m line through 14 buildings cuts all 14 (buildings near B were dropped before),
  //    and the ground does not ride over the roofs (the elevation model includes +12 m building bumps).
  {
    const sc = { elements: [] };
    for (let i = 0; i < 14; i++) { const x = -270 + i * 40; sc.elements.push({ type: 'way', id: 100 + i, tags: { building: 'yes', 'building:levels': String(2 + (i % 5)) }, geometry: box(x, -10, x + 22, 10) }); }
    sc.elements.push({ type: 'way', id: 5, tags: { highway: 'secondary', name: 'Test Caddesi', width: '12' }, geometry: [[-235, -80], [-235, 80]].map(LL) });
    const elev = url => { const u = new URL(url), la = u.searchParams.get('latitude').split(','), lo = u.searchParams.get('longitude').split(',').map(Number);
      return { elevation: la.map((_, i) => { const x = (lo[i] - lng0) / mLng, inB = ((x + 270) % 40 + 40) % 40 < 22 && x > -270 && x < 290; return +(20 + x * 0.03 + (inB ? 12 : 0)).toFixed(1); }) }; };
    const p = await page(browser, 'tools/site-section/index.html', { osm: sc, elev });
    await p.click('#draw');
    const mb = await (await p.$('#map')).boundingBox(), cx = mb.x + mb.width / 2, cy = mb.y + mb.height / 2;
    const mpp = await p.evaluate(() => 40075016.686 * Math.cos(41 * Math.PI / 180) / Math.pow(2, 17 + 8));
    await p.mouse.click(cx - 290 / mpp, cy); await p.mouse.click(cx + 290 / mpp, cy);
    await runBtn(p);
    const st = await p.textContent('#status'), stats = await p.$$eval('.stat', x => x.map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
    ok(/14 building cuts/.test(st), 'Site Section cuts all 14 buildings on a long line: ' + st.trim());
    ok(/H\/W at Test Caddesi/.test(stats), 'Site Section measures H/W at the street it crosses');
    const lv = parseFloat((stats.match(/([\d.]+) m Level difference/) || [])[1]);
    ok(lv > 14 && lv < 20, `Site Section ground follows streets, not roofs (level difference ${lv} m, slope alone 17.4 m)`);
    ok(!p.errs.length, 'Site Section no errors');
    await p.context().close();
  }

  // 3. Isometric on real OSM extracts (ODbL): Çimenlik Kalesi and Süleymaniye Camii.
  for (const name of ['cimenlik', 'suleymaniye', 'selimiye']) {
    const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name + '.json')));
    const site = J.bbox ? { lat: (J.bbox[0] + J.bbox[2]) / 2, lng: (J.bbox[1] + J.bbox[3]) / 2, name } : { lat: 41.6781, lng: 26.5592, name };
    const p = await page(browser, 'tools/iso-map/index.html', { osm: J, elev: null, site });
    await p.click('#size button[data-v="300"]'); await runBtn(p);
    const s = await p.evaluate(() => ({ walls: data.blds.filter(b => b.wall).length, castleArea: data.blds.filter(b => b.t.historic === 'castle' && !b.t.building && !b.wall).length,
      heritage: data.heritage.length, domes: data.blds.filter(b => b.mosque || b.dome).map(b => ({ part: !!b.part, mosque: !!b.mosque, tomb: !!b.tomb, h: b.h, z0: b.geo && b.geo.z0, top: b.geo && b.geo.top, z1: b.geo && b.geo.z1 })),
      halls: data.blds.filter(b => b.hall).map(b => b.h), courts: data.blds.filter(b => b.court).map(b => b.h), pyrGrey: data.blds.filter(b => b.t['roof:shape'] === 'pyramidal' && !b.lm).length,
      minarets: data.spires.filter(sp => sp.minaret).map(sp => [sp.h, sp.cone]), domeParts: data.blds.filter(b => b.part && b.dome && b.parent).map(b => [b.h, b.parent.h, b.parent.hidden]), tris: model3d().parts.reduce((n, q) => n + q.tris.length, 0) }));
    if (name === 'cimenlik') {
      ok(s.walls > 20, `Çimenlik: city walls drawn as wall blocks (${s.walls})`);
      ok(s.castleArea === 0 && s.heritage > 0, 'Çimenlik: the castle area is ground, not an extruded building');
    } else if (name === 'selimiye') {
      ok(s.domeParts.length && s.domeParts.every(([h, ph]) => h > ph + 15), `Selimiye: the untagged dome part rises above the prayer hall (${JSON.stringify(s.domeParts)})`);
      ok(s.minarets.length === 4 && s.minarets.every(([h, c]) => h + c > 60), `Selimiye: minaret nodes scaled to the mosque (${JSON.stringify(s.minarets.map(([h, c]) => Math.round(h + c)))} m)`);
      const d = s.domes.find(x => x.part && !x.tomb);
      ok(s.halls.length === 1 && s.courts[0] === 8, `Selimiye: courtyard outline is 8 m arcades, prayer hall cut from it (${JSON.stringify(s.halls)} m)`);
      ok(d && d.z0 >= s.halls[0] - 0.5 && d.top > 38 && d.top < 50, `Selimiye: the dome's drum starts at the hall roof, top ${d && Math.round(d.top)} m (real 43 m)`);
    } else {
      const d = s.domes.find(x => x.part);
      ok(d && d.top === 53 && d.z1 < 45, `Süleymaniye: dome on the main part, top 53 m (${JSON.stringify(d)})`);
      ok(!s.domes.some(x => !x.part && x.mosque), 'Süleymaniye: the mosque outline does not get a second dome');
      ok(s.domes.some(x => x.tomb), 'Süleymaniye: the türbe gets a dome');
      ok(s.halls.length === 1 && s.courts[0] === 8, `Süleymaniye: courtyard outline is 8 m arcades, prayer hall cut from it (${JSON.stringify(s.halls)} m)`);
      ok(d && d.z0 >= s.halls[0] - 0.5, `Süleymaniye: the dome's drum starts at the hall roof (from ${d && Math.round(d.z0)} m), not the ground`);
      ok(s.pyrGrey === 0, `Süleymaniye: minaret bases are landmark colour (${s.pyrGrey} grey)`);
      ok(s.minarets.length === 4 && s.minarets.every(([h, c]) => h + c === 55), `Süleymaniye: 4 minarets, 55 m with cone (${JSON.stringify(s.minarets)})`);
    }
    ok(s.tris > 1000, `${name}: 3D model has ${s.tris} triangles`);
    await p.evaluate(() => ATools.resultsCard('#results').show('export'));
    for (const id of ['svg', 'xObj', 'xDxf', 'xStl']) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#' + id)]); ok(fs.statSync(await d.path()).size > 10000, `${name}: ${d.suggestedFilename()} downloads`); }
    ok(!p.errs.length, `${name}: no errors ${JSON.stringify(p.errs.slice(0, 2))}`);
    await p.context().close();
  }

  // 4. Isometric: a coastline that ends inside the square still closes a sea polygon (it used to vanish).
  {
    const el = [{ type: 'way', id: 1, tags: { natural: 'coastline' }, geometry: [[-120, 250], [-100, 0], [-130, -180]].map(LL) }];   // land on the left = east, ends inside
    for (let i = 0; i < 6; i++) el.push({ type: 'way', id: 10 + i, tags: { building: 'yes' }, geometry: box(-60 + i * 30, -10, -40 + i * 30, 10) });
    const p = await page(browser, 'tools/iso-map/index.html', { osm: { elements: el }, elev: null });
    await runBtn(p);
    const svg = await p.evaluate(() => drawing());
    ok(/>Sea</.test(svg), 'Isometric: sea drawn from a coastline that ends inside the square');
    ok(!p.errs.length, 'coast: no errors');
    await p.context().close();
  }

  // 5. Urban Analysis: printing all four sheets keeps clip ids unique (clipping failed when they clashed);
  //    the sea is drawn from the coastline (it was missing on coastal sheets); civic buildings count as landmarks.
  {
    const osm = F.osm(170, 1500);
    osm.elements.push({ type: 'way', id: 990001, tags: { natural: 'coastline' }, geometry: [[-100, 300], [-120, 0], [-100, -300]].map(LL) });   // sea to the west
    osm.elements.push({ type: 'way', id: 990002, tags: { amenity: 'theatre', name: 'Test Theatre' }, geometry: box(20, 20, 40, 40) });
    osm.elements.push({ type: 'way', id: 990003, tags: { leisure: 'park', name: 'Test Park' }, geometry: box(-80, -80, 0, 0) });   // 0.64 ha
    osm.elements.push({ type: 'way', id: 990004, tags: { tourism: 'attraction', name: 'feribot' }, geometry: box(60, 60, 70, 70) });
    osm.elements.push({ type: 'way', id: 990005, tags: { building: 'yes', historic: 'building', name: 'Wiki Hall', wikidata: 'Q1' }, geometry: box(-40, 50, -20, 70) });
    osm.elements.push({ type: 'way', id: 990006, tags: { building: 'hotel', tourism: 'hotel', name: 'Wiki Hotel', wikidata: 'Q2' }, geometry: box(-40, 80, -20, 95) });
    osm.elements.push({ type: 'relation', id: 990007, tags: { natural: 'strait', name: 'Test Boğazı', wikidata: 'Q3' }, members: [{ type: 'way', role: 'outer', geometry: box(-150, -150, -120, 150) }] });
    const p = await page(browser, 'tools/urban-map/index.html', { osm });
    await runBtn(p);
    const u = await p.evaluate(() => ({ sea: data.water.filter(w => w.t.natural === 'sea').length, theatre: data.marks.some(m => m.name === 'Test Theatre'), park: data.marks.some(m => m.name === 'Test Park'), generic: data.marks.some(m => m.name === 'feribot'), wiki: data.marks.some(m => m.name === 'Wiki Hall' && m.rank > 3), hotel: data.marks.some(m => /Wiki Hotel|Boğazı/.test(m.name)) }));
    ok(u.park && u.wiki && !u.generic && !u.hotel, `Urban Analysis: named parks count, Wikidata lifts a historic place but not a hotel or a strait, "feribot" is dropped (${JSON.stringify(u)})`);
    ok(u.sea > 0, `Urban Analysis: sea drawn from the coastline (${u.sea} areas)`);
    ok(u.theatre, 'Urban Analysis: a named theatre counts as a landmark');
    await p.evaluate(() => { window.__printed = null; ATSheet.print = (svgs, wh) => { window.__printed = { svgs, wh }; }; }); await p.evaluate(() => document.getElementById('printAll').click());
    const dup = await p.evaluate(() => { const d = new DOMParser().parseFromString('<div>' + window.__printed.svgs.join('') + '</div>', 'text/html'), ids = [...d.querySelectorAll('clipPath[id], pattern[id]')].map(e => e.id); return ids.length - new Set(ids).size; });
    ok(dup === 0, `Urban Analysis: clip and pattern ids unique across the printed sheets (${dup} duplicates)`);
    // Each building used to be its own hatched path; Chrome re-encodes the hatch per path and the ink density PDF reached 260 MB.
    const np = await p.evaluate(() => { style = 'ink'; return (sheetSvg('density').match(/<path/g) || []).length; });
    // Ink sheets reached 30–90 MB as PDF (pattern fills re-tiled, every dash turned into geometry).
    const pr = await p.evaluate(() => { style = 'ink'; printSheets(['atlas', 'landuse', 'transport', 'open', 'landmarks', 'density', 'figure']); return { html: ATSheet.printHtml(window.__printed.svgs, window.__printed.wh), wh: window.__printed.wh }; });
    const pp = await p.context().newPage(); await pp.route(/fonts\.g/, r => r.abort()); await pp.setContent(pr.html);
    const pdf = await pp.pdf({ preferCSSPageSize: true, printBackground: true }); await pp.close();
    ok(pr.wh[0] === 420 && pr.wh[1] === 297, `Urban Analysis: sheets print at the chosen paper (${pr.wh.join(' × ')} mm)`);
    ok(pdf.length < 4e6, `Urban Analysis: all seven Ink sheets print to ${(pdf.length / 1e6).toFixed(1)} MB (limit 4 MB)`);
    ok(np < 120, `Urban Analysis: buildings drawn as one path per class (${np} paths for 170 buildings)`);
    const atl = await p.evaluate(() => { style = 'atlas'; const m = /SCALE<\/text><text[^>]*>1:(\d+)</.exec(sheetSvg('atlas')); return m && +m[1]; });
    ok([500, 1000, 2000, 5000, 10000].includes(atl), `Urban Analysis: the atlas takes a standard scale (1:${atl})`);
    ok(!p.errs.length, 'urban map: no errors');
    await p.context().close();
  }

  // 6. Site Model: served over a test origin (ES modules do not load from file://), with the DEM tile,
  //    three.js and rhino3dm from disk and the dense OSM fixture; satellite, GHSL and water history offline.
  {
    const NM = path.join(__dirname, 'node_modules'), REPO = path.join(__dirname, '..'), DEM = path.join(__dirname, 'fixtures', 'terrarium.png');
    const type = f => ({ '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream';
    const file = (r, f) => fs.existsSync(f) ? r.fulfill({ path: f, contentType: type(f) }) : r.fulfill({ status: 404, body: '' });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
    await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), { lat: lat0, lng: lng0, name: 'Kadıköy, İstanbul' });
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED|status of 404/.test(m.text()) && p.errs.push(m.text()));
    p.on('dialog', d => { p.errs.push('dialog: ' + d.message()); d.dismiss(); });
    const osm = F.osm(); let satlasHits = 0;
    const srf = require('./fixtures/ghsl-file.js').ghslFile(new Uint8Array(512 * 512).fill(100));
    // Landmark rules: a minaret node beside a mosque, a monument with a height, an underground station and a metro tunnel.
    const ring = (x, y, w) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]].map(([a, b]) => LL([a, b]));
    osm.elements.push({ type: 'node', id: 9100001, ...LL([-60, 80]), tags: { man_made: 'tower', 'tower:type': 'minaret', name: 'Test Minare' } }, { type: 'node', id: 9100002, ...LL([150, -150]), tags: { historic: 'monument', height: '22', name: 'Test Anıtı' } },
      { type: 'way', id: 9100003, tags: { building: 'train_station', layer: '-1', name: 'Deep Station' }, geometry: ring(-200, 150, 40) },
      { type: 'way', id: 9100004, tags: { railway: 'subway', tunnel: 'yes', layer: '-2', ref: 'M1', name: 'Test Metro' }, geometry: [LL([-240, 0]), LL([240, 20])] });
    await p.route('**/*', r => {
      const u = r.request().url(), q = u.split('?')[0];
      if (q.startsWith('https://atools.test/')) return file(r, path.join(REPO, decodeURIComponent(q.slice(20))));
      let m;
      if ((m = q.match(/npm\/three@0\.170\.0\/(.*)$/))) return file(r, path.join(NM, 'three', m[1]));
      if ((m = q.match(/npm\/clipper-lib@6\.4\.2\/(.*)$/))) return file(r, path.join(NM, 'clipper-lib', m[1]));
      if ((m = q.match(/npm\/rhino3dm@8\.17\.0\/(.*)$/))) return file(r, path.join(NM, 'rhino3dm', m[1]));
      if ((m = q.match(/npm\/pdfjs-dist@6\.5\.438\/(.*)$/))) return file(r, path.join(NM, 'pdfjs-dist', m[1]));
      if ((m = q.match(/npm\/opentype\.js@1\.3\.4\/(.*)$/))) return file(r, path.join(NM, 'opentype.js', m[1]));
      if ((m = q.match(/npm\/@fontsource\/barlow-semi-condensed@5\.3\.1\/(.*)$/))) return file(r, path.join(NM, '@fontsource', 'barlow-semi-condensed', m[1]));
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
      if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
      if (u.includes('/terrarium/')) return r.fulfill({ path: DEM, contentType: 'image/png' });
      if (u.includes('se-tile-api.allen.ai/mosaic/superres/sr2023/')) { satlasHits++; return r.fulfill({ path: DEM, contentType: 'image/webp' }); }   // any picture will do
      if (/overpass|interpreter/.test(u)) return json(r, osm);
      if (u.includes('ghs-built-s')) {   // built-up land everywhere (every 10 m cell fully built), far more than the outlines of the fixture
        const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Range' };
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
        const g = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || ''), a = +g[1], b = +g[2];
        return r.fulfill({ status: 206, body: srf.range(a, b), headers: { ...cors, 'Content-Range': `bytes ${a}-${b}/37517959727`, 'Content-Type': 'image/tiff' } });
      }
      if (u.includes('archive-api.open-meteo')) return json(r, F.meteo(2025));
      // Wikidata: the geosearch lists three items near the site, the entity API names them (a listed mosque of 42 m, a clock tower, a hotel).
      if (u.includes('wikidata.org/w/api.php') && /list=geosearch/.test(u)) return json(r, { query: { geosearch: [{ title: 'Q1', lat: lat0 + 40 * mLat, lon: lng0 + 60 * mLng }, { title: 'Q2', lat: lat0 - 90 * mLat, lon: lng0 - 120 * mLng }, { title: 'Q3', lat: lat0, lon: lng0 }] } });
      if (u.includes('wikidata.org/w/api.php') && /wbgetentities/.test(u)) {
        const q = new URL(u).searchParams, ids = (q.get('ids') || '').split('|'), claimsOn = /claims/.test(q.get('props') || ''), cl = (p, v) => ({ [p]: [{ rank: 'normal', mainsnak: { datavalue: { value: v } } }] }), lab = t => ({ tr: { value: t } });
        const E = { Q1: { labels: lab('Test Camii'), claims: { ...cl('P31', { id: 'Q10' }), ...cl('P1435', { id: 'Q99' }), ...cl('P2048', { amount: '+42', unit: 'http://www.wikidata.org/entity/Q11573' }) } },
          Q2: { labels: lab('Test Kulesi'), claims: cl('P31', { id: 'Q11' }) }, Q3: { labels: lab('Test Oteli'), claims: cl('P31', { id: 'Q12' }) } }, kinds = { Q10: 'mosque', Q11: 'clock tower', Q12: 'hotel' }, out = {};
        ids.forEach(id => { if (claimsOn && E[id]) out[id] = { id, ...E[id] }; else if (!claimsOn && kinds[id]) out[id] = { id, labels: { en: { value: kinds[id] } } }; else out[id] = { id, missing: '' }; });
        return json(r, { entities: out });
      }
      return r.abort();   // Mapterhorn, Sentinel-2, JRC, GHSL, EMODnet, map tiles: offline
    });
    await p.goto('https://atools.test/tools/terrain-model/index.html'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => document.querySelector('#detail button.on').dataset.v === '801'), 'Site Model: Fine is the detail level a new visitor starts with');
    await p.evaluate(() => { document.querySelector('#size button[data-v="500"]').click(); document.querySelector('#detail button[data-v="201"]').click(); document.getElementById('build').click(); });
    await p.waitForFunction(() => /Model ready|could not|failed/i.test(document.getElementById('status').textContent), null, { timeout: 120000 }).catch(e => p.errs.push('build: ' + e.message));
    const st = (await p.textContent('#status')).trim();
    const tm = await p.evaluate(() => { const M = TM.M; return M && { n: M.T.n, src: M.T.src, relief: M.T.max - M.T.min, buildings: M.buildings.length, trees: M.trees.length, roads: M.lay.roads.length, streams: M.A.streams.length }; });
    ok(/Model ready/.test(st) && tm && tm.n === 201 && tm.relief > 1, `Site Model builds from the fallback DEM tiles: ${st} ${JSON.stringify(tm)}`);
    // Coverage check: the satellite says built-up land everywhere, the outlines cover a small part of it.
    const cover = await p.evaluate(async () => { const M = TM.M, note = () => document.getElementById('dataNote'), row = [...document.querySelectorAll('#dq .dq-row')].find(r => /Building outlines/.test(r.textContent)), g = document.getElementById('sGap'), gj = JSON.parse(TM.geoJson());
      const out = { share: M.outlineCover && M.outlineCover.share, gap: M.outlineCover && M.outlineCover.gap.length, note: note().innerText, hidden: note().hidden, row: row ? row.textContent : '', pill: row ? row.querySelector('.dq-pill').className : '', enabled: !g.disabled, attr: gj.attribution, dxf: TM.exportScene().note, step: document.getElementById('p-ghsls').textContent };
      g.checked = true; g.dispatchEvent(new Event('change', { bubbles: true })); const painted = TM.paint(512).getContext('2d').getImageData(0, 0, 512, 512).data; let orange = 0; for (let i = 0; i < painted.length; i += 4) if (painted[i] > 180 && painted[i + 1] < 140 && painted[i + 2] < 100) orange++;
      out.orange = orange; g.checked = false; g.dispatchEvent(new Event('change', { bubbles: true })); const dis = document.querySelector('#dataNote [data-gap="dismiss"]'); if (dis) dis.click(); out.after = note().hidden || !/incomplete/.test(note().innerText); return out; });
    ok(cover.share > 0 && cover.share < 0.5 && cover.gap > 100 && /^Buildings are incomplete here: only about \d+ % of the built-up area has an outline in (OpenStreetMap|Overture|OpenStreetMap and Overture)\.\s/.test(cover.note) && /Show where/.test(cover.note) && cover.after,
      `Site Model coverage check: ${Math.round(100 * cover.share)} % of the built-up land has an outline, a dismissable note says so ("${cover.note.split('\n')[0]}"), ${cover.gap} gap cells`);
    ok(/About \d+ % of the built-up area has a building outline/.test(cover.row) && /partial|estimate/.test(cover.pill) && cover.enabled && cover.orange > 500 && /incomplete here/.test(cover.attr) && /incomplete here/.test(cover.dxf) && /m² of building/.test(cover.step),
      `Site Model coverage check: the report row says it (${cover.pill.replace('dq-pill ', '')}), the gap layer paints ${cover.orange} px, the .geojson and the 3D file notes carry a clause`);
    ok(tm && tm.buildings > 20 && tm.roads > 0, `Site Model: buildings and roads from OSM (${tm && tm.buildings} buildings, ${tm && tm.roads} roads)`);
    const extra = await p.evaluate(() => { const M = TM.M; return { places: M.places.map(p => p.name), bathy: M.bathy, min: M.T.min, minNatural: M.T0.min, gj: JSON.parse(TM.geoJson()).features.filter(f => f.properties.layer === 'place').length, svg: /id="Labels"[^>]*>.*Test Camii/.test(TM.planSvg()), landmarks: M.landmarks, stats: document.getElementById('stats').innerText.replace(/\s+/g, ' ') }; });
    ok(extra.landmarks.some(l => l.name === 'Test Camii' && l.h === 42 && l.why === 'wikidata') && /Landmarks with their own height/.test(extra.stats) && /Prevailing wind/.test(extra.stats), `Site Model: a listed building takes its Wikidata height (42 m) and the site report sums up the new analyses ${JSON.stringify(extra.landmarks)}`);
    const lm = await p.evaluate(() => { const M = TM.M, g = JSON.parse(TM.geoJson()).features; return { minaret: M.buildings.filter(b => b.spire === 'minaret').length, monument: M.buildings.filter(b => b.spire === 'monument').map(b => b.height), station: M.buildings.some(b => b.tags && b.tags.name === 'Deep Station'), metro: M.lay.metro.length, gjMetro: g.filter(f => f.properties.layer === 'metro').length, rails: M.lay.rails.length }; });
    ok(lm.minaret >= 1 && lm.monument[0] === 22 && !lm.station, `Site Model: landmarks by rule (minaret node, 22 m monument, underground station left out): ${JSON.stringify(lm)}`);
    await p.evaluate(() => { const e = document.getElementById('sMetro'); e.checked = true; e.dispatchEvent(new Event('change')); }); await p.waitForTimeout(300);
    ok(lm.metro >= 1 && lm.gjMetro === lm.metro, 'Site Model: the metro tunnel is its own layer, in the .geojson, drawn when switched on');
    ok(extra.places.includes('Test Camii') && extra.places.includes('Test Kulesi') && !extra.places.includes('Test Oteli') && extra.gj === extra.places.length && extra.svg, `Site Model: Wikidata listed and historic buildings become labels (not the hotel), in GeoJSON and the plan ${JSON.stringify(extra.places)}`);
    // Layout once the model is there, at 1280 px: the setup folds to a 56 px strip of its steps, the card leaves the view
    // tools (Reset) clear and folds to its tabs, a changed setting lights Rebuild (and its strip button), changed back it
    // is quiet again; the strip reads in the dark theme; a step opens the setup again, and the tool bar wraps beside the card.
    await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(400);
    const lay = () => p.evaluate(() => { const rc = document.getElementById('results').getBoundingClientRect(), tools = [...document.querySelectorAll('#viewTools > :not([hidden])')].map(e => e.getBoundingClientRect()), b = document.getElementById('build');
      return { panel: Math.round(document.querySelector('.tool > .panel').getBoundingClientRect().width), steps: document.querySelectorAll('.step-strip .strip-step').length, ticks: document.querySelectorAll('.step-strip .step.done').length,
        clear: tools.length > 3 && tools.every(t => t.right <= rc.left + 0.5 || t.top >= rc.bottom), rcH: Math.round(rc.height), label: document.getElementById('buildLabel').textContent, quiet: b.classList.contains('quiet'), dirty: b.classList.contains('dirty'),
        stripDirty: !!document.querySelector('.step-strip .strip-main.dirty'), bg: getComputedStyle(document.querySelector('.tool > .panel')).backgroundColor, ink: getComputedStyle(document.querySelector('.strip-step .step')).backgroundColor }; });
    const l0 = await lay();
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/strip-light.png' });
    await p.click('#results .rc-min'); const l1 = await lay(); await p.click('#results .rc-min');
    await p.evaluate(() => document.getElementById('dTrees').click()); await p.waitForTimeout(50); const l2 = await lay();
    await p.evaluate(() => { document.getElementById('dTrees').click(); ATools.setTheme('dark', false); }); await p.waitForTimeout(50); const l3 = await lay();
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/strip-dark.png' });
    await p.evaluate(() => ATools.setTheme('light', false));
    await p.click('.step-strip .strip-step[data-i="1"]'); await p.waitForTimeout(300); const l4 = await lay();
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/panel-open.png' });
    ok(l0.panel === 56 && l0.steps === 4 && l0.ticks >= 3 && l0.clear && l0.label === 'Rebuild' && l0.quiet && !l0.dirty && l1.rcH < 110 && l1.clear && l2.dirty && l2.stripDirty && !l2.quiet && !l3.dirty && l3.quiet && l3.bg !== l0.bg && l3.ink !== l3.bg && l4.panel > 300 && l4.clear && !p.errs.length,
      `Site Model layout at 1280 px: the setup folds to a ${l0.panel} px strip of ${l0.steps} steps (${l0.ticks} ticked), the card leaves the tool bar clear (${l0.clear}) and folds to ${l1.rcH} px, a changed setting lights ${l2.label} (${l2.dirty}, strip ${l2.stripDirty}) and changed back is quiet (${l3.quiet}); dark strip ${l3.bg}; a step opens the setup (${l4.panel} px) and the tool bar wraps clear of the card (${l4.clear}) ${p.errs.join(' ')}`);
    await p.setViewportSize({ width: 1366, height: 900 });
    // Your files: a parcel (GeoJSON), a reference model (OBJ) and an underlay image, then the laser files with them.
    const parcel = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-80, -60], [90, -60], [90, 70], [-80, 70], [-80, -60]].map(([x, y]) => [lng0 + x * mLng, lat0 + y * mLat])] } };
    await p.setInputFiles('#fParcel', { name: 'parcel.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify(parcel)) });
    await p.setInputFiles('#fRef', { name: 'box.obj', mimeType: 'text/plain', buffer: Buffer.from('v 0 0 0\nv 20 0 0\nv 20 30 0\nv 0 30 0\nv 0 0 -10\nv 20 0 -10\nv 20 30 -10\nv 0 30 -10\nf 1 2 3 4\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n') });
    await p.setInputFiles('#fUnder', DEM);
    await p.waitForFunction(() => TM.UNDER && TM.REF && TM.M.parcel, null, { timeout: 30000 }).catch(e => p.errs.push('files: ' + e.message)); await p.waitForTimeout(300);
    const files = await p.evaluate(() => { const M = TM.M, g = JSON.parse(TM.geoJson()), L = TM.laser(); return { parcel: M.parcel && Math.round(M.parcel.area), gj: g.features.filter(f => f.properties.layer === 'parcel').length, svg: /id="Parcel"/.test(TM.planSvg()) && /id="Underlay"/.test(TM.planSvg()), scene: TM.exportScene().lines.filter(l => l.layer === 'Site::Parcel').length, ref: !!TM.REF && TM.REF.size.z > 25, under: !!TM.UNDER, laserLines: L.sheets.flatMap(s => s.items).reduce((a, it) => a + it.p.lines.length, 0), laserBld: L.sheets.flatMap(s => s.items).reduce((a, it) => a + it.p.lines.length, 0), nums: L.sheets.flatMap(s => s.items).reduce((a, it) => a + it.p.nums.length, 0), next: (() => { const mm = 1000 / +document.getElementById('lScale').value, on = new Set(M.plates.stacked.slice(1).flatMap((rg, k) => rg.flatMap(g => [g.outer, ...g.holes]).flatMap(r => r.map(([x, y]) => [k, ((x + M.half) * mm).toFixed(2), ((y + M.half) * mm).toFixed(2)].join())))); return L.sheets.flatMap(s => s.items).filter(it => it.p.lines.some(l => l.some(([x, y]) => on.has([it.p.plate, x.toFixed(2), y.toFixed(2)].join())))).length; })(), blocks: L.blocks.length, note: document.getElementById('refNote').textContent }; });
    ok(files.parcel > 21000 && files.parcel < 23000 && files.gj === 1 && files.svg && files.scene === 1 && files.ref && files.under, `Site Model: a parcel (GeoJSON), a reference model (OBJ, Y up) and an underlay load and show in the plan and the 3D file ${JSON.stringify(files)}`);
    // A PDF underlay: pdf.js (the CDN copy, checked by its SHA-384, here served from node_modules) draws page 1.
    const pdf = await p.evaluate(async () => {
      const src = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R>>endobj\n4 0 obj<</Length 26>>stream\n0 0 0 rg 50 25 100 50 re f\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';
      try { const u = await ATImport.underlay(new File([src], 'plan.pdf', { type: 'application/pdf' })), g = u.canvas.getContext('2d'), px = (x, y) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
        return { w: u.w, h: u.h, mm: u.pageMm.map(Math.round), mid: px(u.w / 2, u.h / 2), corner: px(5, 5) }; } catch (e) { return { err: e.why || e.message }; } });
    ok(pdf.w === 2400 && pdf.h === 1200 && pdf.mm[0] === 71 && pdf.mid.every(v => v < 40) && pdf.corner.every(v => v > 240), `Site Model: a PDF underlay is drawn by pdf.js 6 (page 1, a black box on white, 71 mm wide) ${JSON.stringify(pdf)}`);
    ok(files.laserLines > 3 && files.laserBld > files.blocks / 2 && files.nums > 10 && files.next > 1, `Site Model: laser plates carry the streets, the parcel, the building outlines and their numbers, and ${files.next} pieces the outline of the next plate`);
    // Laser by material: streets cut one plate down (less plate than with scored streets), one file per material with
    // the stacked preview, every building as many pieces as its height takes sheets, a base plate in another material,
    // hollow plates, a custom sheet size, wood blocks once each.
    const lz = await p.evaluate(async () => {
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); };
      const area = L => L.regions.slice(1).flat().reduce((a, g) => a + Math.abs(ATTerrain.signedArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(ATTerrain.signedArea(h)), 0), 0);
      const holes = L => L.regions.slice(1).flat().reduce((a, g) => a + g.holes.length, 0), count = S => S.reduce((a, s) => a + s.items.length, 0);
      const out = { gap: document.getElementById('lGap').value, road: document.getElementById('lRoad').value };
      set('lRoad', 'score'); const S = TM.laser(); set('lRoad', 'lower'); const D = TM.laser();
      const Fm = await TM.laserFiles('dxf'); out.merged = Fm.length + ':' + TM.laser().merged;   // buildings as thick as the plates share their sheets
      set('lBThick', '3');
      set('lNest', false); const N0 = TM.laser(), B0 = TM.blockSheets(); set('lNest', true); const N1 = TM.laser(), B1 = TM.blockSheets(), items = S_ => S_.reduce((a, sh) => a + sh.items.length, 0);
      out.nest = [N0.sheets.length, N1.sheets.length, B0.sheets.length, B1.sheets.length]; out.nestSame = items(N0.sheets) === items(N1.sheets) && items(B0.sheets) === items(B1.sheets);
      const prog = [], F = await TM.laserFiles('dxf', f => prog.push(f)), B = TM.blockSheets();
      out.prog = prog.length > 0 && prog[prog.length - 1] === 1 && prog.every((f, i) => !i || f >= prog[i - 1]);
      // Building numbers inside their pieces (none beside them); as editable text in the .dxf when asked.
      out.inside = B.sheets.flatMap(s => s.items).every(it => (it.p.nums || []).every(n => ATTerrain.inside(n.at, it.p.outer))) && B.sheets.flatMap(s => s.items).some(it => it.p.nums.length);
      set('lNumText', 'text'); const Ft = await TM.laserFiles('dxf'); set('lNumText', 'lines'); out.text = /\nTEXT\n/.test(Ft[1].data) && !/\nTEXT\n/.test(F[1].data);
      out.sea = document.getElementById('lSeaBox').hidden === !(TM.M.sea && TM.M.sea.some(v => v));
      set('lBase', true); set('lHollow', true); const H = TM.laser(), F3 = await TM.laserFiles('lbrn2');
      set('lSheet', 'custom'); out.wh = !document.getElementById('lSheetWH').hidden; set('lSheetW', '900'); set('lSheetH', '500'); const C = TM.laser();
      set('lMake', 'wood'); const W = TM.blockSheets(); out.matHidden = document.getElementById('lBThickBox').hidden;
      set('lBase', false); set('lHollow', false); set('lSheet', '1000x700'); set('lMake', 'layers'); set('lBThick', '2');
      return Object.assign(out, { score: Math.round(area(S)), lower: Math.round(area(D)), note: D.note, files: F.map(f => f.name), prev: /\nPREVIEW\n/.test(F[0].data) && /\nPREVIEW\n/.test(F[1].data),
        pieces: count(B.sheets), want: B.blocks.reduce((a, x) => a + x.layers, 0), multi: B.blocks.filter(x => x.layers > 1).length, groups: H.groups.map(g => g.id).join(), hollow: holes(H) > holes(D),
        f3: F3.map(f => f.name.replace(/^.*-(plates|base|buildings)-/, '$1-')), custom: [C.W, C.H], wood: count(W.sheets), nb: W.blocks.length });
    });
    ok(lz.gap === '0' && lz.road === 'lower' && !lz.note && lz.lower < lz.score && lz.files.length === 2 && /-plates-2mm-1to\d+\.dxf$/.test(lz.files[0]) && /-buildings-3mm-1to/.test(lz.files[1]) && lz.prev
      && lz.pieces === lz.want && lz.multi > 0 && lz.groups === 'plates,base' && lz.hollow && lz.f3.length === 3 && /^base-3mm-1to/.test(lz.f3[1]) && lz.wh && lz.custom.join() === '900,500' && lz.wood === lz.nb && lz.matHidden && lz.merged === '1:true' && lz.nestSame && lz.nest[1] <= lz.nest[0] && lz.nest[3] <= lz.nest[2] && lz.prog && lz.inside && lz.text && lz.sea && !p.errs.length,
      `Site Model laser: streets one plate down (${lz.lower} m² of plate against ${lz.score} scored), files ${lz.files.join(' ')} with the preview, ${lz.pieces} building pieces for ${lz.want} sheets, ${lz.groups}, hollow ${lz.hollow}, ${lz.f3.join(' ')}, custom ${lz.custom}, ${lz.wood} wood blocks, sheets with and without tight fitting (plates ${lz.nest[0]} → ${lz.nest[1]}, buildings ${lz.nest[2]} → ${lz.nest[3]}), progress ${lz.prog}, numbers inside the pieces ${lz.inside}, as text ${lz.text}, sea choice shown with the sea ${lz.sea} ${p.errs.join(' ')}`);
    await p.evaluate(() => { const e = document.getElementById('lExplode'); e.checked = true; e.dispatchEvent(new Event('change')); });
    const exploded = await p.evaluate(() => !!TM.parts.plates && TM.parts.plates.children.length >= 1 && !TM.parts.ground.visible);
    // Leaving the Laser tab takes the plate preview away.
    const tabOff = await p.evaluate(() => { const b = q => document.querySelector(`#dlTab [data-v="${q}"]`); b('laser').click(); const e = document.getElementById('lExplode'); e.checked = true; e.dispatchEvent(new Event('change')); const on = !!TM.parts.plates; b('model').click(); return on && !TM.parts.plates && !e.checked && TM.parts.ground.visible; });
    ok(exploded && tabOff && await p.evaluate(() => TM.parts.ground.visible && !TM.parts.plates), 'Site Model: the exploded plate preview shows and hides, and goes when the Laser tab is left');
    // The hatch on a made-up lake and river: only on them, on the plate in sight there, gone with its switch. The block of
    // a building cut as a hole rises as high in the preview as one on a scored outline.
    const hw = await p.evaluate(() => {
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); };
      const M = TM.M, h = M.half, keep = [M.lay.water, M.lay.waterways], mm = 1000 / +document.getElementById('lScale').value, out = {}, rw = 6 / mm;
      const lake = [[-0.6 * h, -0.5 * h], [-0.1 * h, -0.5 * h], [-0.1 * h, 0], [-0.6 * h, 0]], fresh = () => { M.plates = null; return TM.laser(); };
      M.lay.water = [{ outer: lake, holes: [] }]; M.lay.waterways = [{ pts: [[0.5 * h, -h - 20], [0.5 * h, h + 20]], width: rw, kind: 'river', tunnel: false }];
      set('lNest', false); set('lHatch', true); out.box = !document.getElementById('lHatchBox').hidden;
      const rows = L => L.groups[0].sheets.flatMap(s => s.items).flatMap(i => (i.p.plate === undefined ? [] : i.p.lines.filter(l => l.every(q => Math.abs(q[1] - l[0][1]) < 1e-6) && Math.abs((l[0][1] - 1.5) / 3 - Math.round((l[0][1] - 1.5) / 3)) < 1e-4).map(l => [(l[0][0] + l[l.length - 1][0]) / 2 / mm - h, l[0][1] / mm - h, i.p.plate])));
      const R = rows(fresh()), top = q => { let k = M.plates.stacked.length - 1; while (k > 0 && !M.plates.stacked[k].some(g => ATTerrain.inside(q, g.outer) && !g.holes.some(o => ATTerrain.inside(q, o)))) k--; return k; };
      const inLake = q => ATTerrain.inside(q, lake), inRiver = q => Math.abs(q[0] - 0.5 * h) < rw / 2;
      out.lake = R.filter(inLake).length; out.river = R.filter(inRiver).length; out.dry = R.filter(q => !inLake(q) && !inRiver(q)).length; out.top = R.every(q => top(q) === q[2]);
      set('lHatch', false); out.off = rows(fresh()).filter(q => inLake(q) || inRiver(q)).length; set('lHatch', true);
      M.lay.water = keep[0]; M.lay.waterways = keep[1]; set('lNest', true); M.plates = null;
      const high = () => { set('lExplode', true); const c = TM.parts.plates.children, a = c[c.length - 1].geometry.attributes.position; let m = -Infinity; for (let i = 0; i < a.count; i++) m = Math.max(m, a.getZ(i)); set('lExplode', false); return +m.toFixed(2); };
      out.score = high(); set('lBld', 'hole'); out.hole = high();
      // The plates alone, with a building pushed over the edge of the square: every edge of the mesh has its counterpart.
      const b0 = M.buildings.find(b => !b.wall && !b.bridge), o0 = b0.outer, cx = Math.min(...o0.map(q => q[0])); b0.outer = o0.map(q => [q[0] - cx - h - 3, q[1]]); M.plates = null;
      set('lExpBld', false); set('lExplode', true); const at = TM.parts.plates.children[0].geometry.attributes.position, E = new Map(), key = i => [at.getX(i), at.getY(i), at.getZ(i)].map(v => v.toFixed(3)).join();
      for (let i = 0; i < at.count; i += 3) for (let j = 0; j < 3; j++) { const e = key(i + j) + '|' + key(i + (j + 1) % 3); E.set(e, (E.get(e) || 0) + 1); }
      out.open = 0; E.forEach((c, e) => { out.open += Math.max(0, c - (E.get(e.split('|').reverse().join('|')) || 0)); }); out.edges = E.size;
      set('lExplode', false); set('lExpBld', true); b0.outer = o0; M.plates = null; set('lBld', 'score'); return out;
    });
    ok(hw.box && hw.lake > 5 && hw.river > 10 && hw.dry === 0 && hw.top && hw.off === 0 && hw.hole === hw.score && hw.edges > 100 && hw.open === 0,
      `Site Model laser: water hatch of ${hw.lake} lines on a lake and ${hw.river} on a river (${hw.dry} elsewhere), on the plate in sight, none with the switch off; a building cut as a hole reaches ${hw.hole} m in the preview, on a scored outline ${hw.score} m; the plates with the holes are closed (${hw.open} open of ${hw.edges} edges)`);
    // Your own building outlines (a GeoJSON file of ten footprints, one lying on a map building), the note's OpenStreetMap link
    // and the quiet Retry for the sources that did not answer (satellite scenes are offline here).
    {
      const wait = () => p.waitForFunction(() => window.TM && TM.M && !document.getElementById('build').disabled && !document.getElementById('progress').offsetParent, null, { timeout: 120000 }).catch(e => p.errs.push('own: ' + e.message));
      const stat = () => p.evaluate(() => { const o = b => b.tags && b.tags['atools:source'] === 'own file', all = TM.M.buildings.filter(b => !b.wall && !b.bridge && !b.spire);
        return { own: all.filter(o).length, map: all.filter(b => !o(b)).length, from: TM.M.from, ownH: all.filter(o).map(b => Math.round(b.z1 - b.z0)), note: document.getElementById('ownNote').textContent }; });
      const before = await stat();
      const seaTop = await p.evaluate(() => { const M = TM.M; if (!M.sea || M.bathy) return null; let mx = -9, n = 0; for (let k = 0; k < M.sea.length; k++) if (M.sea[k]) { n++; mx = Math.max(mx, M.T.z[k]); } return { n, mx }; });
      ok(!seaTop || seaTop.mx <= 0.001, `Site Model: the flat sea stays at sea level after benches and pads (${seaTop ? seaTop.n + ' sea nodes, highest ' + seaTop.mx.toFixed(3) + ' m' : 'no sea in this square'})`);
      const b0 = await p.evaluate(() => { const b = TM.M.buildings.find(x => !x.wall && !x.bridge && !x.spire && x.outer.length >= 4 && Math.abs(x.outer[0][0]) < 200 && Math.abs(x.outer[0][1]) < 200); return b.outer; });
      const ring = r => [...r, r[0]].map(q => { const g = LL(q); return [g.lon, g.lat]; }), south = [...Array(9)].map((_, i) => ring([[-240 + i * 55, -235], [-240 + i * 55 + 20, -235], [-240 + i * 55 + 20, -215], [-240 + i * 55, -215]]));
      const own = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'On a map building', height: 33 }, geometry: { type: 'Polygon', coordinates: [ring(b0)] } },
        ...south.map((r, i) => ({ type: 'Feature', properties: i % 3 === 0 ? { 'building:levels': 5 } : i % 3 === 1 ? { Height: '14,5 m' } : {}, geometry: { type: 'Polygon', coordinates: [r] } }))] };
      await p.setInputFiles('#fOwn', { name: 'own.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify(own)) });
      await p.waitForFunction(() => TM.M && TM.M.from && TM.M.from.ownBuildings === 10, null, { timeout: 120000 }).catch(e => p.errs.push('own import: ' + e.message)); await wait();
      const a = await stat(), ui = await p.evaluate(() => { const gj = JSON.parse(TM.geoJson()), row = [...document.querySelectorAll('#dq .dq-row')].find(r => /Building outlines/.test(r.textContent));
        return { gj: gj.features.filter(f => f.properties.outline_source === 'your file').length, attr: gj.attribution, row: row ? row.textContent : '', proj: (JSON.parse(TM.projectJson()).ownBuildings || { items: [] }).items.length, dxf: TM.exportScene().note,
          link: (document.querySelector('#dataNote a[href*="openstreetmap.org/edit"]') || {}).href || '', quiet: [...document.querySelectorAll('#dataNote .quiet')].map(e => e.parentElement.textContent), dqQuiet: document.querySelectorAll('#dq .dq-row .quiet').length }; });
      ok(a.own === 10 && a.from.ownBuildings === 10 && a.map < before.map && a.ownH.includes(33) && a.ownH.some(v => v === 14 || v === 15) && /10 building outlines/.test(a.note) && /lie inside the square/.test(a.note) && /WGS 84/.test(a.note),
        `Site Model, your building outlines: 10 outlines from a GeoJSON file are in the model (heights ${[...new Set(a.ownH)].join(', ')} m), ${before.map - a.map} map buildings under them left out, the note says "${a.note.slice(0, 70)}…"`);
      ok(ui.gj === 10 && /your file/.test(ui.attr) && /from your file/.test(ui.row) && ui.proj === 10 && /your file/.test(ui.dxf), 'Site Model, your building outlines: marked in the GeoJSON, its credit, the report row, the 3D file note and saved in the project file');
      ok(/^https:\/\/www\.openstreetmap\.org\/edit#map=18\/[\d.]+\/[\d.]+$/.test(ui.link), `Site Model: the incomplete-buildings note links to the OpenStreetMap editor at the site (${ui.link})`);
      ok(ui.quiet.length >= 1 && ui.quiet.every(t => /did not answer.*Retry$/.test(t.trim())) && ui.dqQuiet >= 1, `Site Model: a source that did not answer says what is missing in a plain sentence with a quiet Retry beside it ("${(ui.quiet[0] || '').trim().slice(0, 90)}")`);
      await p.evaluate(() => { const e = document.getElementById('ownOnly'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
      await p.waitForFunction(() => TM.M.from.ownDropped > 0 && TM.M.buildings.filter(b => !b.wall && !b.bridge && !b.spire && !(b.tags && b.tags['atools:source'] === 'own file')).length === 0, null, { timeout: 120000 }).catch(e => p.errs.push('own only: ' + e.message)); await wait();
      const only = await stat();
      ok(only.own === 10 && only.map === 0, `Site Model, your building outlines: "Use only my file" leaves out every map building (${only.map} left, ${only.own} of yours)`);
      await p.evaluate(() => document.getElementById('ownClear').click());
      await p.waitForFunction(() => !(TM.M.from && TM.M.from.ownBuildings), null, { timeout: 120000 }).catch(e => p.errs.push('own clear: ' + e.message)); await wait();
      const back = await stat();
      ok(back.own === 0 && back.map === before.map, `Site Model, your building outlines: removing the outlines brings the map buildings back (${back.map} of ${before.map})`);
    }
    // OpenStreetMap answers after a stand-in build and the answer is "no": the data stays on offer in the note and in the Report tab.
    {
      const late = await p.evaluate(async () => {
        const out = {}, note = () => document.querySelector('#dataNote [data-late="use"]'), rep = () => document.querySelector('#dq [data-late="use"]'), d = () => document.getElementById('osmAsk'), frame = () => new Promise(r => setTimeout(r, 50));
        const M0 = TM.M; out.none = !note() && !rep();
        TM.askLate(); out.says = /still take the new data later/.test(d().textContent); d().dispatchEvent(new Event('cancel', { cancelable: true })); await frame();
        out.esc = !d() && !!note() && !!rep() && TM.M === M0;
        document.querySelector('#dataNote [data-late="hide"]').click(); out.hidden = !note() && !!rep();
        const t = document.getElementById('dTrees') || document.querySelector('#gData input[type="checkbox"]'); t.checked = !t.checked; rep().click(); await frame(); out.changed = TM.M === M0 && !document.getElementById('build').disabled && !!rep(); t.checked = !t.checked;
        rep().click(); await frame(); for (let i = 0; i < 600 && (TM.M === M0 || document.getElementById('build').disabled); i++) await new Promise(r => setTimeout(r, 200));
        out.rebuilt = TM.M !== M0 && TM.M.buildings.length === M0.buildings.length; out.gone = !note() && !rep();
        return out;
      });
      ok(Object.values(late).every(Boolean), `Site Model: OpenStreetMap data that was answered "no" stays on offer in the note and the Report tab, and one press takes it ${JSON.stringify(late)}`);
    }
    const sizes = {};
    for (const k of ['lbrn', 'lpdf', 'ldxf', 'bcsv', 'lsvg', '3dm', 'dxf', 'obj', 'stl', '3mf', 'glb', 'dae', 'ifc', 'svg', 'tif', 'tifhand', 'geojson', 'shp', 'kmz']) {
      try { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(x => document.querySelector(`[data-x="${x}"]`).click(), k)]); sizes[k] = fs.statSync(await dl.path()).size; } catch (e) { sizes[k] = 0; }
    }
    const failedDl = Object.keys(sizes).filter(k => !sizes[k]); if (failedDl.length) console.log('  (no download event for: ' + failedDl.join(' ') + ')');
    const again = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => document.querySelector('[data-x="3dm"]').click())]).then(([d]) => d.path()).then(f => fs.statSync(f).size).catch(() => 0);
    ok(again === sizes['3dm'], `Site Model: a second .3dm export matches the first (${again} bytes; rhino3dm used to corrupt its heap on block definitions)`);
    ok(Object.values(sizes).every(v => v > 500), `Site Model: every download is made (${Object.entries(sizes).map(([k, v]) => k + ' ' + (v / 1e3).toFixed(0) + ' kB').join(', ')}) ${p.errs.join(' ')}`);
    // NURBS: the .3dm holds one ground surface and the buildings as extrusions instead of meshes.
    const nb = await p.evaluate(async () => { const bytes = await ATExport.write3dm(TM.exportScene({ nurbs: true })), rh = await ATExport.rhino(), doc = rh.File3dm.fromByteArray(bytes), out = { surf: 0, ext: 0, mesh: 0 };
      for (let i = 0; i < doc.objects().count; i++) { const g = doc.objects().get(i).geometry(), t = g.constructor.name; if (/NurbsSurface/.test(t)) out.surf++; else if (/Extrusion/.test(t)) out.ext++; else if (/Mesh/.test(t)) out.mesh++; }
      out.b = TM.M.buildings.length; return out; });
    ok(nb.surf === 1 && nb.ext === nb.b && nb.b > 10, `Site Model: NURBS .3dm has the ground as one surface and ${nb.ext} buildings as extrusions (${JSON.stringify(nb)})`);
    // The new 3D files read back with three.js's own loaders (glTF, COLLADA, 3MF), the IFC as a STEP file with every
    // reference defined; with UTM chosen they stay near 0, 0 and carry the UTM point. The .3dm knows its location.
    const rr = await p.evaluate(async () => {
      const box = o => { const T = window.THREE_ || null; let n = 0, mx = 0; o.traverse(c => { if (c.isMesh) n++; const a = c.geometry && c.geometry.attributes.position; if (a) for (let i = 0; i < a.count; i++) mx = Math.max(mx, Math.abs(a.getX(i)), Math.abs(a.getY(i)), Math.abs(a.getZ(i))); }); return { n, mx: Math.round(mx) }; };
      const [{ GLTFLoader }, { ColladaLoader }, { ThreeMFLoader }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/ColladaLoader.js'), import('three/addons/loaders/3MFLoader.js')]);
      const crs = document.getElementById('xCrs'); crs.value = 'utm';
      const X = TM.exportScene(), glb = ATExport.writeGlb(X), dae = ATExport.writeDae(X), ifc = ATExport.writeIfc(X), mf = await TM.print3mf(5000);
      const gl = await new Promise((res, rej) => new GLTFLoader().parse(glb, '', res, rej)), co = new ColladaLoader().parse(dae, ''), tm = new ThreeMFLoader().parse(mf.buffer.slice(mf.byteOffset, mf.byteOffset + mf.byteLength));
      const defs = new Set([...ifc.matchAll(/^#(\d+)=/gm)].map(m => m[1])), refs = [...ifc.replace(/'[^']*'/g, '').matchAll(/#(\d+)/g)].map(m => m[1]);
      const rh = await ATExport.rhino(), doc = rh.File3dm.fromByteArray(await ATExport.write3dm(X)), ea = doc.settings().earthAnchorPoint;
      crs.value = 'local';
      return { b: TM.buildingGroups(TM.M.buildings).length, half: TM.M.half, gl: box(gl.scene), glExtras: gl.scene.children[0] && gl.scene.children[0].userData.crs, mats: gl.parser.json.materials.length, co: box(co.scene), coUp: co.scene.rotation.x, tm: box(tm), tmObjs: tm.children.length,
        ifc: { proxies: (ifc.match(/=IFCBUILDINGELEMENTPROXY\(/g) || []).length, map: /IFCMAPCONVERSION/.test(ifc), refsOk: refs.every(r => defs.has(r)), n: defs.size }, ea: [ea.earthBasepointLatitude, ea.earthBasepointLongitude].map(v => +v.toFixed(4)), site: [TM.M.site.lat, TM.M.site.lng].map(v => +v.toFixed(4)) };
    });
    ok(rr.gl.n > rr.b && rr.gl.mx < rr.half * 1.6 + 200 && /^EPSG:326/.test(rr.glExtras) && rr.mats >= 5 && rr.co.n > rr.b && rr.co.mx < rr.half * 1.6 + 200 && rr.tmObjs >= 1 && rr.tm.n >= 2
      && rr.ifc.proxies >= rr.b && rr.ifc.map && rr.ifc.refsOk && rr.ea.join() === rr.site.join() && !p.errs.length,
      `Site Model: .glb (${rr.gl.n} meshes, ${rr.mats} materials, ${rr.glExtras}), .dae (${rr.co.n} meshes) and .3mf (${rr.tm.n} objects) read back with the three.js loaders near 0, 0 in UTM (largest ${rr.gl.mx} / ${rr.co.mx} m); .ifc ${rr.ifc.n} entities, ${rr.ifc.proxies} proxies, map conversion ${rr.ifc.map}, references ${rr.ifc.refsOk}; .3dm location ${rr.ea} ${p.errs.join(' ')}`);
    // 3D print: a width to fit, a frame with lettering, water sunk; every body closed; the .3mf reads back with its
    // coloured bodies. Data quality: the report block and a pill on the layer rows.
    const pr = await p.evaluate(async () => {
      const open = t => { const E = new Map(), k = q => q.map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(','); t.forEach(tr => { for (let i = 0; i < 3; i++) { const e = k(tr[i]) + '|' + k(tr[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); } });
        let bad = 0; E.forEach((v, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== v) bad++; }); return bad; };
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); };
      set('xStl', 'fit:150'); set('xFrame', true); set('xWaterIn', true); set('xFrameText', 'Çeşme kıyısı, Aralık 2026');
      await TM.printFont();
      const o = TM.printOpts(), pp = TM.printParts(o.scale, o), mf = await TM.print3mf(o.scale, o);
      set('xLetters', 'engraved'); const oe = TM.printOpts(), pe = TM.printParts(oe.scale, oe), se = TM.printParts(oe.scale, { ...oe, stl: true }); set('xLetters', 'raised'); set('xFrameText', '');
      const cutOpen = [pe.frame, ...pe.text, se.frame].reduce((s, t) => s + open(t), 0), frameNote = document.getElementById('frameNote').textContent;
      const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js'), tm = new ThreeMFLoader().parse(mf.buffer.slice(mf.byteOffset, mf.byteOffset + mf.byteLength));
      let objs = 0; tm.traverse(c => { if (c.isMesh) objs++; });
      const note = document.getElementById('printNote').textContent;
      set('xStl', '5000'); set('xFrame', false);
      return { w: pp.size[0], open: [pp.ground, pp.frame, pp.water, pp.green, pp.woods, ...pp.text, ...pp.buildings].reduce((s, t) => s + open(t), 0), text: pp.text.length, objs, note, cutOpen, cutText: pe.text.length, stlCut: se.text.length, letters: pp.letters, frameNote,
        dq: document.querySelectorAll('#dq .dq-row').length, pills: document.querySelectorAll('#glList .dq-pill').length };
    });
    ok(Math.abs(pr.w - 160) < 0.01 && pr.open === 0 && pr.letters && pr.text > 20 && pr.cutOpen === 0 && pr.cutText === pr.text && pr.stlCut === 0 && /characters fit/.test(pr.frameNote) && pr.objs >= 4 && /mm · 1:/.test(pr.note) && pr.dq >= 5 && pr.pills >= 3,
      `Site Model: 3D print 150 mm wide with a frame (${pr.w} mm) lettered in the frame's font (${pr.text} letter shells raised; cut in: frame closed, ${pr.cutText} fillings in the .3mf, none in the .stl), "${pr.frameNote}", every body closed, .3mf with ${pr.objs} coloured bodies, "${pr.note}"; data quality ${pr.dq} rows, ${pr.pills} layer pills`);
    // 3D print, trees, recesses and grooves: trees (four made up here) are closed solids in their own body and in the .stl,
    // left out when too small at 1:25000 or with Trees off; roads are empty recesses cut along their outlines (no road
    // body), green is flush; a water hollow with grooves on a made-up sea, cut along its outline; the preview shows the bodies in place of the model and goes away again. The pieces of a
    // building are one object in the 3D files: a merlon with its wall, a part with its building, a minaret with its mosque.
    const pt = await p.evaluate(async () => {
      const open = t => { const E = new Map(), k = q => q.map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(','); t.forEach(tr => { for (let i = 0; i < 3; i++) { const e = k(tr[i]) + '|' + k(tr[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); } });
        let bad = 0; E.forEach((v, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== v) bad++; }); return bad; };
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); };
      const M = TM.M, keepTrees = M.trees, keepSea = M.sea, keepLaySea = M.lay.sea, h = M.half, out = {};
      M.trees = [[0.3, 0.2, 'broad', 6], [-0.3, 0.25, 'conifer', 5], [0.2, -0.3, 'shrub', 3], [-0.2, -0.2, 'broad', 1.5]].map(([x, y, kind, r]) => ({ x: x * h, y: y * h, r, h: 4 * r, kind, src: 'osm' }));
      M.sea = new Uint8Array(M.T.n * M.T.n); for (let j = 0; j < M.T.n; j++) for (let i = 0; i < M.T.n * 0.15; i++) M.sea[j * M.T.n + i] = 1;   // a sea along the west side
      M.lay.sea = [{ outer: [[-h, -h], [-0.7 * h, -h], [-0.7 * h, h], [-h, h]], holes: [] }];
      set('xStl', 'fit:150'); set('xTree', 'mesh'); set('xHatch', true); set('xWaterIn', true);
      let o = TM.printOpts(), pp = TM.printParts(o.scale, o), ps = TM.printParts(o.scale, { ...o, stl: true });
      out.trees = pp.trees.length; out.left = pp.treesLeft; out.grooved = pp.grooved; out.water = pp.water.length; out.stlWater = ps.water.length;
      out.open = [pp.ground, pp.water, pp.green, pp.woods, ...pp.trees, ps.ground, ps.woods].reduce((s, t) => s + open(t), 0);
      out.grooves = ps.grooveNodes;
      out.bodies = TM.printBodies(pp).filter(b => b.shells.length).map(b => b.name);
      const stl = TM.printStl(o.scale, o); out.stlTris = new DataView(stl.buffer || stl, stl.byteOffset || 0).getUint32(80, true);
      out.recessed = pp.recessed; out.need = [ps.ground, ps.woods, ps.frame, ...ps.buildings, ...ps.trees, ...ps.text].reduce((s, t) => s + t.length, 0); out.expLeft = M.trees.filter(t => 2 * t.r * pp.mm < 0.8).length;
      set('xStl', '25000'); o = TM.printOpts(); out.small = TM.printParts(o.scale, o).trees.length; out.note = document.getElementById('printNote').textContent;
      set('xStl', 'fit:150'); set('xTree', 'off'); o = TM.printOpts(); out.off = TM.printParts(o.scale, o).trees.length; set('xTree', 'mesh');
      // The preview.
      set('xPreview', true); out.prev = { shown: !!(TM.parts.print && TM.parts.print.visible), model: TM.parts.ground.visible, note: document.getElementById('printPrevNote').textContent };
      set('xPreview', false); out.prev.gone = !TM.parts.print && TM.parts.ground.visible;
      // The sea as one named flat surface on the Water layer of the 3D files.
      const xw = TM.exportScene({ trees: 'off' }).meshes.filter(m => m.layer === 'Water'); out.waterMeshes = xw.map(m => `${m.name} ${m.idx.length / 3} triangles at ${m.pos[2].toFixed(2)} m`);
      M.trees = keepTrees; M.sea = keepSea; M.lay.sea = keepLaySea;
      // Pieces of one building.
      const sq = (x, y, w, d = w) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
      const B = [{ outer: sq(0, 0, 20), holes: [], tags: { building: 'yes' } }, { outer: sq(20, 0, 20), holes: [], tags: { building: 'yes' } },
        { outer: sq(100, 0, 30, 2), holes: [], wall: true, tags: {} }, { outer: sq(130, 0, 30, 2), holes: [], wall: true, tags: {} }, { outer: sq(110, 0.5, 1), holes: [], wall: true, merlon: true, tags: {} },
        { outer: sq(200, 0, 30), holes: [], tags: { building: 'mosque' } }, { outer: sq(204, 30, 3), holes: [], wall: true, spire: 'minaret', tags: {} }, { outer: sq(210, 10, 8), holes: [], tags: { 'building:part': 'yes' } },
        { outer: sq(300, 0, 3), holes: [], wall: true, spire: 'minaret', tags: {} }];
      out.groups = TM.buildingGroups(B).map(g => g.join('+'));
      // In the model: a click on the minaret or the part selects the mosque (the main body), on a merlon its wall; the
      // laser numbers the mosque and its part with one number, a and b. A building of several pieces keeps the heights of
      // the data (no arrow, no fields, setHeight does nothing); a building of one piece can still be edited.
      B.forEach(b => { b.z0 = 0; b.z1 = 10; b.gid = 'g' + b.outer[0].join('_'); });
      TM.groupBuildings(B);
      out.main = [TM.pieceOf(B[6]) === B[5], TM.pieceOf(B[7]) === B[5], TM.pieceOf(B[4]) === B[2], TM.pieceOf(B[0]) === B[0]];
      out.fixed = [!TM.editable(B[5]), !TM.editable(TM.pieceOf(B[7])), TM.editable(B[0]), TM.editable(B[8]) === false];
      { const keep = M.buildings; M.buildings = B; const z = B[5].z1; TM.setHeight(B[5], 40); out.fixed.push(B[5].z1 === z && !Object.keys(TM.edits).includes(B[5].gid)); M.buildings = keep; }
      const keepB = M.buildings; M.buildings = B; out.nos = TM.laserBlocks().map(x => String(x.no)); M.buildings = keepB;
      // Sudden jumps eased in the model (the shore of the flat sea here): some nodes differ from the measured ground kept
      // for the drawings and GIS files, and the 3D file note says so.
      let dz = 0; for (let k = 0; k < M.T.z.length; k++) dz = Math.max(dz, Math.abs(M.T.z[k] - M.Tx.z[k]));
      out.smooth = { eased: M.eased, dz: +dz.toFixed(2), note: /sudden jumps in the ground eased/.test(TM.exportScene().note) };
      return out;
    });
    ok(pt.trees >= 2 && pt.left >= pt.expLeft && pt.small === 0 && pt.off === 0 && pt.open === 0 && pt.bodies.includes('Trees') && !pt.bodies.includes('Roads') && pt.grooved && pt.water > 0 && pt.stlWater === 0 && pt.grooves > 20 && pt.stlTris === pt.need
      && /too small to print/.test(pt.note) && pt.prev.shown && !pt.prev.model && /as it will be written/.test(pt.prev.note) && pt.prev.gone
      && pt.groups.join() === ['0', '1', '2+3+4', '5+6+7', '8'].join() && pt.main.every(Boolean) && pt.fixed.length === 5 && pt.fixed.every(Boolean) && pt.waterMeshes.some(t => /^sea \d+ triangles at 0\.05 m$/.test(t)) && pt.nos.some(n => /^\d+a$/.test(n) && pt.nos.includes(n.slice(0, -1) + 'b')) && pt.smooth.eased > 0 && pt.smooth.dz > 0 && pt.smooth.note,
      `Site Model: 3D print with ${pt.trees} tree solids (${pt.left} too small, none at 1:25000 or with Trees off), every body closed, bodies ${pt.bodies.join(', ')}; ${pt.recessed} roads cut as recesses; ${pt.grooves} groove nodes in the sea; .stl ${pt.stlTris} triangles with the recesses and trees; preview ${JSON.stringify(pt.prev)}; building groups ${pt.groups.join(' · ')}, a click selects the main body ${pt.main.join()}, heights of several pieces fixed ${pt.fixed.join()}, laser numbers ${pt.nos.join(' ')}; water surfaces ${pt.waterMeshes.join(', ')}; sudden jumps eased ${JSON.stringify(pt.smooth)}`);
    // Analysis maps: every one paints and has a legend; flood and catchments come from the flow analysis.
    const maps = await p.evaluate(async () => { const out = {}; for (const k of ['tri', 'tpi', 'curv', 'flood', 'basins', 'slr', 'slope']) { const s = document.getElementById('mapOn'); s.value = k; s.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 120)); out[k] = document.getElementById('legend').children.length; } const A = TM.M.A; out.basinCount = A.basins.length; out.hand = A.hand.length === TM.M.T.z.length; return out; });
    ok(['tri', 'tpi', 'curv', 'flood', 'basins', 'slr'].every(k => maps[k] >= 2) && maps.basinCount >= 1 && maps.hand, `Site Model: analysis maps draw with legends ${JSON.stringify(maps)}`);
    for (const v of ['axo', 'plan', 'section', 'persp']) await p.evaluate(x => document.querySelector(`#view button[data-v="${x}"]`).click(), v);
    for (const v of ['atlas', 'ink', 'sat', 'clay']) await p.evaluate(x => document.querySelector(`#style button[data-v="${x}"]`).click(), v);
    ok(!p.errs.length, `Site Model: views and styles switch without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    // New layout: the results card after the build, the ground layer picker, the viewer's mouse and the dark view.
    const ui = await p.evaluate(async () => {
      const out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
      out.card = !document.getElementById('results').hidden && /Kadıköy/.test(document.getElementById('rcTitle').textContent) && document.querySelectorAll('.rc-tabs button').length === 5;
      out.tools = !document.getElementById('viewTools').hidden && document.querySelector('#view button.on').textContent === '3D';
      out.ticks = ['gSite', 'gData', 'gShape', 'gFiles'].map(id => document.querySelector(`#${id} .step`).classList.contains('done')).join();
      out.chips = [...document.querySelectorAll('#glCats .chip')].map(c => c.textContent).join('|');
      document.querySelector('#glCats [data-cat="water"]').click(); document.querySelector('#glList [data-k="flood"]').click(); await wait(150);
      out.flood = [document.getElementById('mapOn').value, document.querySelector('#fGround .fold-sum').textContent, !!document.querySelector('#glList .gl-row.on + .gl-legend #legend'), document.querySelector('#glList .gl-row.on svg') !== null];
      document.querySelector('#glCats [data-cat="img"]').click(); document.querySelector('#glList [data-k="img:eox"]').click(); await wait(100);
      out.img = [document.querySelector('#style button.on').dataset.v, document.getElementById('satSrc').value, document.querySelector('#fGround .fold-sum').textContent];
      document.querySelector('#glCats [data-cat="terrain"]').click(); document.querySelector('#glList [data-k=""]').click(); await wait(100);
      out.plain = [document.getElementById('mapOn').value, document.querySelector('#style button.on').dataset.v];
      // Pressed again, a layer turns off; "Maps over the imagery" keeps both; the legend survives every redraw.
      const row = k => document.querySelector(`#glList [data-k="${k}"]`), cat = c => document.querySelector(`#glCats [data-cat="${c}"]`).click();
      cat('water'); row('flood').click(); row('flood').click(); await wait(100); out.toggle = document.getElementById('mapOn').value;
      row('slr').click(); cat('veg'); cat('water'); row('basins').click(); cat('sun'); cat('water'); await wait(100);
      document.getElementById('glOver').checked = true; cat('img'); row('img:s2').click(); await wait(100);
      out.over = [document.getElementById('mapOn').value, document.querySelector('#style button.on').dataset.v];
      row('img:s2').click(); document.getElementById('glOver').checked = false; await wait(200);
      out.after = [document.querySelector('#style button.on').dataset.v, !!document.getElementById('legend') && document.getElementById('legend').isConnected, !!document.getElementById('slrBox'), /null/.test(document.getElementById('fGround').textContent)];
      cat('terrain'); row('').click(); await wait(100);
      const c = TM.controls; out.mouse = [c.mouseButtons.RIGHT, c.zoomToCursor]; out.shadowMap = TM.sun.shadow.map && TM.sun.shadow.map.width;
      ATools.setTheme('dark'); await wait(100); out.dark = getComputedStyle(document.querySelector('.tm-view')).backgroundColor;
      ATools.setTheme('light'); await wait(100); out.light = getComputedStyle(document.querySelector('.tm-view')).backgroundColor;
      return out;
    });
    ok(ui.card && ui.tools && ui.ticks === 'true,true,true,true' && /Terrain7.*Vegetation8.*Imagery4/.test(ui.chips), `Site Model layout: the results card with the site and five tabs, the view tools, every step ticked, the layer categories (${ui.chips}) ${ui.ticks}`);
    ok(ui.flood.join() === 'flood,Flood,true,true' && ui.img.join() === 'sat,eox,EOX cloudless' && ui.plain.join() === ',clay' && ui.toggle === '' && ui.over.join() === 'basins,sat' && ui.after.join() === 'clay,true,true,false', `Site Model: the ground layer picker sets the map (its legend under the row, a water section as the icon), the imagery instead of the map, back to plain; pressed again a layer turns off, maps over the imagery on request, no stray text ${JSON.stringify(ui)}`);
    // Satlas 2.5 m imagery: the first imagery row, read from its tiles (mocked), credited in the exports that use it.
    const sl = await p.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), row = k => document.querySelector(`#glList [data-k="${k}"]`);
      document.querySelector('#glCats [data-cat="img"]').click(); const rows = [...document.querySelectorAll('#glList .gl-row')].map(b => b.dataset.k).join();
      row('img:satlas').click(); for (let i = 0; i < 100 && !(TM.M.satlas && (TM.M.satlas.rgb || TM.M.satlas.error)); i++) await wait(100);
      const s = TM.M.satlas || {}, out = { rows, src: document.getElementById('satSrc').value, rgb: !!s.rgb, err: s.error || '', cover: s.cover, year: s.year, sum: document.querySelector('#fGround .fold-sum').textContent,
        attr: JSON.parse(TM.geoJson()).attribution, desc: row('img:satlas').textContent || '' };
      row('img:satlas').click(); await wait(100); out.after = document.getElementById('satSrc').value + ',' + document.querySelector('#style button.on').dataset.v;
      return out;
    });
    ok(sl.rows.startsWith('img:satlas,img:s2,') && sl.src === 'satlas' && sl.rgb && sl.cover > 0.99 && sl.year === 2023 && satlasHits > 0 && /Satlas 2\.5 m/.test(sl.sum) && /sharpened by AI/.test(sl.desc) && /imagery Satlas super-resolution 2023, Allen Institute for AI \(ODC-By\)/.test(sl.attr) && /clay/.test(sl.after) && !p.errs.length,
      `Site Model: Satlas 2.5 m is the first imagery row (above Sentinel-2, said to be sharpened by AI), read from its tiles (${satlasHits}), credited in the GeoJSON; pressed again it goes back ${JSON.stringify(sl)}`);
    ok(ui.shadowMap === 4096 && ui.mouse[0] === null && ui.mouse[1] === true && ui.dark === 'rgb(51, 49, 45)' && ui.light !== ui.dark, `Site Model viewer: shadows on a ${ui.shadowMap} px map (it stayed at 512 and lost the shadows of buildings), no right button, zoom to cursor, the view goes dark with the theme (${ui.dark}, then ${ui.light})`);
    // Left-drag orbits around the point under the cursor: that point stays put on the screen, the centre moves.
    const orbit = async () => {
      const box = await (await p.$('#stage canvas')).boundingBox(), x = box.x + box.width * 0.35, y = box.y + box.height * 0.6;
      const pt = await p.evaluate(([x, y]) => { const h = TM.hitAt({ clientX: x, clientY: y }); return h && { p: h.toArray(), t: TM.controls.target.toArray() }; }, [x, y]);
      await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y - 25, { steps: 6 }); await p.mouse.up();
      const after = await p.evaluate(([px, py, pz]) => { const c = document.querySelector('#stage canvas').getBoundingClientRect(), V = TM.camera.position.constructor, s = new V(px, py, pz).project(TM.camera);
        return { sx: c.left + (s.x + 1) / 2 * c.width, sy: c.top + (1 - s.y) / 2 * c.height, t: TM.controls.target.toArray() }; }, pt ? pt.p : [0, 0, 0]);
      return { hit: !!pt, moved: pt ? Math.hypot(...after.t.map((v, i) => v - pt.t[i])) : 0, drift: Math.hypot(after.sx - x, after.sy - y) };
    };
    const ob = await orbit();
    ok(ob.hit && ob.moved > 1 && ob.drift < 6 && !p.errs.length, `Site Model viewer: a left-drag orbits around the point under the cursor (it stays within ${ob.drift.toFixed(1)} px; the centre moved ${ob.moved.toFixed(0)} m) ${p.errs.slice(0, 2).join(' ')}`);
    // View cube, names at a fixed screen size, what is under a click, and measuring between two points.
    const vc = await p.evaluate(async () => {
      const out = {}, cube = document.getElementById('cube'), wait = ms => new Promise(r => setTimeout(r, ms));
      cube.querySelector('[data-face="n"]').click(); await wait(150);
      const o = TM.camera.position.clone().sub(TM.controls.target); out.n = o.y > 0 && Math.abs(o.x) < 1 && Math.abs(o.z) < 1;
      cube.querySelector('[data-face="top"]').click(); await wait(150);
      const o2 = TM.camera.position.clone().sub(TM.controls.target); out.top = o2.z > 0 && Math.hypot(o2.x, o2.y) < o2.z * 0.01;
      document.getElementById('viewReset').click(); const l = document.getElementById('sLabels'); l.checked = true; l.dispatchEvent(new Event('change')); await wait(150);
      return out;
    });
    // Place names: 40 made-up places crowd the middle (and three stand outside the square); the names drawn never
    // overlap, stand only for places inside the square, keep their screen size when zooming, and lower tiers give way.
    const keepPlaces = await p.evaluate(() => { const M = TM.M, keep = M.places; M.places = [...keep];
      for (let k = 0; k < 40; k++) M.places.push({ name: `Place ${k} ${'long name '.repeat(k % 3)}`.trim(), x: (k % 8 - 3.5) * 18, y: (Math.floor(k / 8) - 2) * 16, tier: 1 + k % 3 });
      [[1, 0], [0, -1], [-1, 1]].forEach(([a, b2], k) => M.places.push({ name: `Outside ${k}`, x: a * (M.half + 40), y: b2 * (M.half + 40), tier: 1 }));
      TM.requestRender(); return keep.length; });
    await p.waitForTimeout(300);
    const nm = await p.evaluate(() => { const N = TM.names, half = TM.M.half, B = N.map(n => n.box), lap = B.some((a, i) => B.some((b, j) => j > i && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]));
      const svg = TM.planSvg(), lay = (svg.match(/<g id="Labels"[^>]*>([\s\S]*?)<\/g>\n/) || [])[1] || '';
      return { n: N.length, lap, inside: N.every(n => Math.abs(n.x) <= half && Math.abs(n.y) <= half), out: N.some(n => /^Outside/.test(n.name)), t1: N.filter(n => n.t === 1).length, t3: N.filter(n => n.t === 3).length,
        h: N.length && Math.round((N[0].box[3] - N[0].box[1]) * 10) / 10, first: N.length && N[0].name,
        svgHalo: /<text[^>]*stroke="#ffffff"[^>]*paint-order="stroke"[^>]*>Place/.test(lay), svgLeads: (lay.match(/<path d="M[^"]*L[^"]*" fill="none" stroke="#1b1b19"/g) || []).length, svgTexts: (lay.match(/<text/g) || []).length }; });
    const labPx = () => p.evaluate(f => { const n = TM.names.find(m => m.name === f); return n ? Math.round((n.box[3] - n.box[1]) * 10) / 10 : 0; }, nm.first);
    const cv = await (await p.$('#stage canvas')).boundingBox(), px1 = await labPx();
    await p.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(120); }
    await p.waitForTimeout(300); const px2 = await labPx();
    await p.evaluate(() => document.getElementById('viewReset').click()); await p.waitForTimeout(200);
    await p.mouse.click(cv.x + cv.width * 0.45, cv.y + cv.height * 0.6); await p.waitForTimeout(500);
    const info = await p.evaluate(() => !document.getElementById('vInfo').hidden && document.getElementById('vInfo').innerText);
    await p.click('#measureBtn'); await p.mouse.click(cv.x + cv.width * 0.4, cv.y + cv.height * 0.6); await p.waitForTimeout(150); await p.mouse.click(cv.x + cv.width * 0.6, cv.y + cv.height * 0.5); await p.waitForTimeout(300);
    await p.evaluate(() => { TM.M.places = TM.M.places.filter(q => !/^(Place|Outside) \d/.test(q.name)); TM.requestRender(); });
    ok(nm.n >= 5 && nm.n <= 16 && !nm.lap && nm.inside && !nm.out && nm.t1 >= nm.t3 && nm.svgHalo && nm.svgLeads >= 5 && nm.svgLeads === nm.svgTexts && nm.svgTexts < 43,
      `Site Model names: ${nm.n} of ${keepPlaces + 43} drawn (cap 16), none overlap (${!nm.lap}), only inside the square (${nm.inside}, ${!nm.out}), big ones first (${nm.t1} tier 1, ${nm.t3} tier 3); the plan SVG's Labels layer has ${nm.svgTexts} names with a white halo (${nm.svgHalo}) and ${nm.svgLeads} leaders`);
    const ms = await p.evaluate(() => [TM.lastMeasure, document.getElementById('vInfo').innerText, (() => { const a = document.getElementById('vInfo').getBoundingClientRect(), c = document.getElementById('results').getBoundingClientRect(); return a.right <= c.left; })()]);
    await p.click('#measureBtn');
    ok(vc.n && vc.top && px1 >= 18 && px1 <= 26 && (px2 === 0 || Math.abs(px2 - px1) <= 0.5) && /m tall|Ground/.test(info || '') && ms[0] && ms[0].d > 10 && /Slope/.test(ms[1]) && ms[2] && !p.errs.length,
      `Site Model viewer: the view cube looks from the north and from the top, names stay ${px1} px tall when zooming in (${px2} px, 0 if gone from the view), a click says what is there ("${(info || '').split('\n')[0]}"), Measure gives ${ms[0] && ms[0].d.toFixed(1)} m between two points, beside the card ${p.errs.slice(0, 2).join(' ')}`);
    await p.evaluate(() => document.getElementById('viewReset').click());
    // Sentinel-2 stand-in: a synthetic scene (woods in the west, bare ground in the east; the winter scene drops the
    // leaves in the south-west), then land cover, leaf type, change and burn maps, and the land cover in the files.
    await p.evaluate(() => {
      window.ATSentinel.load = async (o, half, opt = {}) => {
        const n = Math.ceil(2 * half / 10), N = n * n, b = { red: new Float32Array(N), nir: new Float32Array(N), green: new Float32Array(N), swir16: new Float32Array(N), swir22: new Float32Array(N) };
        const old = opt.to && opt.to.getUTCFullYear() < 2020, winter = opt.season === 'leafOff';
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const q = j * n + i, wood = i < n / 2 || old, bare = !wood, decid = winter && j > n / 2;
          b.red[q] = wood && !decid ? 0.03 : 0.2; b.nir[q] = wood && !decid ? 0.35 : 0.25; b.green[q] = 0.06; b.swir16[q] = wood ? 0.15 : 0.3; b.swir22[q] = wood ? 0.08 : 0.25;
          if (bare && opt.bands && opt.bands.includes('swir22') && !opt.season) b.swir22[q] = 0.05;
        }
        const rgb = new Uint8ClampedArray(N * 4).fill(140);
        return ATSentinel.indices({ id: 'fake', date: old ? '2017-07-01' : winter ? '2026-01-10' : '2026-07-01', cloud: 0, siteCloud: 0, n, step: 2 * half / n, half, b, scl: new Uint8Array(N).fill(4), rgb });
      };
      document.getElementById('build').click();
    });
    await p.waitForFunction(() => /Model ready|could not|failed/i.test(document.getElementById('status').textContent) && !document.getElementById('build').disabled, null, { timeout: 120000 }).catch(e => p.errs.push('build 2: ' + e.message));
    const s2maps = await p.evaluate(async () => {
      const out = {}, M = TM.M;
      for (const k of ['lc', 'leaf', 'ndmi', 'ndwi', 'ndbi', 'change', 'burn']) {
        const s = document.getElementById('mapOn'); s.value = k; s.dispatchEvent(new Event('change'));
        for (let t = 0; t < 50 && (k === 'change' || k === 'burn') && (!M.extra[k] || M.extra[k].loading); t++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 150)); out[k] = document.getElementById('legend').querySelectorAll('i').length;
      }
      out.trees = M.lc.count[1]; out.conifers = M.trees.filter(t => t.kind === 'conifer').length; out.broad = M.trees.filter(t => t.kind === 'broad').length;
      out.change = M.extra.change.count && M.extra.change.count[2] + M.extra.change.count[1]; out.burn = M.extra.burn.count && M.extra.burn.count.slice(1, 5).reduce((a, v) => a + v, 0);
      const g = JSON.parse(TM.geoJson()); out.lcFeatures = g.features.filter(f => f.properties.layer === 'landcover_s2').length; out.chFeatures = g.features.filter(f => f.properties.layer === 'change_since_2017').length;
      out.svg = /Land cover \(Sentinel-2\)/.test(TM.planSvg()); out.scene = TM.exportScene().layers.filter(l => /^Land cover::/.test(l[0])).length;
      return out;
    });
    ok(['lc', 'leaf', 'ndmi', 'ndwi', 'ndbi', 'change', 'burn'].every(k => s2maps[k] >= 3) && s2maps.trees > 0 && s2maps.conifers > 0 && s2maps.broad > 0, `Site Model: Sentinel-2 maps (land cover, leaf type, NDMI, NDWI, NDBI, change, burn) draw with legends; evergreen woods give conifers ${JSON.stringify(s2maps)}`);
    ok(s2maps.change > 0 && s2maps.burn > 0 && s2maps.lcFeatures > 0 && s2maps.chFeatures > 0 && s2maps.svg && s2maps.scene >= 2, 'Site Model: land cover and change outlines go into GeoJSON, the plan SVG and the 3D layers');
    ok(!p.errs.length, `Site Model: Sentinel-2 maps without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    await p.waitForTimeout(2600);
    ok(await p.evaluate(() => document.getElementById('progress').hidden && !document.getElementById('build').disabled), 'Site Model: after a second build the progress card goes away');
    // Sun and wind: the light follows the day and time, the day plays, the sun and wind maps draw and export.
    const sw = await p.evaluate(async () => {
      const out = {}, set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.type === 'range' ? 'input' : 'change')); };
      set('sunTime', 8); const a = TM.sun.position.clone(); set('sunTime', 16); const b = TM.sun.position.clone();
      out.moved = a.distanceTo(b) > 10 && Math.sign(a.x) !== Math.sign(b.x); out.note = document.getElementById('sunNote').textContent;
      document.querySelector('#sunDay button[data-v="12-21"]').click(); set('sunTime', 12); out.winterAlt = TM.sun.position.z / TM.sun.position.length();
      document.getElementById('sunPlay').click(); await new Promise(r => setTimeout(r, 700)); out.played = +document.getElementById('sunTime').value !== 12; document.getElementById('sunPlay').click();
      out.rose = !!document.querySelector('#rose svg path');
      for (const k of ['sunh', 'irr', 'wind']) {
        set('mapOn', k); await new Promise(r => setTimeout(r, 300));
        for (let t = 0; t < 300 && /Tracing/.test(document.getElementById('legend').textContent); t++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 200)); out[k] = document.getElementById('legend').querySelectorAll('i').length;
      }
      set('mapOn', 'sunh'); await new Promise(r => setTimeout(r, 200));
      const X = TM.exportScene(); out.paths = X.lines.filter(l => l.layer === 'Sun paths').length; out.outl = X.lines.filter(l => /^Analysis::Hours of direct sun::/.test(l.layer)).length;
      out.svg = /Sun paths: 21 Jun/.test(TM.planSvg());
      return out;
    });
    ok(sw.moved && /sun stands/.test(sw.note) && sw.winterAlt < 0.6 && sw.played && sw.rose, `Site Model: the sun follows the time and day, the day plays, the wind rose draws (${sw.note})`);
    ok(sw.sunh >= 4 && sw.irr >= 4 && sw.wind >= 4 && sw.paths === 3 && sw.outl > 0 && sw.svg, `Site Model: sun hours, irradiation and wind exposure maps draw, the sun paths and map outlines go into the 3D file and the plan ${JSON.stringify(sw)}`);
    const tifm = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => document.querySelector('[data-x="tifmap"]').click())]).then(([d]) => d.path()).then(f => fs.statSync(f).size).catch(() => 0);
    ok(tifm > 10000, `Site Model: the map shown downloads as a GeoTIFF (${tifm} bytes)`);
    ok(!p.errs.length, `Site Model: sun and wind without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    // Project file: save, change things, open it again: the same site, size, settings, parcel, underlay and scenes.
    const [pdl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => { document.getElementById('mapOn').value = 'lc'; document.getElementById('mapOn').dispatchEvent(new Event('change')); document.getElementById('cInt').value = '2'; document.querySelector('#style button[data-v="atlas"]').click(); document.getElementById('projSave').click(); })]);
    const proj = fs.readFileSync(await pdl.path(), 'utf8'), pj = JSON.parse(proj);
    const reopened = await p.evaluate(async text => {
      document.getElementById('mapOn').value = ''; document.getElementById('cInt').value = 'auto'; document.querySelector('#style button[data-v="clay"]').click(); document.getElementById('dTrees').checked = false;
      const asked = []; const load0 = ATSentinel.load; ATSentinel.load = (o, h, opt = {}) => { asked.push(opt.id || null); return load0(o, h, opt); };
      await TM.openProject(text); ATSentinel.load = load0;
      const M = TM.M; return { name: M.site.name, size: 2 * M.half, mapOn: document.getElementById('mapOn').value, cInt: document.getElementById('cInt').value, style: document.querySelector('#style button.on').dataset.v, trees: document.getElementById('dTrees').checked, parcel: !!M.parcel, under: !!TM.UNDER, asked, note: document.getElementById('projNote').textContent };
    }, proj);
    ok(pj.format === 'atools-terrain' && pj.data && pj.data.s2 === 'fake' && pj.parcel && pj.underlay && proj.length < 3e6, `Site Model: the project file holds the site, settings, scenes, parcel and underlay (${(proj.length / 1e3).toFixed(0)} kB)`);
    ok(reopened.size === 500 && reopened.mapOn === 'lc' && reopened.cInt === '2' && reopened.style === 'atlas' && reopened.trees && reopened.parcel && reopened.under && reopened.asked.includes('fake'), `Site Model: opening the project builds the same model with the same settings and scenes ${JSON.stringify(reopened)}`);
    ok(!p.errs.length, `Site Model: project file without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    // Shared link: Kadıköy 1 km with the Slope layer and a turned camera; Share copies the address, which opens the same
    // model, layer and view in a fresh load (the site comes from the link, not from the browser's stored site).
    const shared = await p.evaluate(async ([la, ln]) => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      document.getElementById('q').value = `${la},${ln}`; document.getElementById('go').click();
      document.querySelector('#size button[data-v="1000"]').click();
      await TM.build();
      document.querySelector('#glCats [data-cat="terrain"]').click(); document.querySelector('#glList [data-k="slope"]').click();
      const c = TM.camera, t = TM.controls.target; c.position.set(t.x + 900, t.y - 400, t.z + 600); TM.controls.update();
      await wait(600); const auto = location.hash;
      document.getElementById('share').click(); await wait(300);
      return { url: location.href, auto, toast: document.getElementById('atToast').textContent, cam: c.position.toArray(), half: TM.M.half };
    }, [lat0 + 0.002, lng0 + 0.002]);
    await p.goto(shared.url.replace('index.html#', 'index.html?link#'));   // a full load of the copied address
    await p.waitForFunction(() => window.TM && TM.M && !TM.applying, null, { timeout: 120000 }).catch(e => p.errs.push('link: ' + e.message));
    const opened = await p.evaluate(() => ({ lat: TM.M.site.lat, lng: TM.M.site.lng, size: 2 * TM.M.half, mapOn: document.getElementById('mapOn').value, row: (document.querySelector('#glList .gl-row.on') || {}).dataset?.k, cInt: document.getElementById('cInt').value, style: document.querySelector('#style button.on').dataset.v, cam: TM.camera.position.toArray(), hash: location.hash, note: document.getElementById('projNote').textContent }));
    const camOff = Math.max(...opened.cam.map((v, i) => Math.abs(v - shared.cam[i])));
    ok(/mapOn=slope/.test(shared.auto) && /cam=/.test(shared.auto) && /Link copied|Copy the address/.test(shared.toast) && /not in the link/.test(shared.toast), `Site Model: the address follows the layer and the camera, and Share copies it (${shared.url.length} characters) "${shared.toast.slice(0, 40)}"`);
    ok(Math.abs(opened.lat - (lat0 + 0.002)) < 1e-5 && Math.abs(opened.lng - (lng0 + 0.002)) < 1e-5 && opened.size === 1000 && opened.mapOn === 'slope' && opened.row === 'slope' && opened.cInt === '2' && opened.style === 'atlas' && camOff < 0.2 && /shared link/.test(opened.note), `Site Model: a shared link opens in a fresh load to the same site, size, layer, settings and view (camera within ${camOff.toFixed(2)} m) ${JSON.stringify({ ...opened, cam: undefined, hash: undefined })}`);
    // Links carry the detail level; one from before Fine was the default has none and keeps its Standard grid.
    await p.waitForTimeout(1000);   // the page writes its own address 0.4 s after the link has opened
    const det = await p.evaluate(async () => { const on = () => document.querySelector('#detail button.on').dataset.v, r = { link: new URLSearchParams(location.hash.slice(1)).get('detail'), n: TM.M.T.n }; location.hash = location.hash.replace(/&detail=\d+/, ''); for (let i = 0; i < 300 && (on() !== '401' || TM.applying || TM.M.T.n !== 401); i++) await new Promise(q => setTimeout(q, 200)); r.old = TM.M.T.n; return r; });
    ok(det.link === '201' && det.n === 201 && det.old === 401, `Site Model: links carry the detail level, a link without one opens in Standard ${JSON.stringify(det)}`);
    ok(!p.errs.length, `Site Model: shared link without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    await ctx.close();
  }

  // 6b. Site Model: building heights by hand. A click selects a building; 30 m typed, another dragged by its arrow;
  //     (the mock answers every Overpass part with all of it, so each outline comes twice: the same id, both edited)
  //     the heights reach the GeoJSON, an OBJ, the plan SVG, the report, a saved project opened again and a shared link
  //     opened fresh; undo and reset all; a new site clears the edits.
  {
    const NM = path.join(__dirname, 'node_modules'), REPO = path.join(__dirname, '..'), DEM = path.join(__dirname, 'fixtures', 'terrarium.png');
    const type = f => ({ '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm', '.png': 'image/png' })[path.extname(f)] || 'application/octet-stream';
    const file = (r, f) => fs.existsSync(f) ? r.fulfill({ path: f, contentType: type(f) }) : r.fulfill({ status: 404, body: '' });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
    await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), { lat: lat0, lng: lng0, name: 'Kadıköy, İstanbul' });
    const osm = F.osm(), errs = [];
    await ctx.route('**/*', r => {
      const u = r.request().url(), q = u.split('?')[0]; let m;
      if (q.startsWith('https://atools.test/')) return file(r, path.join(REPO, decodeURIComponent(q.slice(20))));
      if ((m = q.match(/npm\/three@0\.170\.0\/(.*)$/))) return file(r, path.join(NM, 'three', m[1]));
      if ((m = q.match(/npm\/clipper-lib@6\.4\.2\/(.*)$/))) return file(r, path.join(NM, 'clipper-lib', m[1]));
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
      if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
      if (u.includes('/terrarium/')) return r.fulfill({ path: DEM, contentType: 'image/png' });
      if (/overpass|interpreter/.test(u)) return json(r, osm);
      if (u.includes('archive-api.open-meteo')) return json(r, F.meteo(2025));
      return r.abort();
    });
    const open = async url => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); return p; };
    const p = await open('https://atools.test/tools/terrain-model/index.html'); await p.waitForTimeout(400);
    await p.evaluate(() => { document.querySelector('#size button[data-v="500"]').click(); document.querySelector('#detail button[data-v="201"]').click(); document.getElementById('build').click(); });
    await p.waitForFunction(() => window.TM && TM.M && !document.getElementById('build').disabled, null, { timeout: 120000 }).catch(e => errs.push('build: ' + e.message));
    await p.waitForFunction(() => document.getElementById('progress').hidden, null, { timeout: 10000 }).catch(() => {});   // the build card covers the view a moment
    // A building whose roof is clear on the screen (left of the card), and the click lands on it. The made-up buildings
    // change from run to run and may overlap, and a notice may cover some: such places are passed over.
    const pick = skip => p.evaluate(skip => {
      const M = TM.M, cv = document.querySelector('#stage canvas').getBoundingClientRect(), rc = document.getElementById('results').getBoundingClientRect(), vx = +document.getElementById('vx').value, V = TM.camera.position.constructor;
      const list = M.buildings.filter(b => TM.editable(b) && !skip.includes(b.gid)).sort((a, b) => Math.abs(ATTerrain.signedArea(b.outer)) - Math.abs(ATTerrain.signedArea(a.outer)));
      for (const b of list) {
        const c = ATTerrain.interiorPoint(b.outer) || b.outer[0], s = new V(c[0], c[1], (b.z0 - M.zRef) * vx + (b.z1 - b.z0)).project(TM.camera);
        const x = cv.left + (s.x + 1) / 2 * cv.width, y = cv.top + (1 - s.y) / 2 * cv.height;
        if (x < cv.left + 300 || x > rc.left - 300 || y < cv.top + 140 || y > cv.bottom - 160) continue;
        const h = TM.hitAt({ clientX: x, clientY: y }); if (h && ATFabric.inside([h.x, h.y], b.outer) && M.buildings.find(o => !o.bridge && ATFabric.inside([h.x, h.y], o.outer)).gid === b.gid && document.elementFromPoint(x, y) === document.querySelector('#stage canvas')) return { x, y };
      }
      return null;
    }, skip);
    // Laser, some buildings 3D printed: Pick buildings to print, a click puts one in (a blue outline, the count), the
    // .stl holds it, the building sheets leave it out, the project keeps it; Esc ends picking (then back to plain laser-cut layers).
    await p.evaluate(() => { const s = document.getElementById('lMake'); s.value = 'mixed'; s.dispatchEvent(new Event('change')); document.getElementById('lPick').click(); });
    const pc = await pick([]); if (pc) { await p.mouse.click(pc.x, pc.y); await p.waitForTimeout(400); }
    const pk = await p.evaluate(async () => {
      const B = TM.blockSheets(), stl = TM.blockStl(), F = await TM.laserFiles('svg');
      return { pr: TM.print.length, n: document.getElementById('lPickN').textContent, outline: TM.pickLayer.children.length, sel: !!TM.SEL, hint: document.getElementById('viewHint').textContent,
        pieces: B.sheets.reduce((a, s) => a + s.items.length, 0), want: B.blocks.filter(x => !x.print).reduce((a, x) => a + x.layers, 0), printed: new Set(B.blocks.filter(x => x.print).map(x => x.b.gid)).size,
        stl: stl.byteLength || stl.length, files: F.length, proj: (JSON.parse(TM.projectJson()).print || []).length, stlBtn: !document.querySelector('[data-x="bstl"]').hidden };
    });
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const after = await p.evaluate(() => ({ btn: document.getElementById('lPick').textContent, hint: document.getElementById('viewHint').textContent }));
    ok(pc && pk.pr === 1 && /^1 to print/.test(pk.n) && pk.outline === 1 && !pk.sel && /3D print/.test(pk.hint) && pk.pieces === pk.want && pk.printed === 1 && pk.stl > 84 && pk.files === 1 && pk.proj === 1 && pk.stlBtn && /^Pick/.test(after.btn) && !/3D print/.test(after.hint) && !errs.length,
      `Site Model laser: a building picked for 3D printing by a click (${pk.n}), in the .stl (${pk.stl} bytes), left out of the ${pk.pieces} building pieces, kept in the project; Esc ends picking ${JSON.stringify(Object.assign({}, pk, after))} ${errs.slice(0, 2).join(' ')}`);
    await p.evaluate(() => { document.getElementById('lPickClear').click(); const s = document.getElementById('lMake'); s.value = 'layers'; s.dispatchEvent(new Event('change')); });
    const sel = () => p.evaluate(() => TM.SEL && { gid: TM.SEL.gid, h: TM.SEL.height, z: TM.SEL.z1 - TM.SEL.z0, info: document.getElementById('vInfo').innerText, field: !!document.getElementById('beM'), arrow: !document.getElementById('bArrow').hidden });
    const a = await pick([]); if (a) { await p.mouse.click(a.x, a.y); await p.waitForTimeout(500); }
    const A0 = await sel();
    if (A0) { await p.fill('#beM', '30'); await p.press('#beM', 'Enter'); await p.waitForTimeout(200); }
    const A1 = await sel();
    const b = await pick(A0 ? [A0.gid] : []); if (b) { await p.mouse.click(b.x, b.y); await p.waitForTimeout(500); }
    const B0 = await sel();
    const drag = async dy => { const r = await (await p.$('#bArrow')).boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2 - dy, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(200); };
    if (B0 && B0.arrow) await drag(60);
    const B1 = await sel();
    ok(A0 && A0.field && A0.arrow && A1.h === 30 && Math.abs(A1.z - 30) < 1e-6 && /edited by hand/.test(A1.info) && /Was [\d.]+ m: Height/.test(A1.info) && B0 && B0.gid !== A0.gid && B1 && B1.h > B0.h + 2 && !errs.length,
      `Site Model heights: a click selects a building (${A0 && A0.info.split('\n')[0]}), 30 m typed (${A1 && A1.h} m), another dragged up by its arrow from ${B0 && B0.h} to ${B1 && B1.h} m ${errs.slice(0, 2).join(' ')}`);
    await p.click('#beUndo'); await p.waitForTimeout(100); const U = await p.evaluate(() => ({ e: TM.edits, h: TM.SEL.height }));
    if (B0) await drag(60);
    const B2 = await sel();
    ok(U.h === B0.h && Object.keys(U.e).length === 1 && U.e[A0.gid] === 30 && B2.h > B0.h + 2, `Site Model heights: Undo takes the drag back (${U.h} m) and keeps the typed 30 m; dragged again to ${B2 && B2.h} m`);
    // Every file: GeoJSON, an OBJ (its object named with the height, 30.3 m from the sunk base to the roof), the plan SVG, the report.
    const files = await p.evaluate(([ga, gb]) => {
      const g = JSON.parse(TM.geoJson()).features.filter(f => f.properties.layer === 'building' && f.properties.edited);
      const svg = TM.planSvg(), X = TM.exportScene(), N = TM.exportScene({ nurbs: true });
      return { gj: [...new Set(g.map(f => f.properties.height))].sort((x, y) => x - y), svg: (svg.match(/id="Heights edited by hand"[^]*?<\/g>/) || [''])[0], mesh: X.meshes.filter(m => / \(edited\)$/.test(m.name)).map(m => m.name), ext: N.extrusions.filter(e => / \(edited\)$/.test(e.name)).map(e => +(e.z1 - e.z0).toFixed(1)),
        stl: (() => { const s = TM.printStl(1000); return s && (s.byteLength || s.length) > 0; })(), stats: document.getElementById('stats').innerText, blocks: TM.blockCsv().split(/\r?\n/).filter(l => /,edited$/.test(l)).length };
    }, [A0.gid, B0.gid]);
    const [odl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => document.querySelector('[data-x="obj"]').click())]);
    const objTxt = fs.readFileSync(await odl.path(), 'utf8'), objH = [];
    { let cur = null, ys = []; const end = () => { if (cur && ys.length) objH.push([cur, +(Math.max(...ys) - Math.min(...ys)).toFixed(2)]); ys = []; };
      for (const ln of objTxt.split('\n')) { if (ln.startsWith('o ')) { end(); cur = ln.slice(2); } else if (ln.startsWith('v ') && cur) ys.push(+ln.split(' ')[2]); } end(); }
    const edObj = objH.filter(([n]) => /\(edited\)$/.test(n));
    const hb = B2.h;
    ok(files.gj.length === 2 && files.gj.includes(30) && files.gj.includes(+hb.toFixed(1)) && /30 m</.test(files.svg) && files.svg.includes(`>${+hb.toFixed(1)} m<`) && files.mesh.length >= 2 && files.ext.includes(30.3) && edObj.length === files.mesh.length && edObj.some(([n, h]) => /_30_m_/.test(n) && Math.abs(h - 30.3) < 0.01) && /[1-9]\d*\s*Buildings with a height edited by hand/.test(files.stats) && files.stl,
      `Site Model heights: the edits reach the GeoJSON (${files.gj.join(', ')} m, edited: true), the OBJ (${edObj.map(e => e.join(' ')).join('; ')}), the NURBS .3dm (${files.ext.join(', ')}), the plan SVG, the 3D print and the site report`);
    // Project file and shared link: both carry the edits; reset all and undo; the project opened again brings them back.
    // Saved from the results card (Export), which stays in reach while the setup is folded to its strip.
    const [pdl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => document.getElementById('projSave2').click())]);
    const proj = fs.readFileSync(await pdl.path(), 'utf8'), pj = JSON.parse(proj);
    await p.evaluate(() => document.getElementById('share').click()); await p.waitForTimeout(300);
    const url = await p.evaluate(() => location.href);
    const R = await p.evaluate(async text => {
      const out = {}, hOf = id => TM.M.buildings.find(b => b.gid === id), ids = Object.keys(TM.edits);
      TM.resetEdits(); out.reset = [Object.keys(TM.edits).length, ids.every(id => !hOf(id).edited), hOf(ids[0]).height];
      TM.undoEdit(); out.undo = Object.keys(TM.edits).length;
      TM.resetEdits(); await TM.openProject(text);
      out.opened = TM.edits; out.heights = ids.map(id => +(hOf(id).z1 - hOf(id).z0).toFixed(1));
      return out;
    }, proj);
    ok(pj.edits && pj.edits[A0.gid] === 30 && R.reset[0] === 0 && R.reset[1] && R.reset[2] !== 30 && R.undo === 2 && R.opened[A0.gid] === 30 && R.heights.includes(30) && R.heights.includes(+hb.toFixed(1)),
      `Site Model heights: Reset all brings the own heights back (${R.reset[2]} m), Undo the two edits; the project file holds them and opened again builds them (${R.heights.join(', ')} m)`);
    const q = await open(url.replace('index.html#', 'index.html?link#'));
    await q.waitForFunction(() => window.TM && TM.M && !TM.applying, null, { timeout: 120000 }).catch(e => errs.push('link: ' + e.message));
    const L = await q.evaluate(ids => ({ hash: location.hash, e: TM.edits, h: ids.map(id => { const b = TM.M.buildings.find(x => x.gid === id); return b && +(b.z1 - b.z0).toFixed(1); }) }), [A0.gid, B0.gid]);
    const bh = (new URLSearchParams(url.split('#')[1]).get('bh') || '');
    ok(bh.split('_').length === 2 && bh.length < 40 && L.h[0] === 30 && L.h[1] === +hb.toFixed(1) && L.e[A0.gid] === 30, `Site Model heights: the shared link carries them in ${bh.length} characters (bh=${bh}) and opens fresh with the same heights (${L.h.join(', ')} m)`);
    // Rebuild of the same site keeps them; another site clears them.
    const N = await q.evaluate(async ([la, ln]) => {
      await TM.build(); const kept = Object.keys(TM.edits).length, n1 = new Set(TM.M.buildings.filter(b => b.edited).map(b => b.gid)).size;
      document.getElementById('q').value = `${la},${ln}`; document.getElementById('go').click(); await new Promise(r => setTimeout(r, 300));
      await TM.build(); return { kept, n1, after: Object.keys(TM.edits).length, n2: TM.M.buildings.filter(b => b.edited).length };
    }, [lat0 + 0.01, lng0 + 0.01]);
    ok(N.kept === 2 && N.n1 === 2 && N.after === 0 && N.n2 === 0 && !errs.length, `Site Model heights: a Rebuild keeps the edits (${N.n1} buildings), a new site clears them (${N.after}) ${errs.slice(0, 2).join(' ')}`);
    await ctx.close();
  }

  // 7. Site Model with a tree height proxy (?chm=): a synthetic canopy tile, 15 m in the west half and bare in the
  //    east, served with range requests and CORS from another origin; trees take its heights. The same build uses the
  //    bare ground: a made-up GEM-15 cell (a slope rising 0.05 m a pixel to the east), named in the progress and report.
  {
    const NM = path.join(__dirname, 'node_modules'), REPO = path.join(__dirname, '..'), DEM = path.join(__dirname, 'fixtures', 'terrarium.png');
    const type = f => ({ '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm', '.png': 'image/png' })[path.extname(f)] || 'application/octet-stream';
    const file = (r, f) => fs.existsSync(f) ? r.fulfill({ path: f, contentType: type(f) }) : r.fulfill({ status: 404, body: '' });
    // A 1024 × 1024 tiled 8-bit GeoTIFF in web-mercator metres (1.2 m pixels) around the site.
    const W = 1024, TS = 512, px = 1.2, R0 = 6378137, mx = lng0 * Math.PI / 180 * R0, my = Math.log(Math.tan((90 + lat0) * Math.PI / 360)) * R0;
    const x0 = mx - W * px / 2, y0 = my + W * px / 2, tiles = [];
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) { const t = Buffer.alloc(TS * TS); for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t[y * TS + x] = tx * TS + x < W / 2 ? 15 : 0; tiles.push(t); }
    const tags = [[256, 3, 1, W], [257, 3, 1, W], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, 1], [277, 3, 1, 1], [322, 3, 1, TS], [323, 3, 1, TS], [324, 4, 4, 'offs'], [325, 4, 4, 'cnts'], [339, 3, 1, 1], [33550, 12, 3, 'scale'], [33922, 12, 6, 'tie']];
    const ifdLen = 2 + tags.length * 12 + 4, extra = 8 + ifdLen, offsAt = extra, cntsAt = offsAt + 16, scaleAt = cntsAt + 16, tieAt = scaleAt + 24, dataAt = tieAt + 48;
    const head = Buffer.alloc(dataAt); head.write('II', 0); head.writeUInt16LE(42, 2); head.writeUInt32LE(8, 4); head.writeUInt16LE(tags.length, 8);
    tags.forEach(([id, ty, n, v], k) => { const e = 10 + k * 12; head.writeUInt16LE(id, e); head.writeUInt16LE(ty, e + 2); head.writeUInt32LE(n, e + 4);
      const at = { offs: offsAt, cnts: cntsAt, scale: scaleAt, tie: tieAt }[v]; if (at !== undefined) head.writeUInt32LE(at, e + 8); else if (ty === 3) head.writeUInt16LE(v, e + 8); else head.writeUInt32LE(v, e + 8); });
    tiles.forEach((t, k) => { head.writeUInt32LE(dataAt + k * TS * TS, offsAt + 4 * k); head.writeUInt32LE(TS * TS, cntsAt + 4 * k); });
    [px, px, 0].forEach((v, k) => head.writeDoubleLE(v, scaleAt + 8 * k)); [0, 0, 0, x0, y0, 0].forEach((v, k) => head.writeDoubleLE(v, tieAt + 8 * k));
    const tif = Buffer.concat([head, ...tiles]); let chmHits = 0, gemHits = 0, mirrorHits = 0, tkgmAsked = '';
    const gem = Buffer.from(require('./fixtures/tiff.js').floatTiff({ W: 300, H: 300, T: 128, f: i => 20 + 0.05 * i, epsg: 4326, sx: 1 / 7200, x0: lng0 - 150 / 7200, y0: lat0 + 150 / 7200 }));
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
    await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), { lat: lat0, lng: lng0, name: 'Kadıköy, İstanbul' });
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED|status of 404/.test(m.text()) && p.errs.push(m.text()));
    // A proxy from a link is kept only when the user says yes: yes for chm.test, no for any other.
    const asked = []; p.on('dialog', d => { asked.push(d.message()); if (/through https:\/\/chm\.test /.test(d.message())) d.accept(); else d.dismiss(); });
    await p.route('**/*', r => {
      const u = r.request().url(), q = u.split('?')[0]; let m;
      if (q.startsWith('https://atools.test/')) return file(r, path.join(REPO, decodeURIComponent(q.slice(20))));
      if (q.startsWith('https://chm.test/chm/') || q.startsWith('https://data.source.coop/tge-labs/meta-chm-v2/chm/')) {
        if (q.startsWith('https://chm.test/')) chmHits++; else mirrorHits++; const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Range' };
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
        const g = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || ''), a = g ? +g[1] : 0, b = g ? Math.min(+g[2], tif.length - 1) : tif.length - 1;
        return r.fulfill({ status: 206, body: tif.subarray(a, b + 1), headers: { ...cors, 'Content-Range': `bytes ${a}-${b}/${tif.length}`, 'Content-Type': 'image/tiff' } });
      }
      if (q.startsWith('https://cbsapi.tkgm.gov.tr/megsiswebapi.v3/api/parsel/')) { tkgmAsked = q; const d = 0.0003;
        return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[lng0 - d, lat0 - d], [lng0 + d, lat0 - d], [lng0 + d, lat0 + d], [lng0 - d, lat0 + d], [lng0 - d, lat0 - d]]] },
          properties: { ilAd: 'İstanbul', ilceAd: 'Kadıköy', mahalleAd: 'Test', adaNo: '7', parselNo: '3', alan: '2.535,00', nitelik: 'Arsa' } }) }); }
      if (/climate-and-sustainability\/gem-15_v1\.1\.0\/p40_p20\/w29s40\/dtm\/zall\/mosaic\.tif$/.test(q)) {
        gemHits++; const g = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || ''), a = g ? +g[1] : 0, b = g ? Math.min(+g[2], gem.length - 1) : gem.length - 1;
        return r.fulfill({ status: 206, body: gem.subarray(a, b + 1), headers: { 'Access-Control-Allow-Origin': '*', 'Content-Range': `bytes ${a}-${b}/${gem.length}`, 'Content-Type': 'image/tiff' } });
      }
      if ((m = q.match(/npm\/three@0\.170\.0\/(.*)$/))) return file(r, path.join(NM, 'three', m[1]));
      if ((m = q.match(/npm\/clipper-lib@6\.4\.2\/(.*)$/))) return file(r, path.join(NM, 'clipper-lib', m[1]));
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
      if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
      if (u.includes('/terrarium/')) return r.fulfill({ path: DEM, contentType: 'image/png' });
      if (/overpass|interpreter/.test(u)) return json(r, F.osm());
      return r.abort();
    });
    await p.goto('https://atools.test/tools/terrain-model/index.html?chm=https://chm.test/'); await p.waitForTimeout(500);
    const shown = await p.evaluate(() => document.getElementById('chmLabel').offsetParent !== null && ATools.chmProxy());
    await p.evaluate(() => { document.querySelector('#size button[data-v="500"]').click(); document.querySelector('#detail button[data-v="201"]').click(); document.querySelector('#ground button[data-v="bare"]').click(); document.getElementById('build').click(); });
    await p.waitForFunction(() => /Model ready|could not|failed/i.test(document.getElementById('status').textContent) && !document.getElementById('build').disabled, null, { timeout: 120000 }).catch(e => p.errs.push('build: ' + e.message));
    // In Türkiye: the TKGM parcel button (mocked service) and no 3DBAG switch or progress row.
    const tk = await p.evaluate(async () => { const b = document.getElementById('tkgmBtn'), vis = !b.hidden; b.click(); for (let i = 0; i < 50 && /Asking/.test(document.getElementById('parcelNote').textContent); i++) await new Promise(r => setTimeout(r, 100));
      return { vis, lod: document.getElementById('lod2Label').hidden && document.getElementById('p-lod2').hidden, note: document.getElementById('parcelNote').textContent, area: TM.M.parcel && Math.round(TM.M.parcel.area),
        gj: JSON.parse(TM.geoJson()).features.filter(f => f.properties.layer === 'parcel').length, attr: /TKGM parcel query/.test(JSON.parse(TM.geoJson()).attribution), project: /"source": "tkgm"/.test(TM.projectJson()) }; });
    ok(tk.vis && tk.lod && /parsel\/40\.990000\/29\.028000\/$/.test(tkgmAsked) && /TKGM parcel Test 7\/3, Kadıköy, İstanbul, 2,535 m² \(Arsa\)/.test(tk.note) && tk.area > 2500 && tk.area < 3600 && tk.gj === 1 && tk.attr && tk.project,
      `Site Model in Türkiye: + TKGM takes the parcel at the site centre (mocked), shown, in the GeoJSON with its credit and in the project; no 3DBAG switch or row ${JSON.stringify(tk)}`);
    const bg = await p.evaluate(() => { const T = TM.M.T, N = TM.M.T0 || T, w = N.z[100 * T.n + 20], e = N.z[100 * T.n + 180];
      return { src: T.src, ground: T.ground, rise: e - w, step: document.getElementById('p-dem').textContent, rep: document.getElementById('sources').textContent, sum: document.getElementById('buildSum').textContent, link: TM.linkHash() }; });
    ok(bg.ground === 'bare' && bg.src === 'GEM-15 DTM · bare ground (15 m)' && gemHits > 0 && Math.abs(bg.rise - 0.05 * 400 / (kx0 / 7200)) < 0.1 && /GEM-15 DTM · bare ground · 201×201/.test(bg.step) && /Elevation: GEM-15 DTM · bare ground \(15 m\)/.test(bg.rep) && /bare ground/.test(bg.sum) && /(^|&)ground=bare(&|$)/.test(bg.link),
      `Site Model: Ground › Bare ground builds on GEM-15 (made up, ${gemHits} range requests), named in the build progress and the report, in the button summary and the link ${JSON.stringify(bg)}`);
    const ch = await p.evaluate(async () => {
      const M = TM.M, s = document.getElementById('mapOn'); s.value = 'chm'; s.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 300));
      const west = M.trees.filter(t => t.x < -20), east = M.trees.filter(t => t.x > 20 && t.src !== 'osm');
      return { chm: !!M.chm, via: M.chm && M.chm.via, note: M.chmNote, west: west.length, westH: west.length ? west.reduce((a, t) => a + t.h, 0) / west.length : 0, east: east.length, legend: document.getElementById('legend').querySelectorAll('i').length, gj: JSON.parse(TM.geoJson()).features.some(f => f.properties.layer === 'tree' && f.properties.height_measured) };
    });
    ok(shown === 'https://chm.test' && ch.chm && chmHits > 0 && !mirrorHits && ch.via === 'proxy' && ch.west > 50 && Math.abs(ch.westH - 15) < 0.01 && ch.east === 0 && ch.legend >= 5 && ch.gj, `Site Model: with a tree height proxy, trees take the measured 15 m canopy and none stand on the bare half (${JSON.stringify(ch)})`);
    // Without a proxy the same tiles come from the open copy on Source Cooperative.
    await p.goto('https://atools.test/tools/terrain-model/index.html?chm='); await p.waitForTimeout(300);
    const off = await p.evaluate(() => document.getElementById('chmLabel').offsetParent !== null && !ATools.chmProxy());
    await p.evaluate(() => { document.querySelector('#size button[data-v="500"]').click(); document.querySelector('#detail button[data-v="201"]').click(); document.getElementById('build').click(); });
    await p.waitForFunction(() => /Model ready|could not|failed/i.test(document.getElementById('status').textContent) && !document.getElementById('build').disabled, null, { timeout: 120000 }).catch(e => p.errs.push('build: ' + e.message));
    const mi = await p.evaluate(() => { const M = TM.M, west = M.trees.filter(t => t.x < -20); return { via: M.chm && M.chm.via, west: west.length, westH: west.length ? west.reduce((a, t) => a + t.h, 0) / west.length : 0, credit: M.chm && M.chm.credit }; });
    ok(off && mi.via === 'mirror' && mirrorHits > 0 && mi.west > 50 && Math.abs(mi.westH - 15) < 0.01 && /copy on Source Cooperative/.test(mi.credit) && !p.errs.length,
      `Site Model: ?chm= with no address turns the proxy off; the switch stays and the trees read the open copy on Source Cooperative (${mirrorHits} range requests) ${JSON.stringify(mi)} ${p.errs.slice(0, 2).join(' ')}`);
    // A link cannot set a proxy quietly: plain http is refused without asking, and a declined https one is not kept.
    await p.goto('https://atools.test/tools/terrain-model/index.html?chm=http://evil.test/'); await p.waitForTimeout(300);
    const plain = await p.evaluate(() => ({ proxy: ATools.chmProxy(), kept: localStorage.getItem('atools.chmProxy'), toast: (document.getElementById('atToast') || {}).textContent || '' }));
    await p.goto('https://atools.test/tools/terrain-model/index.html?chm=https://other.test/'); await p.waitForTimeout(300);
    const declined = await p.evaluate(() => ({ proxy: ATools.chmProxy(), kept: localStorage.getItem('atools.chmProxy') }));
    ok(asked.length === 2 && /chm\.test/.test(asked[0]) && /other\.test/.test(asked[1]) && !plain.proxy && !plain.kept && /must start with https/.test(plain.toast) && !declined.proxy && !declined.kept,
      `Site Model: ?chm= asks before keeping a proxy (once per address), refuses plain http and keeps nothing when declined ${JSON.stringify({ asked: asked.length, plain, declined })}`);
    await ctx.close();
  }

  // 7c. Netherlands: 3DBAG roof shapes (mocked API, gable-roofed houses around the bbox centre), one crossing the edge.
  {
    const NM = path.join(__dirname, 'node_modules'), REPO = path.join(__dirname, '..'), DEM = path.join(__dirname, 'fixtures', 'terrarium.png'), { bagPage } = require('./fixtures/bag.js');
    const type = f => ({ '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm', '.png': 'image/png' })[path.extname(f)] || 'application/octet-stream';
    const file = (r, f) => fs.existsSync(f) ? r.fulfill({ path: f, contentType: type(f) }) : r.fulfill({ status: 404, body: '' });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), { lat: 52.0116, lng: 4.3571, name: 'Delft' });
    const p = await ctx.newPage(); p.errs = []; let bagAsked = 0;
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED|status of 404/.test(m.text()) && p.errs.push(m.text()));
    await p.route('**/*', r => {
      const u = r.request().url(), q = u.split('?')[0]; let m;
      if (q.startsWith('https://atools.test/')) return file(r, path.join(REPO, decodeURIComponent(q.slice(20))));
      if (q === 'https://api.3dbag.nl/collections/pand/items') {
        bagAsked++; const s = new URL(u).searchParams, [x0, y0, x1, y1] = s.get('bbox').split(',').map(Number), off = +s.get('offset') || 0;
        const page = off ? { ...bagPage({ cx: 0, cy: 0, houses: [] }), numberMatched: 6 } : bagPage({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, houses: [{ id: '1', ox: 0, oy: 0, w: 12, d: 8, e: 6, r: 3 }, { id: '2', ox: 40, oy: -30, w: 8, d: 10, e: 9, r: 4 }, { id: '3', ox: 122, oy: 0, w: 10, d: 8, e: 5, r: 2 }] });
        return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(page) });
      }
      if ((m = q.match(/npm\/three@0\.170\.0\/(.*)$/))) return file(r, path.join(NM, 'three', m[1]));
      if ((m = q.match(/npm\/clipper-lib@6\.4\.2\/(.*)$/))) return file(r, path.join(NM, 'clipper-lib', m[1]));
      if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
      if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
      if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
      if (u.includes('/terrarium/')) return r.fulfill({ path: DEM, contentType: 'image/png' });
      if (/overpass|interpreter/.test(u)) return json(r, { elements: [] });
      return r.abort();
    });
    await p.goto('https://atools.test/tools/terrain-model/index.html'); await p.waitForTimeout(500);
    const ui0 = await p.evaluate(() => ({ lod: !document.getElementById('lod2Label').hidden, tk: document.getElementById('tkgmBtn').hidden }));
    await p.evaluate(() => { document.querySelector('#size button[data-v="250"]').click(); document.querySelector('#detail button[data-v="201"]').click(); document.getElementById('build').click(); });
    await p.waitForFunction(() => /Model ready|could not|failed/i.test(document.getElementById('status').textContent) && !document.getElementById('build').disabled, null, { timeout: 120000 }).catch(e => p.errs.push('build: ' + e.message));
    const bag = await p.evaluate(() => {
      const M = TM.M, row = document.getElementById('p-lod2'), X = TM.exportScene(), ms = X.meshes.filter(m => /roof 3DBAG/.test(m.name)), b1 = M.buildings.find(b => b.gid === 'nl1');
      const zr = m => { let lo = Infinity, hi = -Infinity; for (let i = 2; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } return [lo, hi]; };
      const mid = m => { let x = 0, y = 0; for (let i = 0; i < m.pos.length; i += 3) { x += m.pos[i]; y += m.pos[i + 1]; } return Math.hypot(x, y) / (m.pos.length / 3); };
      const m1 = ms.find(m => mid(m) < 2), [lo, hi] = m1 ? zr(m1) : [0, 0], gj = JSON.parse(TM.geoJson());   // the house at the centre
      const out = { row: !row.hidden && row.textContent, lod2: M.lod2, shapes: M.buildings.filter(b => b.lod2).length, edge: M.buildings.filter(b => b.bag && !b.lod2).map(b => b.gid).join(), meshes: ms.length, rise: +(hi - b1.z0).toFixed(2), zm: +(b1.zm - b1.z0).toFixed(2), foot: +(lo - b1.z0).toFixed(2),
        gj: gj.features.filter(f => f.properties.bag_id).map(f => f.properties.roof_shape + ':' + f.properties.height_source).join(), attr: /3DBAG/.test(gj.attribution), rep: /Buildings with their roof shape \(3DBAG LoD 2\.2\)/.test(document.getElementById('stats').textContent), info: TM.infoAt({ x: 0, y: 0, z: 0 }).replace(/<[^>]+>/g, ' ') };
      TM.setHeight(b1, 18); const m2 = TM.exportScene().meshes.find(m => /\(edited\) · roof 3DBAG/.test(m.name)); out.edited = m2 ? +(zr(m2)[1] - b1.z0).toFixed(2) : null;
      return out;
    });
    ok(ui0.lod && ui0.tk && bagAsked > 0 && /3 buildings/.test(bag.row) && bag.lod2 && bag.lod2.n === 2 && bag.lod2.all === 3 && bag.shapes === 2 && bag.edge === 'nl3' && bag.meshes === 2 && Math.abs(bag.rise - bag.zm - 9) < 0.05 && Math.abs(bag.foot + 0.3) < 0.05 && bag.edited === 18
      && bag.gj === 'true:3dbag,true:3dbag,false:3dbag' && bag.attr && bag.rep && /roof shape from 3DBAG/.test(bag.info) && !p.errs.length,
      `Site Model in the Netherlands: the 3DBAG switch shows (no TKGM), two houses keep their roof shapes (the one crossing the edge is a plain block), 9 m to the ridge in the 3D file, an edited height stretches the roof to 18 m; GeoJSON, credit, report and the building info say 3DBAG ${JSON.stringify(bag)} ${p.errs.slice(0, 2).join(' ')}`);
    await ctx.close();
  }

  // 7b. Trees stay off sports grounds: a made-up forest multipolygon covers a stadium with a grass pitch, a park and
  //     a running track drawn as an open line (as on a campus wood). Smaller polygons are painted over larger ones,
  //     so the stadium and the pitch win; no trees on them, from the cover or from a land cover that says "trees"
  //     everywhere (a watered pitch is as green as woods); the forest and the park around keep theirs.
  {
    const p = await page(browser, 'tools/terrain-model/index.html', { osm: null, elev: null });
    const r = await p.evaluate(() => {
      const o = { lat: 39.8915, lng: 32.7854 }, Lc = ATUtm.local(o), half = 250;
      const geom = pts => pts.map(([x, y]) => { const q = Lc.ll(x, y); return { lat: q.lat, lon: q.lng }; });
      const ring = (x0, y0, x1, y1) => geom([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]);
      const els = [
        { type: 'relation', id: 1, tags: { type: 'multipolygon', landuse: 'forest', name: 'Campus wood' }, members: [{ type: 'way', role: 'outer', geometry: ring(-260, -260, 260, 260) }] },
        { type: 'way', id: 2, tags: { leisure: 'stadium' }, geometry: ring(-90, -70, 90, 70) },
        { type: 'way', id: 3, tags: { leisure: 'pitch', sport: 'multi', surface: 'grass' }, geometry: ring(-50, -32, 50, 32) },
        { type: 'way', id: 4, tags: { leisure: 'track' }, geometry: geom([[-120, 100], [0, 120], [120, 100]]) },
        { type: 'way', id: 5, tags: { golf: 'green' }, geometry: ring(150, -200, 190, -160) },
        { type: 'way', id: 6, tags: { leisure: 'park' }, geometry: ring(-220, 150, -120, 230) }];
      const lay = ATLand.parse({ elements: els }, o, half), cover = ATLand.raster(lay, [], half, 512);
      const n = 50, lc = { n, step: 10, half, cls: new Uint8Array(n * n).fill(1), leaf: new Uint8Array(n * n) };
      const T = ATLand.trees(lay, cover, half, { lc });
      const C = ATLand.COVER, inBox = (t, x0, y0, x1, y1) => t.x > x0 && t.x < x1 && t.y > y0 && t.y < y1;
      return { classes: lay.cover.map(c => c.cls).join(), at: [cover.at(0, 0), cover.at(70, 0), cover.at(170, -180), cover.at(-170, 190), cover.at(0, 110), cover.at(200, 200)].join(),
        code: [C.sport, C.wood, C.park].join(), onSport: T.filter(t => inBox(t, -90, -70, 90, 70) || inBox(t, 150, -200, 190, -160)).length,
        wood: T.filter(t => !inBox(t, -95, -75, 95, 75) && t.src === 'cover').length, park: T.filter(t => inBox(t, -215, 155, -125, 225)).length, track: T.filter(t => inBox(t, -100, 105, 100, 115)).length };
    });
    const [sport, wood, park] = r.code.split(',');
    ok(r.classes === 'wood,sport,sport,sport,park' && r.at === [sport, sport, sport, park, wood, wood].join() && r.onSport === 0 && r.wood > 2000 && r.park > 0 && r.track > 0,
      `Trees: none on a stadium, its pitch and a golf green inside a forest; the forest and a park in it keep theirs; an open track line is not an area (${JSON.stringify(r)})`);
    await p.context().close();
  }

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
    else ok(first.fb === 'openfreemap' && /stand-in/.test(noteBefore) && kept === 'openfreemap' && hasBtn && !after.fb && after.n > first.n && /OpenStreetMap\)/.test(after.st) && !after.note && !p.errs.length, `OpenStreetMap busy for longer: the Urban Map draws from the stand-in (${first.n} buildings) and says so in the card; when OpenStreetMap answers it keeps the sheets until “Update the sheets” is pressed (${after.n}) ${p.errs.slice(0, 2).join(' ')}`);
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
    const picked = await p.evaluate(() => [!!localStorage.getItem('atools.site'), document.getElementById('siteNote').textContent]);
    await p.selectOption('#type', { label: 'Library' }); await p.click('#run'); await p.waitForTimeout(300);
    const during = await p.evaluate(() => document.getElementById('run').textContent);
    await p.click('#run'); await p.waitForTimeout(300);
    const after = await p.evaluate(() => [document.getElementById('run').textContent, document.getElementById('status').textContent]);
    ok(lay.leaflet && lay.map > 900 && lay.card < 420 && max > 900 && lay.panel >= 300 && /^Cancel/.test(during) && /^Find precedents/.test(after[0]) && /cancelled/.test(after[1]) && picked[0] && /Your site: /.test(picked[1]) && !p.errs.length,
      `Precedents: the map fills the view with the results card on it (${lay.map} / ${lay.card} px), ⤢ widens the card over the map (${max} px) beside the panel, a tap on the map sets the site ("${picked[1]}"), Find turns into Cancel and stops the search ("${after[1]}") ${p.errs.slice(0, 2).join(' ')}`);
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall browser checks passed'); process.exit(fails ? 1 : 0);
})();
