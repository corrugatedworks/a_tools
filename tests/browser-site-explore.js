// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the Explore page: light, styles, layers, contour lines, place names, the card of a building,
// Undo, the note at a point, measuring. The list of parts is in browser.js.
const { ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built } = await place(browser), p = await open(), wait = ms => p.waitForTimeout(ms);
  await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); document.getElementById('build').click(); }); await built(p); await wait(900);
  const chips = () => p.evaluate(() => [...document.querySelectorAll('#chips .chip span')].map(e => e.textContent)), until = (f, a) => p.waitForFunction(f, a, { timeout: 15000 }).catch(() => {}), card = (what = '') => until(w => { const e = document.getElementById('vInfo'); return !e.hidden && e.innerText.includes(w); }, what), click = q => p.evaluate(q => document.querySelector(q).click(), q);

  // 9a. The light: plain until a day or an hour is chosen; the path of the sun on its own page; the chip takes it back.
  {
    const S = () => p.evaluate(() => ({ dir: TM.sun.position.clone().normalize().toArray().map(v => +v.toFixed(2)), path: TM.parts.paths.visible, rise: document.getElementById('sunRise').textContent, day: document.querySelector('#sunDay .on').textContent }));
    const plain = await S(); await click('[data-tab="sun"]'); const page = await S(); await click('[data-tab="layers"]'); const back = await S();
    await p.evaluate(() => { TM.setTab('sun'); const d = document.getElementById('sunDate'); d.value = d.value.slice(0, 4) + '-05-14'; d.dispatchEvent(new Event('change', { bubbles: true })); const t = document.getElementById('sunTime'); t.value = 15; t.dispatchEvent(new Event('input', { bubbles: true })); TM.setTab('layers'); }); await wait(100);
    const own = await S(), chip = await chips(), link = await p.evaluate(() => TM.linkHash()); await click('[data-do="sunoff"]'); await wait(100); const off = await S(), none = await chips();
    ok(plain.dir.join() === back.dir.join() && !plain.path && page.path && page.dir.join() !== plain.dir.join() && !back.path && own.day === '14 May' && own.dir.join() !== plain.dir.join() && /^Sunrise 05:\d\d, sunset 20:\d\d$/.test(own.rise) && chip.join() === 'Sun on 14 May, 15:00' && /sunDay=05-14/.test(link) && off.dir.join() === plain.dir.join() && off.day === '21 June' && !none.length,
      `Site Model, the light: plain at first, the sun and its path on the Sun page, any day (${own.day}, ${own.rise}) with the chip "${chip}", which goes back ${JSON.stringify({ plain, off, link: link.slice(0, 200) })}`);
  }
  // 9b. The styles, the contour lines, the picture under a map, what the model does not have.
  {
    const r = await p.evaluate(async () => {
      const out = {}, W = ms => new Promise(q => setTimeout(q, ms)), $ = id => document.getElementById(id), st = v => document.querySelector(`#style [data-v="${v}"]`).click(), P = TM.parts;
      st('ink'); await W(400); out.ink = [P.lines.visible, P.lines.children.length, P.buildings.material.type, TM.renderer.shadowMap.enabled, $('sShadow').disabled, document.querySelector('[data-for="sShadow"]').disabled];
      st('wood'); await W(400); out.wood = [P.lines.visible, P.buildings.material.vertexColors, TM.renderer.shadowMap.enabled, $('sShadow').disabled]; st('clay'); await W(200);
      const lit = () => [document.querySelector('#ciSel .on').dataset.v, $('cInt').hidden]; out.auto = [...lit(), TM.M.interval]; document.querySelector('#ciSel [data-v="10"]').click(); await W(200); out.ten = [...lit(), $('cInt').value]; document.querySelector('#ciSel [data-v="more"]').click(); await W(50); out.more = lit(); $('cInt').value = '20'; $('cInt').dispatchEvent(new Event('change', { bubbles: true })); await W(50); out.twenty = [...lit(), $('cInt').value];
      TM.layer('slope'); await W(200); out.under = [$('underBox').hidden]; $('under').value = 60; $('under').dispatchEvent(new Event('input', { bubbles: true })); await W(200); out.under.push($('underV').textContent, JSON.parse(TM.projectJson()).settings.under); document.querySelector('[data-do="layoff"]').click(); await W(100); out.under.push($('mapOn').value, $('under').value);
      out.metro = (TM.M.lay.metro || []).length; $('vx').value = 2; $('vx').dispatchEvent(new Event('input', { bubbles: true })); await W(400); out.vx = $('chips').textContent; $('viewHome').click(); await W(800); out.home = [$('vx').value, $('cInt').value, $('chips').textContent]; TM.undo(); await W(800); out.again = [$('vx').value, $('cInt').value]; $('viewHome').click(); await W(700); return out;
    });
    ok(r.ink.join() === 'true,3,MeshBasicMaterial,false,true,true' && r.wood.join() === 'false,true,true,false', `Site Model styles: the line drawing has edges and no shadows (the switch is off for it), the wood model has wood tones and shadows ${JSON.stringify([r.ink, r.wood])}`);
    ok((['0', '2', '5', '10'].includes(String(r.auto[2])) ? r.auto[0] === String(r.auto[2]) : r.auto[0] === 'more') && r.ten.join() === '10,true,10' && r.more.join() === 'more,false' && r.twenty.join() === 'more,false,20', `Site Model contour lines: the first step fits the ground (${r.auto[2]} m), a button takes another, More opens the whole list ${JSON.stringify([r.auto, r.ten, r.more, r.twenty])}`);
    ok(r.under.join() === 'false,60 %,60,,0' && /Ground raised × 2/.test(r.vx) && r.home.join() === '1,auto,' && r.again.join() === '2,20', `Site Model layers: the satellite picture under a map is set and saved, the chip says the ground is raised, Default view and its Undo ${JSON.stringify(r)}`);
    await click('#sMetro'); await until(() => !document.getElementById('sMetro').checked || TM.M.lay.metro.length); const metro = await p.evaluate(() => [document.getElementById('sMetro').checked, (TM.M.lay.metro || []).length]);
    ok(metro[0] === (metro[1] > 0), `Site Model layers: the metro switch goes back by itself where there is no metro (${metro})`);
  }
  // 9c. The card of a building: name, height by steps, metres and floors, one Undo for everything, Reset; the notes.
  {
    const spot = await p.evaluate(async () => { const { hitOn } = await import('./app/view.js'), M = TM.M, V = TM.camera.position.constructor, c = document.querySelector('#stage canvas.gl').getBoundingClientRect();
      for (const b of M.buildings) { if (!TM.editable(b) || b.z1 - b.z0 < 6) continue; const m = ATTerrain.interiorPoint(b.outer), q = new V(m[0], m[1], b.z0 - M.zRef + b.z1 - b.z0).project(TM.camera), x = c.left + (q.x + 1) / 2 * c.width, y = c.top + (1 - q.y) / 2 * c.height;
        if (x < c.left + 350 || x > c.right - 450 || y < c.top + 100 || y > c.bottom - 150 || document.elementFromPoint(x, y).className !== 'gl') continue; const h = hitOn({ clientX: x, clientY: y }); if (h && h.b && h.b.gid === b.gid && Math.hypot(h.p.x - m[0], h.p.y - m[1]) < 1) return { x, y, h: b.z1 - b.z0, gid: b.gid }; } return null; });
    const C = () => p.evaluate(() => ({ text: document.getElementById('vInfo').innerText, h: +document.getElementById('beM').value, f: +document.getElementById('beF').value, undo: !document.getElementById('beUndo').hidden, reset: !document.getElementById('beReset').hidden, n: Object.keys(TM.edits).length, row: document.getElementById('nh').hidden ? '' : document.querySelector('#nh small').textContent }));
    if (!spot) { ok(false, 'Site Model card: no building to click'); } else {
      await p.mouse.click(spot.x, spot.y); await card(); const a = await C(); await p.click('#vInfo [aria-label="One metre higher"]'); const b = await C(); await p.click('#vInfo [aria-label="One floor more"]'); const c = await C(); await p.fill('#beF', '2'); await p.press('#beF', 'Enter'); const d = await C();
      await p.click('#beUndo'); const e = await C(); await p.click('#beReset'); const f = await C(); await p.keyboard.press('Escape'); await p.keyboard.press('Control+z'); await until(() => Object.keys(TM.edits).length === 1);
      const g = await p.evaluate(() => ({ n: Object.keys(TM.edits).length, msg: document.getElementById('msg').textContent, shut: document.getElementById('vInfo').hidden })); await click('#nhReset'); const n = await p.evaluate(() => Object.keys(TM.edits).length); await p.keyboard.press('Control+z');  const m = await p.evaluate(() => Object.keys(TM.edits).length); await click('#nhReset');
      ok(/The height (comes|is)/.test(a.text) && /above the sea/.test(a.text) && !a.reset && Math.abs(b.h - a.h - 1) < 0.06 && Math.abs(c.h - b.h - 3) < 0.06 && d.h === 6 && d.f === 2 && /You changed this height\. It was/.test(d.text) && d.row === 'You changed the height of 1 building.' && e.h === c.h && f.h === a.h && f.n === 0 && g.shut && g.n === 1 && /high again/.test(g.msg) && n === 0 && m === 1,
        `Site Model card: "${a.text.split('\n').filter(Boolean).slice(0, 2).join(', ')}", ${a.h} m, one metre ${b.h}, one floor ${c.h}, two floors ${d.h}, Undo ${e.h}, Reset ${f.h}; Ctrl+Z works with the card closed ("${g.msg}"), Reset all too ${JSON.stringify({ g, n, m })}`);
    }
    // A note at a point follows the point; measuring asks for the second point; with a map on, the note has its value.
    // (the points lie on the ground as it is seen: a point on the side of a building is on its outline, not inside it)
    const q = await p.evaluate(async () => { const { hitOn } = await import('./app/view.js'); TM.layer('elev'); const M = TM.M, V = TM.camera.position.constructor, c = document.querySelector('#stage canvas.gl').getBoundingClientRect(), out = [];
      for (let k = 0; k < 400 && out.length < 2; k++) { const x = c.left + 380 + (k * 37 % 500), y = c.top + 200 + (k * 53 % 400), on = hitOn({ clientX: x, clientY: y }), h = on && !on.b && on.p; if (h && h.z >= 0 && Math.abs(h.x) < M.half * 0.95 && Math.abs(h.y) < M.half * 0.95 && !M.buildings.some(b => ATFabric.inside([h.x, h.y], b.outer)) && document.elementFromPoint(x, y).className === 'gl' && (!out.length || Math.hypot(out[0][0] - x, out[0][1] - y) > 60)) out.push([x, y]); } return out; });
    const N = () => p.evaluate(() => { const e = document.getElementById('vInfo'), r = e.getBoundingClientRect(); return { t: e.hidden ? '' : e.innerText, c: e.className, x: r.left + r.width / 2, y: r.bottom }; });
    await p.mouse.click(...q[0]); await card(); await wait(300); const g0 = await N(); await p.evaluate(() => { TM.camera.position.x += 60; TM.controls.update(); }); await wait(500); const g1 = await N(); await p.evaluate(() => TM.refit(true)); await wait(800);
    await click('#measureBtn'); await p.mouse.click(...q[0]); await card('second'); const m0 = await N(); await p.mouse.click(...q[1]); await card('on the plan'); const m1 = await N(); await click('#measureBtn'); await click('[data-do="layoff"]');
    ok(/pin/.test(g0.c) && /(Ground, [\d.-]+ m above the sea|The sea)/.test(g0.t) && /Elevation: /.test(g0.t) && Math.hypot(g1.x - g0.x, g1.y - g0.y) > 3 && m0.t === 'Now click the second point.' && /m on the plan/.test(m1.t) && /Slope \d+ %, [\d.]+ m (up|down)/.test(m1.t),
      `Site Model notes: the ground under a click with the value of the map (${g0.t.replace(/\n+/g, ' | ')}), the note moves with its point; Measure: ${m1.t.replace(/\n+/g, ' | ')}`);
  }
  // 9e. The report: the figures at the top, the highlights say what the numbers say, the bars, people (its source is offline here: Retry), your parcel.
  {
    const r = await p.evaluate(async () => {
      const M = TM.M, $ = id => document.getElementById(id), T = id => $(id).textContent, b = M.buildings.find(TM.editable), again = () => { TM.setHeight(b, (b.height || 5) + 1); return [...document.querySelectorAll('#matters b')].map(e => e.textContent); };
      document.querySelector('[data-job="report"]').click(); const keep = [M.rep.classes, M.rep.aspects, M.site.lat], out = { bars: [...document.querySelectorAll('#slopeBars div')].map(d => d.lastElementChild.textContent), sum: Math.round(100 * M.rep.classes.reduce((a, v) => a + v, 0)), nums: T('nums'), more: T('numsMore'), people: T('context'), retry: !!$('context').querySelector('button'), dq: document.querySelectorAll('#dq .dq-row .dq-pill').length, figs: [...document.querySelectorAll('.fig h3')].map(e => e.textContent), drawn: document.querySelectorAll('#figCut svg path').length, cover: document.querySelectorAll('#figCover .cov i').length, sun: !!document.querySelector('#figSun .sunp path'), bad: /NaN|undefined/.test(document.querySelector('#figCut').innerHTML + $('figSun').innerHTML) };
      const S8 = k => { const a = new Array(9).fill(0.05); a[k] = 0.6; return a; };
      M.rep.classes = [0.1, 0.1, 0.1, 0.1, 0.6]; M.rep.aspects = S8(4); out.steep = again(); out.south = T('matters'); M.site.lat = -M.site.lat; out.flip = (again(), T('matters')); M.site.lat = keep[2];
      M.rep.classes = [0.9, 0.1, 0, 0, 0]; M.rep.aspects = [0, 0, 0, 0, 0, 0, 0, 0, 1]; out.flat = again(); [M.rep.classes, M.rep.aspects] = keep;
      M.parcel = { area: 1234, ring: [] }; again(); out.parcel = T('nums'); M.parcel = null; M.people = { square: 4633, near: 40 }; again(); out.folk = T('nums'); TM.resetEdits(); document.querySelector('[data-job="explore"]').click(); return out;
    });
    ok(r.bars.length === 5 && r.bars.every(t => /^\d+ %$/.test(t)) && Math.abs(r.sum - 100) <= 1 && /Buildings/.test(r.nums) && /Average slope/.test(r.more) && r.dq >= 6 && r.figs[0] === 'The ground, west to east' && r.figs.at(-1) === 'Sun and wind' && r.drawn > 3 && r.sun && !r.bad && (!r.cover || r.figs[1] === 'Ground cover') && /could not be loaded/.test(r.people) && r.retry && r.steep.includes('The ground is very steep.') && /mostly south\..*good for winter sun/.test(r.south) && /mostly south\..*little sun in winter/.test(r.flip) && r.flat.includes('The ground is almost flat.') && !r.flat.some(t => /slopes face/.test(t)) && /m²Your parcel/.test(r.parcel) && /4,600People in the square/.test(r.folk) && /Under 100People within 1 km/.test(r.folk),
      `Site Model report: the figures, the highlights follow the ground, the sun and the side of the world, people with Retry, the parcel ${JSON.stringify(r)}`);
  }
  // 9f. Export: the size said before a download is close to the size of the file; the plan on its paper; changed heights.
  {
    const r = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), W = ms => new Promise(q => setTimeout(q, ms)), out = {}, b = TM.M.buildings.find(TM.editable), O = URL.createObjectURL; let size = 0; URL.createObjectURL = x => { size = x.size; return O.call(URL, x); };
      document.querySelector('[data-job="export"]').click(); out.plain = $('expNote').hidden; out.own = b.height; TM.setHeight(b, out.own + 7); await W(50); out.note = $('expNote').hidden ? '' : $('expNote').textContent; TM.resetEdits();
      document.querySelector('[data-prog="other"]').click(); for (const k of ['obj', 'glb', 'dae', 'dxf']) { document.querySelector(`[data-fmt="other"] [data-v="${k}"]`).click(); await W(50); const x = document.querySelector(`[data-x="${k}"]`); out[k] = [$('dlMb').textContent, $('dlGo').textContent.includes('.' + k)]; x.click(); while (x.disabled) await W(50); out[k].push(+(size / 1e6).toFixed(2)); }
      TM.setProg('plan'); await W(50); const t = () => $('planNote').textContent; out.plan = [t()]; for (const v of ['A4', 'A1']) { document.querySelector(`[data-for="pPaper"] [data-v="${v}"]`).click(); await W(50); out.plan.push(t()); } document.querySelector('[data-for="pPaper"] [data-v="A2"]').click(); URL.createObjectURL = O; TM.setProg(null); document.querySelector('[data-job="explore"]').click(); return out;
    });
    const near = ([t, named, mb]) => named && (/under/.test(t) ? mb < 1.3 : (v => v < 2 * mb && v > mb / 2)(+t.match(/\d+/)[0]));
    ok(r.plain && r.note === 'The files have the height you changed on 1 building.' && [r.obj, r.glb, r.dae, r.dxf].every(near) && /^25 × 25 cm.*1:2000\D.*A3/.test(r.plan[0]) && /A4/.test(r.plan[1]) && /^50 × 50 cm.*1:1000\D.*A1/.test(r.plan[2]),
      `Site Model export: the size said before the download, the plan on its paper, the note on changed heights ${JSON.stringify(r)}`);
  }
  // 9g. One number of buildings everywhere: the parts of one building are one, a wall and a bridge are none.
  {
    const r = await p.evaluate(async () => {
      const M = TM.M, W = ms => new Promise(q => setTimeout(q, ms)), $ = id => document.getElementById(id), [a, b, c, d] = M.buildings.filter(TM.editable), keep = [a, b, c, d].map(x => ({ grp: x.grp, wall: x.wall, bridge: x.bridge })), num = t => +t.replace(/,/g, ''), n0 = M.buildings.filter(x => !x.wall && !x.bridge).length;
      const see = async () => {
        TM.job('export'); await W(50); TM.setProg('rhino'); await W(80); const box = document.getElementById('modelNote'), out = { exp: num((/([\d,]+)\s*buildings/.exec(box ? box.textContent : '') || [])[1] || '') }; TM.setProg(null);
        TM.setHeight(d, (d.height || 5) + 1); await W(50); TM.resetEdits(); await W(50); TM.job('report'); await W(80); out.rep = num((/([\d,]+)Buildings/.exec([...document.querySelectorAll('#nums .stat')].map(e => e.textContent).filter(t => /Buildings$/.test(t)).join()) || [])[1] || '');
        $('aboutModel').click(); await W(80); out.about = num((/It has ([\d,]+) building/.exec($('dlg').textContent) || [])[1] || ''); out.of = num((/out of ([\d,]+)/.exec($('dlg').textContent) || [])[1] || ''); $('dlg').close(); const F = JSON.parse(TM.geoJson()).features.map(f => f.properties); out.gis = new Set(F.filter(f => f.bld_no).map(f => f.bld_no)).size; out.parts = F.filter(f => f.bld_no).length; return out;
      };
      const plain = await see(); a.grp = b.grp = { pieces: [a, b], main: a }; c.wall = true; const joined = await see(); [a, b, c, d].forEach((x, i) => Object.assign(x, keep[i])); await see(); TM.job('explore'); return { n0, plain, joined };
    });
    const one = q => q.exp > 0 && [q.rep, q.about, q.of, q.gis].every(v => v === q.exp);
    ok(one(r.plain) && one(r.joined) && r.joined.exp === r.plain.exp - 2 && r.joined.parts === r.joined.gis + 1 + (r.plain.parts - r.plain.gis), `Site Model: Export, the Report, About this model and the GIS files count the same buildings, also with a building of two parts and a wall ${JSON.stringify(r)}`);
  }
  // 9d. On a phone the card opens in the panel, with a way back.
  {
    await p.setViewportSize({ width: 390, height: 844 }); await wait(700);
    await p.evaluate(() => TM.refit(true)); await wait(1500);
    const at = await p.evaluate(() => { const M = TM.M, c = document.querySelector('#stage canvas.gl').getBoundingClientRect(); for (let k = 0; k < 900; k++) { const x = c.left + 60 + (k * 37 % 270), y = c.top + 90 + (k * 53 % Math.max(60, c.height - 190)), h = TM.hitAt({ clientX: x, clientY: y }), b = h && M.buildings.find(m => ATFabric.inside([h.x, h.y], m.outer)); if (b && TM.editable(b) && document.elementFromPoint(x, y).className === 'gl') return [x, y]; } return null; });
    if (at) await p.mouse.click(...at); await card();
    const c = await p.evaluate(() => { const e = document.getElementById('vInfo'); return { in: e.parentElement.id, seen: e.offsetParent !== null, others: [...document.querySelectorAll('#body>:not(#vInfo)')].some(x => x.offsetParent), back: !!e.querySelector('.back'), wide: document.documentElement.scrollWidth <= innerWidth }; }); await click('#vInfo .back'); const d = await p.evaluate(() => [document.getElementById('vInfo').hidden, document.querySelector('[data-page="explore"]').offsetParent !== null]);
    ok(c.in === 'body' && c.seen && !c.others && c.back && c.wide && d.every(Boolean), `Site Model on a phone: the card of a building is in the panel and goes back to it ${JSON.stringify([c, d])}`);
  }
  ok(!errs.length, `Site Model Explore: no errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
