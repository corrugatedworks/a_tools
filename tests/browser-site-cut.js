// Browser checks: Site Model, the section along a line that is drawn on the model: two clicks, the widths of the streets, the
// other way of looking, the sheet, the .dxf, the link; the old address of Site Section. The list is in browser.js.
const { ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built } = await place(browser), p = await open(), wait = ms => p.waitForTimeout(ms), tap = q => p.evaluate(q => document.querySelector(q).click(), q);
  await tap('#size [data-v="500"]'); await p.click('#build'); await built(p); await wait(600);
  // A place where a street has a house on both sides; the line crosses it there, 20° off the straight way.
  const L = await p.evaluate(() => {
    const M = TM.M, on = q => M.buildings.some(b => !b.bridge && ATFabric.inside(q, b.outer)), out = [], c = Math.cos(0.35), k = Math.sin(0.35);
    M.lay.roads.filter(r => r.car && !/service|track/.test(r.kind) && !r.tunnel && !r.bridge && !r.area).forEach(r => r.pts.forEach((a, i) => { const b = r.pts[i + 1]; if (!b) return; const l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-t[1] * c + t[0] * k, t[0] * c + t[1] * k];
      for (let v = 5; v < l; v += 5) { const m = [a[0] + t[0] * v, a[1] + t[1] * v], at = d => [m[0] + n[0] * d, m[1] + n[1] * d]; if (Math.max(Math.abs(m[0]), Math.abs(m[1])) > 180) continue; const edge = s => { for (let d = 0; d < 20; d += 0.1) if (on(at(s * d))) return d; return 0; }, x = edge(-1), y = edge(1); if (x > 1 && y > 1 && x + y < 38) out.push({ a: at(-45), b: at(45), w: x + y }); } }));
    const far = l => Math.max(...l.a.map(Math.abs), ...l.b.map(Math.abs)); return out.sort((k, l) => far(k) - far(l))[0];   // the one nearest the middle: a message may lie over the edge of the view
  });
  // The camera stands still: a click is worked out from it, and on a busy computer the turn takes longer than a fixed wait.
  const still = () => p.evaluate(async () => { for (let n = 0, i = 0, was = ''; n < 6 && i < 600; i++) { await new Promise(requestAnimationFrame); const c = TM.camera, now = [...c.position.toArray(), ...c.quaternion.toArray(), c.zoom].join(); n = now === was ? n + 1 : 0; was = now; } });
  const click = async ([x, y]) => { await still(); const s = await p.evaluate(([x, y]) => { const v = TM.camera.position.clone().set(x, y, ATTerrain.at(TM.M.T, x, y) - TM.M.zRef).project(TM.camera), r = TM.renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y]); await p.mouse.click(...s); await wait(350); };
  const see = () => p.evaluate(() => { const F = TM.cutFrame(), $ = id => document.getElementById(id); return { free: F.free, a: F.a, b: F.b, len: F.u1, q: F.q, look: F.look, line: $('secLine').value, on: document.querySelector('#secDir .on').dataset.v, note: $('vInfo').hidden ? '' : $('vInfo').textContent, msg: $('msg').textContent, streets: TM.streets(F), parts: TM.parts.cut.children.length }; });

  // 15a. Two clicks draw the line; Esc before the second one leaves the usual cut; the line cuts the model and measures the street.
  {
    await tap('#view [data-v="section"]'); await wait(700); await tap('#secDir [data-v="line"]'); await wait(800); const ask = await see(); await click(L.a); const half = await see(); await p.keyboard.press('Escape'); await wait(700); const esc = await see();
    await tap('#secDir [data-v="line"]'); await wait(800); await click(L.a); await click(L.b); await wait(700); const s = await see(), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), st = s.streets.filter(x => x.a < 45 && x.b > 45)[0];
    ok(/where the section starts/.test(ask.msg) && /where the section ends/.test(half.note) && !esc.free && !esc.line && esc.on === 'ns' && s.free && s.on === 'line' && far(s.a, L.a) < 4 && far(s.b, L.b) < 4 && Math.abs(s.len - 90) < 6 && s.parts === 4 && !s.note && st && Math.abs(st.w - L.w) < 1.5 && st.l > 2 && st.r > 2,
      `Site Model, a drawn section: two clicks give a line of ${s.len.toFixed(1)} m seen towards the ${s.look}; Esc leaves the usual cut; the street is ${st && st.w.toFixed(1)} m wide (${L.w.toFixed(1)} m measured), ${st && [st.l, st.r].map(v => v.toFixed(1)).join(' and ')} m high ${errs.slice(0, 2).join(' ')}`);
    // What is drawn lies on the way the eye looks; the other way turns it around.
    const side = () => p.evaluate(() => { const F = TM.cutFrame(), d = new DOMParser().parseFromString(TM.sectionSvg(), 'image/svg+xml'), box = d.documentElement.getAttribute('data-area').split(' ').map(Number), text = d.documentElement.textContent, u = TM.M.buildings.filter(b => b.outer.some(p => F.d(p) > 0) && b.outer.some(p => F.d(p) < 0) && Math.max(...b.outer.map(F.u)) > 0 && Math.min(...b.outer.map(F.u)) < F.u1).length;
      return { bad: !!d.querySelector('parsererror'), mm: box[2], scale: +document.getElementById('pScale').value, len: F.u1, n: d.getElementById('Cut buildings').children.length, u, text, ends: !!d.getElementById('Ends'), off: /display:none/.test(d.getElementById('Widths of the streets').getAttribute('style') || ''), widths: d.getElementById('Widths of the streets').textContent, note: document.getElementById('secStreet').textContent, one: document.getElementById('secNRow').hidden }; });
    await p.evaluate(() => { TM.job('export'); TM.setProg('plan'); }); await tap('[data-for="pWhat"] [data-v="section"]'); await wait(900); const a = await side(); await tap('#secFlipGo'); await wait(500); const f = await see(), b = await side(); await tap('#secFlipGo'); await wait(300);
    await p.evaluate(() => { const e = document.getElementById('secDims'); e.click(); }); await wait(300); const w = await side();
    ok(!a.bad && !b.bad && Math.abs(a.mm - a.len * 1000 / a.scale) < 0.1 && a.scale <= 500 && a.n >= a.u && a.u > 0 && a.ends && a.off && !w.off && /m$/.test(w.widths) && a.one && /Section A–B/.test(a.text) && a.text.includes('seen towards the ' + s.look) && b.text.includes('seen towards the ' + f.look) && Math.abs(f.q[0] + s.q[0]) < 1e-9 && far(f.a, s.b) < 1e-6 && /wide/.test(a.note),
      `Site Model Drawings: the section along the line, true at 1:${a.scale} (${a.mm.toFixed(0)} mm), ${a.n} parts cut, letters at its ends; from the other side towards the ${f.look}; the switch writes the street widths (${w.widths}); "${a.note}"`);
    // Only what stands near the cut; the .dxf in metres; the link and back.
    await tap('[data-for="secDeep"] [data-v="25"]'); await wait(300); await tap('[data-for="pFile"] [data-v="dxf"]'); await wait(300);
    const d = await p.evaluate(() => { const t = TM.sectionDxf().split('\r\n'), F = TM.cutFrame(), x = [], layer = {}; for (let i = 1; i < t.length; i += 2) { if (t[i - 1] === '8') layer[t[i]] = (layer[t[i]] || 0) + 1; if (t[i - 1] === '0' && t[i] === 'VERTEX' && t[i + 2] === 'GROUND') x.push(+t[i + 4]); } return { even: t.length % 2, end: t[t.length - 2], x: [Math.min(...x), Math.max(...x)], layer, see: F.see, go: document.getElementById('dlGo').textContent, link: TM.linkHash() }; });
    const down = p.waitForEvent('download'); await p.click('#dlGo'); const name = (await down).suggestedFilename();
    const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto('https://atools.test/tools/terrain-model/index.html#' + d.link); await built(q); await q.waitForTimeout(1200); const back = await q.evaluate(() => ({ line: document.getElementById('secLine').value, F: TM.cutFrame(), on: document.querySelector('#secDir .on').dataset.v })); await q.close();
    ok(d.end === 'EOF' && Math.abs(d.x[0]) < 0.01 && Math.abs(d.x[1] - s.len) < 0.01 && d.layer.CUT && d.layer.BEHIND && d.layer.LEVELS && d.see === 25 && /\.dxf/.test(d.go) && /-section\.dxf$/.test(name) && back.line === s.line && back.on === 'line' && back.F.see === 25 && far(back.F.a, s.a) < 0.01,
      `Site Model Drawings: the section as a .dxf in metres (${JSON.stringify(d.layer)}), what stands up to 25 m behind it, and the link keeps the line ${errs.slice(0, 2).join(' ')}`);
  }
  // 15b. The slider moves the line sideways; another place has no line. The old address of Site Section opens the section.
  {
    await p.evaluate(() => { TM.job('explore'); const e = document.getElementById('secPos'); e.value = 0.1; e.dispatchEvent(new Event('input', { bubbles: true })); }); const m = await see(), was = await p.evaluate(() => TM.cutFrame(undefined, 0).a), moved = (m.a[0] - was[0]) * m.q[0] + (m.a[1] - was[1]) * m.q[1];
    await p.evaluate(() => TM.forgetLine()); const none = await see(); await p.close();
    const o = await ctx.newPage(); o.on('pageerror', e => errs.push(e.message)); await o.goto('https://atools.test/tools/site-section/index.html'); await o.waitForURL(/terrain-model/); await o.waitForFunction(() => window.TM); await o.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); }); await o.click('#build'); await built(o); await o.waitForTimeout(900);
    const old = await o.evaluate(() => ({ view: document.querySelector('#view .on').dataset.v, box: document.getElementById('secBox').hidden, cut: TM.parts.cut.children.length })); await o.close();
    ok(Math.abs(moved - 0.1 * 250 * 0.98) < 0.01 && !none.free && !none.line && none.on === 'ns' && old.view === 'section' && !old.box && old.cut === 1 && !errs.length, `Site Model: the slider moves the drawn line by ${moved.toFixed(1)} m; the old address of Site Section opens the section after the build ${JSON.stringify(old)} ${errs.slice(0, 2).join(' ')}`);
  }
  await ctx.close();
};
