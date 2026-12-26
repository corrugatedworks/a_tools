// Browser checks: every tool opens and runs, Sun Study, place search, hub, sheets, Zoning, Walkability, shared layout, Climate. The list of parts is in browser.js.
const { F, json, kx0, ky0, lat0, LEAF, lng0, ok, page, path, ROOT, runBtn } = require('./browser-shared.js');

module.exports = async browser => {
  // 1. Every tool opens, runs its main action on the dense fixture and throws no errors.
  for (const t of ['index.html', 'sun-study', 'climate', 'zoning', 'walkability', 'site-sheet', 'precedents', 'site-section', 'urban-map']) {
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

  // 1d. 3D Context now opens the Site Model.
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
    ok(A.s.by === 'nominatim' && !nA && !A.toast && B.s.by === 'photon' && B.s.name === 'Kars Kalesi, Kaleiçi' && /busy.*Photon/.test(B.toast) && C.s.by === 'photon' && /second search service, Photon/.test(C.toast) && D.s.by === 'photon' && Math.abs(D.s.lat - 40.6134) < 1e-6 && K.lng === 29.02 && !p.errs.length,
      `Place search: Nominatim when it answers (Photon not asked); Photon when Nominatim is down, finds nothing or is slow, with a toast ("${B.toast}"); Photon's "Kadıköy" is the town, not the village (${K.name})`);
    mode = 'none'; await p.route(/photon/, r => r.abort());
    ok(await p.evaluate(() => ATools.geocode('nowhere')) === null, 'Place search: nothing found anywhere gives null ("This place was not found")');
    await ctx.close();
  }

  // 1d2. A site name can come from a shared link (#…&n=) or a place search: the pages show it as text, never as markup. The hub shows and asks no place.
  {
    const p = await page(browser, 'index.html', { osm: null, site: { lat: lat0, lng: lng0, name: '<img src=x onerror="window.__xss=1">' } });   // osm: null keeps the fixture's random seed for the later checks
    const hub = await p.evaluate(() => ({ asks: document.querySelectorAll('main input, main select').length, shows: /onerror/.test(document.body.innerText) }));
    await p.goto(ROOT + 'tools/programme/index.html'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => ({ img: !!document.querySelector('#sitePill img'), text: document.getElementById('sitePill').textContent, xss: !!window.__xss }));
    ok(!hub.asks && !hub.shows && !r.img && !r.xss && /^<img src=x/.test(r.text), `A site name with markup in it is shown as text in the top bar; the hub asks for no place and shows none ${JSON.stringify([hub, r])}`);
    await p.context().close();
  }

  // 1e. The hub: the Site Model as one large block, whose buttons change the picture, and nine other tools; a programme template opens the precedent search for that type.
  {
    const p = await page(browser, 'index.html');
    const hub = await p.evaluate(() => ({ groups: [...document.querySelectorAll('.h-cols h3')].map(h => h.textContent.trim()), cards: [...document.querySelectorAll('a.htool')].map(a => a.getAttribute('href').split('/')[1]), imgs: [...document.querySelectorAll('a.htool img')].map(i => i.getAttribute('src')), headline: document.querySelector('h1').textContent, open: document.querySelector('.h-site a').getAttribute('href') }));
    ok(hub.groups.join('|') === 'Context|Site|Project' && hub.cards.join() === 'urban-map,walkability,climate,sun-study,zoning,site-section,programme,precedents,site-sheet' && hub.imgs.length === 9 && hub.imgs.every(s => /^assets\/hub\/\w+\.jpg$/.test(s) && require('fs').existsSync(path.join(__dirname, '..', s))) && hub.headline === 'Open Data Site Analysis' && hub.open === 'tools/terrain-model/index.html', `Hub: "Open Data Site Analysis", the Site Model block opens the Site Model, nine other tools in three groups, each with a picture ${JSON.stringify(hub.cards)}`);
    // Every output of the Site Model has its own picture and sentence, in light and in dark; one picture at a time; no sideways scroll on a phone.
    const seen = []; for (const dark of [false, true]) { if (dark) await p.click('.theme-btn'); for (const k of ['model', 'plan', 'laser', 'print', 'maps']) { await p.click(`.h-out[data-out=${k}]`);
      await p.waitForFunction(([k, d]) => { const on = document.querySelectorAll('#hPics img.on'); return on.length === 1 && on[0].naturalWidth && on[0].getAttribute('src') === `assets/hub/site-${k}${d && k !== 'plan' ? '-dark' : ''}.webp`; }, [k, dark], { timeout: 5000 }).catch(() => {});
      seen.push(await p.evaluate(() => { const on = [...document.querySelectorAll('#hPics img.on')]; return [on.length, on[0] && on[0].naturalWidth ? on[0].getAttribute('src') : '', document.getElementById('hSay').textContent, document.querySelectorAll('.h-out[aria-pressed=true]').length].join('|'); })); } }
    await p.click('.theme-btn'); await p.click('[data-feedback]'); const fb = await p.evaluate(() => { const d = document.getElementById('atFeedback'), on = d.open && /only to answer you/.test(d.querySelector('#fbMail + p').textContent) && !!d.querySelector('a[href="https://web3forms.com"][rel=noopener]'); d.close(); return on; });
    await p.setViewportSize({ width: 375, height: 800 }); const side = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); await p.setViewportSize({ width: 1366, height: 900 });
    ok(new Set(seen.map(s => s.split('|')[1])).size === 9 && new Set(seen.map(s => s.split('|')[2])).size === 5 && seen.every(s => /^1\|assets.*\|1$/.test(s)) && fb && side <= 0, `Hub: five outputs of the Site Model, each with its picture (light and dark) and its sentence; Send feedback opens the window, which says what the e-mail address is for; fits a phone ${JSON.stringify(seen.map(s => s.split('|')[1].replace('assets/hub/', '')))}`);
    // Under "3D model" the places take turns, with their names; each picture is loaded when its turn comes, and they stay
    // still for those who ask for less motion.
    {
      const q = await page(browser, 'index.html'), read = () => q.evaluate(() => { const on = document.querySelector('#hPics img.on'), b = document.querySelector('#hPics').getBoundingClientRect(); return [on && on.getAttribute('src').replace('assets/hub/', ''), document.querySelector('.h-place').textContent, document.querySelectorAll('#hPics img').length, Math.round(b.width) + 'x' + Math.round(b.height)]; });
      await q.waitForSelector('#hPics img.on'); const a = await read(); await q.waitForFunction(() => document.querySelector('.h-place').textContent !== 'Barcelona', null, { timeout: 12000 }).catch(() => {}); const b = await read();
      await q.emulateMedia({ reducedMotion: 'reduce' }); await q.reload(); await q.waitForSelector('#hPics img.on'); await q.waitForTimeout(7500); const c = await read();
      const all = require('fs').readFileSync(path.join(__dirname, '..', 'assets', 'hub.js'), 'utf8').match(/^    \['[\w-]+'/gm).map(t => t.slice(6, -1));
      const files = all.every(id => ['', '-dark'].every(d => require('fs').existsSync(path.join(__dirname, '..', 'assets', 'hub', `site-model-${id}${d}.webp`))));
      ok(a[0] === 'site-model.webp' && a[1] === 'Barcelona' && a[2] === 1 && b[0] === 'site-model-mont-saint-michel.webp' && b[1] === 'Mont-Saint-Michel' && a[3] === b[3] && c[1] === 'Barcelona' && c[2] === 1 && all.length === 5 && files && !q.errs.length, `Hub: the models of six places take turns, one loaded at a time, still with reduced motion ${JSON.stringify([a, b, c])}`);
      await q.context().close();
    }
    // The first screen on a computer: the card leaves room for "Analyses" and the upper half of the first tools.
    const first = []; for (const [width, height] of [[1366, 650], [1440, 800], [1920, 950]]) { await p.setViewportSize({ width, height }); first.push(await p.evaluate(() => { scrollTo(0, 0); const q = s => document.querySelector(s).getBoundingClientRect(), i = q('a.htool img'), s = q('.h-stage'), t = q('.h-intro'); return i.top + i.height / 2 <= innerHeight && t.top >= s.top && t.bottom <= s.bottom; })); }
    // Fonts differ from one computer to the next: it holds with wider letters too.
    await p.setViewportSize({ width: 1366, height: 650 }); const css = await p.addStyleTag({ content: '.hubpage * { letter-spacing: .04em !important }' });
    first.push(await p.evaluate(() => { scrollTo(0, 0); const i = document.querySelector('a.htool img').getBoundingClientRect(); return i.top + i.height / 2 <= innerHeight; })); await css.evaluate(e => e.remove());
    await p.setViewportSize({ width: 1366, height: 900 });
    ok(first.every(Boolean), `Hub: the first screen shows "Analyses" and the upper half of its first tools at 1366 × 650, 1440 × 800 and 1920 × 950, and at 1366 × 650 with wider letters (${first})`);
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
};
