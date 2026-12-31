// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the pages where something is made: 3D print, laser cutter, Drawings (plan, section, this
// view) and the Linework look. The list is in browser.js.
const { ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built } = await place(browser), p = await open(), wait = ms => p.waitForTimeout(ms);
  await p.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.querySelector('#detail [data-v="201"]').click(); TM.build(); }); await wait(200); await built(p);
  const text = id => p.evaluate(i => document.getElementById(i).innerText.replace(/\s+/g, ' ').trim(), id), page = async g => { await p.evaluate(g => { TM.job('export'); TM.setProg(g); }, g); await wait(500); };
  const tap = async s => { await p.evaluate(s => document.querySelector(s).click(), s); await wait(400); }, type = async (id, v) => { await p.evaluate(([id, v]) => { const i = document.querySelector(`#panel input[type=number][data-for="${id}"]`); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]); await wait(600); };

  // 11a. 3D print: the size by the button follows the scale, a typed scale is kept, the print has its own heights, the
  // parts of the print follow the material, and the i tells the rest.
  {
    await page('print'); await type('xStl', 5000); const a = await text('printNote'); await type('xStl', 2500); const b = await text('printNote'), v = await p.evaluate(() => document.getElementById('xStl').value);
    const h = await p.evaluate(() => { const z = s => TM.printParts(TM.printOpts().scale, TM.printOpts()).size[2], a = z(), vx = document.getElementById('vx').value; document.querySelector('[data-for="xVx"] [data-v="2"]').click(); const b = z(), same = document.getElementById('vx').value === vx; document.querySelector('[data-for="xVx"] [data-v="1"]').click(); return { a, b, same }; });
    const go = () => text('dlGo'), one = await go(); await tap('[data-fmt="print"] [data-v="stl"]'); const two = await go(); await tap('[data-fmt="print"] [data-v="3mf"]');
    await tap('#dlInfo'); const more = await p.evaluate(() => { const d = document.querySelector('dialog[open]'), t = d ? d.innerText : ''; if (d) d.querySelector('[data-close]').click(); return t; });
    ok(/^100 × 100/.test(a) && /^200 × 200/.test(b) && v === '2500' && h.b > h.a + 0.5 && h.same && /\.3mf/.test(one) && /\.stl/.test(two) && more.length > 200, `Site Model 3D print page: "${a}", typed 1:2500 "${b}", heights of the print only ${h.a.toFixed(1)} to ${h.b.toFixed(1)} mm, "${one}" and "${two}", ${more.length} letters behind the i`);
  }
  // 11b. Laser cutter: numbers by the button, a warning when plates do not fit the sheet, the files of the .zip.
  {
    await page('laser'); await wait(1600); const a = await text('lInfo'), go = await text('dlGo'); await type('lScale', 250); await wait(1500); const b = await text('lInfo');
    ok(/plates/.test(a) && /500 × 500 mm/.test(a) && /\.zip/.test(go) && b !== a && /larger|divided|split|sheet/i.test(b), `Site Model laser page: "${a}", "${go}"; at 1:250 "${b}"`); await type('lScale', 2500);
  }
  // 11c. Drawings: a preview of the sheet, a typed scale with a warning when it is larger than the paper, a section drawn to
  // scale where the cut stands, and the picture of the view.
  {
    await page('plan'); await tap('[data-for="pWhat"] [data-v="plan"]'); await wait(1200); const prev = () => p.evaluate(() => { const i = document.getElementById('sheetImg'); return i.complete && i.naturalWidth > 10 ? i.src : ''; }), p1 = await prev(), n1 = await text('planNote');
    await type('pScale', 300); await wait(900); const n2 = await text('planNote'), p2 = await prev(); await tap('[data-for="pPaper"] [data-v="A0"]'); await tap('[data-scales="pScale"] button'); await tap('[data-for="pPaper"] [data-v="A2"]');
    await tap('[data-for="pWhat"] [data-v="section"]'); await wait(1200);
    const s = await p.evaluate(() => {
      const $ = i => document.getElementById(i), at = v => { $('secPos').value = v; $('secPos').dispatchEvent(new Event('input')); return new DOMParser().parseFromString(TM.sectionSvg(), 'image/svg+xml'); }, scale = +$('pScale').value;
      const read = d => { const g = d.getElementById('Cut ground'), box = d.documentElement.getAttribute('data-area').split(' ').map(Number), n = id => d.getElementById(id).children.length; return { bad: !!d.querySelector('parsererror'), box, ground: g.innerHTML, cut: n('Cut buildings'), behind: n('Behind the cut'), text: d.documentElement.textContent, roofs: n('Heights of the buildings'), strip: !!d.getElementById('Plan with the cut'), bare: ['Levels', 'Heights of the buildings', 'Metres'].every(i => /display:none/.test(d.getElementById(i).getAttribute('style'))) && !/text/.test(g.innerHTML + d.getElementById('Behind the cut').innerHTML) && g.getAttribute('fill') === 'none' }; };
      const a = read(at(0)), b = read(at(0.5)); document.querySelector('#secDir [data-v="ew"]').click(); const c = read(at(0)); document.querySelector('#secDir [data-v="ns"]').click();
      // Every building of the model that the line goes through is cut, at its true width.
      const M = TM.M, hit = M.buildings.filter(b => { const y = b.outer.map(q => q[1]); return Math.min(...y) < 0 && Math.max(...y) > 0; }).length; at(0);
      return { a, b, c, hit, scale, mm: 1000 * 500 / scale, view: document.querySelector('#view .on, #view [aria-pressed="true"]').dataset.v, png: document.querySelector('[data-for="pFile"] [data-v="png"]').hidden };
    });
    const n3 = await text('planNote'), go = await text('dlGo'); await tap('[data-for="pFile"] [data-v="svg"]'); const goS = await text('dlGo'); await tap('[data-for="pFile"] [data-v="pdf"]'); await tap('[data-for="pWhat"] [data-v="view"]'); const n4 = await text('planNote'), goV = await text('dlGo'); await tap('[data-for="pWhat"] [data-v="plan"]');
    ok(p1 && p2 && p1 !== p2 && !/does not fit on this paper/.test(n1) && /1:300/.test(n2) && /does not fit on this paper/.test(n2) && !s.a.bad && Math.abs(s.a.box[2] - s.mm) < 0.1 && s.a.cut >= s.hit && s.hit > 0 && s.a.behind > 50 && s.a.roofs > 0 && s.a.strip && s.a.bare && /A3/.test(n1) && s.a.ground !== s.b.ground && /towards the north/.test(s.a.text) && /towards the east/.test(s.c.text) && s.view === 'section' && !s.png && /section/.test(n3) && /\.pdf/.test(go) && /\.svg/.test(goS) && /pixels/.test(n4) && /\.png/.test(goV),
      `Site Model Drawings: preview of the sheet; the smallest paper that holds the plan; the section with its ground as one line, no text in the drawing (${s.a.roofs / 2} building heights and the levels on layers that are off) and the plan with the cut over it; "${n1}"; "${n2}"; section ${s.a.box[2]} mm wide at 1:${s.scale}, ${s.a.cut} parts cut for ${s.hit} buildings on the line, ${s.a.behind} pieces behind, moves and turns with the cut; "${n3}"; "${n4}"`);
  }
  // 11c. Drawings: the switches for shadows and scale marks start from Look and Sun, count for the drawing only, and the
  // screen goes back to them however the page is left.
  {
    await page('plan'); await tap('[data-for="pWhat"] [data-v="view"]');
    const r = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), W = () => new Promise(q => setTimeout(q, 300)), tap = async q => { document.querySelector(q).click(); await W(); };
      const seen = () => `${+TM.renderer.shadowMap.enabled}${+TM.parts.frame.visible}`, set = () => `${+$('sShadow').checked}${+$('sGrid').checked}`, own = () => `${+$('pShadow').checked}${+$('pGrid').checked}`;
      const off = async () => { await tap('#pShadow'); await tap('#pGrid'); }, what = v => tap(`[data-for="pWhat"] [data-v="${v}"]`), out = { start: own() + seen(), exits: {} };
      await off(); out.view = own() + seen() + set();
      const raw = await TM.projectJson(), P = typeof raw === 'string' ? JSON.parse(raw) : raw; out.saved = P.settings.sShadow === true && P.settings.sGrid === true;
      await what('plan'); const svg = TM.planSvg(); out.plan = own() + seen() + [/id="Shadows"/.test(svg), /Ticks on the frame/.test(svg)].map(Number).join('');
      const leave = { section: [() => what('section'), () => what('view')], sun: [() => what('sun'), () => what('view')], programs: [() => tap('[data-do="progs"]'), async () => { TM.setProg('plan'); await W(); }], job: [async () => { TM.job('explore'); await W(); }, async () => { TM.job('export'); TM.setProg('plan'); await W(); }], closed: [() => tap('#shut'), () => tap('#shut')] };
      for (const [name, [go, back]] of Object.entries(leave)) { await what('view'); await off(); await go(); const gone = seen(); await back(); await what('view'); out.exits[name] = gone + own() + seen(); }
      await what('plan'); await tap('#style [data-v="clay"]'); return out;
    });
    ok(r.start === '1111' && r.view === '000011' && r.saved && r.plan === '001100' && Object.values(r.exits).every(v => v === '111111'), `Site Model Drawings: the switches for shadows and scale marks count for the drawing only, and leaving puts the screen back (${JSON.stringify(r)})`);
  }
  // 11c. Drawings: the style is chosen here too, and the names can be left off the sheet.
  {
    await page('plan'); await tap('[data-for="pWhat"] [data-v="plan"]');
    const r = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), W = () => new Promise(q => setTimeout(q, 200)), tap = async q => { document.querySelector(q).click(); await W(); }, on = q => document.querySelector(q + ' button.on')?.dataset.v;
      const places = TM.M.places; TM.M.places = [{ x: 0, y: 0, name: 'Checked Square', tier: 1 }]; const sheet = () => new DOMParser().parseFromString(TM.planSvg(), 'image/svg+xml').documentElement.textContent;
      const was = on('#style'); await tap('#drawStyle [data-v="wood"]'); const look = on('#style'), wood = TM.planSvg(); await tap('#style [data-v="atlas"]'); const back = on('#drawStyle'), atlas = TM.planSvg(); await tap(`#style [data-v="${was}"]`);
      const a = sheet(); await tap('#pNames'); const b = sheet(); await tap('#pNames'); TM.M.places = places;
      await tap('[data-for="pWhat"] [data-v="section"]'); const hidden = $('pNamesRow').hidden; await tap('[data-for="pWhat"] [data-v="plan"]');
      return { look, back, differ: wood !== atlas, a: a.includes('Checked'), b: b.includes('Checked'), kept: /site model/i.test(b) && /OpenStreetMap/.test(b), hidden };
    });
    ok(r.look === 'wood' && r.back === 'atlas' && r.differ && r.a && !r.b && r.kept && r.hidden, `Site Model Drawings: the style follows Look both ways, names can be left off: ${JSON.stringify(r)}`);
  }
  // 11c. Several sections on one sheet, with the plan over them and without it; the paper follows, and stays when chosen.
  {
    const r = await p.evaluate(async () => {
      const $ = id => document.getElementById(id), W = ms => new Promise(q => setTimeout(q, ms)), tap = q => document.querySelector(q).click(); TM.job('export'); TM.setProg('plan'); const was = [$('pOwn').value, $('pPaper').value]; $('pOwn').value = ''; tap('[data-for="pWhat"] [data-v="section"]'); await W(300);
      const read = () => { const d = new DOMParser().parseFromString(TM.sectionSvg(), 'image/svg+xml'), box = d.documentElement.getAttribute('data-area').split(' ').map(Number), page = d.documentElement.getAttribute('viewBox').split(' ').map(Number), ids = [...d.querySelectorAll('g[id^="Cut ground"]')].map(g => g.id), strip = d.getElementById('Plan with the cut');
        return { bad: !!d.querySelector('parsererror'), ids, w: box[2], want: 1000 * 2 * TM.M.half / +$('pScale').value, inside: box[1] > 10 && box[1] + box[3] < page[3] - 10, strip: !!strip, lines: strip ? strip.querySelectorAll('path[stroke-dasharray="6 1.5 1 1.5"]').length : 0, paper: $('pPaper').value + ' ' + $('pOrient').value, note: $('planNote').innerText.replace(/\s+/g, ' ') }; };
      const out = {}; for (const [k, n, plan] of [['one', 1, true], ['bare', 1, false], ['three', 3, true], ['stack', 3, false]]) { tap(`[data-for="secN"] [data-v="${n}"]`); if ($('secPlan').checked !== plan) $('secPlan').click(); await W(250); out[k] = read(); }
      const own0 = $('pOwn').value; $('secPlan').click(); tap('[data-for="pPaper"] [data-v="A3"]'); tap('[data-for="pOrient"] [data-v="landscape"]'); await W(250); $('pScale').value = 2000; out.small = read(); out.scale = +$('pScale').value; tap('[data-for="secN"] [data-v="5"]'); await W(250); out.kept = $('pPaper').value + ' ' + $('pOrient').value; out.own = [own0, JSON.parse(TM.projectJson()).settings.pOwn]; tap('[data-for="secN"] [data-v="1"]'); tap('[data-for="pWhat"] [data-v="plan"]'); tap(`[data-for="pPaper"] [data-v="${was[1]}"]`); $('pOwn').value = was[0]; return out;
    }), all = ['one', 'bare', 'three', 'stack'].map(k => r[k]);
    ok(all.every(o => !o.bad && o.inside && Math.abs(o.w - o.want) < 0.1) && r.one.ids.join() === 'Cut ground' && r.three.ids.length === 3 && r.stack.ids.length === 3 && r.one.lines === 1 && r.three.lines === 3 && !r.bare.strip && !r.stack.strip && /3 sections/.test(r.three.note) && !r.small.strip && r.kept === 'A3 landscape' && r.own.join() === ',po',
      `Site Model Drawings: one or three sections, true to scale, with the plan and a line at each cut or without it (${all.map(o => o.paper).join(', ')}); a chosen paper stays: ${r.kept}, "${r.small.note}" ${JSON.stringify(r.own)}`);
  }
  // 11c2. Nothing of the print stands out over the side of the block: thin huts on the edge, which are made thicker, and trees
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
    ok(e.round === false && e.huts === 3 && e.widths.every(w => w >= 0.75) && e.over.length >= 6 && e.over.every(([, v]) => v < 0.1) && e.over.filter(([n]) => n !== 'Ground').every(([, v]) => v < 0.02) && e.trees[0] && e.trees[1] === 1 && e.green > 0 && !e.crumb && !e.open && e.items === 1 && e.parts >= 4 && e.edges < 0.01,
      `Site Model 3D print: nothing stands out over the edge, no crumbs of green, one object in the .3mf ${JSON.stringify(e)}`);
  }
  // 11d. Linework: a line where each building meets the ground, trees as outlines only; the outlines go away with the look.
  {
    const l = await p.evaluate(async () => {
      TM.job('explore'); const M = TM.M, keep = M.trees, look = v => document.querySelector(`#style [data-v="${v}"]`).click(), W = ms => new Promise(q => setTimeout(q, ms)); M.trees = [{ x: 0, y: 0, r: 4, h: 9, kind: 'broad' }, { x: 20, y: 0, r: 3, h: 9, kind: 'conifer' }];
      look('ink'); await W(300); const g = TM.parts.lines.children[2].geometry.attributes.position, vx = +document.getElementById('vx').value; let off = 0; for (let i = 0; i < g.count; i += 7) off = Math.max(off, Math.abs(g.getZ(i) - (ATTerrain.at(M.T, g.getX(i), g.getY(i)) - M.zRef) * vx)); const hulls = () => TM.parts.trees.children.filter(o => o.userData.hull).length;
      const out = { n: g.count, off, hulls: hulls(), shapes: TM.parts.trees.children.length }; TM.dress && TM.dress(); out.again = hulls(); look('clay'); await W(300); out.after = hulls(); out.thin = TM.parts.lines.children[0].material.opacity; look('wood'); await W(300); out.lines = TM.parts.lines.visible; M.trees = keep; look('ink'); await W(200); look('clay'); return out;
    });
    ok(l.n > 100 && l.off < 0.1 && l.hulls > 0 && l.shapes === 2 * l.hulls && l.again === l.hulls && !l.after && l.thin < 0.4 && !l.lines, `Site Model Linework: the buildings drawn on the ground (${l.n / 2} pieces, ${l.off.toFixed(2)} m above it at most), ${l.hulls} tree shapes with an outline; Clay has thinner lines and no outlines on trees, Wood model has none`);
  }
  // 11e. The marks around the model stand on the sides in front, whatever way it is turned, so that no number covers it.
  {
    const m = await p.evaluate(async () => {
      const W = ms => new Promise(q => setTimeout(q, ms)), on = () => [...new Set(TM.parts.frame.children.filter(o => o.visible).map(o => o.userData.on))].sort().join(' '), out = {};
      const from = async (k, d) => { TM.fit(TM.camera.position.clone().set(...d), 0); await W(400); out[k] = on(); }; document.querySelector('#view [data-v="persp"]').click(); await W(800);
      await from('sw', [-0.6, -0.8, 0.7]); await from('ne', [0.6, 0.8, 0.7]); await from('se', [0.8, -0.6, 0.7]); document.querySelector('#view [data-v="plan"]').click(); await W(900); out.plan = on(); document.querySelector('#view [data-v="persp"]').click(); await W(700); return out;
    });
    ok(m.sw === 'NW S W' && m.ne === 'E N SE' && m.se === 'E S SW' && m.plan === 'S W', `Site Model, metres and heights around the model on the sides in front ${JSON.stringify(m)}`);
  }
  ok(!errs.length, `Site Model, pages where something is made: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
};
