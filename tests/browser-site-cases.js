// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, own builds: heights by hand, tree heights, the Netherlands, trees off sports grounds,
// banks of an old fort. The list of parts is in browser.js.
const { EARCUT, F, fs, json, kx0, lat0, LEAF, LL, lng0, ok, page, path, place } = require('./browser-shared.js');

module.exports = async browser => {
  // 6b. Site Model: building heights by hand. A click selects a building; 30 m typed, another dragged by its arrow;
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
      if ((m = q.match(/npm\/manifold-3d@4\.0\.0\/(.*)$/))) return file(r, path.join(NM, 'manifold-3d', m[1]));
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
    const pick = skip => p.evaluate(async skip => {
      const { hitOn } = await import('./app/view.js');   // the face under the pointer: a higher building may stand in the same place
      const M = TM.M, cv = document.querySelector('#stage canvas').getBoundingClientRect(), rc = { left: innerWidth }, vx = +document.getElementById('vx').value, V = TM.camera.position.constructor;
      const list = M.buildings.filter(b => TM.editable(b) && !skip.includes(b.gid)).sort((a, b) => Math.abs(ATTerrain.signedArea(b.outer)) - Math.abs(ATTerrain.signedArea(a.outer)));
      for (const b of list) {
        const c = ATTerrain.interiorPoint(b.outer) || b.outer[0], s = new V(c[0], c[1], (b.z0 - M.zRef) * vx + (b.z1 - b.z0)).project(TM.camera);
        const x = cv.left + (s.x + 1) / 2 * cv.width, y = cv.top + (1 - s.y) / 2 * cv.height;
        if (x < cv.left + 300 || x > rc.left - 300 || y < cv.top + 140 || y > cv.bottom - 160) continue;
        const h = hitOn({ clientX: x, clientY: y }); if (h && h.b && h.b.gid === b.gid && document.elementFromPoint(x, y) === document.querySelector('#stage canvas')) return { x, y };
      }
      return null;
    }, skip);
    // Laser, some buildings 3D printed: Choose the buildings, a click puts one in (a blue outline, the count), the
    // .stl holds it, the building sheets leave it out, the project keeps it; Esc ends picking (then back to plain laser-cut layers).
    await p.evaluate(() => { const s = document.getElementById('lMake'); s.value = 'mixed'; s.dispatchEvent(new Event('change')); document.getElementById('lPick').click(); });
    const pc = await pick([]); if (pc) { await p.mouse.click(pc.x, pc.y); await p.waitForTimeout(400); }
    const note = await p.evaluate(() => document.getElementById('msg').textContent);   // read at once: it goes by itself before the files are made
    const pk = await p.evaluate(async () => {
      const B = TM.blockSheets(), stl = TM.printBeds().files[0].data, F = await TM.laserFiles('svg');
      return { pr: TM.print.length, n: document.getElementById('lPickN').textContent, outline: TM.pickLayer.children.length, sel: !!TM.SEL, hint: null,
        pieces: B.sheets.reduce((a, s) => a + s.items.length, 0), want: B.blocks.filter(x => !x.print).reduce((a, x) => a + x.layers, 0), printed: new Set(B.blocks.filter(x => x.print).map(x => x.b.gid)).size,
        stl: stl.byteLength || stl.length, files: F.length, proj: (JSON.parse(TM.projectJson()).print || []).length, stlBtn: !document.querySelector('[data-x="bstl"]').hidden };
    });
    pk.hint = note;
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const after = await p.evaluate(() => ({ btn: document.getElementById('lPick').textContent, hint: document.getElementById('msg').textContent }));
    ok(pc && pk.pr === 1 && /^1 to print/.test(pk.n) && pk.outline === 1 && !pk.sel && /3D print/.test(pk.hint) && pk.pieces === pk.want && pk.printed === 1 && pk.stl > 84 && pk.files === 1 && pk.proj === 1 && pk.stlBtn && /^Choose/.test(after.btn) && !/3D print/.test(after.hint) && !errs.length,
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
    ok(A0 && A0.field && A0.arrow && A1.h === 30 && Math.abs(A1.z - 30) < 1e-6 && /You changed this height\. It was [\d.]+ m\./.test(A1.info) && B0 && B0.gid !== A0.gid && B1 && B1.h > B0.h + 2 && !errs.length,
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
    ok(files.gj.length === 2 && files.gj.includes(30) && files.gj.includes(+hb.toFixed(1)) && /30 m</.test(files.svg) && files.svg.includes(`>${+hb.toFixed(1)} m<`) && files.mesh.length >= 2 && files.ext.includes(30.3) && edObj.length === files.mesh.length && edObj.some(([n]) => /_30_m_/.test(n)) && edObj.every(([n, h]) => Math.abs(h - (/_30_m_/.test(n) ? 30 : hb) - 0.3) < 0.06) && /[1-9]\d*\s*Buildings with a height you changed/.test(files.stats) && files.stl,
      `Site Model heights: the edits reach the GeoJSON (${files.gj.join(', ')} m, edited: true), the OBJ (${edObj.map(e => e.join(' ')).join('; ')}), the NURBS .3dm (${files.ext.join(', ')}), the plan SVG, the 3D print and the site report`);
    // Project file and shared link: both carry the edits; reset all and undo; the project opened again brings them back.
    // Saved from Place, where Save or open a project is.
    const [pdl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => document.getElementById('projSave').click())]);
    const proj = fs.readFileSync(await pdl.path(), 'utf8'), pj = JSON.parse(proj);
    await p.evaluate(() => { document.querySelector('[data-do=share]').click(); document.querySelector('[data-do=link]').click(); }); await p.waitForTimeout(300);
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
      if ((m = q.match(/npm\/manifold-3d@4\.0\.0\/(.*)$/))) return file(r, path.join(NM, 'manifold-3d', m[1]));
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
      return { src: T.src, ground: T.ground, rise: e - w, step: document.getElementById('p-dem').textContent, rep: document.getElementById('sources').textContent, sum: document.getElementById('gAdvS').textContent, link: TM.linkHash() }; });
    ok(bg.ground === 'bare' && bg.src === 'GEM-15 DTM · bare ground (15 m)' && gemHits > 0 && Math.abs(bg.rise - 0.05 * 400 / (kx0 / 7200)) < 0.1 && /GEM-15 DTM · bare ground · 201×201/.test(bg.step) && /Elevation: GEM-15 DTM · bare ground \(15 m\)/.test(bg.rep) && /bare ground/.test(bg.sum) && /(^|&)ground=bare(&|$)/.test(bg.link),
      `Site Model: Ground › Bare ground builds on GEM-15 (made up, ${gemHits} range requests), named in the build progress and the report, in the line of the advanced settings and the link ${JSON.stringify(bg)}`);
    const ch = await p.evaluate(async () => {
      const M = TM.M, s = document.getElementById('mapOn'); s.value = 'chm'; s.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 300));
      const west = M.trees.filter(t => t.x < -20), east = M.trees.filter(t => t.x > 20 && t.src !== 'osm');
      return { chm: !!M.chm, via: M.chm && M.chm.via, note: M.chmNote, west: west.length, westH: west.length ? west.reduce((a, t) => a + t.h, 0) / west.length : 0, east: east.length, legend: document.getElementById('legend').querySelectorAll('i').length, gj: JSON.parse(TM.geoJson()).features.some(f => f.properties.layer === 'tree' && f.properties.height_measured) };
    });
    ok(shown === 'https://chm.test' && ch.chm && chmHits > 0 && !mirrorHits && ch.via === 'proxy' && ch.west > 50 && Math.abs(ch.westH - 15) < 0.01 && ch.east === 0 && ch.legend >= 5 && ch.gj, `Site Model: with a tree height proxy, trees take the measured 15 m canopy and none stand on the bare half (${JSON.stringify(ch)})`);
    // The report says "hardly any trees" by the measured share alone, not by how many places lost their tree.
    const few = await p.evaluate(async () => {
      const { dataQuality } = await import('/tools/terrain-model/app/report.js'), M = TM.M, keep = [M.chm.tall, M.chmNote.removed, M.trees];
      const row = (tall, removed, trees = keep[2]) => { M.chm.tall = tall; M.chmNote.removed = removed; M.trees = trees; dataQuality(); return ([...document.querySelectorAll('#dq .dq-row')].find(r => /^Trees/.test(r.textContent)) || { textContent: '' }).textContent; };
      const many = 3 * M.trees.length + 1, out = { share: keep[0], scrub: row(0.16, many), edge: row(0.01, many), bare: row(0.0004, many), kept: row(0.0004, 5), one: row(0.0004, 1), none: row(0, 0, []) };
      [M.chm.tall, M.chmNote.removed, M.trees] = keep; dataQuality(); return out; });
    ok(few.share > 0.3 && few.share < 0.7 && /OpenStreetMap/.test(few.scrub) && ![few.scrub, few.edge].some(t => /hardly any/.test(t)) && [few.bare, few.kept].every(t => /hardly any trees of 2 m or more here, so [\d,]+ places that look .* are left/.test(t)) && /so one place that looks .* is left without a tree\. It is/.test(few.one) && /hardly any trees of 2 m or more here\.$/.test(few.none),
      `Site Model: the report says "hardly any trees" only where under 1 % of the area is measured at 2 m or more, however many places lost their tree ${JSON.stringify(few)}`);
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
        if (s.get('offset') === '0') return r.fulfill({ status: 400, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });   // as the server does since December 2026
        const page = off ? { ...bagPage({ cx: 0, cy: 0, houses: [] }), numberMatched: 6 } : bagPage({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, houses: [{ id: '1', ox: 0, oy: 0, w: 12, d: 8, e: 6, r: 3 }, { id: '2', ox: 40, oy: -30, w: 8, d: 10, e: 9, r: 4 }, { id: '3', ox: 122, oy: 0, w: 10, d: 8, e: 5, r: 2 }] });
        return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(page) });
      }
      if ((m = q.match(/npm\/three@0\.170\.0\/(.*)$/))) return file(r, path.join(NM, 'three', m[1]));
      if ((m = q.match(/npm\/clipper-lib@6\.4\.2\/(.*)$/))) return file(r, path.join(NM, 'clipper-lib', m[1]));
      if ((m = q.match(/npm\/manifold-3d@4\.0\.0\/(.*)$/))) return file(r, path.join(NM, 'manifold-3d', m[1]));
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
      const out = { row: !row.hidden && row.textContent, lod2: M.lod2, shapes: M.buildings.filter(b => b.lod2).length, edge: M.buildings.filter(b => b.bag && !b.lod2).map(b => b.gid).join(), cut: (b => !!b && !!b.lod2 && ATFabric.closedSolid(b.lod2.tris) && b.lod2.tris.every(t => t.every(q => q[0] <= M.half + 1e-4)) && b.outer.some(q => Math.abs(q[0] - M.half) < 1e-4))(M.buildings.find(b => b.gid === 'nl3')), meshes: ms.length, rise: +(hi - b1.z0).toFixed(2), zm: +(b1.zm - b1.z0).toFixed(2), foot: +(lo - b1.z0).toFixed(2),
        gj: gj.features.filter(f => f.properties.bag_id).map(f => f.properties.roof_shape + ':' + f.properties.height_source).join(), attr: /3DBAG/.test(gj.attribution), rep: /Buildings with their roof shape from 3DBAG/.test(document.getElementById('stats').textContent), info: TM.infoAt({ x: 0, y: 0, z: 0 }).replace(/<[^>]+>/g, ' ') };
      TM.setHeight(b1, 18); const m2 = TM.exportScene().meshes.find(m => /\(edited\) · roof 3DBAG/.test(m.name)); out.edited = m2 ? +(zr(m2)[1] - b1.z0).toFixed(2) : null;
      return out;
    });
    ok(ui0.lod && ui0.tk && bagAsked > 0 && /3 buildings/.test(bag.row) && bag.lod2 && bag.lod2.n === 3 && bag.lod2.all === 3 && bag.shapes === 3 && bag.edge === '' && bag.cut && bag.meshes === 3 && Math.abs(bag.rise - bag.zm - 9) < 0.05 && Math.abs(bag.foot + 0.3) < 0.05 && bag.edited === 18
      && bag.gj === 'true:3dbag,true:3dbag,true:3dbag' && bag.attr && bag.rep && /roof shape come from 3DBAG/.test(bag.info) && !p.errs.length,
      `Site Model in the Netherlands: the 3DBAG switch shows (no TKGM), three houses keep their roof shapes, the one crossing the edge up to the edge, 9 m to the ridge in the 3D file, an edited height stretches the roof to 18 m; GeoJSON, credit, report and the building info say 3DBAG ${JSON.stringify(bag)} ${p.errs.slice(0, 2).join(' ')}`);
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

  // Banks of an old fort that the elevation data does not show: they are in the model and the section, the slope map keeps
  // the measured ground, and the report says that the shape is estimated.
  {
    const { ctx, errs, open, built } = await place(browser), osm = F.osm(), g = pts => pts.map(LL);
    osm.elements.push({ type: 'way', id: 9901, tags: { historic: 'fort' }, geometry: g([[-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200]]) }, { type: 'way', id: 9902, tags: { man_made: 'embankment' }, geometry: g([[-150, 20], [150, 20]]) });
    await ctx.route(/overpass|interpreter/, r => json(r, osm)); const p = await open();
    await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await p.waitForTimeout(200); await built(p);
    const r = await p.evaluate(() => { const M = TM.M, most = G => { let d = 0; for (let i = 0; i < G.z.length; i++) d = Math.max(d, Math.abs(G.z[i] - M.T0.z[i])); return d; }, row = [...document.querySelectorAll('#dq .dq-row')].find(e => /Shaped ground/.test(e.textContent)); return { works: M.works, model: most(M.T) > 1, drawn: most(M.Tx) > 1, row: row ? row.textContent : '', all: document.getElementById('dq').textContent, note: TM.exportScene().note }; });
    ok(r.works.scarps === 1 && r.model && r.drawn && /Estimate/.test(r.row) && /keep the measured ground/.test(r.row) && !/drawings[^.]*keep the measured/.test(r.all) && /shaped from the map/.test(r.note) && !errs.length, `Site Model, an old fort: its bank is shaped into the ground, the report says it is estimated ("${r.row}") ${errs.slice(0, 2).join(' ')}`);
    await ctx.close();
  }
};
