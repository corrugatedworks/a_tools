// Browser checks: Site Section, Isometric, Urban Analysis. The list of parts is in browser.js.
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
};
