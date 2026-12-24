// Site Model: loads the data and builds the model; sources that did not answer; coverage of the building outlines. The list of parts is in ../app.js.
import './site.js';   // first, so that the parts run in the order of ../app.js
import { $, AREA, DETAIL, M, picking, prog, progress, segVal, setM, site, SIZE, step, stepNote } from './site.js';
import { mergeLod2 } from './paint.js';
import { buildScene, drawRose, updateSun } from './view.js';
import { applyEdits, ED, escH, sameSite } from './inspect.js';
import { dataQuality, legend, repaint, report } from './report.js';
import { cutLine, cutPolys, cells, encode, inCut, lowHigh, many, nodes, setCut, wholeIn } from './area.js';
import { clipToSquare, groupBuildings } from './export.js';
import { printNote } from './print3d.js';
import { scaleOptions } from './drawing.js';
import { pickMode, pickOutline } from './laser.js';
import { isOwn, OWN, ownNoteText, parcelLocal, withOwnBuildings } from './files.js';
import { buildSig, buildState, builtSig, eta, layoutAfterBuild, panel, setBuiltSig } from './layout.js';
import { ic, msg } from './frame.js';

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
function endWait() { $('build').disabled = false; $('progress').hidden = $('load').hidden = true; panel(); }
export function stopBuild() {
  if (!$('build').disabled) return;
  BUILD_ID++; endWait(); msg('Stopped.', M ? 'Your last model is still here.' : 'Nothing was built. Change the place or try again.', { ic: 'info' });
}
const lineInBox = (pts, h) => pts.some(([x, y]) => Math.abs(x) <= h && Math.abs(y) <= h);
// The answers of the last build, step by step: a retry or the update with a late OpenStreetMap answer builds again
// from these and asks only for the steps being redone (DATA.v[step] = { v: the value, state, note }).
export let DATA = null, BUILD_ID = 0;
const DATA_IDS = ['dBuild', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dHist', 'dBathy', 'dPlaces', 'dChm', 'dLod2'];
export const dataKey = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, DETAIL, segVal('ground'), ...DATA_IDS.map(id => $(id).checked)]);
// opts.redo: a Set of step keys to fetch again (the others are taken from DATA); opts.late: the OpenStreetMap answer that
// came after a stand-in build (used instead of asking again).
export async function build(opts = {}) {
  if (!ATools.getSite()) ATools.setSite(site);   // the first place, by chance: once it is built it is the site for the other tools too
  const myId = ++BUILD_ID, key0 = dataKey(), reuse = (opts.redo || opts.late) && DATA && DATA.key === dataKey() ? DATA.v : null, redo = opts.redo || new Set(), store = {};
  const run = (k, fn, keys = [k]) => {
    const old = reuse && reuse[k];
    if (old && !redo.has(k)) { keys.forEach(x => step(x, old.state[x], old.note[x])); store[k] = old; return Promise.resolve(old.v); }
    return fn().then(v => { store[k] = { v, state: Object.fromEntries(keys.map(x => [x, prog[x]])), note: Object.fromEntries(keys.map(x => [x, stepNote[x]])) }; return v; });
  };
  hideNote();
  const sig = buildSig(), o = { ...site }, area = AREA, half = ATools.clampHalf(SIZE / 2), want = { b: $('dBuild').checked, r: $('dRoads').checked, w: $('dWater').checked, t: $('dTrees').checked, s: $('dSat').checked, h: $('dHist').checked, sea: $('dBathy').checked, p: $('dPlaces').checked };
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
  try { T0 = await dem; } catch (e) { $('status').textContent = 'Could not load the elevation. ' + (e.why || 'Try again in a minute.'); if (myId !== BUILD_ID) return; endWait(); msg('The ground could not be loaded.', e.why || 'Try again in a minute.', { warn: 1, links: [['Try again', () => build()]] }); return; }
  if (myId !== BUILD_ID) return;   // stopped
  // Roof shapes from a national LoD2 model (3DBAG in the Netherlands), up to 1 km squares; the row shows only there.
  const lodA = ATOpen.national(o).find(a => a.buildings3d), wantLod = !!(lodA && want.b && $('dLod2').checked);
  if ($('p-lod2')) $('p-lod2').hidden = !lodA;
  if (wantLod && SIZE > 1000) step('lod2', 'skip', 'up to 1 km squares');
  else if (wantLod) step('lod2', 'run'); else step('lod2', 'skip', 'off');
  const lod = wantLod && SIZE <= 1000 ? run('lod2', () => lodA.buildings3d(o, half, { onStep: s => step('lod2', 'run', s) }).then(r => { step('lod2', 'ok', `${r.buildings.length.toLocaleString('en-US')} buildings${r.failed ? ` · ${r.failed} pages not read` : ''}`); return r; }, e => { step('lod2', 'fail', e.why || 'not reached'); return null; })) : Promise.resolve(null);
  const [jo, OV, G, S2, H, W, BA, WD, WI, CH, LB, SRF] = await Promise.all([osm, ovt, ghsl, s2, hist, s2w, bathy, wd, wind, chm, lod, srf]);
  if (myId !== BUILD_ID) return;
  const j = want.b ? withOwnBuildings(mergeSources(jo, OV, o, half), o, half) : mergeSources(jo, OV, o, half);
  await tick();

  // Layers from OSM.
  step('shape', 'run'); setCut(area, half);
  const lay = j ? ATLand.parse(j, o, half) : { roads: [], rails: [], waterways: [], water: [], coast: [], cover: [], trees: [], rows: [], sea: [], metro: [] };
  if (j && !lay.sea.length && j.sea.length) { const Lc = ATUtm.local(o), P = r => r.map(([lng, lat]) => Lc.xy(lat, lng)); lay.sea = j.sea.map(pg => ({ outer: P(pg.outer), holes: pg.holes.map(P) })); }
  if (!want.r) { lay.roads = []; lay.rails = []; }
  if (!want.w) { lay.water = []; lay.waterways = []; lay.sea = []; }
  if (!want.t) { lay.trees = []; lay.rows = []; }
  // Sea: flat at sea level (some elevation tiles carry the sea floor). The natural ground (Tn) keeps everything else
  // as measured; T is shaped below for the model.
  const seaMask = lay.sea.length ? maskOf(T0, lay.sea) : null, waterMask = maskOf(T0, [...lay.sea, ...lay.water], lay.waterways.filter(w => !w.tunnel));
  const openWater = lay.sea.length || lay.water.length ? maskOf(T0, [...lay.sea, ...lay.water]) : null;   // areas only: a flow line may follow a brook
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
  // Buildings cut to the square, or to the area drawn on the map, so the model has a clean edge.
  const cut = bs => cutPolys(bs.flatMap(b => clipToSquare(b, half))).map(b => ({ ...b, holes: b.holes.filter(h => h.length >= 3 && Math.abs(ATTerrain.signedArea(h)) > 1) }))
    .filter(b => b.outer.length >= 3 && Math.abs(ATTerrain.signedArea(b.outer)) > (b.wall ? 0.3 : 2));
  // Roof shapes from the data (roof:shape, building parts), and guessed house roofs when asked; only on buildings
  // wholly inside the square (those cut by its edge stay blocks).
  let roofN = null;
  const roofed = bs => { if (!$('dRoofs').checked) return bs;
    roofN = ATFabric.roofs(bs, { floorH: +$('bFloorH').value || 3, guess: $('dRoofGuess').checked, keep: m => m.outer.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half) && wholeIn(m.outer) }); return bs; };
  let buildings = j && want.b ? cut(roofed(ATFabric.masses(j, o, half, massOpts()))) : [];
  if ($('rPads').checked && buildings.length) { ATTerrain.pads(T, buildings, Math.max(2, T.step * 1.5)); flatSea(); buildings = cut(roofed(ATFabric.masses(j, o, half, massOpts()))); shaped.push('building pads'); }
  let lod2 = null;
  if (LB && LB.buildings.length) { const r = mergeLod2(buildings, LB, T, half); buildings = cutPolys(r.buildings); lod2 = { n: r.n, all: r.all, replaced: r.replaced, credit: LB.credit, src: LB.src }; }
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
  if (SRF && want.b) { try { const sq = SRF.cells.filter(c => inCut(c.x, c.y)); outlineCover = ATGhsl.coverage({ ...SRF, cells: sq, total: sq.length === SRF.cells.length ? SRF.total : sq.reduce((a, c) => a + c.v, 0) }, buildings, half); outlineCover.from = outlineSources(buildings); } catch (e) { console.warn(e); } }
  step('shape', 'ok', shaped.join(', ') || 'as measured');
  await tick();

  step('analyse', 'run');
  // Slope, aspect, wetness, flow, flood and catchments describe the natural ground, before pads, benches and beds.
  const A = ATTerrain.analyse(Tn, { water: waterMask, sea: seaMask, open: openWater });
  const inside = nodes(T.n, half);
  if (inside) {   // a drawn area: the figures and the lines of the area, from an analysis of the whole square around it
    [Tn, T, Tx].forEach(G => lowHigh(G, half)); A.streams = A.streams.flatMap(s => cutLine(s.pts).filter(q => q.length > 1).map(q => ({ ...s, pts: q })));
    const n = new Map(); for (let k = 0; k < inside.length; k++) if (inside[k]) n.set(A.basin[k], (n.get(A.basin[k]) || 0) + 1); A.basins = A.basins.filter(b => n.get(b.id)).map(b => ({ ...b, area: n.get(b.id) * T.step ** 2 }));
  }
  const rep = ATTerrain.report(Tn, A, inside);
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
  let places = placeList(OV, WD, o, half);
  // A drawn area: everything that is left on the ground is cut to it.
  if (inside) {
    const lines = l => l.flatMap(r => cutLine(r.pts).filter(q => q.length > 1).map(pts => (pts === r.pts ? r : { ...r, pts }))), mask = lc ? cells(lc.n, half) : null;
    ['roads', 'rails', 'waterways', 'metro'].forEach(k => { if (lay[k]) lay[k] = lines(lay[k]); }); lay.coast = lay.coast.flatMap(l => cutLine(l)); ['water', 'sea', 'cover'].forEach(k => { lay[k] = cutPolys(lay[k]); });
    trees = trees.filter(t => inCut(t.x, t.y)); places = places.filter(p => inCut(p.x, p.y));
    if (lc) { lc.count = lc.count.map(() => 0); for (let q = 0; q < mask.length; q++) if (mask[q]) lc.count[lc.cls[q]]++; lc.total = many(0, mask); }
  }
  if (!sameSite(ED.site, o)) { ED.h.clear(); }
  ED.site = { lat: o.lat, lng: o.lng };
  setM({ site: o, half, area: inside ? area : null, T, Tx, eased: ease.n, T0: Tn, sea: seaMask, A, rep, cache: {}, lay, buildings, trees, cover, outlineCover, s2: S2, s2w: W, lc, extra: {}, landmarks, chm: CH, chmNote, lod2, roofs: roofN, hist: H, ghsl: G, bathy: BA && seaMask && seaDepth < 0 ? { src: BA.src, credit: BA.credit, depth: seaDepth } : null, places, wind: WI, sw: {}, parcel: parcelLocal(o), heritage: WD || [], worldcover: OV ? OV.landCover : [], osmTime: j && j.osm3s ? j.osm3s.timestamp_osm_base : '', from: j ? j.from : {}, overture: OV ? OV.release : '', built: new Date(), mapSrc: mapSource(jo, OV), failed: failedSteps(store, jo) });
  M.groups = groupBuildings(M.buildings);   // the pieces of one building as one object, from here on
  M.interval = autoInterval(rep.relief);
  applyEdits();
  buildScene();
  step('assemble', 'ok', `${buildings.length.toLocaleString('en-US')} buildings · ${trees.length.toLocaleString('en-US')} trees`);
  report(); legend(); scaleOptions(true); updateSun(); drawRose(); printNote();
  try { layoutAfterBuild(opts.stay); } catch (e) { console.error(e); }   // never leave the progress card up
  document.querySelectorAll('[data-x]').forEach(b => b.disabled = false); $('lExplode').disabled = false; $('lExplode').checked = false; $('lExpBox').hidden = true; $('xPreview').disabled = false; $('xPreview').checked = false; $('printPrevNote').hidden = true;
  pickOutline(); if (picking) pickMode(false);
  const osmGone = needOsm && (!jo || jo.failed.length), miss = [j || !needOsm ? '' : 'OpenStreetMap and Overture', S2 || !want.s ? '' : 'Sentinel-2'].filter(Boolean);
  $('status').textContent = `Model ready.` + (osmGone && OV ? ' OpenStreetMap did not answer, so roads, water and land cover come from Overture Maps.' : '') +
    (miss.length ? ` ${miss.join(' and ')} could not be loaded, so the model has less detail. Press "Rebuild" to try again.` : '') +
    (jo && jo.fallback ? ` OpenStreetMap was busy, so roads, water and land cover come from ${jo.fallback === 'overture' ? 'Overture' : 'OpenFreeMap'}${jo.forts === 'missing' ? '; castle walls, towers and bridges need OpenStreetMap itself and are missing: press "Rebuild" in a minute' : ''}.` : '');
  endWait();
  if (OWN) $('ownNote').textContent = ownNoteText();
  setBuiltSig(sig); buildState();
  DATA = { key: key0, v: store };
  if (myId === BUILD_ID) watchOsm(myId, jo, key0);
  ATools.track('terrain-model/build/' + SIZE);
}
export const tick = () => new Promise(r => setTimeout(r, 0));
// ---------- Sources that did not answer: a note in the corner, Retry, and the late OpenStreetMap answer ----------
export const SHORT = { dem: 'Elevation', osm: 'OpenStreetMap', ovt: 'Overture Maps', ghsl: 'Building heights (GHSL)', ghsls: 'Satellite built-up data', s2: 'Sentinel-2 summer', s2w: 'Sentinel-2 winter', hist: 'Water history', bathy: 'Sea floor', chm: 'Tree heights', lod2: '3DBAG roofs', wind: 'Wind', wd: 'Listed buildings (Wikidata)' };
// What a source that did not answer leaves out of the model, in plain words (the note on the model and the report).
const FAIL_WHY = { dem: 'The elevation data did not answer, so there is no ground.', osm: 'OpenStreetMap did not answer completely, so some roads, water, land cover or buildings may be missing.',
  ovt: 'Overture Maps did not answer, so buildings that OpenStreetMap lacks are missing.', ghsl: 'The satellite building heights did not answer, so building heights come from the type rules only.',
  ghsls: 'The satellite built-up data did not answer, so the model cannot say how complete the buildings are.', s2: 'The summer satellite image did not answer, so there is no land cover or vegetation from it.',
  s2w: 'The winter satellite image did not answer, so evergreen and deciduous trees cannot be told apart.', hist: 'The water history did not answer, so the map of past water is missing.',
  bathy: 'The sea floor data did not answer, so the sea stays flat.', chm: 'The tree height map did not answer, so trees get a typical height.', lod2: 'The 3D roof data did not answer, so the buildings have flat roofs.',
  wind: 'The wind data did not answer, so there is no wind rose.', wd: 'The list of listed and historic buildings did not answer, so the landmarks have no heights from Wikidata.' };
export const failText = k => FAIL_WHY[k] || `${SHORT[k] || k} did not answer.`;
// Where the roads, water, land cover and buildings of the model came from.
function mapSource(jo, OV) {
  if (jo && jo.fallback) return jo.fallback === 'overture' ? 'Overture stand-in' : 'OpenFreeMap stand-in';
  if (jo && !jo.failed.length) return 'OpenStreetMap';
  if (jo) return OV ? 'OpenStreetMap (part) and Overture' : 'OpenStreetMap (part)';
  return OV ? 'Overture stand-in' : 'none';
}
// ---------- Do the building outlines cover the built-up land? (satellite built-up surface against the footprints) ----------
export const COVER_LOW = 0.5;   // below this share the outlines are called incomplete
// Which sources the outlines in the model come from, for the sentence that says they are incomplete.
function outlineSources(bs) {
  const b = bs.filter(x => !x.wall && !x.bridge), traced = x => x.tags && x.tags['overture:source'] != null, ovt = b.some(traced);
  const own = b.some(isOwn), osmOnly = b.some(x => !traced(x) && !isOwn(x)), names = [own && 'your file', osmOnly && 'OpenStreetMap', ovt && 'Overture'].filter(Boolean);
  return names.length ? names.join(names.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1') : 'the map data';
}
export const coverShare = () => M && M.outlineCover && M.outlineCover.share != null ? M.outlineCover.share : null;
const coverLow = () => coverShare() != null && coverShare() < COVER_LOW;
// "About 38 % of the built-up area has a building outline" (and for almost none, in other words).
export const coverSentence = () => coverShare() < 0.02 ? 'Hardly any of the built-up area has a building outline' : `About ${Math.round(100 * coverShare())} % of the built-up area has a building outline`;
// The short note on the model view; empty when the outlines are good enough or could not be checked.
const coverNote = () => !coverLow() ? '' : coverShare() < 0.02 ? `Buildings are missing here: hardly any of the built-up area has an outline in ${M.outlineCover.from}.` : `Buildings are incomplete here: only about ${Math.round(100 * coverShare())} % of the built-up area has an outline in ${M.outlineCover.from}.`;
// The credit for outlines from your file, empty when the model has none.
export const ownCredit = () => M && M.from && M.from.ownBuildings ? `Building outlines from your file${OWN ? ' (' + OWN.name + ')' : ''}` : '';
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
  if (n.osmT0) { const t = Math.round((Date.now() - n.osmT0) / 1000); card('<i class="spin"></i>', 'Waiting for OpenStreetMap', `The model uses stand-in data until it answers. ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); }
  if (LATE && !lateHidden) card(ic('info'), 'The data from OpenStreetMap has arrived.', 'The model still uses the stand-in data.', link('data-late="use"', 'Use the OpenStreetMap data'), 'data-late="hide" title="You can still take the data from the report"');
  if (n.msg) card(ic('info'), escH(n.msg), '', '', 'data-note="msg"');
  if (n.cover) card(ic('info'), 'Buildings are incomplete here.', escH(n.cover.replace(/^Buildings are incomplete here: o/, 'O')) + ' Buildings that you add to OpenStreetMap appear the next time you build.', (M && M.outlineCover && M.outlineCover.gap.length && !$('sGap').checked ? link('data-gap="show"', 'Show where') : '') +
    (M ? `<a class="link" href="https://www.openstreetmap.org/edit#map=18/${M.site.lat.toFixed(5)}/${M.site.lng.toFixed(5)}" target="_blank" rel="noopener">Add them</a>` : ''), 'data-gap="dismiss"', 'w slim');
  const f = n.failed, one = k => `<p>${escH(failText(k))} ${link(`data-retry="${k}"`, 'Retry', 'quiet')}</p>`;
  if (f.length && failHidden !== f.join()) card(ic('info'), f.length === 1 ? 'One source did not answer.' : `${f.length} sources did not answer.`, 'The model has less detail.', `<details id="noteWhich"${whichOpen || f.length === 1 ? ' open' : ''}><summary>What is missing${ic('chev')}</summary>${f.map(one).join('')}</details>` + (f.length > 1 ? link(`data-retry="${f.join()}"`, 'Try all again') : ''), 'data-note="failed"', 'w');
  el.innerHTML = rows.join(''); el.hidden = !rows.length;
  if ($('noteWhich')) $('noteWhich').addEventListener('toggle', e => { whichOpen = e.target.open; });
  if (!n.osmT0) clearInterval(noteTimer);
}
function retrySteps(keys) {
  if (!M || $('build').disabled) return;
  build({ redo: new Set(keys) });
}
function useLate() {
  if (!LATE || $('build').disabled) return;
  if (dataKey() !== LATE.key) { msg('You changed the place or the settings after this model was built.', 'Build again, and OpenStreetMap is asked again.', { ic: 'info', ms: 9000 }); return; }
  const j = LATE.j; LATE = null; build({ late: j });
}
document.addEventListener('click', e => { const g = e.target.closest && e.target.closest('[data-gap]'), l = e.target.closest && e.target.closest('[data-late]'), x = e.target.closest && e.target.closest('[data-note]');
  if (x) { if (x.dataset.note === 'msg') noteState.msg = ''; else failHidden = noteState.failed.join(); renderNote(); return; }
  if (l) { if (l.dataset.late === 'use') useLate(); else { lateHidden = true; renderNote(); } return; }
  if (g) { if (g.dataset.gap === 'show') { $('sGap').checked = true; repaint(); } else noteState.cover = ''; renderNote(); return; }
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
      if (!j) { noteState.msg = 'OpenStreetMap did not answer. The model keeps the stand-in.'; noteState.failed = [...new Set([...noteState.failed, 'osm'])]; if (M) { M.failed = noteState.failed.slice(); dataQuality(); } renderNote(); return; }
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
export const contourInterval = () => { const v = $('cInt').value; return v === 'auto' ? M.interval : +v; };

// For the other parts: an imported name can be read there but not assigned.
export function setPin(v) { PIN = v; }
