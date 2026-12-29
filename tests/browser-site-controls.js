// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, controls that no other part uses: what to load, the ground under buildings, roads and streams,
// default and floor heights, roofs, mouse and keyboard, play the day, section, paper, .kml, pictures. The list is in browser.js.
const { fs, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built } = await place(browser), p = await open(), wait = ms => p.waitForTimeout(ms);
  const build = async set => {
    await p.evaluate(set => { TM.job('place'); for (const [id, v] of Object.entries(set)) { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }, set);
    await p.evaluate(() => { TM.build(); }); await wait(200); await built(p);
    return p.evaluate(() => { const M = TM.M, h = M.buildings.filter(b => !b.wall && !b.bridge); window.Z0 = window.Z1; window.Z1 = Float32Array.from(M.T.z); let d = 0; if (Z0 && Z0.length === Z1.length) for (let i = 0; i < Z1.length; i++) if (Math.abs(Z1[i] - Z0[i]) > 0.02) d++;
      return { moved: d, n: h.length, hs: h.map(b => +(b.z1 - b.z0).toFixed(2)), rule: h.filter(b => !b.known).length, guessed: M.roofs ? M.roofs.guessed : 0, roofs: M.roofs ? M.roofs.n : 0, roads: M.lay.roads.length, trees: M.trees.length, water: M.lay.waterways.length + (M.lay.water || []).length, hist: !!M.hist, asked: window.ASKED }; });
  };
  await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); });

  // 10a. What is loaded and how the ground is shaped: each switch changes the model that is built.
  {
    const a = await build({ rPads: false, rBench: false, rChan: false }), pads = await build({ rPads: true }), bench = await build({ rPads: false, rBench: true }), chan = await build({ rBench: false, rChan: true });
    const floor = await build({ rChan: false, bFloorH: 4, bDefH: 15, dRoofGuess: false }), flat = await build({ dRoofs: false }), none = await build({ dBuild: false, dRoads: false, dWater: false, dTrees: false }), back = await build({ rPads: true, rBench: true, rChan: true, bFloorH: 3, bDefH: 9, dRoofGuess: true, dRoofs: true, dBuild: true, dRoads: true, dWater: true, dTrees: true });
    const sum = r => r.hs.reduce((x, y) => x + y, 0);
    ok(pads.moved > 20 && bench.moved > 20 && (chan.moved > 20 || !a.water) && a.n > 20 && sum(floor) > sum(a) + 5 && floor.guessed === 0 && flat.roofs === 0 && !none.n && !none.roads && !none.trees && !none.water && back.n === a.n && back.roads === a.roads,
      `Site Model, what is built: ground under buildings (${pads.moved} points move), under roads (${bench.moved}), stream beds (${chan.moved}, ${a.water} waters); floors of 4 m and 15 m by default (${Math.round(sum(a))} to ${Math.round(sum(floor))} m in all), guessed roofs ${a.guessed} to ${floor.guessed}, all roofs flat, nothing loaded ${JSON.stringify([none.n, none.roads, none.trees, none.water])}`);
  }
  // 10b. The mouse and the keyboard: Shift and drag moves, a double click goes closer, the wheel zooms, the right button does nothing.
  {
    await p.evaluate(() => { TM.job('explore'); TM.refit(true); }); await wait(900);
    const S = () => p.evaluate(() => ({ t: TM.controls.target.toArray(), c: TM.camera.position.toArray(), d: TM.camera.position.distanceTo(TM.controls.target) })), far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), look = s => s.c.map((v, i) => (v - s.t[i]) / s.d), bent = (a, b) => far(look(a), look(b));
    const at = await p.evaluate(() => { const c = document.querySelector('#stage canvas.gl').getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2]; });
    const drag = async button => { await p.mouse.move(...at); await p.mouse.down({ button }); await p.mouse.move(at[0] + 90, at[1] + 30, { steps: 5 }); await p.mouse.up({ button }); await wait(700); };
    const a = await S(); await drag('left'); const turn = await S(); await p.keyboard.down('Shift'); await drag('left'); await p.keyboard.up('Shift'); const move = await S(); await drag('right'); const right = await S(); await drag('middle'); const mid = await S();
    await p.mouse.move(...at); await p.mouse.wheel(0, -400); await wait(900); const wheel = await S(); await p.mouse.dblclick(...at); await wait(1500); const dbl = await S();
    ok(Math.abs(a.d - turn.d) < 1 && bent(a, turn) > 0.1 && bent(turn, move) < 0.01 && far(turn.t, move.t) > 5 && far(move.c, right.c) < 0.5 && far(right.t, mid.t) > 5 && wheel.d < mid.d * 0.98 && dbl.d < wheel.d * 0.98 && await p.evaluate(() => document.getElementById('vInfo').hidden),
      `Site Model, the mouse: left turns, Shift or the middle button moves, the right button does nothing, the wheel and a double click go closer ${JSON.stringify([a.d, turn.d, move.d, wheel.d, dbl.d].map(Math.round))} ${JSON.stringify([far(a.t, turn.t), far(a.c, turn.c), far(turn.t, move.t), far(move.c, right.c), far(right.t, mid.t)].map(v => +v.toFixed(1)))} ${await p.evaluate(() => document.getElementById('vInfo').outerHTML.slice(0, 120))}`);
  }
  // 10c. The day plays, the section moves and turns, flow lines, the season of the wind rose.
  {
    const r = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), W = ms => new Promise(q => setTimeout(q, ms)), out = {}, set = (id, v) => { const e = $(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      TM.setTab('sun'); const t0 = +$('sunTime').value; $('sunPlay').click(); await W(1500); out.play = [$('sunPlay').textContent.trim(), +$('sunTime').value !== t0]; $('sunPlay').click(); await W(300); const t1 = $('sunTime').value; await W(500); out.stop = [$('sunPlay').textContent.trim(), $('sunTime').value === t1]; document.querySelector('[data-do="sunoff"]').click();
      const rose = () => document.querySelector('.rose, #rose').textContent; out.rose = []; for (const s of ['summer', 'winter', 'year']) { document.querySelector(`[data-for="season"] [data-v="${s}"]`).click(); await W(80); out.rose.push(rose()); }
      TM.setTab('layers'); document.querySelector('#view [data-v="section"]').click(); await W(600); const box = () => { const a = TM.parts.cut.children[0].geometry.attributes.position.array, m = [0, 1].map(k => { let lo = Infinity, hi = -Infinity; for (let i = k; i < a.length; i += 3) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } return [Math.round(lo), Math.round(hi)]; }); return m; };
      out.cut = [box()]; set('secPos', 0.5); await W(100); out.cut.push(box()); const dir = document.querySelector('#secDir button:not(.on)'); dir.click(); await W(200); out.cut.push(box()); document.querySelector('#view [data-v="persp"]').click(); await W(500);
      const paint = () => { const d = TM.paint(256).getContext('2d').getImageData(0, 0, 256, 256).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * 3 + d[i + 1]; return s; }; const f0 = paint(); set('sFlow', true); await W(300); out.flow = paint() !== f0; set('sFlow', false); return out;
    });
    const thin = ([lo, hi]) => hi - lo < 2, wide = ([lo, hi]) => hi - lo > 300, dirOf = b => (thin(b[0]) && wide(b[1]) ? 'x' : thin(b[1]) && wide(b[0]) ? 'y' : '?');
    ok(r.play[0] === 'Stop' && r.play[1] && r.stop[0] === 'Play the day' && r.stop[1] && new Set(r.rose).size === 3 && dirOf(r.cut[0]) !== '?' && dirOf(r.cut[0]) === dirOf(r.cut[1]) && JSON.stringify(r.cut[0]) !== JSON.stringify(r.cut[1]) && dirOf(r.cut[2]) !== '?' && dirOf(r.cut[2]) !== dirOf(r.cut[1]) && r.flow,
      `Site Model: the day plays and stops, the wind rose has its seasons, the section moves and turns, flow lines show ${JSON.stringify(r)}`);
  }
  // 10d. Export: paper upright (the next larger one, where the plan no longer fits), contour lines flat, .kml, the pictures.
  {
    const get = async kind => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(k => document.querySelector(`[data-x="${k}"]`).click(), kind)]); return fs.readFileSync(await d.path()); };
    const x = await p.evaluate(() => { TM.job('export'); TM.setProg('plan'); const $ = id => document.getElementById(id), size = () => (TM.planSvg().match(/<svg[^>]*width="([\d.]+)mm" height="([\d.]+)mm"/) || []).slice(1).map(Number), z = () => { const X = TM.exportScene(); return X.lines.filter(l => /Contours/.test(l.layer)).some(l => l.pts.some(q => Math.abs(q[2]) > 0.01)); };
      const out = { land: size() }; document.querySelector('[data-for="pOrient"] [data-v="portrait"]').click(); out.up = size(); document.querySelector('[data-for="pOrient"] [data-v="landscape"]').click(); out.drape = z(); $('xVec').value = 'flat'; out.flat = z(); $('xVec').value = 'drape'; return out; });
    const kml = (await get('kml')).toString(), png = await get('png'), plan = await get('pngsheet'), isPng = b => b.slice(1, 4).toString() === 'PNG' && b.length > 20000;
    ok(x.land[0] > x.land[1] && x.up[0] < x.up[1] && x.up[0] >= x.land[1] && x.drape && !x.flat && /<kml/.test(kml) && /<coordinates>/.test(kml) && isPng(png) && isPng(plan),
      `Site Model export: paper upright (${x.up}), contour lines flat, .kml (${kml.length} bytes), the picture of the view and of the plan (${png.length}, ${plan.length} bytes) ${JSON.stringify(x)}`);
    // Every drawing has a .png, the picture has the colours of the screen, Linework follows the theme at once, and the names
    // of This view are the ones in the view while the plan keeps its own choice.
    const mean = async b => p.evaluate(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return { w: i.width, h: i.height, at: [...g.getImageData(3, 3, 1, 1).data].slice(0, 3) }; }, b.toString('base64'));
    const pick = (id, v) => p.evaluate(([id, v]) => { document.querySelector(`[data-for="${id}"] [data-v="${v}"]`).click(); }, [id, v]), offered = () => p.evaluate(() => { const b = document.querySelector('[data-for="pFile"] [data-v="png"]'); return !b.hidden && document.getElementById('dlGo').textContent; });
    const style = v => p.evaluate(v => document.querySelector(`#style [data-v="${v}"]`).click(), v), ground = () => p.evaluate(() => { const c = TM.parts.ground.material.map.image, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4000) { s += d[i]; n++; } return Math.round(s / n); });
    const o = {}; await pick('pFile', 'png'); for (const k of ['plan', 'section', 'sun', 'view']) { await pick('pWhat', k); await wait(300); o[k] = await offered(); }
    await pick('pWhat', 'section'); await wait(300); o.sec = await mean(await get('pngsheet'));
    await style('ink'); await wait(500); o.light = await ground(); await p.evaluate(() => ATools.setTheme('dark')); await wait(700); o.dark = await ground();
    await pick('pWhat', 'plan'); await wait(300); o.planDark = await mean(await get('pngsheet')); o.svgLight = await p.evaluate(() => !/mix-blend-mode/.test(TM.planSvg()) && /mix-blend-mode/.test(TM.pictureSvg()));
    await pick('pWhat', 'view'); await wait(300); o.viewDark = await mean(await get('png')); o.left = await p.evaluate(() => { let n = 0; TM.scene.traverse(q => { if (q.geometry && q.geometry.isInstancedBufferGeometry) n++; }); return n; });
    o.names = await p.evaluate(async () => { const $ = id => document.getElementById(id), W = () => new Promise(r => setTimeout(r, 120)), keep = TM.M.places, out = []; TM.M.places = [{ name: 'Moda', x: 0, y: 0, tier: 1 }]; const pick = v => document.querySelector(`[data-for="pWhat"] [data-v="${v}"]`).click();
      pick('plan'); await W(); if (!$('pNames').checked) $('pNames').click(); if ($('sLabels').checked) $('sLabels').click(); pick('view'); await W(); out.push($('pNames').disabled, $('pNames').checked); $('pNames').click(); await W(); out.push($('sLabels').checked, $('pNames').checked); $('pNames').click(); await W(); out.push($('sLabels').checked); pick('plan'); await W(); out.push($('pNames').checked); TM.M.places = keep; return out; });
    await p.evaluate(() => ATools.setTheme('light')); await wait(700); o.again = await ground(); await style('clay'); await pick('pFile', 'pdf'); await wait(300);
    ok(['plan', 'section', 'sun', 'view'].every(k => /png/.test(o[k])) && o.sec.w > 3000 && o.sec.at.every(v => v > 250) && o.light > 200 && o.dark < 60 && o.again === o.light && o.planDark.at.every(v => v < 40) && o.svgLight && o.viewDark.at.every(v => v < 40) && !o.left && o.names.join() === 'false,false,true,true,false,true',
      `Site Model, the pictures: a .png of every drawing, as dark or light as the screen, Linework follows the theme, names in the picture ${JSON.stringify(o)}`);
    // Round shapes: the facets of a tower are too flat for an edge, and its outline is two lines from any side.
    const rd = await p.evaluate(async () => { const { creases, outlineOf } = await import('./app/outlines.js'), ring = n => Array.from({ length: n }, (_, i) => [10 * Math.cos(i / n * 2 * Math.PI), 10 * Math.sin(i / n * 2 * Math.PI)]), of = n => { const soft = [], r = ring(n), hard = creases(Float32Array.from([...ATModel.walls([r], 0, 40), ...ATModel.cap([r], 40, true)].flat(2)), 25, soft); const up = l => { let k = 0; for (let i = 0; i < l.length; i += 6) if (Math.abs(l[i + 5] - l[i + 2]) > 30) k++; return k; }; return [up(hard), up(outlineOf(soft, [500, 37, 60])), up(outlineOf(soft, [0.3, -0.8, 0.5], true))]; };
      return { t24: of(24), t8: of(8) }; });
    ok(rd.t24.join() === '0,2,2' && rd.t8.join() === '8,0,0', `Site Model, Linework: a round tower has its two sides, one with eight sides its edges ${JSON.stringify(rd)}`);
    // The letters of the PDF stand in the picture too: only the fonts with characters of the sheet; without a network it stays as it is.
    const ft = await p.evaluate(async () => { const real = window.fetch, asked = [], svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>Plan</text></svg>', face = (n, r) => `@font-face{font-family:Inter;src:url(https://fonts.gstatic.com/${n}.woff2) format('woff2');unicode-range:${r}}`;
      window.fetch = async u => { asked.push(String(u).split('/').pop().slice(0, 12)); return new Response(/css2/.test(u) ? face('latin', 'U+0000-00FF, U+0131') + face('greek', 'U+0370-03FF') : new Blob(['x'])); };
      try { const a = await ATSheet.withFonts(svg); window.fetch = async () => { throw new Error('offline'); }; const b = await ATSheet.withFonts(svg.replace('Plan', '\u03a9')); return { asked, data: (a.match(/url\(data:/g) || []).length, left: /gstatic/.test(a), same: b === svg.replace('Plan', '\u03a9') }; } finally { window.fetch = real; } });
    ok(ft.asked.length === 2 && ft.asked[1] === 'latin.woff2' && ft.data === 1 && !ft.left && ft.same, `Site Model, the pictures: the letters of the PDF, only the fonts the sheet needs, and none without a network ${JSON.stringify(ft)}`);
    // Behind the cut the ground has a tone of its own, also under the walls, and a crest is drawn where the ground falls behind it.
    const bk = await p.evaluate(async () => { const { crests } = await import('./app/sectiondraw.js'), row = z => new Map(Array.from({ length: 6 }, (_, j) => [j, [j, z]])), hill = crests([row(1), row(5), row(2), row(3)], 0.5), flat = crests([row(1), row(2), row(3)], 0.5);
      const d = new DOMParser().parseFromString(TM.sectionSvg(), 'image/svg+xml'), g = [...d.querySelectorAll('g')].find(e => /^Behind the cut/.test(e.id)), own = [...g.querySelectorAll('path')].filter(e => e.getAttribute('stroke') === 'none');
      return { hill: hill.map(r => r.map(q => q.k).join('')), flat: flat.length, n: own.length, white: own.filter(e => !e.getAttribute('fill') || e.getAttribute('fill') === '#ffffff').length, bad: /NaN|undefined|Infinity/.test(g.innerHTML) }; });
    ok(bk.hill.join() === '111111' && !bk.flat && bk.n > 50 && !bk.white && !bk.bad, `Site Model, the section: the ground behind the cut has a tone, and its crests a line ${JSON.stringify(bk)}`);
  }
  // 10e. The coordinates stand by the name of the place and are copied; Iso is a true isometric view, and is called Parallel once it is turned.
  {
    const r = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), W = ms => new Promise(q => setTimeout(q, ms)), out = {}, s = TM.M.site, iso = document.querySelector('#view [data-v="iso"]'), at = `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`;
      out.co = ['topCo', 'where', 'repCo'].every(id => $(id).dataset.copy === at && $(id).textContent === at) && !$('topCo').hidden; navigator.clipboard.writeText = async t => { out.copied = t === at; }; $('topCo').click(); await W(50); out.said = /copied/.test($('msg').textContent);
      const dir = () => TM.camera.position.clone().sub(TM.controls.target).normalize().toArray().map(v => +v.toFixed(3)); TM.job('explore'); iso.click(); await W(1100); out.dir = dir(); out.name = [iso.textContent];
      const q = TM.camera.position.clone().sub(TM.controls.target); q.z *= 0.6; TM.camera.position.copy(TM.controls.target).add(q); TM.controls.update(); TM.requestRender(); await W(300); out.name.push(iso.textContent); iso.click(); await W(1100); out.name.push(iso.textContent);
      const P = JSON.parse(TM.projectJson()); out.saved = P.segs.view; document.querySelector('#view [data-v="persp"]').click(); await W(300); P.segs.view = 'axo'; TM.openProject(JSON.stringify(P)); return out;
    });
    await wait(300); await built(p); await p.waitForFunction(() => !TM.applying); r.old = await p.evaluate(() => document.querySelector('#view .on').dataset.v);
    ok(r.co && r.copied && r.said && r.dir.map(Math.abs).every(v => Math.abs(v - 0.577) < 0.002) && r.name.join() === 'Iso,Parallel,Iso' && r.saved === 'iso' && r.old === 'iso', `Site Model: the coordinates are shown and copied, Iso looks from a true isometric direction, a project saved before opens in it ${JSON.stringify(r)}`);
  }
  ok(!errs.length, `Site Model controls: no errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
