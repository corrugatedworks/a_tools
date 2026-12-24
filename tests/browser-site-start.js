// Browser checks: Site Model, the first load (which place the map shows, the grey name in the search box), landmarks and
// thin buildings on the laser page, a round area and its print frame, and sending a file with another app. The list is in browser.js.
const { fs, LL, box, F, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  // 12a. The first visit shows one of the places, the same one after a reload, and builds nothing; the place seen last and a
  // shared link come before it; the search box shows the name in grey until something is typed.
  {
    const { ctx, errs, open } = await place(browser); await ctx.addInitScript(() => { const k = 'atools.site', was = sessionStorage.was; if (was) localStorage.setItem(k, was); else localStorage.removeItem(k); addEventListener('pagehide', () => { sessionStorage.was = localStorage.getItem(k) || ''; }); });   // place() writes a site on every load
    const p = await open(), at = () => p.evaluate(() => ({ name: document.getElementById('placeName').textContent, hint: document.getElementById('q').placeholder, co: document.getElementById('where').dataset.copy, model: !!TM.M, saved: localStorage.getItem('atools.site') })), a = await at();
    await p.reload(); await p.waitForFunction(() => window.TM); const b = await at();
    const all = await p.evaluate(async () => { const { PLACES } = await import(new URL('app/site.js', location.href).href); return PLACES.map(q => q.name); });
    await p.fill('#q', 'M'); const typing = await at(); await p.fill('#q', ''); const empty = await at(); await p.fill('#q', '48.6361, -1.5115'); await p.click('#go'); await p.waitForTimeout(300); await p.reload(); await p.waitForFunction(() => window.TM); const back = await at();
    ok(all.length === 18 && all.includes(a.name) && a.hint === a.name && !a.model && !a.saved && b.name === a.name && b.co === a.co && /Search a place or paste lat, lng/.test(empty.hint) && /Search a place/.test(typing.hint) && back.co === '48.63610, -1.51150' && !errs.length,
      `Site Model, first visit: ${a.name}, one of ${all.length} places, the same after a reload and no model is built; "${empty.hint}" after typing; the place chosen last comes back (${back.co}) ${errs.join(' ')}`);
    await ctx.close();
  }

  // Thin sheds, a mosque with a minaret, a castle with its wall and a church among ordinary buildings.
  const osm = F.osm(), way = (id, tags, geometry) => osm.elements.push({ type: 'way', id, tags, geometry });
  osm.elements = osm.elements.filter(e => !(e.geometry && e.tags && e.tags.building) || e.geometry.every(g => Math.hypot((g.lat - LL([0, 0]).lat) * 111000, (g.lon - LL([0, 0]).lon) * 84000) > 130));
  way(880001, { building: 'mosque', name: 'Fatih Camii', height: '14' }, box(-60, -60, -36, -36)); way(880002, { building: 'church', name: 'Saint George', height: '16' }, box(40, 40, 62, 74));
  way(880003, { barrier: 'city_wall', historic: 'citywalls', name: 'Test Castle' }, [[-100, 60], [-20, 60], [-20, 110], [-100, 110], [-100, 60]].map(LL));
  for (let i = 0; i < 5; i++) way(880010 + i, { building: 'shed', height: '4' }, box(60 + i * 8, -60, 62.5 + i * 8, -50));
  const { ctx, errs, open, built } = await place(browser); await ctx.route(/overpass|interpreter/, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(osm) }));
  await ctx.addInitScript(() => { window.sent = []; navigator.canShare = d => d.files.every(f => /\.(png|svg|pdf|csv)$/.test(f.name)); navigator.share = async d => { if (window.late) { window.late = 0; throw new DOMException('late', 'NotAllowedError'); } window.sent.push([d.files[0].name, d.files[0].size]); }; });
  const p = await open(), still = async (f, ms = 20000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false), page = g => p.evaluate(g => { TM.job('export'); TM.setProg(g); }, g);
  await p.evaluate(() => { document.querySelector('#detail [data-v="201"]').click(); TM.setArea({ t: 'circle', r: 200 }); TM.build(); }); await p.waitForTimeout(200); await built(p);

  // 12b. Laser: walls, mosque and church are on the plates; thin buildings can be left out and put back, their size stays;
  // the .dxf has a layer for each kind of landmark and a white one with their names.
  {
    await page('laser'); await p.waitForFunction(() => /plates/.test(document.getElementById('lInfo').innerText));
    const count = () => p.evaluate(() => { const l = TM.laserBlocks(); return { n: l.length, walls: l.filter(x => x.b.wall).length, h: l.filter(x => !x.b.wall).reduce((s, x) => s + x.b.z1 - x.b.z0, 0), said: document.getElementById('lInfo').innerText.replace(/\s+/g, ' ') }; }), a = await count();
    const has = await p.evaluate(() => !!document.querySelector('[data-thin="lThinB"]')); if (has) await p.evaluate(() => document.querySelector('[data-thin="lThinB"]').click()); const b = await count(); await p.evaluate(() => TM.undo()); const c = await count();
    ok(a.walls > 0 && has && b.n < a.n && c.n === a.n && Math.abs(c.h - a.h) < 1e-6 && !/castle walls are left out/i.test(a.said), `Site Model laser: ${a.walls} pieces of the walls are cut; thin buildings are left out (${a.n} to ${b.n} pieces) and Undo puts them back (${c.n}) "${a.said.slice(0, 260)}"`);
    const dx = await p.evaluate(async () => { const f = await TM.laserFiles('dxf'); return Promise.all(f.map(async x => [x.name, typeof x.data === 'string' ? x.data : await new Blob([x.data]).text()])); }), all = dx.filter(x => /\.dxf$/.test(x[0])).map(x => x[1]).join('\n'), on = [...new Set([...all.matchAll(/\n0\nPOLYLINE\n8\n([A-Z_]+)\n/g)].map(m => m[1]))].sort();
    ok(['CUT', 'CUT_CASTLE_WALLS', 'CUT_MOSQUES', 'CUT_CHURCHES', 'ANNOTATION_DO_NOT_CUT'].every(l => on.includes(l)) && /switch this layer off before cutting/.test(all), `Site Model laser .dxf: landmarks on layers of their own and a white layer with their names (${on.join(', ')})`);
  }
  // 12c. A round area: the frame of the print is a ring around it, closed, with the texts bent along it.
  {
    const f = await p.evaluate(() => { TM.setProg('print'); const o = { ...TM.printOpts(), frame: true, letters: 'raised' }, r = TM.printParts(o.scale, o), e = new Map(), k = q => q.map(v => Math.round(v * 1e5)).join(); let bad = 0, far = 0, near = 1e9;
      const xs = r.frame.flat().map(q => q[0]), ys = r.frame.flat().map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2; r.frame.forEach(t => t.forEach(q => { const d = Math.hypot(q[0] - cx, q[1] - cy); far = Math.max(far, d); near = Math.min(near, d); }));
      r.frame.forEach(t => { for (let i = 0; i < 3; i++) { const a = k(t[i]), b = k(t[(i + 1) % 3]); if (a !== b) e.set(a + '>' + b, (e.get(a + '>' + b) || 0) + 1); } }); e.forEach((n, x) => { const [a, b] = x.split('>'); if ((e.get(b + '>' + a) || 0) !== n) bad++; });
      return { n: r.frame.length, bad, far, near, half: (Math.max(...xs) - Math.min(...xs)) / 2 }; });
    ok(f.n > 500 && !f.bad && Math.abs(f.far - f.half) < 0.2 && f.near > f.far * 0.7, `Site Model 3D print of a round area: the frame is a closed ring (${f.near.toFixed(1)} to ${f.far.toFixed(1)} mm from the middle, ${f.n} triangles)`);
  }
  // 12d. This view as a picture and as a vector file; Send hands the file over where the browser lets it, and downloads it
  // with a note where it does not.
  {
    await page('plan'); const click = s => p.evaluate(s => document.querySelector(s).click(), s); await click('[data-for="pWhat"] [data-v="view"]'); await click('#isoRow button').catch(() => {}); await p.waitForTimeout(1200); await click('[data-for="pFile"] [data-v="svg"]');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), click('#dlGo')]), svg = fs.readFileSync(await d.path(), 'utf8'), bad = await p.evaluate(t => !!new DOMParser().parseFromString(t, 'image/svg+xml').querySelector('parsererror'), svg);
    ok(/isometric\.svg$/.test(d.suggestedFilename()) && !bad && (svg.match(/<path/g) || []).length > 20 && !/<image|NaN/.test(svg), `Site Model Drawings: the isometric view as a vector file (${d.suggestedFilename()}, ${Math.round(svg.length / 1024)} KB)`);
    await click('#dlSend'); const shared = await still(() => window.sent.length === 1); await p.evaluate(() => { window.late = 1; }); await click('#dlSend'); const again = await still(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Choose an app')); await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Choose an app'); if (b) b.click(); }); const second = await still(() => window.sent.length === 2);
    await page('print'); const [z] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), click('#dlSend')]), said = await still(() => /Please attach it/.test(document.body.innerText)), sent = await p.evaluate(() => window.sent);
    ok(shared && again && second && /\.svg$/.test(sent[0][0]) && sent[0][1] > 1000 && /\.(3mf|stl)$/.test(z.suggestedFilename()) && said && sent.length === 2, `Site Model, Send: ${sent[0]} goes to another app, a late one asks for a click; ${z.suggestedFilename()} is downloaded and the note says to attach it`);
  }
  ok(!errs.length, `Site Model, first load, landmarks, round area and Send: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
