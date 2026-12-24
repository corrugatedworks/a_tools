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
};
