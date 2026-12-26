// Browser checks: Site Section, Urban Analysis. The list of parts is in browser.js.
const { box, F, fs, LL, lng0, mLng, ok, page, path, runBtn } = require('./browser-shared.js');

module.exports = async browser => {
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

  // 5. Urban Analysis: printing all the sheets keeps clip ids unique (clipping failed when they clashed);
  //    the sea is drawn from the coastline (it was missing on coastal sheets); civic buildings count as landmarks.
  {
    const osm = F.osm(170, 1500);
    osm.elements.push({ type: 'way', id: 990001, tags: { natural: 'coastline' }, geometry: [[-100, 300], [-120, 0], [-100, -300]].map(LL) });   // sea to the west
    osm.elements.push({ type: 'way', id: 990002, tags: { amenity: 'theatre', name: 'Test Theatre' }, geometry: box(20, 20, 40, 40) });
    osm.elements.push({ type: 'way', id: 990003, tags: { leisure: 'park', name: 'Test Park' }, geometry: box(-80, -80, 0, 0) });   // 0.64 ha
    osm.elements.push({ type: 'way', id: 990004, tags: { tourism: 'attraction', name: 'feribot' }, geometry: box(60, 60, 70, 70) });
    osm.elements.push({ type: 'way', id: 990005, tags: { building: 'yes', historic: 'building', name: 'Wiki Hall', wikidata: 'Q1' }, geometry: box(-40, 50, -20, 70) });
    osm.elements.push({ type: 'way', id: 990008, tags: { building: 'yes' }, geometry: box(270, 0, 290, 20) });   // on the sheet, outside the area
    osm.elements.push({ type: 'way', id: 990006, tags: { building: 'hotel', tourism: 'hotel', name: 'Wiki Hotel', wikidata: 'Q2' }, geometry: box(-40, 80, -20, 95) });
    osm.elements.push({ type: 'relation', id: 990007, tags: { natural: 'strait', name: 'Test Boğazı', wikidata: 'Q3' }, members: [{ type: 'way', role: 'outer', geometry: box(-150, -150, -120, 150) }] });
    const p = await page(browser, 'tools/urban-map/index.html', { osm });
    await runBtn(p);
    const u = await p.evaluate(() => ({ sea: data.water.filter(w => w.t.natural === 'sea').length, theatre: data.marks.some(m => m.name === 'Test Theatre'), park: data.marks.some(m => m.name === 'Test Park'), generic: data.marks.some(m => m.name === 'feribot'), wiki: data.marks.some(m => m.name === 'Wiki Hall' && m.rank > 3), hotel: data.marks.some(m => /Wiki Hotel|Boğazı/.test(m.name)) }));
    ok(u.park && u.wiki && !u.generic && !u.hotel, `Urban Analysis: named parks count, Wikidata lifts a historic place but not a hotel or a strait, "feribot" is dropped (${JSON.stringify(u)})`);
    ok(u.sea > 0, `Urban Analysis: sea drawn from the coastline (${u.sea} areas)`);
    ok(u.theatre, 'Urban Analysis: a named theatre counts as a landmark');
    await p.evaluate(() => { window.__printed = null; ATSheet.print = (svgs, wh) => { window.__printed = { svgs, wh }; }; }); await p.evaluate(() => document.getElementById('printAll').click()); await p.waitForFunction(() => window.__printed, null, { timeout: 30000 });
    const dup = await p.evaluate(() => { const d = new DOMParser().parseFromString('<div>' + window.__printed.svgs.join('') + '</div>', 'text/html'), ids = [...d.querySelectorAll('clipPath[id], pattern[id]')].map(e => e.id); return ids.length - new Set(ids).size; });
    ok(dup === 0, `Urban Analysis: clip and pattern ids unique across the printed sheets (${dup} duplicates)`);
    // Each building used to be its own hatched path; Chrome re-encodes the hatch per path and the ink density PDF reached 260 MB.
    const np = await p.evaluate(() => { style = 'ink'; return (sheetSvg('density').match(/<path/g) || []).length; });
    // Ink sheets reached 30–90 MB as PDF (pattern fills re-tiled, every dash turned into geometry).
    const pr = await p.evaluate(() => { style = 'ink'; printSheets(['atlas', 'landuse', 'transport', 'open', 'landmarks', 'density', 'figure', 'walk']); return { html: ATSheet.printHtml(window.__printed.svgs, window.__printed.wh), wh: window.__printed.wh }; });
    const pp = await p.context().newPage(); await pp.route(/fonts\.g/, r => r.abort()); await pp.setContent(pr.html);
    const pdf = await pp.pdf({ preferCSSPageSize: true, printBackground: true }); await pp.close();
    ok(pr.wh[0] === 420 && pr.wh[1] === 297, `Urban Analysis: sheets print at the chosen paper (${pr.wh.join(' × ')} mm)`);
    ok(pdf.length < 4e6, `Urban Analysis: all eight Ink sheets print to ${(pdf.length / 1e6).toFixed(1)} MB (limit 4 MB)`);
    ok(np < 120, `Urban Analysis: buildings drawn as one path per class (${np} paths for 170 buildings)`);
    const atl = await p.evaluate(() => { style = 'atlas'; const m = /SCALE<\/text><text[^>]*>1:(\d+)</.exec(sheetSvg('atlas')); return m && +m[1]; });
    ok([500, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7500, 10000].includes(atl), `Urban Analysis: the atlas takes a round scale (1:${atl})`);
    // The numbers count what is inside the line and the sheet also shows what is around it; layers have names; a true scale.
    const a = await p.evaluate(async () => {
      const lab = [...sheetSvg('transport').matchAll(/inkscape:label="([^"]*)"/g)].map(m => m[1]), inside = data.buildings.filter(b => Math.abs(b.c[0]) <= 250 && Math.abs(b.c[1]) <= 250).length;
      const edge = /label="Edge of the area"[^>]*><path d="M([\d.]+) [\d.]+L([\d.]+) /.exec(sheetSvg('landuse')), g = JSON.parse(geoText());
      return { lab, n: data.N.n, inside, all: data.buildings.length, side: edge && Math.abs(edge[2] - edge[1]) * S / 1000, S, geo: new Set(g.features.map(f => f.properties.layer)).size, near: g.features.every(f => f.geometry.coordinates.flat(Infinity).every(v => Number.isFinite(v))), csv: csvText().split('\n').length };
    });
    ok(a.n === a.inside && a.all > a.n, `Urban Analysis: the numbers are for the area (${a.n} buildings of ${a.all} on the sheet)`);
    ok(Math.abs(a.side - 500) < 1, `Urban Analysis: the area is ${a.side && a.side.toFixed(1)} m on the sheet at 1:${a.S}`);
    ok(['Frame', 'Water', 'Streets', 'Buildings', 'Edge of the area', 'Title block'].every(l => a.lab.includes(l)), `Urban Analysis: the drawing has named layers (${a.lab.join(', ')})`);
    ok(a.geo >= 5 && a.near && a.csv > 20, `Urban Analysis: the map as GeoJSON with ${a.geo} layers and the numbers as a table of ${a.csv} lines`);
    // Other scale or paper: drawn again, and loaded first when the paper shows more than is there.
    await p.evaluate(() => { document.querySelector('#scale [data-s="5000"]').click(); }); await p.waitForFunction(() => S === 5000 && !document.getElementById('run').disabled && data.w * 1000 / 5000 >= PAGE.A.w * 0.99, null, { timeout: 20000 });
    ok(await p.evaluate(() => tab !== 'map' && !!document.querySelector('#sheet svg') && data.N.n > 0), 'Urban Analysis: a smaller scale loads what is around the area and stays on the sheet');
    // The rules of the area: as in the Site Model, a circle up to 5 km across and at most 25 km².
    const rule = await p.evaluate(() => { showTab('map'); const out = {}; const set = (k, x) => { setArea(x); out[k] = [document.getElementById('run').disabled, document.getElementById('areaBad').hidden ? '' : document.getElementById('areaBad').textContent]; };
      set('circle', { t: 'circle', s: 5000 }); set('rect', { t: 'rect', w: 6000, h: 5000 }); set('cross', { t: 'poly', p: [[-200, -200], [200, 200], [200, -200], [-200, 200]] }); set('poly', { t: 'poly', p: [[-200, -200], [200, -200], [0, 200]] }); out.zoom = map.getMinZoom(); return out; });
    ok(!rule.circle[0] && rule.rect[0] && /25 km²/.test(rule.rect[1]) && rule.cross[0] && rule.cross[1] && !rule.poly[0] && !rule.poly[1] && rule.zoom > 3, `Urban Analysis: the area rules (${JSON.stringify(rule)})`);
    // Drawn by hand: the corners stay where they were clicked.
    const at = await p.evaluate(() => { fitArea(); document.querySelector('#shape [data-v="poly"]').click(); if (!drawing) document.querySelector('#sizeBox .um-link').click(); const r = document.getElementById('map').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.waitForTimeout(500);
    const cs = [[-140, 90], [150, 110], [90, -130], [-120, -100]], where = await p.evaluate(([c, cs]) => { const r = document.getElementById('map').getBoundingClientRect(); return cs.map(([x, y]) => { const q = map.containerPointToLatLng([c[0] + x - r.left, c[1] + y - r.top]); return [q.lat, q.lng]; }); }, [at, cs]);
    for (const [x, y] of [...cs, cs[0]]) { await p.mouse.click(at[0] + x, at[1] + y); await p.waitForTimeout(350); }
    const off = await p.evaluate(w => { const r = ringOf(AREA); return [drawing, r.length, Math.max(...w.map(([lat, lng]) => { const q = toXY({ lat, lng }); return Math.min(...r.map(z => Math.hypot(z[0] - q[0], z[1] - q[1]))); }))]; }, where);
    ok(!off[0] && off[1] === 4 && off[2] < 3, `Urban Analysis: a polygon drawn by hand stays where it was clicked (${off[2].toFixed(1)} m off)`);
    await p.evaluate(() => { setArea({ t: 'poly', p: [[-200, -200], [200, -200], [0, 200]] }); return run(); }); ok(await p.evaluate(() => data.area.t === 'poly' && Math.abs(data.m2 - 80000) < 1), 'Urban Analysis: a drawn area is counted by its own outline');
    ok(!p.errs.length, 'urban map: no errors ' + p.errs.slice(0, 2).join(' '));
    await p.context().close();
  }

  // 5b. Urban Analysis: a slow answer shows the waiting window, and Cancel leaves the page as it was. On a phone nothing is cut.
  {
    const p = await page(browser, 'tools/urban-map/index.html', { osm: F.osm(60, 900) });
    const w = await p.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), el = () => document.getElementById('atBusy'), real = ATools.overpass; let late; ATools.overpass = () => new Promise(r => { late = r; });
      document.getElementById('run').click(); await wait(500); const shown = !el().hidden, first = el().querySelector('button').hidden; await wait(5000); const cancel = !el().querySelector('button').hidden; el().querySelector('button').click(); await wait(100);
      const out = { shown, first, cancel, gone: el().hidden, free: !document.getElementById('run').disabled }; ATools.overpass = real; late({ elements: [] }); await wait(300); return { ...out, data: !!data, tab, st: document.getElementById('status').textContent };
    });
    ok(w.shown && w.first && w.cancel && w.gone && w.free && !w.data && w.tab === 'map' && !w.st, `Urban Analysis: the waiting window comes, Cancel stops the work (${JSON.stringify(w)})`);
    await p.setViewportSize({ width: 390, height: 800 }); await runBtn(p);
    const f = await p.evaluate(async () => {
      const wide = () => document.documentElement.scrollWidth > innerWidth, r = id => document.getElementById(id).getBoundingClientRect(), out = { wide: wide(), sheet: Math.round(r('sheet').height), page: Math.round(document.querySelector('.um-page').getBoundingClientRect().width) };
      low(false); await new Promise(q => setTimeout(q, 400)); const cut = [...document.querySelectorAll('.panel button, .panel input')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < 0 || b.right > innerWidth); }).length; showTab('map'); await new Promise(q => setTimeout(q, 400)); const b = r('run'); return { ...out, cut, map: Math.round(r('map').height), run: b.top > 0 && b.bottom <= innerHeight };
    });
    ok(!f.wide && f.sheet > 300 && f.page > 340 && !f.cut && f.map > 200 && f.run, `Urban Analysis on a phone: the map first, the button on the screen, nothing cut (${JSON.stringify(f)})`);
    ok(!p.errs.length, 'Urban Analysis on a phone: no errors ' + p.errs.slice(0, 2).join(' '));
    await p.context().close();
  }
};
