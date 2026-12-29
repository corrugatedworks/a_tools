// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the Place page: an area drawn on the map (circle, polygon, rectangle) and the model cut to it,
// the places a search found, your own files, the question before the page is left. The list of parts is in browser.js.
const { F, fs, json, lat0, lng0, ok, path, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, DEM } = await place(browser);
  const area = p => p.evaluate(() => ({ a: TM.area, text: document.getElementById('placeSize').textContent, name: document.getElementById('placeName').textContent, msg: document.getElementById('msg').textContent, link: new URLSearchParams(TM.linkHash()).get('area'), draw: document.getElementById('draw').hidden }));

  // 8a. Drawing on the map: each shape, what cannot be built, the size typed, a point dragged, Undo and Cancel.
  {
    const p = await open(), drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2); await p.mouse.move(x1, y1); await p.mouse.up(); await p.waitForTimeout(150); };
    await p.click('#size [data-v="more"]'); const none = await area(p);
    await p.click('[data-shape="circle"]'); const first = await area(p); await p.click('[data-again]'); await drag(900, 450, 902, 450); const click = await area(p); await drag(900, 450, 907, 450); const small = await area(p); await drag(900, 450, 960, 450); const circle = await area(p), mid = await p.evaluate(() => { const r = [...document.querySelectorAll('#pick path')].map(e => e.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0]; return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.fill('#shapeBox [data-s="r"]', '400'); await p.press('#shapeBox [data-s="r"]', 'Tab'); await p.waitForTimeout(150); const typed = await area(p);
    await p.click('[data-shape="rect"]'); await p.click('[data-again]'); await drag(850, 400, 950, 470); const rect = await area(p);
    const h = await p.locator('.hd').first().boundingBox(); await drag(h.x + 15, h.y + 15, h.x - 25, h.y + 45); const pulled = await area(p);
    await p.click('[data-shape="poly"]'); for (const [x, y] of [[820, 330], [1000, 330], [820, 480], [1000, 480]]) { await p.mouse.click(x, y); await p.waitForTimeout(350); }
    await p.click('#draw [data-draw="finish"]'); const cross = await area(p); await p.click('#draw [data-draw="undo"]'); await p.click('#draw [data-draw="undo"]');
    for (const [x, y] of [[1000, 480], [820, 480], [820, 330]]) { await p.mouse.click(x, y); await p.waitForTimeout(350); } const poly = await area(p);
    const ask = await p.evaluate(() => TM.unsaved); await p.click('[data-again]'); await p.keyboard.press('Escape'); const esc = await area(p);
    await p.click('[data-shape="square"]'); await p.click('#size [data-v="500"]'); const back = await area(p);
    ok(Math.hypot(mid[0] - 900, mid[1] - 450) < 3 && !none.a && first.a.r === 500 && click.a.r === 500 && !click.draw && !click.msg && small.a.r === 500 && /too small/.test(small.msg) && circle.a.t === 'circle' && /^Circle, \d+ m$/.test(circle.text) && circle.link === 'c' + circle.a.r && typed.a.r === 200 && typed.link === 'c200' && typed.text === 'Circle, 400 m'
      && rect.a.t === 'rect' && rect.a.w > rect.a.h && /^\d+ × \d+ m$/.test(rect.text) && pulled.a.w > rect.a.w && pulled.a.h > 50 && pulled.a.h !== rect.a.h && /cross each other/.test(cross.msg) && !cross.draw && poly.a.t === 'poly' && poly.a.p.length === 4 && poly.draw && /^Polygon, [\d.]+ ha$/.test(poly.text) && ask && JSON.stringify(esc.a) === JSON.stringify(poly.a) && !back.a && !back.link && back.text === '500 m' && !errs.length,
    `Site Model, drawing the area: ${circle.text}, typed ${typed.text}, ${rect.text}, a corner pulled to ${pulled.text}, ${poly.text}; a shape under 50 m and one that crosses itself are refused with the reason; Escape keeps the area, Square and a size go back to the square ${errs.slice(0, 2).join(' ')}`);
    // The search lists the other places of that name; the first one is taken.
    await p.fill('#q', 'Moda'); await p.press('#q', 'Enter'); await p.waitForTimeout(500);
    const f1 = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#found button')].map(b => b.innerText.replace(/\n/g, ' | ')), at: document.getElementById('where').textContent })); await p.locator('#found button').nth(1).click(); const f2 = await p.evaluate(() => ({ at: document.getElementById('where').textContent, name: document.getElementById('placeName').textContent }));
    ok(f1.rows.length === 2 && f1.rows[0] === 'Moda | Caferağa Mahallesi, Kadıköy, Türkiye' && /^40\.98/.test(f1.at) && /^40\.21/.test(f2.at) && f2.name === 'Moda, Nilüfer', `Site Model, search: the first place is taken and the others stay in a list (${f1.rows.join(' / ')}), a click takes another`);
    await p.close();
  }

  // 8a2. The three rules of the shapes. A circle: the sizes are its diameter, and it is never wider than 5 km, by the sizes, by
  //      the box, by a drag, in a link or a project. A polygon and a rectangle: no sizes, their area instead, which follows
  //      the drawing; over 25 km² the area is shown with the reason and cannot be built. The point that was clicked stays the middle when
  //      another shape is chosen; a later click moves it. A square works as before.
  {
    const p = await open(), move = (x, y) => p.mouse.move(x, y, { steps: 3 });
    const ui = () => p.evaluate(() => { const seen = e => !!e && e.getClientRects().length > 0, $ = id => document.getElementById(id), num = k => { const i = document.querySelector(`#shapeBox [data-s="${k}"]`); return i ? +i.value : null; }; return { a: TM.area, label: $('sizeL').textContent, sizes: [...document.querySelectorAll('#size button')].filter(seen).map(b => b.dataset.v).join(), on: (document.querySelector('#size .on') || { dataset: {} }).dataset.v, now: seen($('areaNow')) ? $('areaNow').textContent : '', big: seen($('areaBig')) ? $('areaBig').textContent : '', bar: seen($('drawNow')) ? $('drawNow').textContent : '', r: num('r'), w: num('w'), h: num('h'), at: $('where').textContent, busy: $('build').disabled, box: seen($('shapeBox')), msg: $('msg').textContent }; });
    const km2 = t => (/ha$/.test(t) ? parseFloat(t) / 100 : parseFloat(t)), zoomOut = async n => { for (let i = 0; i < n; i++) { await p.click('#pick .leaflet-control-zoom-out'); await p.waitForTimeout(350); } };
    // The square, as it was.
    const s0 = await ui(); await p.click('#size [data-v="500"]'); const s1 = await ui(); await p.click('#size [data-v="more"]'); const s2 = await ui(); await p.click('[data-shape="square"]'); const s3 = await ui();
    ok([s0, s1, s2, s3].every(s => s.label === 'Size of the area' && s.sizes === '250,500,1000,5000,more' && !s.a && !s.now && !s.big && s.at === s0.at) && s0.on === '1000' && s1.on === '500' && s2.on === 'more' && s2.box && s3.on === '500' && !s3.box, 'Site Model, the square keeps its sizes and its label, also after a look at the other shapes');
    // The point that was clicked, then every shape in turn; a corner pulled moves the middle of the rectangle, not the point.
    await p.mouse.click(930, 420); await p.waitForTimeout(500); const at = (await ui()).at, same = []; await p.click('#size [data-v="more"]');
    await p.click('[data-shape="circle"]'); const c1 = await ui(); same.push(c1.at); await p.click('[data-shape="rect"]'); const r1 = await ui(); same.push(r1.at);
    const hd = await p.locator('.hd').first().boundingBox(); await move(hd.x + 15, hd.y + 15); await p.mouse.down(); await move(hd.x - 45, hd.y + 55); const live = await ui(); await p.mouse.up(); await p.waitForTimeout(200); const r2 = await ui();
    await p.click('[data-shape="circle"]'); same.push((await ui()).at); await p.click('[data-shape="poly"]'); const dot = await p.evaluate(() => TM.area && !document.getElementById('draw').hidden), y0 = await ui();
    const corners = []; for (const [x, y] of [[850, 300], [1050, 300], [1050, 520], [850, 520]]) { await p.mouse.click(x, y); await p.waitForTimeout(350); corners.push(await ui()); } await p.click('#draw [data-draw="finish"]'); const y1 = await ui();
    await p.click('[data-shape="square"]'); same.push((await ui()).at); await p.click('#size [data-v="more"]'); await p.click('[data-shape="rect"]'); same.push((await ui()).at);
    await p.mouse.click(1000, 500); await p.waitForTimeout(400); const later = await ui(); await p.click('[data-shape="circle"]'); const then = await ui();
    ok(at !== s0.at && same.every(v => v === at) && c1.a.t === 'circle' && c1.a.r === 250 && r1.a.w === 500 && r1.a.h === 500 && r2.at !== at && dot && later.at !== at && later.a.t === 'rect' && later.a.w === 500 && then.at === later.at && then.a.t === 'circle', `Site Model, the clicked point stays the middle for a circle, a rectangle, a polygon and a square (${at}); a later click moves the shape to it (${later.at})`);
    ok([r1, live, r2, y0, y1].every(s => s.label === 'Size of the area' && !s.sizes) && r1.now === '25.0 ha' && live.a.w === 500 && live.w > 500 && Math.abs(km2(live.now) - live.w * live.h / 1e6) < 0.001 && r2.now === live.now && r2.a.w === live.w && /third corner/.test(y0.now) && !corners[1].bar && /third corner/.test(corners[1].now) && km2(corners[2].now) > 0 && corners[2].bar === 'Area: ' + corners[2].now && Math.abs(km2(corners[3].now) / km2(corners[2].now) - 2) < 0.05 && Math.abs(km2(y1.now) - km2(corners[3].now)) < 0.005,
      `Site Model, a polygon and a rectangle show their area and no sizes; it follows a corner that is pulled (${r1.now} to ${live.now}) and every corner that is added (${corners.map(c => c.bar || '–').join(', ')})`);
    // The diameter: the sizes, the box, the point on the edge, a new drawing.
    await p.click('#size [data-v="250"]'); const d1 = await ui(); await p.click('#size [data-v="5000"]'); const d2 = await ui(); await p.fill('[data-s="r"]', '9000'); await p.press('[data-s="r"]', 'Enter'); const d3 = await ui();
    await zoomOut(1); const e = await p.locator('.hd').first().boundingBox(); await move(e.x + 15, e.y + 15); await p.mouse.down(); await move(e.x + 95, e.y - 35); const d4 = await ui(), edge = await p.locator('.hd').first().boundingBox(); await p.mouse.up(); await p.waitForTimeout(200); const d5 = await ui();
    await zoomOut(1); await p.click('[data-again]'); await move(900, 450); await p.mouse.down(); await move(1250, 700); const d6 = await ui(); await p.mouse.up(); await p.waitForTimeout(200); const d7 = await ui(); await p.evaluate(() => TM.setArea({ t: 'circle', r: 7000 })); const d8 = await ui();
    ok([d1, d2, d3, d4, d5, d7].every(s => s.label === 'Diameter' && s.sizes === '250,500,1000,5000' && !s.now && !s.big) && d1.a.r === 125 && d1.on === '250' && d1.r === 250 && [d2, d3, d4, d5, d7, d8].every(s => s.a.r === 2500 && s.r === 5000) && d2.on === '5000' && edge.x < e.x + 5 && d6.bar === 'Diameter: 5 km' && !d7.msg,
      `Site Model, a circle: the label says "${d1.label}", the sizes are its diameter, and the box, the point on its edge and a new drawing stop at 5 km (${[d3, d4, d7, d8].map(s => 2 * s.a.r).join(', ')} m)`);
    // Over 25 km²: said beside the area, and Build model does not build it; 25 km² itself can be built; the largest side is 10 km.
    await p.click('[data-shape="rect"]'); const w0 = await ui(); await p.fill('[data-s="w"]', '6000'); const w1 = await ui(); await p.fill('[data-s="h"]', '4000'); await p.press('[data-s="h"]', 'Enter'); const w2 = await ui(); await p.fill('[data-s="h"]', '99999'); await p.press('[data-s="h"]', 'Enter'); const w3 = await ui();
    const off = () => p.evaluate(() => document.getElementById('build').getAttribute('aria-disabled')), no = await off(); await p.click('#build', { force: true }); await p.waitForTimeout(300); const tried = await ui();
    await p.evaluate(() => TM.setArea({ t: 'rect', w: 5000, h: 5000 })); const free = await off();
    ok(w0.a.w === 5000 && w0.now === '25.00 km²' && !w0.big && w1.now === '30.00 km²' && /This is 30.00 km².*at most 25 km²/.test(w1.big) && w2.a.w === 6000 && w2.a.h === 4000 && !w2.big && w3.a.h === 10000 && w3.h === 10000 && w3.big && no === 'true' && !tried.busy && /at most 25 km²/.test(tried.msg) && free === 'false', `Site Model, a rectangle of ${w1.now} is shown with the reason ("${w1.big}") and is not built; ${w0.now} and ${w2.now} can be`);
    // A link and a project with a circle that is too wide, and a large rectangle.
    const js = await p.evaluate(() => { TM.setArea({ t: 'circle', r: 150 }); return TM.projectJson(); }); await p.close();
    const q = await open(`#at=${lat0},${lng0}&size=5000&detail=201&area=c4000`), l1 = await q.evaluate(() => ({ r: TM.area.r })); await q.close();
    const o = await open(`#at=${lat0},${lng0}&size=5000&detail=201&area=r6000x5000`), l2 = await o.evaluate(() => ({ a: TM.area, off: document.getElementById('build').getAttribute('aria-disabled'), model: !!TM.M, note: document.getElementById('projNote').textContent, text: document.getElementById('placeSize').textContent })); await o.close();
    const j = JSON.parse(js); j.area = 'c4000'; const u = await open(), l3 = await u.evaluate(t => { TM.openProject(t); return TM.area.r; }, JSON.stringify(j)); await u.close();
    ok(l1.r === 2500 && l3 === 2500 && l2.a.w === 6000 && l2.off === 'true' && !l2.model && /at most 25 km²/.test(l2.note) && !errs.length, `Site Model, a link and a project with an 8 km circle open one of 5 km; a link to a rectangle of ${l2.text} opens it and it cannot be built ${errs.slice(0, 2).join(' ')}`);
    // On a phone the panel is away while a polygon is drawn: the area stands under the hint, and the panel keeps Build in sight.
    const t = await open(); await t.setViewportSize({ width: 393, height: 760 }); await t.waitForTimeout(400); await t.click('#size [data-v="more"]'); const fits = [], fit = () => t.evaluate(() => { const b = document.getElementById('build').getBoundingClientRect(), s = document.getElementById('start'); return [b.bottom <= innerHeight + 4, s.scrollWidth <= s.clientWidth, document.getElementById('sizeL').getBoundingClientRect().width > 20]; });
    for (const k of ['circle', 'rect']) { await t.click(`[data-shape="${k}"]`); await t.waitForTimeout(300); fits.push(await fit()); } await t.click('[data-shape="poly"]'); await t.waitForTimeout(400); for (const [x, y] of [[100, 250], [300, 250], [300, 450]]) { await t.mouse.click(x, y); await t.waitForTimeout(350); }
    const bar = await t.evaluate(() => { const r = document.getElementById('draw').getBoundingClientRect(); return [document.getElementById('drawNow').textContent, r.left >= 0 && r.right <= innerWidth]; }); await t.click('#draw [data-draw="finish"]'); await t.waitForTimeout(400); fits.push(await fit());
    ok(fits.every(f => f.every(Boolean)) && /^Area: [\d.]+ (ha|km²)$/.test(bar[0]) && bar[1] && !errs.length, `Site Model on a phone: the label and Build model are in sight with every shape, and the hint of the drawing shows "${bar[0]}" ${JSON.stringify(fits)}`); await t.close();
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
    // A square of an older link that no longer has a button of its own (2 km) opens as a square under More, its side in the box.
    const o = await open(`#at=${lat0},${lng0}&size=2000&detail=201`), old = await o.evaluate(() => ({ a: TM.area, side: (document.querySelector('#shapeBox [data-s="s"]') || {}).value, t: document.getElementById('placeSize').textContent, btn: document.getElementById('build').disabled })); ok(!old.a && old.side === '2000' && /2 km/.test(old.t), `Site Model: a link to a 2 km square from before still opens (${old.t})`); await o.close();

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
  // 8c. The satellite picture behind the map: it comes with its credit, the drawn map comes back, and when it does not
  //     answer the drawn map comes back by itself with a message.
  {
    const p = await open(), see = () => p.evaluate(() => ({ sat: document.querySelectorAll('#pick img[src*="s2cloudless-2025_3857/"]').length, map: document.querySelectorAll('#pick img[src*="openstreetmap"]').length, credit: document.querySelector('#pick .leaflet-control-attribution').innerText, on: document.querySelector('#mapKind .on').dataset.v, msg: document.getElementById('msg').innerText, at: document.getElementById('where').textContent }));
    const a = await see(); await p.click('#mapKind [data-v="sat"]'); await p.waitForTimeout(600); const gone = await see();
    await p.route(/s2cloudless-2025_3857\//, r => r.fulfill({ path: DEM, contentType: 'image/png' })); await p.click('#mapKind [data-v="sat"]'); await p.waitForTimeout(600); const sat = await see();
    await p.click('#mapKind [data-v="map"]'); await p.waitForTimeout(300); const back = await see();
    ok(a.on === 'map' && !a.sat && gone.on === 'map' && !gone.sat && /could not be loaded/.test(gone.msg) && sat.on === 'sat' && sat.sat > 0 && !sat.map && /EOX/.test(sat.credit) && /CC BY-NC-SA 4\.0/.test(sat.credit) && /2025/.test(sat.msg) && back.on === 'map' && !back.sat && /OpenStreetMap/.test(back.credit) && !/EOX/.test(back.credit) && back.at === a.at,
      `Site Model, satellite picture behind the map: ${sat.sat} tiles with the credit "${sat.credit.trim()}"; without an answer the drawn map comes back and a message says so; the place stays (${back.at})`);
    await p.close();
  }
  // 8d. "Drawing on top": a switch that is there only with the satellite picture. The lines come from a hand-made vector tile
  //     (a building, a main road, a small street and a name, the same in every tile); from far away only the main road and the
  //     name stay; the credit names OpenStreetMap; without an answer the switch goes off by itself and the picture stays.
  {
    const p = await open(), vi = v => { const o = []; while (v > 127) { o.push((v & 127) | 128); v = Math.floor(v / 128); } o.push(v); return o; }, zz = v => (v << 1) ^ (v >> 31), len = (f, b) => [...vi(f * 8 + 2), ...vi(b.length), ...b], str = t => [...Buffer.from(t)];
    const feat = (type, geom, tag) => len(2, [...len(2, [0, tag]), 24, type, ...len(4, geom.flatMap(vi))]), layer = (name, key, vals, ...f) => len(3, [120, 2, ...len(1, str(name)), ...f.flat(), ...len(3, str(key)), ...vals.flatMap(v => len(4, len(1, str(v)))), 40, ...vi(4096)]);
    const line = y => [9, zz(0), zz(y), 10, zz(4096), 0], square = [9, zz(1024), zz(1024), 26, zz(1024), 0, 0, zz(1024), zz(-1024), 0, 15];
    const tile = Buffer.from([...layer('building', 'class', ['x'], feat(3, square, 0)), ...layer('transportation', 'class', ['primary', 'minor'], feat(2, line(3000), 0), feat(2, line(3600), 1))]);
    await p.route(/s2cloudless-2025_3857\//, r => r.fulfill({ path: DEM, contentType: 'image/png' }));
    // How much of the drawing has a colour near the given one.
    const see = () => p.evaluate(() => { const c = document.querySelector('#pick .overdraw'), b = document.querySelector('#over button'), k = document.getElementById('mapKind').getBoundingClientRect(), o = b.parentElement.getBoundingClientRect(), n = { road: 0, street: 0, house: 0 };
      if (c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const near = (r, g, b) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 12; if (near(255, 207, 77)) n.road++; else if (near(255, 238, 187)) n.street++; else if (Math.min(d[i], d[i + 1], d[i + 2]) > 140 && Math.abs(d[i] - d[i + 2]) < 8) n.house++; } }
      return { ...n, canvas: !!c, there: o.width > 0, text: b.innerText.trim(), on: b.getAttribute('aria-pressed'), high: Math.abs(o.height - k.height) < 1 && o.right <= k.left && o.top === k.top, credit: document.querySelector('#pick .leaflet-control-attribution').innerText, msg: document.getElementById('msg').innerText, kind: document.querySelector('#mapKind .on').dataset.v }; });
    const a = await see(); await p.click('#mapKind [data-v="sat"]'); await p.waitForTimeout(300); const off = await see(); await p.click('#over button'); await p.waitForTimeout(600); const gone = await see();
    await p.route('https://tiles.openfreemap.org/**', r => r.request().url().endsWith('/planet') ? json(r, { tiles: ['https://tiles.openfreemap.org/planet/x/{z}/{x}/{y}.pbf'] }) : r.fulfill({ body: tile, contentType: 'application/x-protobuf' }));
    await p.click('#over button'); await p.waitForTimeout(900); const on = await see(); for (let i = 0; i < 4; i++) { await p.click('#pick .leaflet-control-zoom-out'); await p.waitForTimeout(400); } await p.waitForTimeout(500); const far = await see();
    await p.click('#mapKind [data-v="map"]'); await p.waitForTimeout(300); const map = await see(); await p.click('#mapKind [data-v="sat"]'); await p.waitForTimeout(600); const again = await see(); await p.click('#over button'); await p.waitForTimeout(200); const last = await see();
    ok(!a.there && off.there && off.on === 'false' && off.text === 'Drawing on top' && off.high && !off.canvas && !/OpenStreetMap/.test(off.credit) && gone.on === 'false' && gone.kind === 'sat' && /drawing could not be loaded/.test(gone.msg) && on.on === 'true' && on.road > 300 && on.street > 300 && on.house > 300 && /EOX/.test(on.credit) && /OpenFreeMap.*OpenMapTiles.*OpenStreetMap/.test(on.credit)
      && far.road > 300 && !far.street && !far.house && !map.there && !map.canvas && again.canvas && again.road > 300 && last.on === 'false' && !last.canvas && last.kind === 'sat' && !/OpenFreeMap/.test(last.credit) && !errs.length,
      `Site Model, "Drawing on top" of the satellite picture: ${JSON.stringify([on.road, on.street, on.house])} pixels of road, street and house, from far ${JSON.stringify([far.road, far.street, far.house])}; only there with Satellite; off by itself without an answer; "${on.credit.trim().slice(-70)}" ${errs.join(' ')}`);
    await p.close();
  }
  // 8d2. Map, Satellite and "Drawing on top" change what is drawn, not where the map stands: a small area, the map dragged
  //      aside, seen from close by and from as close as it goes.
  {
    const p = await open(); await p.route(/s2cloudless-2025_3857\//, r => r.fulfill({ path: DEM, contentType: 'image/png' }));
    await p.route('https://tiles.openfreemap.org/**', r => r.request().url().endsWith('/planet') ? json(r, { tiles: ['https://tiles.openfreemap.org/planet/x/{z}/{x}/{y}.pbf'] }) : r.fulfill({ status: 404, body: '' }));
    // The outline of the area on the screen: its middle tells where the map stands, its width the zoom.
    const at = () => p.evaluate(() => { const r = [...document.querySelectorAll('#pick .leaflet-overlay-pane path')].map(e => e.getAttribute('d')).join(), n = document.querySelector('#pick .leaflet-map-pane').getBoundingClientRect(), v = r.match(/-?[\d.]+/g).map(Number), xs = v.filter((_, i) => !(i % 2)), ys = v.filter((_, i) => i % 2); return [n.x + Math.min(...xs), n.x + Math.max(...xs), n.y + Math.min(...ys), n.y + Math.max(...ys)].map(Math.round).join(); });
    await p.click('#size [data-v="250"]'); await p.waitForTimeout(500); const fit = await at(); await p.mouse.move(900, 600); await p.mouse.down(); await p.mouse.move(840, 560, { steps: 4 }); await p.waitForTimeout(200); await p.mouse.up(); await p.waitForTimeout(500);
    const seen = []; for (const nearer of [0, 5]) {
      for (let i = 0; i < nearer; i++) { await p.click('#pick .leaflet-control-zoom-in', { force: true }); await p.waitForTimeout(400); }
      const row = [await at()]; for (const b of ['#mapKind [data-v="sat"]', '#over button', '#over button', '#over button', '#mapKind [data-v="map"]', '#mapKind [data-v="sat"]', '#mapKind [data-v="map"]']) { await p.click(b); await p.waitForTimeout(350); row.push(await at()); } await p.click('#mapKind [data-v="sat"]'); await p.click('#over button'); await p.click('#mapKind [data-v="map"]'); seen.push(row);
    }
    ok(seen.every(r => new Set(r).size === 1) && seen[0][0] !== fit && seen[1][0] !== seen[0][0] && !errs.length, `Site Model, Map / Satellite and "Drawing on top" keep the place and the zoom of the map (${seen.map(r => [...new Set(r)].join(' > ')).join(' and ')}) ${errs.join(' ')}`);
    await p.close();
  }
  // 8d3. Out as far as the map goes, by the buttons and by the wheel, on a wide screen and on a phone, at the equator and
  //      far north: the scale bar never reads more than 2000 km. A search and the dice still bring their place close.
  {
    const p = await open(), bar = () => p.evaluate(() => { const t = document.querySelector('#pick .leaflet-control-scale-line').textContent, v = parseFloat(t); return / km$/.test(t) ? v : v / 1000; });
    const reach = [], near = [];
    for (const [w, h] of [[1440, 800], [390, 844]]) for (const where of ['0, 10', '60, 10']) {
      await p.setViewportSize({ width: 1440, height: 800 }); await p.waitForTimeout(500); await p.fill('#q', where); await p.press('#q', 'Enter'); await p.waitForTimeout(600); near.push(await bar()); await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
      for (let i = 0; i < 16 && !await p.$('#pick .leaflet-control-zoom-out.leaflet-disabled'); i++) { await p.evaluate(() => document.querySelector('#pick .leaflet-control-zoom-out').click()); await p.waitForTimeout(350); }
      const button = await bar(); await p.mouse.move(w > 800 ? 900 : 200, 250); for (let i = 0; i < 3; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(400); }
      reach.push(button, await bar());
    }
    await p.setViewportSize({ width: 1440, height: 800 }); await p.waitForTimeout(300); await p.click('#roll'); await p.waitForTimeout(600); near.push(await bar());
    // The scale bar beside the zoom buttons: bottoms level and 10 px apart, whatever length and label it has.
    const beside = []; for (let i = 0; i < 4; i++) { beside.push(await p.evaluate(() => { const r = s => document.querySelector('#pick .leaflet-control-' + s).getBoundingClientRect(), b = r('scale'), z = r('zoom'); return `${Math.round(z.left - b.right)}/${Math.round(z.bottom - b.bottom)}`; })); await p.click('#pick .leaflet-control-zoom-out', { force: true }); await p.waitForTimeout(400); }
    ok(beside.every(v => v === '10/0'), `Site Model, the scale bar stands 10 px left of the zoom buttons, bottoms level (${beside.join(', ')})`);
    ok(reach.every(v => v <= 2000) && reach[0] === 2000 && near.every(v => v < 2) && !errs.length, `Site Model, the map goes out until the scale bar reads 2000 km and no further (${reach.join(', ')} km), a searched or rolled place is close (${near.join(', ')} km) ${errs.join(' ')}`);
    await p.close();
  }
  // 8e. The dice beside the coordinates: another of the places of the first visit, never the same one twice in a row; nothing
  //     is built; on a phone it is in the sheet, which goes down so that the place is seen.
  {
    const p = await open(), names = fs.readFileSync(path.join(__dirname, '..', 'tools', 'terrain-model', 'app', 'places.js'), 'utf8'), now = () => p.evaluate(() => ({ name: document.getElementById('placeName').textContent, at: document.getElementById('where').textContent, busy: document.getElementById('build').disabled, model: !!TM.M }));
    const btn = await p.evaluate(() => { const r = document.getElementById('roll'), a = r.getBoundingClientRect(), b = document.getElementById('where').getBoundingClientRect(), q = document.getElementById('q').getBoundingClientRect(); return { name: r.getAttribute('aria-label'), right: a.left >= b.right && a.top < b.bottom && a.bottom > b.top && a.top >= q.bottom }; });
    await p.hover('#roll'); await p.waitForTimeout(900); const tip = await p.evaluate(() => { const t = document.getElementById('tip'); return t.hidden ? '' : t.textContent; });
    const list = [await now()]; for (let i = 0; i < 12; i++) { await p.click('#roll'); list.push(await now()); }
    await p.setViewportSize({ width: 393, height: 720 }); await p.waitForTimeout(300); await p.click('#startGrip'); await p.waitForTimeout(400); const high = await p.evaluate(() => document.getElementById('start').getBoundingClientRect().height); await p.click('#roll'); await p.waitForTimeout(400); list.push(await now()); const low = await p.evaluate(() => document.getElementById('start').getBoundingClientRect().height);
    ok(btn.name === 'Roll another site' && btn.right && tip === 'Roll another site' && list.every((l, i) => !i || (l.at !== list[i - 1].at && names.includes(`'${l.name}'`) && !l.busy && !l.model)) && low < high && !errs.length, `Site Model, the dice: ${list.slice(0, 5).map(l => l.name).join(', ')} …, nothing is built; tooltip "${tip}"; on a phone the sheet goes from ${Math.round(high)} to ${Math.round(low)} px ${errs.join(' ')}`);
    await p.close();
  }
  await ctx.close();
};
