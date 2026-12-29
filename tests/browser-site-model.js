// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model: build, layout, your files, laser, the downloads. The list of parts is in browser.js.
const { EARCUT, F, fs, json, lat0, LEAF, LL, lng0, mLat, mLng, ok, path } = require('./browser-shared.js');

module.exports = async browser => {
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
    // The listed mosque of 42 m (Q1 below) stands in a building of its own with no mapped height. The fixture is random: without
    // this the point falls beside whatever the draw puts there, and one with a mapped height rightly keeps its own. The
    // monument below stands free too: one inside a house is left out.
    const osm = F.osm(), byQ1 = g => (g || []).some(q => [[60, 40], [150, -150]].some(([x, y]) => Math.hypot((q.lon - lng0) / mLng - x, (q.lat - lat0) / mLat - y) < 30)); let satlasHits = 0;
    osm.elements = osm.elements.filter(e => !(e.tags && e.tags.building && (byQ1(e.geometry) || (e.members || []).some(m => byQ1(m.geometry)))));
    osm.elements.push({ type: 'way', id: 880201, tags: { building: 'yes' }, geometry: [[50, 30], [70, 30], [70, 50], [50, 50], [50, 30]].map(LL) });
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
      if ((m = q.match(/npm\/manifold-3d@4\.0\.0\/(.*)$/))) return file(r, path.join(NM, 'manifold-3d', m[1]));
      if ((m = q.match(/npm\/rhino3dm@8\.35\.0\/(.*)$/))) return file(r, path.join(NM, 'rhino3dm', m[1]));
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
        const q = new URL(u).searchParams, ids = (q.get('ids') || '').split('|'), claimsOn = /claims/.test(q.get('props') || ''), cl = (p, v) => ({ [p]: [{ rank: 'normal', mainsnak: { datavalue: { value: v } } }] }), lab = t => ({ en: { value: t } });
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
      const out = { share: M.outlineCover && M.outlineCover.share, gap: M.outlineCover && M.outlineCover.gap.length, note: [...note().querySelectorAll('b,p,.link')].map(e => e.textContent).join(' '), hidden: note().hidden, row: row ? row.textContent : '', pill: row ? row.querySelector('.dq-pill').className : '', enabled: !g.disabled, attr: gj.attribution, dxf: TM.exportScene().note, step: document.getElementById('p-ghsls').textContent };
      g.checked = true; g.dispatchEvent(new Event('change', { bubbles: true })); const painted = TM.paint(512).getContext('2d').getImageData(0, 0, 512, 512).data; let orange = 0; for (let i = 0; i < painted.length; i += 4) if (painted[i] > 180 && painted[i + 1] < 140 && painted[i + 2] < 100) orange++;
      out.orange = orange; g.checked = false; g.dispatchEvent(new Event('change', { bubbles: true })); return out; });
    ok(cover.share > 0 && cover.share < 0.5 && cover.gap > 100 && /^\s*Some buildings are missing here\.\s+Only about \d+ % of the built-up area has building outlines in (OpenStreetMap|Overture|OpenStreetMap and Overture)\.\s/.test(cover.note) && /Show where/.test(cover.note),
      `Site Model coverage check: ${Math.round(100 * cover.share)} % of the built-up land has an outline, a note says so ("${cover.note.split('\n')[0]}"), ${cover.gap} gap cells`);
    ok(/About \d+ % of the built-up area has a building outline/.test(cover.row) && /partial|estimate/.test(cover.pill) && cover.enabled && cover.orange > 500 && /incomplete here/.test(cover.attr) && /incomplete here/.test(cover.dxf) && /m² of building/.test(cover.step),
      `Site Model coverage check: the report row says it (${cover.pill.replace('dq-pill ', '')}), the gap layer paints ${cover.orange} px, the .geojson and the 3D file notes carry a clause`);
    // On a phone the button of the note turns the colour on and off, and closing the note turns it off.
    {
      const size = p.viewportSize(); await p.setViewportSize({ width: 375, height: 800 }); await p.waitForTimeout(300);
      const see = () => p.evaluate(() => { const b = document.querySelector('#dataNote [data-gap="show"]'), d = TM.paint(512).getContext('2d').getImageData(0, 0, 512, 512).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 140 && d[i + 2] < 100) n++;
        return { label: b ? b.textContent : '', on: document.getElementById('sGap').checked, orange: n > 500, links: document.querySelectorAll('#dataNote a').length, fits: [...document.querySelectorAll('#dataNote [data-gap]')].every(e => e.getBoundingClientRect().right <= innerWidth), text: document.getElementById('dataNote').textContent }; });
      const s = [await see()]; for (let i = 0; i < 3; i++) { await p.click('#dataNote [data-gap="show"]'); s.push(await see()); }
      await p.click('#dataNote [data-gap="dismiss"]'); s.push(await see());
      ok(s.map(x => `${x.label} ${x.on} ${x.orange}`).join('|') === 'Show where false false|Hide true true|Show where false false|Hide true true| false false' && s.every(x => x.fits) && s[0].links === 0 && /you can add them from a file/.test(s[0].text) && !/missing here/.test(s[4].text),
        `Site Model, missing buildings on a phone: the button shows and hides the colour, closing the note hides it, both buttons are on the screen, no link to an editor ${JSON.stringify(s.map(x => [x.label, x.on, x.orange]))}`);
      await p.setViewportSize(size); await p.waitForTimeout(300);
    }
    ok(tm && tm.buildings > 20 && tm.roads > 0, `Site Model: buildings and roads from OSM (${tm && tm.buildings} buildings, ${tm && tm.roads} roads)`);
    const extra = await p.evaluate(() => { const M = TM.M; return { places: M.places.map(p => p.name), bathy: M.bathy, min: M.T.min, minNatural: M.T0.min, gj: JSON.parse(TM.geoJson()).features.filter(f => f.properties.layer === 'place').length, svg: /id="Labels"[^>]*>.*Test Camii/.test(TM.planSvg()), landmarks: M.landmarks, stats: document.getElementById('stats').innerText.replace(/\s+/g, ' ') }; });
    ok(extra.landmarks.some(l => l.name === 'Test Camii' && l.h === 42 && l.why === 'wikidata') && /Landmarks with their own height/.test(extra.stats) && /The wind comes mostly from there/.test(extra.stats), `Site Model: a listed building takes its Wikidata height (42 m) and the site report sums up the new analyses ${JSON.stringify(extra.landmarks)}`);
    const lm = await p.evaluate(() => { const M = TM.M, g = JSON.parse(TM.geoJson()).features; return { minaret: M.buildings.filter(b => b.spire === 'minaret').length, monument: M.buildings.filter(b => b.spire === 'monument').map(b => b.height), station: M.buildings.some(b => b.tags && b.tags.name === 'Deep Station'), metro: M.lay.metro.length, gjMetro: g.filter(f => f.properties.layer === 'metro').length, rails: M.lay.rails.length }; });
    ok(lm.minaret >= 1 && lm.monument[0] === 22 && !lm.station, `Site Model: landmarks by rule (minaret node, 22 m monument, underground station left out): ${JSON.stringify(lm)}`);
    await p.evaluate(() => { const e = document.getElementById('sMetro'); e.checked = true; e.dispatchEvent(new Event('change')); }); await p.waitForTimeout(300);
    ok(lm.metro >= 1 && lm.gjMetro === lm.metro, 'Site Model: the metro tunnel is its own layer, in the .geojson, drawn when switched on');
    ok(extra.places.includes('Test Camii') && extra.places.includes('Test Kulesi') && !extra.places.includes('Test Oteli') && extra.gj === extra.places.length && extra.svg, `Site Model: Wikidata listed and historic buildings become labels (not the hotel), in GeoJSON and the plan ${JSON.stringify(extra.places)}`);
    // Layout once the model is there, at 1280 px: one panel beside the view, the bar and the cube clear of it and of each
    // other. The handle closes the panel and opens it, its edge sets the width. In Place a changed setting turns "Back to
    // the model" into "Build again", changed back it is quiet again; the panel reads in the dark theme.
    await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(400);
    const lay = () => p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), pn = r('#panel'), bar = r('#bar'), cube = r('#cube'), b = document.getElementById('build');
      return { panel: Math.round(pn.width), jobs: [...document.querySelectorAll('#jobs [data-job]')].map(e => e.textContent.trim()).join(), on: document.querySelector('#jobs .on').dataset.job, bar: bar.width > 300 && bar.left >= pn.right && bar.right <= innerWidth && bar.bottom <= innerHeight, cube: cube.width > 60 && cube.left >= pn.right && (cube.bottom <= bar.top || cube.left >= bar.right),
        label: document.getElementById('buildLabel').textContent, quiet: !b.classList.contains('pri'), dirty: b.classList.contains('dirty'), bg: getComputedStyle(document.querySelector('#panel')).backgroundColor, map: !document.getElementById('map').hidden }; });
    const l0 = await lay(); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/panel-light.png' });
    await p.click('#shut'); await p.waitForTimeout(300); const l1 = await lay(); await p.click('#shut'); await p.waitForTimeout(300);
    const eg = await (await p.$('#edge')).boundingBox(); await p.mouse.move(eg.x + eg.width / 2, 200); await p.mouse.down(); await p.mouse.move(eg.x + eg.width / 2 + 60, 200, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200); const lw = await lay();
    await p.click('#jobs [data-job="place"]'); await p.waitForTimeout(300); const lp = await lay();
    await p.evaluate(() => document.getElementById('dTrees').click()); await p.waitForTimeout(50); const l2 = await lay();
    await p.evaluate(() => { document.getElementById('dTrees').click(); ATools.setTheme('dark', false); }); await p.waitForTimeout(50); const l3 = await lay();
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/panel-dark.png' });
    await p.evaluate(() => ATools.setTheme('light', false)); await p.click('#build'); await p.waitForTimeout(300); const l4 = await lay();
    ok(l0.on === 'explore' && l0.jobs === 'Place,View,Report,Export' && l0.panel > 300 && l0.bar && l0.cube && l1.panel < 5 && l1.bar && Math.abs(lw.panel - l0.panel - 60) < 6 && lp.on === 'place' && lp.map && lp.label === 'Back to the model' && lp.quiet && !lp.dirty && l2.dirty && l2.label === 'Build again' && !l2.quiet && !l3.dirty && l3.quiet && l3.bg !== l0.bg && l4.on === 'explore' && !l4.map && !p.errs.length,
      `Site Model layout at 1280 px: the panel (${l0.panel} px, closed ${l1.panel}, pulled wider ${lw.panel}) leaves the bar and the cube clear (${l0.bar}, ${l0.cube}); in Place the button says "${lp.label}", after a changed setting "${l2.label}", changed back it is quiet (${l3.quiet}) and goes back to ${l4.on}; dark panel ${l3.bg} ${JSON.stringify([l0, l1, lw, lp, l2, l3, l4].map(x => [x.on, x.panel, x.bar, x.cube, x.label, x.quiet, x.dirty, x.map].join(' ')))} ${p.errs.join(' ')}`);
    // On a phone and a tablet the four steps are at the foot, the panel under the view; every step and the download can be tapped.
    const reach = [];
    for (const [width, height] of [[390, 844], [768, 1024]]) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(400);
      reach.push(await p.evaluate(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), on = s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && e.contains(h); };
        const out = []; for (const j of ['place', 'report', 'export', 'explore']) { if (!on(`#jobs [data-job=${j}]`)) out.push(j); document.querySelector(`#jobs [data-job=${j}]`).click(); await wait(150); if (document.querySelector(`[data-page=${j}]`).hidden) out.push('page ' + j); }
        document.querySelector('#jobs [data-job=export]').click(); document.querySelector('[data-prog=rhino]').click(); await wait(150); if (!on('#dlGo') || !/\.3dm/.test(document.getElementById('dlGo').textContent)) out.push('.3dm');
        const a = document.getElementById('bar').getBoundingClientRect(), pn = document.getElementById('panel').getBoundingClientRect(); if (a.bottom > pn.top + 0.5) out.push('overlap'); if (document.documentElement.scrollWidth > innerWidth) out.push('wide');
        document.querySelector('[data-do=progs]').click(); document.querySelector('#jobs [data-job=explore]').click(); return out; }));
    }
    ok(reach.every(r => !r.length), `Site Model at 390 and 768 px: the panel is clear of the view bar, the four steps and the .3dm button can be tapped ${JSON.stringify(reach)}`);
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
    // The laser page shows the plates by itself, and leaving it takes them away.
    const tabOff = await p.evaluate(() => { const e = document.getElementById('lExplode'); e.checked = false; e.dispatchEvent(new Event('change')); const gone = !TM.parts.plates; document.querySelector('#jobs [data-job=export]').click(); document.querySelector('[data-prog=laser]').click(); const on = !!TM.parts.plates && e.checked; document.querySelector('#jobs [data-job=explore]').click(); TM.setProg(null); return gone && on && !TM.parts.plates && !e.checked && TM.parts.ground.visible; });
    ok(exploded && tabOff && await p.evaluate(() => TM.parts.ground.visible && !TM.parts.plates), 'Site Model: the exploded plate preview shows and hides, comes with the laser page and goes when it is left');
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
        return { own: all.filter(o).length, map: all.filter(b => !o(b)).length, from: TM.M.from, ownH: all.filter(o).map(b => Math.round(b.height)), note: document.getElementById('ownNote').textContent }; });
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
          quiet: [...document.querySelectorAll('#dataNote .quiet')].map(e => e.parentElement.textContent), dqQuiet: document.querySelectorAll('#dq .dq-row .quiet').length }; });
      ok(a.own === 10 && a.from.ownBuildings === 10 && a.map < before.map && a.ownH.includes(33) && a.ownH.some(v => v === 14 || v === 15) && /10 building outlines/.test(a.note) && /lie inside the area/.test(a.note) && /WGS 84/.test(a.note),
        `Site Model, your building outlines: 10 outlines from a GeoJSON file are in the model (heights ${[...new Set(a.ownH)].join(', ')} m), ${before.map - a.map} map buildings under them left out, the note says "${a.note.slice(0, 70)}…"`);
      ok(ui.gj === 10 && /your file/.test(ui.attr) && /from your file/.test(ui.row) && ui.proj === 10 && /your file/.test(ui.dxf), 'Site Model, your building outlines: marked in the GeoJSON, its credit, the report row, the 3D file note and saved in the project file');
      ok(ui.quiet.length >= 1 && ui.quiet.every(t => /could not be loaded.*Retry$/.test(t.trim())) && ui.dqQuiet >= 1, `Site Model: a source that did not answer says what is missing in a plain sentence with a quiet Retry beside it ("${(ui.quiet[0] || '').trim().slice(0, 90)}")`);
      await p.evaluate(() => { const e = document.getElementById('ownOnly'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
      await p.waitForFunction(() => TM.M.from.ownDropped > 0 && TM.M.buildings.filter(b => !b.wall && !b.bridge && !b.spire && !(b.tags && b.tags['atools:source'] === 'own file')).length === 0, null, { timeout: 120000 }).catch(e => p.errs.push('own only: ' + e.message)); await wait();
      const only = await stat();
      ok(only.own === 10 && only.map === 0, `Site Model, your building outlines: "Use only my file" leaves out every map building (${only.map} left, ${only.own} of yours)`);
      await p.evaluate(() => TM.clearOwn());
      await p.waitForFunction(() => !(TM.M.from && TM.M.from.ownBuildings), null, { timeout: 120000 }).catch(e => p.errs.push('own clear: ' + e.message)); await wait();
      const back = await stat();
      ok(back.own === 0 && back.map === before.map, `Site Model, your building outlines: removing the outlines brings the map buildings back (${back.map} of ${before.map})`);
    }
    // OpenStreetMap answers after a stand-in build and the answer is "no": the data stays on offer in the note and in the Report tab.
    {
      const late = await p.evaluate(async () => {
        const out = {}, note = () => document.querySelector('#dataNote [data-late="use"]'), rep = () => document.querySelector('#dq [data-late="use"]'), d = () => document.getElementById('osmAsk'), frame = () => new Promise(r => setTimeout(r, 50));
        const M0 = TM.M; out.none = !note() && !rep();
        TM.askLate(); out.says = /use the new data later/.test(d().textContent); d().dispatchEvent(new Event('cancel', { cancelable: true })); await frame();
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
    ok(again === sizes['3dm'], `Site Model: a second .3dm export matches the first (${again} bytes)`);
    ok(Object.values(sizes).every(v => v > 500), `Site Model: every download is made (${Object.entries(sizes).map(([k, v]) => k + ' ' + (v / 1e3).toFixed(0) + ' kB').join(', ')}) ${p.errs.join(' ')}`);
    return { ctx, p, satlasHits: () => satlasHits };   // the next two parts go on with this page
  }
};
