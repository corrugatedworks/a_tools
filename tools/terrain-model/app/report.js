// Site Model: look controls, the legend and the report. The list of parts is in ../app.js.
import './inspect.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M, rad, seg, MS } from './site.js';
import { cells, inCut, many, nodes } from './area.js';
import { COVER_LOW, coverSentence, coverShare, failText, gapSwitch, LATE, ownCredit, renderNote, SHORT } from './build.js';
import { classOf, demCredit, elevBreaks, ensureExtra, GRID_KINDS, gridMap, MAPS, paint, SLR, slrClasses, sty,
  styleRamps, tpiClass, viewBg, wcGrid } from './paint.js';
import { buildScene, DIR8, disposeGroup, drawRose, parts, refit, renderer, requestRender, scene, stage, treeMeshes, world } from './view.js';
import { editedCount, escH } from './inspect.js';
import { printNote } from './print3d.js';
import { isOwn, OWN, PARCEL } from './files.js';
import { dqPill, setMapNote } from './layout.js';

// ---------- Look controls ----------
let repaintT = null;
export function repaint() {
  if (!M || !parts.ground) return;
  clearTimeout(repaintT);
  repaintT = setTimeout(() => {
    const st = sty(); scene.background = new THREE.Color(viewBg()); stage.style.background = viewBg();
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
$('vx').addEventListener('input', () => { printNote(); clearTimeout(vxT); vxT = setTimeout(() => { if (M) { buildScene(); refit(); } }, 150); });

// ---------- Legend and report ----------
export function legend() {
  if (!M) return;
  const kind = $('mapOn').value, el = $('legend'), NN = M.T.n * M.T.n, ins = nodes(M.T.n, M.half), N = many(NN, ins), T = M.T, A = M.A;
  setMapNote(''); if (!kind) { el.innerHTML = ''; return; }
  const m = MAPS[kind]; let rows = [];
  const share = fn => { const c = new Array(m.ramp.length).fill(0); for (let k = 0; k < NN; k++) if (!ins || ins[k]) c[fn(k)]++; return c.map(v => Math.round(100 * v / N) + '%'); };
  if (kind === 'elev') { const b = elevBreaks(), e = [T.min, ...b, T.max], s = share(k => classOf(T.z[k], b)); rows = m.ramp.map((col, i) => [col, `${Math.round(e[i])}–${Math.round(e[i + 1])}`, s[i]]); }
  if (kind === 'slope') { const s = share(k => classOf(Math.tan(A.slope[k] * rad) * 100, m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'aspect') { const s = share(k => A.aspect[k] < 0 || Math.tan(A.slope[k] * rad) < 0.03 ? 8 : Math.round(A.aspect[k] / 45) % 8); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'wet') { const s = share(k => classOf(A.twi[k], m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'tri') { const s = share(k => classOf(A.tri[k], m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'tpi') { const s = share(tpiClass); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'curv') { const s = share(k => classOf(A.curv[k], m.breaks)); rows = m.ramp.map((col, i) => [col, m.labels[i], s[i]]); }
  if (kind === 'flood') {
    const c = new Array(m.labels.length).fill(0); let land = 0, out = 0;
    for (let k = 0; k < NN; k++) { if ((M.sea && M.sea[k]) || (ins && !ins[k])) continue; land++; if (isNaN(A.hand[k])) out++; else c[classOf(A.hand[k], m.breaks)]++; }
    rows = m.labels.map((t, i) => [m.ramp[i] || 'transparent', t, Math.round(100 * c[i] / (land || 1)) + '%']).concat([['transparent', 'Drains out of the area first', Math.round(100 * out / (land || 1)) + '%']]);
  }
  if (kind === 'basins') rows = A.basins.slice(0, 12).map(b => [m.ramp[(b.id - 1) % m.ramp.length], `Catchment ${b.id}`, ha(b.area)]);
  if (kind === 'slr') {
    const r = slrClasses();
    if (!r) { el.innerHTML = `<p class="say">There is no sea in this area.</p>`; return; }
    const ramp = r.levels.length > 1 ? m.ramp : [m.ramp[1]];
    rows = r.levels.map((l, i) => [ramp[i], `${l.name} · +${l.rise.toFixed(2)} m`, ha(r.area[i])]);
  }
  if (GRID_KINDS.includes(kind)) {
    const gm = gridMap(kind);
    if (!gm || gm.loading || gm.error) { el.innerHTML = `<p class="say">${!gm && kind === 'chm' ? ($('dChm').checked && $('dTrees').checked ? 'The tree height tiles were not read: build again to retry. Trees keep rule-of-thumb heights.' : 'Turn on Data › Measured tree heights (and Trees) and build again.') : !gm ? 'Needs the Sentinel-2 scene: tick Satellite and build again.' : gm.loading ? gm.msg || 'Reading an earlier Sentinel-2 scene…' : gm.error}</p>`; return; }
    const c = new Array(gm.ramp.length).fill(0), ic2 = cells(gm.n, M.half), N2 = many(gm.n * gm.n, ic2); for (let q = 0; q < gm.n * gm.n; q++) { if (ic2 && !ic2[q]) continue; const k = gm.cls(q); if (k >= 0 && k < c.length) c[k]++; }
    rows = gm.ramp.map((col, i) => [col, gm.labels[i], (Math.round(1000 * c[i] / N2) / 10) + '%']);
    if (kind === 'lc' || kind === 'wc' || kind === 'change' || kind === 'burn') rows = rows.map((r, i) => [...r, c[i] * (gm.n === M.s2.n ? M.s2.step ** 2 : 1)]).map(r => [r[0], r[1], ha(r[3])]);
  }
  if (kind === 'hist') {
    const src = M.hist && M.hist.occ;
    if (!src) { el.innerHTML = '<p class="say">The water history was not loaded with this model.</p>'; return; }
    const c = new Array(m.ramp.length).fill(0); const ic2 = cells(M.hist.size, M.half), N2 = many(src.length, ic2); src.forEach((v, q) => { if (v && (!ic2 || ic2[q])) c[classOf(v, m.breaks)]++; });
    rows = m.ramp.map((col, i) => [col, m.labels[i], (Math.round(100 * c[i] / N2 * 10) / 10) + '%']);
  }
  el.innerHTML = rows.map(([c, t, v]) => `<p><i style="background:${c}"></i><span>${t}</span><span>${v}</span></p>`).join('');
  setMapNote({ tri: 'Mean height difference to the ground 10 m around. Under 1 m is smooth; over 4 m is broken, rocky or terraced ground.',
      tpi: `The ground against its surroundings within ${Math.round(A.tpiRadius)} m. Valleys gather water and cold air; ridges get the wind and the views.`,
      curv: 'Hollows gather water and soil; crests shed them.',
      flood: `How high the ground stands above the nearest stream, lake, sea or flow line draining over ${Math.round(Math.max(25e4, MS() * MS() / 16) / 1e4)} ha. Ground under 2 m beside a stream is likely flood plain. A screening map from the elevation model, not an official flood map.`,
      basins: `${A.basins.length} catchment${A.basins.length === 1 ? '' : 's'} inside the square, each draining to one point: a stream junction, the edge of the square or the sea. Uncoloured strips along the edge drain straight out.`,
      slr: SLR[$('slrSel').value] ? `IPCC AR6 global mean sea level rise by ${$('slrSel').value} against 1995–2014, on land connected to the sea. Land sinking, storm surges and the metre-scale accuracy of the elevation model are not included.` : 'The sea raised by this much, for example a rise plus a storm surge, on land connected to the sea.',
      elev: 'Equal height bands across the site.', slope: 'Under 5% builds without terraces; over 15% needs retaining walls or stepped sections.', aspect: 'The direction each slope faces. South faces get the most sun in the northern hemisphere.', wet: 'High values gather water: valley floors, hollows. Read with the flow lines.', ndvi: `Sentinel-2, ${M.s2 ? M.s2.date : ''}. Dense, healthy green reads above 0.55.`,
      ndmi: `Water in the leaves and the soil, Sentinel-2 ${M.s2 ? M.s2.date : ''} (near infrared against short-wave infrared). Low values in summer mark dry grass and fire-prone ground.`,
      ndwi: `Open water and wet ground, Sentinel-2 ${M.s2 ? M.s2.date : ''} (green against near infrared).`,
      ndbi: `Roofs, paving and bare rock reflect more short-wave than near infrared, Sentinel-2 ${M.s2 ? M.s2.date : ''}. Bare soil reads high too; the land cover map tells them apart.`,
      lc: M.lc ? `Classified by rule on the 10 m grid from Sentinel-2 ${M.lc.date}${M.lc.winterDate ? ' and ' + M.lc.winterDate : ''} (NDVI, NDWI, NDBI, scene classes), slope and wetness, with mapped buildings, roads, water, woods and fields from OpenStreetMap and Overture. Not a trained land cover product: check it on site.` : '',
      sunh: `Direct sun on ${seasonText()}, from the terrain, buildings and tree crowns, on a ${Math.round(2 * M.half / Math.min(200, Math.ceil(MS() / 5)))} m grid. Clear sky; clouds are not counted. Tree tops count as lit; the ground beside them gets their shade.`,
      irr: `Sun energy reaching the ground and roofs on ${seasonText()}, clear sky (Meinel beam, isotropic diffuse sky), with slope, orientation and shading. Real days with cloud receive less.`,
      wind: (r => r && r.rose ? `Wind speed against open ground, from how high the slopes, buildings and trees upwind stand (horizon angle within ${Math.round(Math.min(400, Math.max(150, MS() / 4)))} m), weighted by the ${M.wind.year} winds of ${seasonText(true)}. A rule of thumb, not CFD: it does not model gusts, channelling between buildings or turbulence.` : '')(M.sw['wind:' + $('season').value]),
      chm: M.chm ? `Canopy height from Meta and WRI Global Canopy Height v2 (1 m, CC BY 4.0), read ${M.chm.via === 'proxy' ? 'through your proxy' : 'from the open copy on Source Cooperative'} on a ${M.chm.res.toFixed(1)} m grid. ${M.chmNote ? `${M.chmNote.changed.toLocaleString('en-US')} trees took their measured height, ${M.chmNote.added.toLocaleString('en-US')} were added on tall canopy, ${M.chmNote.removed.toLocaleString('en-US')} placed by rule were dropped where it is bare.` : ''} The model is from imagery of a few years ago; check new planting and felling on site.` : '',
      wc: (w => w ? `ESA WorldCover 2021 (10 m, CC BY 4.0), as the simplified land cover polygons of Overture Maps; water is not in it. It agrees with the land cover of this tool on ${Math.round(100 * w.agree)}% of the land${w.top.length ? '. Most differences: ' + w.top.join('; ') : ''}.` : 'Overture had no WorldCover polygons here, or Sentinel-2 is off.')(wcGrid()),
      leaf: M.s2w ? `Trees and maquis that stay green in winter (Sentinel-2 ${M.s2w.date}) against those that drop their leaves. Evergreen ones are drawn as conifers in 3D.` : 'No clear winter scene was found, so the leaf type is not known.',
      change: (r => r && r.from ? `Sentinel-2 ${r.from} against ${r.to}, both summer scenes. NDVI change over 0.22, with roofs, roads or a rise in NDBI for new building. Crops and dry years also change NDVI.` : '')(M.extra.change),
      burn: (r => r && r.to ? (r.single ? `Normalised burn ratio of ${r.to} alone (no earlier clear scene): only fresh, dark burnt ground shows.` : `dNBR: burn ratio of ${r.from} minus ${r.to} (near against short-wave infrared, USGS classes). Fires of the last year or two show; harvests and clearings can read as burnt.`) : '')(M.extra.burn), hist: 'Share of months the ground was under water, 1984–2021 (Landsat).' }[kind]);
}
export const seasonText = (wind = false) => ({ summer: wind ? 'June to August' : '21 June', winter: wind ? 'December to February' : '21 December', equinox: wind ? 'spring and autumn' : 'the equinox', year: wind ? 'the whole year' : 'an average day of the year (21 June, the equinoxes and 21 December)' })[$('season').value];
export const ha = a => (a >= 1e6 ? (a / 1e6).toFixed(2) + ' km²' : a >= 1e4 ? (a / 1e4).toFixed(a >= 1e5 ? 0 : 1) + ' ha' : Math.round(a) + ' m²');
// The newer analyses in a few lines of the site report: land cover, change, leaf type, sea floor, landmarks, wind.
function siteSummary(stat) {
  let h = '';
  if (M.lc) {
    const c = M.lc.count, N = M.lc.total || M.lc.n * M.lc.n, ins = cells(M.lc.n, M.half), pct = k => Math.round(100 * c[k] / N);
    const green = c[1] + c[2] + c[3], sealed = c[7] + c[8];
    h += stat(`${Math.round(100 * green / N)}%`, `Green: trees ${pct(1)}%, shrubs ${pct(2)}%, grass ${pct(3)}% (Sentinel-2)`) + stat(`${Math.round(100 * sealed / N)}%`, `Sealed: roofs ${pct(8)}%, paving ${pct(7)}%`);
    const ev = M.lc.leaf.filter((v, q) => v === 1 && (!ins || ins[q])).length, de = M.lc.leaf.filter((v, q) => v === 2 && (!ins || ins[q])).length;
    if (M.s2w && ev + de) h += stat(`${Math.round(100 * ev / (ev + de))}%`, 'Of the trees and maquis stay green in winter');
  }
  const ch = M.extra.change; if (ch && ch.count) h += stat(ha(inOne(ch) * ch.step ** 2), `New building or paving since ${ch.from.slice(0, 4)}`);
  if (M.bathy) h += stat(`${Math.round(-M.bathy.depth)} m`, 'Deepest sea floor in the area');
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
export function dataQuality() {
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
// Cells of the first class (new building or paving) inside the area.
const inOne = r => { const ins = cells(r.n, M.half); return ins ? r.cls.reduce((a, v, q) => a + (v === 1 && ins[q]), 0) : r.count[1]; };
export function report() {
  dataQuality(); gapSwitch(); ATContext.show($('context'), { ...M, inside: M.area ? inCut : null });
  const r = M.rep, b = M.buildings.filter(x => !x.wall && !x.bridge), known = b.filter(x => x.known).length, osmT = M.trees.filter(t => t.src === 'osm').length;
  const roadKm = M.lay.roads.filter(x => x.car).reduce((s, x) => s + x.pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - x.pts[i - 1][0], p[1] - x.pts[i - 1][1]) : 0, 0), 0) / 1000;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], dom = r.aspects.slice(0, 8).indexOf(Math.max(...r.aspects.slice(0, 8)));
  const stat = (v, t) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`;
  $('stats').innerHTML = stat(`${Math.round(r.min)}–${Math.round(r.max)} m`, 'Ground, lowest–highest') + stat(`${Math.round(r.relief)} m`, 'Relief') +
    stat(`${r.meanSlope.toFixed(1)}%`, 'Mean slope') + stat(r.aspects[8] > 0.5 ? 'Flat' : dirs[dom], 'Most slopes face') +
    stat(b.length.toLocaleString('en-US'), `Buildings · ${b.length ? Math.round(100 * known / b.length) : 0}% with OSM height`) +
    stat(M.trees.length.toLocaleString('en-US'), `Trees and shrubs · ${osmT.toLocaleString('en-US')} mapped`) +
    stat(roadKm.toFixed(1) + ' km', 'Streets and roads') + stat(M.A.streams.length, 'Flow lines (> ' + Math.round(Math.max(2e4, MS() * MS() / 400) / 1e4) + ' ha)');
  let low = 0, land = 0; const ins = nodes(M.T.n, M.half); for (let k = 0; k < M.A.hand.length; k++) { if ((M.sea && M.sea[k]) || (ins && !ins[k])) continue; land++; if (M.A.hand[k] < 2) low++; }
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
