// Data that is built automatically: each tool says so in one line, and in a note at the first visit, which gets its own
// room at the foot of the window, opens the feedback window and stays closed once it is closed. The hub has neither.
// Run last: the Site Model's own page moves the random seed of the fixture.
const { ok, page, place } = require('./browser-shared.js');

module.exports = async browser => {
  browser.newContext = browser.firstVisit;   // nothing closes the note here
  const bad = [];
  const look = () => { const n = document.querySelector('.at-note').getBoundingClientRect(), app = document.getElementById('app');
    return { line: [...document.querySelectorAll('.at-auto')].some(e => e.offsetParent && e.textContent === 'Automatically built from open data, may contain errors.'), foot: Math.round(n.bottom - innerHeight),
      room: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--at-note-h')) === Math.round(n.height), over: app ? Math.round(app.getBoundingClientRect().bottom - n.top) : 0, wide: document.documentElement.scrollWidth > innerWidth }; };
  const site = await place(browser);
  for (const t of ['terrain-model', 'urban-map', 'climate', 'zoning', 'site-sheet', 'precedents']) for (const [width, height] of [[1366, 900], [375, 740]]) {
    const p = t === 'terrain-model' ? await site.open() : await page(browser, `tools/${t}/index.html`, { osm: null });
    await p.setViewportSize({ width, height });
    await p.evaluate(() => localStorage.removeItem('atools.autoNote')); await p.reload();   // the Site Model's pages share their storage
    await p.waitForSelector('.at-note'); await p.waitForTimeout(600);
    await p.evaluate(() => { const d = document.getElementById('dlg'); if (d && d.open) d.close(); });
    const a = await p.evaluate(look);
    await p.click('.at-note-fb'); const fb = await p.evaluate(() => { const d = document.getElementById('atFeedback'), on = !!d && d.open; if (on) d.close(); return on; });
    await p.click('.at-note-x'); await p.reload(); await p.waitForTimeout(600);
    const gone = await p.evaluate(() => !document.querySelector('.at-note') && !(parseFloat(document.documentElement.style.getPropertyValue('--at-note-h')) > 0));
    const errs = p.errs || site.errs;
    if (!(a.line && a.foot === 0 && a.room && a.over <= 0 && !a.wide && fb && gone) || errs.length) bad.push([t, width, a, fb, gone, errs.slice(0, 2)]);
    if (t === 'terrain-model') await p.close(); else await p.context().close();
  }
  await site.ctx.close();
  const h = await page(browser, 'index.html'), none = await h.evaluate(() => !document.querySelector('.at-auto, .at-note')); await h.context().close();
  ok(!bad.length && none, `Built from open data: the line and the first-visit note on the six tools, wide and on a phone; not on the hub ${JSON.stringify(bad)}`);
};
