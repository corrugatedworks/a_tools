// Browser checks: Site Model, the Place page: an area drawn on the map (circle, polygon, rectangle) and the model cut to it,
// the places a search found, your own files, the question before the page is left. The list of parts is in browser.js.
const { EARCUT, F, fs, json, lat0, LEAF, lng0, ok, path } = require('./browser-shared.js');

module.exports = async browser => {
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
    if (u.includes('nominatim.openstreetmap.org')) return json(r, [['Moda', 40.98, 29.02, 'Moda, Caferağa Mahallesi, Kadıköy, İstanbul, 34710, Türkiye'], ['Moda', 40.21, 28.9, 'Moda, Nilüfer, Bursa, Türkiye'], ['Moda', 40.21, 28.9, 'Moda, Nilüfer, Bursa, Türkiye']].map(([, lat, lon, display_name]) => ({ lat: String(lat), lon: String(lon), display_name })));
    if (/overpass|interpreter/.test(u)) return json(r, osm);
    if (u.includes('archive-api.open-meteo')) return json(r, F.meteo(2025));
    return r.abort();
  });
  const open = async (hash = '') => { const p = await ctx.newPage(); p.asked = 0; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { p.asked++; d.accept(); }); await p.goto('https://atools.test/tools/terrain-model/index.html' + hash); await p.waitForTimeout(400); return p; };
  const built = p => p.waitForFunction(() => window.TM && TM.M && !document.getElementById('build').disabled && document.getElementById('progress').hidden, null, { timeout: 120000 }).catch(e => errs.push('build: ' + e.message));
  const area = p => p.evaluate(() => ({ a: TM.area, text: document.getElementById('placeSize').textContent, name: document.getElementById('placeName').textContent, msg: document.getElementById('msg').textContent, link: new URLSearchParams(TM.linkHash()).get('area'), draw: document.getElementById('draw').hidden }));

  // 8a. Drawing on the map: each shape, what cannot be built, the size typed, a point dragged, Undo and Cancel.
  {
    const p = await open(), drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2); await p.mouse.move(x1, y1); await p.mouse.up(); await p.waitForTimeout(150); };
    await p.click('#size [data-v="more"]'); const none = await area(p);
    await p.click('[data-shape="circle"]'); await drag(900, 450, 902, 450); const click = await area(p); await drag(900, 450, 907, 450); const small = await area(p); await drag(900, 450, 960, 450); const circle = await area(p), mid = await p.evaluate(() => { const r = [...document.querySelectorAll('#pick path')].map(e => e.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0]; return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.fill('#shapeBox [data-s="r"]', '400'); await p.press('#shapeBox [data-s="r"]', 'Tab'); await p.waitForTimeout(150); const typed = await area(p);
    await p.click('[data-shape="rect"]'); await drag(850, 400, 950, 470); const rect = await area(p);
    const h = await p.locator('.hd').first().boundingBox(); await drag(h.x + 15, h.y + 15, h.x - 25, h.y + 45); const pulled = await area(p);
    await p.click('[data-shape="poly"]'); for (const [x, y] of [[820, 330], [1000, 330], [820, 480], [1000, 480]]) { await p.mouse.click(x, y); await p.waitForTimeout(350); }
    await p.click('#draw [data-draw="finish"]'); const cross = await area(p); await p.click('#draw [data-draw="undo"]'); await p.click('#draw [data-draw="undo"]');
    for (const [x, y] of [[1000, 480], [820, 480], [820, 330]]) { await p.mouse.click(x, y); await p.waitForTimeout(350); } const poly = await area(p);
    const ask = await p.evaluate(() => TM.unsaved); await p.click('[data-shape="circle"]'); await p.keyboard.press('Escape'); const esc = await area(p);
    await p.click('#size [data-v="500"]'); const back = await area(p);
    ok(Math.hypot(mid[0] - 900, mid[1] - 450) < 3 && !none.a && !click.a && !click.msg && !small.a && /too small/.test(small.msg) && circle.a.t === 'circle' && /^Circle, \d+ m$/.test(circle.text) && circle.link === 'c' + circle.a.r && typed.a.r === 200 && typed.link === 'c200' && typed.text === 'Circle, 400 m'
      && rect.a.t === 'rect' && rect.a.w > rect.a.h && /^\d+ × \d+ m$/.test(rect.text) && pulled.a.w > rect.a.w && pulled.a.h > 50 && pulled.a.h !== rect.a.h && /cross each other/.test(cross.msg) && !cross.draw && poly.a.t === 'poly' && poly.a.p.length === 4 && poly.draw && /^Polygon, [\d.]+ ha$/.test(poly.text) && ask && JSON.stringify(esc.a) === JSON.stringify(poly.a) && !back.a && !back.link && back.text === '500 m' && !errs.length,
    `Site Model, drawing the area: ${circle.text}, typed ${typed.text}, ${rect.text}, a corner pulled to ${pulled.text}, ${poly.text}; a shape under 50 m and one that crosses itself are refused with the reason; Escape keeps the area, a size button goes back to the square ${errs.slice(0, 2).join(' ')}`);
    // The search lists the other places of that name; the first one is taken.
    await p.fill('#q', 'Moda'); await p.press('#q', 'Enter'); await p.waitForTimeout(500);
    const f1 = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#found button')].map(b => b.innerText.replace(/\n/g, ' | ')), at: document.getElementById('where').textContent })); await p.locator('#found button').nth(1).click(); const f2 = await p.evaluate(() => ({ at: document.getElementById('where').textContent, name: document.getElementById('placeName').textContent }));
    ok(f1.rows.length === 2 && f1.rows[0] === 'Moda | Caferağa Mahallesi, Kadıköy, Türkiye' && /^40\.98/.test(f1.at) && /^40\.21/.test(f2.at) && f2.name === 'Moda, Nilüfer', `Site Model, search: the first place is taken and the others stay in a list (${f1.rows.join(' / ')}), a click takes another`);
    await p.close();
  }

  // 8b. The model of a circle: the ground, the buildings, the lines and the files end at its edge; a link and a project
  //     open it again; the ground mesh is whole, with open edges only along the outline; a section stops at the edge.
  {
    const p = await open(); await p.evaluate(() => { TM.setArea({ t: 'circle', r: 150 }); document.querySelector('#detail button[data-v="201"]').click(); document.getElementById('build').click(); }); await built(p);
    const r = await p.evaluate(async () => {
      const M = TM.M, R = TM.cut, out = (x, y) => Math.hypot(x, y) > 150.05, X = TM.exportScene(), g = X.meshes.find(m => m.name === 'terrain'), I = g.idx, E = new Map(); let sum = 0, twice = 0, far = 0;
      for (let i = 0; i < I.length; i += 3) { const q = [I[i], I[i + 1], I[i + 2]], [a, b, c] = q.map(k => [g.pos[3 * k], g.pos[3 * k + 1]]); sum += ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; for (let k = 0; k < 3; k++) { const e = q[k] + '_' + q[(k + 1) % 3]; if (E.has(e)) twice++; E.set(e, 1); } }
      for (const e of E.keys()) { const [a, b] = e.split('_'); if (E.has(b + '_' + a)) continue; for (const k of [a, b]) { const h = Math.hypot(g.pos[3 * k], g.pos[3 * k + 1]); if (h < 149.9 || h > 150.01) far++; } }
      const tif = new DataView(TM.geoTiff(M.T.z).buffer || TM.geoTiff(M.T.z)), gj = JSON.parse(TM.geoJson()), Lc = ATUtm.local(M.site), lls = c => (typeof c[0] === 'number' ? [c] : c.flatMap(lls)), svg = TM.planSvg();
      document.querySelector('#view [data-v="section"]').click(); const cut = TM.parts.cut.children[0].geometry.attributes.position.array; let cx = 0; for (let i = 0; i < cut.length; i += 3) cx = Math.max(cx, Math.abs(cut[i])); document.querySelector('#view [data-v="persp"]').click();
      return { half: M.half, ring: R.length, area: +(sum / Math.abs(ATTerrain.signedArea(R))).toFixed(5), twice, far, b: M.buildings.length, bOut: M.buildings.filter(b => b.outer.some(q => out(...q))).length, tOut: M.trees.filter(t => out(t.x, t.y)).length, lines: X.lines.filter(l => !/Edges|Sun paths/.test(l.layer) && l.pts.some(q => out(q[0], q[1]))).map(l => l.layer), site: X.lines.find(l => l.name === 'site area').pts.length,
        gj: gj.features.filter(f => lls(f.geometry.coordinates).some(c => { const q = Lc.xy(c[1], c[0]); return Math.hypot(...q) > 150.2; })).map(f => f.properties.layer), svg: /<clipPath id="sq"><path/.test(svg) && /Edge of the area/.test(svg), cx: +cx.toFixed(1), nod: tif.byteLength > 1000, cls: +M.rep.classes.reduce((a, v) => a + v, 0).toFixed(3), json: TM.projectJson(), link: TM.linkHash(), note: X.note.slice(0, 120) };
    });
    ok(r.half === 150 && r.ring === 96 && r.area === 1 && !r.twice && !r.far && r.b > 3 && !r.bOut && !r.tOut && !r.lines.length && r.site === 96 && !r.gj.length && r.svg && r.cx <= 150.01 && r.cx > 149 && r.cls === 1 && /Circle, 300 m/.test(r.note) && /area=c150/.test(r.link) && !errs.length,
      `Site Model of a circle: ground (${r.area} of the circle, whole), ${r.b} buildings, trees, lines, GeoJSON, plan and section end at its edge ${JSON.stringify({ ...r, json: 0, link: 0 })} ${errs.slice(0, 2).join(' ')}`);
    const again = await p.evaluate(async j => { document.querySelector('#size [data-v="250"]').click(); await TM.openProject(j); return { a: TM.area, m: TM.M.area, on: document.querySelector('#size .on').dataset.v }; }, r.json);
    const q = await open('#' + r.link); await built(q); const link = await q.evaluate(() => ({ a: TM.M.area, n: TM.M.buildings.length, unsaved: TM.unsaved }));
    ok(again.a.r === 150 && again.m.r === 150 && again.on === 'more' && link.a.r === 150 && link.n === r.b && !link.unsaved, `Site Model: a project and a link open the same circle (${link.n} buildings)`); await q.close();
    // A square of an older link that no longer has a button of its own (2 km) opens as a rectangle of that size.
    const o = await open(`#at=${lat0},${lng0}&size=2000&detail=201`), old = await o.evaluate(() => ({ a: TM.area, t: document.getElementById('placeSize').textContent, btn: document.getElementById('build').disabled })); ok(old.a && old.a.w === 2000 && old.a.h === 2000 && old.t === '2000 × 2000 m', `Site Model: a link to a 2 km square from before still opens (${old.t})`); await o.close();

    // 8c. Your own file: one button; the site asks what an outline file holds; each file can be taken off, and all of them.
    const Lm = (x, y) => [lng0 + x / 84000, lat0 + y / 111000], gj = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { height: 12 }, geometry: { type: 'Polygon', coordinates: [[Lm(-20, -20), Lm(20, -20), Lm(20, 20), Lm(-20, 20), Lm(-20, -20)]] } }] }), up = { name: 'mine.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(gj) };
    await p.evaluate(() => { TM.job('place'); document.getElementById('gFiles').open = true; }); const shown = () => p.evaluate(() => ['ownParcel', 'ownBox', 'refBox', 'undBox'].filter(k => !document.getElementById(k).hidden).join());
    await p.setInputFiles('#fAny', up); await p.click('dialog[open] [data-own="parcel"]'); await p.waitForTimeout(500); const s1 = await shown(), kept = await p.evaluate(() => TM.unsaved);
    await p.setInputFiles('#fAny', up); await p.click('dialog[open] [data-own="outl"]'); await p.waitForTimeout(300); await built(p); const s2 = await shown(), dirty = await p.evaluate(() => TM.unsaved), own = await p.evaluate(() => TM.M.from.ownBuildings);
    await p.setInputFiles('#fAny', DEM); await p.waitForTimeout(500); const s3 = await shown(); await p.setInputFiles('#fAny', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); const bad = await p.evaluate(() => document.getElementById('msg').textContent);
    await p.click('[data-rm="parcel"]'); const s4 = await shown(); await p.click('#filesClear'); await p.waitForTimeout(300); await built(p); const s5 = await shown(), clean = await p.evaluate(() => [TM.unsaved, TM.M.from.ownBuildings || 0]);
    ok(s1 === 'ownParcel' && !kept && dirty && s2 === 'ownParcel,ownBox' && own === 1 && s3 === 'ownParcel,ownBox,undBox' && /cannot be read/.test(bad) && s4 === 'ownBox,undBox' && s5 === '' && !clean[0] && !clean[1] && !errs.length, `Site Model, your own file: a parcel, building outlines and a plan through one button, taken off one by one and all together (${[s1, s2, s3, s4, s5 || 'none'].join(' → ')}) ${errs.slice(0, 2).join(' ')}`);

    // 8d. Leaving: no question while nothing would be lost; a question after a height was changed by hand; none once the
    //     project is saved.
    await p.evaluate(() => { const b = TM.M.buildings.find(TM.editable); TM.setHeight(b, 33); document.getElementById('gProj').open = true; }); const lost = await p.evaluate(() => TM.unsaved), [dl] = await Promise.all([p.waitForEvent('download'), p.click('#projSave')]), safe = await p.evaluate(() => TM.unsaved);
    await p.evaluate(() => TM.setHeight(TM.M.buildings.find(TM.editable), 35)); await p.mouse.click(5, 5); const warn = await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); const a = document.getElementById('buildWarn').textContent; return a + document.getElementById('buildWarn').hidden; });
    await p.reload(); ok(lost && !safe && /\.atools-terrain$/.test(dl.suggestedFilename()) && p.asked === 1, `Site Model asks before the page is left with a changed height, and not after the project was saved (${dl.suggestedFilename()}, asked ${p.asked}) ${warn}`);
    await p.close();
  }
  await ctx.close();
};
