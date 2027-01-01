// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: the mocked network, page() and runBtn(), ok() and the count of failures. The list of parts is in browser.js.
// Needs Playwright with Chromium, plus leaflet and earcut from npm (see tests/package.json).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const F = require('./fixtures/dense.js'), REPO = path.join(__dirname, '..');
// The pages are opened at a web address, answered from disk, and never as file://. There Chromium can lose what a page writes
// to localStorage (about 1 in 20 times on a busy computer, and it does not come later), so that a check of something kept
// over a reload fails by chance. At a web address, where the site lives, none was lost.
const ROOT = 'https://atools.test/', TYPES = { '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm', '.png': 'image/png' };
const sent = (r, f) => fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ path: f, contentType: TYPES[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' });
const own = r => sent(r, path.join(REPO, decodeURIComponent(new URL(r.request().url()).pathname)));   // a file of the site
const LEAF = path.dirname(require.resolve('leaflet/dist/leaflet.js')), EARCUT = require.resolve('earcut/dist/earcut.min.js');
const { lat0, lng0 } = F, [kx0, ky0] = require('./fixtures/utm.js').mpd(lat0), mLat = 1 / ky0, mLng = 1 / kx0;
const LL = ([x, y]) => ({ lat: lat0 + y * mLat, lon: lng0 + x * mLng });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(LL);
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
// Chromium hands what a page writes to localStorage on a moment later: a page that opens in the same instant can start with
// the old values (about 1 in 1400 times, more often on a busy computer). So every goto and reload waits when a page of the
// same visitor is open already. All checks get their browser from here.
const launch = chromium.launch.bind(chromium);
chromium.launch = async o => {
  const b = await launch(o), context = b.newContext.bind(b);
  b.newContext = async c => {
    const ctx = await context(c), tab = ctx.newPage.bind(ctx);
    ctx.newPage = async () => {
      const p = await tab();
      for (const k of ['goto', 'reload']) { const go = p[k].bind(p); p[k] = async (...a) => { if (ctx.pages().some(q => q.url() !== 'about:blank')) await new Promise(r => setTimeout(r, 500)); return go(...a); }; }
      return p;
    };
    return ctx;
  };
  return b;
};
const json = (r, o) => r.fulfill({ body: JSON.stringify(o), contentType: 'application/json' });

// Climate projection 1991–2050 warming 0.04 °C a year, and three months of air quality (PM2.5 over the WHO guideline).
const FUT = (() => { const time = [], tm = [], tx = [], pr = []; for (let d = Date.UTC(1991, 0, 1); d <= Date.UTC(2050, 11, 31); d += 864e5) { const t = new Date(d), y = t.getUTCFullYear(), doy = (d - Date.UTC(y, 0, 1)) / 864e5, base = 15 + 0.04 * (y - 1991) - 10 * Math.cos(2 * Math.PI * doy / 365);
  time.push(t.toISOString().slice(0, 10)); tm.push(+base.toFixed(1)); tx.push(+(base + 7).toFixed(1)); pr.push(doy % 7 ? 0 : 12); } return { daily: { time, temperature_2m_mean: tm, temperature_2m_max: tx, precipitation_sum: pr } }; })();
const AIR = (() => { const time = [], h = { pm2_5: [], pm10: [], nitrogen_dioxide: [], ozone: [] }; for (let i = 0; i < 93 * 24; i++) { time.push(new Date(Date.UTC(2026, 7, 1) + i * 36e5).toISOString().slice(0, 16)); h.pm2_5.push(18 + (i % 24 < 8 ? 6 : 0)); h.pm10.push(30); h.nitrogen_dioxide.push(20); h.ozone.push(50 + (i % 24)); } return { hourly: { time, ...h } }; })();
async function page(browser, file, { osm = F.osm(), elev = F.elevation, site = { lat: lat0, lng: lng0, name: 'Kadıköy, İstanbul' } } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), site);
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text()) && p.errs.push(m.text()));
  await p.route('**/*', r => {
    const u = r.request().url();
    if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
    if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
    if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
    if (/overpass|interpreter/.test(u)) return osm ? json(r, osm) : r.abort();
    if (u.includes('/v1/elevation')) return elev ? json(r, elev(u)) : r.abort();
    if (u.includes('timezone=auto') && u.includes('/v1/forecast')) return json(r, { timezone: new URL(u).searchParams.get('longitude') < 15 ? 'Europe/Madrid' : 'Europe/Istanbul' });
    if (u.includes('archive-api.open-meteo')) return json(r, F.meteoOf(u, 2024));
    if (u.includes('climate-api.open-meteo')) { const q = new URL(u).searchParams, a = q.get('start_date'), b = q.get('end_date'), D = FUT.daily, ix = D.time.map((t, i) => t >= a && t <= b ? i : -1).filter(i => i >= 0); return json(r, { daily: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, ix.map(i => v[i])])) }); }
    if (u.includes('air-quality-api.open-meteo')) return json(r, AIR);
    if (u.includes('earthquake.usgs.gov')) return json(r, { type: 'FeatureCollection', features: [[7.4, 1999, 0.6, 0.4], [6.1, 1963, 0.3, -0.2], [4.8, 2019, -0.1, 0.1]].map(([mag, y, dlng, dlat]) => ({ type: 'Feature', properties: { mag, time: Date.UTC(y, 7, 17), place: 'test' }, geometry: { type: 'Point', coordinates: [lng0 + dlng, lat0 + dlat, 10] } })) });
    if (u.includes('gem-global-active-faults')) return json(r, { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'Test Fault', slip_type: 'Dextral', net_slip_rate: '(20,,)' }, geometry: { type: 'LineString', coordinates: [[lng0 - 1, lat0 - 0.15], [lng0 + 1, lat0 - 0.15]] } }] });
    if (u.startsWith(ROOT)) return own(r);
    return r.abort();   // tiles, GHSL, Wikidata, fonts: offline
  });
  await p.goto(ROOT + file); await p.waitForTimeout(300);
  return p;
}
const runBtn = async (p, id = 'run') => { await p.click('#' + id); await p.waitForFunction(i => !document.getElementById(i).disabled, id, { timeout: 90000 }); await p.waitForTimeout(300); };

// Site Model on a test origin with the sources from disk (the ground, OpenStreetMap, a wind year); everything else is offline.
async function place(browser, view = { width: 1366, height: 900 }) {
  const NM = path.join(__dirname, 'node_modules'), DEM = path.join(__dirname, 'fixtures', 'terrarium.png');
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => localStorage.removeItem('atools.area'));   // every page starts with the usual square
  await ctx.addInitScript(s => localStorage.setItem('atools.site', JSON.stringify(s)), { lat: lat0, lng: lng0, name: 'Kadıköy, İstanbul' });
  const osm = F.osm(), errs = [];
  await ctx.route('**/*', r => {
    const u = r.request().url(), q = u.split('?')[0]; let m;
    if (u.startsWith(ROOT)) return own(r);
    if ((m = q.match(/npm\/three@0\.170\.0\/(.*)$/))) return sent(r, path.join(NM, 'three', m[1]));
    if ((m = q.match(/npm\/clipper-lib@6\.4\.2\/(.*)$/))) return sent(r, path.join(NM, 'clipper-lib', m[1]));
    if ((m = q.match(/npm\/manifold-3d@4\.0\.0\/(.*)$/))) return sent(r, path.join(NM, 'manifold-3d', m[1]));
    if (u.includes('leaflet.js')) return r.fulfill({ path: LEAF + '/leaflet.js' });
    if (u.includes('leaflet.css')) return r.fulfill({ path: LEAF + '/leaflet.css' });
    if (u.includes('earcut')) return r.fulfill({ path: EARCUT, contentType: 'application/javascript' });
    if (u.includes('/terrarium/')) return r.fulfill({ path: DEM, contentType: 'image/png' });
    if (u.includes('nominatim.openstreetmap.org')) return json(r, [['Moda', 40.98, 29.02, 'Moda, Caferağa Mahallesi, Kadıköy, İstanbul, 34710, Türkiye'], ['Moda', 40.21, 28.9, 'Moda, Nilüfer, Bursa, Türkiye'], ['Moda', 40.21, 28.9, 'Moda, Nilüfer, Bursa, Türkiye']].map(([, lat, lon, display_name]) => ({ lat: String(lat), lon: String(lon), display_name })));
    if (/overpass|interpreter/.test(u)) return json(r, osm);
    if (u.startsWith('https://3dmr.eu/api/search')) return json(r, []);   // no ready-made 3D models; browser-site-ready.js has some
    if (u.includes('archive-api.open-meteo')) return json(r, F.meteo(2025));
    return r.abort();
  });
  const open = async (hash = '') => { const p = await ctx.newPage(); p.asked = 0; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { p.asked++; d.accept(); }); await p.goto('https://atools.test/tools/terrain-model/index.html' + hash); await p.waitForTimeout(400); return p; };
  const built = p => p.waitForFunction(() => window.TM && TM.M && !document.getElementById('build').disabled && document.getElementById('progress').hidden, null, { timeout: 120000 }).catch(e => errs.push('build: ' + e.message));
  return { ctx, errs, open, built, DEM, osm };
}
// A written print as the program of a printer reads it: equal corners are one, a face with two equal corners goes, and every
// edge should belong to exactly two faces, one each way. → for every mesh { name, faces, bad: the edges where that is not so }
function count(T) {
  const no = new Map(), E = new Map(); let faces = 0; T.forEach(t => {
    const v = t.map(p => { const k = p.map(Math.fround).join(); let i = no.get(k); if (i === undefined) no.set(k, i = no.size); return i; }); if (new Set(v).size < 3) return; faces++;
    v.forEach((a, c) => { const b = v[(c + 1) % 3], k = Math.min(a, b) * 2 ** 26 + Math.max(a, b); E.set(k, (E.get(k) || 0) + (a < b ? 1 : 1000)); });
  }); let bad = 0; E.forEach(n => { if (n !== 1001) bad++; }); return { faces, bad };
}
function sliced(b, mf = false) {
  if (!mf) return [count(Array.from({ length: b.readUInt32LE(80) }, (_, i) => [0, 1, 2].map(c => [0, 1, 2].map(k => b.readFloatLE(96 + 50 * i + 12 * c + 4 * k)))))];
  const out = []; for (let at = 0; b.readUInt32LE(at) === 0x04034b50;) {
    const n = b.readUInt32LE(at + 18), l = b.readUInt16LE(at + 26), s = at + 30 + l + b.readUInt16LE(at + 28), name = b.toString('utf8', at + 30, at + 30 + l), d = b.subarray(s, s + n), packed = b.readUInt16LE(at + 8); at = s + n; if (!/\.model$/.test(name)) continue;
    for (const o of (packed ? require('zlib').inflateRawSync(d) : d).toString().matchAll(/<object [^>]*name="([^"]*)"[^>]*>([^]*?)<\/object>/g)) {
      const V = [...o[2].matchAll(/<vertex x="([^"]*)" y="([^"]*)" z="([^"]*)"/g)].map(m => m.slice(1, 4).map(Number)), T = [...o[2].matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1, 4).map(i => V[+i])); if (T.length) out.push({ name: o[1], ...count(T) });
    }
  } return out;
}
sliced.count = count;
module.exports = { sliced, place, chromium, box, EARCUT, F, fs, json, kx0, ky0, lat0, LEAF, LL, lng0, mLat, mLng, ok, page, path,
  own, ROOT, runBtn, failed: () => fails };
