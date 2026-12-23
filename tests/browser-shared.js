// Browser checks: the mocked network, page() and runBtn(), ok() and the count of failures. The list of parts is in browser.js.
// Needs Playwright with Chromium, plus leaflet and earcut from npm (see tests/package.json).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const F = require('./fixtures/dense.js'), ROOT = 'file://' + path.join(__dirname, '..') + '/';
const LEAF = path.dirname(require.resolve('leaflet/dist/leaflet.js')), EARCUT = require.resolve('earcut/dist/earcut.min.js');
const { lat0, lng0 } = F, [kx0, ky0] = require('./fixtures/utm.js').mpd(lat0), mLat = 1 / ky0, mLng = 1 / kx0;
const LL = ([x, y]) => ({ lat: lat0 + y * mLat, lon: lng0 + x * mLng });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(LL);
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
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
    if (u.includes('archive-api.open-meteo')) return json(r, F.meteo(2024));
    if (u.includes('climate-api.open-meteo')) { const q = new URL(u).searchParams, a = q.get('start_date'), b = q.get('end_date'), D = FUT.daily, ix = D.time.map((t, i) => t >= a && t <= b ? i : -1).filter(i => i >= 0); return json(r, { daily: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, ix.map(i => v[i])])) }); }
    if (u.includes('air-quality-api.open-meteo')) return json(r, AIR);
    if (u.includes('earthquake.usgs.gov')) return json(r, { type: 'FeatureCollection', features: [[7.4, 1999, 0.6, 0.4], [6.1, 1963, 0.3, -0.2], [4.8, 2019, -0.1, 0.1]].map(([mag, y, dlng, dlat]) => ({ type: 'Feature', properties: { mag, time: Date.UTC(y, 7, 17), place: 'test' }, geometry: { type: 'Point', coordinates: [lng0 + dlng, lat0 + dlat, 10] } })) });
    if (u.includes('gem-global-active-faults')) return json(r, { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'Test Fault', slip_type: 'Dextral', net_slip_rate: '(20,,)' }, geometry: { type: 'LineString', coordinates: [[lng0 - 1, lat0 - 0.15], [lng0 + 1, lat0 - 0.15]] } }] });
    if (u.startsWith('file:')) return r.continue();
    return r.abort();   // tiles, GHSL, Wikidata, fonts: offline
  });
  await p.goto(ROOT + file); await p.waitForTimeout(300);
  return p;
}
const runBtn = async (p, id = 'run') => { await p.click('#' + id); await p.waitForFunction(i => !document.getElementById(i).disabled, id, { timeout: 90000 }); await p.waitForTimeout(300); };

module.exports = { chromium, box, EARCUT, F, fs, json, kx0, ky0, lat0, LEAF, LL, lng0, mLat, mLng, ok, page, path,
  ROOT, runBtn, failed: () => fails };
