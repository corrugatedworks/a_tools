// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: shapefile and ZIP, the source registry, the Content-Security-Policy of every page, OpenStreetMap and Wikidata against mocked servers. The list of parts is in unit.js.
const { failed, ctx, fs, GIS, ok, path, root, U, vm } = require('./unit-shared.js');
const { mosaicChecks } = require('./unit-mosaic.js');
const { sunChecks } = require('./unit-terrain.js');
const { laserChecks } = require('./unit-laser.js');
const { bareChecks, coverChecks, ghslChecks, nationalChecks } = require('./unit-heights.js');

// Shapefile and ZIP writers.
ok(GIS.crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'CRC-32 check value');
const shpFiles = GIS.shapefiles([
  { type: 'Feature', properties: { layer: 'building', height: 9.5, name: 'Yalı Camii' }, geometry: { type: 'Polygon', coordinates: [[[26.4, 40.1], [26.401, 40.1], [26.401, 40.101], [26.4, 40.101], [26.4, 40.1]], [[26.4002, 40.1002], [26.4002, 40.1004], [26.4004, 40.1004], [26.4004, 40.1002], [26.4002, 40.1002]]] } },
  { type: 'Feature', properties: { layer: 'tree', kind: 'broad', height: 8 }, geometry: { type: 'Point', coordinates: [26.4005, 40.1005] } }], 'x_');
const shpB = shpFiles.find(f => f.name === 'x_building.shp').data, shpV = new DataView(shpB.buffer, shpB.byteOffset), dbfB = shpFiles.find(f => f.name === 'x_building.dbf').data;
const ring0 = [...Array(5)].map((_, q) => [shpV.getFloat64(100 + 8 + 52 + 16 * q, true), shpV.getFloat64(100 + 8 + 60 + 16 * q, true)]);
const sa = ring0.slice(0, -1).reduce((a, p, q) => a + p[0] * ring0[q + 1][1] - ring0[q + 1][0] * p[1], 0);
ok(shpFiles.length === 10 && shpV.getInt32(0) === 9994 && shpV.getInt32(24) * 2 === shpB.length && shpV.getInt32(32, true) === 5 && shpV.getInt32(100 + 8 + 36, true) === 2 && sa < 0, 'shapefile: header, file length, polygon with a hole, outer ring clockwise');
ok(new DataView(dbfB.buffer, dbfB.byteOffset).getUint32(4, true) === 1 && new TextDecoder().decode(dbfB).includes('Yalı Camii'), 'dBASE table: one record, UTF-8 name kept');
GIS.zip([{ name: 'a.txt', data: 'hello' }, { name: 'b/c.txt', data: 'world' }]).then(z => {
  const v = new DataView(z.buffer), e = z.length - 22;
  ok(v.getUint32(0, true) === 0x04034b50 && v.getUint32(e, true) === 0x06054b50 && v.getUint16(e + 10, true) === 2 && v.getUint32(14, true) === GIS.crc32(new TextEncoder().encode('hello')), 'ZIP: local header, CRC and central directory with two entries');
// Site context lines of the Site Model report (assets/lib/sitecontext.js).
{
  const c = { window: {}, console }; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(root, 'assets/lib/sitecontext.js'), 'utf8'), c);
  const SC = c.window.ATContext, n = SC.count({ each: fn => { fn(0, 0, 40); fn(800, 0, 100); fn(2000, 0, 7); } }, 500);
  ok(n.square === 40 && n.near === 140 && SC.people(40) === 'Under 100' && SC.people(0) === 'None' && SC.people(4633) === '4,600' && /not a census/.test(SC.about), 'site context: residents counted in the model square and within 1 km, rounded');
}
// Data source registry: every entry complete, ids unique, probes on https (tests/sources-check.js reads it).
{
  const SRC = require(path.join(root, 'assets/lib/sources.js')), ids = new Set(SRC.map(s => s.id));
  ok(SRC.length > 20 && ids.size === SRC.length && SRC.every(s => s.id && s.name && s.licence && s.tools.length && /^https:\/\//.test(s.probe.url)),
    `data source registry: ${SRC.length} sources, unique ids, each with a name, licence, tools and an https probe`);
}
// Content-Security-Policy: every page has one, scripts only from the site and the exact files or versions it uses on jsDelivr
// (all of jsDelivr would let injected markup run any package) and the visit counter, each script tag allowed, no
// inline script or handler but the Site Model's import map, whose hash in the policy must match it (change the map →
// put the hash this check prints into the policy).
{
  const crypto = require('crypto'), pages = ['index.html', 'sources.html', ...fs.readdirSync(path.join(root, 'tools')).map(t => `tools/${t}/index.html`)]
    .filter(f => fs.existsSync(path.join(root, f))), bad = [];
  const okToken = t => ["'self'", 'https://gc.zgo.at/count.v4.js', 'blob:', "'unsafe-eval'", "'wasm-unsafe-eval'"].includes(t) || /^https:\/\/cdn\.jsdelivr\.net\/npm\/[a-z0-9.-]+@\d+\.\d+\.\d+\//.test(t) || /^'sha256-[A-Za-z0-9+/]+=*'$/.test(t);
  for (const f of pages) {
    const s = fs.readFileSync(path.join(root, f), 'utf8'), csp = (/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(s) || [])[1] || '';
    const src = ((/script-src ([^;]*)/.exec(csp) || [])[1] || '').trim();
    if (!src || !src.split(/\s+/).every(okToken) || !/object-src 'none'/.test(csp) || !/base-uri 'self'/.test(csp) || !/form-action 'self'/.test(csp)) bad.push(f + ': policy');
    for (const m of s.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      const from = /\ssrc="([^"]*)"/.exec(m[1]); if (from) { if (/^https?:/.test(from[1]) && !src.split(/\s+/).includes(from[1])) bad.push(f + ': not allowed ' + from[1]); continue; }
      if (!/type="importmap"/.test(m[1])) { bad.push(f + ': inline script'); continue; }
      const h = crypto.createHash('sha256').update(m[2].replace(/\r\n?/g, '\n')).digest('base64');
      if (!src.includes(`'sha256-${h}'`)) bad.push(f + `: import map hash, now 'sha256-${h}'`);
    }
    if (/<[a-z][^>]*\son[a-z]+=["']/i.test(s.replace(/<script[\s\S]*?<\/script>/g, ''))) bad.push(f + ': inline handler');
  }
  // What a shared link shows: a title, a sentence and a picture that is there, on every page a person can share.
  const noCard = ['index.html', 'sources.html', ...['terrain-model', 'urban-map', 'climate', 'zoning', 'precedents', 'site-sheet'].map(t => `tools/${t}/index.html`)].filter(f => {
    const s = fs.readFileSync(path.join(root, f), 'utf8'), at = (re, m = re.exec(s)) => m ? m[1] : '', pic = at(/property="og:image" content="https:\/\/corrugatedworks\.github\.io\/a_tools\/([^"]+)"/), icon = at(/rel="icon" href="([^"]+)"/);
    return !at(/property="og:title" content="([^"]+)"/) || !at(/name="description" content="([^"]+)"/) || !pic || !fs.existsSync(path.join(root, pic)) || !icon || !fs.existsSync(path.join(root, path.dirname(f), icon));
  });
  ok(!noCard.length, `shared links: every page has a title, a description, a picture and an icon ${noCard.join(', ')}`);
  ok(pages.length >= 16 && !bad.length, `content security policy: ${pages.length} pages, scripts from the site and named files of jsDelivr only, no inline script or handler, import map hash in step ${bad.join('; ')}`);
}

// OpenStreetMap time budget and stand-in (assets/atools.js overpass) and its use in ATLand.load, against mocked servers.
const osmChecks = (async () => {
  const noop = () => {}, el = () => new Proxy(function () {}, { get: (t, k) => k === 'style' || k === 'classList' || k === 'dataset' ? new Proxy({}, { get: () => noop }) : el(), apply: () => el(), set: () => true });
  const doc = new Proxy({ currentScript: null, readyState: 'complete', documentElement: el(), body: el(), head: el() }, { get: (t, k) => k in t ? t[k] : k === 'querySelector' ? () => null : k === 'querySelectorAll' ? () => [] : k === 'getElementById' ? () => null : k === 'createElement' ? () => el() : noop });
  const w = { dispatchEvent: noop, addEventListener: noop }, x = { window: w, document: doc, navigator: { onLine: true }, console, setTimeout, clearTimeout, AbortController, CustomEvent: function () {}, Event: function () {},
    location: { hostname: 'localhost', search: '', hash: '', href: 'http://localhost/' }, localStorage: { getItem: () => null, setItem: noop }, addEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), URL };
  x.self = x; vm.createContext(x);
  vm.runInContext(fs.readFileSync(path.join(root, 'assets/atools.js'), 'utf8'), x, { filename: 'assets/atools.js' });
  const AT = w.ATools, sleep = t => new Promise(r => setTimeout(r, t));
  const Q = '[out:json];way["building"];out geom;', good = (n = 3) => ({ elements: [...Array(n)].map((_, i) => ({ type: 'way', id: i + 1, tags: { building: 'yes' }, geometry: [] })), osm3s: { timestamp_osm_base: 'now' } });
  const answer = j => ({ ok: true, status: 200, json: async () => j });
  const standIn = { elements: [{ type: 'way', id: 9, tags: { building: 'yes' }, geometry: [] }], fallback: 'overture' };
  w.ATData = { fallback: async () => standIn };
  Object.assign(w, { ATOOLS_OSM_STAGGER: 15, ATOOLS_OSM_RETRY: 15, ATOOLS_OSM_WAIT: 0 });
  const B = AT.overpassBudget();
  ok(B.first === 60000 && B.mirror === 30000 && B.standIn === 21000 && B.retries === 10 && AT.overpassServers.length >= 2 && AT.overpassServers.every(u => /^https:/.test(u)) && !AT.overpassServers.some(u => /private\.coffee|kumi/.test(u)),
    'OpenStreetMap time budget in one place: first server 60 s, mirrors 30 s, stand-in after 21 s; the servers with a missing database are not asked');
  ok(AT.MAX_HALF === 2500 && AT.clampHalf(9999) === 2500 && AT.clampHalf(2500) === 2500 && AT.clampHalf(500) === 500 && AT.clampHalf(NaN) === 1 && AT.clampHalf(-5) === 1 && AT.clampHalf(9999, AT.MAX_DRAWN) === 5000,
    'size guard: no area is larger than a 5 km square (half 2500 m); anything bigger or not a number is brought back; only a drawn polygon or rectangle may reach 10 km');
  const withFetch = async (fn, run) => { x.fetch = fn; try { return await run(); } finally { delete x.fetch; } };
  // An XML page and a runtime error answered with 200 are failures: the next server's answer is used.
  let calls = [];
  let r = await withFetch(async u => { calls.push(u); return calls.length === 1 ? { ok: true, status: 200, json: async () => { throw new SyntaxError('xml'); } } : calls.length === 2 ? answer({ remark: 'runtime error: open64: 2 No such file', elements: [] }) : answer(good()); },
    () => AT.overpass(Q, 60000, { direct: true }));
  ok(r.elements.length === 3 && calls.length === 3, `an XML answer and a "runtime error" answer count as failures (${calls.length} servers asked, the third answered)`);
  // Hedging: the first server hangs, the second answers; the stand-in is not used when OpenStreetMap answers in time.
  calls = [];
  r = await withFetch(async (u, o) => { calls.push(u); return calls.length === 1 ? new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('abort'), { name: 'AbortError' })))) : answer(good(4)); },
    () => AT.overpass(Q, 60000, { standInAfter: 400 }));
  ok(r.elements.length === 4 && !r.fallback && calls.length === 2, 'standInAfter: a server that does not answer is passed over after the stagger; OpenStreetMap answered, no stand-in');
  // Slow OpenStreetMap: the stand-in is used after standInAfter, the answer comes later through onOsm.
  let late = null, gaveUp = false, t0 = Date.now();
  r = await withFetch(async () => { await sleep(300); return answer(good(5)); }, async () => {
    const j = await AT.overpass(Q, 60000, { standInAfter: 60, onOsm: v => { late = v; }, onGiveUp: () => { gaveUp = true; } });
    const used = Date.now() - t0, early = late; await sleep(900); return { j, used, early };
  });
  ok(r.j.fallback === 'overture' && r.early === null && late && late.elements.length === 5 && !gaveUp, `a slow OpenStreetMap: the stand-in is used after the wait, before OpenStreetMap has answered (${r.used} ms), the OpenStreetMap answer follows through onOsm`);
  // OpenStreetMap never answers: onGiveUp after the retries; a stand-in that fails too throws the OpenStreetMap error.
  late = null; gaveUp = false;
  r = await withFetch(async () => { throw new TypeError('down'); }, async () => { const j = await AT.overpass(Q, 60000, { standInAfter: 30, onOsm: v => { late = v; }, onGiveUp: () => { gaveUp = true; } }); await sleep(1500); return j; });
  ok(r.fallback === 'overture' && !late && gaveUp, 'OpenStreetMap that never answers: the stand-in stays and onGiveUp is called after the retries');
  w.ATData = { fallback: async () => { throw new Error('none'); } };
  let threw = false; await withFetch(async () => { throw new TypeError('down'); }, () => AT.overpass(Q, 60000, { standInAfter: 20 })).catch(() => { threw = true; });
  ok(threw, 'neither OpenStreetMap nor the stand-in answers: an error, not an empty model');
  // ATLand.load with standInAfter: both parts use the stand-in; late() gives the OpenStreetMap elements once both have answered.
  const LA = ctx.window.ATLand; ctx.ATools = { overpass: null };
  const cbs = {};
  ctx.ATools.overpass = async (q, ms, o) => {
    if (o && o.direct) throw new Error('no forts');
    const part = /building/.test(q) && !/highway/.test(q) ? 'buildings' : 'rest';
    cbs[part] = o;
    return { elements: [{ type: 'way', id: part === 'rest' ? 100 : 200, tags: part === 'rest' ? { highway: 'residential' } : { building: 'yes' }, geometry: [] }], fallback: 'openfreemap' };
  };
  const site = { lat: 41.6778, lng: 26.5559 };
  const L = await LA.load(site, 500, { standInAfter: 20000 });
  ok(L.late && L.late.parts.length === 2 && L.fallback === 'openfreemap' && L.elements.length === 2, 'ATLand.load with a stand-in names the parts waiting for OpenStreetMap');
  let got = null; L.late((j, parts) => { got = { j, parts }; });
  cbs.buildings.onOsm({ elements: [{ type: 'way', id: 1, tags: { building: 'yes' }, geometry: [] }, { type: 'way', id: 2, tags: { building: 'yes' }, geometry: [] }], osm3s: { timestamp_osm_base: 't' } });
  ok(got === null, 'the update waits until every part that used a stand-in has answered');
  cbs.rest.onOsm({ elements: [{ type: 'way', id: 3, tags: { highway: 'service' }, geometry: [] }], osm3s: { timestamp_osm_base: 't' } });
  ok(got && got.parts.length === 2 && got.j.elements.length === 3 && !got.j.fallback && got.j.failed.length === 0 && !got.j.elements.some(e => e.id === 100 || e.id === 200), 'when both answered, the OpenStreetMap elements replace the stand-in ones (no stand-in left)');
  const L2 = await LA.load(site, 500, { standInAfter: 20000 });
  let got2 = 'x'; L2.late((j, parts) => { got2 = { j, parts }; });
  cbs.buildings.onOsm({ elements: [{ type: 'way', id: 1, tags: { building: 'yes' }, geometry: [] }] }); cbs.rest.onGiveUp();
  ok(got2 && got2.parts.length === 1 && got2.j.fallback === 'openfreemap' && got2.j.elements.length === 2, 'one part answered and one gave up: the answered part replaces its stand-in, the other stays');
  const L3 = await LA.load(site, 500, { standInAfter: 20000 });
  let got3 = 'x'; L3.late((j, parts) => { got3 = { j, parts }; });
  cbs.buildings.onGiveUp(); cbs.rest.onGiveUp();
  ok(got3 && got3.j === null, 'both gave up: null, the model keeps its stand-in');
})();

// Wikidata landmarks: the entity API for the ids that the map data names (main path), the SPARQL box query as a second
// source with one retry and a cache, and a failure that is reported instead of an empty list.
const wikidataChecks = (async () => {
  const D = ctx.window.ATData, site = { lat: 41.6778, lng: 26.5559 }, mpd = U.mpd(site.lat);
  const store = {}; ctx.window.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  ctx.window.ATOOLS_WD_RETRY = 0;
  const els = [{ type: 'relation', id: 1, tags: { building: 'mosque', wikidata: 'Q184534' }, members: [{ role: 'outer', geometry: [{ lat: 41.6778, lon: 26.5559 }, { lat: 41.6780, lon: 26.5561 }] }] },
    { type: 'node', id: 2, lat: 41.678, lon: 26.556, tags: { wikidata: 'Q2' } }, { type: 'way', id: 3, tags: { building: 'yes', wikidata: 'bad' }, geometry: [] }, { type: 'way', id: 4, tags: { building: 'yes' }, geometry: [] }];
  const W = D.wikidataIds(els);
  ok(W.ids.join() === 'Q184534,Q2' && Math.abs(W.at.Q184534.lat - 41.6779) < 1e-6 && W.at.Q2.lng === 26.556, 'wikidataIds: the ids in the tags of relations and nodes (not a malformed one), each with a point');
  const claim = (p, value, rank) => ({ [p]: [{ rank: rank || 'normal', mainsnak: { datavalue: { value } } }] });
  const ent = (id, label, claims) => ({ id, labels: label ? { tr: { value: label }, en: { value: 'English ' + label } } : {}, claims: { ...claim('P17', { id: 'Q43' }), ...claims } });
  const entities = {
    Q184534: ent('Q184534', 'Selimiye Camii', { ...claim('P625', { latitude: 41.6779, longitude: 26.5560 }), ...claim('P2048', { amount: '+71', unit: 'http://www.wikidata.org/entity/Q11573' }), ...claim('P1435', { id: 'Q1' }), ...claim('P31', { id: 'Q32815' }), ...claim('P571', { time: '+1575-00-00T00:00:00Z' }), P527: [{ mainsnak: { datavalue: { value: { id: 'Q12493' } } }, qualifiers: { P1114: [{ datavalue: { value: { amount: '+9' } } }] } }] }),
    Q2: ent('Q2', 'A hotel', { ...claim('P31', { id: 'Q27686' }), ...claim('P2048', { amount: '+30', unit: 'http://www.wikidata.org/entity/Q11573' }) }),
    Q3: ent('Q3', 'Feet tower', { ...claim('P625', { latitude: 41.6781, longitude: 26.5562 }), ...claim('P2048', { amount: '+200', unit: 'http://www.wikidata.org/entity/Q3710' }), ...claim('P31', { id: 'Q200' }) }),
    Q4: ent('Q4', 'Far castle', { ...claim('P625', { latitude: 41.70, longitude: 26.60 }), ...claim('P31', { id: 'Q23413' }) }),
    Q5: ent('Q5', null, { ...claim('P625', { latitude: 41.6779, longitude: 26.5560 }), ...claim('P1435', { id: 'Q1' }) }),
    Q77: ent('Q77', 'Box Hamam', { ...claim('P31', { id: 'Q90' }), ...claim('P2048', { amount: '+14', unit: 'http://www.wikidata.org/entity/Q11573' }) }) };
  const labels = { Q32815: 'mosque', Q27686: 'hotel', Q200: 'tower', Q23413: 'castle', Q90: 'hammam' };
  let urls = [], sparql = 0, sparqlFail = 1, geo = 0, geoFail = true, geoHang = false;
  const sparqlAnswer = { results: { bindings: [{ item: { value: 'http://www.wikidata.org/entity/Q77' }, coord: { value: `Point(${site.lng + 30 / mpd[0]} ${site.lat + 20 / mpd[1]})` } }] } };
  ctx.ATools = { fetchJson: async url => {
    urls.push(url);
    if (/list=geosearch/.test(url)) { geo++; if (geoHang) return new Promise(() => {}); if (geoFail) throw Object.assign(new Error('timeout'), { why: 'The data server took too long to answer.' });
      const [la, ln] = decodeURIComponent(/gscoord=([^&]*)/.exec(url)[1]).split('|').map(Number); return { query: { geosearch: [{ title: 'Q77', lat: la + 20 / mpd[1], lon: ln + 30 / mpd[0] }, { title: 'bad', lat: 1, lon: 1 }] } }; }
    if (/query\.wikidata\.org/.test(url)) { sparql++; if (sparql <= sparqlFail) throw Object.assign(new Error('timeout'), { why: 'The data server took too long to answer.' });
      const pts = [...decodeURIComponent(url).matchAll(/Point\(([-\d.]+) ([-\d.]+)\)/g)].map(m => [+m[1], +m[2]]); sparqlAnswer.results.bindings[0].coord.value = `Point(${(pts[0][0] + pts[1][0]) / 2} ${(pts[0][1] + pts[1][1]) / 2})`; return sparqlAnswer; }
    const ids = decodeURIComponent((/ids=([^&]*)/.exec(url) || [])[1] || '').split('|'), claimsOn = /props=claims/.test(url), out = {};
    ids.forEach(id => { if (claimsOn && entities[id]) out[id] = entities[id]; else if (!claimsOn && labels[id]) out[id] = { id, labels: { en: { value: labels[id] } } }; else out[id] = { id, missing: '' }; });
    return { entities: out };
  } };
  // Entity API first; the SPARQL box query fails twice (the retry too): the list still has the landmark, the gap is named.
  sparqlFail = 99;
  let r = await D.heritage(site, 500, { ids: ['Q184534', 'Q2', 'Q3', 'Q4', 'Q5'], at: W.at });
  const sel = r.find(i => i.id === 'Q184534');
  ok(r.length === 2 && sel && sel.height === 71 && sel.listed && sel.kind === 'mosque' && sel.name === 'Selimiye Camii' && r.partial === 'box' && sparql === 2,
    `Wikidata entity API: Selimiye Camii with 71 m, listed, a mosque; a hotel, a height in feet, a far castle and an unnamed item are left out; the box query tried twice and its failure is named (partial: ${r.partial})`);
  ok(sel.year === 1575 && sel.domes === 9, 'a mosque keeps its year and the number of domes that Wikidata counts');
  ok(r.some(i => i.id === 'Q3') === false || r.find(i => i.id === 'Q3').height === null, 'a height not in metres is ignored');
  // The entity API fails: both parts need it, so the whole step fails.
  sparql = 0; sparqlFail = 0; const site2 = { lat: 41.0, lng: 28.9 };
  const savedFetch = ctx.ATools.fetchJson; ctx.ATools.fetchJson = async (url, o) => { if (/wbgetentities/.test(url)) throw Object.assign(new Error('x'), { why: 'down' }); return savedFetch(url, o); };
  let down = false; await D.heritage(site2, 500, { ids: ['Q900'], at: {} }).catch(() => { down = true; });
  ok(down, 'the entity API down: the items of the box query cannot be named either, so it is an error (the step shows "not reached" and Retry), not an empty list');
  ctx.ATools.fetchJson = savedFetch;
  // The box query alone (no ids in the map data): one retry after a failure, then it is cached for the next call and in localStorage.
  sparql = 0; sparqlFail = 1; urls = []; const site3 = { lat: 41.6778, lng: 26.5559 };
  r = await D.heritage({ lat: 41.1, lng: 29.1 }, 500, {});
  ok(sparql === 2 && r.length === 1 && r[0].name === 'Box Hamam' && r[0].height === 14 && r[0].kind === 'hammam' && !/OPTIONAL|P1435|P2048/.test(decodeURIComponent(urls.find(u => /query\.wikidata/.test(u)))) && !r.partial && Object.keys(store).some(k => /^atools\.wd5\./.test(k)), `the SPARQL box query lists only items and points (no joins, which time out), is retried once (${sparql} calls), the entity API names them (Box Hamam, 14 m, a hammam) and the answer is kept in localStorage`);
  const n0 = urls.length; r = await D.heritage({ lat: 41.1, lng: 29.1 }, 500, {});
  ok(urls.length === n0 && r.length === 1, 'the same site again does not ask Wikidata again');
  // The geosearch answers: the SPARQL service is not asked at all.
  geoFail = false; sparql = 0; geo = 0; urls = [];
  r = await D.heritage({ lat: 41.2, lng: 29.2 }, 500, {});
  ok(geo === 1 && sparql === 0 && r.length === 1 && r[0].name === 'Box Hamam' && r[0].height === 14 && !r.partial && /gsradius=7\d\d(&|$)/.test(urls[0]), `the geosearch lists the items in the box (radius ${(/gsradius=(\d+)/.exec(urls[0]) || [])[1]} m for a 1 km square), the entity API names them, the SPARQL service is not asked (${sparql} calls)`);
  // The geosearch hangs: after the hedge delay the SPARQL box query is asked too, and its answer is used.
  geoHang = true; ctx.window.ATOOLS_WD_HEDGE = 15; sparql = 0; sparqlFail = 0; geo = 0;
  r = await D.heritage({ lat: 41.3, lng: 29.3 }, 500, {});
  ok(geo === 1 && sparql === 1 && r.length === 1 && r[0].name === 'Box Hamam', 'a geosearch that does not answer: the SPARQL box query is asked as well after a short wait and the first answer is used');
  geoHang = false; delete ctx.window.ATOOLS_WD_HEDGE; geoFail = true;
  // Nothing answers: an error, so that the step shows "not reached" and Retry.
  sparql = 0; sparqlFail = 99; let threw = false; await D.heritage({ lat: 40.5, lng: 27.5 }, 500, {}).catch(() => { threw = true; });
  ok(threw, 'no ids and the box query failing: an error, not an empty list');
  // The geosearch says "too busy" in a normal answer (200 with { error }, as the real one does): it is asked again, the box
  // query is asked meanwhile, and the step succeeds without a Retry whichever of the two recovers.
  const busy = { error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy. Please try again later.' } }, real = ctx.ATools.fetchJson;
  let asks = 0; geoFail = false; sparqlFail = 99; sparql = 0;
  ctx.ATools.fetchJson = async (url, o) => (/list=geosearch/.test(url) && ++asks < 3 ? busy : real(url, o));
  r = await D.heritage({ lat: 41.4, lng: 29.4 }, 500, {});
  ok(asks === 3 && r.length === 1 && !r.partial, `a busy geosearch (200 with an error) is asked again until it answers, also when the box query fails (${asks} tries)`);
  asks = -99; sparqlFail = 0; sparql = 0;
  r = await D.heritage({ lat: 41.5, lng: 29.5 }, 500, {});
  ok(sparql === 1 && r.length === 1 && !r.partial, 'a geosearch that stays busy: the box query answers, no error');
  // A chunk of the entity API that fails once is asked again; one that never answers leaves a gap that is named and not kept.
  let once = 0; ctx.ATools.fetchJson = async (url, o) => { if (/props=claims/.test(url) && !once++) throw Object.assign(new Error('Failed to fetch'), { name: 'TypeError' }); return real(url, o); };
  entities.Q901 = entities.Q184534; r = await D.heritage(site, 500, { ids: ['Q901'], at: {}, box: false });
  ok(once === 2 && r.length === 1 && !r.partial, 'a dropped connection to the entity API is asked again by itself');
  const many = [...Array(60)].map((_, i) => 'Q' + (5000 + i)); entities.Q5000 = { ...entities.Q184534, id: 'Q5000' };
  ctx.ATools.fetchJson = async (url, o) => { if (/Q5055/.test(url)) throw new Error('503'); return real(url, o); };
  r = await D.heritage(site, 500, { ids: many, at: {}, box: false });
  ok(r.length === 1 && r.partial === 'entities', 'one chunk of the entity API that does not answer costs only its own items, and the gap is named');
  // The names of the kinds missing: an unlisted hammam cannot be recognised, so the list is not whole and is not stored.
  const kept = Object.keys(store).length; entities.Q77.claims.P31[0].mainsnak.datavalue.value = { id: 'Q91' }; labels.Q91 = 'hammam'; entities.Q78 = { ...entities.Q77, id: 'Q78' };
  const geo78 = down => async (url, o) => { if (down && /props=labels/.test(url)) throw new Error('503'); const j = await real(url, o); return j.query ? { query: { geosearch: j.query.geosearch.map(g => ({ ...g, title: g.title === 'Q77' ? 'Q78' : g.title })) } } : j; };
  ctx.ATools.fetchJson = geo78(true); r = await D.heritage({ lat: 41.6, lng: 29.6 }, 500, {});
  const kept2 = Object.keys(store).length; ctx.ATools.fetchJson = geo78(false); const r2 = await D.heritage({ lat: 41.6, lng: 29.6 }, 500, {});
  ok(r.partial === 'box' && kept2 === kept && r2.length === 1 && !r2.partial, 'a list without the names of the kinds is named as partial and not stored, and the next try gets it whole');
  ctx.ATools.fetchJson = real;
  // Tree heights far north: web-mercator pixels are short on the ground there, so a coarser overview does (2 km at 65.6° N was
  // "window too large" before). The image is made up of the levels of the real file; the window it asks for is measured.
  { const A = { window: { }, ATUtm: U, Math, Float32Array, isNaN, Object, Error }; let asked = null;
    A.ATCog = { open: async () => { const lv = [32768, 16384, 8192, 4096, 2048].map((W, k) => ({ W, H: W, TW: 512, sx: 1.194 * 2 ** k })); const X = 40075016.686; const kx = 447, ky = 262; lv.forEach(l => { l.x0 = kx / 1024 * X - X / 2; l.y0 = X / 2 - ky / 1024 * X; }); return { levels: lv }; },
      pixel: (l, x, y) => [(x - l.x0) / l.sx, (l.y0 - y) / l.sx],
      read: async (l, x0, y0, x1, y1) => { x0 = Math.floor(x0); y0 = Math.floor(y0); const w = Math.ceil(x1) - x0, h = Math.ceil(y1) - y0; asked = { sx: l.sx, tiles: (Math.floor(x1 / 512) - Math.floor(x0 / 512) + 1) * (Math.floor(y1 / 512) - Math.floor(y0 / 512) + 1) }; if (asked.tiles > 64) throw new Error('COG: window too large'); return { data: new Uint8Array(w * h), w, h, x0, y0 }; } };
    require('vm').runInNewContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'assets', 'lib', 'canopy.js'), 'utf8'), A);
    const got = []; for (const half of [500, 1000, 1500, 2500]) { try { const c = await A.window.ATCanopy.load({ lat: 65.6009, lng: -22.75354 }, half); got.push(c.tall === 0 && asked.sx * Math.cos(65.6009 * Math.PI / 180) <= c.res * 1.01 ? asked.tiles : 'coarse'); } catch (e) { got.push(e.message); } }
    ok(got.every(t => t <= 64), `tree heights at 65.6° N: 1, 2, 3 and 5 km squares are read within 64 tiles, as fine as the grid (${got.join(', ')} tiles)`); }
  geoFail = true; sparqlFail = 99;
  // More than 50 ids go in chunks of 50.
  urls = []; await D.heritage(site, 500, { ids: [...Array(120)].map((_, i) => 'Q' + (1000 + i)), box: false });
  ok(urls.filter(u => /props=claims/.test(u)).length === 3, '120 Wikidata ids are read in three requests of at most 50');
})();
  const { packChecks, rhinoChecks, writerChecks } = require('./unit-writers.js');   // here and not at the top: that part runs after this one
  Promise.all([mosaicChecks, sunChecks, laserChecks, ghslChecks, coverChecks, bareChecks, nationalChecks, writerChecks, osmChecks, wikidataChecks, packChecks, rhinoChecks]).then(() => { console.log(failed() ? `\n${failed()} failed` : '\nall unit checks passed'); process.exit(failed() ? 1 : 0); });
});
