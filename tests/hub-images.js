// Makes the pictures on the hub (assets/hub/*.jpg) by running the tools on live data and keeping only their output.
// Run: cd tests && node hub-images.js [name ...]   (no names: all of them). Needs the network; takes a few minutes.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'assets', 'hub');
// The pages are served over http by a small server here (the Site Model is an ES module, which file:// does not load).
const http = require('http'), TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
let BASE = '';
const at = f => BASE + f;
function serve() {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => { BASE = `http://127.0.0.1:${srv.address().port}/`; res(srv); }));
}
const KADIKOY = { lat: 40.9875, lng: 29.0263, name: 'Kadıköy, İstanbul' }, KARS = { lat: 40.6098, lng: 43.0930, name: 'Kars Kalesi' };
const HIDE = '.results, .view-tools, .compass, .view-hint, .tm-scale, .maplegend, .map-legend, .leaflet-control-container, .ss-bar, .umbar, .isobar { display: none !important; }';

async function open(browser, file, site, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.w || 1600, height: opts.h || 1000 }, deviceScaleFactor: opts.dpr || 2 });
  await ctx.addInitScript(s => { localStorage.setItem('atools.site', JSON.stringify(s)); localStorage.setItem('atools.theme', 'light'); }, site);
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('  page error:', e.message));
  await p.goto(at(file)); await p.waitForTimeout(800);
  return p;
}
const until = (p, fn, arg, ms = 480000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 500 });
const shot = async (target, name, clip) => {
  const file = path.join(OUT, name + '.jpg');
  await (clip ? target.screenshot({ path: file, type: 'jpeg', quality: 82, clip }) : target.screenshot({ path: file, type: 'jpeg', quality: 82 }));
  console.log('  saved', name, (fs.statSync(file).size / 1024).toFixed(0) + ' kB');
};
// A sheet SVG drawn alone on a page, wide, to clip a part of it sharply (x, y, w, h in mm of the sheet).
async function sheetPart(browser, svg, pageW, name, [x, y, w, h], px = 2400) {
  const p = await browser.newPage({ viewport: { width: px, height: 1800 } });
  await p.setContent('<body style="margin:0;background:#fff">' + svg.replace(/width="[\d.]+mm"\s+height="[\d.]+mm"/, `width="${px}"`) + '</body>');
  await p.waitForTimeout(600);
  const k = px / pageW; await shot(p, name, { x: x * k, y: y * k, width: w * k, height: h * k }); await p.close();
}

const JOBS = {
  async urban(b) {
    const p = await open(b, 'tools/urban-map/index.html', KADIKOY);
    await p.click('#scale [data-s="2000"]'); await p.click('#run');
    await until(p, () => typeof data !== 'undefined' && data && !document.getElementById('run').disabled);
    const r = await p.evaluate(() => ({ svg: sheetSvg('landuse'), w: PAGE.w, A: PAGE.A, blk: PAGE.blocks[0] }));
    await sheetPart(b, r.svg, r.w, 'urban', [r.A.x, r.A.y, r.blk.x - r.A.x - 2, r.A.h]);
    await p.context().close();
  },
  async climate(b) {
    const p = await open(b, 'tools/climate/index.html', KADIKOY);
    await p.click('#load'); await until(p, () => document.querySelectorAll('#sheet .card svg').length > 2 && !document.getElementById('load').disabled);
    const card = p.locator('#sheet .card', { hasText: 'Temperature by month' }).locator('svg').first();
    await shot(card, 'climate'); await p.context().close();
  },
  async walk(b) {
    const p = await open(b, 'tools/walkability/index.html', KADIKOY);
    await p.click('#load'); await until(p, () => /analysed/.test(document.getElementById('status').textContent) && !document.getElementById('load').disabled);
    await p.addStyleTag({ content: HIDE }); await p.waitForTimeout(1500);
    await shot(p.locator('#map'), 'walk'); await p.context().close();
  },
  async model(b) {
    const p = await open(b, 'tools/terrain-model/index.html', KARS, { w: 1700, h: 1000 });
    await p.click('#size [data-v="1000"]'); await p.click('#build');
    await until(p, () => /Model ready|could not/i.test(document.getElementById('status').textContent) && document.getElementById('progress').hidden, null, 900000)
      .catch(async e => { console.log('  status:', await p.evaluate(() => document.getElementById('status').textContent + ' | ' + document.getElementById('progress').innerText.replace(/\s+/g, ' ').slice(0, 300))); throw e; });
    await p.addStyleTag({ content: HIDE }); await p.waitForTimeout(2500);
    await shot(p.locator('#stage'), 'model'); await p.context().close();
  },
  async iso(b) {
    const p = await open(b, 'tools/iso-map/index.html', { lat: 40.9840, lng: 29.0270, name: 'Moda, Kadıköy' });   // dense and legible (Şirince came out with a handful of houses)
    await p.click('#run'); await until(p, () => document.querySelector('#draw svg') && !document.getElementById('run').disabled);
    const r = await p.evaluate(() => ({ svg: document.querySelector('#draw svg').outerHTML, vb: document.querySelector('#draw svg').getAttribute('viewBox').split(/\s+/).map(Number) }));
    // the drawing without its legend column: the left three quarters of the sheet
    await sheetPart(b, r.svg, r.vb[2], 'iso', [r.vb[2] * 0.02, r.vb[3] * 0.06, r.vb[2] * 0.7, r.vb[3] * 0.88]);
    await p.context().close();
  },
  async zoning(b) {
    const p = await open(b, 'tools/zoning/index.html', KADIKOY);
    await shot(p.locator('#axo'), 'zoning'); await p.context().close();
  },
  async sun(b) {
    const p = await open(b, 'tools/sun-study/index.html', KADIKOY);
    await until(p, () => window.SS && SS.nb.list.length > 0);
    await p.evaluate(async () => { const c = ATools.getSite(), d = 14 / 110540, e = 10 / (111320 * Math.cos(c.lat * Math.PI / 180)); SS.setFootprint([[c.lat - d, c.lng - e], [c.lat - d, c.lng + e], [c.lat + d, c.lng + e], [c.lat + d, c.lng - e]], 21); await new Promise(r => setTimeout(r, 500)); SS.setMode('hours'); await SS.runHours(); });
    await p.addStyleTag({ content: HIDE }); await p.waitForTimeout(1500);
    await shot(p.locator('#map'), 'sun'); await p.context().close();
  },
  async section(b) {
    const p = await open(b, 'tools/site-section/index.html', KADIKOY);
    await p.click('#draw'); const m = await p.locator('#map').boundingBox();
    await p.mouse.click(m.x + m.width * 0.22, m.y + m.height * 0.55); await p.mouse.click(m.x + m.width * 0.78, m.y + m.height * 0.45);
    await p.click('#run'); await until(p, () => document.querySelector('#secSvg svg') && !document.getElementById('run').disabled);
    await shot(p.locator('#secSvg svg'), 'section'); await p.context().close();
  },
  async board(b) {
    const p = await open(b, 'tools/site-sheet/index.html', KADIKOY);
    await p.click('#make'); await until(p, () => /ready/i.test(document.getElementById('status').textContent));
    await p.waitForTimeout(1000); await shot(p.locator('#view svg').first(), 'board'); await p.context().close();
  },
  async programme(b) {
    const p = await open(b, 'tools/programme/index.html', KADIKOY);
    await p.selectOption('#template', 'library'); await p.waitForTimeout(2500);
    await shot(p.locator('#bubbles'), 'programme'); await p.context().close();
  },
  async precedents(b) {
    const list = [{ id: 'Q1052', name: 'Seattle Central Library', architects: 'OMA', year: 2004, file: 'Seattle Central Library, Seattle, Washington - 20060418.jpg' },
      { id: 'Q2', name: 'Stuttgart City Library', architects: 'Yi Architects', year: 2011, file: 'Stadtbibliothek Stuttgart.jpg' }];
    const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
    await ctx.addInitScript(l => { localStorage.setItem('atools.board', JSON.stringify(l)); localStorage.setItem('atools.theme', 'light'); }, list);
    const p = await ctx.newPage(); await p.goto(at('tools/precedents/index.html')); await p.waitForTimeout(800);
    await p.click('#makeBoard'); await p.waitForSelector('dialog.at-sheet[open] .pages svg', { timeout: 90000 }); await p.waitForTimeout(1200);
    // the photos straight from the sheet window (drawn again on another page, the embedded photos were lost)
    const bb = await p.locator('dialog.at-sheet .pages svg').first().boundingBox();
    await shot(p, 'precedents', { x: bb.x + bb.width * 0.03, y: bb.y + bb.height * 0.26, width: bb.width * 0.72, height: bb.height * 0.48 });
    await ctx.close();
  },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve(), b = await chromium.launch(), want = process.argv.slice(2);
  for (const [k, job] of Object.entries(JOBS)) {
    if (want.length && !want.includes(k)) continue;
    console.log(k); const t0 = Date.now();
    try { await job(b); } catch (e) { console.log('  failed:', e.message.split('\n')[0]); }
    console.log('  ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  }
  // At most 1400 px wide, so the hub stays light (about 1.6 MB for all eleven, and they load lazily).
  const p = await b.newPage();
  for (const f of fs.readdirSync(OUT).filter(f => f.endsWith('.jpg'))) {
    const src = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(OUT, f)).toString('base64');
    const out = await p.evaluate(async ([src, max]) => { const im = new Image(); im.src = src; await im.decode(); if (im.naturalWidth <= max) return null;
      const k = max / im.naturalWidth, c = document.createElement('canvas'); c.width = max; c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }, [src, 1400]);
    if (out) fs.writeFileSync(path.join(OUT, f), Buffer.from(out, 'base64'));
  }
  await b.close(); srv.close();
})();
