// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the same page: mouse, view cube, place names, land cover, sun and wind, project file, shared link. The list of parts is in browser.js.
const { fs, lat0, lng0, ok } = require('./browser-shared.js');

module.exports = async ({ ctx, p }) => {
  {
    // Left-drag orbits around the point under the cursor: that point stays put on the screen, the centre moves.
    const orbit = async () => {
      const box = await (await p.$('#stage canvas')).boundingBox(), x = box.x + box.width * 0.35, y = box.y + box.height * 0.6;
      const pt = await p.evaluate(([x, y]) => { const h = TM.hitAt({ clientX: x, clientY: y }); return h && { p: h.toArray(), t: TM.controls.target.toArray() }; }, [x, y]);
      await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y - 25, { steps: 6 }); await p.mouse.up();
      const after = await p.evaluate(([px, py, pz]) => { const c = document.querySelector('#stage canvas').getBoundingClientRect(), V = TM.camera.position.constructor, s = new V(px, py, pz).project(TM.camera);
        return { sx: c.left + (s.x + 1) / 2 * c.width, sy: c.top + (1 - s.y) / 2 * c.height, t: TM.controls.target.toArray() }; }, pt ? pt.p : [0, 0, 0]);
      return { hit: !!pt, moved: pt ? Math.hypot(...after.t.map((v, i) => v - pt.t[i])) : 0, drift: Math.hypot(after.sx - x, after.sy - y) };
    };
    const ob = await orbit();
    ok(ob.hit && ob.moved > 1 && ob.drift < 6 && !p.errs.length, `Site Model viewer: a left-drag orbits around the point under the cursor (it stays within ${ob.drift.toFixed(1)} px; the centre moved ${ob.moved.toFixed(0)} m) ${p.errs.slice(0, 2).join(' ')}`);
    // View cube, names at a fixed screen size, what is under a click, and measuring between two points.
    const vc = await p.evaluate(async () => {
      const out = {}, cube = document.getElementById('cube'), frame = () => new Promise(r => requestAnimationFrame(r)), wait = async ms => { await new Promise(r => setTimeout(r, ms)); await frame(); await frame(); };   // on a slow machine the time alone does not end the move
      const press = async d => { const q = TM.cubePoint(d); for (const t of ['pointerdown', 'pointerup']) { const e = new PointerEvent(t, { clientX: q[0], clientY: q[1], pointerId: 1, bubbles: true, button: 0, pointerType: 'mouse' }); cube.setPointerCapture = () => {}; cube.dispatchEvent(e); } await wait(700); };
      await press([0, 0, 1]);
      const o2 = TM.camera.position.clone().sub(TM.controls.target); out.top = o2.z > 0 && Math.hypot(o2.x, o2.y) < o2.z * 0.01;
      await press([0, 1, 1]); const oe = TM.camera.position.clone().sub(TM.controls.target).normalize(); out.edge = oe.y > 0.6 && oe.z > 0.6; await press([0, 1, 0]);
      const o = TM.camera.position.clone().sub(TM.controls.target); o.normalize(); out.n = o.y > 0 && Math.abs(o.x) < 0.01 && Math.abs(o.z) < 0.02;
      document.getElementById('viewHome').click(); const l = document.getElementById('sLabels'); l.checked = true; l.dispatchEvent(new Event('change')); await wait(700);
      return out;
    });
    // Place names: 40 made-up places crowd the middle (and three stand outside the square); the names drawn never
    // overlap, stand only for places inside the square, keep their screen size when zooming, and lower tiers give way.
    const keepPlaces = await p.evaluate(() => { const M = TM.M, keep = M.places; M.places = [...keep];
      for (let k = 0; k < 40; k++) M.places.push({ name: `Place ${k} ${'long name '.repeat(k % 3)}`.trim(), x: (k % 8 - 3.5) * 18, y: (Math.floor(k / 8) - 2) * 16, tier: 1 + k % 3 });
      [[1, 0], [0, -1], [-1, 1]].forEach(([a, b2], k) => M.places.push({ name: `Outside ${k}`, x: a * (M.half + 40), y: b2 * (M.half + 40), tier: 1 }));
      TM.requestRender(); return keep.length; });
    await p.waitForTimeout(300);
    const nm = await p.evaluate(() => { const N = TM.names, half = TM.M.half, B = N.map(n => n.box), lap = B.some((a, i) => B.some((b, j) => j > i && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]));
      const svg = TM.planSvg(), lay = (svg.match(/<g id="Labels"[^>]*>([\s\S]*?)<\/g>\n/) || [])[1] || '';
      return { n: N.length, lap, inside: N.every(n => Math.abs(n.x) <= half && Math.abs(n.y) <= half), out: N.some(n => /^Outside/.test(n.name)), t1: N.filter(n => n.t === 1).length, t3: N.filter(n => n.t === 3).length,
        h: N.length && Math.round((N[0].box[3] - N[0].box[1]) * 10) / 10, first: N.length && N[0].name,
        svgHalo: /<text[^>]*stroke="#ffffff"[^>]*paint-order="stroke"[^>]*>Place/.test(lay), svgLeads: (lay.match(/<path|<circle/g) || []).length, svgTexts: (lay.match(/<g /g) || []).length,
        houses: TM.parts.labels.children.length ? TM.parts.labels.children[0].geometry.attributes.position.count : 0, svgHouses: (svg.match(/#8cc2c3/g) || []).length, svgLook: /id="Shadows"/.test(svg) && /xlink:href="#crown/.test(svg) && /<g id="Buildings"[^>]*fill="#ffffff"/.test(svg) }; });
    const labPx = () => p.evaluate(f => { const n = TM.names.find(m => m.name === f); return n ? Math.round((n.box[3] - n.box[1]) * 10) / 10 : 0; }, nm.first);
    const cv = await (await p.$('#stage canvas')).boundingBox(), px1 = await labPx();
    await p.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(120); }
    await p.waitForTimeout(300); const px2 = await labPx();
    await p.evaluate(() => document.getElementById('viewAll').click());
    // The click has to find the view at rest and nothing over it, and its note comes a moment later.
    await p.waitForFunction(() => { const c = TM.camera, now = [...c.position.toArray(), ...TM.controls.target.toArray(), c.zoom].join(), still = now === window.camWas; window.camWas = now; return still && document.getElementById('busy').hidden; }, null, { polling: 250, timeout: 30000 });
    await p.mouse.click(cv.x + cv.width * 0.45, cv.y + cv.height * 0.6);
    await p.waitForFunction(() => { const e = document.getElementById('vInfo'); return !e.hidden && e.innerText.trim(); }, null, { timeout: 30000 }).catch(() => {});
    const info = await p.evaluate(() => !document.getElementById('vInfo').hidden && document.getElementById('vInfo').innerText);
    await p.click('#measureBtn'); await p.mouse.click(cv.x + cv.width * 0.4, cv.y + cv.height * 0.6); await p.waitForTimeout(150); await p.mouse.click(cv.x + cv.width * 0.6, cv.y + cv.height * 0.5); await p.waitForTimeout(300);
    await p.evaluate(() => { TM.M.places = TM.M.places.filter(q => !/^(Place|Outside) \d/.test(q.name)); TM.requestRender(); });
    ok(nm.n >= 5 && nm.n <= 16 && !nm.lap && nm.inside && !nm.out && nm.t1 >= nm.t3 && nm.svgHalo && nm.svgLeads === 0 && nm.svgTexts >= 5 && nm.svgTexts < 43 && nm.houses > 0 && nm.svgHouses === 0 && nm.svgLook,
      `Site Model names: ${nm.n} of ${keepPlaces + 43} drawn (cap 16), none overlap (${!nm.lap}), only inside the square (${nm.inside}, ${!nm.out}), big ones first (${nm.t1} tier 1, ${nm.t3} tier 3); the plan SVG's Labels layer has ${nm.svgTexts} names with a white halo (${nm.svgHalo}), no line or dot; the named buildings are coloured in the view; the plan has white roofs, shadows and tree symbols, and none of that colour (${nm.svgHouses})`);
    const ms = await p.evaluate(() => [TM.lastMeasure, document.getElementById('vInfo').innerText, (() => { const a = document.getElementById('vInfo').getBoundingClientRect(), c = document.getElementById('stage').getBoundingClientRect(); return a.left >= c.left && a.right <= c.right; })()]);
    await p.click('#measureBtn');
    ok(vc.n && vc.top && vc.edge && px1 >= 14 && px1 <= 48 && (px2 === 0 || Math.abs(px2 - px1) <= 0.5) && /The height|Ground/.test(info || '') && ms[0] && ms[0].d > 10 && /Slope/.test(ms[1]) && ms[2] && !p.errs.length,
      `Site Model viewer: the view cube looks from the top, from an edge and from the north, names stay ${px1} px tall when zooming in (${px2} px, 0 if gone from the view), a click says what is there ("${(info || '').split('\n')[0]}"), Measure gives ${ms[0] && ms[0].d.toFixed(1)} m between two points, inside the view; ${JSON.stringify({ ...vc, px1, px2, info: /The height|Ground/.test(info || ''), measured: !!ms[0] && ms[0].d > 10, slope: /Slope/.test(ms[1]), inside: ms[2] })} ${p.errs.slice(0, 2).join(' ')}`);
    await p.evaluate(() => document.getElementById('viewHome').click());
    // Sentinel-2 stand-in: a synthetic scene (woods in the west, bare ground in the east; the winter scene drops the
    // leaves in the south-west), then land cover, leaf type, change and burn maps, and the land cover in the files.
    await p.evaluate(() => {
      window.ATSentinel.load = async (o, half, opt = {}) => {
        const n = Math.ceil(2 * half / 10), N = n * n, b = { red: new Float32Array(N), nir: new Float32Array(N), green: new Float32Array(N), swir16: new Float32Array(N), swir22: new Float32Array(N) };
        const old = opt.to && opt.to.getUTCFullYear() < 2020, winter = opt.season === 'leafOff';
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const q = j * n + i, wood = i < n / 2 || old, bare = !wood, decid = winter && j > n / 2;
          b.red[q] = wood && !decid ? 0.03 : 0.2; b.nir[q] = wood && !decid ? 0.35 : 0.25; b.green[q] = 0.06; b.swir16[q] = wood ? 0.15 : 0.3; b.swir22[q] = wood ? 0.08 : 0.25;
          if (bare && opt.near && opt.near < new Date('2026-01-01') && opt.near.toISOString().slice(0, 10) !== '2025-08-09') b.swir22[q] = 0.05;
        }
        const rgb = new Uint8ClampedArray(N * 4).fill(140);
        return ATSentinel.indices({ id: 'fake', date: old ? '2017-07-01' : winter ? '2026-01-10' : opt.near ? opt.near.toISOString().slice(0, 10) : '2026-07-01', cloud: 0, siteCloud: 0, n, step: 2 * half / n, half, b, scl: new Uint8Array(N).fill(4), rgb });
      };
      // One fire on record over the east half, and one demolished building and one building site on OpenStreetMap.
      const get = ATools.fetchJson, O = TM.M.site, La = ATUtm.local(O), at = (x, y) => { const l = La.ll(x, y); return [l.lng, l.lat]; }, ring = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
      ATools.fetchJson = async (u, ...a) => (/effis/.test(u) ? { features: [{ properties: { FIREDATE: '2025-08-08 12:00:00', FINALDATE: '2025-08-09 12:00:00', AREA_HA: '990' }, geometry: { type: 'Polygon', coordinates: [ring(0, -200, 200, 200).map(q => at(...q))] } }] }
        : /overpass|interpreter/.test(u) && /destroyed/.test(decodeURIComponent(a[0].body)) ? { elements: [[{ 'destroyed:building': 'yes' }, ring(-100, -100, -60, -60)], [{ landuse: 'construction' }, ring(-100, 60, -60, 100)]].map(([tags, r]) => ({ tags, geometry: r.map(q => ({ lon: at(...q)[0], lat: at(...q)[1] })) })) } : get(u, ...a));
      document.getElementById('buildAgain').click();
    });
    await p.waitForFunction(() => /Model ready|could not|failed/i.test(document.getElementById('status').textContent) && !document.getElementById('build').disabled, null, { timeout: 120000 }).catch(e => p.errs.push('build 2: ' + e.message));
    const s2maps = await p.evaluate(async () => {
      const out = {}, M = TM.M;
      for (const k of ['lc', 'leaf', 'ndmi', 'ndwi', 'ndbi', 'change', 'burn']) {
        const s = document.getElementById('mapOn'); s.value = k; s.dispatchEvent(new Event('change'));
        for (let t = 0; t < 50 && (k === 'change' || k === 'burn') && (!M.extra[k] || M.extra[k].loading); t++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 150)); out[k] = document.getElementById('legend').querySelectorAll('i').length;
      }
      out.trees = M.lc.count[1]; out.conifers = M.trees.filter(t => t.kind === 'conifer').length; out.broad = M.trees.filter(t => t.kind === 'broad').length;
      out.change = M.extra.change.count && M.extra.change.count[7]; out.burn = M.extra.burn.count && M.extra.burn.count.slice(1, 5).reduce((a, v) => a + v, 0);
      const g = JSON.parse(TM.geoJson()); out.lcFeatures = g.features.filter(f => f.properties.layer === 'landcover_s2').length; out.chFeatures = g.features.filter(f => f.properties.layer === 'change').length;
      out.svg = /Land cover \(Sentinel-2\)/.test(TM.planSvg()); out.scene = TM.exportScene().layers.filter(l => /^Land cover::/.test(l[0])).length;
      return out;
    });
    ok(['lc', 'leaf', 'ndmi', 'ndwi', 'ndbi', 'change', 'burn'].every(k => s2maps[k] >= 3) && s2maps.trees > 0 && s2maps.conifers > 0 && s2maps.broad > 0, `Site Model: Sentinel-2 maps (land cover, leaf type, NDMI, NDWI, NDBI, change, burn) draw with legends; evergreen woods give conifers ${JSON.stringify(s2maps)}`);
    ok(s2maps.change > 0 && s2maps.burn > 0 && s2maps.lcFeatures > 0 && s2maps.chFeatures > 0 && s2maps.svg && s2maps.scene >= 2, 'Site Model: land cover and change outlines go into GeoJSON, the plan SVG and the 3D layers');
    // Change: two years, marks of the map, the slider and the sheet. Fires: one fire, then a year from the satellite.
    const chg = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), nap = ms => new Promise(r => setTimeout(r, ms)), pick = async (id, v, k) => { const e = $(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); for (let t = 0; t < 60; t++) { await nap(100); const r = TM.M.extra[k]; if (r && !r.loading) return r; } return {}; }, out = {};
      let r = await pick('mapOn', 'change', 'change'); out.marks = r.marks && [r.marks.nGone, r.marks.nWorks, r.count[6] > 0];
      r = await pick('chgFrom', '2020', 'change'); out.years = [r.title, $('legTitle').textContent, r.count[7]]; r = await pick('chgFrom', '2017', 'change');
      document.querySelector('#glCats [data-cat="change"]').click(); await nap(200); out.box = !$('chgBox').hidden && !$('chgSwipe').hidden && !$('chgSheet').hidden;
      $('chgSwipe').click(); await nap(500); $('swpC').click(); $('swpAt').value = 20; $('swpAt').dispatchEvent(new Event('input')); out.swipe = [$('swp').querySelectorAll('canvas').length, $('swp').style.getPropertyValue('--at')]; $('dlg').close();
      $('chgSheet').click(); await nap(900); out.sheet = (document.querySelector('dialog.at-sheet .pages') || {}).textContent || ''; out.sheet = [/Figures/.test(out.sheet), /Cleared or demolished/.test(out.sheet), / ha/.test(out.sheet)]; document.querySelector('dialog.at-sheet .sh-close').click();
      r = await pick('mapOn', 'burn', 'burn'); out.all = [r.title, $('fireSel').options[1].textContent, $('chgSwipe').hidden]; r = await pick('fireSel', 'f0', 'burn'); out.fire = [r.title, r.from === '2025-08-08' && r.to === '2025-08-09', r.count.slice(1, 5).reduce((a, v) => a + v, 0)];
      r = await pick('fireSel', 'y2026', 'burn'); out.year = [r.title, r.count.slice(1, 5).reduce((a, v) => a + v, 0) > 0]; return out;
    });
    ok(chg.marks && chg.marks.join() === '1,1,true' && chg.years[0] === 'Change 2020 to 2026' && chg.years[1] === chg.years[0] && chg.box && chg.swipe.join() === '2,20%' && chg.sheet.every(Boolean), `Site Model: change between two chosen years, with demolished buildings and works of the map, the two pictures under a slider and a sheet with figures ${JSON.stringify(chg)}`);
    ok(chg.all[0] === 'Fires since 2016' && /8 August 2025, 990 ha/.test(chg.all[1]) && chg.all[2] && chg.fire[0] === 'Fire of 8 August 2025' && chg.fire[1] && chg.fire[2] > 0 && chg.year[1], 'Site Model: fires on record by date and hectares, how badly one of them burnt, and a year from the satellite alone');
    ok(!p.errs.length, `Site Model: Sentinel-2 maps without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    await p.waitForTimeout(2600);
    ok(await p.evaluate(() => document.getElementById('progress').hidden && !document.getElementById('build').disabled), 'Site Model: after a second build the progress card goes away');
    // Sun and wind: the light follows the day and time, the day plays, the sun and wind maps draw and export.
    const sw = await p.evaluate(async () => {
      const out = {}, set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.type === 'range' ? 'input' : 'change')); };
      set('sunTime', 8); const a = TM.sun.position.clone(); set('sunTime', 16); const b = TM.sun.position.clone();
      out.moved = a.distanceTo(b) > 10 && Math.sign(a.x) !== Math.sign(b.x); out.note = document.getElementById('sunNote').textContent;
      document.querySelector('#sunDay button[data-v="12-21"]').click(); set('sunTime', 12); out.winterAlt = TM.sun.position.z / TM.sun.position.length();
      document.getElementById('sunPlay').click(); await new Promise(r => setTimeout(r, 700)); out.played = +document.getElementById('sunTime').value !== 12; document.getElementById('sunPlay').click();
      out.rose = !!document.querySelector('#rose svg path');
      for (const k of ['sunh', 'irr', 'wind']) {
        set('mapOn', k); await new Promise(r => setTimeout(r, 300));
        for (let t = 0; t < 300 && /Calculating/.test(document.getElementById('legend').textContent); t++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 200)); out[k] = document.getElementById('legend').querySelectorAll('i').length;
      }
      set('mapOn', 'sunh'); await new Promise(r => setTimeout(r, 200));
      const X = TM.exportScene(); out.paths = X.lines.filter(l => l.layer === 'Sun paths').length; out.outl = X.lines.filter(l => /^Analysis::Hours of direct sun::/.test(l.layer)).length;
      out.svg = /Sun paths: 21 Jun/.test(TM.planSvg());
      return out;
    });
    ok(sw.moved && /sun stands/.test(sw.note) && sw.winterAlt < 0.6 && sw.played && sw.rose, `Site Model: the sun follows the time and day, the day plays, the wind rose draws (${sw.note})`);
    ok(sw.sunh >= 4 && sw.irr >= 4 && sw.wind >= 4 && sw.paths === 3 && sw.outl > 0 && sw.svg, `Site Model: sun hours, irradiation and wind exposure maps draw, the sun paths and map outlines go into the 3D file and the plan ${JSON.stringify(sw)}`);
    const tifm = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => document.querySelector('[data-x="tifmap"]').click())]).then(([d]) => d.path()).then(f => fs.statSync(f).size).catch(() => 0);
    ok(tifm > 10000, `Site Model: the map shown downloads as a GeoTIFF (${tifm} bytes)`);
    ok(!p.errs.length, `Site Model: sun and wind without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    // Project file: save, change things, open it again: the same site, size, settings, parcel, underlay and scenes.
    const [pdl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => { document.getElementById('mapOn').value = 'lc'; document.getElementById('mapOn').dispatchEvent(new Event('change')); document.getElementById('cInt').value = '2'; document.querySelector('#style button[data-v="atlas"]').click(); document.getElementById('projSave').click(); })]);
    const proj = fs.readFileSync(await pdl.path(), 'utf8'), pj = JSON.parse(proj);
    const reopened = await p.evaluate(async text => {
      document.getElementById('mapOn').value = ''; document.getElementById('cInt').value = 'auto'; document.querySelector('#style button[data-v="clay"]').click(); document.getElementById('dTrees').checked = false;
      const asked = []; const load0 = ATSentinel.load; ATSentinel.load = (o, h, opt = {}) => { asked.push(opt.id || null); return load0(o, h, opt); };
      await TM.openProject(text); ATSentinel.load = load0;
      const M = TM.M; return { name: M.site.name, size: 2 * M.half, mapOn: document.getElementById('mapOn').value, cInt: document.getElementById('cInt').value, style: document.querySelector('#style button.on').dataset.v, trees: document.getElementById('dTrees').checked, parcel: !!M.parcel, under: !!TM.UNDER, asked, note: document.getElementById('projNote').textContent };
    }, proj);
    ok(pj.format === 'atools-terrain' && pj.data && pj.data.s2 === 'fake' && pj.parcel && pj.underlay && proj.length < 3e6, `Site Model: the project file holds the site, settings, scenes, parcel and underlay (${(proj.length / 1e3).toFixed(0)} kB)`);
    ok(reopened.size === 500 && reopened.mapOn === 'lc' && reopened.cInt === '2' && reopened.style === 'atlas' && reopened.trees && reopened.parcel && reopened.under && reopened.asked.includes('fake'), `Site Model: opening the project builds the same model with the same settings and scenes ${JSON.stringify(reopened)}`);
    ok(!p.errs.length, `Site Model: project file without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    // Shared link: Kadıköy 1 km with the Slope layer and a turned camera; Share copies the address, which opens the same
    // model, layer and view in a fresh load (the site comes from the link, not from the browser's stored site).
    const shared = await p.evaluate(async ([la, ln]) => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      document.getElementById('q').value = `${la},${ln}`; document.getElementById('go').click();
      document.querySelector('#size button[data-v="1000"]').click();
      await TM.build();
      document.querySelector('#glCats [data-cat="terrain"]').click(); document.querySelector('#glList [data-k="slope"]').click();
      const c = TM.camera, t = TM.controls.target; c.position.set(t.x + 900, t.y - 400, t.z + 600); TM.controls.update();
      for (let i = 0; i < 60 && !(/mapOn=slope/.test(location.hash) && /cam=/.test(location.hash)); i++) await wait(100); const auto = location.hash;   // it follows by itself, before Share
      document.querySelector('[data-do=share]').click(); await wait(100); document.querySelector('[data-do=link]').click(); for (let i = 0; i < 50 && !/not in the link/.test(document.getElementById('msg').textContent); i++) await wait(100);
      return { url: location.href, auto, toast: document.getElementById('msg').textContent, cam: c.position.toArray(), half: TM.M.half };
    }, [lat0 + 0.002, lng0 + 0.002]);
    await p.goto(shared.url.replace('index.html#', 'index.html?link#'));   // a full load of the copied address
    await p.waitForFunction(() => window.TM && TM.M && !TM.applying, null, { timeout: 120000 }).catch(e => p.errs.push('link: ' + e.message));
    const opened = await p.evaluate(() => ({ lat: TM.M.site.lat, lng: TM.M.site.lng, size: 2 * TM.M.half, mapOn: document.getElementById('mapOn').value, row: (document.querySelector('#glList .gl-row.on') || {}).dataset?.k, cInt: document.getElementById('cInt').value, style: document.querySelector('#style button.on').dataset.v, cam: TM.camera.position.toArray(), hash: location.hash, note: document.getElementById('projNote').textContent }));
    const camOff = Math.max(...opened.cam.map((v, i) => Math.abs(v - shared.cam[i])));
    ok(/mapOn=slope/.test(shared.auto) && /cam=/.test(shared.auto) && /link is copied|Copy the address/.test(shared.toast) && /not in the link/.test(shared.toast), `Site Model: the address follows the layer and the camera, and Share copies it (${shared.url.length} characters) "${shared.toast.slice(0, 40)}"`);
    ok(Math.abs(opened.lat - (lat0 + 0.002)) < 1e-5 && Math.abs(opened.lng - (lng0 + 0.002)) < 1e-5 && opened.size === 1000 && opened.mapOn === 'slope' && opened.row === 'slope' && opened.cInt === '2' && opened.style === 'atlas' && camOff < 0.2 && /shared model/.test(opened.note), `Site Model: a shared link opens in a fresh load to the same site, size, layer, settings and view (camera within ${camOff.toFixed(2)} m) ${JSON.stringify({ ...opened, cam: undefined, hash: undefined })}`);
    // Links carry the detail level; one from before Fine was the default has none and keeps its Standard grid.
    await p.waitForTimeout(1000);   // the page writes its own address 0.4 s after the link has opened
    const det = await p.evaluate(async () => { const on = () => document.querySelector('#detail button.on').dataset.v, r = { link: new URLSearchParams(location.hash.slice(1)).get('detail'), n: TM.M.T.n }; location.hash = location.hash.replace(/&detail=\d+/, ''); for (let i = 0; i < 300 && (on() !== '401' || TM.applying || TM.M.T.n !== 401); i++) await new Promise(q => setTimeout(q, 200)); r.old = TM.M.T.n; return r; });
    ok(det.link === '201' && det.n === 201 && det.old === 401, `Site Model: links carry the detail level, a link without one opens in Standard ${JSON.stringify(det)}`);
    ok(!p.errs.length, `Site Model: shared link without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    await ctx.close();
  }
};
