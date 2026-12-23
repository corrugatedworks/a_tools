// Site Model: builds a 3D site model from open data and exports it. See ../../README.md for data sources.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const rad = Math.PI / 180;
let site = ATools.getSite() || { lat: 40.1467, lng: 26.4086, name: 'Çanakkale' };
let SIZE = 1000, DETAIL = 801;
let M = null;   // the built model
const PRINT = new Set();   // buildings to 3D print (ids), picked for the laser files
let picking = false;

// ---------- Site picker ----------
const pick = ATools.baseMap('pick', [site.lat, site.lng], 14, { start: true });
// The map and the search say "Loading…" until the first tiles are drawn (and the search box until this script runs).
{ const wait = $('mapWait'), ready = () => { if (wait) wait.hidden = true; };
  pick.eachLayer(l => { if (l instanceof L.TileLayer) { l.once('load', ready); l.once('tileerror', () => setTimeout(ready, 2000)); } });
  setTimeout(ready, 12000);
  $('q').disabled = false; $('go').disabled = false; $('q').placeholder = 'Search a place or paste lat, lng'; }
const marker = L.circleMarker([site.lat, site.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#c8553d', fillOpacity: 1 }).addTo(pick);
// The site square: dark ink on the light map, light ink on the dark one.
const squareInk = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#ecebe6' : '#1b1b19';
const square = L.rectangle([[0, 0], [0, 0]], { color: squareInk(), weight: 1.4, fill: true, fillOpacity: 0.06, dashArray: '5 4' }).addTo(pick);
window.addEventListener('atools:theme', () => square.setStyle({ color: squareInk() }));
function drawSquare() {
  const h = SIZE / 2, Lc = ATUtm.local(site), a = Lc.ll(-h, -h), b = Lc.ll(h, h);
  square.setBounds([[a.lat, a.lng], [b.lat, b.lng]]);
}
function setSite(s, save = true) {
  site = s; marker.setLatLng([s.lat, s.lng]); drawSquare();
  $('where').textContent = (s.name ? s.name + ' · ' : '') + s.lat.toFixed(5) + ', ' + s.lng.toFixed(5);
  if (save) { ATools.setSite(s); queueHash(); buildState(); }
  nationalUi();
}
// Data one country publishes (assets/lib/opendata.js): its switches and buttons show only where the site lies in it.
function nationalUi() {
  const nat = ATOpen.national(site), lb = $('lod2Label'), tk = $('tkgmBtn');
  if (lb) lb.hidden = !nat.some(a => a.buildings3d);
  if (tk) tk.hidden = !nat.some(a => a.parcel);
}
setSite(site, false);
pick.fitBounds(square.getBounds(), { padding: [12, 12] });
pick.on('click', e => setSite({ lat: e.latlng.lat, lng: e.latlng.lng }));
$('go').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return;
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) { setSite({ lat: +m[1], lng: +m[2] }); pick.fitBounds(square.getBounds(), { padding: [12, 12] }); return; }
  try { const s = await ATools.geocode(q); if (!s) return alert('Place not found.'); setSite(s); pick.fitBounds(square.getBounds(), { padding: [12, 12] }); }
  catch { alert('Search failed. Tap the map instead.'); }
};
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });

function seg(id, fn) {
  document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v);
  }));
}
const segVal = id => (document.querySelector(`#${id} button.on`) || {}).dataset?.v;
// The side of the square, at most 5 km (ATools.MAX_HALF is half of it); the one place where the area is set.
const setSize = v => { SIZE = 2 * ATools.clampHalf((+v || 1000) / 2); };
seg('size', v => { setSize(v); drawSquare(); pick.fitBounds(square.getBounds(), { padding: [12, 12] }); scaleOptions(); isoLink(); });
// The isometric drawing (tools/iso-map) of the same site and about the same size.
function isoLink() { const el = $('isoLink'); if (el) el.href = `../iso-map/index.html?size=${[300, 500, 700, 1000].find(v => v >= Math.min(SIZE, 1000)) || 1000}`; }
isoLink();
seg('detail', v => { DETAIL = +v; });
seg('ground', () => {});
// Each preview belongs to its tab: the print preview goes when the 3D tab is left, the laser plates when the Laser tab is.
seg('dlTab', v => { document.querySelectorAll('.dl').forEach(d => d.hidden = d.dataset.tab !== v);
  if (v !== 'model' && $('xPreview').checked) { $('xPreview').checked = false; printPreview(); }
  if (v !== 'laser' && $('lExplode').checked) { $('lExplode').checked = false; explode(); }
  if (v === 'laser') laserInfo(); });

// ---------- Progress card ----------
const STEPS = [['dem', 'Elevation'], ['osm', 'OpenStreetMap: roads, water, land cover'], ['ovt', 'Overture Maps: buildings traced from imagery'], ['ghsl', 'Building heights (GHS-BUILT-H, 90 m)'], ['ghslc', 'Building height bands and use (GHS-BUILT-C, 10 m)'], ['ghsls', 'Built-up land, to check the buildings (GHS-BUILT-S, 10 m)'], ['s2', 'Sentinel-2 summer: image, vegetation, moisture'], ['s2w', 'Sentinel-2 winter: evergreen and deciduous'],
  ['hist', 'Water history 1984–2021 (JRC)'], ['bathy', 'Sea floor (EMODnet or ETOPO1)'], ['chm', 'Tree heights (Meta / WRI canopy, 1 m)'], ['lod2', 'Roof shapes (3DBAG LoD 2.2)'], ['wind', 'Wind, last year hour by hour (ERA5)'], ['wd', 'Listed buildings (Wikidata)'], ['shape', 'Shaping the ground'], ['analyse', 'Slope, aspect and flow'], ['assemble', 'Assembling the 3D model']];
let prog = {}, stepNote = {}, stepT0 = {}, stepEl = {}, tickTimer = 0;
function progress(title) {
  prog = {}; stepNote = {}; stepT0 = {}; stepEl = {}; const el = $('progress'); el.hidden = false; $('empty').hidden = true;
  el.innerHTML = `<h3>${title}<span id="pPct">0%</span></h3><div class="bar"><i id="pBar"></i></div><ol>${STEPS.map(([k, t]) => `<li id="p-${k}"><span>${t}</span><em></em><small class="el"></small></li>`).join('')}</ol>`;
  clearInterval(tickTimer); tickTimer = setInterval(showElapsed, 1000);
}
// The time each step has taken, ticking while it runs (from 3 s on) and kept when it is done.
function showElapsed() {
  STEPS.forEach(([k]) => { const li = $('p-' + k); if (!li) return; const t = stepEl[k] != null ? stepEl[k] : stepT0[k] ? (Date.now() - stepT0[k]) / 1000 : 0;
    li.querySelector('.el').textContent = t >= 3 ? Math.round(t) + ' s' : ''; });
  if (!Object.keys(stepT0).some(k => stepEl[k] == null)) clearInterval(tickTimer);
}
function step(k, state, note = '') {
  prog[k] = state; if (note !== null) stepNote[k] = note;
  if (state === 'run') { if (!stepT0[k]) { stepT0[k] = Date.now(); delete stepEl[k]; } } else if (stepT0[k] && stepEl[k] == null) stepEl[k] = (Date.now() - stepT0[k]) / 1000;
  const li = $('p-' + k); if (!li) return;
  li.className = state; if (note !== null) li.querySelector('em').textContent = note;
  const done = STEPS.filter(([s]) => /ok|skip|fail/.test(prog[s] || '')).length;
  $('pBar').style.width = Math.round(100 * done / STEPS.length) + '%'; $('pPct').textContent = Math.round(100 * done / STEPS.length) + '%';
}

// ---------- Water history (JRC Global Surface Water occurrence tiles, z13) ----------
async function waterHistory(o, half, size = 512) {
  const z = 13, Lc = ATUtm.local(o), a = Lc.ll(-half, -half), b = Lc.ll(half, half);
  const X0 = Math.floor(ATTerrain.tx(a.lng, z)), X1 = Math.floor(ATTerrain.tx(b.lng, z)), Y0 = Math.floor(ATTerrain.ty(b.lat, z)), Y1 = Math.floor(ATTerrain.ty(a.lat, z));
  if ((X1 - X0 + 1) * (Y1 - Y0 + 1) > 30) throw new Error('too many tiles');
  const tiles = new Map();
  await Promise.all([...Array((X1 - X0 + 1) * (Y1 - Y0 + 1))].map(async (_, k) => {
    const x = X0 + k % (X1 - X0 + 1), y = Y0 + Math.floor(k / (X1 - X0 + 1));
    const r = await fetch(`https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/${z}/${x}/${y}.png`);
    if (!r.ok) return;   // no water at all in that tile
    const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = new OffscreenCanvas(256, 256), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    tiles.set(x + ',' + y, g.getImageData(0, 0, 256, 256).data);
  }));
  const occ = new Uint8Array(size * size), st = 2 * half / size; let any = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const ll = Lc.ll(-half + (i + 0.5) * st, half - (j + 0.5) * st), gx = ATTerrain.tx(ll.lng, z), gy = ATTerrain.ty(ll.lat, z);
    const t = tiles.get(Math.floor(gx) + ',' + Math.floor(gy)); if (!t) continue;
    const px = Math.floor((gx % 1) * 256), py = Math.floor((gy % 1) * 256), al = t[4 * (py * 256 + px) + 3];
    occ[j * size + i] = Math.round(al / 255 * 100); if (al) any++;
  }
  return { size, half, occ, any };
}

// ---------- Build ----------
const lineInBox = (pts, h) => pts.some(([x, y]) => Math.abs(x) <= h && Math.abs(y) <= h);
// The answers of the last build, step by step: a retry or the update with a late OpenStreetMap answer builds again
// from these and asks only for the steps being redone (DATA.v[step] = { v: the value, state, note }).
let DATA = null, BUILD_ID = 0;
const DATA_IDS = ['dBuild', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dHist', 'dBathy', 'dPlaces', 'dChm', 'dLod2'];
const dataKey = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, DETAIL, segVal('ground'), ...DATA_IDS.map(id => $(id).checked)]);
// opts.redo: a Set of step keys to fetch again (the others are taken from DATA); opts.late: the OpenStreetMap answer that
// came after a stand-in build (used instead of asking again).
async function build(opts = {}) {
  const myId = ++BUILD_ID, key0 = dataKey(), reuse = (opts.redo || opts.late) && DATA && DATA.key === dataKey() ? DATA.v : null, redo = opts.redo || new Set(), store = {};
  const run = (k, fn, keys = [k]) => {
    const old = reuse && reuse[k];
    if (old && !redo.has(k)) { keys.forEach(x => step(x, old.state[x], old.note[x])); store[k] = old; return Promise.resolve(old.v); }
    return fn().then(v => { store[k] = { v, state: Object.fromEntries(keys.map(x => [x, prog[x]])), note: Object.fromEntries(keys.map(x => [x, stepNote[x]])) }; return v; });
  };
  hideNote();
  const sig = buildSig(), o = { ...site }, half = ATools.clampHalf(SIZE / 2), want = { b: $('dBuild').checked, r: $('dRoads').checked, w: $('dWater').checked, t: $('dTrees').checked, s: $('dSat').checked, h: $('dHist').checked, sea: $('dBathy').checked, p: $('dPlaces').checked };
  $('build').disabled = true; $('status').textContent = '';
  // The title gives the area: the size chosen is the side of the square.
  progress(`Building model · ${SIZE >= 1000 ? +(SIZE * SIZE / 1e6).toFixed(2) + ' km²' : +(SIZE * SIZE / 1e4).toFixed(2) + ' ha'}`);
  const n = SIZE <= 500 && DETAIL > 401 ? 401 : DETAIL;
  step('dem', 'run');
  const dem = run('dem', () => ATTerrain.load(o, half, { n, ground: segVal('ground') || 'surface', onStep: s => step('dem', 'run', s) }).then(T => { step('dem', 'ok', `${T.src.split(' (')[0]} · ${n}×${n}`); return T; }, e => { step('dem', 'fail', e.why || e.message); throw e; }));
  const needOsm = want.b || want.r || want.w || want.t;
  if (needOsm) step('osm', 'run'); else step('osm', 'skip', 'off');
  // With "Start with the stand-in" the stand-in is used when OpenStreetMap has not answered in a while; it keeps asking.
  const standIn = $('osmBusy').value === 'standin' ? ATools.overpassBudget().standIn : undefined;
  const osm = !needOsm ? Promise.resolve(null) : opts.late ? Promise.resolve(opts.late).then(j => { step('osm', 'ok', `${j.elements.length.toLocaleString('en-US')} features · OpenStreetMap answered after the stand-in`); store.osm = { v: j, state: { osm: 'ok' }, note: { osm: stepNote.osm } }; return j; })
    : run('osm', () => ATLand.load(o, half, { buildings: want.b, standInAfter: standIn }).then(j => { step('osm', j.failed.length || j.forts === 'missing' ? 'fail' : 'ok', `${j.elements.length.toLocaleString('en-US')} features` + (j.failed.length ? ` · ${j.failed.join(', ')} not reached` : '') + (j.fallback ? ` · from ${j.fallback === 'overture' ? 'Overture' : 'OpenFreeMap'} (OpenStreetMap busy)` : '') + (j.forts === 'missing' ? ' · castle walls and bridges missing: press Rebuild' : '')); return j; }, e => { step('osm', 'fail', e.why || 'not reached'); return null; }));
  // Overture Maps: buildings OpenStreetMap lacks (traced from satellite imagery), and roads, water and land cover when OpenStreetMap is not reached.
  const themes = [want.b && 'buildings', want.r && 'transportation', (want.w || want.t || want.s) && 'base', want.p && 'places'].filter(Boolean);
  if (themes.length) step('ovt', 'run'); else step('ovt', 'skip', 'off');
  const pin = PIN || {}; PIN = null;
  const ovt = themes.length ? run('ovt', () => ATOverture.load(o, half, { themes, release: pin.overture, onStep: s => step('ovt', 'run', s) }).then(r => { step('ovt', 'ok', `${r.release.slice(0, 10)} · ${(r.counts.buildings || 0).toLocaleString('en-US')} buildings`); return r; }, e => { step('ovt', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  if (want.b) { step('ghsl', 'run'); step('ghslc', 'run'); step('ghsls', 'run'); } else { step('ghsl', 'skip', 'off'); step('ghslc', 'skip', 'off'); step('ghsls', 'skip', 'off'); }
  // Unknown heights: the 90 m average (GHS-BUILT-H), bounded by the 10 m height band and use class (GHS-BUILT-C).
  const pct = (n, all) => { const v = 100 * n / Math.max(1, all); return v > 0 && v < 1 ? '<1' : v > 99 && v < 100 ? '>99' : Math.round(v); };
  const ghsl = want.b ? run('ghsl', () => Promise.all([
    ATGhsl.load(o, half).then(g => { step('ghsl', 'ok', g.cells ? `median ${g.median.toFixed(0)} m` : 'no built cells'); return g.cells ? g : null; }, () => { step('ghsl', 'fail', 'not reached'); return null; }),
    ATGhsl.classes(o, half).then(c => { step('ghslc', 'ok', c.cells ? `${pct(c.share.residential, c.cells)}% residential · ${pct(c.share['non-residential'], c.cells)}% other` : 'no built cells'); return c.cells ? c : null; }, () => { step('ghslc', 'fail', 'not reached'); return null; })
  ]).then(([g, c]) => g || c ? Object.assign(g || { median: 0, cells: 0, at: () => 0, each: () => {} }, { cls: c }) : null), ['ghsl', 'ghslc']) : Promise.resolve(null);
  // Built-up land from the satellite data: what the building outlines are checked against once they are known.
  const srf = want.b ? run('ghsls', () => ATGhsl.surface(o, half).then(S => { step('ghsls', 'ok', S.count ? `${Math.round(S.total).toLocaleString('en-US')} m² of building in the square` : 'no built-up land'); return S; }, () => { step('ghsls', 'fail', 'not reached'); return null; })) : Promise.resolve(null);
  if (want.s) step('s2', 'run'); else step('s2', 'skip', 'off');
  const s2 = want.s ? run('s2', () => ATSentinel.load(o, half, { id: pin.s2, onStep: s => step('s2', 'run', s) }).then(r => { step('s2', 'ok', `${r.date} · cloud ${Math.round(r.siteCloud * 100)}% on site`); return r; }, e => { step('s2', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  if (want.s) step('s2w', 'run'); else step('s2w', 'skip', 'off');
  const s2w = want.s ? run('s2w', () => ATSentinel.load(o, half, { id: pin.s2w, season: 'leafOff', bands: ['red', 'nir', 'green'], rgb: false, maxCloud: 40, tries: 3, onStep: s => step('s2w', 'run', s) }).then(r => { step('s2w', 'ok', `${r.date} · cloud ${Math.round(r.siteCloud * 100)}% on site`); return r; }, e => { step('s2w', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  // Measured tree heights: the open copy with CORS by default, or the owner's proxy when one is set.
  const proxy = ATools.chmProxy(), wantChm = want.t && $('dChm').checked;
  if (wantChm) step('chm', 'run'); else step('chm', 'skip', 'off');
  const chm = wantChm ? run('chm', () => ATCanopy.load(o, half, proxy || ATCanopy.MIRROR, { onStep: s => step('chm', 'run', s) }).then(r => { step('chm', 'ok', `${r.res.toFixed(1)} m grid · ${r.tiles} tile${r.tiles > 1 ? 's' : ''}${r.via === 'proxy' ? ' · proxy' : ''}`); return r; }, e => { step('chm', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  if (want.sea) step('bathy', 'run', 'after the map data'); else step('bathy', 'skip', 'off');
  // The sea floor is read only where the square has sea (known once the map data is in); inland it is skipped.
  const hasSea = jj => !!jj && (jj.sea.length > 0 || jj.elements.some(e => e.tags && (e.tags.natural === 'coastline' || e.tags.water === 'sea')));
  const bathy = want.sea ? run('bathy', () => Promise.all([osm, ovt]).then(([a, b]) => {
    if (!hasSea(mergeSources(a, b, o, half))) { step('bathy', 'skip', 'no sea in this square'); return null; }
    return ATOpen.bathymetry(o, half, n).then(r => { step('bathy', 'ok', r.src); return r; }, () => { step('bathy', 'fail', 'not reached'); return null; });
  })) : Promise.resolve(null);
  step('wind', 'run');
  const windY = pin.windYear || new Date().getUTCFullYear() - 1;
  const wind = run('wind', () => ATSunWind.fetchWind(o, windY).then(hours => { step('wind', 'ok', `${windY} · ${hours.length.toLocaleString('en-US')} hours`); return { year: windY, hours }; }, e => { step('wind', 'fail', e.why || 'not reached'); return null; }));
  if (want.p) step('wd', 'run', 'after the map data'); else step('wd', 'skip', 'off');
  // Listed and historic buildings: the Wikidata items that the map data names (they carry height and heritage status),
  // and a box search as a second source; so this step starts once the map data is in.
  if (opts.late) redo.add('wd');
  const wd = want.p ? run('wd', () => Promise.all([osm, ovt]).then(([j0, v0]) => {
    const W = ATData.wikidataIds([...(j0 ? j0.elements : []), ...(v0 ? v0.elements : [])]);
    return ATOpen.heritage(o, half, W);
  }).then(r => { step('wd', r.partial ? 'fail' : 'ok', `${r.length} listed or historic` + (r.partial === 'box' ? ' · box search not reached' : r.partial === 'entities' ? ' · items named on the map not reached' : '')); return r; }, () => { step('wd', 'fail', 'not reached'); return null; })) : Promise.resolve(null);
  if (want.h) step('hist', 'run'); else step('hist', 'skip', 'off');
  const hist = want.h ? run('hist', () => waterHistory(o, half).then(r => { step('hist', 'ok', r.any ? 'water found' : 'no water recorded'); return r; }, () => { step('hist', 'fail', 'not reached'); return null; })) : Promise.resolve(null);

  let T0;
  try { T0 = await dem; } catch (e) { $('status').textContent = 'Could not load the elevation. ' + (e.why || 'Try again in a minute.'); $('build').disabled = false; $('progress').hidden = true; if (!M) $('empty').hidden = false; return; }
  // Roof shapes from a national LoD2 model (3DBAG in the Netherlands), up to 1 km squares; the row shows only there.
  const lodA = ATOpen.national(o).find(a => a.buildings3d), wantLod = !!(lodA && want.b && $('dLod2').checked);
  if ($('p-lod2')) $('p-lod2').hidden = !lodA;
  if (wantLod && SIZE > 1000) step('lod2', 'skip', 'up to 1 km squares');
  else if (wantLod) step('lod2', 'run'); else step('lod2', 'skip', 'off');
  const lod = wantLod && SIZE <= 1000 ? run('lod2', () => lodA.buildings3d(o, half, { onStep: s => step('lod2', 'run', s) }).then(r => { step('lod2', 'ok', `${r.buildings.length.toLocaleString('en-US')} buildings${r.failed ? ` · ${r.failed} pages not read` : ''}`); return r; }, e => { step('lod2', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  const [jo, OV, G, S2, H, W, BA, WD, WI, CH, LB, SRF] = await Promise.all([osm, ovt, ghsl, s2, hist, s2w, bathy, wd, wind, chm, lod, srf]);
  const j = want.b ? withOwnBuildings(mergeSources(jo, OV, o, half), o, half) : mergeSources(jo, OV, o, half);
  await tick();

  // Layers from OSM.
  step('shape', 'run');
  const lay = j ? ATLand.parse(j, o, half) : { roads: [], rails: [], waterways: [], water: [], coast: [], cover: [], trees: [], rows: [], sea: [], metro: [] };
  if (j && !lay.sea.length && j.sea.length) { const Lc = ATUtm.local(o), P = r => r.map(([lng, lat]) => Lc.xy(lat, lng)); lay.sea = j.sea.map(pg => ({ outer: P(pg.outer), holes: pg.holes.map(P) })); }
  if (!want.r) { lay.roads = []; lay.rails = []; }
  if (!want.w) { lay.water = []; lay.waterways = []; lay.sea = []; }
  if (!want.t) { lay.trees = []; lay.rows = []; }
  // Sea: flat at sea level (some elevation tiles carry the sea floor). The natural ground (Tn) keeps everything else
  // as measured; T is shaped below for the model.
  const seaMask = lay.sea.length ? maskOf(T0, lay.sea) : null, waterMask = maskOf(T0, [...lay.sea, ...lay.water], lay.waterways.filter(w => !w.tunnel));
  const Tn = { ...T0, z: Float32Array.from(T0.z) };
  if (seaMask) for (let k = 0; k < Tn.z.length; k++) if (seaMask[k]) Tn.z[k] = 0;
  ATTerrain.stats(Tn);
  // Sudden jumps eased for the model before it is shaped (pads, benches and beds stay crisp on it): the shore of a flat
  // sea becomes a bank along the real coastline, and steps and teeth anywhere else join the ground around them. Smooth
  // slopes and the sea keep their heights; the analysis keeps the natural ground (Tn).
  const ease = easeGround(Tn, seaMask, lay.sea), T = ATTerrain.stats({ ...Tn, z: ease.z });
  const shaped = ease.n ? [`${ease.n.toLocaleString('en-US')} nodes of sudden jumps eased`] : [];
  const benchRoads = lay.roads.filter(r => r.car && !r.bridge && !r.tunnel && !r.area).map(r => ({ pts: r.pts, width: r.width })), beds = lay.waterways.filter(w => !w.tunnel);
  if ($('rBench').checked && lay.roads.length) { ATTerrain.benches(T, benchRoads); shaped.push('road benches'); }
  if ($('rChan').checked && lay.waterways.length) { ATTerrain.channels(T, beds); shaped.push('stream beds'); }
  // The sea stays at sea level: a bench along a shore road or a pad under a harbour building must not lift a sea node
  // (it left humps up to 1.8 m in the flat sea at Sinop, 134 nodes of 15 000).
  const flatSea = (G = T) => { if (!seaMask) return; for (let k = 0; k < G.z.length; k++) if (seaMask[k]) G.z[k] = Tn.z[k]; ATTerrain.stats(G); };
  flatSea();
  const massOpts = () => ({ defH: +$('bDefH').value || 9, floorH: +$('bFloorH').value || 3, ground: (x, y) => ATTerrain.at(T, x, y), ghsl: G, heritage: WD });
  // Buildings cut to the square, so the model has a clean edge.
  const cut = bs => bs.flatMap(b => clipToSquare(b, half)).map(b => ({ ...b, holes: b.holes.filter(h => h.length >= 3 && Math.abs(ATTerrain.signedArea(h)) > 1) }))
    .filter(b => b.outer.length >= 3 && Math.abs(ATTerrain.signedArea(b.outer)) > (b.wall ? 0.3 : 2));
  // Roof shapes from the data (roof:shape, building parts), and guessed house roofs when asked; only on buildings
  // wholly inside the square (those cut by its edge stay blocks).
  let roofN = null;
  const roofed = bs => { if (!$('dRoofs').checked) return bs;
    roofN = ATFabric.roofs(bs, { floorH: +$('bFloorH').value || 3, guess: $('dRoofGuess').checked, keep: m => m.outer.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half) }); return bs; };
  let buildings = j && want.b ? cut(roofed(ATFabric.masses(j, o, half, massOpts()))) : [];
  if ($('rPads').checked && buildings.length) { ATTerrain.pads(T, buildings, Math.max(2, T.step * 1.5)); flatSea(); buildings = cut(roofed(ATFabric.masses(j, o, half, massOpts()))); shaped.push('building pads'); }
  let lod2 = null;
  if (LB && LB.buildings.length) { const r = mergeLod2(buildings, LB, T, half); buildings = r.buildings; lod2 = { n: r.n, all: r.all, replaced: r.replaced, credit: LB.credit, src: LB.src }; }
  // Castle and city walls, defensive towers and bridge decks stand on the shaped ground like buildings. No wall or tower
  // overlaps another or a mapped building.
  const gAt = (x, y) => ATTerrain.at(T, x, y), walls = want.b ? cut(ATLand.wallSolids(lay.walls || [], lay.towers || [], gAt, buildings)) : [], decks = cut(ATLand.bridgeSolids(lay.roads || [], gAt));
  // Minarets, bell towers and monuments (OpenStreetMap nodes) by rule, next to the mosque or church they belong to.
  const spires = want.b ? cut(ATLand.spireSolids({ spires: lay.spires || [], monuments: lay.monuments || [] }, buildings, WD, gAt)) : [];
  buildings = buildings.concat(walls, spires, decks);
  // Sea floor under the sea (the model ground only; the analysis keeps the sea at 0 m).
  let seaDepth = 0;
  if (BA && seaMask) { seaDepth = ATOpen.seaFloor(T, seaMask, BA); ATTerrain.stats(T); shaped.push(`sea floor to ${Math.round(seaDepth)} m`); }
  // Tx: the same shaping on the measured ground, for the drawings and GIS files (the analysis uses Tn).
  let Tx = T;
  if (ease.n) {
    Tx = ATTerrain.stats({ ...Tn, z: Float32Array.from(Tn.z) });
    if ($('rBench').checked && lay.roads.length) ATTerrain.benches(Tx, benchRoads);
    if ($('rChan').checked && lay.waterways.length) ATTerrain.channels(Tx, beds);
    flatSea(Tx);
    if ($('rPads').checked) { ATTerrain.pads(Tx, buildings.filter(b => !b.wall && !b.bridge).map(b => ({ outer: b.outer, holes: b.holes })), Math.max(2, T.step * 1.5)); flatSea(Tx); }
    if (BA && seaMask) { ATOpen.seaFloor(Tx, seaMask, BA); ATTerrain.stats(Tx); }
  }
  const landmarks = landmarkList(buildings);
  // How much of the built-up land has an outline (nothing to say without the satellite data or without buildings asked for).
  let outlineCover = null;
  if (SRF && want.b) { try { outlineCover = ATGhsl.coverage(SRF, buildings, half); outlineCover.from = outlineSources(buildings); } catch (e) { console.warn(e); } }
  step('shape', 'ok', shaped.join(', ') || 'as measured');
  await tick();

  step('analyse', 'run');
  // Slope, aspect, wetness, flow, flood and catchments describe the natural ground, before pads, benches and beds.
  const A = ATTerrain.analyse(Tn, { water: waterMask, sea: seaMask });
  const rep = ATTerrain.report(Tn, A);
  step('analyse', 'ok', `${A.streams.length} flow lines`);
  await tick();

  step('assemble', 'run');
  const cover = ATLand.raster(lay, buildings, half, 1024);
  // Land cover in nine classes from the satellite scenes, the terrain and the mapped layers.
  const lc = S2 ? ATCover.classify({ s2: S2, winter: W, T: Tn, A, cover }) : null;
  let trees = want.t ? ATLand.trees(lay, cover, half, { s2: S2, lc, max: SIZE >= 3000 ? 60000 : 45000 }) : [], chmNote = null;
  // Measured tree heights, when the proxy answered: heights under the crowns, rule-placed trees without canopy
  // dropped, tall canopy with no tree given one (conifer or broadleaf from the winter scene).
  if (CH && want.t) {
    const r = ATCanopy.applyTo(trees, CH, { cover, max: SIZE >= 3000 ? 60000 : 45000 }); trees = r.trees;
    trees.forEach(t => { if (t.src === 'chm' && lc) t.kind = ATCover.leafAt(lc, t.x, t.y) || 'broad'; });
    chmNote = { changed: r.changed, removed: r.removed, added: r.added };
  }
  if (!sameSite(ED.site, o)) { ED.h.clear(); ED.undo = []; }
  ED.site = { lat: o.lat, lng: o.lng };
  M = { site: o, half, T, Tx, eased: ease.n, T0: Tn, sea: seaMask, A, rep, cache: {}, lay, buildings, trees, cover, outlineCover, s2: S2, s2w: W, lc, extra: {}, landmarks, chm: CH, chmNote, lod2, roofs: roofN, hist: H, ghsl: G, bathy: BA && seaMask && seaDepth < 0 ? { src: BA.src, credit: BA.credit, depth: seaDepth } : null, places: placeList(OV, WD, o, half), wind: WI, sw: {}, parcel: parcelLocal(o), heritage: WD || [], worldcover: OV ? OV.landCover : [], osmTime: j && j.osm3s ? j.osm3s.timestamp_osm_base : '', from: j ? j.from : {}, overture: OV ? OV.release : '', built: new Date(), mapSrc: mapSource(jo, OV), failed: failedSteps(store, jo) };
  M.groups = groupBuildings(M.buildings);   // the pieces of one building as one object, from here on
  M.interval = autoInterval(rep.relief);
  applyEdits();
  buildScene();
  step('assemble', 'ok', `${buildings.length.toLocaleString('en-US')} buildings · ${trees.length.toLocaleString('en-US')} trees`);
  report(); legend(); scaleOptions(true); updateSun(); drawRose(); printNote();
  try { layoutAfterBuild(); } catch (e) { console.error(e); }   // never leave the progress card up
  document.querySelectorAll('[data-x]').forEach(b => b.disabled = false); $('lExplode').disabled = false; $('lExplode').checked = false; $('lExpBox').hidden = true; $('xPreview').disabled = false; $('xPreview').checked = false; $('printPrevNote').hidden = true;
  pickOutline(); if (picking) pickMode(false);
  $('build').disabled = false;
  const osmGone = needOsm && (!jo || jo.failed.length), miss = [j || !needOsm ? '' : 'OpenStreetMap and Overture', S2 || !want.s ? '' : 'Sentinel-2'].filter(Boolean);
  $('status').textContent = `Model ready.` + (osmGone && OV ? ' OpenStreetMap did not answer, so roads, water and land cover come from Overture Maps.' : '') +
    (miss.length ? ` ${miss.join(' and ')} could not be loaded, so the model has less detail. Press "Rebuild" to try again.` : '') +
    (jo && jo.fallback ? ` OpenStreetMap was busy, so roads, water and land cover come from ${jo.fallback === 'overture' ? 'Overture' : 'OpenFreeMap'}${jo.forts === 'missing' ? '; castle walls, towers and bridges need OpenStreetMap itself and are missing: press "Rebuild" in a minute' : ''}.` : '');
  setTimeout(() => { $('progress').hidden = true; }, miss.length || osmGone ? 2500 : 700);
  if (OWN) $('ownNote').textContent = ownNoteText();
  builtSig = sig; buildState();
  DATA = { key: key0, v: store };
  if (myId === BUILD_ID) watchOsm(myId, jo, key0);
  strip.fold(true);   // the setup folds to its strip; the notes of the build would be hidden with it
  if (strip.folded() && $('status').textContent !== 'Model ready.') ATools.toast($('status').textContent, 9000);
  ATools.track('terrain-model/build/' + SIZE);
}
const tick = () => new Promise(r => setTimeout(r, 0));
// ---------- Sources that did not answer: a note in the corner, Retry, and the late OpenStreetMap answer ----------
const SHORT = { dem: 'Elevation', osm: 'OpenStreetMap', ovt: 'Overture Maps', ghsl: 'Building heights (GHSL)', ghsls: 'Satellite built-up data', s2: 'Sentinel-2 summer', s2w: 'Sentinel-2 winter', hist: 'Water history', bathy: 'Sea floor', chm: 'Tree heights', lod2: '3DBAG roofs', wind: 'Wind', wd: 'Listed buildings (Wikidata)' };
// What a source that did not answer leaves out of the model, in plain words (the note on the model and the report).
const FAIL_WHY = { dem: 'The elevation data did not answer, so there is no ground.', osm: 'OpenStreetMap did not answer completely, so some roads, water, land cover or buildings may be missing.',
  ovt: 'Overture Maps did not answer, so buildings that OpenStreetMap lacks are missing.', ghsl: 'The satellite building heights did not answer, so building heights come from the type rules only.',
  ghsls: 'The satellite built-up data did not answer, so the model cannot say how complete the buildings are.', s2: 'The summer satellite image did not answer, so there is no land cover or vegetation from it.',
  s2w: 'The winter satellite image did not answer, so evergreen and deciduous trees cannot be told apart.', hist: 'The water history did not answer, so the map of past water is missing.',
  bathy: 'The sea floor data did not answer, so the sea stays flat.', chm: 'The tree height map did not answer, so trees get a typical height.', lod2: 'The 3D roof data did not answer, so the buildings have flat roofs.',
  wind: 'The wind data did not answer, so there is no wind rose.', wd: 'The list of listed and historic buildings did not answer, so the landmarks have no heights from Wikidata.' };
const failText = k => FAIL_WHY[k] || `${SHORT[k] || k} did not answer.`;
// Where the roads, water, land cover and buildings of the model came from.
function mapSource(jo, OV) {
  if (jo && jo.fallback) return jo.fallback === 'overture' ? 'Overture stand-in' : 'OpenFreeMap stand-in';
  if (jo && !jo.failed.length) return 'OpenStreetMap';
  if (jo) return OV ? 'OpenStreetMap (part) and Overture' : 'OpenStreetMap (part)';
  return OV ? 'Overture stand-in' : 'none';
}
// ---------- Do the building outlines cover the built-up land? (satellite built-up surface against the footprints) ----------
const COVER_LOW = 0.5;   // below this share the outlines are called incomplete
// Which sources the outlines in the model come from, for the sentence that says they are incomplete.
function outlineSources(bs) {
  const b = bs.filter(x => !x.wall && !x.bridge), traced = x => x.tags && x.tags['overture:source'] != null, ovt = b.some(traced);
  const own = b.some(isOwn), osmOnly = b.some(x => !traced(x) && !isOwn(x)), names = [own && 'your file', osmOnly && 'OpenStreetMap', ovt && 'Overture'].filter(Boolean);
  return names.length ? names.join(names.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1') : 'the map data';
}
const coverShare = () => M && M.outlineCover && M.outlineCover.share != null ? M.outlineCover.share : null;
const coverLow = () => coverShare() != null && coverShare() < COVER_LOW;
// "About 38 % of the built-up area has a building outline" (and for almost none, in other words).
const coverSentence = () => coverShare() < 0.02 ? 'Hardly any of the built-up area has a building outline' : `About ${Math.round(100 * coverShare())} % of the built-up area has a building outline`;
// The short note on the model view; empty when the outlines are good enough or could not be checked.
const coverNote = () => !coverLow() ? '' : coverShare() < 0.02 ? `Buildings are missing here: hardly any of the built-up area has an outline in ${M.outlineCover.from}.` : `Buildings are incomplete here: only about ${Math.round(100 * coverShare())} % of the built-up area has an outline in ${M.outlineCover.from}.`;
// The credit for outlines from your file, empty when the model has none.
const ownCredit = () => M && M.from && M.from.ownBuildings ? `Building outlines from your file${OWN ? ' (' + OWN.name + ')' : ''}` : '';
// One clause for the notes of exports and sheets, so a printed or exported model does not pass for complete.
const coverClause = () => !coverLow() ? '' : coverShare() < 0.02 ? 'Building outlines are missing here: hardly any of the built-up area has one' : `Building outlines are incomplete here: about ${Math.round(100 * coverShare())} % of the built-up area has one`;
// The switch for the layer that shows where the outlines are missing.
function gapSwitch() {
  const el = $('sGap'), has = !!(M && M.outlineCover && M.outlineCover.gap.length);
  el.disabled = !has; if (!has) el.checked = false;
  el.closest('label').title = has ? 'Colours the built-up land, as the satellite data sees it, where the model has no building outline' : 'Needs the satellite built-up data, and some built-up land without an outline';
}
// The steps to offer a Retry for: failed ones, and OpenStreetMap when a stand-in stands in for it.
function failedSteps(store, jo) {
  const out = Object.entries(store).filter(([k, e]) => Object.values(e.state).some(x => x === 'fail')).map(([k]) => k);
  if (jo && (jo.fallback || jo.failed.length) && !out.includes('osm') && !(jo.late && jo.late.parts.length)) out.push('osm');
  if (!jo && !out.includes('osm') && ($('dBuild').checked || $('dRoads').checked || $('dWater').checked || $('dTrees').checked)) out.push('osm');
  return out;
}
// The OpenStreetMap answer that came after a stand-in build and was not taken: { j, key }. It stays on offer, in the note
// on the model and in the Report tab, until it is used or another model is built.
let LATE = null, lateHidden = false;
let noteTimer = 0, noteState = { osmT0: 0, msg: '', failed: [], cover: '' };
function hideNote() { clearInterval(noteTimer); noteState = { osmT0: 0, msg: '', failed: [], cover: '' }; $('dataNote').hidden = true; }
function renderNote() {
  const el = $('dataNote'), n = noteState, rows = [];
  if (n.osmT0) { const t = Math.round((Date.now() - n.osmT0) / 1000); rows.push(`<div class="row"><i class="spin"></i><span>Waiting for OpenStreetMap… ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</span></div>`); }
  if (LATE && !lateHidden) rows.push(`<div class="row late"><span>The data from OpenStreetMap has arrived, but the model still uses the stand-in data.</span><button type="button" class="btn" data-late="use">Use the OpenStreetMap data</button><button type="button" class="quiet" data-late="hide" title="You can still take the data from the Report tab">Hide</button></div>`);
  if (n.msg) rows.push(`<div class="row"><span>${escH(n.msg)}</span></div>`);
  if (n.cover) rows.push(`<div class="row"><span>${escH(n.cover)}</span>${M && M.outlineCover && M.outlineCover.gap.length && !$('sGap').checked ? '<button type="button" class="btn" data-gap="show">Show where</button>' : ''}<button type="button" class="btn" data-gap="dismiss">Dismiss</button></div>` +
    (M ? `<div class="row"><span>You can add the missing buildings to <a href="https://www.openstreetmap.org/edit#map=18/${M.site.lat.toFixed(5)}/${M.site.lng.toFixed(5)}" target="_blank" rel="noopener">OpenStreetMap</a>. Buildings you add there appear in the model the next time it is built.</span></div>` : ''));
  n.failed.forEach(k => rows.push(`<div class="row"><span>${escH(failText(k))}</span><button type="button" class="quiet" data-retry="${k}">Retry</button></div>`));
  el.innerHTML = rows.join(''); el.hidden = !rows.length;
  if (!n.osmT0) clearInterval(noteTimer);
}
function retrySteps(keys) {
  if (!M || $('build').disabled) return;
  build({ redo: new Set(keys) });
}
function useLate() {
  if (!LATE || $('build').disabled) return;
  if (dataKey() !== LATE.key) { ATools.toast('You changed the site or the data settings after this model was built. Press Rebuild, and OpenStreetMap is asked again.', 9000); return; }
  const j = LATE.j; LATE = null; build({ late: j });
}
document.addEventListener('click', e => { const g = e.target.closest && e.target.closest('[data-gap]'), l = e.target.closest && e.target.closest('[data-late]');
  if (l) { if (l.dataset.late === 'use') useLate(); else { lateHidden = true; renderNote(); } return; }
  if (g) { if (g.dataset.gap === 'show') { $('sGap').checked = true; repaint(); } else noteState.cover = ''; renderNote(); return; }
  const b = e.target.closest && e.target.closest('[data-retry]'); if (b) retrySteps(b.dataset.retry.split(',')); });
// After a build: show what did not answer, and follow the stand-in's OpenStreetMap request until it answers or gives up.
function watchOsm(id, jo, key0) {
  noteState = { osmT0: 0, msg: '', failed: (M && M.failed) || [], cover: coverNote() };
  const late = jo && jo.late && jo.late.parts.length ? jo.late : null;
  if (LATE && !(late && LATE.key === key0)) { LATE = null; dataQuality(); }   // a retry of another step keeps the answer on offer
  if (LATE) osmArrived();
  else if (late) {
    noteState.osmT0 = Date.now(); noteState.failed = noteState.failed.filter(k => k !== 'osm');
    clearInterval(noteTimer); noteTimer = setInterval(renderNote, 1000);
    late((j, got) => {
      if (id !== BUILD_ID) return;
      noteState.osmT0 = 0;
      if (!j) { noteState.msg = 'OpenStreetMap did not answer. The model keeps the stand-in.'; noteState.failed = [...new Set([...noteState.failed, 'osm'])]; if (M) { M.failed = noteState.failed.slice(); dataQuality(); } renderNote(); return; }
      noteState.msg = ''; renderNote(); askRebuild(id, j, key0);
    });
  }
  renderNote();
}
// It is no longer a source that did not answer.
function osmArrived() { noteState.failed = noteState.failed.filter(k => k !== 'osm'); M.failed = (M.failed || []).filter(k => k !== 'osm'); dataQuality(); }
// OpenStreetMap answered after the model was built from the stand-in: never replace the model without asking.
function askRebuild(id, j, key0) {
  if (dataKey() !== key0) { ATools.toast('OpenStreetMap answered for the earlier site or settings. Build again to use it.', 8000); hideNote(); return; }
  const changed = builtSig != null && buildSig() !== builtSig;
  const d = document.createElement('dialog'); d.className = 'tm-ask'; d.id = 'osmAsk';
  d.innerHTML = `<p><b>OpenStreetMap answered.</b> Rebuild the model with it?</p><p class="hint">${changed ? 'You changed settings since this model was built, so the rebuild uses the new settings. ' : ''}The ground and the other data already loaded are kept, so this is quick. The model stays as it is until you say yes. If you keep it, you can still take the new data later, from the note on the model or from the Report tab.</p><div class="row"><button type="button" class="btn" data-a="no">Keep this model</button><button type="button" class="btn primary" data-a="yes">Rebuild with OpenStreetMap</button></div>`;
  LATE = { j, key: key0 }; lateHidden = false; osmArrived();
  const close = yes => { d.close(); d.remove(); if (id !== BUILD_ID) return; if (yes) useLate(); renderNote(); dataQuality(); };
  d.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-a]'); if (a) close(a.dataset.a === 'yes'); });
  d.addEventListener('cancel', e => { e.preventDefault(); close(false); });
  document.body.appendChild(d); d.showModal();
}
let PIN = null;   // scenes and releases of an opened project, used by the next build
// Landmarks with their own height (the rules live in ATFabric.masses, shared by every tool); OSM and Overture
// landmarks without a Wikidata item keep the type defaults of ATFabric.estimate and are named here.
function landmarkList(buildings) {
  const out = [], seen = new Set();
  buildings.forEach(b => {
    const t = b.tags || {};
    if (b.bridge) return;
    if (b.wall) { if (b.landmark && !seen.has(b.landmark)) { seen.add(b.landmark); out.push({ name: b.landmark, h: b.height, why: b.est }); } return; }
    if (b.landmark) out.push({ name: b.landmark, h: +(b.height || b.z1 - b.z0).toFixed(1), why: b.est });
    else if (!b.known && (t.historic || /^(mosque|church|cathedral|castle|tower)$/.test(t.building || '')) && t.name) { b.landmark = t.name; out.push({ name: t.name, h: +(b.z1 - b.z0).toFixed(1), why: 'type default' }); }
  });
  return out;
}
// Labels: Wikidata's listed and historic buildings first, then Overture places by rank and confidence, at most
// labels at least 70 m apart (more on large sites), 18 to 24 in all. Tier 1 (listed buildings, landmarks) to 3 (small
// places) sets the size of the name and who gives way first: Wikidata items are tier 1, Overture's landmarks 2.
// Firms and blocks of flats that the places data files as landmarks are not names for a site plan.
const NOT_A_PLACE = /([iİıI]n[şŞsS]aat|apartman|\bapt\b|\bhomes?\b|residen|\bltd\b|\ba\.?ş\b|emlak|gayrimenkul|construction|real estate|\bofis\b|plaza\s+\d)/i;
function placeList(OV, WD, o, half) {
  const Lc = ATUtm.local(o), out = [], gap = Math.max(70, half / 6), most = half <= 500 ? 24 : 18;
  const add = p => { if (out.length >= most || Math.abs(p.x) > half * 0.97 || Math.abs(p.y) > half * 0.97) return; if (out.some(q => Math.hypot(q.x - p.x, q.y - p.y) < gap || q.name === p.name)) return; out.push(p); };
  (WD || []).slice().sort((a, b) => b.listed - a.listed || (b.height || 0) - (a.height || 0)).forEach(h => add({ name: h.name, kind: h.kind, x: h.x, y: h.y, src: 'wikidata', id: h.id, listed: h.listed, tier: 1 }));
  ((OV && OV.places) || []).slice().sort((a, b) => b.rank - a.rank || b.conf - a.conf).forEach(p => { if (NOT_A_PLACE.test(p.name)) return; const [x, y] = Lc.xy(p.lat, p.lon); add({ name: p.name, kind: p.kind, x, y, src: 'overture', tier: p.rank >= 3 ? 2 : 3 }); });
  return out;
}
// Sudden jumps in the ground eased for the model: first the shore of a flat sea (a bank about two grid steps wide,
// at least 5 m, along the coastline), then every step, tooth or wall left (a slope break over 0.5 m between neighbours
// on a fine grid, more on coarse ones, where the ground itself bends more between nodes). On a grid coarser than 5 m
// no node moves more than half a grid step from its measured height (a 6.25 m grid: about 3 m), so a high sea cliff
// is only rounded at its edge and not cut down; the cap follows the grid step, not the size of the square. Gives the
// heights and how many nodes changed.
function easeGround(Tn, seaMask, seaPolys) {
  const s = Tn.step, cap = s > 5 + 1e-6 ? s / 2 : Infinity, bank = ATTerrain.shoreBank(Tn, seaMask, seaPolys, Math.max(5, 2 * s));
  if (cap < Infinity) for (let k = 0; k < bank.length; k++) bank[k] = Math.max(Tn.z[k] - cap, Math.min(Tn.z[k] + cap, bank[k]));
  const r = ATTerrain.easeJumps({ ...Tn, z: bank }, { thr: Math.max(0.5, 0.02 * s * s), fixed: seaMask, cap, base: Tn.z });
  let n = 0; for (let k = 0; k < r.z.length; k++) if (Math.abs(r.z[k] - Tn.z[k]) > 0.01) n++;
  return { z: r.z, n };
}
// 0/1 mask of the grid nodes inside polygons or under lines (drawn on a canvas, one pixel per node).
function maskOf(T, polys, lines = []) {
  const n = T.n, c = document.createElement('canvas'); c.width = c.height = n;
  // Polygons are cut at the edge of the square, which lies in the middle of the outermost row of nodes: a canvas fill
  // covers that pixel only by half and the row was left unmasked (the sea at the border kept the ground tiles' values
  // and the sea floor rose to a rim there). Points on the edge are pushed out by two pixels.
  const g = c.getContext('2d'), X = v => { const x = (v + T.half) / T.step + 0.5; return x < 0.75 ? x - 2 : x > n - 0.75 ? x + 2 : x; };
  g.fillStyle = g.strokeStyle = '#000'; g.lineCap = g.lineJoin = 'round';
  const path = r => r.forEach((p, i) => i ? g.lineTo(X(p[0]), X(p[1])) : g.moveTo(X(p[0]), X(p[1])));
  polys.forEach(pg => { g.beginPath(); [pg.outer, ...(pg.holes || [])].forEach(r => { path(r); g.closePath(); }); g.fill('evenodd'); });
  lines.forEach(w => { g.beginPath(); path(w.pts); g.lineWidth = Math.max(1, (w.width || 2) / T.step); g.stroke(); });
  const d = g.getImageData(0, 0, n, n).data, m = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) m[k] = d[4 * k + 3] > 127 ? 1 : 0;
  return m;
}

// OpenStreetMap first. Overture adds the buildings OSM does not have (a footprint whose middle is not inside an OSM
// building), and stands in for roads, water and land cover when the OSM query for them failed.
function mergeSources(jo, ov, o, half) {
  if (!jo && !ov) return null;
  const osmEls = jo ? jo.elements : [], restOk = jo && !jo.failed.includes('rest'), bldOk = jo && !jo.failed.includes('buildings');
  const isB = e => e.tags && e.tags.building, ovEls = ov ? ov.elements : [];
  const out = [...osmEls], from = { osmBuildings: osmEls.filter(isB).length, overtureBuildings: 0, overtureLayers: false };
  // Grid of OSM building outlines (local metres) for the inside test.
  const Lc = ATUtm.local(o), cell = 50, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  osmEls.filter(isB).forEach(e => (e.type === 'way' ? [e.geometry] : (e.members || []).filter(m => m.role !== 'inner').map(m => m.geometry)).forEach(g => {
    if (!g || g.length < 4) return; const r = g.map(q => Lc.xy(q.lat, q.lon)), xs = r.map(p => p[0]), ys = r.map(p => p[1]);
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(r); }
  }));
  ovEls.forEach(e => {
    const t = e.tags || {};
    if (t.building) {
      const g = e.type === 'way' ? e.geometry : e.members[0].geometry, r = g.map(q => Lc.xy(q.lat, q.lon));
      const c = ATTerrain.interiorPoint(r) || r[0];
      if (bldOk && (grid.get(key(c[0], c[1])) || []).some(rr => ATLand.inside(c, rr))) return;
      out.push(e); from.overtureBuildings++;
    } else if (!restOk) { if (t['overture:cover'] && osmEls.length) return; out.push(e); from.overtureLayers = true; }
  });
  return { elements: out, osm3s: jo && jo.osm3s, sea: !restOk && ov ? ov.sea : [], from };
}
function autoInterval(relief) { for (const c of [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200]) if (relief / c <= 45) return c; return 250; }
const contourInterval = () => { const v = $('cInt').value; return v === 'auto' ? M.interval : +v; };

// ---------- Styles ----------
const STYLE = {
  clay: { bg: '#e9e7e1', ground: '#efece6', cover: { farmland: '#ebe8e0', grass: '#e9e9e1', park: '#e6e7dd', orchard: '#e8e8de', vineyard: '#ebe7df', scrub: '#e6e6dc', wood: '#e3e4d9', wetland: '#e4e8e6', sand: '#f2efe6', sport: '#e8e9df' },
    water: '#cdd8de', waterLine: '#b3c4cd', road: '#faf9f5', roadEdge: '#d6d2c8', path: '#dcd8cf', rail: '#9b978e', contour: 'rgba(70,66,58,0.28)', index: 'rgba(70,66,58,0.55)', build: '#d8d4ca',
    house: '#fbfaf7', tree: '#f4f3ee', conifer: '#efeee8', shrub: '#f1f0ea', base: '#d9d5cc', section: '#3b3934' },
  atlas: { bg: '#e8e6df', ground: '#f0eee6', cover: { farmland: '#ebe5cf', grass: '#e0e6cf', park: '#d4dfc2', orchard: '#d8dfbd', vineyard: '#e3dbc3', scrub: '#d2dbbb', wood: '#c1cfac', wetland: '#d2e0da', sand: '#eee4c9', sport: '#d9e3c4' },
    water: '#b3cad8', waterLine: '#8fb0c6', road: '#ffffff', roadEdge: '#cbc5b7', path: '#cfc8b8', rail: '#8a857a', contour: 'rgba(120,98,60,0.30)', index: 'rgba(120,98,60,0.60)', build: '#cfc9bb',
    house: '#f3f0e9', tree: '#9db08a', conifer: '#7f9a78', shrub: '#b7c39c', base: '#cfcabf', section: '#4a4337' },
  ink: { bg: '#f1f0ec', ground: '#fbfaf7', cover: { farmland: '#fbfaf7', grass: '#fbfaf7', park: '#f4f4f1', orchard: '#f4f4f1', vineyard: '#f4f4f1', scrub: '#f1f1ee', wood: '#ececea', wetland: '#f1f3f3', sand: '#fbfaf7', sport: '#f7f7f4' },
    water: '#e3e7ea', waterLine: '#1b1b19', road: '#ffffff', roadEdge: '#1b1b19', path: '#5c5b57', rail: '#1b1b19', contour: 'rgba(27,27,25,0.35)', index: 'rgba(27,27,25,0.75)', build: '#1b1b19',
    house: '#ffffff', tree: '#ffffff', conifer: '#ffffff', shrub: '#ffffff', base: '#ffffff', section: '#1b1b19' },
};
STYLE.sat = { ...STYLE.atlas, contour: 'rgba(255,255,255,0.35)', index: 'rgba(255,255,255,0.7)', road: 'rgba(255,255,255,0.85)', roadEdge: 'rgba(0,0,0,0.25)', tree: '#56704a', conifer: '#45603f', shrub: '#6f8656', house: '#ebe9e4', base: '#cfcabf' };
const sty = () => STYLE[segVal('style')] || STYLE.clay;
// The view behind the model: the style's paper in the light theme, the dark view colour in the dark one.
const viewBg = () => document.documentElement.getAttribute('data-theme') === 'dark' ? getComputedStyle(document.documentElement).getPropertyValue('--map-bg').trim() || '#33312d' : sty().bg;

// Analysis maps: class breaks and muted ramps; dominant classes stay pale.
const MAPS = {
  elev: { title: 'Elevation, m', ramp: ['#eef1e6', '#e1e7d2', '#e9e2c7', '#e2d2b3', '#d4bd9f', '#c4a993', '#b19d98'] },
  slope: { title: 'Slope, %', breaks: [5, 10, 15, 25, 35], labels: ['0–5 flat', '5–10 gentle', '10–15 moderate', '15–25 steep', '25–35 very steep', '> 35 extreme'], ramp: ['#f5f2e9', '#e8dfc4', '#dac39a', '#c99f6e', '#b07448', '#85492f'] },
  aspect: { title: 'Aspect (facing)', labels: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'Flat'], ramp: ['#9fb3c8', '#a9c2b7', '#c4cfa4', '#e2cf96', '#ecb98a', '#e2a493', '#c3a2b4', '#a6a8c4', '#f1efe8'] },
  wet: { title: 'Wetness index (TWI)', breaks: [4, 6, 8, 10, 12], labels: ['< 4 dry', '4–6', '6–8', '8–10', '10–12', '> 12 wet'], ramp: ['#f4f1e8', '#e2e7e2', '#c7d8df', '#a3c2d4', '#7aa6c4', '#4f7fa8'] },
  ndvi: { title: 'Vegetation (NDVI)', breaks: [0.1, 0.25, 0.4, 0.55, 0.7], labels: ['< 0.1 bare, built', '0.1–0.25', '0.25–0.4', '0.4–0.55', '0.55–0.7', '> 0.7 dense'], ramp: ['#f1eee6', '#e7e5cf', '#d5dcb4', '#b9cc95', '#94b276', '#6d915a'] },
  hist: { title: 'Water history, % of months', breaks: [10, 50, 90], labels: ['< 10 rare', '10–50 seasonal', '50–90 frequent', '> 90 permanent'], ramp: ['#d9e6ee', '#a9c6da', '#6f9ec0', '#3f6f97'] },
  tri: { title: 'Roughness (TRI), m', breaks: [0.5, 1, 2, 4, 8], labels: ['< 0.5 smooth', '0.5–1', '1–2', '2–4 rugged', '4–8', '> 8 very rugged'], ramp: ['#f5f2e9', '#e9e1cb', '#d9c7a4', '#c4a47c', '#a77f5c', '#7d5a45'] },
  tpi: { title: 'Landform (TPI)', labels: ['Valley floor', 'Lower slope', 'Flat', 'Mid-slope', 'Upper slope', 'Ridge, crest'], ramp: ['#7aa6c4', '#bcd2dc', '#f4f1e8', '#e6dfcc', '#d8bf98', '#b98a5e'] },
  curv: { title: 'Curvature (over 10 m)', breaks: [-2, -0.5, 0.5, 2], labels: ['Crests, strongly convex', 'Convex', 'Straight', 'Concave', 'Hollows, strongly concave'], ramp: ['#b98a5e', '#e1c9a3', '#f4f1e8', '#b9d0db', '#6f9ec0'] },
  flood: { title: 'Height above streams and water (HAND)', breaks: [1, 2, 5, 10], labels: ['< 1 m', '1–2 m', '2–5 m', '5–10 m', '> 10 m, out of reach'], ramp: ['#2f6690', '#5f93ba', '#9cc0d8', '#d5e4ec', null] },
  basins: { title: 'Catchments', ramp: ['#d9c5a0', '#b9cfa6', '#a9c6da', '#e2b9a6', '#c8bcd8', '#e6d79d', '#a7cdc3', '#d8b2c4', '#bfc79a', '#9fb8d6', '#e0c29a', '#b6d3b8'] },
  slr: { title: 'Sea level rise', ramp: ['#2f6690', '#5f93ba', '#9cc0d8'] },
  ndmi: { title: 'Moisture (NDMI)', breaks: [-0.2, 0, 0.2, 0.4], labels: ['< −0.2 dry, bare', '−0.2 to 0', '0 to 0.2', '0.2 to 0.4', '> 0.4 moist canopy'], ramp: ['#efe6d6', '#e6dfcb', '#d3d9c4', '#aac6c0', '#7ba4b1'] },
  ndwi: { title: 'Water (NDWI)', breaks: [-0.4, -0.2, 0, 0.2], labels: ['< −0.4 dense green', '−0.4 to −0.2', '−0.2 to 0 dry ground', '0 to 0.2 wet, shallow', '> 0.2 open water'], ramp: ['#e3e8d8', '#eeede3', '#f1eee8', '#bcd2dc', '#6f9ec0'] },
  ndbi: { title: 'Built-up (NDBI)', breaks: [-0.3, -0.1, 0, 0.1], labels: ['< −0.3 vegetation, water', '−0.3 to −0.1', '−0.1 to 0', '0 to 0.1 built or bare', '> 0.1 roofs, paving, rock'], ramp: ['#eaeee2', '#f3f1ea', '#e9dfd3', '#d8c3ae', '#b99a82'] },
  lc: { title: 'Land cover (Sentinel-2, by rule)', labels: ['Trees', 'Shrubs, maquis', 'Grass, meadow', 'Fields, crops', 'Wetland', 'Bare ground, sand, rock', 'Paved, sealed ground', 'Buildings', 'Water'] },
  leaf: { title: 'Evergreen and deciduous', labels: ['Evergreen trees and maquis', 'Deciduous trees and shrubs', 'Trees, leaf type unclear'], ramp: ['#71906b', '#cdb97c', '#c3cbb3'] },
  sunh: { title: 'Hours of direct sun', breaks: [2, 4, 6, 8, 10], labels: ['< 2 h', '2–4 h', '4–6 h', '6–8 h', '8–10 h', '> 10 h'], ramp: ['#5d6579', '#8e909a', '#bdb8a6', '#e2d29d', '#efbf6a', '#e39a4a'] },
  irr: { title: 'Solar irradiation, clear sky, kWh/m² a day', breaks: [2, 3, 4, 5, 6, 7], labels: ['< 2', '2–3', '3–4', '4–5', '5–6', '6–7', '> 7'], ramp: ['#5d6579', '#878a96', '#b0ad9f', '#d6cb9e', '#ebc77e', '#e8a95a', '#d6823f'] },
  wind: { title: 'Wind exposure (speed against open ground)', breaks: [0.5, 0.75, 0.9, 1.05], labels: ['< 50% sheltered', '50–75%', '75–90%', '90–105% open', '> 105% exposed'], ramp: ['#6f9b88', '#a9c4ae', '#e8ebe0', '#e6c7a4', '#cf8a68'] },
  chm: { title: 'Tree height, m', breaks: [2, 5, 10, 15, 20], labels: ['1–2 m', '2–5 m', '5–10 m', '10–15 m', '15–20 m', '> 20 m'], ramp: ['#e7ead8', '#cdd8b6', '#a9c193', '#86a874', '#628b5a', '#476f47'] },
  wc: { title: 'ESA WorldCover 2021 (via Overture)', labels: ['Trees', 'Shrubland', 'Grassland', 'Cropland', 'Wetland', 'Bare, sparse vegetation', 'Built-up'] },
  change: { title: 'Change since 2017', labels: ['New building or paving', 'Vegetation lost', 'Vegetation gained', 'Became water', 'Water receded'], ramp: ['#b8664a', '#dca97a', '#8fae7a', '#5f93ba', '#cbbd9e'] },
  burn: { title: 'Burn scars', labels: ['Low severity (dNBR 0.10–0.27)', 'Moderate-low (0.27–0.44)', 'Moderate-high (0.44–0.66)', 'High severity (> 0.66)', 'Regrowth (dNBR < −0.25)'], ramp: ['#ecd29f', '#dfa36f', '#c46b46', '#8f3b2c', '#a3c48f'] },
};
// The analysis ramps follow the style: Atlas and Satellite as drawn above; Clay half way to its warm grey, so the
// maps sit quietly on the model; Ink in greys by lightness (with the class order kept).
Object.values(MAPS).forEach(m => { if (m.ramp) m.base = m.ramp.slice(); });
function toneHex(h, style) {
  if (!h || style === 'atlas' || style === 'sat') return h;
  const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), L = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const out = style === 'ink' ? c.map(() => Math.round(L * 0.92 + 18)) : c.map((v, i) => Math.round(v * 0.55 + [233, 229, 220][i] * 0.2 + L * 0.25));
  return '#' + out.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}
function styleRamps(style = segVal('style')) { Object.values(MAPS).forEach(m => { if (m.base) m.ramp = m.base.map(h => toneHex(h, style)); }); }
// Land cover colours per style: soft and close to the ground colour, the woods and water a little stronger.
const LC_RAMP = {
  atlas: ['#93ab82', '#b7c299', '#d5ddb6', '#e8dfb5', '#aac8c1', '#ebe2cf', '#d2cec7', '#a29b91', '#a9c5d7'],
  clay: ['#cfccbf', '#dad7cb', '#e4e2d8', '#ece7d9', '#d5dbd8', '#f1ece2', '#dedad3', '#c3bdb3', '#cdd8de'],
  ink: ['#a2a29e', '#bdbdb9', '#d9d9d5', '#ebebe7', '#cdd3d5', '#f6f6f2', '#c8c8c4', '#5c5b57', '#e0e6e9'],
};
LC_RAMP.sat = LC_RAMP.atlas;
const lcRamp = () => LC_RAMP[segVal('style')] || LC_RAMP.atlas;
// Maps on the Sentinel-2 grid (row 0 north): colour per cell, class per cell (for the legend) and the class labels.
// Returns null when the data is missing; { loading } while a scene is still being read.
function gridMap(kind) {
  if (kind === 'sunh' || kind === 'irr' || kind === 'wind') {
    const r = swMap(kind); if (!r || r.loading || r.error) return r || null;
    const m = MAPS[kind]; return { n: r.n, cls: q => classOf(r.v[q], m.breaks), ramp: m.ramp, labels: m.labels, val: r.v, res: r };
  }
  if (kind === 'chm') { const c = M.chm; if (!c) return null; const m = MAPS.chm; return { n: c.n, cls: q => (isNaN(c.h[q]) || c.h[q] < 1 ? -1 : classOf(c.h[q], m.breaks)), ramp: m.ramp, labels: m.labels, val: c.h }; }
  const s = M.s2; if (!s) return null;
  const ix = (arr, m) => q => { const v = arr[q]; return isNaN(v) ? -1 : classOf(v, m.breaks); };
  if (['ndvi', 'ndmi', 'ndwi', 'ndbi'].includes(kind)) { const m = MAPS[kind]; return { n: s.n, cls: ix(s[kind], m), ramp: m.ramp, labels: m.labels }; }
  if (kind === 'lc') { if (!M.lc) return null; const c = M.lc.cls; return { n: M.lc.n, cls: q => c[q] - 1, ramp: lcRamp(), labels: MAPS.lc.labels }; }
  if (kind === 'leaf') { if (!M.lc) return null; const c = M.lc.cls, l = M.lc.leaf; return { n: M.lc.n, cls: q => (c[q] === 1 || c[q] === 2 ? (l[q] ? l[q] - 1 : 2) : -1), ramp: MAPS.leaf.ramp, labels: MAPS.leaf.labels, none: !M.s2w }; }
  if (kind === 'wc') { const w = wcGrid(); if (!w) return null; return { n: w.n, cls: q => w.cls[q] - 1, ramp: lcRamp().slice(0, 7), labels: MAPS.wc.labels, wc: w }; }
  if (kind === 'change' || kind === 'burn') {
    const r = M.extra[kind]; if (!r || r.loading) return { loading: true };
    if (r.error) return { error: r.error };
    const m = MAPS[kind]; return { n: r.n, cls: q => r.cls[q] - 1, ramp: m.ramp, labels: m.labels, res: r };
  }
  return null;
}
const GRID_KINDS = ['ndvi', 'ndmi', 'ndwi', 'ndbi', 'lc', 'leaf', 'chm', 'wc', 'change', 'burn', 'sunh', 'irr', 'wind'];
// ESA WorldCover (Overture's land_cover polygons) on the land cover grid, and how often it agrees with ours.
const WC_CODE = { forest: 1, shrub: 2, grass: 3, crop: 4, wetland: 5, mangrove: 5, barren: 6, moss: 6, snow: 6, urban: 7 };
function wcGrid() {
  if (M.cache.wc !== undefined) return M.cache.wc;
  if (!M.lc || !M.worldcover || !M.worldcover.length) return (M.cache.wc = null);
  const n = M.lc.n, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }), Lc = ATUtm.local(M.site), k = n / (2 * M.half);
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  M.worldcover.forEach(pg => {
    const v = WC_CODE[pg.cls]; if (!v) return;
    g.beginPath(); [pg.outer, ...pg.holes].forEach(r => { r.forEach(([lng, lat], i) => { const [x, y] = Lc.xy(lat, lng), X = (x + M.half) * k, Y = (M.half - y) * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); });
    g.fillStyle = `rgb(${v * 20},0,0)`; g.fill('evenodd');
  });
  const d = g.getImageData(0, 0, n, n).data, cls = new Uint8Array(n * n), conf = {};
  let both = 0, agree = 0;
  for (let q = 0; q < n * n; q++) {
    const v = d[4 * q]; cls[q] = v % 20 ? 0 : v / 20;
    const ours = M.lc.cls[q] === 8 ? 7 : M.lc.cls[q];
    if (!cls[q] || !ours || ours === 9) continue;
    both++; if (ours === cls[q]) agree++; else { const key = ours + '>' + cls[q]; conf[key] = (conf[key] || 0) + 1; }
  }
  const top = Object.entries(conf).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key, v]) => { const [a, b] = key.split('>').map(Number); return `${MAPS.lc.labels[a - 1].toLowerCase()} here, ${MAPS.wc.labels[b - 1].toLowerCase()} there (${Math.round(100 * v / both)}%)`; });
  return (M.cache.wc = { n, cls, agree: both ? agree / both : 0, both, top });
}
// Sun and wind maps on a surface model (ground, buildings, tree crowns), per season; the sun ones are traced in the
// background the first time they are asked for.
function swSurface() { return M.sw.S || (M.sw.S = ATSunWind.surface({ T: M.T, buildings: M.buildings, trees: M.trees, n: Math.min(200, Math.ceil(SIZE / 5)) })); }
function swMap(kind) {
  const season = $('season').value, key = kind + ':' + season;
  if (M.sw[key]) return M.sw[key];
  if (kind === 'wind') {
    if (!M.wind) return { error: 'The wind record (ERA5 via Open-Meteo) could not be loaded. Build again to retry.' };
    const S = swSurface(), R = ATSunWind.rose(M.wind.hours, ATSunWind.seasonMonths(season, M.site.lat));
    return (M.sw[key] = { n: S.n, v: ATSunWind.exposure(S, R, { reach: Math.min(400, Math.max(150, SIZE / 4)) }), rose: R, season });
  }
  const m0 = M; m0.sw[key] = { loading: true, msg: 'Tracing the sun over the ground, buildings and trees…' };
  setTimeout(async () => {
    try {
      const S = swSurface(), r = await ATSunWind.sun(S, m0.site.lat, m0.site.lng, ATSunWind.seasonDays(season, new Date().getFullYear(), m0.site.lat), { tz: ATSun.guessTz(m0.site.lat, m0.site.lng), stepMin: SIZE > 2000 ? 30 : 20, onStep: tick });
      m0.sw['sunh:' + season] = { n: S.n, v: r.hours, season }; m0.sw['irr:' + season] = { n: S.n, v: r.kwh, season };
    } catch (e) { console.error(e); m0.sw[key] = { error: 'The sun could not be traced: ' + e.message }; }
    if (M === m0) repaint();
  }, 30);
  return m0.sw[key];
}
// Change and burn maps need more scenes: read them the first time the map is chosen.
function ensureExtra(kind) {
  if (!M || !M.s2 || (kind !== 'change' && kind !== 'burn') || M.extra[kind]) return;
  const m0 = M, s = M.s2, d = new Date(s.date), opt = { rgb: false, near: d, tries: 3 };
  m0.extra[kind] = { loading: true };
  const job = kind === 'change'
    ? ATSentinel.load(m0.site, m0.half, { ...opt, from: new Date('2017-05-01'), to: new Date('2017-10-15'), bands: ['red', 'nir', 'green', 'swir16'] })
      .catch(() => ATSentinel.load(m0.site, m0.half, { ...opt, from: new Date('2018-05-01'), to: new Date('2018-10-15'), bands: ['red', 'nir', 'green', 'swir16'] }))
      .then(old => ({ ...ATCover.change(old, s, m0.cover), scene: old }))
    : ATSentinel.load(m0.site, m0.half, { ...opt, from: new Date(d - 790 * 864e5), to: new Date(d - 300 * 864e5), bands: ['nir', 'swir22', 'red'] })
      .then(pre => ({ ...ATCover.burn(pre, s, m0.cover), scene: pre }), () => ATCover.burn(null, s, m0.cover));
  job.then(r => { m0.extra[kind] = r; }, e => { m0.extra[kind] = { error: e.why || 'The earlier scene could not be read.' }; }).then(() => { if (M === m0) repaint(); });
}
// IPCC AR6 WGI Table 9.9: global mean sea level rise against 1995–2014, metres.
const SLR = {
  2050: [['SSP1-2.6, median', 0.19], ['SSP2-4.5, median', 0.20], ['SSP5-8.5, upper likely', 0.29]],
  2100: [['SSP1-2.6, median', 0.44], ['SSP2-4.5, median', 0.56], ['SSP5-8.5, upper likely', 1.01]],
};
const slrLevels = (sel = $('slrSel').value) => SLR[sel] ? SLR[sel].map(([name, rise]) => ({ name, rise, year: +sel })) : [{ name: 'Raised sea', rise: +sel.slice(1), year: '' }];
// Flooded land by level for the chosen scenario: 0 dry, 1 flooded at the lowest level, 2 at the next, ...
function slrClasses(sel = $('slrSel').value) {
  if (!M.sea) return null;
  const key = 'slr' + sel; if (M.cache[key]) return M.cache[key];
  const lv = slrLevels(sel), cls = new Uint8Array(M.T0.z.length), area = [];
  lv.forEach((l, q) => { const f = ATTerrain.inundate(M.T0, M.sea, l.rise); let c = 0; for (let k = 0; k < f.length; k++) if (f[k]) { c++; if (!cls[k]) cls[k] = q + 1; } area.push(c * M.T0.step ** 2); });
  return (M.cache[key] = { cls, levels: lv, area });
}
const tpiClass = k => { const t = M.A.tpi[k] / (M.A.tpiSd || 1); return t <= -1 ? 0 : t <= -0.5 ? 1 : t < 0.5 ? (M.A.slope[k] < 5 ? 2 : 3) : t < 1 ? 4 : 5; };
const classOf = (v, b) => { let k = 0; while (k < b.length && v >= b[k]) k++; return k; };
function elevBreaks() { const T = M.T, c = 7, s = (T.max - T.min) / c; return [...Array(c - 1)].map((_, k) => T.min + s * (k + 1)); }
// Colour of the analysis map at grid node k (or null).
function mapColor(kind) {
  const T = M.T, A = M.A;
  if (kind === 'elev') { const b = elevBreaks(); return k => MAPS.elev.ramp[classOf(T.z[k], b)]; }
  if (kind === 'slope') return k => MAPS.slope.ramp[classOf(Math.tan(A.slope[k] * rad) * 100, MAPS.slope.breaks)];
  if (kind === 'aspect') return k => MAPS.aspect.ramp[A.aspect[k] < 0 || Math.tan(A.slope[k] * rad) < 0.03 ? 8 : Math.round(A.aspect[k] / 45) % 8];
  if (kind === 'wet') return k => MAPS.wet.ramp[classOf(A.twi[k], MAPS.wet.breaks)];
  if (kind === 'tri') return k => MAPS.tri.ramp[classOf(A.tri[k], MAPS.tri.breaks)];
  if (kind === 'tpi') return k => MAPS.tpi.ramp[tpiClass(k)];
  if (kind === 'curv') return k => MAPS.curv.ramp[classOf(A.curv[k], MAPS.curv.breaks)];
  if (kind === 'flood') return k => ((M.sea && M.sea[k]) || isNaN(A.hand[k]) ? null : MAPS.flood.ramp[classOf(A.hand[k], MAPS.flood.breaks)]);
  if (kind === 'basins') return k => (A.basin[k] > 0 ? MAPS.basins.ramp[(A.basin[k] - 1) % MAPS.basins.ramp.length] : null);
  if (kind === 'slr') { const r = slrClasses(); if (!r) return () => null; const ramp = r.levels.length > 1 ? MAPS.slr.ramp : [MAPS.slr.ramp[1]]; return k => (r.cls[k] ? ramp[r.cls[k] - 1] : null); }
  return null;
}

// ---------- National LoD2 buildings ----------
// 3DBAG buildings take the place of the mapped buildings whose middle lies in their footprint. Inside the square they
// keep their roof shapes (triangles with heights above their ground, set on the model's ground at the footprint's middle
// height, the foot of the walls down to its lowest ground); those crossing the edge are cut to it as plain blocks.
function mergeLod2(buildings, LB, T, half) {
  const at = (x, y) => ATTerrain.at(T, x, y), inSq = r => r.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half);
  const bag = [];
  LB.buildings.forEach(b => {
    const whole = inSq(b.outer), outer = whole ? b.outer : clipSquare(b.outer, half);
    if (outer.length < 3 || Math.abs(ATTerrain.signedArea(outer)) < 2) return;
    const gs = outer.map(([x, y]) => at(x, y)), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2, h = Math.max(1, b.top - b.ground);
    bag.push({ gid: 'nl' + b.id, outer, holes: whole ? b.holes : [], z0, zm, z1: zm + h, height: h, known: false, est: '3dbag', tags: { building: 'yes', 'ref:bag:id': b.id },
      landmark: null, use: null, band: null, bag: { id: b.id, roof: b.roof, year: b.year }, lod2: whole ? { tris: b.tris, h } : null });
  });
  const C = 60, grid = new Map(), key = (i, j) => i + ',' + j;
  bag.forEach((b, k) => { const xs = b.outer.map(p => p[0]), ys = b.outer.map(p => p[1]);
    for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++) for (let j = Math.floor(Math.min(...ys) / C); j <= Math.floor(Math.max(...ys) / C); j++) { const q = key(i, j); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(k); } });
  const covered = m => { if (m.wall || m.bridge) return false; const c = [m.outer.reduce((s, p) => s + p[0], 0) / m.outer.length, m.outer.reduce((s, p) => s + p[1], 0) / m.outer.length];
    return (grid.get(key(Math.floor(c[0] / C), Math.floor(c[1] / C))) || []).some(k => ATTerrain.inside(c, bag[k].outer)); };
  const kept = buildings.filter(m => !covered(m));
  return { buildings: kept.concat(bag), n: bag.filter(b => b.lod2).length, all: bag.length, replaced: buildings.length - kept.length };
}
// The roof-shape triangles of a LoD2 building at the heights given (foot of the walls, ground at the middle); an edited
// height stretches the shape.
function lodTris(b, low, base) {
  const k = (b.z1 - b.zm) / b.lod2.h;
  return b.lod2.tris.map(t => t.map(([x, y, dz]) => [x, y, dz < 0.05 ? low : base + dz * k]));
}

// ---------- Plan painting (texture for the 3D ground and the plan PNG) ----------
function paint(px, { trees = false, buildings = true } = {}) {
  const st = sty(), half = M.half, k = px / (2 * half), T = M.T, A = M.A;
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d');
  const X = x => (x + half) * k, Y = y => (half - y) * k;
  const path = (r) => { r.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); };
  const poly = (pg, fill) => { g.beginPath(); [pg.outer, ...(pg.holes || [])].forEach(r => { path(r); g.closePath(); }); g.fillStyle = fill; g.fill('evenodd'); };
  const kind = $('mapOn').value, style = segVal('style');
  g.fillStyle = st.ground; g.fillRect(0, 0, px, px);
  const L = M.lay;
  // Base: satellite image, analysis map or land cover.
  const grid = (fn, n, cell, flipY) => {   // draw an n × n colour grid; flipY: rows from the south
    const cv = document.createElement('canvas'); cv.width = cv.height = n; const cg = cv.getContext('2d'), im = cg.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const col = fn(i, flipY ? n - 1 - j : j); if (!col) continue; const q = 4 * (j * n + i); im.data[q] = col[0]; im.data[q + 1] = col[1]; im.data[q + 2] = col[2]; im.data[q + 3] = col[3] == null ? 255 : col[3]; }
    cg.putImageData(im, 0, 0); g.imageSmoothingEnabled = cell; g.drawImage(cv, 0, 0, px, px);
  };
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const sat = style === 'sat' ? satImage() : null;
  if (sat) { const s = sat; grid((i, j) => { const q = 4 * (j * s.n + i); return [s.rgb[q], s.rgb[q + 1], s.rgb[q + 2], s.rgb[q + 3]]; }, s.n, true); }
  else {
    ATLand.paintOrder(L.cover).forEach(p => poly(p, st.cover[p.cls]));
  }
  const mc = mapColor(kind);
  if (mc) { const cache = {}, a = ['basins', 'slr', 'flood'].includes(kind) ? 200 : 235; grid((i, j) => { const col = mc(j * T.n + i); return col ? cache[col] || (cache[col] = [...hex(col), a]) : null; }, T.n, true, true); }
  const gm = GRID_KINDS.includes(kind) ? gridMap(kind) : null;
  if (gm && gm.cls) { const cache = {}, a = kind === 'change' || kind === 'burn' ? 215 : 235; grid((i, j) => { const c = gm.cls(j * gm.n + i), col = c >= 0 ? gm.ramp[c] : null; return col ? cache[col] || (cache[col] = [...hex(col), a]) : null; }, gm.n, true, false); }
  if ($('sShade').checked) {
    g.globalCompositeOperation = 'multiply';
    grid((i, j) => { const v = Math.round(255 * Math.min(1, 0.55 + 0.5 * A.shade[j * T.n + i])); return [v, v, v, 255]; }, T.n, true, true);
    g.globalCompositeOperation = 'source-over';
  }
  // Your underlay plan, with its opacity, centre, width and turn.
  if (UNDER) { const u = UNDER, w = +$('undW').value * k, h = w * u.h / u.w; g.save(); g.globalAlpha = +$('undOp').value; g.translate(X(+$('undX').value), Y(+$('undY').value)); g.rotate(-(+$('undR').value) * rad); g.drawImage(u.canvas, -w / 2, -h / 2, w, h); g.restore(); }
  // Water.
  if ($('sWater').checked) {
    L.sea.forEach(p => poly(p, st.water)); L.water.forEach(p => poly(p, st.water));
    if (kind === 'hist' && M.hist) { const h = M.hist, m = MAPS.hist; grid((i, j) => { const v = h.occ[j * h.size + i]; return v ? [...hex(m.ramp[classOf(v, m.breaks)]), 230] : null; }, h.size, false); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    L.waterways.filter(w => !w.tunnel).forEach(w => { g.beginPath(); path(w.pts); g.strokeStyle = st.water; g.lineWidth = Math.max(1, w.width * k); g.stroke(); if (style === 'ink') { g.strokeStyle = st.waterLine; g.lineWidth = 1; g.stroke(); } });
    if (style === 'ink') { g.strokeStyle = st.waterLine; g.lineWidth = 1.2; L.coast.forEach(cl => { g.beginPath(); path(cl); g.stroke(); }); }
  }
  // Flow lines from the terrain analysis.
  if ($('sFlow').checked) {
    g.strokeStyle = style === 'sat' ? 'rgba(170,215,255,0.9)' : '#5f8fb5'; g.lineCap = 'round'; g.lineJoin = 'round';
    A.streams.forEach(s => { g.beginPath(); path(s.pts); g.lineWidth = Math.max(1, Math.log10(s.area / 1e4 + 1) * 3 * px / 2048); g.stroke(); });
  }
  // Contours.
  const ci = contourInterval();
  if (ci > 0) {
    const lines = ATTerrain.contours(T, ci); M.contours = lines;
    lines.forEach(l => { const idx = Math.abs(l.z / (ci * 5) - Math.round(l.z / (ci * 5))) < 1e-6; g.beginPath(); path(l.pts); g.strokeStyle = idx ? st.index : st.contour; g.lineWidth = (idx ? 1.6 : 0.9) * Math.max(1, px / 3000); g.stroke(); });
  } else M.contours = [];
  // Roads and rails.
  if ($('sRoads').checked) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    const rs = L.roads.filter(r => !r.tunnel && !r.area).sort((a, b) => a.width - b.width);
    const edge = Math.max(1, 1.2 * px / 4096 * 2);
    rs.forEach(r => { g.beginPath(); path(r.pts); g.strokeStyle = r.car ? st.roadEdge : st.path; g.lineWidth = Math.max(r.car ? 1.6 : 0.8, r.width * k + (r.car ? 2 * edge : 0)); if (!r.car) g.setLineDash([Math.max(2, 3 * px / 4096 * 2), Math.max(2, 2 * px / 4096 * 2)]); g.stroke(); g.setLineDash([]); });
    rs.filter(r => r.car).forEach(r => { g.beginPath(); path(r.pts); g.strokeStyle = st.road; g.lineWidth = Math.max(1, r.width * k); g.stroke(); });
    L.rails.filter(r => !r.tunnel).forEach(r => { g.beginPath(); path(r.pts); g.strokeStyle = st.rail; g.lineWidth = Math.max(1, 1.4 * k + 0.5); g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); });
  }
  // Metro lines under the ground (dashed), when switched on.
  if ($('sMetro').checked && L.metro) { g.lineCap = 'butt'; g.lineJoin = 'round'; g.strokeStyle = style === 'sat' ? '#ffd27a' : '#b2371a'; g.lineWidth = Math.max(2, 4 * px / 2048); g.setLineDash([12 * px / 2048 + 2, 7 * px / 2048 + 2]); L.metro.forEach(r => { g.beginPath(); path(r.pts); g.stroke(); }); g.setLineDash([]); }
  // Built-up land without a building outline, as the satellite data sees it (10 m cells).
  if ($('sGap').checked && M.outlineCover) { g.fillStyle = 'rgba(214,84,30,0.55)'; const s10 = 10 * k + 0.6; M.outlineCover.gap.forEach(c => g.fillRect(X(c.x - 5), Y(c.y + 5) - 0.3, s10, s10)); }
  if (buildings && $('sBuild').checked) M.buildings.forEach(b => !b.bridge && poly(b, st.build));
  if (M.parcel) { g.save(); g.strokeStyle = '#c8553d'; g.lineWidth = Math.max(2, 3 * px / 2048); g.setLineDash([10 * px / 2048, 6 * px / 2048]); g.lineJoin = 'round'; M.parcel.rings.forEach(r => { g.beginPath(); path(r); if (r.closed) g.closePath(); g.stroke(); }); g.restore(); }
  if (trees && $('sTrees').checked) { g.fillStyle = style === 'ink' ? 'rgba(27,27,25,0.12)' : 'rgba(80,100,60,0.35)'; M.trees.forEach(t => { g.beginPath(); g.arc(X(t.x), Y(t.y), Math.max(0.8, t.r * k), 0, 7); g.fill(); }); }
  return c;
}

// Satellite image for the Satellite style: the Sentinel-2 scene, or the EOX cloudless 2016 mosaic (read on first use).
function satImage() {
  if ($('satSrc').value === 'oam') {
    if (M.oam && M.oam.rgb) return M.oam;
    if (!M.oam) { const m0 = M; m0.oam = { loading: true }; $('status').textContent = 'Looking for an open drone or aerial image on OpenAerialMap…';
      ATOpen.aerial(m0.site, m0.half, { px: SIZE <= 1000 ? 2048 : 1536 }).then(r => { m0.oam = r; $('status').textContent = `Aerial image: ${r.credit}.`; }, e => { m0.oam = { error: e.why }; $('status').textContent = (e.why || 'OpenAerialMap could not be reached from this browser.') + ' Showing Sentinel-2 instead.'; }).then(() => { if (M === m0) { repaint(); report(); } }); }
  }
  if ($('satSrc').value === 'satlas') {
    if (M.satlas && M.satlas.rgb) return M.satlas;
    if (!M.satlas) { const m0 = M; m0.satlas = { loading: true }; $('status').textContent = 'Loading the Satlas 2.5 m image…';
      ATSentinel.satlas(m0.site, m0.half, { n: Math.min(2048, Math.max(512, Math.round(SIZE / 2))) }).then(r => { m0.satlas = r; $('status').textContent = 'Satlas 2023: Sentinel-2 sharpened by AI to about 2.5 m. Small details can be invented; check on site.'; }, e => { m0.satlas = { error: e.why }; $('status').textContent = (e.why || 'The Satlas image could not be loaded.') + ' Showing Sentinel-2 instead.'; }).then(() => { if (M === m0) { repaint(); report(); } }); }
  }
  if ($('satSrc').value === 'eox') {
    if (M.eox && M.eox.rgb) return M.eox;
    if (!M.eox) { const m0 = M; m0.eox = { loading: true }; ATSentinel.cloudless(m0.site, m0.half, { n: Math.min(1024, Math.max(256, Math.round(SIZE / 4))) }).then(r => { m0.eox = r; }, e => { m0.eox = { error: e.why }; $('status').textContent = e.why || 'The EOX image could not be loaded.'; }).then(() => { if (M === m0) repaint(); }); }
  }
  return M.s2 && M.s2.rgb ? M.s2 : null;
}

// Credit of the bare-ground models the ground came from ('' for the surface tiles, credited as before).
function demCredit() {
  const s = M ? M.T.src : '';
  return [/GEM-15/.test(s) ? 'GEM-15 DTM (CC BY 4.0, this dataset is produced by Google)' : '', /GEDTM30/.test(s) ? 'GEDTM30 v1.2 (OpenGeoHub, CC BY 4.0)' : ''].filter(Boolean).join(', ');
}
// Credit line of the image under the ground layer, when one is shown ('' otherwise).
function imgCredit() {
  if (!M || segVal('style') !== 'sat') return '';
  const s = satImage();
  return !s ? '' : s === M.satlas ? ATSentinel.satlasCredit : s === M.eox ? ATSentinel.eoxCredit : s === M.oam ? M.oam.credit : ATSentinel.credit + (M.s2 && M.s2.date ? ', ' + M.s2.date : '');
}

// ---------- 3D scene ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);
const namesCv = document.createElement('canvas'); namesCv.className = 'tm-names'; renderer.domElement.after(namesCv);   // place names, drawn over the view
const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(32, 1, 1, 100000), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100000, 100000);
persp.up.set(0, 0, 1); ortho.up.set(0, 0, 1);
let camera = persp;
let controls = newControls();
// Mouse: left-drag orbits (around the point under the cursor, below), Shift+drag or the middle button pans, the wheel
// zooms to the cursor. The right button does nothing: in Opera, right-hold + drag is a mouse gesture (back, reload).
function newControls() {
  const c = new OrbitControls(camera, renderer.domElement);
  c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: null };
  c.zoomToCursor = true; c.enableDamping = false;
  c.addEventListener('change', () => { requestRender(); if (M) queueHash(); });   // the shared link follows the camera
  return c;
}
const hemi = new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 1.35); hemi.position.set(0, 0, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.castShadow = true; scene.add(sun, sun.target);
const world = new THREE.Group(); scene.add(world);
const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let need = true;
const requestRender = () => { need = true; };
function loop() { requestAnimationFrame(loop); if (!need) return; need = false; renderer.render(scene, camera); if (M) drawNames(); updateCube(); placeArrow(); }
loop();
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, true); persp.aspect = w / h; persp.updateProjectionMatrix();
  const s = ortho.top; ortho.left = -s * w / h; ortho.right = s * w / h; ortho.updateProjectionMatrix(); requestRender();
}
new ResizeObserver(resize).observe(stage);

let parts = {};
const VX = () => +$('vx').value;
function disposeGroup(gr) { gr.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }); gr.clear(); }

function buildScene() {
  disposeGroup(world); parts = {};
  const st = sty(); scene.background = new THREE.Color(viewBg()); stage.parentElement.style.background = viewBg();
  const T = M.T, half = M.half, n = T.n, vx = VX();
  M.zRef = T.min; M.plinth = Math.max(3, SIZE * 0.025);
  const zr = v => (v - M.zRef) * vx;
  // Ground.
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; pos[3 * k] = -half + i * T.step; pos[3 * k + 1] = -half + j * T.step; pos[3 * k + 2] = zr(T.z[k]); uv[2 * k] = i / (n - 1); uv[2 * k + 1] = j / (n - 1); }
  let q = 0; for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n + 1, d = a + n; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d; }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(new THREE.BufferAttribute(idx, 1)); gg.computeVertexNormals();
  const tex = new THREE.CanvasTexture(paint(Math.min(4096, renderer.capabilities.maxTextureSize)));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true;
  parts.ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, clippingPlanes: [clip], clipShadows: true }));
  parts.ground.receiveShadow = true; parts.ground.castShadow = true; world.add(parts.ground);
  // Plinth: walls along the four edges and a bottom.
  parts.base = new THREE.Mesh(plinthGeometry(), new THREE.MeshStandardMaterial({ color: st.base, roughness: 1, clippingPlanes: [clip], side: THREE.DoubleSide }));
  parts.base.receiveShadow = true; world.add(parts.base);
  // Buildings.
  parts.buildings = new THREE.Mesh(buildingGeometry(), new THREE.MeshStandardMaterial({ color: st.house, roughness: 0.95, clippingPlanes: [clip], clipShadows: true }));
  parts.buildings.castShadow = parts.buildings.receiveShadow = true; parts.buildings.visible = $('sBuild').checked; world.add(parts.buildings);
  // Trees.
  parts.trees = treeMeshes(st); parts.trees.visible = $('sTrees').checked; world.add(parts.trees);
  // Frame with distance and height ticks.
  parts.frame = frame(); parts.frame.visible = $('sGrid').checked; world.add(parts.frame);
  parts.cut = new THREE.Group(); world.add(parts.cut);
  // Place names, and a pale sea surface over the sea floor.
  parts.labels = placeLabels(); parts.labels.visible = $('sLabels').checked; world.add(parts.labels);
  if (M.bathy) {
    const sg = new THREE.PlaneGeometry(2 * half, 2 * half); sg.translate(0, 0, (0 - M.zRef) * vx);
    parts.sea = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: st.water, transparent: true, opacity: 0.45, roughness: 0.3, depthWrite: false, clippingPlanes: [clip] }));
    parts.sea.renderOrder = 2; world.add(parts.sea);
  }
  // Sun paths; light and shadow camera cover the site, the sun stands where it is on the chosen day and time.
  parts.paths = sunPaths(); parts.paths.visible = $('sPaths').checked; world.add(parts.paths);
  sun.target.position.set(0, 0, 0);
  const sc = sun.shadow.camera, r = half * 1.6; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = half * 10; sc.updateProjectionMatrix();
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = SIZE / 2000;
  if (sun.shadow.map && sun.shadow.map.width !== 4096) { sun.shadow.map.dispose(); sun.shadow.map = null; }   // made at 512 px before the first model: make it again at the new size
  renderer.shadowMap.enabled = $('sShadow').checked;
  $('cube').hidden = false; $('scaleNote').hidden = false; clearPins(); select(null);
  $('scaleNote').textContent = `${SIZE >= 1000 ? SIZE / 1000 + ' km' : SIZE + ' m'} square · ${M.T.src} · contours ${contourInterval() || 'off'}${contourInterval() ? ' m' : ''}${vx > 1 ? ' · heights ×' + vx : ''}`;
  setView(segVal('view') || 'persp', !M.viewSet); M.viewSet = true;
  updateSun(); placeRef();
  requestRender();
}
function plinthGeometry() {
  const T = M.T, n = T.n, half = M.half, vx = VX(), zb = -M.plinth, P = [], zr = v => (v - M.zRef) * vx;
  const edge = (pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1]; P.push(ax, ay, zb, bx, by, zb, bx, by, bz, ax, ay, zb, bx, by, bz, ax, ay, az); } };
  const E = (i, j) => [-half + i * T.step, -half + j * T.step, zr(T.z[j * n + i])];
  edge([...Array(n)].map((_, i) => E(i, 0))); edge([...Array(n)].map((_, j) => E(n - 1, j)));
  edge([...Array(n)].map((_, i) => E(n - 1 - i, n - 1))); edge([...Array(n)].map((_, j) => E(0, n - 1 - j)));
  P.push(-half, -half, zb, half, half, zb, half, -half, zb, -half, -half, zb, -half, half, zb, half, half, zb);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
// Where a solid starts, from its base: a little under the ground, or a merlon on top of its wall piece (lift).
const footOf = (b, sink) => (b.lift != null ? b.lift : -sink);
function buildingTris(b, vx) {
  if (b.lod2) return lodTris(b, (b.z0 - M.zRef) * vx - 0.3, (b.zm - M.zRef) * vx);
  const zb = (b.z0 - M.zRef) * vx, z0 = zb + footOf(b, 0.3), z1 = zb + (b.z1 - b.z0), rings = [b.outer, ...b.holes];
  return [...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true)];
}
function buildingGeometry() {
  const vx = VX(), P = [];
  M.buildings.forEach(b => { try { buildingTris(b, vx).forEach(t => t.forEach(p => P.push(p[0], p[1], p[2]))); } catch (e) {} });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
// Unit tree shapes: height 1, crown radius 1 (scaled per tree to r, r, h).
function unitShapes() {
  const crown = new THREE.IcosahedronGeometry(1, 1); crown.scale(1, 1, 0.36); crown.translate(0, 0, 0.62);
  const trunk = new THREE.CylinderGeometry(0.07, 0.09, 0.32, 6); trunk.rotateX(Math.PI / 2); trunk.translate(0, 0, 0.16);
  const cone = new THREE.ConeGeometry(0.8, 0.85, 8); cone.rotateX(Math.PI / 2); cone.translate(0, 0, 0.575);
  const ctrunk = new THREE.CylinderGeometry(0.06, 0.08, 0.2, 6); ctrunk.rotateX(Math.PI / 2); ctrunk.translate(0, 0, 0.1);
  const shrub = new THREE.IcosahedronGeometry(1, 1); shrub.scale(1, 1, 0.5); shrub.translate(0, 0, 0.5);
  return { crown, trunk, cone, ctrunk, shrub };
}
function treeMeshes(st) {
  const gr = new THREE.Group(), U = unitShapes(), vx = VX(), m4 = new THREE.Matrix4();
  const groups = { broad: M.trees.filter(t => t.kind === 'broad'), conifer: M.trees.filter(t => t.kind === 'conifer'), shrub: M.trees.filter(t => t.kind === 'shrub') };
  const add = (geo, list, color) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, clippingPlanes: [clip], flatShading: true }), list.length);
    list.forEach((t, i) => { const z = (ATTerrain.at(M.T, t.x, t.y) - M.zRef) * vx; m4.makeScale(t.r, t.r, t.h); m4.setPosition(t.x, t.y, z); im.setMatrixAt(i, m4); });
    im.castShadow = true; im.receiveShadow = true; gr.add(im);
  };
  add(U.crown, groups.broad, st.tree); add(U.trunk, groups.broad, st.base); add(U.cone, groups.conifer, st.conifer); add(U.ctrunk, groups.conifer, st.base); add(U.shrub, groups.shrub, st.shrub);
  return gr;
}
// ink: the frame's ticks stand on the view, so they follow the theme; names on the ground stay dark.
function label(text, size, ink = '#4a4945') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 44; g.font = `500 ${fs}px Inter, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 8; c.width = w; c.height = fs + 12; g.font = `500 ${fs}px Inter, sans-serif`; g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(text, 4, c.height / 2);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); s.scale.set(size * w / c.height, size, 1); s.renderOrder = 10; s.userData.aspect = w / c.height; return s;
}
// ---------- Sun ----------
const sunTz = () => ATSun.guessTz((M || { site }).site.lat, (M || { site }).site.lng);
function sunDate(v = segVal('sunDay')) { const Y = new Date().getFullYear(); if (v === 'today') { const d = new Date(); return { Y, M: d.getMonth() + 1, D: d.getDate() }; } const [m, d] = v.split('-').map(Number); return { Y, M: m, D: d }; }
const sunAt = (t, d = sunDate()) => ATSun.position(new Date(Date.UTC(d.Y, d.M - 1, d.D) + (t - sunTz()) * 36e5), (M || { site }).site.lat, (M || { site }).site.lng);
const hhmm = t => `${String(Math.floor(t)).padStart(2, '0')}:${String(Math.round((t % 1) * 60) % 60).padStart(2, '0')}`;
const DIR8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// Point on the sun dome: centre at the lowest ground, radius 1.25 × the half side (scene units).
const domeAt = (p, R, z0) => [R * Math.sin(p.az) * Math.cos(p.alt), R * Math.cos(p.az) * Math.cos(p.alt), z0 + R * Math.sin(p.alt)];
function sunPaths() {
  const gr = new THREE.Group(), R = M.half * 1.25, days = [['06-21', 0xc8553d], ['03-20', 0x9a8f5a], ['12-21', 0x4f7fa8]];
  days.forEach(([v, col]) => {
    const d = sunDate(v), P = [], H = [];
    for (let t = 0; t <= 24; t += 1 / 6) { const p = sunAt(t, d); if (p.alt > 0) { P.push(...domeAt(p, R, 0)); if (Math.abs(t - Math.round(t)) < 1e-6) H.push(...domeAt(p, R, 0)); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    gr.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85 })));
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(H, 3));
    gr.add(new THREE.Points(h, new THREE.PointsMaterial({ color: col, size: 5, sizeAttenuation: false })));
  });
  const C = []; for (let a = 0; a <= 360; a += 3) C.push(R * Math.sin(a * rad), R * Math.cos(a * rad), 0);
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(C, 3));
  gr.add(new THREE.Line(cg, new THREE.LineDashedMaterial({ color: 0x9a968c, dashSize: R * 0.03, gapSize: R * 0.02 })).computeLineDistances());
  const now = new THREE.Mesh(new THREE.SphereGeometry(M.half * 0.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe9a03b }));
  now.name = 'sunNow'; gr.add(now);
  return gr;
}
function updateSun(tAt = null) {
  const t = tAt == null ? +$('sunTime').value : tAt; $('sunTimeV').textContent = hhmm(t);
  if (!M) return;
  const p = sunAt(t), d = sunDate(), half = M.half, dayTxt = new Date(Date.UTC(d.Y, d.M - 1, d.D)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  if (p.alt > 0) {
    const R = half * 4; sun.position.set(R * Math.sin(p.az) * Math.cos(p.alt), R * Math.cos(p.az) * Math.cos(p.alt), R * Math.sin(p.alt));
    sun.intensity = 0.5 + 1.6 * Math.min(1, Math.sin(p.alt) * 2.2); hemi.intensity = 1.35;
  } else { sun.intensity = 0; hemi.intensity = 0.8; }
  const dot = parts.paths && parts.paths.getObjectByName('sunNow');
  if (dot) { dot.visible = p.alt > 0; dot.position.set(...domeAt(p, half * 1.25, 0)); }
  const tz = sunTz();
  $('sunNote').textContent = p.alt > 0 ? `${dayTxt}, ${hhmm(t)} (UTC${tz >= 0 ? '+' : ''}${tz}): the sun stands ${Math.round(p.alt / rad)}° high in the ${DIR8[Math.round(p.az / rad / 45) % 8]} (${Math.round(p.az / rad)}°). Shadows fall from the ground, buildings and trees.` : `${dayTxt}, ${hhmm(t)}: the sun is below the horizon.`;
  requestRender();
}
seg('sunDay', () => updateSun());
$('sunTime').addEventListener('input', () => { stopPlay(); updateSun(); });
$('sPaths').addEventListener('change', () => { if (parts.paths) { parts.paths.visible = $('sPaths').checked && segVal('view') !== 'plan'; requestRender(); } });
let playing = 0;
function stopPlay() { if (playing) { cancelAnimationFrame(playing); playing = 0; $('sunPlay').textContent = 'Play the day'; } }
$('sunPlay').addEventListener('click', () => {
  if (playing) return stopPlay();
  let rise = 12, set = 12; for (let t = 0; t <= 24; t += 0.05) if (sunAt(t).alt > 0) { rise = Math.min(rise, t); set = Math.max(set, t); }
  const t0 = performance.now(), dur = 12000; $('sunPlay').textContent = 'Stop';
  const stepF = now => { const f = Math.min(1, (now - t0) / dur), t = rise + (set - rise) * f; $('sunTime').value = Math.max(4, Math.min(21, t)); updateSun(t); playing = f < 1 ? requestAnimationFrame(stepF) : 0; if (!playing) $('sunPlay').textContent = 'Play the day'; };
  playing = requestAnimationFrame(stepF);
});
// Wind rose of the chosen season: eight petals, length by frequency, colour by mean speed.
function drawRose() {
  const el = $('rose'); if (!M || !M.wind) { el.innerHTML = M ? '<span></span><span>No wind record: Open-Meteo could not be reached.</span>' : ''; return; }
  const R = ATSunWind.rose(M.wind.hours, ATSunWind.seasonMonths($('season').value, M.site.lat)), mx = Math.max(...R.freq, 0.01), col = v => ATClimate.BIN_COLORS[Math.min(4, Math.floor(v / 2))];
  const wedge = (k, r) => { const a0 = (k * 45 - 20) * rad, a1 = (k * 45 + 20) * rad; return `M66 66 L${(66 + r * Math.sin(a0)).toFixed(1)} ${(66 - r * Math.cos(a0)).toFixed(1)} A${r} ${r} 0 0 1 ${(66 + r * Math.sin(a1)).toFixed(1)} ${(66 - r * Math.cos(a1)).toFixed(1)}Z`; };
  let svg = `<svg viewBox="0 0 132 132"><circle cx="66" cy="66" r="54" fill="none" stroke="#dcd8cf"/><circle cx="66" cy="66" r="27" fill="none" stroke="#ebe8e1"/>`;
  R.freq.forEach((f, k) => { if (f > 0) svg += `<path d="${wedge(k, 6 + 48 * f / mx)}" fill="${col(R.speed[k])}" stroke="#fff" stroke-width="0.6"/>`; });
  svg += ['N', 'E', 'S', 'W'].map((t, k) => `<text x="${66 + 62 * Math.sin(k * Math.PI / 2)}" y="${66 - 62 * Math.cos(k * Math.PI / 2) + 3}" font-size="8" text-anchor="middle" fill="#6d6a63">${t}</text>`).join('') + '</svg>';
  const top = R.freq.indexOf(Math.max(...R.freq)), mean = R.freq.reduce((a, f, k) => a + f * R.speed[k], 0) / Math.max(1e-6, R.freq.reduce((a, f) => a + f, 0));
  el.innerHTML = svg + `<span>Wind ${M.wind.year}, ${seasonText(true)}: mostly from the ${DIR8[top]} (${Math.round(100 * R.freq[top])}% of hours), ${mean.toFixed(1)} m/s on average; calm ${Math.round(100 * R.calm)}%. Petals: how often; colour: mean speed (pale under 2 m/s, dark over 8). ERA5 via Open-Meteo.</span>`;
}
// The names' anchors: the ground under each place, read again on every draw (the list can change).
function placeLabels() { (M.places || []).forEach(p => { p._z = null; }); const gr = new THREE.Group(); gr.name = 'names'; return gr; }
const frameInk = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#bdbbb4' : '#4a4945';
function frame() {
  const gr = new THREE.Group(), half = M.half, zb = -M.plinth, P = [], d = SIZE * 0.04;
  const tickEvery = SIZE <= 500 ? 100 : SIZE <= 1000 ? 250 : SIZE <= 2000 ? 500 : 1000;
  const lab = SIZE * 0.022, fmt = v => v >= 1000 ? (v / 1000) + ' km' : v + ' m';
  for (let v = 0; v <= SIZE + 1e-6; v += tickEvery) {
    const x = -half + v; P.push(x, -half - d * 0.3, zb, x, -half - d, zb); const s = label(fmt(v), lab, frameInk()); s.position.set(x, -half - d * 1.8, zb); gr.add(s);
    const y = -half + v; P.push(half + d * 0.3, y, zb, half + d, y, zb); if (v > 0) { const s2 = label(fmt(v), lab, frameInk()); s2.position.set(half + d * 2.4, y, zb); gr.add(s2); }
  }
  P.push(-half, -half - d * 0.6, zb, half, -half - d * 0.6, zb, half + d * 0.6, -half, zb, half + d * 0.6, half, zb);
  // Height axis at the north-west corner, in metres above sea level.
  const vx = VX(), T = M.T, minGap = lab * 1.6 / vx, hs = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000].find(s => (T.max - T.min) / s <= 6 && s >= minGap) || 5000;
  const top = T.max + hs * 0.5;
  P.push(-half - d * 0.6, half, zb, -half - d * 0.6, half, (top - M.zRef) * vx);
  for (let h = Math.ceil(T.min / hs) * hs; h <= top; h += hs) { const z = (h - M.zRef) * vx; P.push(-half - d * 0.6, half, z, -half - d, half, z); const s = label(Math.round(h) + ' m', lab * 0.9, frameInk()); s.position.set(-half - d * 2.6, half, z); gr.add(s); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  gr.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: document.documentElement.getAttribute('data-theme') === 'dark' ? 0xa9a69e : 0x77736b })));
  return gr;
}

// ---------- Views ----------
function setView(v, reset = true) {
  if (!M) return;
  const half = M.half, zc = (M.T.max - M.T.min) * VX() / 2, w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  $('secBox').hidden = v !== 'section';
  const ortho3 = v !== 'persp';
  const next = ortho3 ? ortho : persp;
  if (next !== camera || reset) {
    const tgt = new THREE.Vector3(0, 0, zc);
    camera = next; controls.dispose(); controls = newControls();
    controls.target.copy(tgt);
    const D = half * 3.2;
    if (v === 'persp') camera.position.set(-half * 2.2, -half * 3.3, half * 2.6);
    if (v === 'axo') camera.position.set(-D, -D, D * 0.8165);
    if (v === 'plan') camera.position.set(0, 0, D * 2);
    if (v === 'section') { const ns = segVal('secDir') !== 'ew', E = half * 2.6; camera.position.set(ns ? -E * 0.25 : -E, ns ? -E : -E * 0.25, E * 0.42); }
    if (ortho3) { const s = half * 1.25; ortho.top = s; ortho.bottom = -s; ortho.left = -s * w / h; ortho.right = s * w / h; ortho.zoom = 1; ortho.updateProjectionMatrix(); }
    camera.lookAt(tgt);
  }
  controls.enableRotate = v !== 'plan';
  controls.mouseButtons.LEFT = v === 'plan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;   // the plan pans with a plain drag
  if (v === 'plan') { controls.screenSpacePanning = true; }
  clip.constant = 1e9; clip.normal.set(0, 1, 0);
  if (parts.cut) disposeGroup(parts.cut);
  if (v === 'section') section();
  if (parts.paths) parts.paths.visible = $('sPaths').checked && v !== 'plan';   // the dome reads in 3D, not from above
  controls.update(); requestRender();
}
seg('view', v => setView(v));
$('viewReset').addEventListener('click', () => setView(segVal('view') || 'persp', true));
const VXS = [1, 1.5, 2, 3];
$('vxBtn').addEventListener('click', () => { const e = $('vx'), i = VXS.findIndex(x => x >= +e.value + 0.01); e.value = VXS[i < 0 ? 0 : i]; e.dispatchEvent(new Event('input')); });

// ---------- Viewer: orbit around the point clicked, focus on double-click, two fingers pan on a trackpad ----------
const ray = new THREE.Raycaster();
function hitAt(e) {
  if (!M || !parts.ground) return null;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects([parts.ground, parts.buildings, parts.base].filter(o => o && o.visible), false)[0];
  return hit ? hit.point : null;
}
const Z = new THREE.Vector3(0, 0, 1);
function turnAbout(p, axis, ang) {
  const q = new THREE.Quaternion().setFromAxisAngle(axis, ang);
  camera.position.sub(p).applyQuaternion(q).add(p); controls.target.sub(p).applyQuaternion(q).add(p);
}
// Left-drag: orbit around the ground or roof under the cursor (OrbitControls alone turns around the middle of the square).
renderer.domElement.addEventListener('pointerdown', e => {
  if (!M || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.pointerType === 'touch' || segVal('view') === 'plan') return;
  e.stopImmediatePropagation(); e.preventDefault();
  const el = renderer.domElement, pivot = hitAt(e) || controls.target.clone();
  let x0 = e.clientX, y0 = e.clientY; el.setPointerCapture(e.pointerId);
  const move = ev => {
    const k = 2 * Math.PI / (el.clientHeight || 600), dx = ev.clientX - x0, dy = ev.clientY - y0; x0 = ev.clientX; y0 = ev.clientY;
    turnAbout(pivot, Z, -dx * k);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setZ(0).normalize();
    const next = camera.position.clone().sub(controls.target).angleTo(Z) - dy * k;
    if (right.lengthSq() > 0.5 && next > 0.03 && next < Math.PI / 2 + 0.35) turnAbout(pivot, right, -dy * k);
    camera.lookAt(controls.target); controls.update(); requestRender();
  };
  const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}, { capture: true });
// Double-click: glide to the point and come a little closer.
renderer.domElement.addEventListener('dblclick', e => {
  const p = hitAt(e); if (!p) return;
  const t0 = controls.target.clone(), c0 = camera.position.clone(), c1 = p.clone().add(c0.clone().sub(t0).multiplyScalar(camera.isPerspectiveCamera ? 0.6 : 1));
  const z0 = camera.zoom, z1 = camera.isPerspectiveCamera ? z0 : z0 * 1.6, start = performance.now();
  const glide = now => {
    const u = Math.min(1, (now - start) / 320), s = u * u * (3 - 2 * u);
    controls.target.lerpVectors(t0, p, s); camera.position.lerpVectors(c0, c1, s);
    if (!camera.isPerspectiveCamera) { camera.zoom = z0 + (z1 - z0) * s; camera.updateProjectionMatrix(); }
    controls.update(); requestRender(); if (u < 1) requestAnimationFrame(glide);
  };
  requestAnimationFrame(glide);
});
// A trackpad scrolls in small steps (and sideways), a mouse wheel in notches: two fingers pan, the wheel zooms.
// A pinch comes as a wheel with Ctrl and zooms.
renderer.domElement.addEventListener('wheel', e => {
  if (!M || e.ctrlKey || e.deltaMode !== 0 || !(e.deltaX !== 0 || Math.abs(e.deltaY) < 40)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const el = renderer.domElement, d = camera.position.distanceTo(controls.target);
  const s = camera.isPerspectiveCamera ? 2 * d * Math.tan(camera.fov * rad / 2) / el.clientHeight : (camera.top - camera.bottom) / camera.zoom / el.clientHeight;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const off = right.multiplyScalar(e.deltaX * s).add(upv.multiplyScalar(-e.deltaY * s));
  camera.position.add(off); controls.target.add(off); controls.update(); requestRender();
}, { capture: true, passive: false });
window.addEventListener('atools:theme', () => {
  if (!M || !parts.frame) return;
  scene.background = new THREE.Color(viewBg()); stage.parentElement.style.background = viewBg();
  world.remove(parts.frame); disposeGroup(parts.frame); parts.frame = frame(); parts.frame.visible = $('sGrid').checked; world.add(parts.frame); selOutline(); requestRender();
});

// ---------- View cube: turns with the camera; a face turns the view to look from that side ----------
const CUBE = { top: [0, 0, 1], n: [0, 1, 0], s: [0, -1, 0], e: [1, 0, 0], w: [-1, 0, 0] };
function updateCube() {
  const el = $('cubeBox'); if (!el) return;
  // world (x east, y north, z up) to the screen: the camera's rotation, with y flipped for CSS (y down)
  const e = camera.matrixWorldInverse.elements, m = [];
  for (let c = 0; c < 3; c++) m.push(e[c * 4], -e[c * 4 + 1], e[c * 4 + 2], 0);
  m.push(0, 0, 0, 1);
  el.style.transform = `matrix3d(${m.map(v => +v.toFixed(5)).join(',')})`;
}
$('cube').addEventListener('click', e => {
  const f = e.target.closest('[data-face]'); if (!f || !M) return;
  if (segVal('view') !== 'persp') document.querySelector('#view button[data-v="persp"]').click();
  const [x, y, z] = CUBE[f.dataset.face], t = controls.target, d = camera.position.distanceTo(t);
  camera.position.set(t.x + x * d + (z ? 0 : 0), t.y + y * d - (z ? d * 1e-3 : 0), t.z + z * d);   // from the top: north up
  camera.lookAt(t); controls.update(); requestRender();
});

// ---------- Place names: one look in the view, the plan PNG and the plan SVG ----------
// Small Inter in dark ink with a thin light halo (in both themes: the model stays light), a short leader to a dot at the
// place. Three sizes by tier. Names never touch: lower tiers give way first, then later ones in the list. In the view
// they keep their screen size whatever the zoom, and only places inside the square are named.
const NAME = [null, { fs: 12.5, w: 600, a: 1, r: 2.6 }, { fs: 11.5, w: 500, a: 0.9, r: 2.2 }, { fs: 11, w: 400, a: 0.75, r: 1.9 }];
const NAME_FONT = 'Inter, system-ui, "Segoe UI", sans-serif';
const nameFont = (t, s = 1) => `${NAME[t].w} ${(NAME[t].fs * s).toFixed(2)}px ${NAME_FONT}`;
// Names written all in capitals are set in sentence case; very long ones are cut.
function nameText(n) {
  let t = String(n || '').replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/\s+/g, ' ');   // "Aya Efimia Kilisesi (İstanbul)"
  if (/\p{L}{3}/u.test(t) && t === t.toUpperCase()) { const tr = /[ÇĞİÖŞÜ]/.test(t) ? 'tr' : undefined; t = t.toLocaleLowerCase(tr).replace(/(^|[\s(\-–/])(\p{L})/gu, (m, a, c) => a + c.toLocaleUpperCase(tr)); }
  return t.length > 34 ? t.slice(0, 32).trim() + '…' : t;
}
const measureG = document.createElement('canvas').getContext('2d');
const nameWidth = (text, t) => { measureG.font = nameFont(t); return measureG.measureText(text).width; };
// Lay out names at anchor points (screen units, y down). items: [{ p, sx, sy }]; s: units per screen pixel.
// Each name tries four places around its dot (its last one first, so they do not jump while the view turns);
// a name that fits nowhere is left out. Returns [{ p, text, t, ax, ay, side, x0, y0, x1, y1 }].
function layoutNames(items, { W, H, s = 1, most = 24, x0 = 0, y0 = 0, blocked = [] }) {
  const out = [], free = b => !blocked.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0), pad = 2 * s, L = 7 * s, gap = 2.5 * s;
  const order = items.map((it, i) => ({ ...it, i, t: it.p.tier || 3 })).sort((a, b) => a.t - b.t || a.i - b.i);
  for (const it of order) {
    if (out.length >= most) break;
    const t = it.t, st = NAME[t], text = nameText(it.p.name); if (!text) continue;
    const w = nameWidth(text, t) * s, fs = st.fs * s, sides = ['ne', 'nw', 'se', 'sw'];
    if (it.p._side) sides.unshift(...sides.splice(sides.indexOf(it.p._side), 1));
    for (const side of sides) {
      const dx = side[1] === 'e' ? 1 : -1, dy = side[0] === 'n' ? -1 : 1, ex = it.sx + dx * L, ey = it.sy + dy * L;
      const tx0 = dx > 0 ? ex + gap : ex - gap - w, b = { x0: Math.min(tx0, it.sx - st.r * s) - pad, x1: Math.max(tx0 + w, it.sx + st.r * s) + pad, y0: Math.min(ey - fs * 0.62, it.sy - st.r * s) - pad, y1: Math.max(ey + fs * 0.45, it.sy + st.r * s) + pad };
      if (b.x0 < x0 || b.y0 < y0 || b.x1 > x0 + W || b.y1 > y0 + H) continue;
      if (!free(b) || out.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue;
      out.push({ p: it.p, text, t, ax: it.sx, ay: it.sy, ex, ey, tx: dx > 0 ? ex + gap : ex - gap, anchor: dx > 0 ? 'start' : 'end', side, ...b }); it.p._side = side; break;
    }
  }
  return out;
}
const nameInk = dark => dark ? { ink: '236,235,230', halo: 'rgba(32,31,28,0.88)' } : { ink: '27,27,25', halo: 'rgba(255,255,255,0.94)' };
// Draw laid-out names on a 2D canvas (s: canvas pixels per screen pixel).
function paintNames(g, placed, s, dark) {
  const c = nameInk(dark); g.save(); g.lineJoin = g.lineCap = 'round'; g.textBaseline = 'middle';
  placed.forEach(n => {
    const st = NAME[n.t], ink = `rgba(${c.ink},${st.a})`, ux = Math.sign(n.ex - n.ax), uy = Math.sign(n.ey - n.ay), r = st.r * s;
    g.beginPath(); g.moveTo(n.ax + ux * r * 0.7, n.ay + uy * r * 0.7); g.lineTo(n.ex, n.ey);
    g.strokeStyle = c.halo; g.lineWidth = 3 * s; g.stroke(); g.strokeStyle = `rgba(${c.ink},${0.55 * st.a})`; g.lineWidth = 1 * s; g.stroke();
    g.beginPath(); g.arc(n.ax, n.ay, r + 1.2 * s, 0, 2 * Math.PI); g.fillStyle = c.halo; g.fill();
    g.beginPath(); g.arc(n.ax, n.ay, r, 0, 2 * Math.PI); g.fillStyle = ink; g.fill();
    g.font = nameFont(n.t, s); g.textAlign = n.anchor === 'start' ? 'left' : 'right';
    g.strokeStyle = c.halo; g.lineWidth = 3.2 * s; g.strokeText(n.text, n.tx, n.ey); g.fillStyle = ink; g.fillText(n.text, n.tx, n.ey);
  });
  g.restore();
}
// The names in the view: the places in the square, in front of the camera and on the screen, clear of the card, the
// tool bar, the cube and the hint line; at most about one per 55 000 px² of open view (5 to 16).
let NAMES = [];
function viewNames(w, h) {
  if (!M || !parts.labels || !parts.labels.visible || !(M.places || []).length) return [];
  const v = new THREE.Vector3(), vx = VX(), mw = parts.labels.matrixWorld, items = [];
  M.places.forEach(p => {
    if (Math.abs(p.x) > M.half || Math.abs(p.y) > M.half) return;
    if (p._z == null || p._vx !== vx) { p._z = (ATTerrain.at(M.T, p.x, p.y) - M.zRef) * vx; p._vx = vx; }
    v.set(p.x, p.y, p._z).applyMatrix4(mw).project(camera);
    if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return;
    items.push({ p, sx: (v.x + 1) / 2 * w, sy: (1 - v.y) / 2 * h });
  });
  const sr = stage.getBoundingClientRect(), blocked = ['results', 'viewTools', 'cube', 'viewHint', 'scaleNote', 'vInfo'].map($).filter(e => e && !e.hidden && e.offsetParent)
    .map(e => { const r = e.getBoundingClientRect(); return { x0: r.left - sr.left, y0: r.top - sr.top, x1: r.right - sr.left, y1: r.bottom - sr.top }; }).filter(b => b.x1 > b.x0 && b.y1 > b.y0);
  const open = w * h - blocked.reduce((a, b) => a + Math.max(0, Math.min(w, b.x1) - Math.max(0, b.x0)) * Math.max(0, Math.min(h, b.y1) - Math.max(0, b.y0)), 0);
  return layoutNames(items, { W: w, H: h, blocked, most: Math.max(5, Math.min(16, Math.round(open / 55000))) });
}
function drawNames() {
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio();
  if (namesCv.width !== Math.round(w * pr) || namesCv.height !== Math.round(h * pr)) { namesCv.width = Math.round(w * pr); namesCv.height = Math.round(h * pr); }
  const g = namesCv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, namesCv.width, namesCv.height);
  NAMES = viewNames(w, h); if (!NAMES.length) return;
  g.setTransform(pr, 0, 0, pr, 0, 0); paintNames(g, NAMES, 1, false);   // the model stays light in the dark theme, so the names do too
}
if (document.fonts) document.fonts.ready.then(() => requestRender());
window.addEventListener('atools:theme', () => requestRender());

// ---------- Click: what is there; Measure: the distance between two points ----------
const pinLayer = new THREE.Group(); scene.add(pinLayer);
const compass8 = a => DIR8[Math.round(((a % 360) + 360) % 360 / 45) % 8];
function mapAt(kind, x, y) {   // the shown map's value under a point, as text
  if (!kind) return '';
  const name = (GL_ROWS[kind] || {}).name || kind, T = M.T, half = M.half;
  const gm = GRID_KINDS.includes(kind) ? gridMap(kind) : null;
  if (gm && gm.cls && gm.labels) {
    const i = Math.min(gm.n - 1, Math.max(0, Math.floor((x + half) / (2 * half) * gm.n))), j = Math.min(gm.n - 1, Math.max(0, Math.floor((half - y) / (2 * half) * gm.n))), c = gm.cls(j * gm.n + i);
    return c >= 0 ? `${name}: ${gm.labels[c]}` : '';
  }
  const v = mapValues(kind); if (!v) return '';
  let q;
  if (v.node) { const i = Math.round((x + half) / T.step), j = Math.round((y + half) / T.step); q = Math.min(T.n - 1, Math.max(0, j)) * T.n + Math.min(T.n - 1, Math.max(0, i)); }
  else { const i = Math.floor((x + half) / (2 * half) * v.n), j = Math.floor((half - y) / (2 * half) * v.n); q = Math.min(v.n - 1, Math.max(0, j)) * v.n + Math.min(v.n - 1, Math.max(0, i)); }
  const val = v.data[q]; if (val == null || Number.isNaN(val)) return '';
  return `${name}: ${Math.abs(val) >= 100 ? Math.round(val) : (+val).toFixed(Math.abs(val) < 1 ? 2 : 1)} ${v.unit.replace(/^class:.*/, '')}`.trim();
}
function infoAt(p) {   // p: a point in the model (z scaled by the exaggeration)
  const vx = VX(), x = p.x, y = p.y, b = M.buildings.find(m => !m.bridge && ATFabric.inside([x, y], m.outer));
  const ground = ATTerrain.at(M.T, x, y), lines = [];
  if (b) {
    const h = b.height || b.z1 - b.z0, t = b.tags || {};
    const main = b.grp && b.grp.main !== b ? b.grp.main : null;   // a piece with no name of its own takes its building's
    lines.push(`<b>${escH(b.landmark || t.name || (main && (main.landmark || (main.tags || {}).name)) || (b.wall ? 'Wall' : 'Building'))}</b>`);
    lines.push(`${h.toFixed(1)} m tall${b.edited ? ' · <span class="be-mark">edited by hand</span>' : t['building:levels'] ? ` · ${escH(t['building:levels'])} floors` : ''}`);
    lines.push((b.edited ? `Was ${(b.h0 || 0).toFixed(1)} m: ` : '') + heightSource(b));
    if (b.roof) lines.push(`Roof: ${escH(b.roof.shape)}, ${b.roof.h.toFixed(1)} m${b.roof.guessed ? ' · guessed' : ' · from the data'}`);
    if (multiPiece(b)) lines.push(`This building is made of ${b.grp.pieces.length} pieces, so its heights stay as the data gives them.`);
    if (isOwn(b)) lines.push('Outline from your file');
    if (b.use) lines.push(`Use from GHSL: ${b.use}`);
    lines.push(`Ground ${ground.toFixed(1)} m · roof ${(b.z0 + h).toFixed(1)} m above sea`);
  } else {
    const n = M.T.n, i = Math.round((x + M.half) / M.T.step), j = Math.round((y + M.half) / M.T.step), k = Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i));
    const sl = M.A.slope[k], as = M.A.aspect[k];
    lines.push(`<b>Ground · ${ground.toFixed(1)} m</b>`);
    lines.push(`Slope ${Math.round(Math.tan(sl * rad) * 100)}% (${sl.toFixed(0)}°)${as >= 0 && Math.tan(sl * rad) >= 0.03 ? ', facing ' + compass8(as) : ''}`);
  }
  const mv = mapAt($('mapOn').value, x, y); if (mv) lines.push(escH(mv));
  return `<div class="vi-text">${lines.join('<br>')}</div>` + (editable(pieceOf(b)) && !measuring ? editorHtml() : '');
}
const heightSource = b => b.est === '3dbag' ? `Height${b.lod2 ? ' and roof shape' : ''} from 3DBAG (lidar, ${b.bag.year || 'AHN'})` : b.known ? (isOwn(b) ? 'Height from your file' : 'Height from OpenStreetMap') : b.est === 'wikidata' ? 'Height from Wikidata' : b.est === 'landmark rule' ? 'Height from the landmark rule' : b.est === 'ghsl' ? 'Height estimated from GHSL (90 m average)' : b.est === 'ghsl-c' ? `Height estimated from GHSL (10 m class: ${b.band})` : 'Height estimated by rule';
const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function pin(p, col = 0xc8553d) {
  const r = M.half * 0.006, s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false }));
  s.position.copy(p); s.renderOrder = 12; pinLayer.add(s); return s;
}
function clearPins() { pinLayer.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); pinLayer.clear(); }
function popup(html, ev) {
  const el = $('vInfo'), r = $('stage').getBoundingClientRect();
  el.innerHTML = html; el.hidden = false;
  // beside the click, on the side away from the results card
  const card = $('results'), right = card.hidden ? r.width : card.getBoundingClientRect().left - r.left - 8, x = ev.clientX - r.left;
  const w = el.offsetWidth || 250, gap = el.classList.contains('edit') ? 20 : 12;   // clear of the arrow on a selected roof
  el.style.left = (x + gap + w > right ? Math.max(8, x - gap - w) : x + gap) + 'px'; el.style.top = Math.min(r.height - 120, Math.max(8, ev.clientY - r.top - 12)) + 'px';
}
let measuring = false, mA = null, clickT = 0;
$('measureBtn').addEventListener('click', () => {
  measuring = !measuring; mA = null; clearPins(); select(null);
  $('measureBtn').classList.toggle('on', measuring); $('viewHint').textContent = measuring ? 'Measure: click a first point, then a second · click Measure again to stop' : HINT;
  requestRender();
});
const HINT = $('viewHint').textContent;
// A click is a press and release that hardly moved; a double-click (focus) cancels the info of its first click.
let down = null;
// (on the stage, in the capture phase: the orbit handler on the canvas stops the event for others)
stage.addEventListener('pointerdown', e => { down = e.button === 0 && e.target === renderer.domElement ? [e.clientX, e.clientY] : null; }, true);
stage.addEventListener('pointerup', e => {
  if (!down || !M || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const p = hitAt(e); clearTimeout(clickT);
  if (picking) { if (p) togglePrint(M.buildings.find(m => !m.bridge && ATFabric.inside([p.x, p.y], m.outer))); return; }
  if (!p) { if (!measuring) select(null); return; }
  if (measuring) {
    if (!mA || mA.done) { clearPins(); mA = { p: p.clone() }; pin(p); popup('First point. Click the second.', e); }
    else {
      const a = mA.p, vx = VX(), dz = (p.z - a.z) / vx, dh = Math.hypot(p.x - a.x, p.y - a.y), d = Math.hypot(dh, dz);
      pin(p); const g = new THREE.BufferGeometry().setFromPoints([a, p]); const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xc8553d, depthTest: false })); ln.renderOrder = 12; pinLayer.add(ln);
      mA.done = true; M.lastMeasure = { d, dh, dz };
      popup(`<b>${d >= 1000 ? (d / 1000).toFixed(2) + ' km' : d.toFixed(1) + ' m'}</b><br>Plan ${dh.toFixed(1)} m · height ${dz >= 0 ? '+' : ''}${dz.toFixed(1)} m<br>Slope ${dh ? Math.round(dz / dh * 100) : 0}%`, e);
    }
    requestRender(); return;
  }
  clickT = setTimeout(() => { const b = pieceOf(M.buildings.find(m => !m.bridge && ATFabric.inside([p.x, p.y], m.outer))); select(selectable(b) ? b : null, p); popup(infoAt(p), e); }, 260);
});
renderer.domElement.addEventListener('dblclick', () => { clearTimeout(clickT); select(null); }, { capture: true });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { select(null); if (measuring) $('measureBtn').click(); if (picking) pickMode(false); }
  // Ctrl+Z undoes the last height edit (not while typing in a field)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && M && ED.undo.length && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) { e.preventDefault(); undoEdit(); }
});

// ---------- Building heights by hand: click a building, drag its arrow or type metres or floors ----------
// ED.h: building id (gid, from its outline) → height in metres from its base to the roof. A Rebuild of the same site
// (centre within 50 m) keeps the edits of the buildings whose ids match; a new site clears them. The project file and
// the link carry them (bh=id-height_id-height). Every export reads the buildings' z0 / z1, so edits reach all of them.
const ED = { site: null, h: new Map(), undo: [] };
let SEL = null, SEL_P = null;
// selectable: a click selects it (and the print picking takes it); editable: its height can be changed by hand, which
// a building made of several pieces cannot (its pieces would no longer fit together), whatever its name.
const selectable = b => !!(b && b.gid && !b.wall && !b.bridge);
const multiPiece = b => !!(b && b.grp && b.grp.pieces.length > 1);
const editable = b => selectable(b) && !multiPiece(b);
const sameSite = (a, b) => !!(a && b) && Math.hypot((a.lat - b.lat) * ATUtm.mpd(a.lat)[1], (a.lng - b.lng) * ATUtm.mpd(a.lat)[0]) < 50;
const floorH = () => +$('bFloorH').value || 3;
const fmtH = h => String(+h.toFixed(1));
function applyEdits() {   // edited buildings take their height, the others their own
  if (!M) return 0; let n = 0;
  M.buildings.forEach(b => {
    if (!editable(b)) return;
    if (b.h0 == null) { b.h0 = b.height || b.z1 - b.z0; b.z10 = b.z1; }
    const h = ED.h.get(b.gid);
    if (h != null) { b.height = h; b.z1 = b.z0 + h; b.edited = true; n++; } else { b.height = b.h0; b.z1 = b.z10; b.edited = false; }
  });
  return n;
}
const editedCount = () => M ? new Set(M.buildings.filter(b => b.edited).map(b => b.gid)).size : 0;   // by id: an outline mapped twice is one building
function editorHtml() {
  return `<div class="be" id="bEdit"><div class="be-row"><label>Height <input id="beM" type="number" min="1" max="400" step="0.5" inputmode="decimal"> m</label>` +
    `<label><input id="beF" type="number" min="1" max="130" step="1" inputmode="numeric"> floors</label></div>` +
    `<div class="be-row"><button type="button" id="beUndo" title="Undo the last height edit (Ctrl+Z)">Undo</button><button type="button" id="beReset">Reset</button><button type="button" id="beAll">Reset all</button></div>` +
    `<p class="be-note">Drag the arrow on the roof, or type metres or floors (${fmtH(floorH())} m a floor).</p></div>`;
}
// The info card's fields follow the selected building (a field being typed in keeps its text).
function editUi() {
  const el = $('vInfo'); if (el.hidden || !SEL) return;
  if (SEL_P) { const t = document.createElement('div'); t.innerHTML = infoAt(SEL_P); const a = el.querySelector('.vi-text'), b = t.querySelector('.vi-text'); if (a && b) a.replaceWith(b); }
  const h = SEL.height || SEL.z1 - SEL.z0, m = $('beM'), f = $('beF'); if (!m) return;
  if (document.activeElement !== m) m.value = fmtH(h);
  if (document.activeElement !== f) f.value = Math.max(1, Math.round(h / floorH()));
  $('beUndo').disabled = !ED.undo.length; $('beReset').disabled = !SEL.edited;
  const n = editedCount(); $('beAll').disabled = !n; $('beAll').textContent = n ? `Reset all (${n})` : 'Reset all';
}
function select(b, p = null) {
  SEL = b || null; SEL_P = b ? p : null;
  if (!b) $('vInfo').hidden = true;
  $('vInfo').classList.toggle('edit', editable(b));
  selOutline(); requestRender();
  if (b) setTimeout(editUi);
}
// The selected building's edges in the accent colour, over everything.
const selLayer = new THREE.Group(); scene.add(selLayer);
const pickLayer = new THREE.Group(); scene.add(pickLayer);   // the buildings picked for 3D printing
function selOutline() {
  pickOutline();
  disposeGroup(selLayer);
  if (!SEL || !M) return;
  const P = []; (SEL.grp ? SEL.grp.pieces : [SEL]).forEach(b => { try { buildingTris(b, VX()).forEach(t => t.forEach(p => P.push(p[0], p[1], p[2]))); } catch (e) {} });
  if (!P.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const col = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c8553d';
  const ln = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true })); g.dispose();
  ln.renderOrder = 11; selLayer.add(ln);
}
function roofPoint(b) {   // the middle of the roof, in the view's units (heights exaggerated under the roof only)
  const c = ATTerrain.interiorPoint(b.outer) || b.outer[0];
  return new THREE.Vector3(c[0], c[1], (b.z0 - M.zRef) * VX() + (b.z1 - b.z0));
}
// The arrow stands on the selected roof (not in plan, where up and down cannot be seen).
function placeArrow() {
  const a = $('bArrow'); if (!a || !M) { if (a) a.hidden = true; return; }   // (M first: the first frame comes before SEL exists)
  const show = !!(SEL && editable(SEL) && parts.buildings && parts.buildings.visible && segVal('view') !== 'plan' && !measuring);
  if (!show) { a.hidden = true; return; }
  const s = roofPoint(SEL).project(camera), r = renderer.domElement;
  if (s.z > 1 || Math.abs(s.x) > 1.05 || Math.abs(s.y) > 1.05) { a.hidden = true; return; }
  a.hidden = false; a.style.left = ((s.x + 1) / 2 * r.clientWidth).toFixed(1) + 'px'; a.style.top = ((1 - s.y) / 2 * r.clientHeight).toFixed(1) + 'px';
}
// After an edit: the buildings again, the outline; light: while dragging (the rest when it ends).
function edited(light = false) {
  if (!M) return;
  applyEdits();
  if (parts.buildings) { const g = parts.buildings.geometry; parts.buildings.geometry = buildingGeometry(); g.dispose(); }
  selOutline();
  if (!light) {
    M.sw = {};   // the sun and wind maps see the new heights
    if (segVal('view') === 'section') section();
    if (['sunh', 'irr', 'wind'].includes($('mapOn').value)) repaint();
    report(); queueHash();
  }
  editUi(); requestRender();
}
function setHeight(b, h, push = true) {
  if (!editable(b) || !Number.isFinite(h)) return;
  h = Math.round(Math.min(400, Math.max(1, h)) * 10) / 10;
  if (ED.h.get(b.gid) === h || (!ED.h.has(b.gid) && push && Math.abs(h - (b.h0 != null ? b.h0 : b.height)) < 0.05)) { editUi(); return; }   // no change (Enter, then the field's own change)
  if (push) ED.undo.push({ id: b.gid, prev: ED.h.has(b.gid) ? ED.h.get(b.gid) : null });
  ED.h.set(b.gid, h); edited(!push);
}
function undoEdit() {
  const u = ED.undo.pop(); if (!u) return;
  if (u.all) ED.h = new Map(u.all); else if (u.prev == null) ED.h.delete(u.id); else ED.h.set(u.id, u.prev);
  edited();
}
function resetEdit(b) { if (!b || !ED.h.has(b.gid)) return; ED.undo.push({ id: b.gid, prev: ED.h.get(b.gid) }); ED.h.delete(b.gid); edited(); }
function resetEdits() { if (!ED.h.size) return; ED.undo.push({ all: [...ED.h] }); ED.h.clear(); edited(); }
$('vInfo').addEventListener('change', e => {
  if (!SEL) return;
  if (e.target.id === 'beM') setHeight(SEL, +e.target.value);
  if (e.target.id === 'beF') setHeight(SEL, Math.round(+e.target.value) * floorH());
  e.target.blur(); editUi();
});
$('vInfo').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.dispatchEvent(new Event('change', { bubbles: true })); if (e.key !== 'Escape') e.stopPropagation(); });
$('vInfo').addEventListener('click', e => {
  const id = e.target.id;
  if (id === 'beUndo') undoEdit(); else if (id === 'beReset') resetEdit(SEL); else if (id === 'beAll') resetEdits();
});
// Dragging the arrow: up is taller. The roof follows the pointer when close; far away at most half a metre a pixel.
$('bArrow').addEventListener('pointerdown', e => {
  if (!SEL || e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const a = $('bArrow'), b = SEL, r = renderer.domElement, p0 = roofPoint(b), s0 = p0.clone().project(camera), s1 = p0.clone().add(new THREE.Vector3(0, 0, 1)).project(camera);
  const ppm = Math.max(2, Math.abs(s1.y - s0.y) / 2 * r.clientHeight), h0 = b.height || b.z1 - b.z0, y0 = e.clientY;
  let moved = false;
  a.setPointerCapture(e.pointerId); a.classList.add('on');
  const move = ev => {
    const h = Math.round(Math.max(1, h0 + (y0 - ev.clientY) / ppm) * 2) / 2;   // half metres while dragging
    if (!moved && Math.abs(ev.clientY - y0) < 2) return;
    if (!moved) { moved = true; ED.undo.push({ id: b.gid, prev: ED.h.has(b.gid) ? ED.h.get(b.gid) : null }); }
    if (h !== ED.h.get(b.gid)) setHeight(b, h, false);
  };
  const up = () => { a.removeEventListener('pointermove', move); a.removeEventListener('pointerup', up); a.removeEventListener('pointercancel', up); a.classList.remove('on'); if (moved) edited(); };
  a.addEventListener('pointermove', move); a.addEventListener('pointerup', up); a.addEventListener('pointercancel', up);
});
seg('secDir', () => setView('section'));
$('secPos').addEventListener('input', () => { section(); requestRender(); });
// Cut the model with a vertical plane and close the cut with a section face (ground and buildings).
function section() {
  if (!M) return;
  const ns = segVal('secDir') !== 'ew', half = M.half, c = +$('secPos').value * half * 0.98, vx = VX(), T = M.T, st = sty();
  // Keep the part behind the cut as seen from the camera (north of an E–W line for the N–S view direction, etc.).
  if (ns) { clip.normal.set(0, 1, 0); clip.constant = -c; } else { clip.normal.set(1, 0, 0); clip.constant = -c; }
  disposeGroup(parts.cut);
  const P = [], zb = -M.plinth, n = 400;
  for (let i = 0; i < n; i++) {
    const a = -half + 2 * half * i / n, b = -half + 2 * half * (i + 1) / n;
    const pa = ns ? [a, c] : [c, a], pb = ns ? [b, c] : [c, b];
    const za = (ATTerrain.at(T, pa[0], pa[1]) - M.zRef) * vx, zb2 = (ATTerrain.at(T, pb[0], pb[1]) - M.zRef) * vx;
    P.push(pa[0], pa[1], zb, pb[0], pb[1], zb, pb[0], pb[1], zb2, pa[0], pa[1], zb, pb[0], pb[1], zb2, pa[0], pa[1], za);
  }
  // Buildings: the cut line through each footprint gives intervals; each interval is a rectangle from base to roof.
  M.buildings.forEach(b => {
    const xs = [];
    [b.outer, ...b.holes].forEach(r => r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], u = ns ? 1 : 0, v = ns ? 0 : 1;   // u: coordinate fixed by the cut
      if ((p[u] > c) !== (q[u] > c)) xs.push(p[v] + (c - p[u]) / (q[u] - p[u]) * (q[v] - p[v]));
    }));
    xs.sort((m, k) => m - k);
    const z0 = (b.z0 - M.zRef) * vx, z1 = z0 + (b.z1 - b.z0);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const A = ns ? [xs[k], c] : [c, xs[k]], B = ns ? [xs[k + 1], c] : [c, xs[k + 1]];
      P.push(A[0], A[1], z0, B[0], B[1], z0, B[0], B[1], z1, A[0], A[1], z0, B[0], B[1], z1, A[0], A[1], z1);
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const off = ns ? [0, 0.02, 0] : [0.02, 0, 0];
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: st.section, side: THREE.DoubleSide }));
  mesh.position.set(...off); parts.cut.add(mesh);
}

// ---------- Look controls ----------
let repaintT = null;
function repaint() {
  if (!M || !parts.ground) return;
  clearTimeout(repaintT);
  repaintT = setTimeout(() => {
    const st = sty(); scene.background = new THREE.Color(viewBg()); stage.parentElement.style.background = viewBg();
    const m = parts.ground.material; m.map.dispose(); m.map = new THREE.CanvasTexture(paint(Math.min(4096, renderer.capabilities.maxTextureSize)));
    m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = renderer.capabilities.getMaxAnisotropy(); m.needsUpdate = true;
    parts.buildings.material.color.set(st.house); parts.base.material.color.set(st.base);
    world.remove(parts.trees); disposeGroup(parts.trees); parts.trees = treeMeshes(st); parts.trees.visible = $('sTrees').checked; world.add(parts.trees);
    legend(); requestRender();
  }, 60);
}
seg('style', v => { $('satBox').hidden = v !== 'sat'; styleRamps(v); repaint(); });
$('mapOn').addEventListener('change', () => ensureExtra($('mapOn').value));
$('season').addEventListener('change', () => { drawRose(); repaint(); });
['satSrc', 'mapOn', 'slrSel', 'cInt', 'sRoads', 'sWater', 'sFlow', 'sMetro', 'sGap', 'sShade'].forEach(id => $(id).addEventListener('change', repaint));
$('sGap').addEventListener('change', renderNote);
$('sBuild').addEventListener('change', () => { if (parts.buildings) { parts.buildings.visible = $('sBuild').checked; repaint(); } });
$('sTrees').addEventListener('change', () => { if (parts.trees) { parts.trees.visible = $('sTrees').checked; requestRender(); } });
$('sLabels').addEventListener('change', () => { if (parts.labels) { parts.labels.visible = $('sLabels').checked; requestRender(); } });
$('sGrid').addEventListener('change', () => { if (parts.frame) { parts.frame.visible = $('sGrid').checked; requestRender(); } });
$('sShadow').addEventListener('change', () => { renderer.shadowMap.enabled = $('sShadow').checked; [parts.ground, parts.buildings, parts.base].forEach(m => m && (m.material.needsUpdate = true)); requestRender(); });
let vxT = null;
$('vx').addEventListener('input', () => { printNote(); $('vxV').textContent = '×' + (+$('vx').value).toFixed(2).replace(/0$/, ''); $('vxBtn').textContent = 'Exaggeration ×' + +$('vx').value; clearTimeout(vxT); vxT = setTimeout(() => M && buildScene(), 150); });

// ---------- Legend and report ----------
function legend() {
  if (!M) return;
  const kind = $('mapOn').value, el = $('legend'), N = M.T.n * M.T.n, T = M.T, A = M.A;
  $('slrBox').hidden = kind !== 'slr';
  if (!kind) { el.innerHTML = ''; return; }
  const m = MAPS[kind]; let rows = [];
  const share = fn => { const c = new Array(m.ramp.length).fill(0); for (let k = 0; k < N; k++) c[fn(k)]++; return c.map(v => Math.round(100 * v / N) + '%'); };
  if (kind === 'elev') { const b = elevBreaks(), e = [T.min, ...b, T.max], s = share(k => classOf(T.z[k], b)); rows = m.ramp.map((col, i) => [col, `${Math.round(e[i])}–${Math.round(e[i + 1])}`, s[i]]); }
  if (kind === 'slope') { const s = share(k => classOf(Math.tan(A.slope[k] * rad) * 100, m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'aspect') { const s = share(k => A.aspect[k] < 0 || Math.tan(A.slope[k] * rad) < 0.03 ? 8 : Math.round(A.aspect[k] / 45) % 8); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'wet') { const s = share(k => classOf(A.twi[k], m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'tri') { const s = share(k => classOf(A.tri[k], m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'tpi') { const s = share(tpiClass); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'curv') { const s = share(k => classOf(A.curv[k], m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'flood') {
    const c = new Array(m.labels.length).fill(0); let land = 0, out = 0;
    for (let k = 0; k < N; k++) { if (M.sea && M.sea[k]) continue; land++; if (isNaN(A.hand[k])) out++; else c[classOf(A.hand[k], m.breaks)]++; }
    rows = m.labels.map((t, i) => [m.ramp[i] || 'transparent', t, Math.round(100 * c[i] / (land || 1)) + '%']).concat([['transparent', 'Drains out of the square first', Math.round(100 * out / (land || 1)) + '%']]);
  }
  if (kind === 'basins') rows = A.basins.slice(0, 12).map(b => [m.ramp[(b.id - 1) % m.ramp.length], `Catchment ${b.id}`, ha(b.area)]);
  if (kind === 'slr') {
    const r = slrClasses();
    if (!r) { el.innerHTML = `<span class="lt">${m.title}</span><span class="lt" style="font-weight:400">There is no sea in this square.</span>`; return; }
    const ramp = r.levels.length > 1 ? m.ramp : [m.ramp[1]];
    rows = r.levels.map((l, i) => [ramp[i], `${l.name} · +${l.rise.toFixed(2)} m`, ha(r.area[i])]);
  }
  if (GRID_KINDS.includes(kind)) {
    const gm = gridMap(kind);
    if (!gm || gm.loading || gm.error) { el.innerHTML = `<span class="lt">${m.title}</span><span class="lt" style="font-weight:400">${!gm && kind === 'chm' ? ($('dChm').checked && $('dTrees').checked ? 'The tree height tiles were not read: build again to retry. Trees keep rule-of-thumb heights.' : 'Turn on Data › Measured tree heights (and Trees) and build again.') : !gm ? 'Needs the Sentinel-2 scene: tick Satellite and build again.' : gm.loading ? gm.msg || 'Reading an earlier Sentinel-2 scene…' : gm.error}</span>`; return; }
    const c = new Array(gm.ramp.length).fill(0), N2 = gm.n * gm.n; for (let q = 0; q < N2; q++) { const k = gm.cls(q); if (k >= 0 && k < c.length) c[k]++; }
    rows = gm.ramp.map((col, i) => [col, gm.labels[i], (Math.round(1000 * c[i] / N2) / 10) + '%']);
    if (kind === 'lc' || kind === 'wc' || kind === 'change' || kind === 'burn') rows = rows.map((r, i) => [...r, c[i] * (gm.n === M.s2.n ? M.s2.step ** 2 : 1)]).map(r => [r[0], r[1], ha(r[3])]);
  }
  if (kind === 'hist') {
    const src = M.hist && M.hist.occ;
    if (!src) { el.innerHTML = `<span class="lt">${m.title}: not loaded</span>`; return; }
    const c = new Array(m.ramp.length).fill(0); for (const v of src) { if (!v) continue; c[classOf(v, m.breaks)]++; }
    rows = m.ramp.map((col, i) => [col, m.labels[i], (Math.round(100 * c[i] / src.length * 10) / 10) + '%']);
  }
  el.innerHTML = `<span class="lt">${m.title}</span><span class="lt" style="display:none"></span>` + rows.map(([c, t, v]) => `<i style="background:${c}"></i><span>${t}</span><span>${v}</span>`).join('') +
    `<span class="lt" style="font-weight:400">${{ tri: 'Mean height difference to the ground 10 m around. Under 1 m is smooth; over 4 m is broken, rocky or terraced ground.',
      tpi: `The ground against its surroundings within ${Math.round(A.tpiRadius)} m. Valleys gather water and cold air; ridges get the wind and the views.`,
      curv: 'Hollows gather water and soil; crests shed them.',
      flood: `How high the ground stands above the nearest stream, lake, sea or flow line draining over ${Math.round(Math.max(25e4, SIZE * SIZE / 16) / 1e4)} ha. Ground under 2 m beside a stream is likely flood plain. A screening map from the elevation model, not an official flood map.`,
      basins: `${A.basins.length} catchment${A.basins.length === 1 ? '' : 's'} inside the square, each draining to one point: a stream junction, the edge of the square or the sea. Uncoloured strips along the edge drain straight out.`,
      slr: SLR[$('slrSel').value] ? `IPCC AR6 global mean sea level rise by ${$('slrSel').value} against 1995–2014, on land connected to the sea. Land sinking, storm surges and the metre-scale accuracy of the elevation model are not included.` : 'The sea raised by this much, for example a rise plus a storm surge, on land connected to the sea.',
      elev: 'Equal height bands across the site.', slope: 'Under 5% builds without terraces; over 15% needs retaining walls or stepped sections.', aspect: 'The direction each slope faces. South faces get the most sun in the northern hemisphere.', wet: 'High values gather water: valley floors, hollows. Read with the flow lines.', ndvi: `Sentinel-2, ${M.s2 ? M.s2.date : ''}. Dense, healthy green reads above 0.55.`,
      ndmi: `Water in the leaves and the soil, Sentinel-2 ${M.s2 ? M.s2.date : ''} (near infrared against short-wave infrared). Low values in summer mark dry grass and fire-prone ground.`,
      ndwi: `Open water and wet ground, Sentinel-2 ${M.s2 ? M.s2.date : ''} (green against near infrared).`,
      ndbi: `Roofs, paving and bare rock reflect more short-wave than near infrared, Sentinel-2 ${M.s2 ? M.s2.date : ''}. Bare soil reads high too; the land cover map tells them apart.`,
      lc: M.lc ? `Classified by rule on the 10 m grid from Sentinel-2 ${M.lc.date}${M.lc.winterDate ? ' and ' + M.lc.winterDate : ''} (NDVI, NDWI, NDBI, scene classes), slope and wetness, with mapped buildings, roads, water, woods and fields from OpenStreetMap and Overture. Not a trained land cover product: check it on site.` : '',
      sunh: `Direct sun on ${seasonText()}, from the terrain, buildings and tree crowns, on a ${Math.round(2 * M.half / Math.min(200, Math.ceil(SIZE / 5)))} m grid. Clear sky; clouds are not counted. Tree tops count as lit; the ground beside them gets their shade.`,
      irr: `Sun energy reaching the ground and roofs on ${seasonText()}, clear sky (Meinel beam, isotropic diffuse sky), with slope, orientation and shading. Real days with cloud receive less.`,
      wind: (r => r && r.rose ? `Wind speed against open ground, from how high the slopes, buildings and trees upwind stand (horizon angle within ${Math.round(Math.min(400, Math.max(150, SIZE / 4)))} m), weighted by the ${M.wind.year} winds of ${seasonText(true)}. A rule of thumb, not CFD: it does not model gusts, channelling between buildings or turbulence.` : '')(M.sw['wind:' + $('season').value]),
      chm: M.chm ? `Canopy height from Meta and WRI Global Canopy Height v2 (1 m, CC BY 4.0), read ${M.chm.via === 'proxy' ? 'through your proxy' : 'from the open copy on Source Cooperative'} on a ${M.chm.res.toFixed(1)} m grid. ${M.chmNote ? `${M.chmNote.changed.toLocaleString('en-US')} trees took their measured height, ${M.chmNote.added.toLocaleString('en-US')} were added on tall canopy, ${M.chmNote.removed.toLocaleString('en-US')} placed by rule were dropped where it is bare.` : ''} The model is from imagery of a few years ago; check new planting and felling on site.` : '',
      wc: (w => w ? `ESA WorldCover 2021 (10 m, CC BY 4.0), as the simplified land cover polygons of Overture Maps; water is not in it. It agrees with the land cover of this tool on ${Math.round(100 * w.agree)}% of the land${w.top.length ? '. Most differences: ' + w.top.join('; ') : ''}.` : 'Overture had no WorldCover polygons here, or Sentinel-2 is off.')(wcGrid()),
      leaf: M.s2w ? `Trees and maquis that stay green in winter (Sentinel-2 ${M.s2w.date}) against those that drop their leaves. Evergreen ones are drawn as conifers in 3D.` : 'No clear winter scene was found, so the leaf type is not known.',
      change: (r => r && r.from ? `Sentinel-2 ${r.from} against ${r.to}, both summer scenes. NDVI change over 0.22, with roofs, roads or a rise in NDBI for new building. Crops and dry years also change NDVI.` : '')(M.extra.change),
      burn: (r => r && r.to ? (r.single ? `Normalised burn ratio of ${r.to} alone (no earlier clear scene): only fresh, dark burnt ground shows.` : `dNBR: burn ratio of ${r.from} minus ${r.to} (near against short-wave infrared, USGS classes). Fires of the last year or two show; harvests and clearings can read as burnt.`) : '')(M.extra.burn), hist: 'Share of months the ground was under water, 1984–2021 (Landsat).' }[kind]}</span>`;
}
const seasonText = (wind = false) => ({ summer: wind ? 'June to August' : '21 June', winter: wind ? 'December to February' : '21 December', equinox: wind ? 'spring and autumn' : 'the equinox', year: wind ? 'the whole year' : 'an average day of the year (21 June, the equinoxes and 21 December)' })[$('season').value];
const ha = a => (a >= 1e6 ? (a / 1e6).toFixed(2) + ' km²' : a >= 1e4 ? (a / 1e4).toFixed(a >= 1e5 ? 0 : 1) + ' ha' : Math.round(a) + ' m²');
// The newer analyses in a few lines of the site report: land cover, change, leaf type, sea floor, landmarks, wind.
function siteSummary(stat) {
  let h = '';
  if (M.lc) {
    const c = M.lc.count, N = M.lc.n * M.lc.n, pct = k => Math.round(100 * c[k] / N);
    const green = c[1] + c[2] + c[3], sealed = c[7] + c[8];
    h += stat(`${Math.round(100 * green / N)}%`, `Green: trees ${pct(1)}%, shrubs ${pct(2)}%, grass ${pct(3)}% (Sentinel-2)`) + stat(`${Math.round(100 * sealed / N)}%`, `Sealed: roofs ${pct(8)}%, paving ${pct(7)}%`);
    const ev = M.lc.leaf.filter(v => v === 1).length, de = M.lc.leaf.filter(v => v === 2).length;
    if (M.s2w && ev + de) h += stat(`${Math.round(100 * ev / (ev + de))}%`, 'Of the trees and maquis stay green in winter');
  }
  const ch = M.extra.change; if (ch && ch.count) h += stat(ha(ch.count[1] * ch.step ** 2), `New building or paving since ${ch.from.slice(0, 4)}`);
  if (M.bathy) h += stat(`${Math.round(-M.bathy.depth)} m`, 'Deepest sea floor in the square');
  if (M.chmNote) h += stat(M.trees.filter(t => t.measured).length.toLocaleString('en-US'), 'Trees with a measured height (Meta / WRI canopy)');
  if (M.lod2) h += stat(M.lod2.n.toLocaleString('en-US'), 'Buildings with their roof shape (3DBAG LoD 2.2)');
  if (M.roofs && M.roofs.n) h += stat(M.roofs.n.toLocaleString('en-US'), `Pitched or domed roofs${M.roofs.guessed ? ` (${M.roofs.guessed.toLocaleString('en-US')} guessed on houses)` : ' from the data'}`);
  if (M.landmarks && M.landmarks.length) h += stat(M.landmarks.length, 'Landmarks with their own height (Wikidata, OSM)');
  const bl = M.buildings.filter(x => !x.wall && !x.bridge), cl = bl.filter(x => x.est === 'ghsl-c').length, used = bl.filter(x => x.use), nonRes = used.filter(x => x.use === 'non-residential').length;
  if (cl) h += stat(`${Math.round(100 * cl / bl.length)}%`, 'Buildings with a height band from the 10 m GHSL classes');
  const ed = editedCount(); if (ed) h += stat(ed.toLocaleString('en-US'), 'Buildings with a height edited by hand');
  const pc = n => { const v = 100 * n / used.length; return v > 0 && v < 1 ? '<1' : v > 99 && v < 100 ? '>99' : Math.round(v); };
  if (used.length) h += stat(`${pc(used.length - nonRes)}%`, `Residential by GHSL use class · ${pc(nonRes)}% other uses`);
  if (M.wind) { const R = ATSunWind.rose(M.wind.hours), k = R.freq.indexOf(Math.max(...R.freq)); h += stat(DIR8[k].replace('north', 'N').replace('south', 'S').replace('east', 'E').replace('west', 'W').replace('-', ''), `Prevailing wind ${M.wind.year} (${Math.round(100 * R.freq[k])}% of hours)`); }
  return h;
}
// Data quality at the head of the report: how much of each part of the model is measured and how much estimated.
function dataQuality() {
  const pct = (a, n) => n ? Math.round(100 * a / n) + '%' : '0%', fmt = v => v.toLocaleString('en-US'), rows = [];
  const lvl = (good, n) => !n ? 'none' : good / n >= 0.8 ? 'measured' : good / n >= 0.2 ? 'partial' : 'estimate';
  const T = M.T, lid = /lidar/.test(T.src);
  rows.push(['Ground', lid ? 'measured' : T.ground === 'bare' ? 'derived' : 'measured', T.src + (lid ? '' : T.ground === 'bare' ? ': roofs and trees taken out by a model' : ': a surface model (roofs and trees raise it in towns and woods)')
    + (M.eased ? `. Sudden jumps between neighbouring points (steps, teeth, the wall along a flat sea) are eased into the ground around them on ${(100 * M.eased / M.T.z.length).toFixed(1)}% of the points of the model, its 3D files, print and laser; smooth slopes keep their heights, and the analysis, the drawings and the GIS files use the measured heights` : '')]);
  const b = M.buildings.filter(x => !x.wall && !x.bridge), n = b.length;
  if (n) {
    const ownB = b.filter(isOwn), ownH = ownB.filter(x => x.known).length, mapped = b.filter(x => (x.known || x.est === '3dbag') && !isOwn(x)).length, lm = b.filter(x => !x.known && (x.est === 'wikidata' || x.est === 'landmark rule')).length, ed = b.filter(x => x.edited).length;
    const traced = b.filter(x => x.tags && x.tags['overture:source'] != null).length, own = b.filter(isOwn).length;
    rows.push(['Building heights', lvl(mapped + ed, n), `${fmt(n)} buildings: ${ownH ? pct(ownH, n) + ' height from your file, ' : ''}${pct(mapped, n)} mapped height (OpenStreetMap${M.lod2 ? ', 3DBAG' : ''}), ${lm ? pct(lm, n) + ' landmark data or rule, ' : ''}${pct(n - mapped - ownH - lm - ed, n)} estimated (GHSL, type rules)${ed ? ', ' + pct(ed, n) + ' edited by hand' : ''}`]);
    const cs = coverShare(), ck = cs == null ? null : cs < 0.3 ? 'estimate' : cs < COVER_LOW ? 'partial' : null;
    rows.push(['Building outlines', ck || ((traced + own) / n > 0.5 && traced > own ? 'derived' : 'measured'), (cs != null ? coverSentence() + '. ' : '') + (own ? `${pct(own, n)} of the outlines are from your file (${OWN ? OWN.name : 'your file'})${n - own - traced ? `, ${pct(n - own - traced, n)} mapped in OpenStreetMap` : ''}${traced ? `, ${pct(traced, n)} traced from imagery (Overture)` : ''}` : `${pct(n - traced, n)} of the outlines are mapped in OpenStreetMap${traced ? `, ${pct(traced, n)} traced from imagery (Overture)` : ''}`)]);
    const lod = M.lod2 ? M.lod2.n : 0, rd = M.roofs ? M.roofs.n - M.roofs.guessed : 0, rg = M.roofs ? M.roofs.guessed : 0;
    rows.push(['Roof shapes', !(lod + rd + rg) ? 'none' : lod + rd >= rg ? 'partial' : 'estimate', !(lod + rd + rg) ? 'Flat roofs: the data gives no roof shapes here' + ($('dRoofs').checked ? '' : ' (Roof shapes is off)') :
      `${lod ? fmt(lod) + ' from 3DBAG, ' : ''}${rd ? fmt(rd) + ' from the data (roof:shape, building parts), ' : ''}${rg ? fmt(rg) + ' guessed on houses, ' : ''}the rest flat`]);
  } else rows.push(['Buildings', 'none', 'No buildings in the data here' + (M.outlineCover && M.outlineCover.builtUp > 3000 ? `, although the satellite data shows ${(M.outlineCover.builtUp / 1e4).toFixed(1)} ha of built-up land` : '')]);
  const tr = M.trees, nt = tr.length;
  if (nt) { const me = tr.filter(t => t.measured).length, osm = tr.filter(t => t.src === 'osm').length;
    const k = osm / nt >= 0.8 ? 'measured' : me / nt >= 0.8 ? 'derived' : (osm + me) / nt >= 0.2 ? 'partial' : 'estimate';
    rows.push(['Trees', k, `${fmt(nt)} trees and shrubs: ${pct(osm, nt)} mapped in OpenStreetMap, ${pct(nt - osm, nt)} placed from land cover or the canopy map; ${pct(me, nt)} with a canopy height from satellite (Meta / WRI model)${me < nt ? ', the rest a typical height' : ''}`]); }
  rows.push(['Land cover', M.lc ? 'estimate' : 'none', M.lc ? `Sentinel-2 ${M.s2 ? M.s2.date : ''}, nine classes by rule` : 'No Sentinel-2 scene (the switch is off or none was clear)']);
  rows.splice(1, 0, ['Map data', M.mapSrc === 'OpenStreetMap' ? 'measured' : M.mapSrc === 'none' ? 'none' : 'partial', `Roads, water, land cover and buildings from: ${M.mapSrc || 'OpenStreetMap'}`]);
  $('dq').innerHTML = `<div class="dq-head">Data quality</div>` + rows.map(([t, k, s]) => `<div class="dq-row">${dqPill(k)}<b>${t}</b><small>${escH(s)}${t === 'Map data' && LATE ? '. The data from OpenStreetMap has arrived since. <button type="button" class="quiet" data-late="use">Use the OpenStreetMap data</button>' : ''}</small></div>`).join('') +
    (M.failed || []).map(k => `<div class="dq-row">${dqPill('none')}<b>${escH(SHORT[k] || k)}</b><small>${escH(failText(k))} <button type="button" class="quiet" data-retry="${k}">Retry</button></small></div>`).join('');
}
function report() {
  dataQuality(); gapSwitch(); ATContext.show($('context'), M);
  const r = M.rep, b = M.buildings.filter(x => !x.wall && !x.bridge), known = b.filter(x => x.known).length, osmT = M.trees.filter(t => t.src === 'osm').length;
  const roadKm = M.lay.roads.filter(x => x.car).reduce((s, x) => s + x.pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - x.pts[i - 1][0], p[1] - x.pts[i - 1][1]) : 0, 0), 0) / 1000;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], dom = r.aspects.slice(0, 8).indexOf(Math.max(...r.aspects.slice(0, 8)));
  const stat = (v, t) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`;
  $('stats').innerHTML = stat(`${Math.round(r.min)}–${Math.round(r.max)} m`, 'Ground, lowest–highest') + stat(`${Math.round(r.relief)} m`, 'Relief') +
    stat(`${r.meanSlope.toFixed(1)}%`, 'Mean slope') + stat(r.aspects[8] > 0.5 ? 'Flat' : dirs[dom], 'Most slopes face') +
    stat(b.length.toLocaleString('en-US'), `Buildings · ${b.length ? Math.round(100 * known / b.length) : 0}% with OSM height`) +
    stat(M.trees.length.toLocaleString('en-US'), `Trees and shrubs · ${osmT.toLocaleString('en-US')} mapped`) +
    stat(roadKm.toFixed(1) + ' km', 'Streets and roads') + stat(M.A.streams.length, 'Flow lines (> ' + Math.round(Math.max(2e4, SIZE * SIZE / 400) / 1e4) + ' ha)');
  let low = 0, land = 0; for (let k = 0; k < M.A.hand.length; k++) { if (M.sea && M.sea[k]) continue; land++; if (M.A.hand[k] < 2) low++; }
  const s100 = M.sea ? slrClasses('2100') : null;
  $('stats').innerHTML += stat(Math.round(100 * low / (land || 1)) + '%', 'Ground under 2 m above streams or water') +
    (s100 ? stat(ha(s100.area[2]), 'Land under the sea by 2100 (IPCC, high)') : stat(M.A.basins.length, 'Catchments'));
  const names = ['0–5% flat', '5–10% gentle', '10–15% moderate', '15–25% steep', '> 25% very steep'];
  $('slopeBars').innerHTML = r.classes.map((v, i) => `<span>${names[i]}</span><i style="width:${Math.max(1, v * 100)}%;opacity:${0.25 + i * 0.18}"></i><span>${Math.round(v * 100)}%</span>`).join('');
  if (M.parcel && M.parcel.area) $('stats').innerHTML += stat(ha(M.parcel.area), 'Your parcel');
  $('stats').innerHTML += siteSummary(stat);
  const s2 = M.s2 ? `Sentinel-2 ${M.s2.date}. ` : '';
  const ov = M.overture && (M.from.overtureBuildings || M.from.overtureLayers) ? ` Overture Maps ${M.overture.slice(0, 10)}: ${M.from.overtureBuildings.toLocaleString('en-US')} buildings traced from imagery or other sources${M.from.overtureLayers ? ', roads, water and land cover' : ''}.` : '';
  const more = [M.bathy ? `Sea floor: ${M.bathy.src}, down to ${Math.round(-M.bathy.depth)} m.` : '', M.places && M.places.length ? `${M.places.length} place names from Wikidata (${M.heritage.length} listed or historic items) and Overture.` : '', M.oam && M.oam.rgb ? `Aerial image: ${M.oam.credit}.` : '', M.eox && M.eox.rgb ? ATSentinel.eoxCredit + '.' : '', M.satlas && M.satlas.rgb ? ATSentinel.satlasCredit + ' (about 2.5 m; small details can be invented by the model).' : '', M.lod2 ? `Roof shapes of ${M.lod2.n.toLocaleString('en-US')} buildings: ${M.lod2.credit}.` : '', M.parcel && PARCEL && PARCEL.credit ? PARCEL.credit + '.' : ''].filter(Boolean).join(' ');
  $('sources').textContent = `Elevation: ${M.T.src}${demCredit() ? ` from ${demCredit()}` : ''}. ${s2}OpenStreetMap ${M.osmTime ? 'as of ' + M.osmTime.slice(0, 10) : ''}.${ov} Unknown building heights from GHSL where built (${ATGhsl.names(M.ghsl) || 'none reached'}).${ownCredit() ? ` ${ownCredit()}.` : ''}${M.outlineCover ? ` Built-up land, to check the outlines: ${ATGhsl.srfCredit}.` : ''} ${more}`;
}

// ---------- Export scene ----------
// Which entries of the building list make one object in the 3D files (lists of indices). A merlon belongs to the wall
// piece it sits on, wall pieces and towers that touch are one wall, a building part (building:part) goes with what it
// touches, a minaret or bell tower with the nearest place of worship (or part of one) within 6 m, the hall and courtyard
// cut from one mosque outline. Separate buildings never
// join, even when they touch.
function buildingGroups(bs) {
  const kind = b => b.bridge ? 'bridge' : b.merlon ? 'merlon' : b.spire ? 'spire' : b.wall ? 'wall' : b.tags && b.tags['building:part'] && !b.tags.building ? 'part' : 'bld';
  const tol = (a, b) => {
    const k = [a, b].sort().join('+');
    return { 'merlon+wall': 0.05, 'wall+wall': 0.3, 'bld+part': 0.3, 'part+part': 0.3 }[k] ?? -1;
  };
  const K = bs.map(kind), box = bs.map(b => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; b.outer.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }); return [x0, y0, x1, y1]; });
  const up = bs.map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const ringD = (r, s) => { let d = Infinity; for (const p of r) for (let i = 0; i < s.length; i++) d = Math.min(d, segD(p, s[i], s[(i + 1) % s.length])); return d; };
  const dist = (a, b) => ATTerrain.inside(a.outer[0], b.outer) || ATTerrain.inside(b.outer[0], a.outer) ? 0 : Math.min(ringD(a.outer, b.outer), ringD(b.outer, a.outer));
  // A grid of 25 m cells over the boxes (grown by 6 m), so only near pairs are measured.
  const C = 25, cells = new Map(), key = (i, j) => i * 100003 + j;
  bs.forEach((b, i) => { if (K[i] === 'bridge') return; const [x0, y0, x1, y1] = box[i]; for (let cx = Math.floor((x0 - 6) / C); cx <= Math.floor((x1 + 6) / C); cx++) for (let cy = Math.floor((y0 - 6) / C); cy <= Math.floor((y1 + 6) / C); cy++) { const kk = key(cx, cy); (cells.get(kk) || cells.set(kk, []).get(kk)).push(i); } });
  const seen = new Set();
  cells.forEach(list => {
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const i = list[p], j = list[q], t = tol(K[i], K[j]); if (t < 0) continue;
      const pk = i < j ? i * 1e6 + j : j * 1e6 + i; if (seen.has(pk)) continue; seen.add(pk);
      const A = box[i], B = box[j]; if (A[0] > B[2] + t || B[0] > A[2] + t || A[1] > B[3] + t || B[1] > A[3] + t) continue;
      if (root(i) !== root(j) && dist(bs[i], bs[j]) <= t) up[root(i)] = root(j);
    }
  });
  // The pieces cut from one outline (a mosque's hall and its courtyard) are one building.
  const cutFrom = new Map(); bs.forEach((b, i) => { if (!b.split) return; const j = cutFrom.get(b.split); if (j == null) cutFrom.set(b.split, i); else if (root(i) !== root(j)) up[root(i)] = root(j); });
  // A minaret or bell tower (a tower solid, or a building part tagged as one) joins the nearest place of worship, or
  // building part, whose outline is within 6 m.
  const towerPart = b => b.tags && /^(minaret|bell_tower|campanile)$/.test(b.tags['tower:type'] || b.tags['building:part'] || '');
  const worship = b => b.tags && (/^(mosque|church|cathedral|chapel|temple|synagogue)$/.test(b.tags.building || '') || b.tags.amenity === 'place_of_worship' || !!b.tags.religion);
  bs.forEach((s, i) => {
    if (K[i] !== 'spire' && !(K[i] === 'part' && towerPart(s))) return;
    const [x0, y0, x1, y1] = box[i], near = new Set(); let best = -1, bd = 6;
    for (let cx = Math.floor((x0 - 6) / C); cx <= Math.floor((x1 + 6) / C); cx++) for (let cy = Math.floor((y0 - 6) / C); cy <= Math.floor((y1 + 6) / C); cy++) (cells.get(key(cx, cy)) || []).forEach(j => near.add(j));
    near.forEach(j => { if (j === i || towerPart(bs[j]) || !(K[j] === 'part' || (K[j] === 'bld' && worship(bs[j])))) return; const d = dist(s, bs[j]); if (d <= bd) { bd = d; best = j; } });
    if (best >= 0 && root(i) !== root(best)) up[root(i)] = root(best);
  });
  const g = new Map(); bs.forEach((_, i) => { const r = root(i); (g.get(r) || g.set(r, []).get(r)).push(i); });
  return [...g.values()].sort((a, b) => a[0] - b[0]);
}
// The groups of the model: each piece knows its group (b.grp: its pieces and its main body, the largest piece that is
// not a wall, tower, minaret or merlon; for a wall alone its largest piece). A click selects the whole group, the laser
// numbers its pieces 12a, 12b, 12c. A building of several pieces (a mosque with its parts and minarets, a castle) keeps
// the heights of the data: no arrow and no fields (see editable).
function groupBuildings(bs) {
  const area = b => Math.abs(ATTerrain.signedArea(b.outer)), gs = buildingGroups(bs);
  gs.forEach(g => { const pcs = g.map(k => bs[k]), body = pcs.filter(b => !b.wall && !b.spire && !b.merlon && !b.bridge), main = (body.length ? body : pcs).reduce((a, b) => (area(b) > area(a) ? b : a));
    const grp = { pieces: pcs, main }; pcs.forEach(b => { b.grp = grp; }); });
  return gs;
}
// The walls and towers of one group as one closed surface (ATModel.shell); null for other groups, or when they do not fit.
function wallShell(bs, lo, hi) {
  if (bs.length < 2 || !bs.every(b => b.wall && !b.lod2)) return null;
  try { return ATModel.shell(bs, lo, hi); } catch (e) { console.warn(e); return null; }
}
const pieceOf = b => (b && b.grp ? b.grp.main : b);   // what a click on a piece selects
function exportScene({ trees = $('xTree').value, nurbs = false } = {}) {
  const T = M.T, n = T.n, half = M.half, flat = $('xVec').value === 'flat', Lc = ATUtm.local(M.site), zone = ATUtm.zoneOf(M.site.lat, M.site.lng), south = M.site.lat < 0;
  const utm = $('xCrs').value === 'utm';
  const P = utm ? (x, y, z) => { const ll = Lc.ll(x, y), u = ATUtm.toUtm(ll.lat, ll.lng, zone, south); return [u.e, u.n, z]; } : (x, y, z) => [x, y, z];
  const ground = (x, y) => ATTerrain.at(T, x, y);
  const drape = (pts, lift = 0.15) => flat ? pts.map(p => [p[0], p[1], 0]) : ATTerrain.densify(pts, T.step).map(p => [p[0], p[1], ground(p[0], p[1]) + lift]);
  const X = { note: `a_tools Site Model, ${M.site.name || ''} ${M.site.lat.toFixed(6)}, ${M.site.lng.toFixed(6)}, ${SIZE} m square, metres, ${utm ? `UTM zone ${zone}${south ? 'S' : 'N'} (EPSG:${ATUtm.epsg({ zone, south })})` : 'local: site at 0,0, north +Y'}, heights above sea level${M.eased ? ', sudden jumps in the ground eased as in the model' : ''}. Elevation ${T.src}; (c) OpenStreetMap contributors; ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} (EC JRC).${ownCredit() ? ' ' + ownCredit() + '.' : ''}${coverClause() ? ' ' + coverClause() + '.' : ''}`,
    P, layers: [], meshes: [], lines: [], points: [], blocks: {}, inserts: [], surfaces: [], extrusions: [] };
  // Where the file sits on the map, for the writers that keep coordinates near 0, 0 (glTF, Collada, IFC) and Rhino's
  // location: the UTM point of the site, the CRS, and true north in file coordinates (grid north differs from it).
  X.site = { lat: M.site.lat, lng: M.site.lng }; X.title = M.site.name || 'Site'; X.credit = '(c) OpenStreetMap contributors; ' + T.src;
  if (utm) {
    const u0 = ATUtm.toUtm(M.site.lat, M.site.lng, zone, south), g = Lc.ll(0, 100), u1 = ATUtm.toUtm(g.lat, g.lng, zone, south), d = Math.hypot(u1.e - u0.e, u1.n - u0.n);
    X.origin = [u0.e, u0.n]; X.crs = 'EPSG:' + ATUtm.epsg({ zone, south }); X.crsName = `WGS 84 / UTM zone ${zone}${south ? 'S' : 'N'}`; X.zone = zone + (south ? 'S' : 'N'); X.north = [(u1.e - u0.e) / d, (u1.n - u0.n) / d];
  }
  const layer = (p, c) => { if (!X.layers.some(l => l[0] === p)) X.layers.push([p, c]); return p; };
  // NURBS (Rhino only): the ground as one cubic surface through the grid, buildings as extrusions.
  if (nurbs) X.surfaces.push({ name: 'terrain', layer: layer('Terrain', [205, 200, 188]), n, half, step: T.step, z: T.z });
  // Ground mesh: larger triangles where the ground is even, within 5 cm of the grid, so the files stay light.
  else X.meshes.push({ name: 'terrain', layer: layer('Terrain', [205, 200, 188]), ...ATExport.gridMesh(T.z, n, T.step, half, 0.05) });
  // Contours.
  const ci = contourInterval() || M.interval, cl = ATTerrain.contours(T, ci);
  cl.forEach(l => { const ix = Math.abs(l.z / (ci * 5) - Math.round(l.z / (ci * 5))) < 1e-6; X.lines.push({ layer: layer(ix ? 'Terrain::Contours index' : 'Terrain::Contours', ix ? [90, 84, 74] : [150, 144, 132]), pts: l.pts.map(p => [p[0], p[1], flat ? 0 : l.z]), closed: l.closed, name: Math.round(l.z * 100) / 100 + ' m' }); });
  // Square outline at the lowest ground.
  X.lines.push({ layer: layer('Site', [200, 85, 61]), pts: [[-half, -half], [half, -half], [half, half], [-half, half]].map(p => [p[0], p[1], flat ? 0 : T.min]), closed: true, name: 'site square' });
  // Water.
  const clipR = r => r.map(p => [Math.max(-half, Math.min(half, p[0])), Math.max(-half, Math.min(half, p[1]))]);
  [...M.lay.sea, ...M.lay.water].forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer('Water', [86, 132, 170]), pts: drape(clipR(r), 0.05), closed: true, name: pg.name || 'water' })));
  // Water bodies as surfaces: each sea area, lake and river area one named flat mesh on the Water layer, cut to the
  // square: the sea at sea level, other water level at the height three quarters of the ground inside it stay under (so
  // it shows over a bumpy surface model; a long river that falls across a large square lies at that height too).
  const waterMesh = (pg, sea) => clipToSquare({ outer: pg.outer, holes: pg.holes || [] }, half).forEach(pc => {
    const rings = [pc.outer, ...pc.holes]; let tris; try { tris = ATModel.cap(rings, 0, true); } catch (e) { return; } if (!tris.length) return;
    let level = 0;
    if (!sea) { const xs = pc.outer.map(p => p[0]), ys = pc.outer.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), st = Math.max(T.step, Math.sqrt((x1 - x0) * (y1 - y0) / 4000)), hs = [];
      for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) if (ATTerrain.inside([x, y], pc.outer) && !pc.holes.some(h => ATTerrain.inside([x, y], h))) hs.push(ground(x, y));
      if (!hs.length) pc.outer.forEach(p => hs.push(ground(p[0], p[1])));
      hs.sort((a, b) => a - b); level = hs[Math.floor(hs.length * 0.75)]; }
    const z = flat ? 0 : level + 0.05, pos = new Float64Array(tris.length * 9), idx = new Uint32Array(tris.length * 3);
    tris.forEach((t, m) => t.forEach((v, c) => { pos.set([v[0], v[1], z], m * 9 + c * 3); idx[m * 3 + c] = m * 3 + c; }));
    const kind = sea ? 'sea' : pg.kind && pg.kind !== 'water' ? pg.kind : 'lake';
    X.meshes.push({ name: pg.name || kind, layer: layer('Water', [86, 132, 170]), pos, idx, props: { kind, base: +level.toFixed(2) } });
  });
  M.lay.sea.forEach(pg => waterMesh(pg, true)); M.lay.water.forEach(pg => waterMesh(pg, false));
  M.lay.waterways.filter(w => !w.tunnel).forEach(w => clipLine(w.pts, half).forEach(pts => X.lines.push({ layer: layer('Water::Streams', [86, 132, 170]), pts: drape(pts, 0.05), name: [w.kind, w.name].filter(Boolean).join(' ') })));
  if ($('sMetro').checked) (M.lay.metro || []).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Metro (underground)', [180, 85, 45]), pts: drape(pts, -3), name: r.line || 'metro' })));
  if ($('sFlow').checked) M.A.streams.forEach(s => X.lines.push({ layer: layer('Water::Flow lines', [130, 170, 200]), pts: drape(s.pts, 0.05), name: Math.round(s.area / 1e4) + ' ha' }));
  // Analysis outlines: flood band, catchments, sea level rise by 2100.
  const AP = analysisPolys(), outline = (L, c, pg, name) => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer(L, c), pts: drape([...r, r[0]], 0.1), closed: true, name }));
  AP.flood.filter(f => f.level === 2).forEach(f => f.polys.forEach(pg => outline('Analysis::Flood, under 2 m above water', [47, 106, 160], pg, 'under 2 m above water')));
  AP.basins.forEach(b => b.polys.forEach(pg => outline('Analysis::Catchments', [90, 122, 74], pg, `catchment ${b.id} · ${ha(b.area)}`)));
  AP.slr.filter(l => l.year === 2100).forEach(l => l.polys.forEach(pg => outline('Analysis::Sea level rise 2100', [47, 102, 144], pg, `${l.name} +${l.rise} m`)));
  // Land cover outlines (Sentinel-2, nine classes), each class on its own sub-layer.
  const lcC = lcRamp();
  lcPolys().forEach(c => c.polys.forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer('Land cover::' + c.name, hexRgb(lcC[c.id - 1])), pts: drape([...r, r[0]], 0.08), closed: true, name: c.name }))));
  ['change', 'burn'].forEach(k => extraPolys(k).forEach(c => c.polys.forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer(`Analysis::${MAPS[k].title}::${c.name}`, hexRgb(MAPS[k].ramp[c.id - 1])), pts: drape([...r, r[0]], 0.1), closed: true, name: c.name })))));
  // Sun paths on a dome over the site (radius 1.25 × the half side, centred at the lowest ground), and the outlines of
  // the sun or wind map shown.
  if ($('sPaths').checked) [['06-21', '21 June'], ['03-20', 'equinox'], ['12-21', '21 December']].forEach(([v, nm]) => {
    const d = sunDate(v), pts = []; for (let t = 0; t <= 24; t += 1 / 6) { const p = sunAt(t, d); if (p.alt > 0) { const q = domeAt(p, half * 1.25, 0); pts.push([q[0], q[1], T.min + q[2]]); } }
    if (pts.length > 1) X.lines.push({ layer: layer('Sun paths', [200, 140, 60]), pts, name: 'sun path ' + nm });
  });
  const mk = $('mapOn').value;
  if (['sunh', 'irr', 'wind'].includes(mk)) { const gm = gridMap(mk); if (gm && gm.cls) {
    const g2 = { n: gm.n, step: 2 * half / gm.n, half, cls: Uint8Array.from({ length: gm.n * gm.n }, (_, q) => gm.cls(q) + 1) };
    ATCover.regions(g2, gm.ramp.map((_, i) => i + 1), { minArea: Math.max(100, SIZE * SIZE / 2e4) }).forEach(r => r.polys.forEach(pg => [pg.outer, ...pg.holes].forEach(ring => X.lines.push({ layer: layer(`Analysis::${MAPS[mk].title.replace(/,.*$/, '')}::${gm.labels[r.id - 1]}`, hexRgb(gm.ramp[r.id - 1])), pts: drape([...ring, ring[0]], 0.1), closed: true, name: `${MAPS[mk].title}: ${gm.labels[r.id - 1]} (${$('season').value})` }))));
  } }
  // Your parcel boundary.
  if (M.parcel) M.parcel.rings.forEach(r => X.lines.push({ layer: layer('Site::Parcel', [200, 85, 61]), pts: drape(r.closed ? [...r, r[0]] : r, 0.3), closed: false, name: M.parcel.name }));
  // Place names as named points.
  (M.places || []).forEach(pl => X.points.push({ layer: layer('Labels', [70, 66, 58]), p: [pl.x, pl.y, flat ? 0 : ground(pl.x, pl.y)], name: pl.name }));
  // Roads and rails (centre lines and edges).
  M.lay.roads.filter(r => !r.tunnel).forEach(r => clipLine(r.pts, half).forEach(pts => {
    const L = r.car ? layer('Roads', [120, 120, 120]) : layer('Roads::Paths', [160, 160, 160]);
    X.lines.push({ layer: L, pts: drape(pts, 0.2), name: [r.kind, r.name].filter(Boolean).join(' ') });
    if (r.car && r.width >= 4) [-1, 1].forEach(sgn => { const e = offsetLine(pts, sgn * r.width / 2); if (e.length > 1) X.lines.push({ layer: layer('Roads::Edges', [170, 170, 170]), pts: drape(e, 0.2) }); });
  }));
  M.lay.rails.filter(r => !r.tunnel).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Rail', [90, 90, 90]), pts: drape(pts, 0.3), name: r.kind })));
  // Buildings: one mesh each (merged when there are very many). The pieces of one building are one mesh: its parts
  // (building:part), the minarets beside it, and a castle's wall pieces, towers and merlons (see buildingGroups).
  const bl = layer('Buildings', [235, 232, 225]), many = M.buildings.length > 4000, wl = () => layer('Buildings::Walls and towers', [205, 190, 165]), brl = () => layer('Bridges', [150, 150, 150]);
  const mergeP = [], mergeI = [], btris = b => { try { return b.lod2 && !nurbs ? lodTris(b, b.z0 - 0.3, b.zm) : [...ATModel.walls([b.outer, ...b.holes], b.z0 + footOf(b, 0.3), b.z1), ...ATModel.cap([b.outer, ...b.holes], b.z1, true), ...ATModel.cap([b.outer, ...b.holes], b.z0 + footOf(b, 0.3), false)]; } catch (e) { return null; } };
  const flatMesh = tris => { const p = new Float64Array(tris.length * 9), ix = new Uint32Array(tris.length * 3); tris.forEach((t, m) => t.forEach((v, c) => { p[m * 9 + c * 3] = v[0]; p[m * 9 + c * 3 + 1] = v[1]; p[m * 9 + c * 3 + 2] = v[2]; ix[m * 3 + c] = m * 3 + c; })); return { pos: p, idx: ix }; };
  const single = (b, k) => {
    if (nurbs) { X.extrusions.push({ outer: b.outer, holes: b.holes, z0: b.z0 + footOf(b, 0.3), z1: b.z1, layer: b.bridge ? brl() : b.wall ? wl() : bl, name: b.bridge ? 'bridge' : b.wall ? (b.landmark || 'wall') : `${(b.tags && b.tags.name) || b.landmark || 'building ' + (k + 1)} · ${fmtH(b.z1 - b.z0)} m${b.edited ? ' (edited)' : ''}` }); return; }
    const tris = btris(b); if (!tris) return;
    if (many && !b.wall && !b.bridge) { tris.forEach(t => t.forEach(p => { mergeI.push(mergeP.length / 3); mergeP.push(p[0], p[1], p[2]); })); return; }
    const { pos: p, idx: ix } = flatMesh(tris), nm = (b.tags && b.tags.name) || b.landmark || 'building ' + (k + 1);
    if (b.bridge) { X.meshes.push({ name: `bridge${b.tags && b.tags.name ? ' ' + b.tags.name : ''}`, layer: brl(), pos: p, idx: ix }); return; }
    if (b.wall) { X.meshes.push({ name: `${b.landmark || (b.tags.historic === 'tower' ? 'tower' : 'wall')} · ${Math.round(b.height)} m`, layer: wl(), pos: p, idx: ix, props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2) } }); return; }
    X.meshes.push({ name: `${nm} · ${fmtH(b.z1 - b.z0)} m${b.edited ? ' (edited)' : b.known || b.bag ? '' : ' (estimated)'}${b.bag && b.lod2 ? ' · roof 3DBAG' : b.roof ? ` · roof ${b.roof.shape}${b.roof.guessed ? ' (guessed)' : ''}` : ''}`, layer: bl, pos: p, idx: ix,
      props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2), source: b.known ? 'osm' : b.est || 'default', edited: !!b.edited, ...(b.use ? { use: b.use } : {}) } });
  };
  if (nurbs || many) M.buildings.forEach(single);
  else (M.groups || buildingGroups(M.buildings)).forEach(g => {
    if (g.length === 1) return single(M.buildings[g[0]], g[0]);
    // Several pieces: named after the largest named one (a building before a wall piece), its height from the lowest base to the highest top.
    const bs = g.map(k => M.buildings[k]), tris = [];
    const one = wallShell(bs, b => b.z0 - 0.3, b => b.z1);   // walls and towers: one closed surface, no faces inside
    if (one) one.forEach(t => tris.push(t)); else bs.forEach(b => { const t = btris(b); if (t) for (const tr of t) tris.push(tr); });
    if (!tris.length) return;
    const area = b => Math.abs(ATTerrain.signedArea(b.outer)), named = bs.filter(b => (b.tags && b.tags.name) || b.landmark).sort((a, b) => !a.wall - !b.wall || area(b) - area(a));
    const main = named.find(b => !b.wall) || named[0], z0 = Math.min(...bs.map(b => b.z0)), z1 = Math.max(...bs.map(b => b.z1)), walls = bs.every(b => b.wall);
    const nm = main ? (main.tags && main.tags.name) || main.landmark : walls ? 'wall' : 'building ' + (g[0] + 1);
    X.meshes.push({ name: `${nm} · ${fmtH(z1 - z0)} m · ${bs.length} pieces${bs.some(b => b.edited) ? ' (edited)' : ''}`, layer: walls ? wl() : bl, ...flatMesh(tris),
      props: { height: +(z1 - z0).toFixed(2), base: +z0.toFixed(2), pieces: bs.length, edited: bs.some(b => b.edited) } });
  });
  if (many && mergeP.length) X.meshes.push({ name: 'buildings', layer: bl, pos: Float64Array.from(mergeP), idx: Uint32Array.from(mergeI) });
  // Trees: above 30 000 (large sites), the ones placed by rule are thinned evenly for the files; mapped ones stay.
  const treeList = thinTrees(M.trees, 30000);
  if (trees !== 'off' && treeList.length) {
    const geo = (...gs) => { const P = [], I = []; gs.forEach(g0 => { const g = g0.index ? g0.toNonIndexed() : g0, a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) { I.push(P.length / 3); P.push(a[i], a[i + 1], a[i + 2]); } }); return { pos: Float64Array.from(P), idx: Uint32Array.from(I) }; };
    const lt = layer('Vegetation::Trees', [110, 140, 90]), ls = layer('Vegetation::Shrubs', [140, 160, 110]);
    if (trees === 'mesh') {
      X.blocks.TREE = { layer: lt, ...geo(new THREE.IcosahedronGeometry(1, 0).scale(1, 1, 0.36).translate(0, 0, 0.62), new THREE.CylinderGeometry(0.07, 0.09, 0.32, 5).rotateX(Math.PI / 2).translate(0, 0, 0.16)) };
      X.blocks.CONIFER = { layer: lt, ...geo(new THREE.ConeGeometry(0.8, 0.85, 7).rotateX(Math.PI / 2).translate(0, 0, 0.575), new THREE.CylinderGeometry(0.06, 0.08, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0, 0.1)) };
      X.blocks.SHRUB = { layer: ls, ...geo(new THREE.IcosahedronGeometry(1, 0).scale(1, 1, 0.5).translate(0, 0, 0.5)) };
      treeList.forEach(t => X.inserts.push({ block: t.kind === 'conifer' ? 'CONIFER' : t.kind === 'shrub' ? 'SHRUB' : 'TREE', layer: t.kind === 'shrub' ? ls : lt, p: [t.x, t.y, ground(t.x, t.y)], s: [t.r, t.r, t.h] }));
    } else treeList.forEach(t => X.points.push({ layer: t.kind === 'shrub' ? ls : lt, p: [t.x, t.y, ground(t.x, t.y)], name: `${t.kind} ${t.h.toFixed(1)} m` }));
  }
  // Draped lines carry a point every grid step: those that add less than 5 cm are left out.
  X.lines.forEach(l => { l.pts = ATExport.thinLine(l.pts, l.closed, 0.05); });
  return X;
}
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// A building cut by the square |x|, |y| <= half, as the pieces inside it: a concave outline can fall into several, and a
// courtyard that reaches the edge opens the outline there. A cut ring by ring would leave a bridge of no width along the
// edge, or a courtyard lying on the outline's edge, and the solid would not be closed. Outlines anticlockwise,
// courtyards clockwise; a building wholly inside comes back as it is.
function clipToSquare(b, half) {
  const out = r => r.some(([x, y]) => Math.abs(x) > half || Math.abs(y) > half);
  if (!out(b.outer) && !b.holes.some(out)) return [b];
  const S = 1000, P = r => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) })), c = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
  c.AddPaths([b.outer, ...b.holes].map(P), ClipperLib.PolyType.ptSubject, true);
  c.AddPath(P([[-half, -half], [half, -half], [half, half], [-half, half]]), ClipperLib.PolyType.ptClip, true);
  c.Execute(ClipperLib.ClipType.ctIntersection, tree, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
  const R = p => p.map(q => [q.X / S, q.Y / S]), turn = (r, ccw) => (ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse(), res = [];
  const walk = nodes => nodes.forEach(n => { if (n.IsHole()) return; res.push({ ...b, outer: turn(R(n.Contour()), true), holes: n.Childs().map(h => turn(R(h.Contour()), false)) }); n.Childs().forEach(h => walk(h.Childs())); });
  walk(tree.Childs());
  return res;
}
// Polygon cut to the square |x|, |y| <= h (Sutherland–Hodgman); keeps the ring's orientation.
function clipSquare(ring, h) {
  let out = ring;
  for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const inp = out; out = []; if (!inp.length) break;
    const ins = p => sg * p[ax] <= h;
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i], q = inp[(i + 1) % inp.length], pi = ins(p), qi = ins(q);
      if (pi) out.push(p);
      if (pi !== qi) { const t = (sg * h - p[ax]) / (q[ax] - p[ax]); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    }
  }
  return out;
}
// Line pieces inside the square |x|, |y| <= h (Liang–Barsky per segment).
function clipLine(pts, h) {
  const out = []; let cur = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0; let t0 = 0, t1 = 1, ok = true;
    [[-dx, x0 + h], [dx, h - x0], [-dy, y0 + h], [dy, h - y0]].forEach(([p, qq]) => { if (!ok) return; if (p === 0) { if (qq < 0) ok = false; } else { const r = qq / p; if (p < 0) { if (r > t1) ok = false; else if (r > t0) t0 = r; } else { if (r < t0) ok = false; else if (r < t1) t1 = r; } } });
    if (!ok) { if (cur) { out.push(cur); cur = null; } continue; }
    const a = [x0 + t0 * dx, y0 + t0 * dy], b = [x0 + t1 * dx, y0 + t1 * dy];
    if (!cur) cur = [a]; cur.push(b);
    if (t1 < 1) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.filter(l => l.length > 1);
}
function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - dy / l * d, p[1] + dx / l * d];
  });
}

// ---------- Downloads ----------
const base = () => `terrain-${ATools.slug(M.site.name || `${M.site.lat.toFixed(4)}-${M.site.lng.toFixed(4)}`)}-${SIZE}m`;
function saveBlob(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); ATools.track('download/' + name.split('.').pop()); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
async function download(kind, btn) {
  if (!M) return;
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    if (kind === '3dm') saveBlob(base() + '.3dm', await ATExport.write3dm(exportScene({ nurbs: $('xGeom').value === 'nurbs' })), 'application/octet-stream');
    if (kind === 'dxf') saveBlob(base() + '.dxf', ATExport.writeDxf(exportScene()), 'application/dxf');
    if (kind === 'obj') saveBlob(base() + '.obj', ATExport.writeObj(exportScene()), 'text/plain');
    if ((kind === 'stl' || kind === '3mf') && $('xFrame').checked) await printFont().catch(e => ATools.toast(`${e.message}. The frame is written without its lettering.`));
    if (kind === 'stl') { const o = printOpts(); saveBlob(base() + `-${printName(o)}.stl`, printStl(o.scale, o), 'model/stl'); }
    if (kind === '3mf') { const o = printOpts(); saveBlob(base() + `-${printName(o)}.3mf`, await print3mf(o.scale, o), 'model/3mf'); }
    if (kind === 'glb') saveBlob(base() + '.glb', ATExport.writeGlb(exportScene()), 'model/gltf-binary');
    if (kind === 'dae') saveBlob(base() + '.dae', ATExport.writeDae(exportScene()), 'model/vnd.collada+xml');
    if (kind === 'ifc') saveBlob(base() + '.ifc', ATExport.writeIfc(exportScene(), { file: base() + '.ifc' }), 'application/x-step');
    if (kind === 'svg') saveBlob(base() + '-plan.svg', planSvg(), 'image/svg+xml');
    if (kind === 'pdf') printPlan();
    if (kind === 'board') { const c = ATSheet.crop(planSvg().replace(/^<\?xml[^>]*>\s*/, '')); await ATSheet.board.add({ title: 'Site plan', sub: `${SIZE} m square, 1:${$('pScale').value}`, tool: 'Site Model', site: M.site.name || '', svg: c.svg, aspect: c.aspect }); ATools.toast('Site plan added to the board of the Site Board.'); }
    if (kind === 'png') saveBlob(base() + '-view.png', await viewPng(), 'image/png');
    if (kind === 'pngplan') saveBlob(base() + '-plan.png', await new Promise(r => creditStrip(planPng()).toBlob(r)), 'image/png');
    if (kind === 'tif' || kind === 'tifslope' || kind === 'tifhand') saveBlob(base() + { tif: '-elevation.tif', tifslope: '-slope.tif', tifhand: '-height-above-water.tif' }[kind], geoTiff({ tif: M.T.z, tifslope: M.A.slope, tifhand: M.A.hand }[kind]), 'image/tiff');
    if (kind === 'tifmap') {
      const k = $('mapOn').value, v = k ? mapValues(k) : null;
      if (!v) throw Object.assign(new Error('no map'), { why: k ? 'That map has no data yet (it may still be loading).' : 'Choose a ground layer first (Layers → Ground layer).' });
      saveBlob(base() + `-${k}.tif`, v.node ? geoTiff(v.data) : geoTiffCells(v.data, v.n), 'image/tiff');
    }
    if (kind === 'shp') saveBlob(base() + '-shapefiles.zip', await shapeZip(), 'application/zip');
    if (kind === 'kmz') saveBlob(base() + '.kmz', await kmz(), 'application/vnd.google-earth.kmz');
    if (kind === 'geojson') saveBlob(base() + '.geojson', geoJson(), 'application/geo+json');
    if (kind === 'kml') saveBlob(base() + '.kml', kml(), 'application/vnd.google-earth.kml+xml');
    const lx = { lsvg: 'svg', ldxf: 'dxf', lbrn: 'lbrn2', lpdf: 'pdf' }[kind];
    if (lx) {   // one file per material; several go in one zip
      const F = await laserFiles(lx, f => { btn.textContent = f < 1 ? `Fitting the pieces on the sheets: ${Math.round(f * 100)} %` : 'Writing the file…'; });
      if (F.length === 1) saveBlob(F[0].name, F[0].data, LASER_TYPE[lx]);
      else saveBlob(base() + `-laser-1to${$('lScale').value}-${lx}.zip`, await ATGis.zip(F), 'application/zip');
    }
    if (kind === 'bstl') saveBlob(base() + `-buildings-to-print-1to${$('lScale').value}.stl`, blockStl(), 'model/stl');
    if (kind === 'bcsv') saveBlob(base() + `-buildings-1to${$('lScale').value}.csv`, blockCsv(), 'text/csv');
  } catch (e) { console.error(e); alert((e && e.why) || 'Could not make the file: ' + (e && e.message)); }
  btn.textContent = label; btn.disabled = false;
}
document.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => download(b.dataset.x, b)));

// The plan PNG carries its credit line at the foot, the imagery's when one is shown.
function creditStrip(c) {
  const g = c.getContext('2d'), px = c.width, fs = Math.round(px / 160), txt = [imgCredit(), '© OpenStreetMap contributors', coverClause(), ATools.CREDIT || ''].filter(Boolean).join(' · ');
  g.font = `${fs}px Inter, Arial, sans-serif`; const w = g.measureText(txt).width;
  g.fillStyle = 'rgba(255,255,255,0.82)'; g.fillRect(0, px - fs * 1.8, w + fs * 1.4, fs * 1.8);
  g.fillStyle = '#2b2a27'; g.fillText(txt, fs * 0.7, px - fs * 0.55);
  return c;
}
// The plan PNG: the painted plan with the names on top (when Labels is on), sized for a 4096 px picture.
function planPng(px = 4096) {
  const c = paint(px, { trees: true });
  if ($('sLabels').checked && (M.places || []).length) {
    const k = px / (2 * M.half), s = px / 1400, items = M.places.filter(p => Math.abs(p.x) <= M.half && Math.abs(p.y) <= M.half).map(p => ({ p: { ...p, _side: null }, sx: (p.x + M.half) * k, sy: (M.half - p.y) * k }));
    paintNames(c.getContext('2d'), layoutNames(items, { W: px, H: px, s, most: 40 }), s, false);
  }
  return c;
}
async function viewPng() {
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio();
  scene.background = new THREE.Color(sty().bg);   // drawings stay light in the dark theme
  renderer.setPixelRatio(Math.min(4, 3000 / Math.max(w, h) * 1.0 + 1)); renderer.setSize(w, h, true); renderer.render(scene, camera);
  const src = renderer.domElement, c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const names = viewNames(w, h), k = c.width / w; g.setTransform(k, 0, 0, k, 0, 0); paintNames(g, names, 1, false);   // light, like the picture
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  scene.background = new THREE.Color(viewBg());
  renderer.setPixelRatio(pr); renderer.setSize(w, h, true); requestRender();
  return blob;
}

// ---------- 3D print ----------
// Print settings from the Export card: the scale (or a width to fit, "fit:200"), the base, the frame (your text, the
// scale and north arrow each optional, letters raised or cut in), the water lowered 1 mm, grooves in the water, and the
// trees (the Trees setting of the 3D files).
function printOpts() {
  const v = $('xStl').value, fit = /^fit:/.test(v) ? +v.slice(4) : 0;
  return { scale: fit ? 2 * M.half * 1000 / fit : +v, fit, base: +$('xBase').value || 3, frame: $('xFrame').checked, water: $('xWaterIn').checked, hatch: $('xHatch').checked, trees: $('xTree').value !== 'off',
    frameText: $('xFrameText').value.trim().slice(0, 100), frameScale: $('xFrameScale').checked, frameNorth: $('xFrameNorth').checked, letters: $('xLetters').value };
}
const printName = o => o.fit ? `${o.fit}mm` : `1to${Math.round(o.scale)}`;
// Letters of the print frame: Barlow Semi Condensed Medium (SIL Open Font License 1.1, from its Fontsource package),
// read with opentype.js (MIT). Both come from jsDelivr and are checked by their SHA-384; the Latin and the Latin
// Extended files together hold the Turkish letters. The letters become outlines in the print; the font file itself
// is neither changed nor kept.
const OT_JS = ['https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js', 'sha384-3TaxGqyHrMuRIWY5Z5WHNIzgNRqGIUJE+mk6tm+g1wkm9Ux2kUyOLfy9AsNWXA6u'];
const FONT_FILES = [['https://cdn.jsdelivr.net/npm/@fontsource/barlow-semi-condensed@5.3.1/files/barlow-semi-condensed-latin-500-normal.woff', 'sha384-SnoRg/0iQ//Hpz5nTXE8GlSL8lDdr9UPyoDiJbzxpU2MjEykvsH6nrgcm20k6iDy'],
  ['https://cdn.jsdelivr.net/npm/@fontsource/barlow-semi-condensed@5.3.1/files/barlow-semi-condensed-latin-ext-500-normal.woff', 'sha384-5be33adWZGBSLFffPHIXloLxi/DMBlTU1jneHpayAY3DgUqzZwY6nd1y3oS3XI5T']];
let PFONT = null, pfontWait = null, pfontFail = false;
function printFont() {
  if (PFONT) return Promise.resolve(PFONT);
  return pfontWait || (pfontWait = (async () => {
    if (!window.opentype) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = OT_JS[0]; s.integrity = OT_JS[1]; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => no(new Error('opentype.js did not load')); document.head.appendChild(s); });
    const fonts = await Promise.all(FONT_FILES.map(async ([u, sri]) => { const r = await fetch(u, { integrity: sri }); if (!r.ok) throw new Error(`The font did not load (${r.status})`); return window.opentype.parse(await r.arrayBuffer()); }));
    return (PFONT = fonts);
  })().catch(e => { pfontWait = null; pfontFail = true; throw e; }));
}
// A line of text laid out with the font: per letter the font that has it, the kerning within one font. cap is the
// height of a capital letter in millimetres. Gives the contours (millimetres, baseline at y, starting at x) and the width.
function textLine(text, x, y, cap, shapes = true) {
  const [A, B] = PFONT, size = cap * A.unitsPerEm / (A.tables.os2.sCapHeight || 700), out = [];
  let pen = x, prev = null;
  for (const ch of String(text)) {
    const f = A.charToGlyphIndex(ch) || !B.charToGlyphIndex(ch) ? A : B, g = f.charToGlyph(ch), k = size / f.unitsPerEm;
    if (prev && prev.f === f) pen += f.getKerningValue(prev.g, g) * k;
    if (shapes) {
      let cur = null, last = null; const seg = Math.max(0.08, cap / 25);
      const to = p => { cur.push([pen + p[0], y - p[1]]); last = p; };
      g.getPath(0, 0, size).commands.forEach(c => {
        if (c.type === 'M') { if (cur && cur.length > 2) out.push(cur); cur = []; to([c.x, c.y]); }
        else if (c.type === 'L') to([c.x, c.y]);
        else if (c.type === 'Q' || c.type === 'C') { const p0 = last, n = Math.max(2, Math.ceil(Math.hypot(c.x - p0[0], c.y - p0[1]) / seg));
          for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t;
            to(c.type === 'Q' ? [u * u * p0[0] + 2 * u * t * c.x1 + t * t * c.x, u * u * p0[1] + 2 * u * t * c.y1 + t * t * c.y]
              : [u * u * u * p0[0] + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x, u * u * u * p0[1] + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y]); } }
        else if (c.type === 'Z') { if (cur && cur.length > 2) out.push(cur); cur = null; }
      });
      if (cur && cur.length > 2) out.push(cur);
    }
    pen += g.advanceWidth * k; prev = { f, g };
  }
  return { contours: out, width: pen - x };
}
// Contours joined into polygons with holes (outer anticlockwise, holes clockwise), thickened by grow millimetres so
// that thin strokes still print with a 0.4 mm nozzle.
function shapesOf(contours, grow) {
  const K = 1e4, CL = ClipperLib, c = new CL.Clipper(), paths = new CL.Paths();
  c.AddPaths(contours.map(r => r.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))), CL.PolyType.ptSubject, true);
  c.Execute(CL.ClipType.ctUnion, paths, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  const tree = new CL.PolyTree(), co = new CL.ClipperOffset(2, 0.02 * K); co.AddPaths(paths, CL.JoinType.jtRound, CL.EndType.etClosedPolygon); co.Execute(tree, grow * K);
  const R = p => p.map(q => [q.X / K, q.Y / K]), turn = (r, ccw) => (ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse(), res = [];
  // in: the hole (of another shape) a shape stands in, as [shape, hole number]; null for one standing free.
  const walk = (nodes, inn) => nodes.forEach(n => { if (n.IsHole()) return; const s = { outer: turn(R(n.Contour()), true), holes: n.Childs().map(h => turn(R(h.Contour()), false)), in: inn }; res.push(s); n.Childs().forEach((h, k) => walk(h.Childs(), [s, k])); });
  walk(tree.Childs(), null);
  return res;
}
// Lines of the free text: words wrapped into at most two lines of the given width; what does not fit is left out.
function wrapText(text, cap, width) {
  const words = String(text).trim().split(/\s+/).filter(Boolean), lines = [];
  let line = '', used = 0;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (textLine(t, 0, 0, cap, false).width <= width) { line = t; used++; continue; } if (lines.length === 1 || !line) break; lines.push(line); line = w; used++; if (textLine(w, 0, 0, cap, false).width > width) { line = ''; used--; break; } }
  if (line) lines.push(line);
  return { lines, cut: used < words.length };
}
const coordText = s => `${Math.abs(s.lat).toFixed(4)}° ${s.lat >= 0 ? 'N' : 'S'}   ${Math.abs(s.lng).toFixed(4)}° ${s.lng >= 0 ? 'E' : 'W'}`;
const scaleText = sc => `1:${Math.round(sc).toLocaleString('en-US').replace(/,/g, ' ')}`;
// The frame of the print: a rim fw wide around the block, ez high. Along the bottom the site name, your text (one or
// two lines; the band grows with it), the scale and a north arrow; along the top the coordinates in smaller letters
// and the a_tools mark. Letters raised 0.8 mm (their own shells) or cut 0.6 mm into the frame (then
// filled by the lettering body of the .3mf, empty in the .stl). Capitals at least 2.5 mm tall.
const FRAME = { fw: 5, ft: 7, capName: 4, capText: 3, capSmall: 2.5, raise: 0.8, cut: 0.6 };
function frameLayout(S, o) {
  const { fw, capName, capText, capSmall } = FRAME, inner = 2 * S + 2 * fw - 6;
  if (!PFONT) return { fw, ft: FRAME.ft, fs: 9, lines: [], cut: false, capT: capText, fits: 0 };
  // With no site name your text takes the name's row, beside the scale and north arrow (so its lines are shorter).
  const named = !!(M && M.site.name), nw = textLine('N', 0, 0, capSmall, false).width;
  const rightW = (o.frameScale ? textLine(scaleText(o.scale), 0, 0, 3, false).width + 4 : 0) + (o.frameNorth ? (capName + 1.6) * 0.55 + 0.8 + nw + 3 : 0), width = named ? inner : inner - rightW;
  let w = null, capT = capText;
  if (o.frameText) for (capT = capText; capT >= capSmall - 1e-9; capT -= 0.25) { w = wrapText(o.frameText, capT, width); if (!w.cut) break; }
  if (w && w.cut) { capT = capSmall; w = wrapText(o.frameText, capT, width); }
  const lines = w ? w.lines : [], pitch = capT * 1.55, fs = named || !lines.length ? 2 + capName + (lines.length ? capName * 0.35 + 0.6 + lines.length * pitch : 0) + 2.4 : 2 + capName + (lines.length - 1) * pitch + 2.4;
  const per = textLine('abcdefghijklmnopqrstuvwxyz ', 0, 0, capSmall, false).width / 27;
  return { fw, ft: FRAME.ft, fs: Math.max(9, fs), lines, cut: !!(w && w.cut), capT, pitch, named, fits: Math.floor(2 * width / per) };
}
function printFrame(S, ez, zb, o, L) {
  const { fw, ft, fs } = L, { capName, capSmall } = FRAME, x0 = -S - fw + 3, x1 = S + fw - 3, items = [];
  const outer = [[-S - fw, -S - fs], [S + fw, -S - fs], [S + fw, S + ft], [-S - fw, S + ft]], inner = [[-S, -S], [-S, S], [S, S], [S, -S]];
  let cut = L.cut;
  if (PFONT) {
    const add = t => { items.push(...t.contours); return t.width; };
    // Bottom band, right: the north arrow, the scale to its left.
    const row = -S - 2 - capName; let right = x1;
    if (o.frameNorth) { const h = capName + 1.6, w = h * 0.55, cx = right - w / 2, yb = row - 0.6;
      items.push([[cx, yb + h], [cx - w / 2, yb], [cx, yb + h * 0.28], [cx + w / 2, yb]]);
      const n = textLine('N', 0, 0, capSmall, false).width; add(textLine('N', cx - w / 2 - 0.8 - n, row, capSmall)); right = cx - w / 2 - 0.8 - n - 3; }
    if (o.frameScale) { const t = scaleText(o.scale), wd = textLine(t, 0, 0, 3, false).width; add(textLine(t, right - wd, row, 3)); right -= wd + 4; }
    // Bottom band, left: the name (smaller or shortened when the band is narrow), then your text.
    let name = M.site.name || '', cap = capName;   // no name: the coordinates are already along the top
    while (cap > capSmall && textLine(name, 0, 0, cap, false).width > right - x0) cap = Math.max(capSmall, cap - 0.25);
    while (name.length > 1 && textLine(name, 0, 0, cap, false).width > right - x0) { name = name.slice(0, -2) + '…'; cut = true; }
    if (name) add(textLine(name, x0, row, cap));
    L.lines.forEach((ln, i) => add(textLine(ln, x0, L.named ? row - capName * 0.35 - 0.6 - (i + 1) * L.pitch + L.capT * 0.3 : row - i * L.pitch, L.capT)));
    // Top band: the coordinates left, the mark with a_tools and the credit right.
    const tb = S + (ft - capSmall) / 2, credit = 'a_tools', cw = textLine(credit, 0, 0, capSmall, false).width, m = capSmall * 1.5, lw = 0.6;
    const mx = x1 - cw - 1.2 - m, my = S + (ft - m) / 2, sq = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
    items.push(sq(mx, my, mx + m, my + lw), sq(mx + m - lw, my, mx + m, my + m), sq(mx, my + m - lw, mx + m, my + m), sq(mx, my, mx + lw, my + m));
    const r = m * 0.16, dx = mx + m - lw - 0.35 - r, dy = my + m - lw - 0.35 - r; items.push(Array.from({ length: 16 }, (_, k) => [dx + r * Math.cos(k * Math.PI / 8), dy + r * Math.sin(k * Math.PI / 8)]));
    add(textLine(credit, x1 - cw, tb, capSmall));
    const co = coordText(M.site); if (textLine(co, 0, 0, capSmall, false).width < mx - x0 - 3) add(textLine(co, x0, tb, capSmall));
  }
  // Strokes of a 2.5 mm letter are about 0.3 mm: thickened to print.
  const shapes = items.length ? shapesOf(items, 0.06) : [], text = [], up = o.letters !== 'engraved';
  const rev = r => r.slice().reverse();
  let frame;
  if (up || !shapes.length) {
    frame = [...ATModel.walls([outer, inner], zb, ez), ...ATModel.cap([outer, inner], ez, true), ...ATModel.cap([outer, inner], zb, false)];
    if (up) shapes.forEach(s => { const rr = [s.outer, ...s.holes]; text.push([...ATModel.walls(rr, ez - 0.01, ez + FRAME.raise), ...ATModel.cap(rr, ez + FRAME.raise, true), ...ATModel.cap(rr, ez - 0.01, false)]); });
  } else {
    // Cut letters: the top of the frame with the letters as holes, their counters as islands, pockets with walls and floors.
    const zc = ez - FRAME.cut, topPolys = [[outer, inner, ...shapes.filter(s => !s.in).map(s => rev(s.outer))]];
    shapes.forEach(s => s.holes.forEach((h, k) => topPolys.push([rev(h), ...shapes.filter(t => t.in && t.in[0] === s && t.in[1] === k).map(t => rev(t.outer))])));
    frame = [...ATModel.walls([outer, inner], zb, ez), ...ATModel.cap([outer, inner], zb, false), ...topPolys.flatMap(p => ATModel.cap(p, ez, true))];
    shapes.forEach(s => { const rr = [s.outer, ...s.holes]; frame.push(...ATModel.walls(rr.map(rev), zc, ez), ...ATModel.cap(rr, zc, true));
      if (!o.stl) text.push([...ATModel.walls(rr, zc, ez), ...ATModel.cap(rr, ez, true), ...ATModel.cap(rr, zc, false)]); });
  }
  return { frame, text, cut, top: ez + (up && shapes.length ? FRAME.raise : 0) };
}
// The grooves in the water of the print: straight lines parallel to the frame, sized for a 0.4 mm nozzle (millimetres).
const GROOVE = { w: 0.6, d: 0.4, sp: 2.5 };
// Trees in the print: none whose crown would be under this width (mm), and at most so many.
const TREE_MIN = 0.8, TREE_MAX = 20000;
// Trees for the files: above max, the ones placed by rule are thinned evenly; mapped ones stay.
function thinTrees(list, max) {
  if (list.length <= max) return list;
  const mapped = list.filter(t => t.src === 'osm').length, keep = Math.max(0, (max - mapped) / (list.length - mapped));
  return list.filter(t => t.src === 'osm' || ATLand.hash(t.x, t.y, 11) < keep);
}
// One tree as closed low-poly solids in millimetres: a six-sided crown (a cone for conifers) on a square trunk at least
// TREE_MIN wide; a small tree or a shrub is the crown alone. z0 is the surface under it; everything starts 0.3 mm below.
function treeSolids(t, x, y, z0, mm) {
  const D = 2 * t.r * mm, R = D / 2, H = Math.max(t.h * mm, D * 0.8), zb = z0 - 0.3, out = [];
  const ring = z => Array.from({ length: 6 }, (_, k) => [x + R * Math.cos(k * Math.PI / 3), y + R * Math.sin(k * Math.PI / 3), z]);
  const spindle = (lo, mid, hi) => { const r = ring(mid), tr = []; for (let k = 0; k < 6; k++) { const a = r[k], b = r[(k + 1) % 6]; tr.push([a, b, [x, y, hi]], [b, a, [x, y, lo]]); } return tr; };
  const cone = (zr, hi) => { const r = ring(zr), tr = []; for (let k = 0; k < 6; k++) { const a = r[k], b = r[(k + 1) % 6]; tr.push([a, b, [x, y, hi]], [b, a, [x, y, zr]]); } return tr; };
  const trunk = top => { const w = Math.max(TREE_MIN, D * 0.2) / 2, sq = [[x - w, y - w], [x + w, y - w], [x + w, y + w], [x - w, y + w]]; return [...ATModel.walls([sq], zb, top), ...ATModel.cap([sq], top, true), ...ATModel.cap([sq], zb, false)]; };
  const small = D < 2 * TREE_MIN;
  if (t.kind === 'shrub') out.push(spindle(zb, z0 + 0.4 * H, z0 + H));
  else if (t.kind === 'conifer') { if (small) out.push(cone(zb, z0 + H)); else out.push(cone(z0 + 0.15 * H, z0 + H), trunk(z0 + 0.3 * H)); }
  else if (small) out.push(spindle(zb, z0 + 0.5 * H, z0 + H));
  else out.push(spindle(z0 + 0.25 * H, z0 + 0.6 * H, z0 + H), trunk(z0 + 0.5 * H));
  return out;
}
// The ground of the print is cut along the outlines of the map, not cell by cell. Each kind of surface is a signed
// field on the print grid (millimetres, below zero inside): the water (sea, lakes and river areas, waterways by their
// width), the road recesses (one field per depth), the woods when they stand as a mass, and the green. Every grid cell
// is two triangles; on a triangle each field is linear, so its outline is a straight cut and the pieces stay convex.
// A point where an outline crosses an edge is made once and shared by the triangles on both sides, so the surfaces
// meet without gaps, and where two pieces stand at different heights a wall joins them.
const lowerBound = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
const segDist = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
// Grid nodes inside polygons, row by row (each polygon even-odd with its holes): span(k, i0, i1) for nodes i0 <= i < i1.
function scanPolys(polys, xs, ys, span) {
  polys.forEach(pg => { const rows = new Map();
    [pg.outer, ...(pg.holes || [])].forEach(r => r.forEach((a, n) => { const b = r[(n + 1) % r.length]; if (a[1] === b[1]) return;
      const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
      for (let k = lowerBound(ys, lo); k < ys.length && ys[k] < hi; k++) { const x = a[0] + (ys[k] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]); (rows.get(k) || rows.set(k, []).get(k)).push(x); } }));
    rows.forEach((c, k) => { c.sort((p, q) => p - q); for (let m = 0; m + 1 < c.length; m += 2) { const i0 = lowerBound(xs, c[m]), i1 = lowerBound(xs, c[m + 1]); if (i1 > i0) span(k, i0, i1); } });
  });
}
// Distance to the nearest edge of polygons (millimetres), up to R; edges lying on the square's edge (at ±E) are left out.
function edgeDist(polys, E, B) {
  const cells = new Map(), segs = [], key = (i, j) => (i + 50000) * 100000 + (j + 50000);
  const side = (a, b) => [0, 1].some(c => Math.abs(a[c]) === E && a[c] === b[c]);
  polys.forEach(pg => [pg.outer, ...(pg.holes || [])].forEach(r => r.forEach((a, n) => { const b = r[(n + 1) % r.length]; if (side(a, b)) return;
    if (Math.max(a[0], b[0]) < -E - B || Math.min(a[0], b[0]) > E + B || Math.max(a[1], b[1]) < -E - B || Math.min(a[1], b[1]) > E + B) return;
    const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / B));
    for (let s = 0; s < m; s++) { const x0 = a[0] + (b[0] - a[0]) * s / m, y0 = a[1] + (b[1] - a[1]) * s / m, x1 = a[0] + (b[0] - a[0]) * (s + 1) / m, y1 = a[1] + (b[1] - a[1]) * (s + 1) / m, kk = key(Math.floor((x0 + x1) / 2 / B), Math.floor((y0 + y1) / 2 / B));
      (cells.get(kk) || cells.set(kk, []).get(kk)).push(segs.length); segs.push([x0, y0, x1, y1]); } })));
  return (x, y, R) => { let d = R; const i0 = Math.floor((x - R) / B) - 1, i1 = Math.floor((x + R) / B) + 1, j0 = Math.floor((y - R) / B) - 1, j1 = Math.floor((y + R) / B) + 1;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) (cells.get(key(i, j)) || []).forEach(s => { const g = segs[s]; d = Math.min(d, segDist(x, y, g[0], g[1], g[2], g[3])); });
    return d; };
}
// Road recess depth (mm) from the road's width at print scale: a quarter of the width, at least 0.4 and at most 1 mm,
// never deeper than half the width; roads narrower than 0.4 mm (one nozzle) are not cut.
const recessDepth = w => (w < 0.4 ? 0 : Math.round(10 * Math.min(1, Math.max(0.4, w / 4), w / 2)) / 10);
// Closed print block in millimetres at 1:scale (ground with walls and a base, buildings sunk into it): the ground as one
// shell, each building and each tree as its own closed shell (a wall with its towers and merlons is one). Roads are empty recesses in the ground (recessDepth).
// Water is sunk 1 mm into the ground when asked and filled by a water body in the .3mf; green areas are flush with the
// ground, a coloured body 0.6 mm thick in the .3mf and no step in the one-colour .stl (o.stl). Woods stand as a mass
// as tall as their trees (0.6 to 3 mm) when the trees themselves are not printed. The water carries shallow grooves
// (GROOVE) when asked: in the ground of the .stl, on the water body of the .3mf. The frame with its lettering closes it.
function printParts(scale, o = printOpts()) {
  const T = M.T, half = M.half, vx = VX(), mm = 1000 / scale, n0 = T.n, stepN = Math.max(1, Math.ceil(n0 / 401)), nx = Math.ceil((n0 - 1) / stepN) + 1;
  const zb = -o.base, Z = z => (z - T.min) * vx * mm + 0.6, S = half * mm, dw = 1, C = ATLand.COVER, shells = [];
  const src = i => Math.min(n0 - 1, i * stepN), mmAt = s => (-half + s * T.step) * mm, srcAt = y => (y / mm + half) / T.step;
  const xs = Float64Array.from({ length: nx }, (_, i) => mmAt(src(i)));
  // Outlines in millimetres; a point on the square's edge is moved 1 mm out, so the nodes on the edge count as inside.
  const E = S + 1, cx = v => (Math.abs(Math.abs(v) - S) < 1e-6 ? Math.sign(v) * E : v), P = r => r.map(([x, y]) => [cx(x * mm), cx(y * mm)]), PG = pg => ({ outer: P(pg.outer), holes: (pg.holes || []).map(P) });
  const lay = M.lay, wPolys = [...lay.sea, ...lay.water].map(PG), wLines = lay.waterways.filter(w => !w.tunnel && w.width * mm >= 0.4).map(w => ({ pts: P(w.pts), hw: w.width * mm / 2 }));
  const inSq = pts => pts.some(([x, y]) => Math.abs(x) <= E && Math.abs(y) <= E);
  // Grid rows; with grooves also two rows close together at each edge of every groove, so its walls stand almost upright.
  let sys = Array.from({ length: nx }, (_, j) => src(j)), grooved = false;
  if (o.hatch && (wPolys.some(pg => inSq(pg.outer)) || wLines.some(w => inSq(w.pts)))) {
    grooved = true;
    const add = [], { w, sp } = GROOVE;
    for (let g = -S + sp / 2; g < S; g += sp) [g - w / 2, g - w / 2 + 0.02, g + w / 2 - 0.02, g + w / 2].forEach(y => { if (y > -S && y < S) add.push(srcAt(y)); });
    sys = [...sys, ...add].sort((a, b) => a - b).filter((s, k, a) => !k || s - a[k - 1] > 1e-7);
  }
  const ny = sys.length, ys = Float64Array.from(sys, mmAt), N = nx * ny, zg = new Float32Array(N), floor = new Uint8Array(N);
  for (let k = 0; k < ny; k++) { const j0 = Math.min(n0 - 1, Math.floor(sys[k])), j1 = Math.min(n0 - 1, j0 + 1), f = sys[k] - j0;
    for (let i = 0; i < nx; i++) { const c = src(i), z = T.z[j0 * n0 + c] * (1 - f) + T.z[j1 * n0 + c] * f, q = k * nx + i; zg[q] = Z(z);
      floor[q] = M.bathy && M.sea && M.sea[Math.round(sys[k]) * n0 + c] && z < -0.01 ? 1 : 0; } }
  let dx = 0, dy = 0; for (let i = 1; i < nx; i++) dx = Math.max(dx, xs[i] - xs[i - 1]); for (let k = 1; k < ny; k++) dy = Math.max(dy, ys[k] - ys[k - 1]);
  const diag = Math.hypot(dx, dy), band = 1.5 * diag, B = 2 * Math.max(dx, dy);
  // Fields: ins (1 inside) for every node, val(q) the signed distance, worked out only where an outline is near.
  const strokes = lines => { const f = new Float32Array(N).fill(Infinity);
    lines.forEach(({ pts, hw }) => { for (let n = 0; n + 1 < pts.length; n++) { const [ax, ay] = pts[n], [bx, by] = pts[n + 1], r = hw + band;
      const i0 = lowerBound(xs, Math.min(ax, bx) - r), i1 = lowerBound(xs, Math.max(ax, bx) + r), k0 = lowerBound(ys, Math.min(ay, by) - r), k1 = lowerBound(ys, Math.max(ay, by) + r);
      for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) { const v = segDist(xs[i], ys[k], ax, ay, bx, by) - hw, q = k * nx + i; if (v < f[q]) f[q] = v; } } });
    return f; };
  const area = (polys, inPoly, dist, line) => { const ins = new Uint8Array(N), memo = new Float32Array(N).fill(NaN);
    for (let q = 0; q < N; q++) ins[q] = inPoly(q) || (line && line[q] < 0) ? 1 : 0;
    return { ins, val: q => { let v = memo[q]; if (v === v) return v; v = Infinity;
      if (polys) { const d = Math.max(1e-6, dist(xs[q % nx], ys[(q / nx) | 0], band)); v = inPoly(q) ? -d : d; }
      if (line) v = Math.min(v, line[q]); return (memo[q] = v); } }; };
  const fields = [];
  if (wPolys.length || wLines.length) {
    const inW = new Uint8Array(N); scanPolys(wPolys, xs, ys, (k, i0, i1) => inW.fill(1, k * nx + i0, k * nx + i1));
    fields.push({ kind: 'water', ...area(wPolys.length ? wPolys : null, q => inW[q], edgeDist(wPolys, E, B), wLines.length ? strokes(wLines) : null) });
  }
  const byDepth = new Map();
  lay.roads.forEach(r => { if (r.tunnel || r.bridge) return; const d = recessDepth(r.width * mm); if (d) (byDepth.get(d) || byDepth.set(d, []).get(d)).push({ pts: P(r.pts), hw: r.width * mm / 2 }); });
  [...byDepth.keys()].sort((a, b) => b - a).forEach(d => { const f = strokes(byDepth.get(d)); fields.push({ kind: 'road', d, ins: Uint8Array.from(f, v => (v < 0 ? 1 : 0)), val: q => f[q] }); });
  // Green from the land cover, painted like the map (smaller areas over larger ones). Woods stand as a mass only when
  // no tree is printed (Trees off, or every tree too small at this scale).
  const GREEN = new Set([C.grass, C.park, C.orchard, C.vineyard, C.scrub, C.wood, C.wetland, C.sport]);
  const cover = ATLand.paintOrder(lay.cover || []).map(pg => ({ ...PG(pg), c: C[pg.cls] })), cls = new Uint8Array(N);
  cover.forEach(pg => scanPolys([pg], xs, ys, (k, i0, i1) => cls.fill(pg.c, k * nx + i0, k * nx + i1)));
  const printable = o.trees ? M.trees.filter(t => Math.abs(t.x) < half && Math.abs(t.y) < half && 2 * t.r * mm >= TREE_MIN) : [];
  const mass = !printable.length && cls.includes(C.wood), covDist = edgeDist(cover, E, B);
  const hs = M.trees.map(t => t.h).filter(h => h > 0).sort((a, b) => a - b), woodH = Math.min(3, Math.max(0.6, (hs.length ? hs[hs.length >> 1] : 12) * mm));
  if (mass) fields.push({ kind: 'wood', ...area(cover, q => cls[q] === C.wood, covDist) });
  if (cover.length) fields.push({ kind: 'green', ...area(cover, q => GREEN.has(cls[q]) && !(mass && cls[q] === C.wood), covDist) });
  // Grooves on the open water (not on a loaded sea floor), at nodes whose four neighbours are water too.
  for (let k = fields.length - 1; k >= 0; k--) if (!fields[k].ins.includes(1)) fields.splice(k, 1);
  const F = fields.length, GR = F, W = fields.findIndex(f => f.kind === 'water'), deep = new Uint8Array(N);
  const inGroove = y => { const g = -S + GROOVE.sp / 2 + Math.round((y + S - GROOVE.sp / 2) / GROOVE.sp) * GROOVE.sp; return Math.abs(y - g) < GROOVE.w / 2 - 1e-6; };
  if (grooved && W >= 0) { const wi = fields[W].ins, open = q => wi[q] && !floor[q];
    for (let k = 1; k < ny - 1; k++) if (inGroove(ys[k])) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i; deep[q] = open(q) && open(q - 1) && open(q + 1) && open(q - nx) && open(q + nx) ? 1 : 0; } }
  const gIn = o.stl || !o.water, gd = GROOVE.d;
  // Height of each kind of piece over the measured ground: water sunk, roads recessed, green lowered under its body.
  const dz = fields.map(f => (f.kind === 'water' ? (o.water ? -dw : 0) : f.kind === 'road' ? -f.d : f.kind === 'green' && !o.stl ? -0.6 : 0)).concat([0]);
  const gq = fields.map((f, k) => k === W && gIn).concat([false]);
  // Bodies of the .3mf on the pieces of one kind: top and bottom over the ground of the piece.
  const bodyOf = new Map();
  if (W >= 0 && o.water && !o.stl) bodyOf.set(W, { tris: [], top: u => u.z - 0.2 - u.g * gd, bot: u => u.z - dw });
  fields.forEach((f, k) => { if (f.kind === 'green' && !o.stl) bodyOf.set(k, { tris: [], top: u => u.z, bot: u => u.z - 0.6 });
    if (f.kind === 'wood') bodyOf.set(k, { tris: [], top: u => u.z + woodH, bot: u => u.z - 0.3 }); });
  // Vertices: grid nodes and the points where an outline crosses an edge, each made once.
  const sideOf = q => { const i = q % nx, k = (q / nx) | 0; return (i === 0 ? 1 : 0) | (i === nx - 1 ? 2 : 0) | (k === 0 ? 4 : 0) | (k === ny - 1 ? 8 : 0); };
  const NV = new Map(), node = q => NV.get(q) || (NV.set(q, { id: q, q, x: xs[q % nx], y: ys[(q / nx) | 0], z: zg[q], g: deep[q], side: sideOf(q), v: [] }), NV.get(q));
  const val = (u, k) => { let v = u.v[k]; if (v === undefined) v = u.v[k] = u.q !== undefined ? fields[k].val(u.q) : val(u.pa, k) + u.t * (val(u.pb, k) - val(u.pa, k)); return v; };
  const XC = new Map(); let nid = N;
  const cross = (a, b, k) => { const lo = a.id < b.id ? a : b, hi = lo === a ? b : a, key = (lo.id * 4194304 + hi.id) * 16 + k; let X = XC.get(key); if (X) return X;
    const fl = val(lo, k), t = fl / (fl - val(hi, k)), L = (p, q) => p + t * (q - p);
    X = { id: nid++, x: L(lo.x, hi.x), y: L(lo.y, hi.y), z: L(lo.z, hi.z), g: L(lo.g, hi.g), side: lo.side & hi.side, pa: lo, pb: hi, t, v: [] }; X.v[k] = 0; XC.set(key, X); return X; };
  const topAt = (u, L) => { const c = u.tp || (u.tp = []); return c[L] || (c[L] = [u.x, u.y, u.z + dz[L] - (gq[L] ? u.g * gd : 0)]); };
  const base = u => [u.x, u.y, zb], tris = [];
  let edgeTop = -Infinity;
  // A wall standing on the edge u→v between the top of a piece (Pu, Pv) and a lower or higher face (Qu, Qv); its sides
  // pass through every other height met at u and at v, so the walls around a point fit edge to edge.
  const wall = (out, u, v, Pu, Pv, Qu, Qv, lv) => {
    if (Pu[2] === Qu[2] && Pv[2] === Qv[2]) return;
    const chain = (w, a, b) => { const mids = (lv && lv.get(w.id) || []).filter(z => (z - a[2]) * (z - b[2]) < 0).sort((p, q) => (a[2] < b[2] ? p - q : q - p)); return a[2] === b[2] ? [a] : [a, ...mids.map(z => [w.x, w.y, z]), b]; };
    const Lc = chain(u, Pu, Qu), Rc = chain(v, Pv, Qv); let i = 0, j = 0;
    while (i < Lc.length - 1 || j < Rc.length - 1) {
      if (j === Rc.length - 1 || (i < Lc.length - 1 && (i + 1) / (Lc.length - 1) <= (j + 1) / (Rc.length - 1))) { out.push([Rc[j], Lc[i], Lc[i + 1]]); i++; } else { out.push([Rc[j + 1], Rc[j], Lc[i]]); j++; }
    }
  };
  const C0 = [0, 0, zb], onSide = (u, v) => u.side & v.side;
  const sideWall = (u, v, L, lv) => { const a = topAt(u, L), b = topAt(v, L); edgeTop = Math.max(edgeTop, a[2], b[2]); wall(tris, u, v, a, b, base(u), base(v), lv); tris.push([C0, base(v), base(u)]); };
  const slab = (bd, poly, walls) => { const t = poly.map(bd.top), b = poly.map(bd.bot), P3 = (u, z) => [u.x, u.y, z];
    for (let m = 1; m + 1 < poly.length; m++) { bd.tris.push([P3(poly[0], t[0]), P3(poly[m], t[m]), P3(poly[m + 1], t[m + 1])], [P3(poly[0], b[0]), P3(poly[m + 1], b[m + 1]), P3(poly[m], b[m])]); }
    poly.forEach((u, m) => { const n = (m + 1) % poly.length, v = poly[n]; if (walls(u, v)) bd.tris.push([P3(v, t[n]), P3(u, t[m]), P3(u, b[m])], [P3(v, t[n]), P3(u, b[m]), P3(v, b[n])]); }); };
  // Cut a convex piece by field k into the part inside and the part outside.
  const split = (pc, k) => { const s = pc.p.map(u => val(u, k) < 0); if (s.every(Boolean)) return [{ p: pc.p, m: pc.m | 1 << k }, null]; if (!s.some(Boolean)) return [null, pc];
    const a = [], b = []; pc.p.forEach((u, m) => { const n = (m + 1) % pc.p.length; (s[m] ? a : b).push(u); if (s[m] !== s[n]) { const X = cross(u, pc.p[n], k); a.push(X); b.push(X); } });
    return [{ p: a, m: pc.m | 1 << k }, { p: b, m: pc.m }]; };
  const firstBit = m => { for (let k = 0; k < F; k++) if (m >> k & 1) return k; return GR; };
  const tri = (qa, qb, qc) => {
    let act = 0, cin = 0;
    for (let k = 0; k < F; k++) { const s = fields[k].ins[qa] + fields[k].ins[qb] + fields[k].ins[qc]; if (s === 3) cin |= 1 << k; else if (s) act |= 1 << k; }
    if (!act) {
      const L = firstBit(cin), bd = bodyOf.get(L), sd = [sideOf(qa), sideOf(qb), sideOf(qc)], qs = [qa, qb, qc];
      const pt = q => [xs[q % nx], ys[(q / nx) | 0], zg[q] + dz[L] - (gq[L] ? deep[q] * gd : 0)];
      tris.push([pt(qa), pt(qb), pt(qc)]);
      if (sd[0] | sd[1] | sd[2]) for (let m = 0; m < 3; m++) { const n = (m + 1) % 3; if (sd[m] & sd[n]) sideWall(node(qs[m]), node(qs[n]), L, null); }
      if (bd) { const pl = qs.map(node); slab(bd, pl, (u, v) => onSide(u, v)); }
      return;
    }
    let pcs = [{ p: [node(qa), node(qb), node(qc)], m: 0 }];
    for (let k = 0; k < F; k++) if (act >> k & 1) { const nx2 = []; pcs.forEach(pc => split(pc, k).forEach(x => { if (x && x.p.length >= 3) nx2.push(x); })); pcs = nx2; }
    // Pieces in this triangle: their labels, the edges they share (the cuts) and the heights met at each point.
    const lab = pcs.map(pc => firstBit(cin | pc.m)), own = new Map(), lv = new Map(), key = (u, v) => u.id * 4194304 + v.id;
    pcs.forEach((pc, n) => pc.p.forEach((u, m) => { own.set(key(u, pc.p[(m + 1) % pc.p.length]), n); const z = topAt(u, lab[n])[2], l = lv.get(u.id) || (lv.set(u.id, []), lv.get(u.id)); if (!l.includes(z)) l.push(z); if (u.side && !l.includes(zb)) l.push(zb); }));
    pcs.forEach((pc, n) => { const L = lab[n], p = pc.p, bd = bodyOf.get(L);
      for (let m = 1; m + 1 < p.length; m++) tris.push([topAt(p[0], L), topAt(p[m], L), topAt(p[m + 1], L)]);
      p.forEach((u, m) => { const v = p[(m + 1) % p.length], tw = own.get(key(v, u));
        if (tw !== undefined) { if (u.id < v.id && lab[tw] !== L) { wall(tris, u, v, topAt(u, L), topAt(v, L), topAt(u, lab[tw]), topAt(v, lab[tw]), lv); } }
        else if (onSide(u, v)) sideWall(u, v, L, lv); });
      if (bd) slab(bd, p, (u, v) => { const tw = own.get(key(v, u)); return tw !== undefined ? lab[tw] !== L : !!onSide(u, v); });
    });
  };
  for (let k = 0; k + 1 < ny; k++) for (let i = 0; i + 1 < nx; i++) { const a = k * nx + i, b = a + 1, c = a + nx + 1, d = a + nx; tri(a, b, c); tri(a, c, d); }
  let top = -Infinity;
  const joined = new Set(), flatten = t => t.map(p => [p[0] * mm, p[1] * mm, p[2]]);
  (M.groups || []).forEach(g => { const bs = g.map(k => M.buildings[k]), s = wallShell(bs, b => Z(b.z0) - 0.4, b => Z(b.z0) + (b.z1 - b.z0) * mm); if (!s) return;
    shells.push(s.map(flatten)); bs.forEach(b => { joined.add(b); top = Math.max(top, Z(b.z0) + (b.z1 - b.z0) * mm); }); });
  M.buildings.forEach(b => { if (joined.has(b)) return; try { const z0 = Z(b.z0) + (b.lift != null ? b.lift * mm : -0.4), z1 = Z(b.z0) + (b.z1 - b.z0) * mm, rings = [b.outer, ...b.holes].map(r => r.map(p => [p[0] * mm, p[1] * mm])); top = Math.max(top, z1); shells.push([...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true), ...ATModel.cap(rings, z0, false)]); } catch (e) {} });
  const body = k => (bodyOf.has(k) ? bodyOf.get(k).tris : []), kindAt = kd => fields.findIndex(f => f.kind === kd);
  const water = W >= 0 ? body(W) : [], green = body(kindAt('green')), woods = body(kindAt('wood'));
  for (const t of tris) for (const p of t) top = Math.max(top, p[2]);
  for (const t of woods) for (const p of t) top = Math.max(top, p[2]);
  // Trees on what is under them (the ground, a green area, the floor of a road recess), none in the water.
  const trees = []; let treesLeft = 0;
  if (printable.length) {
    const seek = (a, v) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };
    const surf = (x, y) => { const i = seek(xs, x), k = seek(ys, y), u = Math.min(1, Math.max(0, (x - xs[i]) / (xs[i + 1] - xs[i]))), v = Math.min(1, Math.max(0, (y - ys[k]) / (ys[k + 1] - ys[k]))), q = k * nx + i;
      const qn = (v < 0.5 ? k : k + 1) * nx + (u < 0.5 ? i : i + 1); let L = GR; for (let f = 0; f < F; f++) if (fields[f].ins[qn]) { L = f; break; }
      if (L === W) return null;
      return zg[q] * (1 - u) * (1 - v) + zg[q + 1] * u * (1 - v) + zg[q + nx] * (1 - u) * v + zg[q + nx + 1] * u * v + (L < F && fields[L].kind === 'road' ? -fields[L].d : 0); };
    const list = thinTrees(printable, TREE_MAX);
    treesLeft = M.trees.length - list.length;
    list.forEach(t => { const x = t.x * mm, y = t.y * mm, z0 = surf(x, y); if (z0 == null) { treesLeft++; return; } treeSolids(t, x, y, z0, mm).forEach(s => { trees.push(s); for (const tr of s) top = Math.max(top, tr[2][2]); }); });
  } else if (o.trees) treesLeft = M.trees.length;
  // The frame: a rim around the block, 1 mm over its highest edge, with its lettering.
  let frame = [], text = [], fw = 0, fs = 0, ft = 0, frameCut = false;
  if (o.frame) {
    const L = frameLayout(S, o), fr = printFrame(S, edgeTop + 1, zb, o, L);
    ({ fw, fs, ft } = L); frame = fr.frame; text = fr.text; frameCut = fr.cut; top = Math.max(top, fr.top);
  }
  return { ground: tris, buildings: shells, water, green, woods, trees, treesLeft, grooved, grooveNodes: deep.reduce((s, v) => s + v, 0), recessed: [...byDepth.values()].reduce((s, a) => s + a.length, 0), woodH: woods.length ? woodH : 0, frame, text, frameCut, letters: !!(o.frame && PFONT), size: [2 * S + 2 * fw, 2 * S + ft + fs, top - zb], scale: o.scale, mm };
}
function printStl(scale, o = printOpts()) {
  const pp = printParts(scale || o.scale, { ...o, stl: true }), one = a => (a.length ? [{ tris: a }] : []);
  return ATModel.stl({ parts: [{ tris: pp.ground }, ...one(pp.woods), ...pp.buildings.map(tris => ({ tris })), ...pp.trees.map(tris => ({ tris })), ...one(pp.frame), ...pp.text.map(tris => ({ tris }))], head: `a_tools Site Model, millimetres at 1:${Math.round(pp.scale)}, Z up` });
}
// The bodies of the .3mf, each one filament colour (also the colours of the print preview).
function printBodies(pp) {
  return [{ name: 'Ground', color: [205, 200, 188], shells: [pp.ground] }, { name: 'Buildings', color: [235, 232, 225], shells: pp.buildings },
    { name: 'Water', color: [110, 160, 190], shells: pp.water.length ? [pp.water] : [] }, { name: 'Green', color: [150, 172, 120], shells: pp.green.length ? [pp.green] : [] },
    { name: 'Woods', color: [104, 138, 88], shells: pp.woods.length ? [pp.woods] : [] }, { name: 'Trees', color: [92, 128, 78], shells: pp.trees },
    { name: 'Frame', color: [196, 170, 120], shells: pp.frame.length ? [pp.frame] : [] }, { name: 'Lettering', color: [40, 38, 34], shells: pp.text }];
}
function print3mf(scale, o = printOpts()) {
  const pp = printParts(scale || o.scale, o);
  return ATExport.write3mf(printBodies(pp), { title: `${M.site.name || 'Site'} 1:${Math.round(pp.scale)}` });
}
// The size of the print, under the settings (without building the meshes).
function printNote() {
  const el = $('printNote'); if (!el) return;
  $('xFrameOpts').hidden = !$('xFrame').checked;
  if ($('xFrame').checked && !PFONT && !pfontWait && !pfontFail) printFont().then(printNote, () => printNote());
  if (!M) { el.textContent = ''; return; }
  const o = printOpts(), mm = 1000 / o.scale, S = 2 * M.half * mm, FL = frameLayout(S / 2, o), top = Math.max(M.T.max - M.T.min, ...M.buildings.map(b => b.z1 - M.T.min)) * VX() * mm + 0.6 + o.base;
  const small = o.trees ? M.trees.filter(t => 2 * t.r * mm < TREE_MIN).length : 0;
  el.textContent = `${Math.round(S + (o.frame ? 2 * FL.fw : 0))} × ${Math.round(S + (o.frame ? FL.ft + FL.fs : 0))} × ${Math.round(top)} mm · 1:${Math.round(o.scale).toLocaleString('en-US')} · heights × ${VX()} · base ${o.base} mm` + (S > 256 ? ' · larger than most print beds' : '')
    + (!small ? '' : small === M.trees.length ? ' · the trees are too small to print at this scale and are left out' : ` · ${small.toLocaleString('en-US')} trees too small to print at this scale are left out`);
  const fn = $('frameNote');
  if (fn) fn.textContent = !o.frame ? '' : !PFONT ? (pfontWait ? 'The letters of the frame are loading.' : 'The letters of the frame could not be loaded, so the frame has no lettering. Turn the frame off and on again to try once more.')
    : FL.cut ? `Your text is longer than the frame holds at this size: about ${FL.fits} characters fit on two lines, and the words after them are left out.`
    : `At this size about ${FL.fits} characters fit on two lines${o.frameText ? `; your text has ${o.frameText.length}` : ''}.`;
}
// Print preview: the bodies of the .3mf in the 3D view in their filament colours, in place of the model.
function modelShow() { return { ground: true, base: true, buildings: $('sBuild').checked, trees: $('sTrees').checked, labels: $('sLabels').checked, sea: true, paths: $('sPaths').checked, frame: $('sGrid').checked }; }
function dropPrintPreview() { if (parts.print) { world.remove(parts.print); disposeGroup(parts.print); parts.print = null; } }
async function printPreview() {
  if (!M) return;
  if ($('xPreview').checked && $('xFrame').checked && !PFONT) await printFont().catch(() => {});
  const on = $('xPreview').checked;
  dropPrintPreview(); $('printPrevNote').hidden = !on;
  if (on && $('lExplode').checked) { $('lExplode').checked = false; explode(); }
  Object.entries(modelShow()).forEach(([k, v]) => { if (parts[k]) parts[k].visible = on ? false : v; });
  if (on) {
    // Letters cut into the frame are shown open, so the cut can be seen; the .3mf fills them with the lettering body.
    const o = printOpts(), pp = printParts(o.scale, o), gr = new THREE.Group(), cutIn = o.frame && o.letters === 'engraved', bodies = printBodies(pp).filter(b => b.shells.length && !(cutIn && b.name === 'Lettering'));
    bodies.forEach(b => {
      let n = 0; b.shells.forEach(s => { n += s.length; });
      const a = new Float32Array(n * 9); let q = 0;
      b.shells.forEach(s => s.forEach(t => t.forEach(p => { a[q++] = p[0]; a[q++] = p[1]; a[q++] = p[2]; })));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(`rgb(${b.color.join(',')})`), roughness: 1 })); m.castShadow = m.receiveShadow = true; gr.add(m);
    });
    // Millimetres back to the metres of the view: the print's ground meets the model's ground.
    gr.scale.setScalar(1 / pp.mm); gr.position.z = (M.T.min - M.zRef) * VX() - 0.6 / pp.mm;
    parts.print = gr; world.add(gr);
    const f = v => Math.round(v).toLocaleString('en-US'), names = bodies.map(b => b.name.toLowerCase());
    $('printPrevNote').textContent = `This is the .3mf as it will be written: ${f(pp.size[0])} × ${f(pp.size[1])} × ${f(pp.size[2])} mm at 1:${f(pp.scale)}, in ${bodies.length} bodies (${names.join(', ')}), with ${f(pp.buildings.length)} buildings`
      + `${pp.trees.length ? ` and ${f(M.trees.length - pp.treesLeft)} trees` : ''}.${pp.treesLeft && o.trees ? ` ${f(pp.treesLeft)} trees are left out because they are too small to print at this scale, stand in water, or are more than a print can hold.` : ''} The .stl has the same shape in one colour.${cutIn && pp.text.length ? ' The letters cut into the frame are shown open here; in the .3mf a dark lettering body fills them.' : ''}`;
  }
  requestRender();
}
let prevT = null; const prevLater = () => { if (!$('xPreview').checked) return; clearTimeout(prevT); prevT = setTimeout(printPreview, 150); };
$('xPreview').addEventListener('change', printPreview);
$('xFrame').addEventListener('change', () => { pfontFail = false; });   // turned on again: try the letters once more
const PRINT_IN = ['xStl', 'xBase', 'xFrame', 'xWaterIn', 'xHatch', 'xTree', 'xFrameText', 'xFrameScale', 'xFrameNorth', 'xLetters'];
PRINT_IN.forEach(id => $(id).addEventListener('change', prevLater));
PRINT_IN.forEach(id => $(id).addEventListener('change', printNote));
$('xFrameText').addEventListener('input', printNote);


function geoTiff(arr) {
  const T = M.T, n = T.n, Lc = ATUtm.local(M.site), nw = Lc.ll(-M.half - T.step / 2, M.half + T.step / 2);
  const dLng = T.step / ATUtm.mpd(M.site.lat)[0], dLat = T.step / ATUtm.mpd(M.site.lat)[1], data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = arr[(n - 1 - j) * n + i];
  return ATExport.geotiff(data, n, n, nw.lng, nw.lat, dLng, dLat);
}
// The map on the ground as values: node grids (row 0 south) or cell grids (row 0 north); classes as codes 1, 2, ...
function mapValues(kind) {
  const T = M.T, A = M.A;
  const node = { elev: M.Tx.z, slope: A.slope, aspect: A.aspect, wet: A.twi, tri: A.tri, tpi: A.tpi, curv: A.curv, flood: A.hand, basins: A.basin }[kind];
  if (node) return { node: true, data: node, unit: { elev: 'm above sea level', slope: 'degrees', aspect: 'degrees from north', flood: 'm above drainage', basins: 'catchment id' }[kind] || '' };
  if (kind === 'slr') { const r = slrClasses(); return r ? { node: true, data: r.cls, unit: 'scenario flooding the cell (1 = lowest rise)' } : null; }
  if (kind === 'hist' && M.hist) return { n: M.hist.size, data: M.hist.occ, unit: '% of months under water' };
  if (['ndvi', 'ndmi', 'ndwi', 'ndbi'].includes(kind) && M.s2) return { n: M.s2.n, data: M.s2[kind], unit: kind.toUpperCase() };
  if (kind === 'burn' && M.extra.burn && M.extra.burn.dnbr && !M.extra.burn.single) return { n: M.extra.burn.n, data: M.extra.burn.dnbr, unit: 'dNBR' };
  const gm = GRID_KINDS.includes(kind) ? gridMap(kind) : null; if (!gm || !gm.cls) return null;
  if (gm.val) return { n: gm.n, data: gm.val, unit: { sunh: 'hours of direct sun a day', irr: 'kWh/m² a day, clear sky', wind: 'wind speed / open-ground speed' }[kind] };
  const d = new Float32Array(gm.n * gm.n); for (let q = 0; q < d.length; q++) d[q] = gm.cls(q) + 1;
  return { n: gm.n, data: d, unit: 'class: ' + gm.labels.map((l, i) => `${i + 1} ${l}`).join(', ') };
}
// A cell grid (row 0 north) as a GeoTIFF in WGS 84.
function geoTiffCells(arr, n) {
  const Lc = ATUtm.local(M.site), nw = Lc.ll(-M.half, M.half), st = 2 * M.half / n;
  return ATExport.geotiff(Float32Array.from(arr, v => (isNaN(v) ? -9999 : v)), n, n, nw.lng, nw.lat, st / ATUtm.mpd(M.site.lat)[0], st / ATUtm.mpd(M.site.lat)[1]);
}
// Outlines of the flood bands, catchments and sea level rise, as polygons in local metres (cached per model).
function slrPolys(sel) {
  const key = 'slrp' + sel; if (M.cache[key]) return M.cache[key];
  return (M.cache[key] = M.sea ? slrLevels(sel).map(l => ({ ...l, polys: ATTerrain.plateRegions(M.T0, 0.5, Float32Array.from(ATTerrain.inundate(M.T0, M.sea, l.rise))) })) : []);
}
function analysisPolys() {
  if (M.cache.polys) return M.cache.polys;
  const T = M.T0, N = T.z.length, A = M.A, neg = new Float32Array(N);
  for (let k = 0; k < N; k++) neg[k] = M.sea && M.sea[k] ? -1e5 : -A.hand[k];
  const flood = [1, 2, 5].map(L => ({ level: L, polys: ATTerrain.plateRegions(T, -L, neg) }));
  const basins = A.basins.map(b => { const ind = new Float32Array(N); for (let k = 0; k < N; k++) ind[k] = A.basin[k] === b.id ? 1 : 0; return { ...b, polys: ATTerrain.plateRegions(T, 0.5, ind) }; });
  return (M.cache.polys = { flood, basins, slr: ['2050', '2100'].flatMap(slrPolys) });
}
// Land cover outlines (nine classes) and, once read, the change and burn outlines (cached per model).
function lcPolys() {
  if (!M.lc) return [];
  return M.cache.lcPolys || (M.cache.lcPolys = ATCover.vectorize(M.lc, { minArea: Math.max(150, SIZE * SIZE / 1e5) }));
}
function extraPolys(kind) {
  const r = M.extra[kind]; if (!r || !r.cls) return [];
  const key = 'xp' + kind; if (M.cache[key] && M.cache[key].r === r) return M.cache[key].p;
  const p = ATCover.regions(r, [1, 2, 3, 4, 5], { minArea: Math.max(200, SIZE * SIZE / 5e4) }).map(g => ({ ...g, name: MAPS[kind].labels[g.id - 1] }));
  M.cache[key] = { r, p }; return p;
}
function geoJson() { const g = geoFeatures(); return JSON.stringify({ type: 'FeatureCollection', name: base(), attribution: g.attribution, features: g.features }); }
function geoFeatures() {
  const Lc = ATUtm.local(M.site), ll = p => { const g = Lc.ll(p[0], p[1]); return [+g.lng.toFixed(7), +g.lat.toFixed(7)]; }, F = [], half = M.half;
  const ring = r => { const c = r.map(ll); c.push(c[0]); return c; };
  const ci = contourInterval() || M.interval;
  ATTerrain.contours(M.Tx, ci).forEach(l => F.push({ type: 'Feature', properties: { layer: 'contour', elevation: l.z, index: Math.abs(l.z / (ci * 5) - Math.round(l.z / (ci * 5))) < 1e-6 }, geometry: { type: 'LineString', coordinates: l.pts.map(ll) } }));
  M.lay.roads.forEach(r => clipLine(r.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: r.car ? 'road' : 'path', highway: r.kind, name: r.name, width: r.width, bridge: r.bridge, tunnel: r.tunnel }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  (M.lay.metro || []).forEach(r => clipLine(r.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: 'metro', line: r.line, name: r.name, ref: r.ref, level: r.layer }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  M.lay.waterways.forEach(w => clipLine(w.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: 'waterway', waterway: w.kind, name: w.name, width: w.width }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  [...M.lay.water, ...M.lay.sea].forEach(pg => F.push({ type: 'Feature', properties: { layer: 'water', name: pg.name || '' }, geometry: { type: 'Polygon', coordinates: [pg.outer, ...pg.holes].map(ring) } }));
  M.lay.cover.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'landcover', class: pg.cls }, geometry: { type: 'Polygon', coordinates: [pg.outer, ...pg.holes].map(ring) } }));
  M.buildings.forEach(b => F.push({ type: 'Feature', properties: { layer: b.bridge ? 'bridge' : b.spire ? 'tower' : b.wall ? 'wall' : 'building', height: +(b.z1 - b.z0).toFixed(1), base: +b.z0.toFixed(2), height_source: b.known ? (isOwn(b) ? 'your file' : 'osm') : b.est || 'default', ...(isOwn(b) ? { outline_source: 'your file' } : {}), ...(b.bridge || b.wall ? {} : { edited: !!b.edited }), ...(b.use ? { use: b.use, height_band: b.band } : {}), ...(b.bag ? { bag_id: b.bag.id, roof_type: b.bag.roof, roof_shape: !!b.lod2 } : {}), ...(b.roof ? { roof: b.roof.shape, roof_height: +b.roof.h.toFixed(1), roof_guessed: b.roof.guessed } : {}), name: (b.tags && b.tags.name) || b.landmark || '' }, geometry: { type: 'Polygon', coordinates: [b.outer, ...b.holes].map(ring) } }));
  M.trees.forEach(t => F.push({ type: 'Feature', properties: { layer: 'tree', kind: t.kind, height: +t.h.toFixed(1), crown: +(2 * t.r).toFixed(1), source: t.src, height_measured: !!t.measured }, geometry: { type: 'Point', coordinates: ll([t.x, t.y]) } }));
  M.A.streams.forEach(s => F.push({ type: 'Feature', properties: { layer: 'flowline', catchment_ha: +(s.area / 1e4).toFixed(1) }, geometry: { type: 'LineString', coordinates: s.pts.map(ll) } }));
  const AP = analysisPolys(), poly = pg => ({ type: 'Polygon', coordinates: [pg.outer, ...pg.holes].map(ring) });
  AP.flood.forEach(f => f.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'flood_zone', hand_max_m: f.level }, geometry: poly(pg) })));
  AP.basins.forEach(b => b.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'catchment', id: b.id, area_ha: +(b.area / 1e4).toFixed(2) }, geometry: poly(pg) })));
  AP.slr.forEach(l => l.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'sea_level_rise', year: l.year, scenario: l.name, rise_m: l.rise, source: 'IPCC AR6 WGI Table 9.9' }, geometry: poly(pg) })));
  if (M.parcel) M.parcel.rings.forEach(r => F.push({ type: 'Feature', properties: { layer: 'parcel', name: M.parcel.name, area_m2: r.closed ? Math.round(Math.abs(ATTerrain.signedArea(r))) : 0 }, geometry: r.closed ? { type: 'Polygon', coordinates: [ring(r)] } : { type: 'LineString', coordinates: r.map(ll) } }));
  (M.places || []).forEach(pl => F.push({ type: 'Feature', properties: { layer: 'place', name: pl.name, kind: pl.kind, source: pl.src, wikidata: pl.id || '', listed: !!pl.listed }, geometry: { type: 'Point', coordinates: ll([pl.x, pl.y]) } }));
  lcPolys().forEach(c => c.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'landcover_s2', class: c.key, name: c.name, code: c.id, area_ha: +(Math.abs(ATTerrain.signedArea(pg.outer)) / 1e4).toFixed(2), scene: M.lc.date }, geometry: poly(pg) })));
  extraPolys('change').forEach(c => c.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'change_since_2017', change: c.name, code: c.id, from: M.extra.change.from, to: M.extra.change.to }, geometry: poly(pg) })));
  extraPolys('burn').forEach(c => c.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'burn_scar', severity: c.name, code: c.id, before: M.extra.burn.from, after: M.extra.burn.to }, geometry: poly(pg) })));
  return { features: F, attribution: '© OpenStreetMap contributors (ODbL)' + (M.overture ? '; Overture Maps Foundation' : '') + '; elevation ' + M.T.src + (demCredit() ? ' from ' + demCredit() : '') + (M.bathy ? '; sea floor ' + M.bathy.credit : '') + (M.s2 ? '; ' + ATSentinel.credit : '') + (M.heritage.length ? '; Wikidata (CC0)' : '') + (M.chm ? '; tree heights ' + M.chm.credit : '') + (M.lod2 ? '; buildings and roofs ' + M.lod2.credit : '') + (M.parcel && PARCEL && PARCEL.credit ? '; ' + PARCEL.credit : '') + (imgCredit() ? '; imagery ' + imgCredit() : '') + (ownCredit() ? '; ' + ownCredit() : '') + (coverClause() ? '. ' + coverClause() : '') };
}
// Shapefiles (WGS 84) of every layer, zipped with a note on the sources.
async function shapeZip() {
  const g = geoFeatures(), files = ATGis.shapefiles(g.features, base() + '_');
  files.push({ name: 'README.txt', data: `a_tools Site Model, ${M.site.name || ''} ${M.site.lat.toFixed(6)}, ${M.site.lng.toFixed(6)}, ${SIZE} m square.\r\nOne shapefile per layer, WGS 84 (EPSG:4326), attributes in UTF-8.\r\nflood_zone: ground at most hand_max_m above the nearest stream, lake or sea (screening, not an official flood map).\r\nsea_level_rise: IPCC AR6 global mean sea level rise against 1995-2014, land connected to the sea.\r\nData: ${g.attribution}.\r\n` });
  return ATGis.zip(files);
}
// Google Earth: buildings extruded to their heights, roads, water, flow lines, the flood and catchment outlines and
// the plan as a ground overlay.
async function kmz() {
  const Lc = ATUtm.local(M.site), h = M.half, esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const LL = p => { const g = Lc.ll(p[0], p[1]); return g.lng.toFixed(7) + ',' + g.lat.toFixed(7); };
  const co = (r, alt = 0, close = true) => (close ? [...r, r[0]] : r).map(p => LL(p) + ',' + alt.toFixed(1)).join(' ');
  const ring = (r, alt) => `<LinearRing><coordinates>${co(r, alt)}</coordinates></LinearRing>`;
  const poly = (pg, alt, ext) => `<Polygon>${ext ? '<extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode>' : '<tessellate>1</tessellate>'}<outerBoundaryIs>${ring(pg.outer, alt)}</outerBoundaryIs>${pg.holes.map(r => `<innerBoundaryIs>${ring(r, alt)}</innerBoundaryIs>`).join('')}</Polygon>`;
  const line = pts => `<LineString><tessellate>1</tessellate><coordinates>${co(pts, 0, false)}</coordinates></LineString>`;
  const pm = (style, geom, name = '') => `<Placemark>${name ? `<name>${esc(name)}</name>` : ''}<styleUrl>#${style}</styleUrl>${geom}</Placemark>`;
  const folder = (name, body, open = 0) => body ? `<Folder><name>${esc(name)}</name><open>${open}</open>${body}</Folder>` : '';
  const style = (id, line, fill) => `<Style id="${id}"><LineStyle><color>${line[0]}</color><width>${line[1]}</width></LineStyle><PolyStyle>${fill ? `<color>${fill}</color>` : '<fill>0</fill>'}</PolyStyle></Style>`;
  const AP = analysisPolys(), half = M.half;
  const nw = Lc.ll(-h, h), se = Lc.ll(h, -h);
  const png = new Uint8Array(await (await new Promise(r => paint(2048, { trees: true, buildings: false }).toBlob(r, 'image/png'))).arrayBuffer());
  const doc = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(base())}</name><open>1</open>
<description>a_tools Site Model. ${esc(geoFeatures().attribution)}.</description>
${style('site', ['ff3d55c8', 2])}${style('bld', ['ff6b6b6b', 1], 'ffece8e0')}${style('road', ['ffffffff', 2])}${style('path', ['ffcfd8dc', 1])}${style('water', ['ffc2885a', 1], '99d6b07a')}${style('stream', ['ffc2885a', 2])}${style('flow', ['ffe0b070', 2])}${style('flood', ['ffa06a2f', 1], '66a06a2f')}${style('basin', ['ff5a7a4a', 2])}${style('slr', ['ff90662f', 1], '5590662f')}${lcRamp().map((c, i) => style('lc' + (i + 1), ['ff' + c.slice(5, 7) + c.slice(3, 5) + c.slice(1, 3), 1], '99' + c.slice(5, 7) + c.slice(3, 5) + c.slice(1, 3))).join('')}
<GroundOverlay><name>Plan (${esc($('mapOn').selectedOptions[0].text)})</name><Icon><href>files/plan.png</href></Icon><LatLonBox><north>${nw.lat.toFixed(7)}</north><south>${se.lat.toFixed(7)}</south><east>${se.lng.toFixed(7)}</east><west>${nw.lng.toFixed(7)}</west></LatLonBox></GroundOverlay>
${pm('site', `<LineString><tessellate>1</tessellate><coordinates>${co([[-h, -h], [h, -h], [h, h], [-h, h]])}</coordinates></LineString>`, `Site square ${SIZE} m`)}
${folder('Buildings', M.buildings.map(b => pm('bld', poly(b, b.z1 - b.z0, true), `${(b.tags && b.tags.name) || 'Building'} · ${Math.round(b.z1 - b.z0)} m`)).join(''))}
${folder('Roads', M.lay.roads.filter(r => !r.tunnel).flatMap(r => clipLine(r.pts, half).map(pts => pm(r.car ? 'road' : 'path', line(pts), r.name || r.kind))).join(''))}
${folder('Water', [...M.lay.sea, ...M.lay.water].map(pg => pm('water', poly({ outer: clipSquare(pg.outer, half), holes: pg.holes.map(r => clipSquare(r, half)).filter(r => r.length > 2) }, 0), pg.name || 'Water')).join('') + M.lay.waterways.filter(w => !w.tunnel).flatMap(w => clipLine(w.pts, half).map(pts => pm('stream', line(pts), w.name || w.kind))).join(''))}
${M.parcel ? folder('Parcel', M.parcel.rings.map(r => pm('site', `<LineString><tessellate>1</tessellate><coordinates>${co(r, 0, !!r.closed)}</coordinates></LineString>`, M.parcel.name)).join('')) : ''}
${folder('Places', (M.places || []).map(pl => `<Placemark><name>${esc(pl.name)}</name><description>${esc(pl.kind || '')}</description><Point><coordinates>${LL([pl.x, pl.y])},0</coordinates></Point></Placemark>`).join(''))}
${folder('Flow lines', M.A.streams.map(f => pm('flow', line(f.pts), Math.round(f.area / 1e4) + ' ha')).join(''))}
${folder('Flood: under 2 m above water', AP.flood.filter(f => f.level === 2).flatMap(f => f.polys.map(pg => pm('flood', poly(pg, 0)))).join(''))}
${folder('Catchments', AP.basins.flatMap(b => b.polys.map(pg => pm('basin', poly(pg, 0), `Catchment ${b.id} · ${ha(b.area)}`))).join(''))}
${folder('Land cover (Sentinel-2)', lcPolys().map(c => folder(c.name, c.polys.map(pg => pm('lc' + c.id, poly(pg, 0), c.name)).join(''))).join(''))}
${folder('Sea level rise 2100 (IPCC AR6)', AP.slr.filter(l => l.year === 2100).flatMap(l => l.polys.map(pg => pm('slr', poly(pg, 0), `${l.name} +${l.rise} m`))).join(''))}
</Document></kml>
`;
  return ATGis.zip([{ name: 'doc.kml', data: doc }, { name: 'files/plan.png', data: png }]);
}
function kml() {
  const Lc = ATUtm.local(M.site), h = M.half, c = [[-h, -h], [h, -h], [h, h], [-h, h], [-h, -h]].map(p => { const g = Lc.ll(p[0], p[1]); return `${g.lng.toFixed(7)},${g.lat.toFixed(7)},0`; }).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${base()}</name><Placemark><name>Site square ${SIZE} m</name><Style><LineStyle><color>ff3d55c8</color><width>2</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>${c}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark><Placemark><name>${(M.site.name || 'Site').replace(/[<&]/g, '')}</name><Point><coordinates>${M.site.lng},${M.site.lat},0</coordinates></Point></Placemark></Document></kml>\n`;
}

// ---------- Plan drawing to scale ----------
// The page: ISO paper and orientation, laid out by ATSheet (frame, title block and the drawing area).
const SCALES = [200, 500, 1000, 2000, 5000, 10000, 20000, 50000];   // 1, 2, 5 in every decade
const paperWH = () => ATSheet.size($('pPaper').value, $('pOrient').value);
function scaleOptions(keepLaser = false) {
  const [pw, ph] = paperWH(), A = ATSheet.area(pw, ph, { legend: true }), room = Math.min(A.w, A.h);
  const fit = SCALES.filter(s => SIZE * 1000 / s <= room), cur = +$('pScale').value;
  $('pScale').innerHTML = fit.map(s => `<option value="${s}">1:${s}</option>`).join('');
  $('pScale').value = fit.includes(cur) ? cur : fit[0];
  // Laser: scales that give a 80–1000 mm model; by default the largest model that fits the sheet in one piece.
  const lf = [500, 1000, 2000, 2500, 5000, 10000, 20000, 25000], lc = +$('lScale').value || 0, [W, H] = sheetWH('lSheet');
  const ok = lf.filter(s => SIZE * 1000 / s <= 1000 && SIZE * 1000 / s >= 80);
  $('lScale').innerHTML = ok.map(s => `<option value="${s}">1:${s} · ${Math.round(SIZE * 1000 / s)} mm</option>`).join('');
  const fitSheet = ok.find(s => SIZE * 1000 / s <= Math.min(W, H) - 10) || ok[ok.length - 1];
  $('lScale').value = keepLaser && ok.includes(lc) ? lc : fitSheet;
  if (document.querySelector('.dl[data-tab="laser"]').hidden) laserUi(); else laserInfo();   // the plates take seconds on a dense site: they wait for their tab
}
$('pPaper').addEventListener('change', () => scaleOptions(true));
$('pOrient').addEventListener('change', () => scaleOptions(true));
scaleOptions();
function planSvg() {
  const [pw, ph] = paperWH(), scale = +$('pScale').value, mm = 1000 / scale, side = SIZE * mm, half = M.half, st = segVal('style') === 'sat' ? STYLE.atlas : sty();
  const PA = ATSheet.area(pw, ph, { legend: true }), ox = +(PA.x + (PA.w - side) / 2).toFixed(2), oy = +(PA.y + (PA.h - side) / 2).toFixed(2), X = x => (ox + (x + half) * mm).toFixed(2), Y = y => (oy + (half - y) * mm).toFixed(2);
  const d = r => r.map((p, i) => (i ? 'L' : 'M') + X(p[0]) + ',' + Y(p[1])).join('');
  const dp = pg => [pg.outer, ...(pg.holes || [])].map(r => d(r) + 'Z').join('');
  const layerG = (id, body, attrs = '') => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" ${attrs}>${body}</g>\n`;
  const L = M.lay, ci = contourInterval() || M.interval, lines = ATTerrain.contours(M.Tx, ci);
  const isIdx = z => Math.abs(z / (ci * 5) - Math.round(z / (ci * 5))) < 1e-6;
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${pw}mm" height="${ph}mm" viewBox="0 0 ${pw} ${ph}" data-area="${ox} ${oy} ${side.toFixed(2)} ${side.toFixed(2)}" font-family="Inter, Arial, sans-serif">\n`;
  s += `<defs><clipPath id="sq"><rect x="${ox}" y="${oy}" width="${side}" height="${side}"/></clipPath></defs>\n`;
  s += layerG('Sheet', titleBlock(pw, ph, scale, ci, st));
  s += `<g clip-path="url(#sq)">\n`;
  s += layerG('Ground', `<rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="${st.ground}"/>`);
  const kind = $('mapOn').value;
  if (kind && kind !== 'hist' && kind !== 'lc') {
    const img = mapImage(kind); if (img) s += layerG('Analysis map', `<image x="${ox}" y="${oy}" width="${side}" height="${side}" preserveAspectRatio="none" href="${img}"/>`);
  }
  if (M.lc) { const lr = lcRamp(); s += layerG('Land cover (Sentinel-2)', lcPolys().map(c => `<g id="lc-${c.key}" inkscape:label="${c.name}">${c.polys.map(pg => `<path d="${dp(pg)}" fill="${lr[c.id - 1]}" fill-rule="evenodd"/>`).join('')}</g>`).join(''), kind === 'lc' ? '' : 'style="display:none"'); }
  if (UNDER) { const u = UNDER, w = +$('undW').value * mm, h = w * u.h / u.w, cx = +X(+$('undX').value), cy = +Y(+$('undY').value); s += layerG('Underlay', `<image x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none" transform="rotate(${-(+$('undR').value)} ${cx.toFixed(2)} ${cy.toFixed(2)})" opacity="${$('undOp').value}" href="${u.canvas.toDataURL('image/jpeg', 0.85)}"/>`); }
  s += layerG('Land cover', ATLand.paintOrder(L.cover).map(p => `<path d="${dp(p)}" fill="${st.cover[p.cls]}" fill-rule="evenodd"/>`).join(''), kind ? 'opacity="0.55"' : '');
  s += layerG('Water', [...L.sea, ...L.water].map(p => `<path d="${dp(p)}" fill="${st.water}" fill-rule="evenodd"/>`).join('') +
    L.waterways.filter(w => !w.tunnel).map(w => `<path d="${d(w.pts)}" fill="none" stroke="${st.water}" stroke-width="${Math.max(0.25, w.width * mm).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join(''));
  s += layerG('Contours', lines.map(l => `<path d="${d(l.pts)}${l.closed ? 'Z' : ''}" fill="none" stroke="#6b6355" stroke-opacity="${isIdx(l.z) ? 0.8 : 0.45}" stroke-width="${isIdx(l.z) ? 0.25 : 0.1}"/>`).join(''));
  const rs = L.roads.filter(r => !r.tunnel && !r.area).sort((a, b) => a.width - b.width);
  s += layerG('Roads', rs.filter(r => r.car).map(r => `<path d="${d(r.pts)}" fill="none" stroke="#8d877b" stroke-width="${(r.width * mm + 0.3).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('') +
    rs.filter(r => r.car).map(r => `<path d="${d(r.pts)}" fill="none" stroke="#ffffff" stroke-width="${Math.max(0.15, r.width * mm).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('') +
    rs.filter(r => !r.car).map(r => `<path d="${d(r.pts)}" fill="none" stroke="#8d877b" stroke-width="0.18" stroke-dasharray="0.8 0.5"/>`).join('') +
    L.rails.filter(r => !r.tunnel).map(r => `<path d="${d(r.pts)}" fill="none" stroke="#1b1b19" stroke-width="0.3" stroke-dasharray="2 1"/>`).join(''));
  if (['flood', 'basins', 'slr'].includes(kind)) {
    const AP = analysisPolys(), pgs = kind === 'flood' ? AP.flood.filter(f => f.level === 2).flatMap(f => f.polys) : kind === 'basins' ? AP.basins.flatMap(b => b.polys) : slrPolys($('slrSel').value).flatMap(l => l.polys);
    s += layerG('Analysis outlines', pgs.map(pg => `<path d="${dp(pg)}" fill="none" stroke="#2f6690" stroke-width="0.25"/>`).join(''));
  }
  if ($('sMetro').checked && L.metro) s += layerG('Metro (underground)', L.metro.map(r => `<path d="${d(r.pts)}" fill="none" stroke="#b4552d" stroke-width="0.35" stroke-dasharray="3 1.5"/>`).join(''));
  if ($('sFlow').checked) s += layerG('Flow lines', M.A.streams.map(f => `<path d="${d(f.pts)}" fill="none" stroke="#5f8fb5" stroke-width="${Math.max(0.15, Math.log10(f.area / 1e4 + 1) * 0.35).toFixed(2)}" stroke-linecap="round"/>`).join(''));
  s += layerG('Trees', M.trees.filter(t => t.kind !== 'shrub' || t.r * mm > 0.3).map(t => `<circle cx="${X(t.x)}" cy="${Y(t.y)}" r="${Math.max(0.2, t.r * mm).toFixed(2)}"/>`).join(''), `fill="#7d9468" fill-opacity="0.35" stroke="#5d7350" stroke-width="0.06"`);
  s += layerG('Buildings', M.buildings.map(b => `<path d="${dp(b)}" fill-rule="evenodd"/>`).join(''), `fill="#2b2a27"`);
  const eb = M.buildings.filter(b => b.edited);   // heights set by hand, written on the roofs
  if (eb.length) s += layerG('Heights edited by hand', eb.map(b => { const c = ATTerrain.interiorPoint(b.outer) || b.outer[0]; return `<text x="${X(c[0])}" y="${(+Y(c[1]) + 0.8).toFixed(2)}">${fmtH(b.z1 - b.z0)} m</text>`; }).join(''), `font-size="2.2" font-weight="600" fill="#c8553d" text-anchor="middle" stroke="#ffffff" stroke-width="0.5" paint-order="stroke"`);
  // Contour labels on index contours, upright, with a white halo.
  const labels = [];
  lines.filter(l => isIdx(l.z) && l.pts.length > 8).forEach(l => {
    let len = 0; for (let i = 1; i < l.pts.length; i++) len += Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]);
    if (len * mm < 40) return;
    const every = 140 / mm; let acc = 0, next = every / 2;
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], sl = Math.hypot(b[0] - a[0], b[1] - a[1]); acc += sl;
      if (acc >= next) { next += every; let ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) / rad; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; labels.push(`<text x="${X(b[0])}" y="${Y(b[1])}" transform="rotate(${ang.toFixed(1)} ${X(b[0])} ${Y(b[1])})" dy="0.7">${Math.round(l.z)}</text>`); }
    }
  });
  if (M.parcel) s += layerG('Parcel', M.parcel.rings.map(r => `<path d="${d(r)}${r.closed ? 'Z' : ''}"/>`).join(''), `fill="none" stroke="#c8553d" stroke-width="0.5" stroke-dasharray="2.5 1.2"`);
  s += layerG('Labels', planNames(X, Y, ox, oy, side), `font-family="Inter, Arial, sans-serif" stroke-linejoin="round" stroke-linecap="round"`);
  s += layerG('Contour labels', labels.join(''), `font-size="2" fill="#6b6355" text-anchor="middle" stroke="#ffffff" stroke-width="0.6" paint-order="stroke"`);
  s += '</g>\n';
  // Frame, ticks every grid step with local metres.
  const gs = [50, 100, 200, 250, 500, 1000].find(v => SIZE / v <= 10), tk = [];
  for (let v = 0; v <= SIZE + 1e-6; v += gs) {
    const p = ox + v * mm, q = oy + side - v * mm;
    tk.push(`<path d="M${p.toFixed(2)},${oy + side} v2 M${p.toFixed(2)},${oy} v-2 M${ox},${q.toFixed(2)} h-2 M${ox + side},${q.toFixed(2)} h2"/>`);
    tk.push(`<text x="${p.toFixed(2)}" y="${oy + side + 5}" text-anchor="middle" stroke="none">${v}</text>`);
  }
  s += layerG('Frame', `<rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="none" stroke-width="0.35"/>` + tk.join(''), `stroke="#1b1b19" stroke-width="0.18" fill="#1b1b19" font-size="2.2"`);
  return s + '</svg>\n';
}
// Names on the plan in vector: dots, leaders and text with a white halo (0.22 mm a screen pixel), the same layout.
function planNames(X, Y, ox, oy, side) {
  const s = 0.22, esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const items = (M.places || []).filter(p => Math.abs(p.x) <= M.half && Math.abs(p.y) <= M.half).map(p => ({ p: { ...p, _side: null }, sx: +X(p.x), sy: +Y(p.y) }));
  return layoutNames(items, { W: side, H: side, x0: ox, y0: oy, s, most: 40 }).map(n => {
    const st = NAME[n.t], f = v => v.toFixed(2), ux = Math.sign(n.ex - n.ax), uy = Math.sign(n.ey - n.ay), r = st.r * s, a = st.a, lead = `M${f(n.ax + ux * r * 0.7)},${f(n.ay + uy * r * 0.7)}L${f(n.ex)},${f(n.ey)}`;
    return `<g inkscape:label="${esc(n.text)}"><path d="${lead}" fill="none" stroke="#ffffff" stroke-width="${f(3 * s)}"/><path d="${lead}" fill="none" stroke="#1b1b19" stroke-opacity="${(0.55 * a).toFixed(2)}" stroke-width="${f(s)}"/>` +
      `<circle cx="${f(n.ax)}" cy="${f(n.ay)}" r="${f(r + 1.2 * s)}" fill="#ffffff"/><circle cx="${f(n.ax)}" cy="${f(n.ay)}" r="${f(r)}" fill="#1b1b19" fill-opacity="${a}"/>` +
      `<text x="${f(n.tx)}" y="${f(n.ey + st.fs * s * 0.35)}" text-anchor="${n.anchor}" font-size="${f(st.fs * s)}" font-weight="${st.w}" fill="#1b1b19" fill-opacity="${a}" stroke="#ffffff" stroke-width="${f(3.2 * s)}" paint-order="stroke">${esc(n.text)}</text></g>`;
  }).join('');
}
// The a_tools sheet around the plan: title, site, legend (with the sun paths and the wind rose), notes and sources.
function titleBlock(pw, ph, scale, ci, st) {
  const half = M.half, Lc = ATUtm.local(M.site), z = ATUtm.toUtm(M.site.lat, M.site.lng), sw = Lc.ll(-half, -half), ne = Lc.ll(half, half);
  const rows = [['Buildings', '#2b2a27'], ['Trees (mapped or placed by rule)', '#b8c4ad'], ['Water', st.water], ['Woods', st.cover.wood], ['Parks and grass', st.cover.park], ['Fields', st.cover.farmland]];
  let lg = rows.map(([t, c], i) => `<rect x="0" y="${i * 5.4}" width="6" height="3.8" fill="${c}" stroke="#8d877b" stroke-width="0.1"/><text x="9" y="${i * 5.4 + 3}" font-size="2.7">${t}</text>`).join('');
  let lh = rows.length * 5.4 + 3;
  lg += `<g transform="translate(0 ${lh})"><g transform="scale(${36 / 300})">${ATSun.pathSvg(M.site.lat, M.site.lng, { year: new Date().getFullYear(), tz: sunTz() }).replace(/<rect[^>]*\/>/, '')}</g><text y="40" font-size="2.3" fill="#4a4945">Sun paths: 21 Jun, equinox, 21 Dec</text>`;
  const rs = $('rose').querySelector('svg'); if (rs) lg += `<g transform="translate(42 0) scale(${36 / 132})">${rs.innerHTML}</g><text x="42" y="40" font-size="2.3" fill="#4a4945">Wind ${M.wind ? M.wind.year : ''}, ${seasonText(true)}</text>`;
  lg += '</g>'; lh += 43;
  const src = [`Elevation: ${M.T.src}${demCredit() ? ', ' + demCredit() : ''}`, '© OpenStreetMap contributors (ODbL)', M.overture && M.from.overtureBuildings ? `Overture Maps ${M.overture.slice(0, 10)} (buildings incl. Microsoft ML footprints)` : '', M.lod2 ? `Buildings and roofs: ${M.lod2.credit}` : '', M.parcel && PARCEL && PARCEL.credit ? PARCEL.credit : '', `Heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} R2023A (EC JRC)`, M.s2 ? 'Vegetation: Copernicus Sentinel-2' : '', ownCredit(), coverClause()].filter(Boolean).join('; ');
  const f = ATSheet.frame({ w: pw, h: ph, kicker: 'Terrain model · site plan', title: M.site.name || 'Site', subtitle: `${SIZE >= 1000 ? SIZE / 1000 + ' km' : SIZE + ' m'} square. Contours every ${ci} m, every fifth labelled (m above sea level).`,
    site: M.site.name || 'Site', coords: ATSheet.coords(M.site.lat, M.site.lng), scale, scaleBar: { scale }, legend: lg, legendW: 80, legendH: lh, paper: '#ffffff',
    notes: [`UTM ${z.zone}${z.south ? 'S' : 'N'} ${Math.round(z.e)} E ${Math.round(z.n)} N at the centre.`, `Extent ${sw.lat.toFixed(5)}–${ne.lat.toFixed(5)} N, ${sw.lng.toFixed(5)}–${ne.lng.toFixed(5)} E.`, 'Ticks on the frame: local metres from the south-west corner.'],
    sources: src + '. Made with a_tools.' });
  return f.svg.replace(/^<svg[^>]*>/, '');
}

// The analysis map alone as a PNG data URL (north-up, the square).
function mapImage(kind) {
  const c = document.createElement('canvas'), T = M.T, n = T.n; c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n), hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  if (GRID_KINDS.includes(kind)) { const gm = gridMap(kind); if (!gm || !gm.cls) return null; c.width = c.height = gm.n; const im2 = g.createImageData(gm.n, gm.n); for (let q = 0; q < gm.n * gm.n; q++) { const k = gm.cls(q); if (k < 0 || !gm.ramp[k]) continue; const [r, gg, b] = hex(gm.ramp[k]); im2.data.set([r, gg, b, 255], 4 * q); } g.putImageData(im2, 0, 0); return c.toDataURL('image/png'); }
  const mc = mapColor(kind); if (!mc) return null;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const col = mc((n - 1 - j) * n + i); if (!col) continue; const [r, gg, b] = hex(col); im.data.set([r, gg, b, 255], 4 * (j * n + i)); }
  g.putImageData(im, 0, 0); return c.toDataURL('image/png');
}
function printPlan() { ATSheet.print(planSvg().replace(/^<\?xml[^>]*>\s*/, ''), paperWH()); }

// ---------- Laser plates ----------
// Three kinds of sheets, each in its own material: the ground plates, the base plate (when it is another material) and
// the buildings (laser-cut layers, wood blocks or none; 3D printed ones go to an .stl).
// Plates and blocks are drawn in these tones in the exploded preview; no material is chosen, only thicknesses.
const TONE = { plates: ['#d8c29b', '#e6d4b2'], base: ['#c49f73'], blocks: ['#fbfaf7'], wood: ['#c9a676'] };
var hollowT = null;   // the plan of a hollowed plate waits until the settings stop changing (var: laserInfo may run before this line)
// A sheet select: 'W×H' in mm or 'custom' with its two fields (id + W, id + H).
function sheetWH(id) {
  const v = $(id).value;
  if (v === 'custom') return [Math.max(50, +$(id + 'W').value || 900), Math.max(50, +$(id + 'H').value || 500)];
  return /^\d+x\d+$/.test(v) ? v.split('x').map(Number) : [1000, 700];
}
function laserParams() {
  const scale = +$('lScale').value || 2000, t = +$('lThick').value || 2, vx = +$('lVx').value || 1, [W, H] = sheetWH('lSheet');
  const stepM = t / 1000 * scale / vx;
  return { scale, t, vx, W, H, stepM, mm: 1000 / scale, hollow: $('lHollow').checked, nest: $('lNest').checked,
    make: $('lMake').value, bt: +$('lBThick').value || 2, bSheet: sheetWH('lBSheet'),
    base: $('lBase').checked ? { t: +$('lBaseThick').value || 3, sheet: sheetWH('lBaseSheet') } : null };
}
// The ground the plates follow: where the model has a sea floor, the plates take the flat sea surface (0 m) unless the
// sea floor is asked for (and the sea is kept). Cached on the model.
function hasSea() { return !!M && (M.hasSea ?? (M.hasSea = !!(M.sea && M.sea.some(v => v)))); }
function seaMode() { return !hasSea() ? 'none' : !$('lSeaOn').checked ? 'off' : M.bathy && $('lSea').value === 'floor' ? 'floor' : 'surface'; }
function hasLakes() { return !!M && (M.lay.water.length > 0 || M.lay.waterways.some(w => !w.tunnel)); }
function laserT() {
  if (!M.bathy || seaMode() === 'floor') return M.T;
  if (!M.laserT) { const T = { ...M.T, z: Float32Array.from(M.T.z, (v, k) => (M.sea && M.sea[k] && v < 0 ? 0 : v)) }; ATTerrain.stats(T); M.laserT = T; }
  return M.laserT;
}
function laserInfo() {
  laserUi();
  if (!M) { $('lInfo').textContent = 'Build a model to see the plates.'; return; }
  const p = laserParams(), LT = laserT(), base = Math.floor(LT.min / p.stepM) * p.stepM, nPl = Math.floor((LT.max - base) / p.stepM) + 1;
  let s = `${nPl} plates of ${p.t} mm, one every ${p.stepM < 1 ? p.stepM.toFixed(2) : p.stepM.toFixed(1)} m of height. Model ${Math.round(SIZE * p.mm)} × ${Math.round(SIZE * p.mm)} mm, ${Math.round(nPl * p.t + (p.base ? p.base.t - p.t : 0))} mm tall.` + (nPl > 150 ? ' Too many plates: choose a thicker sheet, a smaller scale or more height exaggeration.' : '');
  // A plate that reaches all four edges is as large as the model: say when two of them cannot share a sheet.
  const S = SIZE * p.mm, two = (a, b) => 2 * S + 12 <= a && S + 8 <= b, one = (a, b) => S + 8 <= a && S + 8 <= b;
  if (one(Math.max(p.W, p.H), Math.min(p.W, p.H)) && !two(p.W, p.H) && !two(p.H, p.W)) s += ` A plate that reaches all four edges of the ${Math.round(S)} mm square needs a sheet of its own, because two of them do not fit side by side on ${p.W} × ${p.H} mm; narrower plates and small pieces fill the rest.`;
  if (p.make !== 'off') {
    const bl = laserBlocks(), pr = bl.filter(x => x.print).length, lz = bl.filter(x => !x.print);
    s += ` Buildings: ${bl.length}` + (p.make === 'wood' ? ` wood blocks, one footprint each.` : p.make === 'print' ? ' to 3D print.' :
      `, ${lz.reduce((a, x) => a + x.layers, 0)} pieces of ${p.bt} mm` + (pr ? `, ${pr} to 3D print.` : '.'));
    const thin = lz.filter(x => ATLaser.slim(x.ring, GAP_MM / p.mm)).length;
    if (thin && lz.length) s += ` ${thin === 1 ? 'One building is' : `${thin} buildings are`} narrower than ${GAP_MM} mm at this scale, so ${thin === 1 ? 'its' : 'their'} pieces may burn; a larger scale or 3D printing helps.`;
  }
  if ($('lRoad').value === 'lower' && laserStreets(false).some(r => r.width * p.mm < GAP_MM)) s += ` Streets narrower than ${GAP_MM} mm at this scale are scored and not cut.`;
  $('lInfo').textContent = s;
  clearTimeout(hollowT); hollowT = setTimeout(hollowView, 250);
}
// How a plate is hollowed: a plan of the plate that loses the most to the hollow, the board that stays in the plates'
// tone and the opening white, drawn while Hollow is on (the settings change it, so it follows them).
function hollowView() {
  const box = $('lHollowView');
  if (!M || !$('lHollow').checked) { box.innerHTML = ''; return; }
  let G; try { G = platesGeo(laserParams()); } catch (e) { box.textContent = ''; return; }
  const area = rg => rg.reduce((a, g) => a + Math.abs(ATTerrain.signedArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(ATTerrain.signedArea(h)), 0), 0);
  let k = -1, lost = 0;
  G.regions.forEach((rg, i) => { if (!i) return; const d = area(G.stacked[i]) - area(rg); if (d > lost) { lost = d; k = i; } });
  if (k < 0) { box.textContent = 'No plate is wide enough to be hollowed with this rim.'; return; }
  const h = M.half, ring = r => 'M' + r.map(([x, y]) => `${(x + h).toFixed(1)},${(h - y).toFixed(1)}`).join('L') + 'Z';
  const d = G.regions[k].map(g => ring(g.outer) + g.holes.map(ring).join('')).join(''), ds = G.stacked[k].map(g => ring(g.outer) + g.holes.map(ring).join('')).join('');
  box.innerHTML = `<svg viewBox="0 0 ${2 * h} ${2 * h}" width="220" height="220" role="img" aria-label="Plan of plate ${k} hollowed" style="display:block;margin:6px 0;background:#fff;border:1px solid #ddd">` +
    `<path d="${ds}" fill="none" stroke="#b8a27a" stroke-width="${(h / 220).toFixed(2)}" stroke-dasharray="${(h / 60).toFixed(1)}" fill-rule="evenodd"/><path d="${d}" fill="${TONE.plates[0]}" stroke="#8a7350" stroke-width="${(h / 300).toFixed(2)}" fill-rule="evenodd"/></svg>` +
    `Plate ${k} (its number on the sheets) loses the most: the tan board stays, and the white inside the dashed outline is cut away.`;
}
// The fields that the choices call for.
function laserUi() {
  const sh = id => { const b = $(id + 'WH'); if (b) b.hidden = $(id).value !== 'custom'; };
  ['lSheet', 'lBSheet', 'lBaseSheet'].forEach(sh);
  const mk = $('lMake').value;
  $('lBaseBox').hidden = !$('lBase').checked;
  // The sea: shown whenever the model has sea; the sea floor only where it was loaded. The hatch: with a flat
  // sea surface, lakes or rivers.
  $('lSeaBox').hidden = !hasSea(); $('lSeaMore').hidden = !$('lSeaOn').checked; $('lRimBox').hidden = !$('lHollow').checked;
  const fl = $('lSea').querySelector('[value="floor"]'); fl.disabled = !(M && M.bathy); if (fl.disabled && $('lSea').value === 'floor') $('lSea').value = 'surface';
  $('lHatchBox').hidden = !(seaMode() === 'surface' || hasLakes());
  $('lBThickBox').hidden = mk === 'wood' || mk === 'print' || mk === 'off';
  $('lBSheetBox').hidden = mk === 'print' || mk === 'off';
  $('lPickBox').hidden = mk !== 'mixed'; if (mk !== 'mixed' && picking) pickMode(false);
  document.querySelector('[data-x="bstl"]').hidden = !(mk === 'print' || mk === 'mixed');
  pickCount();
}
['lScale', 'lThick', 'lVx', 'lMake', 'lBThick', 'lBSheet', 'lBSheetW', 'lBSheetH', 'lBase', 'lBaseThick', 'lBaseSheet', 'lBaseSheetW', 'lBaseSheetH', 'lHollow', 'lRim', 'lRoad', 'lBld', 'lSea', 'lSeaOn', 'lHatch', 'lNest', 'lBTurn'].forEach(id => $(id).addEventListener('change', laserInfo));
$('lSheet').addEventListener('change', () => scaleOptions());
['lSheetW', 'lSheetH'].forEach(id => $(id).addEventListener('change', () => scaleOptions(true)));
// Douglas–Peucker for closed rings.
function simplify(r, tol) {
  if (r.length < 8) return r;
  const keep = new Uint8Array(r.length); keep[0] = keep[r.length - 1] = 1;
  const st = [[0, r.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = r[a], [bx, by] = r[b], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((r[i][0] - ax) * dy - (r[i][1] - ay) * dx) / l; if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  const out = r.filter((_, i) => keep[i]); return out.length >= 3 ? out : r;
}
const GAP_MM = 3;        // no two cut lines of a plate come closer than this: the laser burns a thinner strip
const HATCH_MM = 3;      // spacing of the water hatch on the model
const HATCH_MIN = 1;     // a hatch line shorter than this is left out
// The rim of a hollow plate carries the plates above it, so it is sized like a printed wall: from the plate's size, and
// from its thickness (a thin board bends more). Wide openings keep ribs. Millimetres on the model.
const HOLLOW = {
  slim: { rim: S => 12, ribs: null },
  standard: { rim: (S, t) => Math.max(12, 0.04 * S, 6 * t), ribs: (S, t, rim) => ({ pitch: Math.max(60, 0.16 * S), width: Math.max(6, 0.5 * rim) }) },
  broad: { rim: (S, t) => Math.max(18, 0.06 * S, 8 * t), ribs: (S, t, rim) => ({ pitch: Math.max(40, 0.1 * S), width: Math.max(8, 0.6 * rim) }) },
};
const hollowShape = p => { const h = HOLLOW[$('lRim').value] || HOLLOW.standard, S = 2 * M.half * p.mm, rim = h.rim(S, p.t), ribs = h.ribs && h.ribs(S, p.t, rim); return { rim, ribs, mm: p.mm }; };
// The plate regions in metres (cached on the model): contours that go around the buildings and keep 3 mm from each other
// (ATLaser.seatPlates), streets cut one plate down, hollows under the next plate.
// stacked: before the hollows (for the preview); seat: the plate each building stands on; open: the openings cut for the
// buildings on each plate.
function platesGeo(p) {
  const T = laserT(), half = M.half, base = Math.floor(T.min / p.stepM) * p.stepM, nPl = Math.floor((T.max - base) / p.stepM) + 1;
  if (nPl > 150) throw Object.assign(new Error('plates'), { why: `That would be ${nPl} plates. Choose a thicker sheet, a smaller scale or more height exaggeration.` });
  const rMode = $('lRoad').value, bMode = $('lBld').value, sm = seaMode(), key = [p.stepM, p.mm, rMode, p.hollow, bMode, T === M.T, $('lRim').value, sm].join();
  if (M.plates && M.plates.key === key) return M.plates;
  const thin = rg => rg.map(g => ({ outer: simplify(g.outer, 0.08 / p.mm), holes: g.holes.map(h => simplify(h, 0.08 / p.mm)) }));
  const regions = [];
  for (let k = 0; k < nPl; k++) regions.push(k === 0 ? [{ outer: [[-half, -half], [half, -half], [half, half], [-half, half]], holes: [] }] : thin(ATTerrain.plateRegions(T, base + k * p.stepM)));
  // The sea left out: every plate, the base too, ends at the shore. Kept flat: its outline, for the hatch.
  if (sm === 'off') { const land = thin(ATTerrain.plateRegions(T, 0.5, Float32Array.from(M.sea, v => (v ? 0 : 1)))); for (let k = 0; k < nPl; k++) regions[k] = ATLaser.intersect(regions[k], land); }
  const sea = sm === 'surface' ? ATTerrain.plateRegions(T, 0.5, Float32Array.from(M.sea, v => (v ? 1 : 0))) : [];
  // The plates are worked out with 3 % more than the 3 mm, so nothing falls short of it in the files.
  // Streets: roads holds every bed at least 0.6 mm wide; those at least 3 mm wide are cut down a plate.
  const gap = GAP_MM * 1.03 / p.mm;
  const bed = min => ATLaser.strips(laserStreets(true).filter(r => r.width * p.mm >= min - 1e-6).flatMap(r => clipLine(r.pts, half).map(pts => ({ pts, hw: Math.max(r.width, min < GAP_MM ? 0 : gap * 1.01) / 2 }))));
  let note = '', roads = [], cut = [];
  if (rMode === 'lower') try { roads = bed(0.6); cut = bed(GAP_MM); } catch (e) { console.warn(e); roads = []; cut = []; note = 'The streets could not be cut down a plate here, so they are scored.'; }
  // A part that starts above the ground stands on another part of its building, so the contours take no notice of it.
  const list = bMode === 'off' ? [] : rawBlocks(p).filter(x => !x.high);
  const Z = ATLaser.seatPlates({ plates: regions, blocks: list.map(x => ({ ring: x.ring, k: plateOf(x.z0, base, p.stepM, nPl) })), roads: cut, gap, half, holes: bMode === 'hole' });
  const seat = new Map(list.map((x, i) => [x.b, Z.seat[i]])), open = Z.open.map(l => l.map(g => ({ ...g, of: g.of.map(i => list[i].b) })));
  let final = Z.board;
  if (p.hollow) {
    const hs = hollowShape(p), rim = hs.rim / p.mm, ribs = hs.ribs && { pitch: hs.ribs.pitch / p.mm, width: hs.ribs.width / p.mm };
    // Blocks in building openings stand on the plate below: keep it whole under them.
    try { final = ATLaser.hollow(Z.board, rim, open.map(l => l.map(g => g.outer)), ribs, gap); } catch (e) { console.warn(e); }
  }
  return (M.plates = { key, base, nPl, regions: final, stacked: Z.board, note, sea, roads, seat, open, front: Z.front, scored: Z.scored.length });
}
// The water in sight on the top of each plate (metres, kept with the plates): the flat sea, lakes and rivers, without the
// street beds and the buildings drawn on the plates. A stream narrower than the hatch's spacing is left out: it would be
// a row of dots, or nothing at all where it runs along the lines. Where the sea floor is cut or the sea is left out, lakes and rivers only.
function plateWater(G, p) {
  if (G.water) return G.water;
  const half = M.half, W = [...G.sea, ...M.lay.water.map(g => ({ outer: g.outer, holes: g.holes || [] }))];
  const ways = M.lay.waterways.filter(w => !w.tunnel && w.width * p.mm >= HATCH_MM).flatMap(w => clipLine(w.pts, half).map(pts => ({ pts, hw: w.width / 2 })));
  try {
    W.push(...ATLaser.asRegions(ATLaser.strips(ways)));
    const floor = seaMode() === 'floor' ? ATTerrain.plateRegions(M.T, 0.5, Float32Array.from(M.sea, v => (v ? 1 : 0))).map(g => g.outer) : [];
    G.water = ATLaser.waterTops(G.regions, G.stacked, W, ATLaser.outlines([...floor, ...($('lBld').value !== 'off' ? laserBlocks().map(x => x.ring) : [])], G.roads));
  } catch (e) { console.warn(e); G.water = []; }
  return G.water;
}
const plateOf = (z, base, step, n) => Math.max(0, Math.min(n - 1, Math.floor((z - base) / step + 1e-9)));
// The plate a building stands on: the one at its base height, or the one below where that plate does not reach it.
function standsOn(plates, base, step, b) {
  const k = plateOf(b.z0, base, step, plates.length), reaches = j => plates[j].some(g => ATTerrain.inside(b.c, g.outer) && !g.holes.some(h => ATTerrain.inside(b.c, h)));
  return k > 0 && !reaches(k) && reaches(k - 1) ? k - 1 : k;
}
// The streets on the plates: cut down a plate, all but tunnels, bridges and squares; scored, the car streets.
const laserStreets = all => M.lay.roads.filter(r => (all || r.car) && !r.tunnel && !r.bridge && !r.area);
function laser() {
  const p = laserParams(), half = M.half, G = platesGeo(p), { base, nPl } = G, LT = laserT();
  const toMm = r => simplify(r.map(([x, y]) => [(x + half) * p.mm, (y + half) * p.mm]), 0.01), mmPt = ([x, y]) => [(x + half) * p.mm, (y + half) * p.mm];
  const pieces = [], byPlate = [], letters = 'abcdefghijklmnopqrstuvwxyz';
  const blocks = laserBlocks(), bMode = $('lBld').value;
  G.regions.forEach((rg, k) => {
    byPlate[k] = [];
    const keep = rg.filter(pg => Math.abs(ATTerrain.signedArea(pg.outer)) * p.mm * p.mm > 6);
    keep.forEach((pg, m) => {
      const outer = toMm(pg.outer), holes = pg.holes.map(toMm);
      const pc = { relabel: q => ATLaser.labelPoint(q.outer, q.holes, 3), plate: k, outer, holes, score: [], next: [], lines: [], cut: [], nums: [], label: keep.length > 1 ? `${k}${letters[m % 26]}${m >= 26 ? Math.floor(m / 26) : ''}` : String(k), labelAt: ATLaser.labelPoint(outer, holes, 3) };
      pieces.push(pc); byPlate[k].push(pc);
    });
  });
  const plateAt = z => plateOf(z, base, p.stepM, nPl);
  const pieceAt = (k, q) => byPlate[k].find(pc => ATTerrain.inside(q, pc.outer) && !pc.holes.some(h => ATTerrain.inside(q, h))) || null;
  // Buildings: their outline scored on the plate they stand on, or an opening cut in it, numbered like the building sheets.
  const number = (pc, b, ring) => { if (!$('lNum').checked) return; const rp = ATLaser.roomPoint(ring), h = ATLaser.fitH(String(b.no), rp.d); if (h >= NUM_MIN) pc.nums.push({ text: String(b.no), at: rp.at, h }); };
  // The number of an opening lands on the piece that falls out, which goes back into it as the first layer of the block,
  // so the blocks stand at the right height and in their places. Buildings that share an opening are scored on it.
  const inHole = new Set(), of = new Map(blocks.map(x => [x.b, x]));
  G.open.forEach((l, k) => l.forEach(g => {
    const ring = g.outer.map(mmPt), pc = pieceAt(k, ring[0]); if (!pc) return;
    pc.cut.push(ring);
    g.of.forEach(b => { const x = of.get(b), r = x && x.ring.map(mmPt); if (!x) return; inHole.add(b); pc.score.push(r); number(pc, x, r); });
  }));
  if (bMode !== 'off') blocks.forEach(b => {
    if (inHole.has(b.b)) return;
    const ring = b.ring.map(mmPt), c = mmPt(b.c), pc = pieceAt(b.plate, c) || pieceAt(Math.max(0, b.plate - 1), c);
    if (pc) { pc.score.push(ring); number(pc, b, ring); }
  });
  // The outline of the next plate, scored on the part of this plate that stays in sight, so the next one is glued in place.
  G.stacked.slice(1).forEach((rg, k) => rg.filter(g => Math.abs(ATTerrain.signedArea(g.outer)) * p.mm * p.mm > 6).flatMap(g => [g.outer, ...g.holes]).forEach(r => {
    const ring = toMm(r), box = l => [0, 1].flatMap(i => l.reduce((m, q) => [Math.min(m[0], q[i]), Math.max(m[1], q[i])], [Infinity, -Infinity])), a = box(ring);
    byPlate[k].forEach(pc => { const b = pc.box || (pc.box = box(pc.outer)); if (a[0] <= b[1] && b[0] <= a[1] && a[2] <= b[3] && b[2] <= a[3]) pc.next.push(ring); });
  }));
  // Streets: scored edges (or centre lines), split where they pass from one plate to the next. Cut down a plate, the
  // outline of the street beds is scored wherever it is not a cut line: on the base, on streets narrower than 3 mm, and
  // where a building leaves no room for the cut.
  const rMode = $('lRoad').value, lower = rMode === 'lower' && !G.note;
  if (lower && G.roads.length) {
    const beds = ATLaser.asRegions(G.roads).flatMap(g => [g.outer, ...g.holes]).map(r => [...r, r[0]]), houses = blocks.map(x => ({ outer: x.ring, holes: [] }));
    G.stacked.forEach((rg, k) => {
      const top = ATLaser.without(rg, [...(G.stacked[k + 1] || []), ...houses.filter((_, i) => blocks[i].plate === k)]);
      ATLaser.clipLines(beds, top).forEach(l => { const run = simplify(l.map(mmPt), 0.05), mid = run[run.length >> 1], a = run[(run.length >> 1) - 1], pc = pieceAt(k, [(mid[0] + a[0]) / 2, (mid[1] + a[1]) / 2]); if (pc) pc.lines.push(run); });
    });
  } else if (rMode !== 'off') laserStreets(false).forEach(r => clipLine(r.pts, half).forEach(pts => {
    const ls = rMode === 'centre' || r.width * p.mm < 0.6 ? [pts] : [offsetLine(pts, r.width / 2), offsetLine(pts, -r.width / 2)];
    ls.forEach(l => {
      let run = [], k0 = -1;
      const flush = () => { if (run.length > 1) { const pc = pieceAt(k0, run[run.length >> 1]); if (pc) pc.lines.push(run); } run = []; };
      ATTerrain.densify(l, Math.max(M.T.step, 2)).forEach(q => {
        if (Math.abs(q[0]) > half || Math.abs(q[1]) > half) { flush(); return; }
        const k = plateAt(ATTerrain.at(LT, q[0], q[1])), m = mmPt(q);
        if (k !== k0) { if (run.length) run.push(m); flush(); k0 = k; }
        run.push(m);
      });
      flush();
    });
  }));
  // Your parcel boundary, scored on the plates it crosses.
  if (M.parcel) M.parcel.rings.forEach(r => {
    let run = [], k0 = -1;
    const flush = () => { if (run.length > 1) { const pc = pieceAt(k0, run[run.length >> 1]); if (pc) pc.lines.push(run); } run = []; };
    ATTerrain.densify([...r, r[0]], Math.max(M.T.step, 2)).forEach(q => { if (Math.abs(q[0]) > half || Math.abs(q[1]) > half) { flush(); return; } const k = plateAt(ATTerrain.at(LT, q[0], q[1])), m = mmPt(q); if (k !== k0) { if (run.length) run.push(m); flush(); k0 = k; } run.push(m); });
    flush();
  });
  // The water: a hatch of straight lines parallel to the frame, scored on the plates whose tops are the sea, a lake or a
  // river, cut to the shore and to the next plate and, like every guide line, never on a cut line.
  if ($('lHatch').checked) {
    const S = 2 * half * p.mm, rows = [];
    for (let y = HATCH_MM / 2; y < S; y += HATCH_MM) rows.push([[0, y], [S, y]]);
    plateWater(G, p).forEach((rg, k) => {
      if (!rg.length) return;
      ATLaser.clipLines(rows, rg.map(g => ({ outer: g.outer.map(mmPt), holes: g.holes.map(h => h.map(mmPt)) }))).forEach(l => {
        const a = l[0], b = l[l.length - 1]; if (Math.abs(b[0] - a[0]) < HATCH_MIN) return;
        const pc = pieceAt(k, [(a[0] + b[0]) / 2, a[1]]); if (pc) pc.lines.push(l);
      });
    });
  }
  // Guide lines: open polylines, never on a cut line, on each other or over a part the plate has lost.
  pieces.forEach(pc => ATLaser.guides(pc));
  // The preview: every plate's outline stacked, the buildings once each, the square.
  const S = 2 * half * p.mm, frame = { pts: [[0, 0], [S, 0], [S, S], [0, S]], closed: true };
  const pv = [frame, ...G.stacked.slice(1).flatMap(rg => rg.flatMap(g => [g.outer, ...g.holes])).map(r => ({ pts: toMm(r), closed: true })), ...blocks.map(x => ({ pts: x.ring.map(mmPt), closed: true }))];
  const name = M.site.name || 'Site', preview = { lines: pv, w: S, h: S, title: [`${name} · 1:${p.scale} · all ${nPl} plates stacked`, 'preview, do not cut'] };
  const groups = [], topo = p.base ? pieces.filter(pc => pc.plate > 0) : pieces;
  const mode = p.nest ? 'shape' : null, merged = (p.make === 'layers' || p.make === 'mixed') && p.bt === p.t;
  const platePack = packLater(() => (merged ? topo.concat(blockPieces(p, blocks.filter(x => !x.print), false)) : topo), p.W, p.H, 4, { mode }), basePack = p.base && packLater(() => pieces.filter(pc => pc.plate === 0), p.base.sheet[0], p.base.sheet[1], 4, { mode });
  groups.push({ id: 'plates', t: p.t, W: p.W, H: p.H, get sheets() { return platePack.get(); }, ready: platePack.ready, preview, title: `${name} · 1:${p.scale} · ground plates${merged ? ' and buildings' : ''}, ${p.t} mm · ${nPl} plates` });
  if (p.base) groups.push({ id: 'base', t: p.base.t, W: p.base.sheet[0], H: p.base.sheet[1], get sheets() { return basePack.get(); }, ready: basePack.ready, preview, title: `${name} · 1:${p.scale} · base plate, ${p.base.t} mm` });
  const g0 = groups[0];
  return { get sheets() { return g0.sheets; }, W: g0.W, H: g0.H, title: g0.title, plates: nPl, pieces: pieces.length, regions: G.regions, open: G.regions.map((rg, k) => ATLaser.without(rg, G.open[k])), front: G.front, base, stepM: p.stepM, blocks, groups, preview, note: G.note, merged };
}
// Exploded preview: the plates as slabs, spread apart, with the buildings on their plates; the model is hidden.
function explode() {
  if (!M) return;
  const on = $('lExplode').checked; $('lExpBox').hidden = !on;
  if (parts.plates) { world.remove(parts.plates); disposeGroup(parts.plates); parts.plates = null; }
  if (on && $('xPreview').checked) { $('xPreview').checked = false; $('printPrevNote').hidden = true; dropPrintPreview(); }
  const show = modelShow();
  Object.entries(show).forEach(([k, v]) => { if (parts[k]) parts[k].visible = on ? false : v; });
  if (on) {
    let L; try { L = laser(); } catch (e) { $('lExplode').checked = false; $('lExpBox').hidden = true; Object.entries(show).forEach(([k, v]) => { if (parts[k]) parts[k].visible = v; }); alert(e.why || e.message); return; }
    const p = laserParams(), vx = VX(), gap = +$('lGap').value * M.half * 0.9 / Math.max(1, L.regions.length), gr = new THREE.Group(), P = [], C = [], col = new THREE.Color();
    const tone = k => col.set(k === 0 && p.base ? TONE.base[0] : TONE.plates[k % 2]);
    // Buildings cut as holes: the plates are drawn with their openings, whether or not the buildings are shown.
    L.open.forEach((rg, k) => {
      const z0 = (L.base + k * L.stepM - M.zRef) * vx + k * gap, z1 = z0 + L.stepM * vx; tone(k);
      rg.forEach(pg => { try { const rings = [pg.outer, ...pg.holes]; [...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true), ...ATModel.cap(rings, z0, false)].forEach(t => t.forEach(q => { P.push(q[0], q[1], q[2]); C.push(col.r, col.g, col.b); })); } catch (e) {} });
    });
    const add = (pos, colour) => { if (!pos.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (!colour) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial(colour ? { color: colour, roughness: 1 } : { vertexColors: true, roughness: 1 })); m.castShadow = m.receiveShadow = true; gr.add(m); };
    add(P);
    if (p.make !== 'off' && $('lExpBld').checked) {
      // A block stands on top of its plate and rises to its true height. Cut as a hole, the piece that fell out is back
      // in the hole under it, so the block is drawn from the bottom of the hole.
      const B = [], BP = [];
      L.blocks.forEach(x => { const top = (L.base + (x.plate + 1) * L.stepM - M.zRef) * vx + x.plate * gap, z0 = x.hole ? top - L.stepM * vx : top, z1 = top + Math.max(0.5, x.h + x.foot * L.stepM * vx); try { [...ATModel.walls([x.ring], z0, z1), ...ATModel.cap([x.ring], z1, true)].forEach(t => t.forEach(q => (x.print ? BP : B).push(q[0], q[1], q[2]))); } catch (e) {} });
      add(B, p.make === 'wood' ? TONE.wood[0] : TONE.blocks[0]); add(BP, '#8fb8de');
    }
    parts.plates = gr; world.add(gr);
  }
  requestRender();
}
$('lExplode').addEventListener('change', explode);
let gapT = null; $('lGap').addEventListener('input', () => { clearTimeout(gapT); gapT = setTimeout(explode, 120); });
['lScale', 'lThick', 'lVx', 'lBld', 'lSheet', 'lRoad', 'lHollow', 'lRim', 'lMake', 'lBase', 'lSea', 'lSeaOn', 'lExpBld'].forEach(id => $(id).addEventListener('change', () => { if ($('lExplode').checked) explode(); }));
// Buildings for the laser: numbered from the north-west corner row by row, footprint at the scale, height at the
// scale (true height; the terrain may be exaggerated). print: to be 3D printed (all of them, or the ones picked).
// plate: the plate it stands on; foot: how many plates that is below the one at the height of its foot, which the block
// makes up for, so its roof stays at its true height (cutMm: the height to cut).
function laserBlocks() {
  const p = laserParams(), list = rawBlocks(p); let G; try { G = platesGeo(p); } catch (e) { G = null; }   // too many plates: the note says so
  const holes = new Set(G ? G.open.flat().flatMap(g => g.of) : []);
  list.forEach(x => {
    const k = G ? plateOf(x.z0, G.base, p.stepM, G.nPl) : 0, s = G ? G.seat.get(x.b) : undefined;
    x.plate = s !== undefined ? s : G ? standsOn(G.stacked, G.base, p.stepM, x) : 0; x.foot = s !== undefined ? k - s : 0; x.hole = holes.has(x.b);
    x.cutMm = Math.max(Math.min(1, x.hMm), x.hMm + x.foot * p.t); x.layers = Math.max(1, Math.round(x.cutMm / p.bt));
  });
  return list;
}
function rawBlocks(p) {
  const half = M.half;
  const list = M.buildings.filter(b => !b.wall && !b.bridge).map(b => { const ring = simplify(b.outer, 0.3), c = ATTerrain.interiorPoint(ring) || ring[0]; return { b, ring, c, z0: b.z0, h: b.z1 - b.z0, areaMm: Math.abs(ATTerrain.signedArea(ring)) * p.mm * p.mm, high: parseFloat((b.tags || {}).min_height) > 0 }; })
    .filter(x => x.areaMm > 1.5);
  const row = Math.max(20, 6 / p.mm);   // rows about 6 mm apart on the model
  list.sort((a, b) => Math.floor((half - a.c[1]) / row) - Math.floor((half - b.c[1]) / row) || a.c[0] - b.c[0]);
  // The pieces of one building share its number, with a letter each (12a for the main body, then 12b, 12c).
  const nos = new Map(); let next = 0;
  list.forEach(x => { const g = x.b.grp || x, k = nos.get(g); if (k) k.push(x); else nos.set(g, [x]); });
  nos.forEach(xs => { next++; xs.sort((a, b) => (b.b.grp && b.b.grp.main === b.b) - (a.b.grp && a.b.grp.main === a.b)); xs.forEach((x, j) => { x.no = xs.length > 1 ? next + (j < 26 ? '' : String.fromCharCode(96 + Math.floor(j / 26))) + String.fromCharCode(97 + j % 26) : next; }); });
  list.forEach(x => {
    x.hMm = x.h * p.mm; x.name = (x.b.tags && x.b.tags.name) || '';
    x.print = p.make === 'print' || (p.make === 'mixed' && PRINT.has(x.b.gid));
  });
  return list;
}
// The pieces of the laser-cut buildings (blocks), each footprint as many times as it has layers. Every piece carries
// its number engraved inside its outline (the first one also the count, ×6, or a wood block its height in mm), so no
// room is kept beside it. The number goes on the face that ends up underneath: the outline is cut mirrored, and the
// piece turned over before gluing has the true footprint and a number that reads the right way from below. A footprint
// with no room for a number at least 0.7 mm tall carries none; the preview shows where it goes.
const NUM_MIN = 0.7;
function blockPieces(p, cutBl, wood) {
  const pieces = [], turn = $('lBTurn').checked, rot = (r, a) => { const c = Math.cos(a), s = Math.sin(a); return r.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
  cutBl.forEach(x => {
    let r0 = x.ring.map(([a, b]) => [a * p.mm, b * p.mm]); if (ATTerrain.signedArea(r0) < 0) r0 = r0.slice().reverse();
    // Laid straight, a block lies on its minimum-area rectangle (its sides along the sheet's edges); it is only turned flat.
    const turned = turn ? rot(r0, -ATLaser.rectAngle(r0)) : r0, r = turned.map(([a, b]) => [-a, b]).reverse(), n = wood ? 1 : x.layers;
    const room = ATLaser.roomPoint(r), num = t => { const h = ATLaser.fitH(t, room.d); return h >= NUM_MIN ? { text: t, at: room.at, h } : null; };
    const first = num(wood ? `${x.no}: ${x.cutMm.toFixed(1)}` : n > 1 ? `${x.no} ×${n}` : String(x.no)) || num(String(x.no)), rest = num(String(x.no));
    for (let i = 0; i < n; i++) { const t = i ? rest : first; pieces.push({ outer: r, holes: [], score: [], lines: [], cut: [], nums: t ? [t] : [], label: String(x.no) }); }
  });
  return pieces;
}
// Packing onto sheets is the slow part and the exploded preview does not need it: it runs when the sheets are read, or
// bit by bit with its progress before a download (ready).
function packLater(pieces, W, H, gap, opts) {
  let v = null;
  return { get: () => v || (v = ATExport.pack(pieces(), W, H, gap, opts)), ready: async onP => v || (v = await ATExport.packAsync(pieces(), W, H, gap, opts, onP)) };
}
// The building sheets: laser-cut layers (each footprint as many times as its height takes sheets, its number on every
// piece and the count on the first), or wood blocks (each footprint once, its height in mm engraved). → a group.
function blockSheets() {
  const p = laserParams(), bl = laserBlocks(), cutBl = bl.filter(x => !x.print), wood = p.make === 'wood';
  if (p.make === 'off' || p.make === 'print') throw Object.assign(new Error('none'), { why: p.make === 'off' ? 'The buildings are set to Not made.' : 'The buildings are 3D printed: download the .stl.' });
  if (!cutBl.length) throw Object.assign(new Error('none'), { why: bl.length ? 'All the buildings are picked for 3D printing.' : 'There are no buildings big enough at this scale.' });
  const nest = $('lNest').checked, pieces = blockPieces(p, cutBl, wood);
  // The preview: every footprint once, in place, with its number; the printed ones too (they need their place).
  const half = M.half, S = 2 * half * p.mm, mmPt = ([a, b]) => [(a + half) * p.mm, (b + half) * p.mm];
  const lines = [{ pts: [[0, 0], [S, 0], [S, S], [0, S]], closed: true }];
  bl.forEach(x => { const ring = x.ring.map(mmPt); lines.push({ pts: ring, closed: true }); const rp = ATLaser.roomPoint(ring), h = Math.max(0.5, ATLaser.fitH(String(x.no), rp.d)); ATLaser.strokeText(String(x.no), rp.at[0], rp.at[1], h).forEach(l => lines.push({ pts: l, closed: false })); });
  const name = M.site.name || 'Site', [W, H] = p.bSheet, what = wood ? 'wood blocks, heights in mm' : `buildings, ${p.bt} mm`;
  const preview = { lines, w: S, h: S, title: [`${name} · 1:${p.scale} · ${wood ? 'building footprints' : 'buildings'} in place`, 'preview, do not cut'] };
  const pk = packLater(() => pieces, W, H, GAP_MM, { mode: nest ? 'rect' : null });
  return { id: 'buildings', t: wood ? 0 : p.bt, get sheets() { return pk.get(); }, ready: pk.ready, W, H, blocks: bl, preview, title: `${name} · 1:${p.scale} · ${what}` };
}
function blockCsv() {
  const p = laserParams(), q = v => `"${String(v).replace(/"/g, '""')}"`;
  return 'number,name,height_m,height_mm_at_1_' + p.scale + ',made_as,stands_on_plate,height_to_cut_mm,sheets_of_' + p.bt + 'mm,base_m_above_sea,height_source\r\n' +
    laserBlocks().map(x => [x.no, q(x.name), x.h.toFixed(1), x.hMm.toFixed(1), x.print ? '3d print' : p.make === 'wood' ? 'wood' : p.make === 'off' ? '' : 'laser layers', x.plate, x.cutMm.toFixed(1), x.print || p.make !== 'layers' && p.make !== 'mixed' ? '' : x.layers, x.z0.toFixed(1), x.b.edited ? 'edited' : x.b.known ? 'osm' : x.b.est || 'default'].join(',')).join('\r\n') + '\r\n';
}
// The buildings to 3D print as closed blocks in millimetres at the laser scale, each from 0 to its height, in place.
function blockStl() {
  const p = laserParams(), half = M.half, bl = laserBlocks().filter(x => x.print);
  if (!bl.length) throw Object.assign(new Error('none'), { why: p.make === 'mixed' ? 'No building is picked for 3D printing yet: press Pick buildings to print, then click them.' : 'There are no buildings big enough at this scale.' });
  const parts = [];
  bl.forEach(x => { try { const r = x.ring.map(([a, b]) => [(a + half) * p.mm, (b + half) * p.mm]); parts.push({ tris: [...ATModel.walls([r], 0, x.cutMm), ...ATModel.cap([r], x.cutMm, true), ...ATModel.cap([r], 0, false)] }); } catch (e) {} });
  return ATModel.stl({ parts, head: `a_tools Site Model buildings to print, millimetres at 1:${p.scale}, Z up, ${bl.length} buildings` });
}
// The laser files: one per material (ground plates, base plate, buildings), zipped when there are several.
// onProgress(share done, 0 to 1) follows the fitting of the pieces on the sheets, the slow part.
async function laserFiles(ext, onProgress = null) {
  const L = laser(), p = laserParams(), groups = [...L.groups];
  if (!L.merged && (p.make === 'layers' || p.make === 'wood' || (p.make === 'mixed' && laserBlocks().some(x => !x.print)))) groups.push(blockSheets());
  for (let i = 0; i < groups.length; i++) if (groups[i].ready) await groups[i].ready(f => onProgress && onProgress(Math.min(0.99, (i + f) / groups.length)));
  if (onProgress) { onProgress(1); await new Promise(r => setTimeout(r, 0)); }
  const files = [], text = $('lNumText').value === 'text';
  for (const g of groups) {
    const nm = `${base()}-${g.id}${g.t ? '-' + g.t + 'mm' : ''}-1to${p.scale}.${ext}`, o = { title: g.title, preview: g.preview, text };
    files.push({ name: nm, data: ext === 'svg' ? ATLaser.svg(g.sheets, g.W, g.H, g.title, o) : ext === 'dxf' ? ATLaser.dxf(g.sheets, g.W, g.H, o) : ext === 'lbrn2' ? ATLaser.lbrn2(g.sheets, g.W, g.H, o) : new Uint8Array(await (await ATLaser.pdf(g.sheets, g.W, g.H, o)).arrayBuffer()) });
  }
  if (L.note) ATools.toast(L.note, 7000);
  return files;
}
const LASER_TYPE = { svg: 'image/svg+xml', dxf: 'application/dxf', lbrn2: 'application/xml', pdf: 'application/pdf' };

// ---------- Buildings to 3D print, picked in the view ----------
// PRINT: building ids (gid). While picking, a click on a building puts it in or takes it out (outlined in blue).
function pickOutline() {
  disposeGroup(pickLayer);
  if (!M || $('lMake').value !== 'mixed' || !PRINT.size) return;
  const P = [], vx = VX();
  M.buildings.forEach(b => { if (PRINT.has(b.gid) && selectable(b)) try { buildingTris(b, vx).forEach(t => t.forEach(q => P.push(q[0], q[1], q[2]))); } catch (e) {} });
  if (!P.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const ln = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: '#2f78c4', depthTest: false, transparent: true })); g.dispose();
  ln.renderOrder = 10; pickLayer.add(ln);
}
function pickCount() {
  const n = M ? new Set(M.buildings.filter(b => PRINT.has(b.gid)).map(b => b.gid)).size : 0;
  $('lPickN').textContent = n ? `${n} to print` : 'none picked'; $('lPickClear').disabled = !n;
}
function pickMode(on) {
  picking = !!on && !!M; $('lPick').textContent = picking ? 'Done picking' : 'Pick buildings to print'; $('lPick').classList.toggle('on', picking);
  $('viewHint').textContent = picking ? 'Click the buildings to 3D print; click one again to take it out. Esc ends.' : HINT;
  if (picking) { select(null); if ($('lExplode').checked) { $('lExplode').checked = false; explode(); } }
}
function togglePrint(b) {   // the whole group of the piece clicked
  b = pieceOf(b); if (!selectable(b)) return;
  const ids = (b.grp ? b.grp.pieces : [b]).filter(selectable).map(x => x.gid), on = !PRINT.has(b.gid);
  ids.forEach(id => { if (on) PRINT.add(id); else PRINT.delete(id); });
  pickOutline(); pickCount(); laserInfo(); requestRender();
}
$('lPick').addEventListener('click', () => pickMode(!picking));
$('lPickClear').addEventListener('click', () => { PRINT.clear(); pickOutline(); pickCount(); laserInfo(); requestRender(); });
$('lMake').addEventListener('change', () => { pickOutline(); requestRender(); });

// ---------- Your files: parcel boundary, reference model, underlay (read in the browser, never uploaded) ----------
let PARCEL = null, REF = null, UNDER = null;
// The parcel in local metres around o; a ring is closed when it ends where it starts (or is a polygon of 3+ points
// from a polygon source).
function parcelLocal(o) {
  if (!PARCEL) return null;
  const Lc = ATUtm.local(o), rings = PARCEL.rings.map(r => {
    let q = r.map(([la, lo]) => Lc.xy(la, lo)); const a = q[0], b = q[q.length - 1], closed = q.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
    if (closed) q = q.slice(0, -1); q.closed = closed || (PARCEL.polygon && q.length >= 3); return q;
  });
  const area = rings.filter(r => r.closed).reduce((a, r) => a + Math.abs(ATTerrain.signedArea(r)), 0);
  return { name: PARCEL.name, rings, area };
}
// The parcel another tool loaded (ATools.getParcel), when it lies within 2 km of the site.
(() => { const sp = ATools.getParcel(); if (!sp || !sp.rings || !sp.rings[0]) return; const p0 = sp.rings[0][0], s0 = site;
  if (Math.hypot((p0[0] - s0.lat) * ATUtm.mpd(s0.lat)[1], (p0[1] - s0.lng) * ATUtm.mpd(s0.lat)[0]) < 2000) { PARCEL = { name: sp.name, rings: sp.rings, polygon: true }; setTimeout(() => { $('parcelNote').textContent = `${sp.name || 'Parcel'} (from the other tools).`; filesUi(); }, 0); } })();
function filesUi() { $('filesClear').hidden = !(PARCEL || REF || UNDER || OWN); $('ownBox').hidden = !OWN; $('refBox').hidden = !REF; $('undBox').hidden = !UNDER; filesStep(); }
$('fParcel').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    PARCEL = await ATImport.boundary(f, M ? M.site : site); PARCEL.polygon = true;   // a parcel closes on itself
    ATools.setParcel({ name: f.name.replace(/\.\w+$/, ''), rings: PARCEL.rings, source: 'file' });   // shared with Zoning, Section, Sun Study
    const P = parcelLocal(M ? M.site : site), h = (M ? M.half : SIZE / 2), out = P.rings.every(r => r.every(([x, y]) => Math.abs(x) > h || Math.abs(y) > h));
    $('parcelNote').textContent = `${f.name}: ${P.rings.length} outline${P.rings.length === 1 ? '' : 's'}${P.area ? ', ' + ha(P.area) : ''}.` + (out ? ' It lies outside the square: move the site or check the coordinates (DXF: metres from the site, UTM or degrees).' : '');
    if (M) { M.parcel = P; repaint(); report(); }
  } catch (err) { PARCEL = null; $('parcelNote').textContent = err.why || 'The file could not be read: ' + err.message; }
  filesUi();
});
// Your own building outlines (GeoJSON, KML, KMZ, DXF): read in the browser, kept in OWN as [lat, lng] rings with the height or
// levels the file gives. At the build they become map elements tagged as yours, so every rule that works on buildings
// (heights, roofs, the coverage check, laser, print, exports) works on them. Map buildings under one of yours are left
// out, or every map building when "Use only my file" is on.
let OWN = null, OWN_FILE = null;
const isOwn = b => !!(b && b.tags && b.tags['atools:source'] === 'own file');
function withOwnBuildings(j, o, half) {
  if (!OWN || !OWN.items || !OWN.items.length) return j;
  const Lc = ATUtm.local(o), lim = half + 60, els = [], outs = [], cell = 50, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell), only = $('ownOnly').checked;
  let id = -9000000;
  const ll = r => { const c = r.map(([la, ln]) => ({ lat: la, lon: ln })); const a = c[0], z = c[c.length - 1]; if (a.lat !== z.lat || a.lon !== z.lon) c.push({ ...a }); return c; };
  OWN.items.forEach(it => {
    const loc = it.rings.map(r => r.map(([la, ln]) => Lc.xy(la, ln))), xs = loc[0].map(q => q[0]), ys = loc[0].map(q => q[1]);
    if (Math.min(...xs) > lim || Math.max(...xs) < -lim || Math.min(...ys) > lim || Math.max(...ys) < -lim) return;
    const t = { building: 'yes', 'atools:source': 'own file' };
    if (it.label) t.name = it.label; if (it.height) t.height = String(it.height); else if (it.levels) t['building:levels'] = String(it.levels);
    if (it.rings.length > 1) els.push({ type: 'relation', id: id--, tags: { ...t, type: 'multipolygon' }, members: it.rings.map((r, k) => ({ type: 'way', role: k ? 'inner' : 'outer', geometry: ll(r) })) });
    else els.push({ type: 'way', id: id--, tags: t, geometry: ll(it.rings[0]) });
    outs.push(loc[0]);
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(loc[0]); }
  });
  const base = j || { elements: [], osm3s: null, sea: [], from: { osmBuildings: 0, overtureBuildings: 0, overtureLayers: false } };
  let dropped = 0;
  const kept = base.elements.filter(e => {
    const t = e.tags || {}, isB = t.building || t['building:part'] || (only && ATFabric.landmarkArea(t));
    if (!isB) return true;
    if (only) { dropped++; return false; }
    const g = e.type === 'way' ? e.geometry : e.members && e.members[0] && e.members[0].geometry;
    if (!g || g.length < 4) return true;
    const r = g.map(q => Lc.xy(q.lat, q.lon)), c = ATTerrain.interiorPoint(r) || r[0];
    if ((grid.get(key(c[0], c[1])) || []).some(rr => ATLand.inside(c, rr))) { dropped++; return false; }
    return true;
  });
  return { ...base, elements: kept.concat(els), from: { ...base.from, ownBuildings: els.length, ownDropped: dropped } };
}
// What the file gave, and what the last build did with it.
function ownNoteText() {
  if (!OWN) return '';
  const n = OWN.items.length, built = M && M.from && M.from.ownBuildings != null;
  const lines = [`${OWN.name}: ${n.toLocaleString('en-US')} building outline${n === 1 ? '' : 's'}.`, OWN.crs.text];
  if (built && M.from.ownBuildings === 0) lines.push('None of them lies inside the square. Check the coordinates above, or move the site to where the file is.');
  else if (built) { const d = M.from.ownDropped, mb = `${d.toLocaleString('en-US')} map building${d === 1 ? '' : 's'}`;
    lines.push(`${M.from.ownBuildings.toLocaleString('en-US')} lie inside the square and are in the model; ${$('ownOnly').checked ? `${mb} ${d === 1 ? 'was' : 'were'} left out because only your file is used` : `${mb} under them ${d === 1 ? 'was' : 'were'} left out`}.`); }
  else lines.push(M ? 'They are used in the model once it is rebuilt.' : 'They are used when the model is built.');
  return lines.join(' ');
}
async function loadOwn(f) {
  try {
    const r = await ATImport.buildings(f, M ? M.site : site, { crs: $('ownCrs').value });
    const r7 = v => Math.round(v * 1e7) / 1e7;
    OWN = { name: f.name, crs: r.crs, items: r.items.map(it => ({ ...it, rings: it.rings.map(q => q.map(([a, b]) => [r7(a), r7(b)])) })) }; OWN_FILE = f;
    ATools.toast(`${r.items.length.toLocaleString('en-US')} building outlines read from ${f.name}.`, 4000);
  } catch (err) { OWN = null; OWN_FILE = null; $('ownNote').textContent = err.why || 'The file could not be read: ' + err.message; filesUi(); return; }
  $('ownNote').textContent = ownNoteText(); filesUi(); ownChanged();
}
// A quick rebuild: the ground and every other answer already loaded are kept.
function ownChanged() { if (M && !$('build').disabled) build({ redo: new Set() }); else $('ownNote').textContent = ownNoteText(); }
$('fOwn').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadOwn(f); });
$('ownCrs').addEventListener('change', () => { if (OWN_FILE) loadOwn(OWN_FILE); });
$('ownOnly').addEventListener('change', () => { if (OWN) ownChanged(); });
$('ownClear').addEventListener('click', () => { OWN = null; OWN_FILE = null; $('fOwn').value = ''; $('ownOnly').checked = false; $('ownNote').textContent = 'Your own building outlines replace the map\'s buildings under them. Heights are read from height, levels or floors when the file has them.'; filesUi(); ownChanged(); });
// The cadastral parcel at the site centre from the national parcel service (TKGM in Türkiye), read live on request.
$('tkgmBtn').addEventListener('click', async () => {
  const a = ATOpen.national(site).find(n => n.parcel); if (!a) return;
  $('parcelNote').textContent = 'Asking TKGM for the parcel at the site centre…';
  try {
    const p = await a.parcel(site.lat, site.lng);
    PARCEL = { name: p.name, rings: p.rings, polygon: true, source: 'tkgm', credit: p.credit };
    ATools.setParcel({ name: p.name, rings: p.rings, source: 'tkgm' });   // shared with Zoning, Section, Sun Study
    $('parcelNote').textContent = `TKGM parcel ${p.name}${p.place ? ', ' + p.place : ''}${p.area ? ', ' + p.area.toLocaleString('en-US') + ' m²' : ''}${p.use ? ' (' + p.use + ')' : ''}. At the site centre: move the site to take another. Check it on parselsorgu.tkgm.gov.tr.`;
    if (M) { M.parcel = parcelLocal(M.site); repaint(); report(); }
  } catch (e) { $('parcelNote').textContent = e.why || 'The TKGM parcel could not be read.'; }
  filesUi();
});
// Reference model: OBJ and glTF through three.js loaders, Rhino through rhino3dm (meshes, and the render meshes of
// polysurfaces and extrusions). Far-off coordinates (UTM, or a CAD origin) are moved to the site centre.
const refRoot = new THREE.Group(); scene.add(refRoot);
// Measured tree heights read the open copy on Source Cooperative; a proxy (assets/atools.js or ?chm=<address>) is used
// instead when one is set, and the switch says so.
if (ATools.chmProxy()) $('chmLabel').title = 'Meta and WRI Global Canopy Height v2, 1 m, read through your proxy (' + ATools.chmProxy() + ')';
async function loadRef(f) {
  const ext = f.name.toLowerCase().split('.').pop(), buf = await f.arrayBuffer(), mat = new THREE.MeshStandardMaterial({ color: '#d98f6a', roughness: 0.8, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  let obj = new THREE.Group(), unit = 1, upY = false, note = '';
  if (ext === 'obj') { const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'); obj = new OBJLoader().parse(new TextDecoder().decode(buf)); upY = true; }
  else if (ext === 'glb' || ext === 'gltf') { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); obj = (await new GLTFLoader().parseAsync(buf, '')).scene; upY = true; }
  else if (ext === '3dm') {
    const rh = await ATExport.rhino(), doc = rh.File3dm.fromByteArray(new Uint8Array(buf)); if (!doc) throw Object.assign(new Error('3dm'), { why: 'The .3dm file could not be read.' });
    unit = { [rh.UnitSystem.Millimeters.value]: 0.001, [rh.UnitSystem.Centimeters.value]: 0.01, [rh.UnitSystem.Meters.value]: 1, [rh.UnitSystem.Kilometers.value]: 1000, [rh.UnitSystem.Feet.value]: 0.3048, [rh.UnitSystem.Inches.value]: 0.0254 }[doc.settings().modelUnitSystem.value] || 1;
    const loader = new THREE.BufferGeometryLoader(), objs = doc.objects(); let skipped = 0;
    for (let i = 0; i < objs.count; i++) {
      const g = objs.get(i).geometry(), t = g.objectType, meshes = [];
      if (t === rh.ObjectType.Mesh) meshes.push(g);
      else if (t === rh.ObjectType.Brep) { const fs = g.faces(); for (let k = 0; k < fs.count; k++) { const m = fs.get(k).getMesh(rh.MeshType.Any); if (m) meshes.push(m); } }
      else if (t === rh.ObjectType.Extrusion) { const m = g.getMesh(rh.MeshType.Any); if (m) meshes.push(m); }
      if (!meshes.length && (t === rh.ObjectType.Brep || t === rh.ObjectType.Extrusion)) skipped++;
      meshes.forEach(m => { try { obj.add(new THREE.Mesh(loader.parse(m.toThreejsJSON()), mat)); } catch (e) { skipped++; } });
    }
    if (skipped) note = ` ${skipped} polysurface${skipped === 1 ? ' was' : 's were'} saved without render meshes and left out: shade them in Rhino before saving, or export a mesh.`;
  } else throw Object.assign(new Error('type'), { why: 'Use .3dm, .obj or .glb.' });
  obj.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = o.receiveShadow = true; } });
  const inner = new THREE.Group(); inner.add(obj);
  if (upY) obj.rotation.x = Math.PI / 2;
  obj.scale.multiplyScalar(unit); obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj); if (bb.isEmpty()) throw Object.assign(new Error('empty'), { why: 'The model has no meshes to show.' });
  const c = bb.getCenter(new THREE.Vector3()), far = Math.hypot(c.x, c.y) > 5000;
  if (far) { obj.position.x -= c.x; obj.position.y -= c.y; }
  obj.position.z -= bb.min.z;
  const zc = M ? ATTerrain.at(M.T, far ? 0 : c.x, far ? 0 : c.y) : 0;
  $('refX').value = 0; $('refY').value = 0; $('refZ').value = (far || bb.min.z < (M ? M.T.min - 50 : -1e9) || bb.min.z > (M ? M.T.max + 500 : 1e9)) ? zc.toFixed(1) : bb.min.z.toFixed(1); $('refR').value = 0; $('refS').value = 1; $('refUp').value = upY ? 'y' : 'z';
  return { obj, inner, upY, name: f.name, size: bb.getSize(new THREE.Vector3()).multiplyScalar(1), far, note };
}
function placeRef() {
  if (!REF) return;
  const vx = VX(), zRef = M ? M.zRef : 0, up = $('refUp').value === 'y';
  if (up !== REF.upY) { REF.obj.rotation.x = up ? Math.PI / 2 : 0; REF.upY = up; }
  refRoot.position.set(+$('refX').value || 0, +$('refY').value || 0, ((+$('refZ').value || 0) - zRef) * vx);
  refRoot.rotation.z = (+$('refR').value || 0) * rad; const sc = +$('refS').value || 1; refRoot.scale.set(sc, sc, sc * vx);
  requestRender();
}
$('fRef').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  $('refNote').textContent = 'Reading the model…'; $('refBox').hidden = false;
  try {
    if (REF) { refRoot.remove(REF.inner); disposeGroup(REF.inner); }
    REF = await loadRef(f); refRoot.add(REF.inner); placeRef();
    $('refNote').textContent = `${f.name}: ${REF.size.x.toFixed(0)} × ${REF.size.y.toFixed(0)} × ${REF.size.z.toFixed(0)} m${REF.far ? ', moved from far-off coordinates to the site centre' : ''}. Shown for reference only; it is not in the downloads.${REF.note}`;
  } catch (err) { console.error(err); REF = null; $('refNote').textContent = err.why || 'The model could not be read: ' + err.message; }
  filesUi(); if (!REF) $('refBox').hidden = false;
});
['refX', 'refY', 'refZ', 'refR', 'refS', 'refUp'].forEach(id => $(id).addEventListener('input', placeRef));
$('refUp').addEventListener('change', placeRef);
$('fUnder').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { UNDER = await ATImport.underlay(f); $('undW').value = M ? 2 * M.half : SIZE; $('undX').value = 0; $('undY').value = 0; $('undR').value = 0; repaint(); }
  catch (err) { UNDER = null; alert(err.why || 'The file could not be read: ' + err.message); }
  filesUi();
});
$('undOp').addEventListener('input', () => { $('undOpV').textContent = Math.round(100 * $('undOp').value) + '%'; repaint(); });
['undX', 'undY', 'undW', 'undR'].forEach(id => $(id).addEventListener('input', repaint));
$('filesClear').addEventListener('click', () => {
  const hadOwn = !!OWN; OWN = null; OWN_FILE = null; $('ownNote').textContent = ''; $('ownOnly').checked = false;
  PARCEL = null; UNDER = null; if (REF) { refRoot.remove(REF.inner); disposeGroup(REF.inner); REF = null; }
  ['fParcel', 'fRef', 'fUnder', 'fOwn'].forEach(id => { $(id).value = ''; }); $('parcelNote').textContent = 'Shown on the model and in every download, scored on the laser plates.';
  if (M) { M.parcel = null; repaint(); report(); } filesUi(); requestRender();
  if (hadOwn) ownChanged();
});

// ---------- Project file (.atools-terrain) and shared link (#at=…): one state, two forms ----------
// The project file keeps everything, your parcel and underlay too; the link keeps the site, size, settings, scenes and
// camera, not your files (they cannot go in a URL).
const SETTINGS = ['dLod2', 'dRoofs', 'dRoofGuess', 'dBuild', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dHist', 'dBathy', 'dPlaces', 'rPads', 'rBench', 'rChan', 'mapOn', 'cInt', 'slrSel', 'vx', 'satSrc',
  'sBuild', 'sTrees', 'sRoads', 'sWater', 'sFlow', 'sMetro', 'sGap', 'ownOnly', 'sShade', 'sShadow', 'sLabels', 'sGrid', 'sPaths', 'sunTime', 'season', 'secPos', 'bDefH', 'bFloorH', 'xCrs', 'xVec', 'xTree', 'xStl', 'xBase', 'xFrame', 'xFrameText', 'xFrameScale', 'xFrameNorth', 'xLetters', 'xWaterIn', 'xHatch', 'xGeom', 'pPaper', 'pOrient', 'pScale',
  'lSheet', 'lSheetW', 'lSheetH', 'lScale', 'lThick', 'lVx', 'lBld', 'lRoad', 'lNum', 'lNumText', 'lHollow', 'lRim', 'lNest', 'lBTurn', 'lGap', 'lSea', 'lSeaOn', 'lHatch', 'lExpBld', 'lBase', 'lBaseThick', 'lBaseSheet', 'lBaseSheetW', 'lBaseSheetH',
  'lMake', 'lBThick', 'lBSheet', 'lBSheetW', 'lBSheetH', 'undOp', 'undX', 'undY', 'undW', 'undR', 'refX', 'refY', 'refZ', 'refR', 'refS', 'refUp'];
const SEGS = ['size', 'detail', 'ground', 'style', 'view', 'secDir', 'sunDay', 'dlTab'];
const FILE_ONLY = /^(und|ref)/;   // the placing of your underlay and reference model: not in the link
function stateOf() {
  const P = { format: 'atools-terrain', version: 1, saved: new Date().toISOString(), site: { ...site }, settings: {}, segs: {} };
  SETTINGS.forEach(id => { const e = $(id); if (e) P.settings[id] = e.type === 'checkbox' ? e.checked : e.value; });
  SEGS.forEach(id => { P.segs[id] = segVal(id); });
  if (M) {
    P.site = { ...M.site }; P.segs.size = String(2 * M.half);
    P.data = { s2: M.s2 && M.s2.id, s2w: M.s2w && M.s2w.id, overture: M.overture || null, windYear: M.wind ? M.wind.year : null, dem: M.T.src, built: M.built.toISOString() };
    P.camera = { position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom };
  }
  if (ED.h.size) P.edits = Object.fromEntries(ED.h);   // building heights edited by hand: id → metres
  if (PRINT.size) P.print = [...PRINT];   // buildings picked for 3D printing
  return P;
}
const DEFAULTS = stateOf();   // the page as it opens: the link carries only what differs from it
function projectJson() {
  const P = stateOf();
  if (PARCEL) P.parcel = PARCEL;
  if (OWN) P.ownBuildings = OWN;
  if (UNDER) P.underlay = { name: UNDER.name, image: UNDER.canvas.toDataURL('image/jpeg', 0.85) };
  if (REF) P.reference = { name: REF.name, note: 'Open the model file again under Your files: models are not stored in the project.' };
  return JSON.stringify(P, null, 1);
}
// The link: #at=lat,lng&n=name&size=1000&mapOn=slope&…&cam=x,y,z,tx,ty,tz,zoom&pin=s2~s2w~overture~windYear
function linkHash(P = stateOf()) {
  const q = new URLSearchParams(), r = v => +(+v).toFixed(1);
  q.set('at', `${(+P.site.lat).toFixed(5)},${(+P.site.lng).toFixed(5)}`); if (P.site.name) q.set('n', P.site.name);
  SEGS.forEach(id => { if (P.segs[id] != null && (P.segs[id] !== DEFAULTS.segs[id] || id === 'size' || id === 'detail')) q.set(id, P.segs[id]); });
  SETTINGS.forEach(id => { const v = P.settings[id]; if (!FILE_ONLY.test(id) && v != null && v !== DEFAULTS.settings[id]) q.set(id, typeof v === 'boolean' ? +v : v); });
  if (P.camera) q.set('cam', [...P.camera.position.map(r), ...P.camera.target.map(r), +(+P.camera.zoom || 1).toFixed(3)].join(','));
  if (P.edits && Object.keys(P.edits).length) q.set('bh', Object.entries(P.edits).map(([k, v]) => k + '-' + fmtH(+v)).join('_'));
  if (P.data && (P.data.s2 || P.data.s2w || P.data.overture || P.data.windYear)) q.set('pin', [P.data.s2, P.data.s2w, P.data.overture, P.data.windYear].map(v => v || '').join('~'));
  return q.toString();
}
function stateFromHash(h) {
  const q = new URLSearchParams(h.replace(/^#/, '')), at = (q.get('at') || '').split(',').map(Number);
  if (at.length !== 2 || !at.every(Number.isFinite) || Math.abs(at[0]) > 85 || Math.abs(at[1]) > 180) return null;
  const P = { site: { lat: at[0], lng: at[1] }, segs: { ...DEFAULTS.segs }, settings: {} };
  P.segs.detail = '401';   // a link without a detail level was made when Standard was the default
  if (q.get('n')) P.site.name = q.get('n');
  SEGS.forEach(id => { if (q.has(id)) P.segs[id] = q.get(id); });
  SETTINGS.forEach(id => { if (FILE_ONLY.test(id)) return; const d = DEFAULTS.settings[id], v = q.has(id) ? q.get(id) : d; P.settings[id] = typeof d === 'boolean' ? v === true || v === '1' : v; });
  const c = (q.get('cam') || '').split(',').map(Number);
  if (c.length === 7 && c.every(Number.isFinite)) P.camera = { position: c.slice(0, 3), target: c.slice(3, 6), zoom: c[6] };
  const pin = (q.get('pin') || '').split('~');
  if (q.has('pin')) P.data = { s2: pin[0] || null, s2w: pin[1] || null, overture: pin[2] || null, windYear: +pin[3] || null };
  const bh = (q.get('bh') || '').split('_').map(e => e.split('-')).filter(([k, v]) => /^[0-9a-z]{9}$/.test(k) && +v > 0);
  if (bh.length) P.edits = Object.fromEntries(bh.map(([k, v]) => [k, +v]));
  return P;
}
let applying = false, AFTER = null;   // AFTER: a large shared model waits for Build model, then takes its layer and view
// Sets the site and settings, builds, then the look, the view and the camera. files: false keeps your own files (a link).
async function applyState(P, { files = true, ask = false, note = '' } = {}) {
  applying = true;
  try {
    setSite(P.site); pick.fitBounds(square.getBounds(), { padding: [12, 12] });
    const press = (id, v) => { const b = v != null && document.querySelector(`#${id} button[data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
    press('size', P.segs.size); press('detail', P.segs.detail); press('ground', P.segs.ground || 'surface');
    Object.entries(P.settings || {}).forEach(([id, v]) => { const e = $(id); if (!e) return; if (e.type === 'checkbox') e.checked = v; else e.value = v; });
    $('vxV').textContent = '×' + (+$('vx').value).toFixed(2).replace(/0$/, ''); $('undOpV').textContent = Math.round(100 * $('undOp').value) + '%';
    if (files) {
      PARCEL = P.parcel || null;
      OWN = P.ownBuildings && P.ownBuildings.items ? P.ownBuildings : null; OWN_FILE = null; $('ownNote').textContent = OWN ? `${ownNoteText()} (from the project)` : '';
      UNDER = null;
      if (P.underlay && P.underlay.image) { const img = new Image(); img.src = P.underlay.image; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); UNDER = { canvas: c, w: c.width, h: c.height, name: P.underlay.name }; }
      filesUi();
      $('parcelNote').textContent = PARCEL ? `${PARCEL.name} (from the project).` : $('parcelNote').textContent;
    }
    ED.h = new Map(Object.entries(P.edits || {}).map(([k, v]) => [k, +v]).filter(([, v]) => v > 0)); ED.undo = []; ED.site = { lat: P.site.lat, lng: P.site.lng };
    PRINT.clear(); (P.print || []).forEach(id => PRINT.add(String(id))); laserInfo();
    PIN = P.data ? { s2: P.data.s2, s2w: P.data.s2w, overture: P.data.overture, windYear: P.data.windYear } : null;
    buildSum();
    if (ask) { AFTER = P; $('projNote').textContent = `${note} It is a ${sizeText()} model: press Build model to build it.`; ATools.toast(`Shared link: ${P.site.name || 'a site'}, ${sizeText()}. Press Build model to build it.`, 9000); return; }
    $('projNote').textContent = `${note} Building it again from the live data${P.data && P.data.s2 ? `, with the same Sentinel-2 scenes (${P.data.s2.split('_')[2] || P.data.s2})` : ''}…`;
    await build();
    afterState(P, files);
    $('projNote').textContent = note;
  } finally { applying = false; queueHash(); }
}
// After the build: the look, the view, the camera, the sun and the laser scale as saved.
function afterState(P, files = true) {
  const st = P.settings || {}, press = (id, v) => { const b = v != null && document.querySelector(`#${id} button[data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
  ['mapOn', 'pScale', 'lScale', 'season', 'sunTime', 'secPos'].forEach(id => { if (st[id] != null) $(id).value = st[id]; });
  press('style', P.segs.style); press('sunDay', P.segs.sunDay); press('secDir', P.segs.secDir); press('view', P.segs.view); press('dlTab', P.segs.dlTab);
  $('satBox').hidden = segVal('style') !== 'sat';
  ensureExtra($('mapOn').value);
  if (P.camera && M) { camera.position.fromArray(P.camera.position); controls.target.fromArray(P.camera.target); if (P.camera.zoom) { camera.zoom = P.camera.zoom; camera.updateProjectionMatrix(); } controls.update(); }
  if ($('sFlow').checked || $('sShade').checked || $('mapOn').value || UNDER || PARCEL) repaint();
  if (M && files) { M.parcel = parcelLocal(M.site); report(); }
  updateSun(); drawRose(); requestRender(); glDraw(); foldSums(); buildSum();
}
async function openProject(text) {
  const P = JSON.parse(text);
  if (P.format !== 'atools-terrain') throw Object.assign(new Error('format'), { why: 'This is not an a_tools Site Model project.' });
  await applyState(P, { note: `Opened ${P.site.name || 'the project'} saved ${(P.saved || '').slice(0, 10)}.` + (P.reference ? ` ${P.reference.note}` : '') });
}
$('projSave').addEventListener('click', () => {
  const name = M ? base() : `terrain-${ATools.slug(site.name || `${site.lat.toFixed(4)}-${site.lng.toFixed(4)}`)}-${SIZE}m`;
  saveBlob(name + '.atools-terrain', projectJson(), 'application/json');
});
$('projOpen').addEventListener('click', () => $('projFile').click());
// The same two on the results card (Export), where they stay in reach while the setup is folded to its strip.
$('projSave2').addEventListener('click', () => $('projSave').click());
$('projOpen2').addEventListener('click', () => $('projFile').click());
$('projFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try { await openProject(await f.text()); } catch (err) { console.error(err); $('projNote').textContent = err.why || 'The project could not be opened: ' + err.message; }
});
// The address follows the model (replaceState: no new history entry per change), so it can be copied at any time.
let hashT = 0;
function writeHash() { if (applying || AFTER) return; const h = '#' + linkHash(); if (h !== location.hash) history.replaceState(history.state, '', h); }
function queueHash() { clearTimeout(hashT); hashT = setTimeout(writeHash, 400); }
['click', 'change', 'input'].forEach(t => document.addEventListener(t, e => { if (!e.target.closest || !e.target.closest('#atToast, #q')) queueHash(); }, true));
async function openLink(h) {
  const P = stateFromHash(h); if (!P) return false;
  const big = +P.segs.size >= 3000, note = `Opened a shared link to ${P.site.name || 'a site'}. Your own files (parcel, underlay, reference model) are not in links.`;
  try { await applyState(P, { files: false, ask: big, note }); } catch (err) { console.error(err); $('projNote').textContent = 'The link could not be opened: ' + (err.why || err.message); }
  return true;
}
window.addEventListener('hashchange', () => { if (location.hash.slice(1) !== linkHash()) openLink(location.hash); });
$('share').addEventListener('click', async () => {
  clearTimeout(hashT); writeHash();
  const url = location.href;
  let done = false;
  try { await navigator.clipboard.writeText(url); done = true; } catch {
    const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
    try { done = document.execCommand('copy'); } catch {} t.remove();
  }
  ATools.toast((done ? 'Link copied.' : 'Copy the address in the address bar.') + ' It opens this site, size, layer and view. Your parcel, underlay and reference model are not in the link: use Save project (top of Export) for those.', 9000);
  ATools.track('terrain-model/share');
});

// ---------- Layout: setup steps, the results card, the ground layer picker ----------
const card = ATools.resultsCard('#results');
const sizeText = () => SIZE >= 1000 ? SIZE / 1000 + ' km' : SIZE + ' m';
// The setup panel folds to a strip of its steps once there is a model. The main action then says Rebuild, and is
// lit when a setting that the build reads (site, size, detail, data, shaping) differs from the model's.
const strip = ATools.panelStrip('.tool > .panel');
const BUILD_IDS = ['dBuild', 'dRoofs', 'dRoofGuess', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dPlaces', 'dHist', 'dBathy', 'dChm', 'dLod2', 'rPads', 'rBench', 'rChan', 'bDefH', 'bFloorH'];
const buildSig = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, DETAIL, segVal('ground'), ...BUILD_IDS.map(id => { const e = $(id); return !e ? null : e.type === 'checkbox' ? e.checked : e.value; })]);
let builtSig = null;
function buildState() {
  const b = $('build'), done = !!M && builtSig != null, dirty = done && buildSig() !== builtSig;
  $('buildLabel').textContent = done ? 'Rebuild' : 'Build model';
  b.classList.toggle('quiet', done && !dirty); b.classList.toggle('dirty', dirty);
  b.title = dirty ? 'A setting changed since the model was built: build it again' : done ? 'Build the same model again from the live data' : '';
}
['click', 'change', 'input'].forEach(t => document.addEventListener(t, () => setTimeout(buildState)));
function buildSum() { $('buildSum').textContent = `${sizeText()} · ${(document.querySelector('#detail button.on') || {}).textContent || ''}${segVal('ground') === 'bare' ? ' · bare ground' : ''}`.toLowerCase(); }
document.querySelectorAll('#size button, #detail button, #ground button').forEach(b => b.addEventListener('click', buildSum));
buildSum();
ATools.stepDone($('gSite'));
// Ground layer: the maps by category, each with its own legend as the icon. 'img:' rows are the imagery textures.
const GL = [
  ['terrain', 'Terrain', [['', 'Plain', 'The model in its own colours'], ['elev', 'Elevation', 'Equal height bands'], ['slope', 'Slope', 'Flat to steep, in %'], ['aspect', 'Aspect', 'The way each slope faces'], ['tri', 'Roughness', 'Smooth to rugged ground'], ['tpi', 'Ridges and valleys', 'Landform against its surroundings'], ['curv', 'Curvature', 'Crests and hollows']]],
  ['water', 'Water', [['wet', 'Wetness', 'Where water gathers (TWI)'], ['flood', 'Flood', 'Height above streams and water'], ['basins', 'Catchments', 'Where each drop drains to'], ['slr', 'Sea level rise', 'IPCC AR6, 2050 and 2100'], ['hist', 'Water history', 'Under water 1984–2021 (JRC)']]],
  ['veg', 'Vegetation', [['ndvi', 'Vegetation', 'NDVI, Sentinel-2'], ['lc', 'Land cover', 'Nine classes, by rule'], ['leaf', 'Evergreen and deciduous', 'Summer against winter'], ['chm', 'Tree height', 'Meta / WRI canopy, 1 m'], ['ndmi', 'Moisture', 'NDMI: leaves and soil'], ['ndwi', 'Water index', 'NDWI: open and wet ground'], ['ndbi', 'Built-up', 'NDBI: roofs, paving, rock'], ['wc', 'ESA WorldCover', '2021, compared with ours']]],
  ['change', 'Change', [['change', 'Change since 2017', 'New building, green lost or gained'], ['burn', 'Burn scars', 'Fires of the last year or two']]],
  ['sun', 'Sun & wind', [['sunh', 'Sun hours', 'Direct sun in the chosen season'], ['irr', 'Irradiation', 'Sun energy, clear sky'], ['wind', 'Wind exposure', 'Sheltered and exposed ground']]],
  ['img', 'Imagery', [['img:satlas', 'Satlas 2.5 m', 'Sentinel-2 2023, sharpened by AI'], ['img:s2', 'Sentinel-2', 'Latest clear summer scene, 10 m'], ['img:eox', 'EOX cloudless', 'Sentinel-2 mosaic of 2016'], ['img:oam', 'Aerial image', 'OpenAerialMap, where there is one']]],
];
const GL_ROWS = Object.fromEntries(GL.flatMap(([cat, , rows]) => rows.map(([k, name, desc]) => [k, { cat, name, desc }])));
// The icon is the map's own legend: a strip for continuous maps, squares for classes, the wheel for aspect,
// a water level in section for flood and sea level.
function glIcon(k) {
  const m = MAPS[k], base = m && (m.base || m.ramp), strip = cs => `<span class="gl-ico">${cs.map(c => `<i style="background:${c}"></i>`).join('')}</span>`;
  if (k === '') return strip([STYLE.clay.ground, STYLE.clay.build, STYLE.clay.ground]);
  if (k.startsWith('img:')) return strip({ 'img:satlas': ['#6a6f58', '#a39a80', '#d0c6ad', '#59624a'], 'img:s2': ['#5d6b4a', '#8a8a6a', '#b6a98a', '#6f7d5a'], 'img:eox': ['#6c7a55', '#9b9377', '#c4b89a', '#7d8a63'], 'img:oam': ['#7b7468', '#a49c8c', '#c9c0ae', '#8f8676'] }[k]);
  if (k === 'aspect') return `<span class="gl-ico wheel" style="background:conic-gradient(${base.slice(0, 8).concat(base[0]).join(',')})"></span>`;
  if (k === 'flood' || k === 'slr') return `<span class="gl-ico"><svg viewBox="0 0 34 22" preserveAspectRatio="none"><rect width="34" height="22" fill="#f1efe8"/><path d="M0 9 H34 V22 H0Z" fill="${base[1]}" opacity=".55"/><path d="M0 14 C7 14 9 6 15 6 C21 6 22 17 27 17 C30 17 32 12 34 11 V22 H0Z" fill="#c9b99a"/><path d="M0 9 H34" stroke="${base[0]}" stroke-width="1.5"/></svg></span>`;
  const cs = k === 'lc' ? LC_RAMP.atlas : k === 'wc' ? LC_RAMP.atlas.slice(0, 7) : base || [];
  if (['tpi', 'lc', 'leaf', 'wc', 'change', 'burn', 'basins'].includes(k)) return `<span class="gl-ico squares">${cs.slice(0, 6).map(c => `<i style="background:${c}"></i>`).join('')}</span>`;
  return strip(cs.filter(Boolean));
}
// What kind of data each map is: measured (read from a survey or an image), derived (computed from measured data),
// estimate (a rule, a model or a projection), or none for this site. The pill sits at the right of the row.
const GL_KIND = { elev: 'measured', 'img:s2': 'measured', 'img:eox': 'measured', 'img:oam': 'measured', ndvi: 'measured', ndmi: 'measured', ndwi: 'measured', ndbi: 'measured', hist: 'measured',
  slope: 'derived', aspect: 'derived', tri: 'derived', tpi: 'derived', curv: 'derived', wet: 'derived', flood: 'derived', basins: 'derived', sunh: 'derived', irr: 'derived', chm: 'derived', wc: 'derived',
  'img:satlas': 'estimate', lc: 'estimate', leaf: 'estimate', change: 'estimate', burn: 'estimate', wind: 'estimate', slr: 'estimate' };
const DQ_NAME = { measured: 'Measured', derived: 'Derived', estimate: 'Estimate', partial: 'Partial', none: 'No data' };
const DQ_TIP = { measured: 'Read from a survey, a satellite image or a mapped record', derived: 'Computed from measured data (the elevation model, the image)',
  estimate: 'A rule, a model or a projection: for early design; check on site', partial: 'Part measured, part estimated', none: 'No data for this site' };
const dqPill = k => `<span class="dq-pill ${k}" title="${DQ_TIP[k]}">${DQ_NAME[k]}</span>`;
function glKind(k) {
  if (!k) return null;
  if (!glHas(k)) return 'none';
  if (k === 'elev' && M && M.T.ground === 'bare' && !/lidar/.test(M.T.src)) return 'derived';   // GEM-15 / GEDTM30 are models of the bare ground
  return GL_KIND[k] || null;
}
// Is there data for this layer on this site? Rows without are dimmed (they still say why in the legend).
function glHas(k) {
  if (!M) return true;
  if (k === 'img:s2' || ['ndvi', 'ndmi', 'ndwi', 'ndbi', 'lc', 'change', 'burn'].includes(k)) return !!M.s2;
  if (k === 'leaf') return !!(M.s2 && M.s2w);
  if (k === 'chm') return !!M.chm;
  if (k === 'wc') return !!(M.lc && M.worldcover && M.worldcover.length);
  if (k === 'hist') return !!(M.hist && M.hist.any);
  if (k === 'slr') return !!M.sea;
  if (k === 'wind') return !!M.wind;
  return true;
}
const glOn = k => k.startsWith('img:') ? segVal('style') === 'sat' && $('satSrc').value === k.slice(4) : k ? $('mapOn').value === k : !$('mapOn').value && segVal('style') !== 'sat';
let glCat = null, lastStyle = 'clay';
// The legend and the sea level choice move under the chosen row; they are kept here while the rows are redrawn.
const LEG = $('legend'), SLRBOX = $('slrBox'), GL_HOME = $('glHome');
function glDraw() {
  const cur = $('mapOn').value, img = segVal('style') === 'sat' ? 'img:' + $('satSrc').value : null;
  if (!glCat) glCat = (GL_ROWS[cur] || GL_ROWS[img] || GL_ROWS['']).cat;
  $('glCats').innerHTML = GL.map(([cat, name, rows]) => `<button type="button" class="chip${cat === glCat ? ' on' : ''}" data-cat="${cat}">${name}<b>${rows.length}</b></button>`).join('');
  GL_HOME.append(SLRBOX, LEG);
  const rows = GL.find(g => g[0] === glCat)[2];
  $('glList').innerHTML = rows.map(([k, name, desc]) => `<button type="button" class="gl-row${glOn(k) ? ' on' : ''}${glHas(k) ? '' : ' off'}" data-k="${k}">${glIcon(k)}<span><b>${name}</b><small>${desc}</small></span>${glKind(k) ? dqPill(glKind(k)) : ''}</button>`).join('');
  const on = $('glList').querySelector(`.gl-row.on[data-k="${cur}"]`) || $('glList').querySelector('.gl-row.on');
  if (on && !on.dataset.k.startsWith('img:') && on.dataset.k) { const box = document.createElement('div'); box.className = 'gl-legend'; on.after(box); if (cur === 'slr') box.append(SLRBOX); box.append(LEG); }
  const name = cur ? GL_ROWS[cur] && GL_ROWS[cur].name : img ? GL_ROWS[img].name : 'Plain';
  ATools.foldSummary($('fGround'), name + (cur && img ? ' on ' + GL_ROWS[img].name : ''));
}
$('glCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { glCat = b.dataset.cat; glDraw(); } });
// A row turns its layer on; pressed again, off. The imagery and the maps take turns, unless "Maps over the imagery" is on.
$('glList').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  const k = b.dataset.k, was = glOn(k), over = $('glOver').checked;
  const set = (id, v) => { const el = $(id); if (el.value === v) return; el.value = v; el.dispatchEvent(new Event('change')); };
  const style = v => { const s = document.querySelector(`#style button[data-v="${v}"]`); if (s && !s.classList.contains('on')) s.click(); };
  if (k.startsWith('img:')) {
    if (was) style(lastStyle);
    else { set('satSrc', k.slice(4)); if (!over) set('mapOn', ''); style('sat'); }
  } else if (!k || was) { set('mapOn', ''); if (!k && segVal('style') === 'sat') style(lastStyle); }
  else { if (segVal('style') === 'sat' && !over) style(lastStyle); set('mapOn', k); }
  glDraw();
});
['mapOn', 'satSrc'].forEach(id => $(id).addEventListener('change', glDraw));
document.querySelectorAll('#style button').forEach(b => b.addEventListener('click', () => { if (b.dataset.v !== 'sat') lastStyle = b.dataset.v; setTimeout(glDraw); }));
// The lines shut show their interval; Show shows how many layers are on.
function foldSums() {
  const v = $('cInt').value, ci = v === 'auto' ? (M ? M.interval : 'auto') : +v;
  ATools.foldSummary($('fLines'), (ci ? `contours ${ci}${ci === 'auto' ? '' : ' m'}` : 'no contours') + ($('sFlow').checked ? ' · flow' : ''));
  const sw = [...document.querySelectorAll('#showList input')];
  ATools.foldSummary($('fShow'), `${sw.filter(i => i.checked).length} of ${sw.length}`);
}
['cInt', 'sFlow'].forEach(id => $(id).addEventListener('change', foldSums));
document.querySelectorAll('#showList input').forEach(i => i.addEventListener('change', foldSums));
glDraw(); foldSums();
// After a build: the card with the site, the view tools, the done steps.
function layoutAfterBuild() {
  const T = M.T, nb = M.buildings.filter(b => !b.wall && !b.bridge).length;
  $('rcTitle').textContent = M.site.name || `${M.site.lat.toFixed(4)}, ${M.site.lng.toFixed(4)}`;
  $('rcMeta').textContent = `${Math.round(T.min).toLocaleString('en-US')}–${Math.round(T.max).toLocaleString('en-US')} m · ${nb.toLocaleString('en-US')} bldgs`;
  const first = $('results').hidden; card.open(true); if (first) card.show('layers');
  ['viewTools', 'viewHint'].forEach(id => { $(id).hidden = false; });
  ATools.stepDone($('gData')); ATools.stepDone($('gShape'));
  glDraw(); foldSums(); queueHash();
}
function filesStep() { ATools.stepDone($('gFiles'), !!(PARCEL || REF || UNDER || OWN)); }

$('build').onclick = async () => {
  pick.atFull && pick.atFull(false);
  const P = AFTER; AFTER = null; await build();
  if (P && M) { applying = true; try { afterState(P, false); } finally { applying = false; queueHash(); } }   // a large shared model: its layer and view
};
window.TM = { askLate: () => askRebuild(BUILD_ID, DATA.v.osm.v, dataKey()), wallShell, editable, printParts, printPreview, printFont, printBodies, buildingGroups, groupBuildings, pieceOf, togglePrint, laserBlocks, printOpts, printNote, print3mf, hitAt, infoAt, get lastMeasure() { return M && M.lastMeasure; }, get camera() { return camera; }, get controls() { return controls; }, requestRender: () => requestRender(), projectJson, openProject, loadRef, get REF() { return REF; }, get UNDER() { return UNDER; }, get applying() { return applying; }, linkHash, openLink, get M() { return M; }, get SEL() { return SEL; }, get edits() { return Object.fromEntries(ED.h); }, setHeight, undoEdit, resetEdits, build, exportScene, planSvg, planPng, get names() { return NAMES.map(n => ({ name: n.p.name, t: n.t, x: n.p.x, y: n.p.y, box: [n.x0, n.y0, n.x1, n.y1] })); }, laser, blockSheets, blockCsv, blockStl, laserFiles, get print() { return [...PRINT]; }, get pickLayer() { return pickLayer; }, explode, get parts() { return parts; }, printStl, geoJson, geoTiff, paint, setView, scene, renderer, sun, get camera() { return camera; } };
// A shared link (#at=…) opens its model; without one the site the other tools keep is used, as before.
if (location.hash.length > 1) openLink(location.hash);
