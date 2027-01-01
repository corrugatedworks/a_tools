// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: loads the data and builds the model; sources that did not answer; coverage of the building outlines. The list of parts is in ../app.js.
import './site.js';   // first, so that the parts run in the order of ../app.js
import { $, AREA, DETAIL, M, picking, prog, progress, segVal, setM, site, SIZE, step, stepNote } from './site.js';
import './paint.js';
import { buildScene, drawRose, updateSun } from './view.js';
import { applyEdits, ED, escH, forgetLine, sameSite } from './inspect.js';
import { dataQuality, legend, repaint, report } from './report.js';
import { CUT, encode, m2, setCut, sized, tooBig } from './area.js';
import './export.js';
import { shape } from './shape.js';
import { beside } from './beside.js';
import { printNote } from './print3d.js';
import { scaleOptions } from './drawing.js';
import { pickMode, pickOutline } from './laser.js';
import { OWN, ownNoteText, parcelLocal } from './files.js';
import { buildSig, buildState, builtSig, eta, layoutAfterBuild, panel, setBuiltSig } from './layout.js';
import { ic, msg } from './frame.js';
import { buildingsOf, FORM, placeForms } from './forms.js';
import { placeMine } from './mine.js';
import { placeReady, readyCredit } from './ready.js';
import { readyNote, startReady } from './readyview.js';
import { setGround } from './water.js';

// ---------- Water history (JRC Global Surface Water occurrence tiles, z13) ----------
async function waterHistory(o, half, size = 512) {
  const z = 13, Lc = ATUtm.local(o), a = Lc.ll(-half, -half), b = Lc.ll(half, half);
  const X0 = Math.floor(ATTerrain.tx(a.lng, z)), X1 = Math.floor(ATTerrain.tx(b.lng, z)), Y0 = Math.floor(ATTerrain.ty(b.lat, z)), Y1 = Math.floor(ATTerrain.ty(a.lat, z));
  if ((X1 - X0 + 1) * (Y1 - Y0 + 1) > 30) throw new Error('too many tiles');
  const tiles = new Map();
  await Promise.all([...Array((X1 - X0 + 1) * (Y1 - Y0 + 1))].map(async (_, k) => {
    const x = X0 + k % (X1 - X0 + 1), y = Y0 + Math.floor(k / (X1 - X0 + 1));
    const get = () => fetch(`https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/${z}/${x}/${y}.png`).then(r => { if (r.status === 429 || r.status >= 500) throw new Error('tile ' + r.status); return r; });
    const r = await get().catch(() => new Promise(t => setTimeout(t, 700)).then(get));   // busy or cut off: asked once more, never taken for dry land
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
function endWait() { $('build').disabled = false; $('progress').hidden = $('load').hidden = true; panel(); }
export function stopBuild() {
  if (!$('build').disabled) return;
  BUILD_ID++; if (SHAPING) SHAPING.stop(); endWait(); msg('Stopped.', M ? 'Your last model is still here.' : 'Nothing was built. Change the place or try again.', { ic: 'info' });
}
const lineInBox = (pts, h) => pts.some(([x, y]) => Math.abs(x) <= h && Math.abs(y) <= h);
// The answers of the last build, step by step: a retry or the update with a late OpenStreetMap answer builds again
// from these and asks only for the steps being redone (DATA.v[step] = { v: the value, state, note }).
export let DATA = null, BUILD_ID = 0;
let SHAPING = null;   // the work of the build that runs beside the page
const DATA_IDS = ['dBuild', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dHist', 'dPlaces', 'dChm', 'dLod2'];
export const dataKey = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, DETAIL, segVal('ground'), ...DATA_IDS.map(id => $(id).checked)]);
// opts.redo: a Set of step keys to fetch again (the others are taken from DATA); opts.late: the OpenStreetMap answer that
// came after a stand-in build (used instead of asking again).
export async function build(opts = {}) {
  if (tooBig(AREA)) return msg(`This area is ${sized(m2(AREA))}.`, 'A model can be at most 25 km². Make the area smaller to build it.', { warn: 1, id: 'area' });
  if (!ATools.getSite()) ATools.setSite(site);   // the first place, by chance: once it is built it is the site for the other tools too
  const myId = ++BUILD_ID, key0 = dataKey(), reuse = (opts.redo || opts.late) && DATA && DATA.key === dataKey() ? DATA.v : null, redo = opts.redo || new Set(), store = {};
  const run = (k, fn, keys = [k]) => {
    const old = reuse && reuse[k];
    if (old && !redo.has(k)) { keys.forEach(x => step(x, old.state[x], old.note[x])); store[k] = old; return Promise.resolve(old.v); }
    return fn().then(v => { store[k] = { v, state: Object.fromEntries(keys.map(x => [x, prog[x]])), note: Object.fromEntries(keys.map(x => [x, stepNote[x]])) }; return v; });
  };
  if (SHAPING) SHAPING.stop(); hideNote();
  const zoned = ATSun.zone(site.lat, site.lng);   // the clocks of the place, for the sun
  const sig = buildSig(), o = { ...site }, area = AREA, half = ATools.clampHalf(SIZE / 2, ATools.MAX_DRAWN), want = { b: $('dBuild').checked, r: $('dRoads').checked, w: $('dWater').checked, t: $('dTrees').checked, s: $('dSat').checked, h: $('dHist').checked, sea: $('water').value === 'bed', p: $('dPlaces').checked };
  $('build').disabled = true; $('status').textContent = '';
  // The title gives the area: the size chosen is the side of the square.
  progress('Building the model', eta()[1]); panel();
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
  const chm = wantChm ? run('chm', () => ATCanopy.load(o, half, proxy || ATCanopy.MIRROR, { onStep: s => step('chm', 'run', s) }).then(r => { step('chm', 'ok', `${r.res.toFixed(1)} m grid · ${r.tiles} tile${r.tiles > 1 ? 's' : ''}${r.via === 'proxy' ? ' · proxy' : ''}${fewTrees(r) ? ' · hardly any trees of 2 m or more' : ''}`); return r; }, e => { if (e.none) step('chm', 'skip', 'no data for this place'); else step('chm', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  if (want.sea) step('bathy', 'run', 'after the map data'); else step('bathy', 'skip', 'off');
  // The sea floor is read only where the square has sea (known once the map data is in); inland it is skipped.
  const coast = e => e.tags && (e.tags.natural === 'coastline' || e.tags.water === 'sea');
  const hasSea = (a, v) => (!!a && a.elements.some(coast)) || (!!v && !(a && !a.failed.includes('rest')) && (v.sea.length > 0 || v.elements.some(e => coast(e) && !(e.tags['overture:cover'] && a && a.elements.length))));
  const bathy = want.sea ? run('bathy', () => Promise.all([osm, ovt]).then(([a, b]) => {
    if (!hasSea(a, b)) { step('bathy', 'skip', 'no sea in this square'); return null; }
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
  try { T0 = await dem; } catch (e) { $('status').textContent = 'Could not load the elevation. ' + (e.why || 'Try again in a minute.'); if (myId !== BUILD_ID) return; endWait(); msg('The ground could not be loaded.', e.why || 'Try again in a minute.', { warn: 1, links: [['Try again', () => build()]] }); return; }
  if (myId !== BUILD_ID) return;   // stopped
  // Roof shapes from a national LoD2 model (3DBAG in the Netherlands), up to 1 km squares; the row shows only there.
  const lodA = ATOpen.national(o).find(a => a.buildings3d), wantLod = !!(lodA && want.b && $('dLod2').checked);
  if ($('p-lod2')) $('p-lod2').hidden = !lodA;
  if (wantLod && SIZE > 1000) step('lod2', 'skip', 'up to 1 km squares');
  else if (wantLod) step('lod2', 'run'); else step('lod2', 'skip', 'off');
  const lod = wantLod && SIZE <= 1000 ? run('lod2', () => lodA.buildings3d(o, half, { onStep: s => step('lod2', 'run', s) }).then(r => { step('lod2', 'ok', `${r.buildings.length.toLocaleString('en-US')} buildings${r.failed ? ` · ${r.failed} pages not read` : ''}`); return r; }, e => { step('lod2', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  const [jo, OV, G, S2, H, W, BA, WD, WI, CH, LB, SRF] = await Promise.all([osm, ovt, ghsl, s2, hist, s2w, bathy, wd, wind, chm, lod, srf, zoned]);
  if (myId !== BUILD_ID) return;
  // The long part: shaped beside the page, so that the page answers meanwhile and Stop works at once.
  const own = OWN && OWN.items && OWN.items.length ? { items: OWN.items, only: $('ownOnly').checked } : null, on = id => $(id).checked;
  SHAPING = beside('shape', [{ o, half, area, SIZE, want, T0, S2, W, BA, WD, CH, LB, OWN: own, G: ATGhsl.still(G), SRF: ATGhsl.still(SRF), OV: OV && { elements: OV.elements, sea: OV.sea, places: OV.places }, jo: jo && { elements: jo.elements, osm3s: jo.osm3s, failed: jo.failed },
    set: { bench: on('rBench'), pads: on('rPads'), roofs: on('dRoofs'), guess: on('dRoofGuess'), defH: +$('bDefH').value || 9, floorH: +$('bFloorH').value || 3 } }],
    (...a) => { if (myId === BUILD_ID) step(...a); }, shape);
  let R; try { R = await SHAPING.done; } catch (e) { if (myId !== BUILD_ID) return; console.error(e); endWait(); $('status').textContent = 'The model could not be built.'; msg('The model could not be built.', 'Please try again, or choose a smaller area.', { warn: 1, links: [['Try again', () => build()]] }); return; }
  if (myId !== BUILD_ID) return;
  const { T, Tx, Tn, A, rep, lay, buildings, trees } = R, j = R.mapped; setCut(area, half);
  if (!sameSite(ED.site, o)) { ED.h.clear(); FORM.of.clear(); $('ready').value = ''; forgetLine(); }
  ED.site = { lat: o.lat, lng: o.lng };
  setM({ site: o, half, area: CUT ? area : null, T, Tx, ground: { surface: { T, Tx }, bed: R.bed }, floor: R.floor, water: 'surface', bathy: null, eased: R.eased, works: R.works, T0: Tn, sea: R.seaMask, A, rep, cache: {}, lay, buildings, trees, cover: ATLand.coverOf(R.cover), outlineCover: R.outlineCover, s2: S2, s2w: W, lc: R.lc, extra: {}, landmarks: R.landmarks, chm: CH, chmNote: R.chmNote, lod2: R.lod2, roofs: R.roofN, forms: R.forms, hist: H, ghsl: G, places: R.places, wind: WI, sw: {}, parcel: parcelLocal(o), heritage: WD || [], standIn: !!(jo && jo.fallback), worldcover: OV ? OV.landCover : [], osmTime: R.osmTime, from: R.from, overture: OV ? OV.release : '', built: new Date(), mapSrc: mapSource(jo, OV), failed: failedSteps(store, jo), groups: R.groups });
  M.interval = autoInterval(rep.relief);
  placeForms(); if ($('water').value === 'bed') setGround('bed'); placeReady(); placeMine(); applyEdits();
  buildScene();
  step('assemble', 'ok', `${buildingsOf(M.buildings).length.toLocaleString('en-US')} buildings · ${trees.length.toLocaleString('en-US')} trees`);
  report(); legend(); scaleOptions(true); updateSun(); drawRose(); printNote();
  try { layoutAfterBuild(opts.stay); } catch (e) { console.error(e); }   // never leave the progress card up
  document.querySelectorAll('[data-x]').forEach(b => b.disabled = false); $('lExplode').disabled = false; $('lExplode').checked = false; $('lExpBox').hidden = true; $('xPreview').disabled = false; $('xPreview').checked = false; $('printPrevNote').hidden = true;
  pickOutline(); if (picking) pickMode(false);
  const osmGone = needOsm && (!jo || jo.failed.length), miss = [j || !needOsm ? '' : 'OpenStreetMap and Overture', S2 || !want.s ? '' : 'Sentinel-2'].filter(Boolean);
  $('status').textContent = `Model ready.` + (osmGone && OV ? ' OpenStreetMap did not answer, so roads, water and land cover come from Overture Maps.' : '') +
    (miss.length ? ` ${miss.join(' and ')} could not be loaded, so the model has less detail. Press "Build again" to try again.` : '') +
    (jo && jo.fallback ? ` OpenStreetMap was busy, so roads, water and land cover come from ${jo.fallback === 'overture' ? 'Overture' : 'OpenFreeMap'}${jo.forts === 'missing' ? '; castle walls, towers and bridges need OpenStreetMap itself and are missing: press "Build again" in a minute' : ''}.` : '');
  endWait();
  if (OWN) $('ownNote').textContent = ownNoteText();
  setBuiltSig(sig); buildState();
  DATA = { key: key0, v: store };
  if (myId === BUILD_ID) { watchOsm(myId, jo, key0); startReady(); }
  ATools.track('terrain-model/build/' + SIZE);
}
export const tick = () => new Promise(r => setTimeout(r, 0));
// ---------- Sources that did not answer: a note in the corner, Retry, and the late OpenStreetMap answer ----------
export const SHORT = { dem: 'Elevation', osm: 'OpenStreetMap', ovt: 'Overture Maps', ghsl: 'Building heights (GHSL)', ghsls: 'Satellite built-up data', s2: 'Sentinel-2 summer', s2w: 'Sentinel-2 winter', hist: 'Water history', bathy: 'Sea floor', chm: 'Tree heights', lod2: '3DBAG roofs', wind: 'Wind', wd: 'Listed buildings (Wikidata)' };
// What a source that did not answer leaves out of the model, in plain words (the note on the model and the report).
const FAIL_WHY = { dem: 'The elevation data could not be loaded, so there is no ground.', osm: 'OpenStreetMap could not be loaded completely, so some roads, water, land cover or buildings may be missing.',
  ovt: 'Overture Maps could not be loaded, so buildings that OpenStreetMap lacks are missing.', ghsl: 'The satellite building heights could not be loaded, so buildings get a usual height for their kind.',
  ghsls: 'The satellite data for built-up land could not be loaded, so I cannot tell you if buildings are missing here.', s2: 'The summer satellite picture could not be loaded, so there is no land cover or vegetation from it.',
  s2w: 'The winter satellite picture could not be loaded, so evergreen and deciduous trees cannot be told apart.', hist: 'The water history could not be loaded, so the map of past water is missing.',
  bathy: 'The sea floor data could not be loaded, so the sea stays flat.', chm: 'The tree heights could not be loaded, so trees get a usual height.', lod2: 'The 3D roof data could not be loaded, so the buildings have flat roofs.',
  wind: 'The wind data could not be loaded, so there is no wind rose.', wd: 'The list of historic buildings could not be loaded, so the landmarks have no heights from Wikidata.' };
export const failText = k => k === 'wd' && M && M.heritage && M.heritage.partial ? 'A part of the list of historic buildings could not be loaded, so some landmarks may have no height from Wikidata.' : FAIL_WHY[k] || `${SHORT[k] || k} could not be loaded.`;
// Where the roads, water, land cover and buildings of the model came from.
function mapSource(jo, OV) {
  if (jo && jo.fallback) return jo.fallback === 'overture' ? 'Overture stand-in' : 'OpenFreeMap stand-in';
  if (jo && !jo.failed.length) return 'OpenStreetMap';
  if (jo) return OV ? 'OpenStreetMap (part) and Overture' : 'OpenStreetMap (part)';
  return OV ? 'Overture stand-in' : 'none';
}
// ---------- Do the building outlines cover the built-up land? (satellite built-up surface against the footprints) ----------
export const COVER_LOW = 0.5;   // below this share the outlines are called incomplete
export const coverShare = () => M && M.outlineCover && M.outlineCover.share != null ? M.outlineCover.share : null;
const coverLow = () => coverShare() != null && coverShare() < COVER_LOW;
// "About 38 % of the built-up area has a building outline" (and for almost none, in other words).
export const coverSentence = () => coverShare() < 0.02 ? 'Hardly any of the built-up area has a building outline' : `About ${Math.round(100 * coverShare())} % of the built-up area has a building outline`;
// The short note on the model view; empty when the outlines are good enough or could not be checked.
const coverNote = () => !coverLow() ? '' : coverShare() < 0.02 ? `Many buildings are missing here. Hardly any of the built-up area has building outlines in ${M.outlineCover.from}.` : `Some buildings are missing here. Only about ${Math.round(100 * coverShare())} % of the built-up area has building outlines in ${M.outlineCover.from}.`;
// The credit for outlines from your file and for ready-made 3D models, empty when the model has none.
export const ownCredit = () => [M && M.from && M.from.ownBuildings ? `Building outlines from your file${OWN ? ' (' + OWN.name + ')' : ''}` : '', readyCredit()].filter(Boolean).join('. ');
// Under 1 % of the area has trees of 2 m or more, by the measured heights.
export const fewTrees = c => !!c && c.tall < 0.01;
// One clause for the notes of exports and sheets, so a printed or exported model does not pass for complete.
export const coverClause = () => !coverLow() ? '' : coverShare() < 0.02 ? 'Building outlines are missing here: hardly any of the built-up area has one' : `Building outlines are incomplete here: about ${Math.round(100 * coverShare())} % of the built-up area has one`;
// The switch for the layer that shows where the outlines are missing.
export function gapSwitch() {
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
export let LATE = null, lateHidden = false;
let noteTimer = 0, noteState = { osmT0: 0, msg: '', failed: [], cover: '' };
function hideNote() { clearInterval(noteTimer); noteState = { osmT0: 0, msg: '', failed: [], cover: '' }; $('dataNote').hidden = true; }
let whichOpen = false, failHidden = '';
export function renderNote() {
  const el = $('dataNote'), n = noteState, rows = [], link = (attr, t, c = 'link') => `<button type="button" class="${c}" ${attr}>${t}</button>`;
  const card = (icon, title, text, links = '', close = '', cls = '') => rows.push(`<div class="m ${cls}">${icon}<div><b>${title}</b><p>${text}</p>${links}</div>${close ? `<button type="button" class="ib" ${close} aria-label="Close">${ic('x')}</button>` : ''}</div>`);
  if (n.osmT0) { const t = Math.round((Date.now() - n.osmT0) / 1000); card('<i class="spin"></i>', 'Waiting for OpenStreetMap', `Until it answers, the model uses data from other maps. ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); }
  if (LATE && !lateHidden) card(ic('info'), 'The data from OpenStreetMap has arrived.', 'The model still uses the data from other maps.', link('data-late="use"', 'Use the OpenStreetMap data'), 'data-late="hide" title="You can still take the data from the report"');
  if (n.msg) card(ic('info'), escH(n.msg), '', n.again && n.again.length ? link(`data-retry="${n.again.join()}"`, 'Retry') : '', 'data-note="msg"');
  const r = readyNote(); if (r) card(ic('info'), r.title, r.text, r.links.map(([a, t]) => link(a, t)).join(' '), 'data-ready="hide"');
  if (n.cover) card(ic('info'), n.cover.match(/^[^.]+\./)[0], escH(n.cover.replace(/^[^.]+\. /, '')) + ' If you have the outlines, you can add them from a file under Place, Your own file.',
    M && M.outlineCover && M.outlineCover.gap.length ? link('data-gap="show"', $('sGap').checked ? 'Hide' : 'Show where') : '', 'data-gap="dismiss"', 'w slim');
  const f = n.failed, one = k => `<p>${escH(failText(k))} ${link(`data-retry="${k}"`, 'Retry', 'quiet')}</p>`;
  if (f.length && failHidden !== f.join()) card(ic('info'), f.length === 1 ? 'One data source did not answer.' : `${f.length} sources did not answer.`, 'The model has less detail.', `<details id="noteWhich"${whichOpen || f.length === 1 ? ' open' : ''}><summary>What is missing${ic('chev')}</summary>${f.map(one).join('')}</details>` + (f.length > 1 ? link(`data-retry="${f.join()}"`, 'Try all again') : ''), 'data-note="failed"', 'w');
  el.innerHTML = rows.join(''); el.hidden = !rows.length;
  if ($('noteWhich')) $('noteWhich').addEventListener('toggle', e => { whichOpen = e.target.open; });
  if (!n.osmT0) clearInterval(noteTimer);
}
async function retrySteps(keys) {
  if (!M || $('build').disabled) return;
  const was = M, before = facts();
  await build({ redo: new Set(keys) });
  if (M === was) return;   // stopped, or it failed
  noteState.msg = retryText(keys, before, facts()); noteState.again = keys.filter(k => noteState.failed.includes(k));
  if (noteState.failed.every(k => noteState.again.includes(k))) failHidden = noteState.failed.join();   // said once, with its button
  renderNote(); $('status').textContent = noteState.msg;
}
// What the model holds, to say what a Retry changed.
const facts = () => ({ n: buildingsOf(M.buildings).length, heights: new Map(M.buildings.map(b => [String(b.outer[0]), +(b.z1 - b.z0).toFixed(1)])), trees: M.trees.length, measured: M.trees.filter(t => t.measured).length,
  named: (M.heritage || []).length, roofs: M.lod2 ? M.lod2.n : 0, s2: !!M.s2, s2w: !!M.s2w, wind: !!M.wind, hist: !!M.hist, sea: !!M.floor, cover: !!M.outlineCover, map: M.mapSrc });
function retryText(keys, a, b) {
  const many = (n, one, more) => `${Math.abs(n).toLocaleString('en-US')} ${Math.abs(n) === 1 ? one : more}`, list = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
  const waiting = keys.includes('osm') && !!noteState.osmT0, still = keys.filter(k => (M.failed || []).includes(k) && !(k === 'osm' && waiting)), answered = keys.filter(k => !still.includes(k) && !(k === 'osm' && waiting));
  const d = [], more = (x, one, many_) => { if (x) d.push(`${many(x, one, many_)} ${x > 0 ? 'more' : 'fewer'}`); };
  more(b.n - a.n, 'building', 'buildings');
  const high = [...b.heights].filter(([k, h]) => a.heights.has(k) && a.heights.get(k) !== h).length; if (high) d.push(`${many(high, 'building has', 'buildings have')} a new height`);
  more(b.trees - a.trees, 'tree', 'trees');
  if (b.measured > a.measured) d.push(`${many(b.measured - a.measured, 'more tree has', 'more trees have')} a measured height`);
  if (b.named > a.named) d.push(`${many(b.named - a.named, 'more historic building is', 'more historic buildings are')} known`);
  if (b.roofs > a.roofs) d.push(`${many(b.roofs - a.roofs, 'more building has', 'more buildings have')} a measured roof`);
  if (b.map !== a.map) d.push(`the map data now comes from ${b.map}`);
  for (const [k, t] of [['s2', 'the summer satellite picture is there'], ['s2w', 'the winter satellite picture is there'], ['wind', 'there is a wind rose'], ['hist', 'the water history is there'], ['sea', 'the sea floor is there'], ['cover', 'missing buildings can be checked']]) if (b[k] && !a[k]) d.push(t);
  const parts = [];
  if (answered.length) parts.push(`${list(answered.map(k => SHORT[k] || k))} answered this time${d.length ? `: ${list(d)}` : ', but nothing in the model changed'}`);
  if (still.length) parts.push(`${list(still.map(k => SHORT[k] || k))} still did not answer${!answered.length && !d.length ? ', so the model has not changed' : ''}`);
  if (waiting) parts.push('OpenStreetMap has not answered yet and is still being asked');
  if (!answered.length && d.length) parts.push(list(d));
  return parts.join('; ') + '.';
}
export const osmWaiting = () => !!noteState.osmT0;
function useLate() {
  if (!LATE || $('build').disabled) return;
  if (dataKey() !== LATE.key) { msg('You changed the place or the settings after this model was built.', 'Build the model again to load new data from OpenStreetMap.', { ic: 'info', ms: 9000 }); return; }
  const j = LATE.j; LATE = null; build({ late: j });
}
document.addEventListener('click', e => { const g = e.target.closest && e.target.closest('[data-gap]'), l = e.target.closest && e.target.closest('[data-late]'), x = e.target.closest && e.target.closest('[data-note]');
  if (x) { if (x.dataset.note === 'msg') noteState.msg = ''; else failHidden = noteState.failed.join(); renderNote(); return; }
  if (l) { if (l.dataset.late === 'use') useLate(); else { lateHidden = true; renderNote(); } return; }
  // The button turns the colour of the missing buildings on and off; closing the note turns it off too.
  if (g) { const show = g.dataset.gap === 'show', was = $('sGap').checked; $('sGap').checked = show && !was; if (!show) noteState.cover = ''; if ($('sGap').checked !== was) repaint();
    renderNote(); const again = show && document.querySelector('#dataNote [data-gap="show"]'); if (again) again.focus({ preventScroll: true }); return; }
  const b = e.target.closest && e.target.closest('[data-retry]'); if (b) retrySteps(b.dataset.retry.split(',')); });
// After a build: show what did not answer, and follow the stand-in's OpenStreetMap request until it answers or gives up.
function watchOsm(id, jo, key0) {
  failHidden = ''; whichOpen = false;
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
      if (!j) { noteState.msg = 'OpenStreetMap did not answer. The model keeps the data from other maps.'; noteState.again = null; failHidden = ''; noteState.failed = [...new Set([...noteState.failed, 'osm'])]; if (M) { M.failed = noteState.failed.slice(); dataQuality(); } renderNote(); return; }
      noteState.msg = ''; renderNote(); askRebuild(id, j, key0);
    });
  }
  renderNote();
}
// It is no longer a source that did not answer.
function osmArrived() { noteState.failed = noteState.failed.filter(k => k !== 'osm'); M.failed = (M.failed || []).filter(k => k !== 'osm'); dataQuality(); }
// OpenStreetMap answered after the model was built from the stand-in: never replace the model without asking.
export function askRebuild(id, j, key0) {
  if (dataKey() !== key0) { msg('OpenStreetMap answered for the earlier place or settings.', 'Build again to use it.', { ic: 'info', ms: 8000 }); hideNote(); return; }
  const changed = builtSig != null && buildSig() !== builtSig;
  const d = document.createElement('dialog'); d.className = 'tm-ask'; d.id = 'osmAsk';
  d.innerHTML = `<p><b>The data from OpenStreetMap has arrived.</b> Would you like to rebuild the model with it?</p><p class="hint">${changed ? 'You have changed some settings since this model was built. They will be used too. ' : ''}This is quick, because only the map data changes. If you keep the model as it is, you can use the new data later from the Report tab.</p><div class="row"><button type="button" class="btn" data-a="no">Keep this model</button><button type="button" class="btn primary" data-a="yes">Rebuild with OpenStreetMap</button></div>`;
  LATE = { j, key: key0 }; lateHidden = false; osmArrived();
  const close = yes => { d.close(); d.remove(); if (id !== BUILD_ID) return; if (yes) useLate(); renderNote(); dataQuality(); };
  d.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-a]'); if (a) close(a.dataset.a === 'yes'); });
  d.addEventListener('cancel', e => { e.preventDefault(); close(false); });
  document.body.appendChild(d); d.showModal();
}
let PIN = null;   // scenes and releases of an opened project, used by the next build
function autoInterval(relief) { for (const c of [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200]) if (relief / c <= 45) return c; return 250; }
export const contourInterval = () => { const v = $('cInt').value; return v === 'auto' ? M.interval : +v; };

// For the other parts: an imported name can be read there but not assigned.
export function setPin(v) { PIN = v; }
