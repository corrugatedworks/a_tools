// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the first load (which place the map shows, the grey name in the search box), landmarks and
// thin buildings on the laser page, a round area and its print frame, and sending a file with another app. The list is in browser.js.
const { fs, LL, box, F, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  // 12a. The first visit shows one of the places, the same one when the page is opened again, and builds nothing; the place seen last and a
  // shared link come before it; the search box shows the name in grey until something is typed.
  {
    const { ctx, errs, open } = await place(browser); await ctx.addInitScript(() => { const k = 'atools.site', was = sessionStorage.was; if (was) localStorage.setItem(k, was); else localStorage.removeItem(k); addEventListener('pagehide', () => { sessionStorage.was = localStorage.getItem(k) || ''; }); });   // place() writes a site on every load
    // Opened again at its plain address: after a click the address becomes a link, and a link builds the model.
    const p = await open(), reopen = () => p.goto('https://atools.test/tools/terrain-model/index.html'), at = () => p.evaluate(() => ({ name: document.getElementById('placeName').textContent, hint: document.getElementById('q').placeholder, co: document.getElementById('where').dataset.copy, model: !!TM.M, saved: localStorage.getItem('atools.site') })), a = await at();
    // The window: photograph with its credit, text with its source, another place, closed with Esc; it does not come back.
    const win = () => p.evaluate(async () => { const d = document.getElementById('dlg'), i = d.querySelector('.first img'); if (!d.open || !i) return null; await i.decode().catch(() => {}); return { title: d.querySelector('h2').textContent, pic: i.naturalWidth, asked: performance.getEntriesByType('resource').filter(e => /\/places\/.*\.jpg/.test(e.name)).length, links: [...d.querySelectorAll('a')].map(l => l.href), name: document.getElementById('placeName').textContent }; });
    const w1 = await win(); await p.click('#fNext'); const w2 = await win(), b2 = await at(); await p.keyboard.press('Escape'); const shut = await win();
    await reopen(); await p.waitForFunction(() => window.TM); const b = await at();
    const all = await p.evaluate(async () => { const { PLACES } = await import(new URL('app/places.js', location.href).href); return PLACES.map(q => q.name); });
    await p.fill('#q', 'M'); const typing = await at(); await p.fill('#q', ''); const empty = await at(); await p.fill('#q', '48.6361, -1.5115'); await p.click('#go'); await p.waitForTimeout(300); await reopen(); await p.waitForFunction(() => window.TM); const back = await at();
    ok(all.length === 19 && all.includes(a.name) && a.hint === a.name && !a.model && !a.saved && b.name === b2.name && b.co === b2.co && b2.name !== a.name && /Search a place or paste lat, lng/.test(empty.hint) && /Search a place/.test(typing.hint) && back.co === '48.63610, -1.51150' && !errs.length,
      `Site Model, first visit: ${a.name}, one of ${all.length} places; another one (${b2.name}) stays when the page is opened again and no model is built; "${empty.hint}" after typing; the place chosen last comes back (${back.co}) ${errs.join(' ')}`);
    // The address of a place without a model keeps the place, the size and the settings over a reload and builds nothing.
    {
      await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); }); await p.click('#pick', { position: { x: 700, y: 300 } }); await p.waitForTimeout(700);
      const see = () => p.evaluate(() => ({ co: document.getElementById('where').dataset.copy, size: document.querySelector('#size .on').dataset.v, detail: document.querySelector('#detail .on').dataset.v, model: !!TM.M, busy: document.getElementById('build').disabled || !document.getElementById('progress').hidden, job: TM.job_, hash: location.hash })), c = await see();
      await p.reload(); await p.waitForFunction(() => window.TM); await p.waitForTimeout(1500); const d = await see(); await p.reload(); await p.waitForFunction(() => window.TM); await p.waitForTimeout(1500); const e = await see();
      ok(c.co !== back.co && /wait=1/.test(c.hash) && [d, e].every(x => x.co === c.co && x.size === '500' && x.detail === '201' && !x.model && !x.busy && x.job === 'place' && x.hash === c.hash) && !errs.length, `Site Model: a place clicked on the map is still there after two reloads, and no model is built ${JSON.stringify(e)} ${errs.join(' ')}`);
      await p.evaluate(() => { document.querySelector('#build').click(); }); await p.waitForFunction(() => TM.M && !document.getElementById('build').disabled, null, { timeout: 120000 }); const t0 = Date.now(); await p.waitForFunction(() => !/wait=/.test(location.hash), null, { timeout: 10000 }).catch(() => {}); const f = { ...await see(), ms: Date.now() - t0 }; await p.reload(); await p.waitForFunction(() => window.TM && TM.M, null, { timeout: 120000 }).catch(() => {}); const g = await see();
      ok(f.model && !/wait=/.test(f.hash) && g.model && g.co === c.co, `Site Model: with a model the address is its share link, and opening it builds the model ${JSON.stringify([f, g])}`);
    }
    // Another place after a model: the page keeps the model, its name and its link for Share; the address and a reload take the new place.
    {
      const at2 = () => p.evaluate(() => ({ co: document.getElementById('where').dataset.copy, top: document.getElementById('topCo').dataset.copy, m: TM.M && [TM.M.site.lat, TM.M.site.lng].map(v => v.toFixed(5)).join(', '), hash: location.hash, busy: document.getElementById('build').disabled })), a0 = await at2();
      await p.evaluate(() => TM.job('place')); await p.waitForTimeout(500); await p.click('#pick', { position: { x: 760, y: 260 } }); await p.waitForTimeout(700); const a1 = await at2();
      const sent = await p.evaluate(async () => { let t = ''; navigator.clipboard.writeText = async v => { t = v; }; TM.job('explore'); document.querySelector('[data-do=share]').click(); await new Promise(r => setTimeout(r, 100)); document.querySelector('[data-do=link]').click(); await new Promise(r => setTimeout(r, 600)); return t; }), a2 = await at2();
      await p.reload(); await p.waitForFunction(() => window.TM); await p.waitForTimeout(1500); const a3 = await at2();
      ok(a1.co !== a0.co && a1.m === a0.co && /wait=1/.test(a1.hash) && !/cam=|pin=/.test(a1.hash) && a2.top === a0.co && !/wait=/.test(sent) && sent.includes('at=' + a0.co.replace(', ', '%2C')) && a3.co === a1.co && !a3.m && !a3.busy && !errs.length, `Site Model: a place chosen after a model is the one a reload shows, without building; the model keeps its own coordinates and Share its link ${JSON.stringify([a0, a1, a2.top, sent.slice(-90), a3])}`);
      // The address of a place opened over a model: the model goes.
      await p.evaluate(() => { document.querySelector('#build').click(); }); await p.waitForFunction(() => TM.M && !document.getElementById('build').disabled, null, { timeout: 120000 }); await p.waitForTimeout(700); await p.evaluate(() => { document.body.click(); });   // the address is about to be written
      await Promise.all([p.waitForEvent('load'), p.evaluate(() => { location.hash = '#at=48.64000,-1.52000&n=Elsewhere&size=500&detail=201&wait=1'; })]); await p.waitForFunction(() => window.TM); await p.waitForTimeout(1500); const a4 = await at2();
      ok(a4.co === '48.64000, -1.52000' && !a4.m && !a4.busy && /wait=1/.test(a4.hash) && !errs.length, `Site Model: the address of a place opened over a model shows that place alone ${JSON.stringify(a4)}`);
    }
    const again = await win(), full = w => w && w.pic === 640 && w.title === w.name && w.links.length >= 2 && w.links.some(l => /commons\.wikimedia\.org\/wiki\/File:/.test(l)) && w.links.every(l => /^https:/.test(l));
    ok(full(w1) && full(w2) && w1.asked === 1 && w2.asked === 2 && w1.title === a.name && w2.title !== w1.title && !shut && !again, `Site Model, the window of the first visit: "${w1 && w1.title}", then "${w2 && w2.title}", one picture loaded for each, closed with Esc and gone when the page is opened again`);
    // On a phone it fits the screen; the backdrop and the cross close it; Try this place builds; a shared link opens without it.
    for (const how of ['cross', 'outside', 'try', 'link']) {
      const { ctx: c2, open: o2, errs: e2 } = await place(browser); await c2.addInitScript(() => localStorage.removeItem('atools.site')); const q = await o2(how === 'link' ? '#at=40.99,29.028' : ''); await q.waitForFunction(() => window.TM); await q.setViewportSize({ width: 390, height: 844 }); const isOpen = () => q.evaluate(() => document.getElementById('dlg').open), was = await isOpen();
      const box = was && await q.evaluate(() => { const r = document.getElementById('dlg').getBoundingClientRect(), t = document.getElementById('fTry').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && t.bottom <= r.bottom && t.height >= 40; });
      if (how === 'cross') await q.click('#dlg .first [data-close]'); if (how === 'outside') await q.mouse.click(195, 8); if (how === 'try') await q.click('#fTry');
      const now = await isOpen(), builds = await q.evaluate(() => document.getElementById('build').disabled || !document.getElementById('progress').hidden || !!TM.M);
      ok(how === 'link' ? !was : was && box && !now && builds === (how === 'try') && !e2.length, `Site Model, first visit on a phone, ${how}: ${how === 'link' ? 'no window for a shared link' : `the window fits, closes, ${builds ? 'and the model is built' : 'nothing is built'}`} ${e2.join(' ')}`); await c2.close();
    }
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
  // the .dxf has a layer for each kind of landmark and a white one with their names. In the view they are coloured and
  // named; the Landmarks switch turns both off.
  {
    await page('laser'); await still(() => TM.parts.plates && (TM.M.laserNames || []).length); await p.waitForTimeout(400);
    const look = () => p.evaluate(async () => { await new Promise(r => setTimeout(r, 300)); const c = document.querySelector('canvas#names') || document.querySelector('#names canvas') || [...document.querySelectorAll('#stage canvas')].find(x => !x.classList.contains('gl')), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 0; return { ink: n, col: TM.parts.plates.children.filter(o => o.userData.plain).map(o => '#' + o.material.color.getHexString()), names: TM.M.laserNames.map(x => x.name), row: !document.getElementById('lMarkRow').hidden }; });
    const on = await look(); await p.click('#lMarks'); const off = await look(); await p.click('#lMarks');
    ok(on.row && ['Fatih Camii', 'Saint George', 'Test Castle'].every(n => on.names.includes(n)) && on.col.join() === '#d9532c' && off.col.join() === '#fbfaf7' && on.ink > 3000 && off.ink === 0, `Site Model laser: the landmarks are coloured and named in the view, and the Landmarks switch turns it off ${JSON.stringify([on, off])}`);
  }
  {
    await page('laser'); await p.waitForFunction(() => /plates/.test(document.getElementById('lInfo').innerText));
    const count = () => p.evaluate(() => { const l = TM.laserBlocks(); return { n: l.length, walls: l.filter(x => x.b.wall).length, h: l.filter(x => !x.b.wall).reduce((s, x) => s + x.b.z1 - x.b.z0, 0), said: document.getElementById('lInfo').innerText.replace(/\s+/g, ' ') }; }), a = await count();
    const has = await p.evaluate(() => !!document.querySelector('[data-thin="lThinB"]')); if (has) await p.evaluate(() => document.querySelector('[data-thin="lThinB"]').click()); const b = await count(); await p.evaluate(() => TM.undo()); const c = await count();
    ok(a.walls > 0 && has && b.n < a.n && c.n === a.n && Math.abs(c.h - a.h) < 1e-6 && !/castle walls are left out/i.test(a.said), `Site Model laser: ${a.walls} pieces of the walls are cut; thin buildings are left out (${a.n} to ${b.n} pieces) and Undo puts them back (${c.n}) "${a.said.slice(0, 260)}"`);
    const dx = await p.evaluate(async () => { const f = await TM.laserFiles('dxf'); return Promise.all(f.map(async x => [x.name, typeof x.data === 'string' ? x.data : await new Blob([x.data]).text()])); }), all = dx.filter(x => /\.dxf$/.test(x[0])).map(x => x[1]).join('\n'), on = [...new Set([...all.matchAll(/\n0\nPOLYLINE\n8\n([A-Z_]+)\n/g)].map(m => m[1]))].sort();
    ok(['CUT', 'CUT_CASTLE_WALLS', 'CUT_MOSQUES', 'CUT_CHURCHES', 'ANNOTATION_DO_NOT_CUT'].every(l => on.includes(l)) && /switch this layer off before cutting/.test(all), `Site Model laser .dxf: landmarks on layers of their own and a white layer with their names (${on.join(', ')})`);
  }
  // 12b2. Buildings to 3D print lie side by side on the bed, closed, each standing on it, and the plan beside the .stl carries
  // their numbers; the preview of the plates carries the number of every building and every plate, whether the buildings
  // share the plates' sheets or not. At several scales, sheets and thicknesses, as .dxf and .svg.
  {
    const r = await p.evaluate(async () => {
      const set = (id, v) => { const e = document.getElementById(id); if (e.value !== v) { if (e.options && ![...e.options].some(o => o.value === v)) e.add(new Option(v, v)); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }, was = ['lScale', 'lSheet', 'lThick', 'lBThick', 'lMake', 'lRim', 'lBld'].map(id => [id, document.getElementById(id).value]), out = [];
      const wall = TM.M.buildings.find(b => b.wall && !b.spire), mosque = TM.M.buildings.find(b => (b.tags || {}).name === 'Fatih Camii'), size = b => Math.abs(ATTerrain.signedArea(b.outer)), roofed = TM.M.buildings.filter(b => b.lod2 && !b.wall && !b.bridge && !b.model && b !== mosque && b.grp && b.grp.pieces.length === 1).sort((a, b) => size(b) - size(a))[0], picks = [wall, mosque, roofed]; picks.forEach(b => TM.togglePrint(b));
      for (const [scale, sheet, t, bt, make, rim, bld] of [['2000', '1000x700', '2', '2', 'mixed', '', 'score'], ['500', '1000x700', '3', '2', 'mixed', 'slim', 'hole'], ['250', '1000x700', '5', '5', 'mixed', 'standard', 'score'], ['1000', '700x500', '2', '3', 'print', 'broad', 'off']]) {
        const hol = document.getElementById('lHollow'); hol.checked = !!rim; hol.dispatchEvent(new Event('change', { bubbles: true })); if (rim) set('lRim', rim); set('lBld', bld);
        set('lScale', scale); set('lSheet', sheet); set('lThick', t); set('lBThick', bt); set('lMake', make);
        const L = TM.laser(), pv = L.preview, mm = 1000 / scale, open = pv.lines.filter(l => !l.closed);
        const R = L.blocks.filter(x => !x.mute), at = q => [q[0] * mm + pv.w / 2, q[1] * mm + pv.h / 2];
        const bare = R.filter(x => { const X = x.ring.map(at), a = [0, 1].map(k => Math.min(...X.map(q => q[k]))), b = [0, 1].map(k => Math.max(...X.map(q => q[k]))); return !open.some(l => l.pts.every(q => q[0] > a[0] - 3 && q[0] < b[0] + 3 && q[1] > a[1] - 3 && q[1] < b[1] + 3)); }).length;
        const under = open.filter(l => l.pts.length === 2 && l.pts[0][1] === l.pts[1][1] && l.pts[0][0] < l.pts[1][0]).length;
        const D = await TM.laserFiles('dxf'), S = await TM.laserFiles('svg'), inDxf = (D[0].data.match(/\nPOLYLINE\n8\nPREVIEW\n/g) || []).length, inSvg = (S[0].data.match(/<g id="preview"[^]*?<\/g>/)[0].match(/<path/g) || []).length;
        await TM.shapesReady(); const B = TM.printBeds(); let bad = 0, up = 0, off = 0, n = 0;
        // A building with a roof has it in the print too: the faces of a plain block only look up, down and to the sides.
        const M0 = B.beds.flatMap(b => b.items).find(i => i.p.xs.some(x => x.b === roofed)), slopes = M0 ? M0.p.tris.filter(([a, c, d]) => { const u = a.map((v, k) => c[k] - v), w = a.map((v, k) => d[k] - v), N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...N) || 1, z = Math.abs(N[2] / l); return z > 0.1 && z < 0.99; }).length : 0;
        B.files.forEach((f, k) => { const v = new DataView(f.data), m = v.getUint32(80, true), E = new Map(); let low = Infinity; n += m;
          for (let i = 0; i < m; i++) { const q = [0, 1, 2].map(j => [0, 1, 2].map(c => v.getFloat32(84 + 50 * i + 12 + 12 * j + 4 * c, true))); q.forEach(c => { low = Math.min(low, c[2]); if (c[0] < 0 || c[1] < 0 || c[0] > B.beds[k].W || c[1] > B.beds[k].H) off++; }); const s = q.map(c => c.map(z => Math.round(z * 1000)).join()); if (new Set(s).size === 3) s.forEach((a, j) => { const b = s[(j + 1) % 3]; E.set(a + '|' + b, (E.get(a + '|' + b) || 0) + 1); }); }
          E.forEach((c, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== c) bad++; }); if (Math.abs(low) > 1e-4) up++; });
        // The foot: flat on one plate (but where the outlines of two buildings overlap and the other goes deeper), no board of the plates above in its way, and the roof as high above the ground as before.
        const G = TM.M.plates, A = l => l.reduce((a, g) => a + Math.abs(ATLaser.ringArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(ATLaser.ringArea(h)), 0), 0) * mm * mm, solid = L.blocks.filter(x => x.print), P = G.prints.map(s => ({ a: A(s.R), lack: A(ATLaser.without(G.prints.filter(o => o.plate < s.plate).reduce((l, o) => ATLaser.without(l, o.R), s.R), G.regions[s.plate])), up: G.regions.slice(s.plate + 1).reduce((a, g) => a + A(ATLaser.intersect(g, s.R)), 0) }));
        const foot = { n: P.length, bare: P.filter(s => s.lack > 0.15 * s.a).length, blocked: P.filter(s => s.up > 0.01).length, deep: Math.max(...solid.map(x => x.foot)), roof: solid.filter(x => !x.high && x.hMm > 1 && Math.abs((x.plate + 1) * t + x.cutMm - (Math.floor((x.z0 - G.base) / L.stepM + 1e-9) + 1) * t - x.hMm) > 0.01).length };
        out.push({ slopes, foot, scale, make, merged: !!L.merged, blocks: R.length, bare, plates: L.pieces, under, drawn: inDxf >= pv.lines.length && inSvg >= pv.lines.length, beds: B.beds.map(b => [b.W, b.H, b.items.length, b.over]), pieces: B.beds.reduce((a, b) => a + b.items.length, 0), toPrint: R.filter(x => x.print).length, nos: new Set(B.beds.flatMap(b => b.items.flatMap(i => i.p.xs.map(x => x.no)))).size, tris: n, bad, up, off });
      }
      const hol = document.getElementById('lHollow'); hol.checked = false; hol.dispatchEvent(new Event('change', { bubbles: true })); picks.forEach(b => TM.togglePrint(b)); was.forEach(([id, v]) => set(id, v)); return out;
    });
    ok(r.length === 4 && r.every(x => x.blocks > 5 && !x.bare && x.under >= x.plates && x.drawn && x.tris > 0 && !x.bad && !x.up && !x.off && x.pieces > 1 && x.foot.n === x.pieces && !x.foot.bare && !x.foot.blocked && x.foot.deep > 0 && !x.foot.roof && x.slopes > 1 && x.nos === x.toPrint && x.pieces <= x.toPrint && x.beds.every(b => !b[3] && b[0] <= 256)) && r[0].merged && !r[1].merged && r[0].beds.length === 1 && r[0].beds[0][0] <= 100,
      `Site Model laser: buildings to 3D print side by side on the bed, each with a flat foot in an opening of the plates, and the numbers of the buildings and the plates on the preview ${JSON.stringify(r)}`);
  }
  // 12c. A round area: the frame of the print is a ring around it, closed, with the texts bent along it.
  {
    const f = await p.evaluate(() => { TM.setProg('print'); const o = { ...TM.printOpts(), frame: true, letters: 'raised' }, r = TM.printParts(o.scale, o), e = new Map(), k = q => q.map(v => Math.round(v * 1e5)).join(); let bad = 0, far = 0, near = 1e9;
      const xs = r.frame.flat().map(q => q[0]), ys = r.frame.flat().map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2; r.frame.forEach(t => t.forEach(q => { const d = Math.hypot(q[0] - cx, q[1] - cy); far = Math.max(far, d); near = Math.min(near, d); }));
      r.frame.forEach(t => { for (let i = 0; i < 3; i++) { const a = k(t[i]), b = k(t[(i + 1) % 3]); if (a !== b) e.set(a + '>' + b, (e.get(a + '>' + b) || 0) + 1); } }); e.forEach((n, x) => { const [a, b] = x.split('>'); if ((e.get(b + '>' + a) || 0) !== n) bad++; });
      return { n: r.frame.length, bad, far, near, half: (Math.max(...xs) - Math.min(...xs)) / 2 }; });
    ok(f.n > 500 && !f.bad && Math.abs(f.far - f.half) < 0.2 && f.near > f.far * 0.7, `Site Model 3D print of a round area: the frame is a closed ring (${f.near.toFixed(1)} to ${f.far.toFixed(1)} mm from the middle, ${f.n} triangles)`);
  }
  // 12c2. Nothing of the print stands out over the side of the block: thin huts on the edge, which are made thicker, and trees
  // whose crowns would reach over it; a crumb of green is not made. The .3mf is one object. The other files stay inside too.
  {
    const e = await p.evaluate(async () => {
      await TM.joinReady(); const M = TM.M, L = M.lay, was = [M.buildings, M.groups, M.trees, L.cover, L.roads], h = M.half, sq = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
      const cut = TM.cut, R = cut ? Math.min(...cut.map((a, i) => { const b = cut[(i + 1) % cut.length]; return Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); })) : h, mm = 1000 / 20000;
      const hut = outer => ({ outer, holes: [], tags: { building: 'yes' }, z0: ATTerrain.at(M.T, ...outer[0]), z1: ATTerrain.at(M.T, ...outer[0]) + 12 });
      M.buildings = [hut(sq(R - 3, -20, 2.9, 40)), hut(sq(-R + 0.1, 40, 3, 3).map(q => (cut ? [q[0] + 12, q[1]] : q))), hut(sq(0, 0, 30, 30))]; M.groups = M.buildings.map((_, i) => [i]);
      M.trees = [{ x: R - 4, y: -60, r: 12, h: 15, kind: 'broad' }, { x: 60, y: 60, r: 12, h: 15, kind: 'broad' }];
      L.cover = [{ cls: 'park', outer: sq(-60, -60, 14, 14), holes: [] }, { cls: 'park', outer: sq(-150, -150, 60, 60), holes: [] }]; L.roads = [{ pts: [[R - 1, cut ? -8 : -R / 3], [R - 1, cut ? 8 : R / 3]], width: 12, kind: 'primary', car: true }];
      const over = q => (cut ? (ATTerrain.inside(q, cut) ? 0 : Math.min(...cut.map((a, i) => { const b = cut[(i + 1) % cut.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy); }))) : Math.max(Math.abs(q[0]), Math.abs(q[1])) - h);
      const most = l => l.reduce((m, q) => Math.max(m, over(q)), -Infinity), out = { round: !!cut };
      const o = { ...TM.printOpts(), scale: 20000, vx: 1, frame: false, trees: true }, size = [];
      for (const stl of [false, true]) { const pp = TM.printParts(20000, { ...o, stl }); size.push(...TM.printBodies(pp).filter(b => b.shells.length).map(b => [b.name, +(most(b.shells.flat(2).map(q => [q[0] / mm, q[1] / mm])) * mm).toFixed(3)]));
        if (!stl) { out.huts = pp.buildings.length; out.trees = [pp.trees.length > 0, pp.treesLeft]; out.widths = pp.buildings.map(b => +Math.min(...[0, 1].map(k => { const v = b.flat().map(q => q[k]); return Math.max(...v) - Math.min(...v); })).toFixed(2)); out.crumb = pp.green.flat().filter(q => q[0] / mm > -70 && q[0] / mm < -40).length; out.green = pp.green.length;
          const E = new Map(), k = q => q.map(v => Math.round(v * 1e4)).join(); let open = 0; for (const s of [pp.ground, pp.green, ...pp.buildings]) { E.clear(); s.forEach(t => t.forEach((a, i) => { const e = k(a) + '|' + k(t[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); })); E.forEach((n, e) => { const [a, b] = e.split('|'); if (a !== b && (E.get(b + '|' + a) || 0) !== n) open++; }); } out.open = open; } }
      out.over = size; const mod = new TextDecoder().decode((await ATGis.unzip(await TM.print3mf(20000, o))).find(f => /\.model$/.test(f.name)).data); out.items = (mod.match(/<item /g) || []).length; out.parts = (mod.match(/<component /g) || []).length;
      out.edges = +most(TM.exportScene().lines.filter(l => /^Roads/.test(l.layer)).flatMap(l => l.pts)).toFixed(3);
      [M.buildings, M.groups, M.trees, L.cover, L.roads] = was; return out;
    });
    ok(e.round === true && e.huts === 3 && e.widths.every(w => w >= 0.75) && e.over.length >= 6 && e.over.every(([, v]) => v < 0.1) && e.over.filter(([n]) => n !== 'Ground').every(([, v]) => v < 0.02) && e.trees[0] && e.trees[1] === 1 && e.green > 0 && !e.crumb && !e.open && e.items === 1 && e.parts >= 4 && e.edges < 0.01,
      `Site Model 3D print of a round area: nothing stands out over the edge, no crumbs of green, one object in the .3mf ${JSON.stringify(e)}`);
  }
  // 12d. This view as a picture and as a vector file; Send hands the file over where the browser lets it, and downloads it
  // with a note where it does not.
  {
    await page('plan'); const click = s => p.evaluate(s => document.querySelector(s).click(), s); await click('[data-for="pWhat"] [data-v="view"]'); await click('#isoRow button').catch(() => {}); await p.waitForTimeout(1200); await click('[data-for="pFile"] [data-v="svg"]');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), click('#dlGo')]), svg = fs.readFileSync(await d.path(), 'utf8'), bad = await p.evaluate(t => !!new DOMParser().parseFromString(t, 'image/svg+xml').querySelector('parsererror'), svg);
    ok(/isometric\.svg$/.test(d.suggestedFilename()) && !bad && (svg.match(/<path/g) || []).length > 20 && !/<image|NaN/.test(svg), `Site Model Drawings: the isometric view as a vector file (${d.suggestedFilename()}, ${Math.round(svg.length / 1024)} KB)`);
    await click('#dlSend'); const shared = await still(() => window.sent.length === 1); await p.evaluate(() => { window.late = 1; }); await click('#dlSend'); const again = await still(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Choose an app')); await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Choose an app'); if (b) b.click(); }); const second = await still(() => window.sent.length === 2);
    await page('print'); const [z] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), click('#dlSend')]), said = await still(() => /you have to attach it/.test(document.body.innerText)), sent = await p.evaluate(() => window.sent);
    ok(shared && again && second && /\.svg$/.test(sent[0][0]) && sent[0][1] > 1000 && /\.(3mf|stl)$/.test(z.suggestedFilename()) && said && sent.length === 2, `Site Model, Send: ${sent[0]} goes to another app, a late one asks for a click; ${z.suggestedFilename()} is downloaded and the note says to attach it`);
  }
  ok(!errs.length, `Site Model, first load, landmarks, round area and Send: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
  // 12z. A phone, upright with the bars of Safari and on its side: the map keeps half of the screen in Place, before and
  // after the build; search, size and Build model are seen without scrolling; the credit of the satellite picture is one
  // line with the whole of it behind the i, with the drawing on top too; its note goes by itself; the sheet is pulled up and goes down again.
  for (const [width, height] of [[393, 660], [393, 852], [734, 340]]) {
    const { ctx, errs, open, built, DEM } = await place(browser), p = await open(); await ctx.route(/s2cloudless-2025_3857\//, r => r.fulfill({ path: DEM, contentType: 'image/png' }));
    await ctx.route('https://tiles.openfreemap.org/**', r => r.request().url().endsWith('/planet') ? r.fulfill({ body: '{"tiles":["https://tiles.openfreemap.org/planet/x/{z}/{x}/{y}.pbf"]}', contentType: 'application/json' }) : r.fulfill({ status: 404, body: '' }));
    await p.setViewportSize({ width, height }); await p.reload(); await p.waitForFunction(() => window.TM); await p.waitForTimeout(300);
    const look = () => p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), side = innerHeight <= 480, c = document.getElementById('app').classList.contains('start') ? r('#start') : r('#panel'), m = r('#map'), a = r('.leaflet-control-attribution');
      const seen = q => { const b = r(q), h = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return b.bottom <= innerHeight && !!h && !!h.closest(q); };
      return { map: Math.round(100 * (side ? (innerWidth - c.right) * m.height : innerWidth * (c.top - m.top)) / innerWidth / innerHeight), seen: ['#q', '#size [data-v="1000"]', '#build', '#mapKind [data-v="sat"]'].filter(q => !seen(q)).join(), credit: Math.round(a.height), text: document.querySelector('.leaflet-control-attribution').innerText.trim(), notes: document.querySelectorAll('#msg>.m').length, wide: document.documentElement.scrollWidth > innerWidth, sheet: Math.round(c.height) }; });
    const a = await look(); await p.click('#mapKind [data-v="sat"]'); await p.waitForTimeout(300); const s = await look(); await p.click('#pick .short'); const all = await look(); await p.click('#pick .leaflet-control-attribution', { position: { x: 3, y: 3 } }); await p.waitForTimeout(5000); const later = await look(); await p.click('#over button'); await p.waitForTimeout(400); const over = await look(); await p.click('#over button');
    let up = null, down = null; if (height > 480) { await p.click('#startGrip'); up = await look(); await p.click('#startGrip'); down = await look(); }
    // Pushed down with a finger (real touch events), from the grip or the title: it stays there through a tap on the map, a
    // place chosen and the address bar coming and going, until it is opened again.
    if (height > 480) {
      const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      const tall = () => p.evaluate(() => document.getElementById('start').offsetHeight), at = q => p.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, q);
      const drag = async (q, by) => { const [x, y] = await at(q), send = (type, dy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
        await send('touchStart', 0); for (let i = 1; i <= 8; i++) await send('touchMove', by * i / 8); await send('touchEnd'); await p.waitForTimeout(300); return tall(); };
      const low = await tall(), h = [];
      for (const q of ['#startGrip', '#start h1', '#buildRow']) {
        h.push(await drag(q, 400)); await p.mouse.click(width / 2, 200); await p.waitForTimeout(400); h.push(await tall());
        await p.setViewportSize({ width, height: height - 90 }); await p.waitForTimeout(300); h.push(await tall()); await p.setViewportSize({ width, height }); await p.waitForTimeout(300);
        await p.click('#startGrip'); await p.waitForTimeout(300); h.push(await tall());
      }
      const up = await drag('#start h1', -200), back = await drag('#start h1', 90);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.detach();
      ok(h.every((v, i) => (i % 4 === 3 ? Math.abs(v - low) < 30 : v < 130 && Math.abs(v - h[i - i % 4]) < 2)) && up > low + 100 && Math.abs(back - low) < 30,
        `Site Model, start card on a phone of ${width} × ${height}: pushed down with a finger it stays (${h.join(', ')} px; low ${low}), pulled up ${up}, down again ${back}`);
    }
    await p.click('#mapKind [data-v="map"]'); await p.click('#build'); await built(p); await p.evaluate(() => TM.job('place')); await p.waitForTimeout(400); const b = await look();
    ok(a.map >= 50 && !a.seen && !a.wide && s.notes === 1 && s.credit <= 40 && /EOX.*Copernicus.*2025.*CC BY-NC-SA 4\.0/.test(s.text) && /EOX IT Services GmbH.*modified Copernicus Sentinel data 2025.*CC BY-NC-SA 4\.0/.test(all.text) && !later.notes && later.text === s.text && over.credit <= 40 && /^© EOX 2025, CC BY-NC-SA 4\.0, © OpenStreetMap[\s,]*$/.test(over.text) && !over.seen && !over.wide && (!up || (up.sheet > a.sheet + 100 && down.sheet === a.sheet)) && b.map >= (height > 480 ? 50 : 41) && !b.seen && !b.wide && !errs.length,
      `Site Model, Place on a phone of ${width} × ${height}: the map has ${a.map} % of the screen, after the build ${b.map} %; hidden: "${a.seen}${b.seen}"; satellite credit "${s.text}", ${s.credit} px, with the drawing "${over.text.replace(/[\s,]+$/, '')}", ${over.credit} px, whole behind the i; note gone by itself (${later.notes}); sheet ${a.sheet} px, pulled up ${up && up.sheet} ${errs.join(' ')}`);
    await ctx.close();
  }
  // The 3D view under fingers (real touch events, iPhone 15 Pro): one turns and runs on, never under the ground; two pinch
  // and twist; the note of a tapped place closes by its button, a second tap and a turn; the view is let go while printing.
  {
    const { ctx, errs, open, built } = await place(browser), p = await open(); await p.setViewportSize({ width: 393, height: 852 }); await p.reload(); await p.waitForFunction(() => window.TM); await p.click('#build'); await built(p);
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await p.waitForTimeout(800);
    const mid = await p.evaluate(() => { const r = document.querySelector('canvas.gl').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const view = () => p.evaluate(async () => { const v = await import('./app/view.js'), o = v.camera.position.clone().sub(v.controls.target); return { turn: Math.atan2(o.y, o.x), tilt: Math.acos(o.z / o.length()), far: o.length() }; });
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const gesture = async (at, rest = 0) => { await send('touchStart', at(0)); for (let i = 1; i <= 8; i++) { await p.waitForTimeout(16); await send('touchMove', at(i / 8)); } if (rest) await p.waitForTimeout(rest); await send('touchEnd', []); await p.waitForTimeout(900); };
    const spun = (u, v) => Math.abs(Math.atan2(Math.sin(v.turn - u.turn), Math.cos(v.turn - u.turn)));
    await p.evaluate(async () => { (await import('./app/view.js')).renderer.render = () => {}; });   // software drawing takes seconds a frame: the camera alone is checked
    const [x, y] = mid, a = await view();
    await gesture(k => [[x - 60 + 120 * k, y]], 400); const b = await view(); await gesture(k => [[x - 60 + 120 * k, y]]); const c = await view();
    await gesture(k => [[x, y + 100 - 200 * k]]); await gesture(k => [[x, y + 100 - 200 * k]]); const low = await view();
    await p.evaluate(() => TM.setView('persp')); await p.waitForTimeout(900); const d = await view();
    await gesture(k => [[x - 30 - 60 * k, y], [x + 30 + 60 * k, y]]); const e = await view();
    await gesture(k => { const t = 0.7 * k; return [[x - 80 * Math.cos(t), y - 80 * Math.sin(t)], [x + 80 * Math.cos(t), y + 80 * Math.sin(t)]]; }); const f = await view();
    const note = () => p.evaluate(() => { const n = document.getElementById('vInfo'), x = n.querySelector('button'); return !n.hidden && n.classList.contains('pin') ? Math.min(x.offsetWidth, x.offsetHeight) : 0; });
    const tap = async (q = mid) => { await send('touchStart', [q]); await send('touchEnd', []); await p.waitForTimeout(700); };
    await p.evaluate(() => { TM.M.buildings = []; });   // every tap is one on the ground
    const spot = [x - 30, y + 20]; await tap(spot); const n1 = await note(); await tap(spot); const n2 = await note();
    await tap(spot); await p.click('#vInfo button'); const n3 = await note(); await tap(spot); const n4 = await note(); await gesture(k => [[x - 60 + 60 * k, y + 60]]); const n5 = await note();
    const size = () => p.evaluate(() => document.querySelector('canvas.gl').width), w0 = await size(); await p.evaluate(() => dispatchEvent(new Event('atools:print'))); const w1 = await size(); await p.evaluate(() => dispatchEvent(new Event('atools:printed'))); const w2 = await size();
    const turned = spun(a, b), ran = spun(b, c) - turned;
    ok(turned > 0.5 && ran > 0.03 && low.tilt < Math.PI / 2 && low.tilt > 1.4 && e.far < d.far * 0.7 && Math.abs(Math.abs(f.turn - e.turn) - 0.7) < 0.15 && n1 >= 44 && !n2 && !n3 && n4 >= 44 && !n5 && w1 === 1 && w2 === w0 && !errs.length,
      `Site Model on a phone, fingers on the model: one turns ${turned.toFixed(2)} and ${ran.toFixed(2)} more when let go while moving, tilt stops at ${low.tilt.toFixed(2)}, a pinch ${(d.far / e.far).toFixed(1)}x nearer, a twist ${Math.abs(f.turn - e.turn).toFixed(2)}; note ${[n1, n2, n3, n4, n5].join(' ')}; while printing ${w1} px of ${w0} ${errs.join(' ')}`);
    await ctx.close();
  }
  // 12z2. The legend of a map stands under Change location, on a wide screen and on a phone.
  {
    const { ctx, errs, open, built } = await place(browser), p = await open(), out = []; await p.click('#build'); await built(p); await p.evaluate(() => document.querySelector('#glList [data-k="elev"]').click());
    for (const [width, height] of [[1366, 900], [1000, 700], [393, 660], [734, 340]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(300); out.push(await p.evaluate(() => { const a = document.getElementById('chgPlace').getBoundingClientRect(), b = document.getElementById('legBox').getBoundingClientRect(); return a.height > 0 && b.height > 0 ? Math.round(b.top - a.bottom) : null; })); }
    ok(out.every(d => d !== null && d >= 4 && d <= 30) && !errs.length, `Site Model: the legend stands under Change location at four screen sizes (${out.join(', ')} px between them) ${errs.join(' ')}`); await ctx.close();
  }
};
