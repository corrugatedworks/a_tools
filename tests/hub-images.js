// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Makes the pictures on the hub (assets/hub/) by running the tools on live data and keeping only their output: a small
// <tool>.jpg for each tool, and site-<output>.webp for the block of the Site Model (light, -dark, and -small for the buttons).
// Run: cd tests && node hub-images.js [name ...]   (no names: all of them). Needs the network; takes a few minutes.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = process.env.HUB_OUT || path.join(ROOT, 'assets', 'hub');
// The pages are served over http by a small server here (the Site Model is an ES module, which file:// does not load).
const http = require('http'), TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
let BASE = '';
const at = f => BASE + f;
function serve() {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => { BASE = `http://127.0.0.1:${srv.address().port}/`; res(srv); }));
}
const KADIKOY = { lat: 40.9875, lng: 29.0263, name: 'Kadıköy, İstanbul' }, BARCELONA = { lat: 41.3917, lng: 2.1649, name: 'Barcelona' }, HALLSTATT = { lat: 47.5622, lng: 13.6493, name: 'Hallstatt' };
const SHOWN = 'mont-saint-michel@500,naarden@1000,sultanahmet@500,verdon@1000,giza@1000';
const HIDE = '.results, .view-tools, .compass, .view-hint, .tm-scale, .maplegend, .map-legend, .leaflet-control-container, .ss-bar, .umbar, .isobar { display: none !important; }';

async function open(browser, file, site, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.w || 1600, height: opts.h || 1000 }, deviceScaleFactor: opts.dpr || 2 });
  await ctx.addInitScript(([s, d]) => { localStorage.setItem('atools.site', JSON.stringify(s)); localStorage.setItem('atools.theme', d ? 'dark' : 'light'); }, [site, opts.dark]);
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

// The part of each picture the hub shows, 264 × 198 px: share of the height, and the middle (x, y) as shares of the picture.
const PART = { urban: [0.5, 0.5, 0.5], precedents: [1, 0.7, 0.5] };
async function cutTool(b, name) {
  const f = path.join(OUT, name + '.jpg'), p = await b.newPage();
  const out = await p.evaluate(async ([src, [z, cx, cy], W, H]) => { const im = new Image(); im.src = src; await im.decode(); const iw = im.naturalWidth, ih = im.naturalHeight, w = Math.min(iw, ih * z * W / H), h = w * H / W;
    const x = Math.min(Math.max(0, cx * iw - w / 2), iw - w), y = Math.min(Math.max(0, cy * ih - h / 2), ih - h);
    const k = document.createElement('canvas'), g = k.getContext('2d'); k.width = W; k.height = H; g.imageSmoothingQuality = 'high'; g.drawImage(im, x, y, w, h, 0, 0, W, H); return k.toDataURL('image/jpeg', 0.85).split(',')[1]; },
  ['data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'), PART[name] || [1, 0.5, 0.5], 264, 198]);
  fs.writeFileSync(f, Buffer.from(out, 'base64')); await p.close();
}
// The object in a view of the Site Model with a little of its ground around it, 1280 × 1000 px, and the small one: a part
// from the middle, so that the buildings can be told apart at 76 px.
async function cutObject(b, png, name, part = 0.27, small = true) {
  const p = await b.newPage();
  const out = await p.evaluate(async ([src, small]) => { const im = new Image(); im.src = src; await im.decode(); const L = 40, T = 60, w = im.naturalWidth - 50, h = im.naturalHeight - 70, a = document.createElement('canvas'); a.width = w; a.height = h;
    const g = a.getContext('2d', { willReadFrequently: true }); g.drawImage(im, -L, -T); const d = g.getImageData(0, 0, w, h).data, at = (x, y) => (y * w + x) * 4, bg = [0, 1, 2].map(i => d[at(w - 30, h - 20) + i]); let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at(x, y); if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 42) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    const M = 40, bw = x1 - x0 + 2 * M, bh = y1 - y0 + 2 * M, W = Math.max(bw, bh * 1.28), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return [[1280, 1000, 1, 0, 0], [192, 150, small, 0.02, -0.03]].map(([cw, ch, part, ox, oy]) => { const V = W * part, X = cx + ox * W, Y = cy + oy * W, c = document.createElement('canvas'), k = cw / V, q = c.getContext('2d'); c.width = cw; c.height = ch; q.fillStyle = `rgb(${bg})`; q.fillRect(0, 0, cw, ch); q.imageSmoothingQuality = 'high';
      q.drawImage(a, x0 - M, y0 - M, bw, bh, cw / 2 - (X - x0 + M) * k, ch / 2 - (Y - y0 + M) * k, bw * k, bh * k); return c.toDataURL('image/webp', 0.8).split(',')[1]; }); }, ['data:image/png;base64,' + png.toString('base64'), part]);
  (small ? ['', '-small'] : ['']).forEach((s, i) => { const f = path.join(OUT, name + s + '.webp'); fs.writeFileSync(f, Buffer.from(out[i], 'base64')); console.log('  saved', path.basename(f), (fs.statSync(f).size / 1024).toFixed(0) + ' kB'); }); await p.close();
}

// The plan sheet of the Site Model without its frame and names, 1280 × 1000 px on white, and a part of it for the small one.
async function cutPlan(b, svg) {
  const p = await b.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 }), [x, y, w, h] = /data-area="([^"]*)"/.exec(svg)[1].split(' ').map(Number);
  await p.setContent('<body style="margin:0">' + svg.replace(/<\?xml[^>]*>/, '').replace(/width="[\d.]+mm"\s+height="[\d.]+mm"\s+viewBox="[^"]*"/, `width="1000" height="1000" viewBox="${x} ${y} ${w} ${h}"`) + '</body>'); await p.evaluate(() => { for (const g of document.querySelectorAll('g')) if (g.getAttribute('inkscape:label') === 'Labels') g.remove(); }); await p.waitForTimeout(600);
  const png = await p.screenshot(), out = await p.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const n = im.naturalWidth;
    return [[1280, 1000, 0, 0, n, n, 215, 75, 850, 850], [192, 150, n * 0.36, n * 0.3, n * 0.36, n * 0.28125, 0, 0, 192, 150]].map(([W, H, ...d]) => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.drawImage(im, ...d); return c.toDataURL('image/webp', 0.8).split(',')[1]; }); }, 'data:image/png;base64,' + png.toString('base64'));
  ['', '-small'].forEach((s, i) => { const f = path.join(OUT, 'site-plan' + s + '.webp'); fs.writeFileSync(f, Buffer.from(out[i], 'base64')); console.log('  saved', path.basename(f), (fs.statSync(f).size / 1024).toFixed(0) + ' kB'); }); await p.close();
}

// A model in the Site Model with only its canvas on the screen, and a function that keeps its picture in light or dark.
async function siteModel(b, place, size, dark) {
  const p = await open(b, 'tools/terrain-model/index.html', place, { w: 2000, h: 1250, dpr: 1, dark });
  await p.click(`#size [data-v="${size}"]`); await p.click('#build');
  await until(p, () => window.TM && TM.M && !document.getElementById('build').disabled);
  await p.addStyleTag({ content: '#top, #jobs, #shut, #cube, #stage > *:not(canvas.gl), #stage > *:not(canvas.gl) * { visibility: hidden !important; }' });
  await p.evaluate(() => { document.getElementById('app').classList.add('shut'); dispatchEvent(new Event('resize')); TM.setView('persp'); });
  return { p, ev: (f, a) => p.evaluate(f, a), keep: async (name, wait = 1500, part, small) => { await p.waitForTimeout(wait); await until(p, () => !document.querySelector('dialog[open]')); await p.waitForTimeout(1200); await cutObject(b, await p.screenshot(), 'site-' + name + (dark ? '-dark' : ''), part, small); } };
}

const JOBS = {
  async urban(b) {
    const p = await open(b, 'tools/urban-map/index.html', KADIKOY);
    await p.click('#run');
    await until(p, () => typeof data !== 'undefined' && data && !document.getElementById('run').disabled);
    const r = await p.evaluate(() => ({ svg: sheetSvg('landuse'), w: PAGE.w, A: PAGE.A }));
    await sheetPart(b, r.svg, r.w, 'urban', [r.A.x, r.A.y, r.A.w, r.A.h]);
    await p.context().close();
  },
  async climate(b) {
    const p = await open(b, 'tools/climate/index.html', KADIKOY);
    await p.click('#load'); await until(p, () => document.querySelectorAll('#sheet .card svg').length > 2 && !document.getElementById('load').disabled);
    const card = p.locator('#sheet .card', { hasText: 'Temperature by month' }).locator('svg').first();
    await shot(card, 'climate'); await p.context().close();
  },
  // The block of the Site Model: one place and the things made from it, in light and dark; the map is of a place with slopes.
  async site(b) {
    for (const dark of [false, true]) {
      const { p, ev, keep } = await siteModel(b, BARCELONA, 500, dark);
      await ev(() => document.querySelector('#style [data-v=atlas]').click());
      await keep('model');
      await ev(() => { TM.job('export'); TM.setProg('print'); }); await keep('print', 3000);
      await ev(() => { const t = document.getElementById('lThick'); t.value = 5; for (const e of ['input', 'change']) t.dispatchEvent(new Event(e, { bubbles: true })); document.getElementById('lMarks').checked = false; TM.setProg('laser'); });
      await p.waitForTimeout(3000); await until(p, () => !document.querySelector('dialog[open]') && /\d+\s*plates/.test(document.getElementById('lInfo').textContent) && !/…/.test(document.getElementById('lInfo').textContent));
      await keep('laser', 2000);
      await p.context().close();
    }
  },
  // The other places whose models take turns with Barcelona on the hub (assets/hub.js): places of the first visit of the
  // Site Model, each at the size that shows it best. PLACES=id@size,… tries others.
  async places(b) {
    const { PLACES } = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'terrain-model', 'app', 'places.js')).href);
    for (const [id, size] of (process.env.PLACES || SHOWN).split(',').map(t => t.split('@'))) {
      const q = PLACES.find(x => x.id === id);
      for (const dark of process.env.LIGHT ? [false] : [false, true]) {
        try {
          const { p, ev, keep } = await siteModel(b, { lat: q.lat, lng: q.lng, name: q.name }, +size, dark);
          await ev(() => document.querySelector('#style [data-v=atlas]').click()); await keep('model-' + id, 2500, undefined, false); await p.context().close();
        } catch (e) { console.log('  failed:', id, e.message.split('\n')[0]); }
      }
    }
  },
  // The picture a shared link shows (og:image of every page), 1200 × 630, from the picture of Sultanahmet, and the icon as .png.
  async share(b) {
    const uri = (f, t) => `data:${t};base64,` + fs.readFileSync(path.join(ROOT, 'assets', f)).toString('base64'), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
    await p.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400..700&family=Schibsted+Grotesk:wght@500..800&display=swap">
      <style>* { margin: 0; box-sizing: border-box } body { background: #e8e7e0; position: relative; overflow: hidden; height: 630px; color: #1b1b19 } .pic { position: absolute; right: -70px; top: 30px; width: 830px }
      .name { position: absolute; left: 64px; top: 64px; display: flex; align-items: center; gap: 14px; font: 700 34px 'Schibsted Grotesk' } h1 { position: absolute; left: 64px; top: 146px; font: 700 60px/1.06 'Schibsted Grotesk'; letter-spacing: -.02em }
      small { position: absolute; left: 64px; bottom: 36px; font: 400 17px 'Public Sans'; color: #5d5b54 }</style>
      <img class="pic" src="${uri('hub/site-model-sultanahmet.webp', 'image/webp')}"><div class="name"><span class="mark"></span>a_tools</div><h1>Open Data<br>Site Analysis</h1><small>© OpenStreetMap contributors, Copernicus</small>
      <style>.mark { width: 34px; height: 34px; border: 3.5px solid #1b1b19; border-radius: 7px; position: relative } .mark::after { content: ""; position: absolute; right: 4px; top: 4px; width: 9px; height: 9px; border-radius: 50%; background: #c8553d }</style>`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800); await shot(p, 'share');
    await p.setViewportSize({ width: 180, height: 180 }); await p.setContent(`<body style="margin:0"><img width="180" height="180" src="${uri('icon.svg', 'image/svg+xml')}">`); await p.screenshot({ path: path.join(ROOT, 'assets', 'icon-180.png') }); await p.close();
  },
  async plan(b) { const { p, ev } = await siteModel(b, BARCELONA, 500, false); await ev(() => document.querySelector('#style [data-v=atlas]').click()); await cutPlan(b, await ev(() => TM.planSvg())); await p.context().close(); },
  async maps(b) { for (const dark of [false, true]) { const { p, ev, keep } = await siteModel(b, HALLSTATT, 1000, dark); await ev(() => { document.getElementById('sTrees').click(); TM.layer('slope'); }); await keep('maps', 2500, 0.5); await p.context().close(); } },
  async zoning(b) {
    const p = await open(b, 'tools/zoning/index.html', KADIKOY);
    await shot(p.locator('#axo'), 'zoning'); await p.context().close();
  },
  async board(b) {
    const p = await open(b, 'tools/site-sheet/index.html', KADIKOY);
    await p.click('#make'); await until(p, () => /ready/i.test(document.getElementById('status').textContent));
    await p.waitForTimeout(1000); await shot(p.locator('#view svg').first(), 'board'); await p.context().close();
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
    try { await job(b); if (!['site', 'places', 'plan', 'maps', 'share'].includes(k)) await cutTool(b, k); } catch (e) { console.log('  failed:', e.message.split('\n')[0]); }
    console.log('  ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  }
  await b.close(); srv.close();
})();
