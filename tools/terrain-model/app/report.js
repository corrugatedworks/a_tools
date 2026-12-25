// Site Model: look controls, the legend and the report. The list of parts is in ../app.js.
import './inspect.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, coords, M, modelText, rad, seg, MS } from './site.js';
import { cells, inCut, many, nodes } from './area.js';
import { COVER_LOW, coverSentence, coverShare, failText, gapSwitch, LATE, ownCredit, renderNote, SHORT } from './build.js';
import { classOf, demCredit, elevBreaks, ensureExtra, GRID_KINDS, gridMap, lineLook, MAPS, SLR, slrClasses,
  styleRamps, tpiClass, viewBg, viewSty, wcGrid } from './paint.js';
import { buildScene, DIR8, disposeGroup, dress, drawRose, edged, groundTexture, heavy, nameHouses, parts, refit, requestRender, scene, shadows, stage, treeMeshes, updateSun, world } from './view.js';
import { editedCount, escH } from './inspect.js';
import { busyWhile, painted } from './frame.js';
import { isOwn, OWN, PARCEL } from './files.js';
import { dqPill, notes, setMapNote } from './layout.js';

// ---------- Look controls ----------
let repaintT = null;
export function repaint() {
  if (!M || !parts.ground) return;
  clearTimeout(repaintT);
  repaintT = setTimeout(() => (heavy() ? busyWhile(lineLook() ? 'Drawing the model in lines' : 'Drawing the model', async () => { draw(); await edged(); await painted(); }, { now: true }) : draw()), 60);
}
function draw() {
    if (!M || !parts.ground) return;
    const st = viewSty(); scene.background = new THREE.Color(viewBg()); stage.style.background = viewBg();
    const m = parts.ground.material; m.map.dispose(); m.map = groundTexture();
    world.remove(parts.trees); disposeGroup(parts.trees); parts.trees = treeMeshes(st); parts.trees.visible = $('sTrees').checked; world.add(parts.trees);
    dress(); updateSun();
    legend(); notes(); requestRender();
}
seg('style', v => { $('satBox').hidden = v !== 'sat'; styleRamps(v); repaint(); });
$('mapOn').addEventListener('change', () => ensureExtra($('mapOn').value));
$('season').addEventListener('change', () => { drawRose(); repaint(); });
$('under').addEventListener('input', () => { $('underV').textContent = $('under').value + ' %'; if (!heavy()) repaint(); });
$('under').addEventListener('change', () => { if (heavy()) repaint(); });   // a large model is drawn anew when the slider is let go
['satSrc', 'mapOn', 'slrSel', 'cInt', 'sRoads', 'sWater', 'sFlow', 'sMetro', 'sGap', 'sShade'].forEach(id => $(id).addEventListener('change', repaint));
$('sGap').addEventListener('change', renderNote);
$('sBuild').addEventListener('change', () => { if (parts.buildings) { parts.buildings.visible = $('sBuild').checked; repaint(); } });
$('sTrees').addEventListener('change', () => { if (parts.trees) { parts.trees.visible = $('sTrees').checked; requestRender(); } });
$('sLabels').addEventListener('change', () => { if (parts.labels) { parts.labels.visible = $('sLabels').checked; nameHouses(); requestRender(); } });
$('sGrid').addEventListener('change', () => { if (parts.frame) { parts.frame.visible = $('sGrid').checked; requestRender(); } });
$('sShadow').addEventListener('change', () => { shadows(); requestRender(); });
let vxT = null;
$('vx').addEventListener('input', () => { clearTimeout(vxT); vxT = setTimeout(() => { if (!M) return; const go = () => { buildScene(); refit(); }; if (heavy()) busyWhile('Changing the heights', async () => { go(); await edged(); await painted(); }, { now: true }); else go(); }, heavy() ? 400 : 150); });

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
const pc = (a, n) => { const v = n ? 100 * a / n : 0; return `${v > 0 && v < 1 ? 'under 1' : v > 99 && v < 100 ? 'over 99' : Math.round(v)} %`; };
const fmt = v => Math.round(v).toLocaleString('en-US'), cap = t => t.replace(/^./, c => c.toUpperCase());
const realB = () => M.buildings.filter(x => !x.wall && !x.bridge);
const guessH = x => !x.known && !x.edited && x.est !== '3dbag' && x.est !== 'wikidata';   // a height from satellite data or a rule
const windFrom = () => { if (!M.wind) return null; const R = ATSunWind.rose(M.wind.hours), k = R.freq.indexOf(Math.max(...R.freq)); return { dir: DIR8[k], share: R.freq[k] }; };
// The share of the land less than 2 m above a stream, a lake, the sea or a flow line.
function lowGround() { let low = 0, land = 0; const ins = nodes(M.T.n, M.half); for (let k = 0; k < M.A.hand.length; k++) { if ((M.sea && M.sea[k]) || (ins && !ins[k])) continue; land++; if (M.A.hand[k] < 2) low++; } return low / (land || 1); }
const risen = () => { const s = M.sea ? slrClasses('2100') : null; return s ? s.area[2] : null; };
// ---------- What matters on this site: a few sentences from the numbers, the most important first ----------
function matters() {
  const r = M.rep, c = r.classes, out = [], add = (t, p) => out.push([t, p]), b = realB(), w = windFrom(), low = lowGround(), sea = risen(), lat = M.site.lat, h = v => `${Math.round(100 * v)} %`;
  const cs = coverShare(); if (cs != null && cs < COVER_LOW) add(cs < 0.02 ? 'Buildings are missing here.' : 'Buildings are incomplete here.', `${coverSentence()}. The places without one are marked under Layers, Missing buildings.`);
  if (c[4] > 0.3) add('The ground is very steep.', `${h(c[4])} of it is steeper than 25 %. Expect terraces and retaining walls.`);
  else if (c[3] + c[4] > 0.3) add('The ground is steep.', `${h(c[3] + c[4])} of it is steeper than 15 %. Expect retaining walls or stepped sections.`);
  else if (c[0] > 0.7) add('The ground is almost flat.', `${h(c[0])} of it is flatter than 5 %. You can build without terraces, but plan where the rain water goes.`);
  else add('The ground slopes gently.', `Its average slope is ${Math.round(r.meanSlope)} %. ${c[3] + c[4] > 0.05 ? `Only ${h(c[3] + c[4])} of it is steeper than 15 %.` : 'Hardly any of it is steeper than 15 %.'}`);
  const face = r.aspects.slice(0, 8), k = face.indexOf(Math.max(...face)), wind = w ? `The wind comes mostly from the ${w.dir}.` : '';
  if (r.aspects[8] < 0.5 && face[k] >= 0.2) {
    const d = DIR8[k], sunny = lat >= 0 ? /south/ : /north/, dark = lat >= 0 ? /north/ : /south/;
    add(`The slopes face mostly ${d}.`, [Math.abs(lat) < 20 ? '' : sunny.test(d) ? 'That is good for winter sun.' : dark.test(d) ? 'They get little sun in winter.' : d === 'east' ? 'They get the sun in the morning.' : 'They get the sun in the afternoon.', wind].filter(Boolean).join(' '));
  } else if (w) add(wind, `It does so for ${h(w.share)} of the hours of ${M.wind.year}.`);
  if (low > 0.1) add('Some of the ground is low.', `${h(low)} of it is less than 2 m above a stream, a lake, the sea or a path of the rain water. Ask for the official flood map.`);
  if (sea > 0) add('The sea may reach this ground.', `${ha(sea)} of the land would be under water by 2100 in a high forecast of the sea level (IPCC).`);
  const g = b.filter(guessH).length; if (b.length && g / b.length > 0.5) add('Check the building heights.', `${g / b.length > 0.95 ? 'Almost all' : pc(g, b.length)} of them are estimates here.`);
  $('matters').innerHTML = out.map(([t, p]) => `<div class="res"><b>${t}</b><p class="soft">${p}</p></div>`).join('');
}
// ---------- In numbers ----------
function numbers() {
  const r = M.rep, b = realB(), n = b.length, cell = ([v, t]) => `<div class="stat"><b>${cap(String(v))}</b><span>${t}</span></div>`, main = [], more = [], put = (v, t) => main.push([v, t]), add = (v, t) => more.push([v, t]);
  const roadKm = M.lay.roads.filter(x => x.car).reduce((s, x) => s + x.pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - x.pts[i - 1][0], p[1] - x.pts[i - 1][1]) : 0, 0), 0) / 1000;
  const lc = M.lc, N = lc && (lc.total || lc.n * lc.n), c = lc && lc.count, sea = risen(), w = windFrom(), P = M.people;
  put(`${fmt(Math.round(r.min) || 0)}–${fmt(Math.round(r.max) || 0)} m`, 'Ground, lowest to highest'); put(`${Math.round(r.relief)} m`, 'Difference in height');
  put(fmt(n), 'Buildings'); put(fmt(M.trees.length), 'Trees and shrubs'); put(roadKm.toFixed(1) + ' km', 'Streets and roads');
  if (lc) put(pc(c[7] + c[8], N), 'Roofs and paving');
  if (M.parcel && M.parcel.area) put(ha(M.parcel.area), 'Your parcel');
  if (sea != null) put(ha(sea), 'Land under the sea by 2100, in a high forecast (IPCC)');
  if (P && P.square != null) { put(ATContext.people(P.square), `People in the ${M.area ? 'area' : 'square'}, estimate`); put(ATContext.people(P.near), 'People within 1 km, estimate'); }
  add(pc(r.meanSlope, 100), 'Average slope'); add(r.aspects[8] > 0.5 ? 'Flat' : cap(DIR8[r.aspects.slice(0, 8).indexOf(Math.max(...r.aspects.slice(0, 8)))]), 'Most slopes face');
  if (w) add(cap(w.dir), `The wind comes mostly from there, for ${pc(w.share, 1)} of the hours of ${M.wind.year}`);
  add(pc(lowGround(), 1), 'Ground less than 2 m above water'); add(M.A.streams.length, `Flow lines of the rain, each from more than ${Math.round(Math.max(2e4, MS() * MS() / 400) / 1e4)} ha`); add(M.A.basins.length, M.A.basins.length === 1 ? 'Catchment' : 'Catchments');
  if (lc) {
    add(pc(c[1] + c[2] + c[3], N), 'Trees, shrubs and grass'); add(pc(c[1], N), 'Trees'); add(pc(c[2], N), 'Shrubs'); add(pc(c[3], N), 'Grass'); add(pc(c[8], N), 'Roofs'); add(pc(c[7], N), 'Paving');
    const ins = cells(lc.n, M.half), of = k => lc.leaf.filter((v, q) => v === k && (!ins || ins[q])).length, ev = of(1), de = of(2); if (M.s2w && ev + de) add(pc(ev, ev + de), 'Of the trees and tall shrubs stay green in winter');
  }
  const ch = M.extra.change; if (ch && ch.count) add(ha(inOne(ch) * ch.step ** 2), `New building or paving since ${ch.from.slice(0, 4)}`);
  if (M.bathy) add(`${Math.round(-M.bathy.depth)} m`, 'Deepest sea floor in the area');
  add(fmt(M.trees.filter(t => t.src === 'osm').length), 'Trees and shrubs from OpenStreetMap'); if (M.chmNote) add(fmt(M.trees.filter(t => t.measured).length), 'Trees with a height from satellite');
  if (M.lod2) add(fmt(M.lod2.n), 'Buildings with their roof shape from 3DBAG');
  if (M.roofs && M.roofs.n) add(fmt(M.roofs.n), `Pitched or domed roofs${M.roofs.guessed ? `, ${fmt(M.roofs.guessed)} of them a guess` : ''}`);
  if (M.landmarks && M.landmarks.length) add(M.landmarks.length, 'Landmarks with their own height');
  if (n) add(pc(b.filter(x => x.known).length, n), 'Buildings with a height in the maps');
  const cl = b.filter(x => x.est === 'ghsl-c').length; if (cl) add(pc(cl, n), 'Buildings with a height from satellite');
  const ed = editedCount(); if (ed) add(fmt(ed), ed === 1 ? 'Building with a height you changed' : 'Buildings with a height you changed');
  const used = b.filter(x => x.use), other = used.filter(x => x.use === 'non-residential').length; if (used.length) { add(pc(used.length - other, used.length), 'Buildings used for housing, from satellite'); add(pc(other, used.length), 'Buildings with other uses, from satellite'); }
  $('nums').innerHTML = main.map(cell).join(''); $('numsMore').innerHTML = more.map(cell).join('');
  $('context').innerHTML = !P ? 'The number of people is being read.' : P.square == null ? 'The number of people could not be read, because its source did not answer. <button type="button" class="quiet" data-do="people">Retry</button>' : ATContext.about;
}
export const askPeople = () => { const m = M; ATContext.load(m, m.area ? inCut : null, () => { if (M === m) numbers(); }); };
$('context').addEventListener('click', e => { if (e.target.closest('[data-do="people"]')) { M.people = null; askPeople(); numbers(); } });
// ---------- How good is the data: how much of each part of the model is measured and how much is estimated ----------
export function dataQuality() {
  const rows = [], lvl = (good, n) => !n ? 'none' : good / n >= 0.8 ? 'measured' : good / n >= 0.2 ? 'partial' : 'estimate', say = (...x) => x.filter(Boolean).join(' ');
  const T = M.T, lid = /lidar/.test(T.src);
  rows.push(['Ground', lid ? 'measured' : T.ground === 'bare' ? 'derived' : 'measured', say(`The heights come from ${T.src}.`, lid ? '' : T.ground === 'bare' ? 'A model has taken the roofs and the trees out.' : 'In towns and woods, roofs and trees push the ground up a little.',
    M.eased ? `Sudden jumps between neighbouring points are smoothed on ${(100 * M.eased / M.T.z.length).toFixed(1)} % of the points of the model, the 3D files, the 3D print and the laser files. The maps, the drawings and the GIS files keep the measured heights.` : '')]);
  rows.push(['Map data', M.mapSrc === 'OpenStreetMap' ? 'measured' : M.mapSrc === 'none' ? 'none' : 'partial', M.mapSrc === 'none' ? 'No map answered, so there are no roads, water, green areas or buildings.' : `Roads, water, green areas and buildings come from ${M.mapSrc || 'OpenStreetMap'}.`]);
  const b = realB(), n = b.length;
  if (n) {
    const own = b.filter(isOwn).length, ownH = b.filter(x => isOwn(x) && x.known && !x.edited).length, mapped = b.filter(x => (x.known || x.est === '3dbag') && !isOwn(x) && !x.edited).length, lm = b.filter(x => !x.known && !x.edited && (x.est === 'wikidata' || x.est === 'landmark rule')).length, ed = b.filter(x => x.edited).length, rest = n - mapped - ownH - lm - ed;
    const traced = b.filter(x => x.tags && x.tags['overture:source'] != null).length, osm = n - own - traced;
    rows.push(['Building heights', lvl(mapped + ed, n), say(ownH ? `Your file gives a height for ${pc(ownH, n)} of the buildings.` : '', `The maps${M.lod2 ? ' and 3DBAG' : ''} give a height for ${pc(mapped, n)} of the ${fmt(n)} buildings.`, lm ? `${pc(lm, n)} are landmarks, with a height from Wikidata or from their kind.` : '', ed ? `You changed the height of ${pc(ed, n)}.` : '', rest ? `The others, ${pc(rest, n)}, are estimated from satellite data or from the kind of building.` : '')]);
    const cs = coverShare(), ck = cs == null ? null : cs < 0.3 ? 'estimate' : cs < COVER_LOW ? 'partial' : null;
    rows.push(['Building outlines', ck || ((traced + own) / n > 0.5 && traced > own ? 'derived' : 'measured'), say(cs != null ? coverSentence() + '.' : '', own ? `${pc(own, n)} of the outlines are from your file${OWN ? ` (${OWN.name})` : ''}.` : '', osm ? `${pc(osm, n)} of the outlines come from OpenStreetMap.` : '', traced ? `${pc(traced, n)} were traced from satellite pictures (Overture Maps).` : '')]);
    const lod = M.lod2 ? M.lod2.n : 0, rd = M.roofs ? M.roofs.n - M.roofs.guessed : 0, rg = M.roofs ? M.roofs.guessed : 0, all = lod + rd + rg;
    rows.push(['Roof shapes', !all ? 'none' : lod + rd >= rg ? 'partial' : 'estimate', !all ? ($('dRoofs').checked ? 'The maps give no roof shapes here, so all roofs are flat.' : 'All roofs are flat, because Roofs is set to Flat on the Place page.') :
      say(lod ? `${fmt(lod)} ${lod === 1 ? 'roof comes' : 'roofs come'} from 3DBAG.` : '', rd ? `The maps give ${rd === 1 ? 'one roof shape' : fmt(rd) + ' roof shapes'}.` : '', rg ? `${fmt(rg)} small ${rg === 1 ? 'house has' : 'houses have'} a guessed roof.` : '', all < n ? 'All others are flat.' : '')]);
  } else rows.push(['Buildings', 'none', 'The maps have no buildings here' + (M.outlineCover && M.outlineCover.builtUp > 3000 ? `, although the satellite data shows ${(M.outlineCover.builtUp / 1e4).toFixed(1)} ha of built-up land.` : '.')]);
  const tr = M.trees, nt = tr.length;
  if (nt) { const me = tr.filter(t => t.measured).length, osm = tr.filter(t => t.src === 'osm').length;
    rows.push(['Trees', osm / nt >= 0.8 ? 'measured' : me / nt >= 0.8 ? 'derived' : (osm + me) / nt >= 0.2 ? 'partial' : 'estimate', say(`${pc(osm, nt)} of the ${fmt(nt)} trees and shrubs are in OpenStreetMap.`, osm < nt ? 'The others are placed from satellite data.' : '', me ? `${pc(me, nt)} have a height from satellite data${me < nt ? ', the others a typical height' : ''}.` : 'They have a typical height.')]); }
  rows.push(['Land cover', M.lc ? 'estimate' : 'none', M.lc ? `Nine kinds of ground, told apart by rules in the satellite picture${M.s2 ? ` of ${M.s2.date}` : ''} (Sentinel-2).` : 'There is no satellite picture: its switch is off, or none was clear enough.']);
  const row = (t, k, x) => `<p class="dq-row"><b>${t}</b>${dqPill(k)}<br><span class="soft">${x}</span></p>`;
  $('dq').innerHTML = rows.map(([t, k, x]) => row(t, k, escH(x) + (t === 'Map data' && LATE ? ' The data from OpenStreetMap has arrived since. <button type="button" class="quiet" data-late="use">Use the OpenStreetMap data</button>' : ''))).join('') +
    (M.failed || []).map(k => row(escH(SHORT[k] || k), 'none', `${escH(failText(k))} <button type="button" class="quiet" data-retry="${k}">Retry</button>`)).join('');
}
// Cells of the first class (new building or paving) inside the area.
const inOne = r => { const ins = cells(r.n, M.half); return ins ? r.cls.reduce((a, v, q) => a + (v === 1 && ins[q]), 0) : r.count[1]; };
export function report() {
  $('repName').textContent = `${M.site.name || 'Chosen on the map'}, ${modelText()}`; coords($('repCo'), M.site);
  dataQuality(); gapSwitch(); if (!M.people) askPeople(); matters(); numbers();
  const c = M.rep.classes, top = Math.max(...c) || 1, names = ['0–5 % flat', '5–10 % gentle', '10–15 % moderate', '15–25 % steep', 'over 25 %'];
  $('slopeBars').innerHTML = c.map((v, i) => `<div><span>${names[i]}</span><i style="width:${Math.max(1, 100 * v / top)}%"></i><span>${Math.round(v * 100)} %</span></div>`).join('');
  const ov = M.overture && (M.from.overtureBuildings || M.from.overtureLayers), list = [`Elevation: ${M.T.src}${demCredit() ? ` from ${demCredit()}` : ''}.`, M.s2 ? `Satellite picture: Sentinel-2, ${M.s2.date}.` : '', `Maps: OpenStreetMap${M.osmTime ? ' as of ' + M.osmTime.slice(0, 10) : ''}.`,
    ov ? `Overture Maps ${M.overture.slice(0, 10)}: ${fmt(M.from.overtureBuildings)} buildings traced from satellite pictures or from other sources${M.from.overtureLayers ? ', roads, water and land cover' : ''}.` : '', `Building heights that the maps do not have: GHSL (${ATGhsl.names(M.ghsl) || 'none reached'}).`, ownCredit() ? ownCredit() + '.' : '', M.outlineCover ? `Built-up land, to check the outlines: ${ATGhsl.srfCredit}.` : '',
    M.bathy ? `Sea floor: ${M.bathy.src}, down to ${Math.round(-M.bathy.depth)} m.` : '', M.places && M.places.length ? `Place names: ${M.places.length} from Wikidata (${M.heritage.length} listed or historic) and Overture.` : '', M.oam && M.oam.rgb ? `Aerial picture: ${M.oam.credit}.` : '', M.eox && M.eox.rgb ? ATSentinel.eoxCredit + '.' : '', M.satlas && M.satlas.rgb ? ATSentinel.satlasCredit + ' (about 2.5 m; the model can invent small details).' : '', M.lod2 ? `Roof shapes of ${fmt(M.lod2.n)} buildings: ${M.lod2.credit}.` : '', M.parcel && PARCEL && PARCEL.credit ? PARCEL.credit + '.' : ''];
  $('sources').textContent = list.filter(Boolean).join(' ');
}
