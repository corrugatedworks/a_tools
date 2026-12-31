// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the sheet "Sun before and after": the hours worked out against a sun ray and a box by hand,
// the sheet with and without your building, the day, the link, the old address of Sun Study. The list is in browser.js.
const { kx0, ky0, lat0, lng0, ok, place } = require('./browser-shared.js');

module.exports = async browser => {
  const { ctx, errs, open, built, osm } = await place(browser);
  // The made-up city is random. Your building (17b) stands on empty ground here: in the place of larger buildings it could
  // rightly give sun back, and the check that it takes sun would depend on the random numbers drawn before.
  osm.elements = osm.elements.filter(e => !(e.tags && e.tags.building && (e.geometry || []).some(g => Math.hypot((g.lon - lng0) * kx0, (g.lat - lat0) * ky0) < 45)));
  const p = await open(), wait = ms => p.waitForTimeout(ms), tap = q => p.evaluate(q => document.querySelector(q).click(), q);
  const ready = q => q.waitForFunction(() => window.TM && TM.M && TM.sunNow(), null, { timeout: 60000 }), sheet = q => q.evaluate(() => { const r = TM.sunNow(), s = TM.sunSvg(), t = s.replace(/data:[^"]*/g, ''); return { svg: s, says: TM.sunSays().join(' '), tips: TM.wallAdvice().length, own: r.own.length, day: r.dayH, sum: r.sum, lost: r.lost.length, why: r.why, badAt: (t.match(/.{0,200}(NaN|undefined|Infinity).{0,60}/) || [""])[0], bad: /NaN|undefined|Infinity/.test(t), ok: !new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('parsererror') }; });

  // 17a. A box of 20 by 10 m, 18 m high, on flat ground, and a neighbour of 6 m to the north of it: the hours on the ground
  //      are those of a ray against the two boxes; the walls; the light of an even sky; an open space between them.
  {
    const r = await p.evaluate(async () => {
      const { sunWork } = await import('/tools/terrain-model/app/sunwork.js'), box = (x0, x1, y0, y1, h, mine) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [], z0: 0, z1: h, mine }), mine = box(-10, 10, -5, 5, 18, true), near = box(-8, 8, 15, 25, 6), suns = ATSunWind.positions(41, 0, { Y: 2026, M: 3, D: 21 }, 0, 10), dt = 1 / 6;
      const hours = Array.from({ length: 8760 }, () => 100), zero = hours.map(() => 0), year = { suns: hours.map((_, i) => { const d = new Date(Date.UTC(2025, 0, 1) + i * 36e5 - 18e5), s = ATSun.position(d, 41, 0); return { alt: s.alt, az: s.az, m: d.getUTCMonth() }; }), B: zero, D: hours, G: hours };
      const t0 = performance.now(), o = { T: { n: 3, half: 300, step: 300, z: new Float32Array(9) }, area: [-40, 40, -30, 50], cell: 1, mask: null, now: [near], after: [near, mine], own: [mine], suns, dt, opens: [{ name: 'yard', outer: [[-5, 6], [5, 6], [5, 13], [-5, 13]], holes: [] }], year, least: 2 }, R = sunWork(o), ms = performance.now() - t0;
      // Does the way from (x, y, z) to the sun meet the box?
      const hit = (b, x, y, z, s) => { let t0 = 1e-6, t1 = 1e9; const c = Math.cos(s.alt), d = [c * Math.sin(s.az), c * Math.cos(s.az), Math.sin(s.alt)], lo = [b.outer[0][0], b.outer[0][1], -1], hi = [b.outer[2][0], b.outer[2][1], b.z1], q = [x, y, z]; for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-12) { if (q[i] < lo[i] || q[i] > hi[i]) return false; continue; } const a = (lo[i] - q[i]) / d[i], e = (hi[i] - q[i]) / d[i]; t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e)); } return t0 < t1; };
      let n = 0, sum = 0, worst = 0, bias = 0; for (let j = 0; j < R.ny; j += 3) for (let i = 0; i < R.nx; i += 3) { const v = R.after[j * R.nx + i]; if (Number.isNaN(v)) continue; const x = -40 + i + 0.5, y = 50 - j - 0.5, w = suns.filter(s => !hit(near, x, y, 0.1, s) && !hit(mine, x, y, 0.1, s)).length * dt; n++; sum += Math.abs(v - w); bias += v - w; worst = Math.max(worst, Math.abs(v - w)); }
      const wall = az => R.own.find(f => Math.abs(f.az - az) < 1), kwh = f => f.kwhM.reduce((a, b) => a + b, 0), south = R.lost.find(f => Math.abs(f.az - 180) < 1);
      return { n, mean: sum / n, bias: bias / n, worst, day: R.dayH, south: wall(180).mean, north: wall(0).mean, sky: kwh(wall(180)), skyN: kwh(wall(0)), lost: south && [south.now, south.after], yard: R.opens[0], under: Number.isNaN(R.after[45 * R.nx + 40]) && !Number.isNaN(R.now[45 * R.nx + 40]), ms };
    });
    ok(r.n > 600 && r.mean < 0.12 && Math.abs(r.bias) < 0.08 && r.worst < 1.2 && r.under && Math.abs(r.day - 12) < 0.4, `Site Model, sun: on ${r.n} places the hours are those of a ray against the boxes, ${(r.mean * 60).toFixed(1)} minutes apart on average, ${(r.worst * 60).toFixed(0)} at most (${r.ms.toFixed(0)} ms)`);
    ok(r.south > r.day - 0.8 && r.north < 0.5 && Math.abs(r.sky - 525.6) < 6 && r.skyN < r.sky && r.skyN > 440 && r.lost && r.lost[0] > r.day - 0.8 && r.lost[1] < r.lost[0] - 2 && r.yard.now === 1 && r.yard.meanAfter < 0.6 * r.yard.meanNow, `Site Model, sun: a free south wall gets ${r.south.toFixed(1)} of ${r.day.toFixed(1)} hours and ${r.sky.toFixed(0)} kWh/m² of an even sky, the north wall ${r.north.toFixed(1)} hours; the neighbour goes from ${r.lost && r.lost.map(v => v.toFixed(1)).join(' to ')} hours, the yard from ${r.yard.meanNow.toFixed(1)} to ${r.yard.meanAfter.toFixed(1)}`);
  }
  // 17b. The page: without a building of yours one map; with one, before and after; another day; the link opens the same sheet.
  {
    await tap('#size [data-v="500"]'); await p.click('#build'); await built(p); await wait(600);
    await p.evaluate(() => { TM.job('export'); TM.setProg('plan'); document.querySelector('[data-for="pWhat"] [data-v="sun"]').click(); }); await ready(p); await wait(600); const a = await sheet(p), pa = await p.evaluate(() => ({ draw: !document.getElementById('sunNoMine').hidden, scale: document.getElementById('scaleRow').hidden, note: document.getElementById('sunSays').textContent }));
    ok(a.ok && !a.bad && !a.own && /Hours of sun/.test(a.svg) && !/What is lost/.test(a.svg) && pa.draw && pa.scale && /21 March/.test(pa.note), `Site Model, sun: without a building of yours the sheet shows the sun as it is: "${pa.note.slice(0, 90)}…"`);
    const whole = await p.evaluate(() => { const r = TM.sunNow(); return r.area.map(Math.round); }); ok(whole.every(v => Math.abs(Math.abs(v) - 250) <= 1) && /500 × 500 m|50[01] × 50[01] m/.test(a.svg), `Site Model, sun: without a building of yours the sheet covers the whole chosen area (${whole.join(', ')})`);
    // Draw it: the page of the drawing stays, and no window covers it while the sun is worked out again.
    await tap('#sunDraw'); await wait(900); const st = await p.locator('#stage').boundingBox(), at = () => p.evaluate(() => ({ job: TM.job_, page: !document.getElementById('progPage').hidden, busy: !document.getElementById('busy').hidden })), d0 = await at();
    for (const [x, y] of [[-45, -45], [45, -45], [45, 45], [-45, 45]]) { await p.mouse.click(st.x + st.width / 2 + x, st.y + st.height / 2 + y); await wait(450); }
    await tap('#msg [data-l]'); let shown = false; for (let i = 0; i < 12; i++) { await wait(100); shown = shown || (await at()).busy; } const d1 = await at(); await ready(p); await wait(500); const drawn = await p.evaluate(() => ({ own: TM.mineIn().length, asks: !document.getElementById('sunNoMine').hidden, old: document.getElementById('sheetBox').classList.contains('old') }));
    ok(d0.job === 'export' && d0.page && d1.job === 'export' && d1.page && !shown && drawn.own === 1 && !drawn.asks && !drawn.old, `Site Model, sun: “Draw it” stays in Export and the sun is worked out beside it ${JSON.stringify([d0, d1, shown, drawn])}`);
    await p.evaluate(() => TM.setMine('')); await ready(p);
    await p.evaluate(() => { const L = ATUtm.local(TM.M.site), r = [[-14, -9], [14, -9], [14, 9], [-14, 9]].map(q => { const g = L.ll(q[0], q[1]); return Math.round(g.lat * 1e7) + '.' + Math.round(g.lng * 1e7); }).join('_'); TM.setMine('24~8~d~' + r); }); await ready(p); await wait(700); const b = await sheet(p);
    await tap('[data-for="sunOn"] [data-v="12-21"]'); await ready(p); await wait(700); const c = await sheet(p), link = await p.evaluate(() => TM.linkHash());
    ok(b.ok && !b.bad && b.own === 4 && /What is lost/.test(b.svg) && /Your walls in numbers/.test(b.svg) && b.sum.after < b.sum.now && b.tips >= 1 && /weather of last year/.test(b.why) && c.ok && !c.bad && c.day < b.day - 2 && /21 December/.test(c.says), `Site Model, sun: your building takes the ground from ${b.sum.now.toFixed(1)} to ${b.sum.after.toFixed(1)} hours on 21 March, ${b.lost} walls lose sun; ${c.day.toFixed(1)} hours of day on 21 December; without the weather it says so ${JSON.stringify([b.own, b.tips, b.bad, c.bad, b.why, b.badAt])}`);
    const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto('https://atools.test/tools/terrain-model/index.html#' + link); await built(q); await q.evaluate(() => { TM.job('export'); TM.setProg('plan'); }); await ready(q); const d = await sheet(q); await q.close();
    const [f] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => document.querySelector('[data-x="svg"]').click())]);
    ok(d.own === 4 && d.says === c.says && /-sun\.svg$/.test(f.suggestedFilename()), `Site Model, sun: the link opens the same sheet, the file is ${f.suggestedFilename()}`);
  }
  await p.close();
  // 17b2. A large area: the middle 2 by 2 km, and the page and the sheet say so.
  {
    const q = await open(); await q.evaluate(() => document.querySelector('#size [data-v="5000"]').click()); await q.click('#build'); await built(q);
    await q.evaluate(() => { TM.job('export'); TM.setProg('plan'); document.querySelector('[data-for="pWhat"] [data-v="sun"]').click(); }); await ready(q); await q.waitForTimeout(600);
    const r = await q.evaluate(() => { const r = TM.sunNow(); return { area: r.area, cell: r.cell, page: document.getElementById('planNote').textContent, svg: /limited to 2 × 2 km/.test(TM.sunSvg().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')), edge: /ends at the edge/.test(TM.sunSvg()) }; }); if (process.env.SHOT) { await q.click('#sheetBox'); await q.waitForTimeout(800); await q.screenshot({ path: process.env.SHOT }); await q.keyboard.press('Escape'); await q.setViewportSize({ width: 375, height: 812 }); await q.waitForTimeout(600); await q.screenshot({ path: process.env.SHOT.replace('.png', '-m.png') }); } await q.close();
    ok(r.area.join() === '-1000,1000,-1000,1000' && r.cell === 5 && /limited to 2 × 2 km/.test(r.page) && r.svg && !r.edge, `Site Model, sun: of 5 km the sheet covers the middle 2 km, a point every ${r.cell} m, and says so ${JSON.stringify(r)}`);
  }
  // 17c. The old address of Sun Study: the first model opens at the sun drawing.
  {
    const o = await ctx.newPage(); o.on('pageerror', e => errs.push(e.message)); await o.goto('https://atools.test/tools/sun-study/index.html'); await o.waitForURL(/terrain-model/); await o.waitForFunction(() => window.TM); await o.evaluate(() => { document.querySelector('#size [data-v="500"]').click(); document.getElementById('build').click(); }); await built(o); await ready(o);
    const w = await o.evaluate(() => document.getElementById('pWhat').value); await o.close();
    ok(w === 'sun' && !errs.length, `Site Model, sun: the old address of Sun Study opens this drawing ${errs.slice(0, 2).join(' ')}`);
  }
  await ctx.close();
};
