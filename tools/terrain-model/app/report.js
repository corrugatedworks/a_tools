// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: look controls, the legend and the report. The list of parts is in ../app.js.
import { marksAgain } from './readyview.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, coords, M, modelText, rad, seg, segVal, MS } from './site.js';
import { cells, inCut, many, nodes } from './area.js';
import { COVER_LOW, coverSentence, coverShare, failText, fewTrees, gapSwitch, LATE, osmWaiting, ownCredit, renderNote, SHORT } from './build.js';
import { classOf, cloudlessCredit, demCredit, elevBreaks, GRID_KINDS, gridMap, lineLook, MAPS, SLR, slrClasses,
  coversText, styleRamps, tpiClass, viewBg, viewSty, wcGrid } from './paint.js';
import { burnNote, changeNote, ensureExtra, hect } from './change.js';
import { buildScene, DIR8, disposeGroup, dress, drawRose, edged, gridSeen, groundTexture, heavy, nameHouses, parts, refit, requestRender, roseSvg, scene, shadows, stage, sunTz, treeMeshes, updateSun, world } from './view.js';
import { editedCount, escH, section } from './inspect.js';
import { busyWhile, dlg, painted } from './frame.js';
import { isOwn, OWN, PARCEL } from './files.js';
import { miniSection } from './sectiondraw.js';
import { buildingsOf, oneEach } from './forms.js';
import { bedText } from './water.js';
import { dqPill, notes, setMapNote } from './layout.js';

// ---------- Look controls ----------
let repaintT = null, due = false;
export function repaint() {
  if (!M || !parts.ground) return;
  clearTimeout(repaintT); due = true;
  repaintT = setTimeout(() => (heavy() ? busyWhile(lineLook() ? 'Drawing the model in lines' : 'Drawing the model', async () => { draw(); await edged(); await painted(); }, { now: true }) : draw()), 60);
}
// Draws at once what still waits its turn, for a picture of the view.
export async function drawn() { if (due) { clearTimeout(repaintT); draw(); } await edged(); }
function draw() {
    due = false;
    if (!M || !parts.ground) return;
    const st = viewSty(); scene.background = new THREE.Color(viewBg()); stage.style.background = viewBg();
    const m = parts.ground.material; m.map.dispose(); m.map = groundTexture();
    world.remove(parts.trees); disposeGroup(parts.trees); parts.trees = treeMeshes(st); parts.trees.visible = $('sTrees').checked; world.add(parts.trees);
    dress(); updateSun();
    legend(); notes(); requestRender();
}
// The line drawing is dark in the dark theme, so its ground, trees and lines are drawn anew with the theme; so is a cut.
window.addEventListener('atools:theme', () => { if (!M || !parts.ground) return; if (segVal('view') === 'section') section(); if (lineLook()) repaint(); });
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
$('sGrid').addEventListener('change', () => { if (parts.frame) { parts.frame.visible = gridSeen(); requestRender(); } });
$('sShadow').addEventListener('change', () => { shadows(); requestRender(); });
let vxT = null;
$('vx').addEventListener('input', () => { clearTimeout(vxT); vxT = setTimeout(() => { if (!M) return; const go = () => { buildScene(); marksAgain(); refit(); }; if (heavy()) busyWhile('Changing the heights', async () => { go(); await edged(); await painted(); }, { now: true }); else go(); }, heavy() ? 400 : 150); });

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
    if (!gm || gm.loading || gm.error) { el.innerHTML = `<p class="say">${!gm && kind === 'chm' ? ($('dChm').checked && $('dTrees').checked ? !(M.failed || []).includes('chm') ? 'There is no tree height data for this place, so the trees have a usual height.' : 'The tree heights could not be loaded, so the trees have a usual height. Build again to retry.' : 'Switch on "Measured tree heights" and "Trees" under "What to load", and build again.') : !gm ? 'Switch on "Satellite pictures and maps" under "What to load", and build again.' : gm.loading ? gm.msg || 'Reading an earlier Sentinel-2 scene…' : gm.error}</p>`; return; }
    const c = new Array(gm.ramp.length).fill(0), ic2 = cells(gm.n, M.half), N2 = many(gm.n * gm.n, ic2); for (let q = 0; q < gm.n * gm.n; q++) { if (ic2 && !ic2[q]) continue; const k = gm.cls(q); if (k >= 0 && k < c.length) c[k]++; }
    rows = gm.ramp.map((col, i) => [col, gm.labels[i], (Math.round(1000 * c[i] / N2) / 10) + '%']);
    if (kind === 'lc' || kind === 'wc' || kind === 'change' || kind === 'burn') rows = rows.map((r, i) => [...r, c[i] * (gm.n === M.s2.n ? M.s2.step ** 2 : 1)]).map(r => [r[0], r[1], (kind === 'change' || kind === 'burn' ? hect : ha)(r[3])]);
  }
  if (kind === 'hist') {
    const src = M.hist && M.hist.occ;
    if (!src) { el.innerHTML = '<p class="say">The water history was not loaded with this model.</p>'; return; }
    const c = new Array(m.ramp.length).fill(0); const ic2 = cells(M.hist.size, M.half), N2 = many(src.length, ic2); src.forEach((v, q) => { if (v && (!ic2 || ic2[q])) c[classOf(v, m.breaks)]++; });
    rows = m.ramp.map((col, i) => [col, m.labels[i], (Math.round(100 * c[i] / N2 * 10) / 10) + '%']);
  }
  el.innerHTML = rows.map(([c, t, v]) => `<p><i style="background:${c}"></i><span>${t}</span><span>${v}</span></p>`).join('');
  setMapNote({ tri: 'This is the average height difference to the ground 10 m around. Under 1 m is smooth. Over 4 m is rocky, broken or terraced ground.',
      tpi: `This compares the ground with its surroundings within ${Math.round(A.tpiRadius)} m. Water and cold air collect in valleys. Ridges get the wind and the views.`,
      curv: 'Water and soil collect in hollows and run off the crests.',
      flood: `This is the height of the ground above the nearest stream, lake, sea or flow line that drains over ${Math.round(Math.max(25e4, MS() * MS() / 16) / 1e4)} ha. Ground under 2 m beside a stream is probably flood plain. It is calculated from the elevation data and does not replace the official flood map.`,
      basins: `${A.basins.length === 1 ? 'There is 1 catchment in the area. It' : `There are ${A.basins.length} catchments in the area. Each one`} drains to one point: where two streams meet, the edge of the area or the sea. The strips with no colour drain straight out of the area.`,
      slr: SLR[$('slrSel').value] ? `This uses the IPCC (AR6) forecasts of the sea level in ${$('slrSel').value}, against 1995–2014, on land connected to the sea. Sinking land, storm surges and errors in the elevation data are not included.` : 'This land would be under water if the sea were this much higher, for example in a storm surge.',
      elev: 'Each colour covers the same height step.', slope: 'You can build without terraces under 5 %. Over 15 % you need retaining walls or a stepped building.', aspect: 'This map shows which way each slope faces. In the northern hemisphere, south slopes get the most sun.', wet: 'Rain water collects where the value is high, as in valley floors and hollows.', ndvi: `From Sentinel-2, ${M.s2 ? M.s2.date : ''}. Dense, healthy plants are above 0.55.`,
      ndmi: `This map shows the water in leaves and soil, from the Sentinel-2 picture of ${M.s2 ? M.s2.date : ''}. Low values in summer mean dry grass, which burns easily.`,
      ndwi: `This map shows open water and wet ground, from the Sentinel-2 picture of ${M.s2 ? M.s2.date : ''}.`,
      ndbi: `This map shows roofs, paving and bare rock, from the Sentinel-2 picture of ${M.s2 ? M.s2.date : ''}. Bare soil has high values too. The land cover map shows them separately.`,
      lc: M.lc ? `Every square of 10 m gets one of nine kinds of ground. This is decided by rules, from the Sentinel-2 picture${M.lc.winterDate ? 's' : ''} of ${M.lc.date}${M.lc.winterDate ? ' and ' + M.lc.winterDate : ''}, the slope, the wetness and the maps of OpenStreetMap and Overture. The rules can be wrong, so check it on site.` : '',
      sunh: `This map shows how many hours of direct sun the ground gets on ${seasonText()}. The shade of the ground, the buildings and the trees is included, but clouds are not.`,
      irr: `This map shows how much energy from the sun reaches the ground and the roofs on ${seasonText()} when the sky is clear. The slope and the shade are included. Cloudy days get less.`,
      wind: (r => r && r.rose ? `This compares the wind speed with open ground, from the slopes, buildings and trees within ${Math.round(Math.min(400, Math.max(150, MS() / 4)))} m on the windy side and the winds of ${seasonText(true)}, ${M.wind.year}. It is a simple estimate and not a wind simulation (CFD). Gusts, turbulence and wind squeezed between buildings are not included.` : '')(M.sw['wind:' + $('season').value]),
      chm: M.chm ? `Canopy height from Meta and WRI Global Canopy Height v2 (1 m, CC BY 4.0), read ${M.chm.via === 'proxy' ? 'through your proxy' : 'from the open copy on Source Cooperative'} on a ${M.chm.res.toFixed(1)} m grid. ${M.chmNote ? `${M.chmNote.changed.toLocaleString('en-US')} trees got their measured height, ${M.chmNote.added.toLocaleString('en-US')} were added where the data shows tall trees, and ${M.chmNote.removed.toLocaleString('en-US')} were removed where it shows none.` : ''} The pictures are a few years old, so trees that were planted or cut since then can be wrong.` : '',
      wc: (w => w ? `ESA WorldCover 2021 (10 m, CC BY 4.0), as the simplified land cover polygons of Overture Maps; water is not in it. It matches the land cover map of Site Model on ${Math.round(100 * w.agree)} % of the land${w.top.length ? '. Largest differences: ' + w.top.join('; ') : ''}.` : 'Overture had no WorldCover polygons here, or Sentinel-2 is off.')(wcGrid()),
      leaf: M.s2w ? `This shows which trees and shrubs stay green in winter (Sentinel-2, ${M.s2w.date}) and which lose their leaves. Evergreen trees are drawn as conifers in the model.` : 'No clear winter scene was found, so the leaf type is not known.',
      change: changeNote(),
      burn: burnNote(), hist: 'This is the share of months under water between 1984 and 2021 (Landsat).' }[kind]);
}
export const seasonText = (wind = false) => ({ summer: wind ? 'June to August' : '21 June', winter: wind ? 'December to February' : '21 December', equinox: wind ? 'spring and autumn' : 'the equinox', year: wind ? 'the whole year' : 'an average day of the year (21 June, the equinoxes and 21 December)' })[$('season').value];
export const ha = a => (a >= 1e6 ? (a / 1e6).toFixed(2) + ' km²' : a >= 1e4 ? (a / 1e4).toFixed(a >= 1e5 ? 0 : 1) + ' ha' : Math.round(a) + ' m²');
const pc = (a, n) => { const v = n ? 100 * a / n : 0; return `${v > 0 && v < 1 ? 'under 1' : v > 99 && v < 100 ? 'over 99' : Math.round(v)} %`; };
const fmt = v => Math.round(v).toLocaleString('en-US'), cap = t => t.replace(/^./, c => c.toUpperCase());
const realB = () => buildingsOf(M.buildings), partsB = () => oneEach(M.buildings.filter(x => !x.wall && !x.bridge && !x.mine));   // the buildings of the data, and their parts
const guessH = x => !x.known && !x.edited && x.est !== '3dbag' && x.est !== 'wikidata';   // a height from satellite data or a rule
const windFrom = () => { if (!M.wind) return null; const R = ATSunWind.rose(M.wind.hours), k = R.freq.indexOf(Math.max(...R.freq)); return { dir: DIR8[k], share: R.freq[k] }; };
// The share of the land less than 2 m above a stream, a lake, the sea or a flow line.
function lowGround() { let low = 0, land = 0; const ins = nodes(M.T.n, M.half); for (let k = 0; k < M.A.hand.length; k++) { if ((M.sea && M.sea[k]) || (ins && !ins[k])) continue; land++; if (M.A.hand[k] < 2) low++; } return low / (land || 1); }
const risen = () => { const s = M.sea ? slrClasses('2100') : null; return s ? s.area[2] : null; };
// ---------- The site in figures: a section of the ground, what covers it, the sun and the wind ----------
const COVERS = [['Buildings', [8], 'var(--ink)'], ['Paving', [7], '#c0b9ad'], ['Trees and shrubs', [1, 2], '#93ab82'], ['Grass', [3], '#cdd8a6'], ['Fields', [4], '#e3d398'], ['Wetland', [5], '#8fbab0'], ['Bare ground', [6], '#dcc7a0'], ['Water', [9], '#8fb4c8']];
export function figures() {
  let c = null; try { c = miniSection(); } catch (e) { console.warn(e); }
  const m = v => Math.round(v) || 0; $('figCut').innerHTML = !c ? '' : `<h3>The ground, west to east</h3><div class="pic">${c.svg}<div class="ends"><span>West</span><span>East</span></div></div><p class="soft sm">This section goes through the middle of the area. The ground lies ${m(c.low) === m(c.high) ? `${m(c.low)} m` : `${m(c.low)} to ${m(c.high)} m`} above the sea on this line.${c.times > 1 ? ` The heights are drawn ${c.times} times larger, so that they can be seen.` : ''}</p>`;
  const n = M.lc && M.lc.count, all = n ? COVERS.reduce((s, [, k]) => s + k.reduce((a, i) => a + (n[i] || 0), 0), 0) : 0;
  const parts = all ? COVERS.map(([t, k, col]) => [t, k.reduce((a, i) => a + (n[i] || 0), 0) / all, col]).filter(p => p[1] >= 0.005).sort((a, b) => b[1] - a[1]) : [];
  $('figCover').innerHTML = !parts.length ? '' : `<h3>Ground cover</h3><div class="cov" role="img" aria-label="${parts.map(([t, v]) => `${t} ${Math.round(100 * v)} %`).join(', ')}">${parts.map(([, v, col]) => `<i style="flex-grow:${v.toFixed(4)};background:${col}"></i>`).join('')}</div><p class="covl">${parts.map(([t, v, col]) => `<span><i style="background:${col}"></i>${t} <b>${Math.round(100 * v)} %</b></span>`).join('')}</p>`;
  const sunSvg = ATSun.pathSvg(M.site.lat, M.site.lng, { year: new Date().getFullYear(), tz: sunTz }).replace(/<rect[^>]*\/>/, '').replace(/<text x="6"[^]*$/, '').replace(/font-size="(8|9|12)"/g, (t, v) => `font-size="${v === '12' ? 22 : 15}"`), wind = roseSvg('year');
  $('figSun').innerHTML = `<h3>Sun and wind</h3><div class="two"><figure><svg class="sunp" viewBox="0 0 300 300" role="img" aria-label="The path of the sun over the year">${sunSvg}</svg><figcaption>The sun on <i class="jun"></i>21 June, on the <i class="eqx"></i>equinoxes and on <i class="dec"></i>21 December</figcaption></figure>${wind ? `<figure class="rose">${wind}<figcaption>Where the wind comes from, in ${M.wind.year}</figcaption></figure>` : ''}</div>`;
}
// ---------- Highlights: a few sentences from the numbers, the most important first ----------
function matters() {
  const r = M.rep, c = r.classes, out = [], add = (t, p) => out.push([t, p]), b = realB(), w = windFrom(), low = lowGround(), sea = risen(), lat = M.site.lat, h = v => `${Math.round(100 * v)} %`;
  const cs = coverShare(); if (cs != null && cs < COVER_LOW) add(cs < 0.02 ? 'Many buildings are missing here.' : 'Some buildings are missing here.', `${coverSentence()}. To see where, switch on "Missing buildings" under View, Layers.`);
  if (c[4] > 0.3) add('The ground is very steep.', `${h(c[4])} of it is steeper than 25 %. You will need terraces and retaining walls.`);
  else if (c[3] + c[4] > 0.3) add('The ground is steep.', `${h(c[3] + c[4])} of it is steeper than 15 %. You will probably need retaining walls or a stepped building.`);
  else if (c[0] > 0.7) add('The ground is almost flat.', `${h(c[0])} of it is flatter than 5 %. You can build without terraces, but plan where the rain water goes.`);
  else add('The ground slopes gently.', `Its average slope is ${Math.round(r.meanSlope)} %. ${c[3] + c[4] > 0.05 ? `Only ${h(c[3] + c[4])} of it is steeper than 15 %.` : 'Hardly any of it is steeper than 15 %.'}`);
  const face = r.aspects.slice(0, 8), k = face.indexOf(Math.max(...face)), wind = w ? `The wind comes mostly from the ${w.dir}.` : '';
  if (r.aspects[8] < 0.5 && face[k] >= 0.2) {
    const d = DIR8[k], sunny = lat >= 0 ? /south/ : /north/, dark = lat >= 0 ? /north/ : /south/;
    add(`The slopes face mostly ${d}.`, [Math.abs(lat) < 20 ? '' : sunny.test(d) ? 'That is good for winter sun.' : dark.test(d) ? 'They get little sun in winter.' : d === 'east' ? 'They get the sun in the morning.' : 'They get the sun in the afternoon.', wind].filter(Boolean).join(' '));
  } else if (w) add(wind, `It does so for ${h(w.share)} of the hours of ${M.wind.year}.`);
  if (low > 0.1) add('Some of the ground is low.', `${h(low)} of it is less than 2 m above a stream, a lake, the sea or the way the rain water runs. Check the official flood map.`);
  if (sea > 0) add('The sea may reach this land.', `If the sea rises as much as the high forecast of the IPCC says, ${ha(sea)} of the land will be under water by 2100.`);
  const g = b.filter(guessH).length; if (b.length && g / b.length > 0.5) add('Check the building heights.', `${g / b.length > 0.95 ? 'Almost all' : pc(g, b.length)} of the heights are estimates.`);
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
  const ch = M.extra.change; if (ch && ch.count) add(ha(inOne(ch) * ch.step ** 2), `New buildings and roads since ${ch.from.slice(0, 4)}`);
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
  $('context').innerHTML = !P ? 'The number of people is being read.' : P.square == null ? 'The number of people could not be loaded. <button type="button" class="quiet" data-do="people">Retry</button>' : ATContext.about;
}
export const askPeople = () => { const m = M; ATContext.load(m, m.area ? inCut : null, () => { if (M === m) numbers(); }); };
$('context').addEventListener('click', e => { if (e.target.closest('[data-do="people"]')) { M.people = null; askPeople(); numbers(); } });
// ---------- How good is the data: how much of each part of the model is measured and how much is estimated ----------
export function dataQuality() {
  const rows = qualityRows();
  const row = (t, k, x) => `<p class="dq-row"><b>${t}</b>${dqPill(k)}<br><span class="soft">${x}</span></p>`;
  $('dq').innerHTML = rows.map(([t, k, x]) => row(t, k, escH(x) + (t === 'Map data' && LATE ? ' The data from OpenStreetMap has arrived since. <button type="button" class="quiet" data-late="use">Use the OpenStreetMap data</button>' : ''))).join('') +
    (M.failed || []).map(k => row(escH(SHORT[k] || k), 'none', `${escH(failText(k))} <button type="button" class="quiet" data-retry="${k}">Retry</button>`)).join('');
}
// The state of the model in short, from the button over the view: what did not answer, and how good each part is.
function aboutModel() {
  if (!M) return;
  const f = M.failed || [], n = realB().length, first = x => x.split(/(?<=\.)\s/)[0], waiting = osmWaiting();
  dlg(`<h2>About this model</h2><p class="soft">${escH(M.site.name || 'Chosen on the map')}, ${modelText()}. It has ${fmt(n)} ${n === 1 ? 'building' : 'buildings'} and ${fmt(M.trees.length)} ${M.trees.length === 1 ? 'tree' : 'trees'}.</p>
    <p class="dq-warn" tabindex="-1" autofocus>This model is built automatically from open data. Buildings, heights and terrain can be missing or wrong. Check it against a survey or official records before relying on it for professional or academic work.</p>
    <p class="dq-row">${heightCounts()}<button type="button" class="link" data-close data-do="feedback">Found an error? Send feedback</button></p>
    <h3>${f.length ? (f.length === 1 ? 'One source did not answer' : `${f.length} sources did not answer`) : waiting ? 'Still waiting for OpenStreetMap' : 'Every source answered'}</h3>
    ${f.map(k => `<p class="dq-row">${escH(failText(k))} <button type="button" class="quiet" data-close data-retry="${k}">Retry</button></p>`).join('')}${f.length > 1 ? `<button type="button" class="link" data-close data-retry="${f.join()}">Try all again</button>` : ''}
    ${f.length && waiting ? '<p class="dq-row">OpenStreetMap is still being asked.</p>' : ''}${LATE ? '<p class="dq-row">The data from OpenStreetMap has arrived since. <button type="button" class="quiet" data-close data-late="use">Use the OpenStreetMap data</button></p>' : ''}
    <h3>How good is the data?</h3><div class="dq">${qualityRows().filter(([t]) => t !== 'Building heights').map(([t, k, x]) => `<p class="dq-row"><b>${t}</b>${dqPill(k)}<br><span class="soft">${escH(first(x))}</span></p>`).join('')}</div>
    <button type="button" class="btn qt wide" data-close data-do="report">Open the report</button><button type="button" class="btn qt wide" data-close>Close</button>`);
}
$('aboutModel').addEventListener('click', aboutModel);
// How many buildings have a height from where, in numbers. A height from the number of floors on the map counts as map
// data; one from satellite data or from the kind of building or landmark is an estimate.
function heightCounts() {
  const b = realB(), n = b.length; if (!n) return '';
  const own = b.filter(x => isOwn(x) && x.known && !x.edited).length, ed = b.filter(x => x.edited).length, maps = b.filter(x => (x.known || x.est === '3dbag') && !isOwn(x) && !x.edited).length, wiki = b.filter(x => !x.known && !x.edited && x.est === 'wikidata').length, est = n - own - ed - maps - wiki;
  const of = (k, from) => k ? `${fmt(k)} ${k === 1 ? 'has a height' : 'have a height'} ${from}. ` : '';
  return `Building heights, out of ${fmt(n)}: ${fmt(maps)} from the map data${M.lod2 ? ' and 3DBAG' : ''} and ${fmt(est)} estimated. ${of(wiki, 'from Wikidata')}${of(own, 'from your file')}${of(ed, 'that you changed')}<br>`;
}
function qualityRows() {
  const rows = [], lvl = (good, n) => !n ? 'none' : good / n >= 0.8 ? 'measured' : good / n >= 0.2 ? 'partial' : 'estimate', say = (...x) => cap(x.filter(Boolean).join(' '));
  const T = M.T, lid = /lidar/.test(T.src);
  rows.push(['Ground', lid ? 'measured' : T.ground === 'bare' ? 'derived' : 'measured', say(`The heights come from ${T.src}.`, lid ? '' : T.ground === 'bare' ? 'The roofs and the trees were removed by calculation.' : 'In towns and woods, roofs and trees push the ground up a little.',
    M.eased ? `In some places the measured ground jumps suddenly. These jumps are smoothed at ${(100 * M.eased / M.T.z.length).toFixed(1)} % of the points in the model, the 3D files, the 3D print and the laser files. The maps, the drawings and the GIS files are made without this smoothing.` : '',
    M.works && M.works.faced ? 'The city walls here hold up banks of earth, which the ground already shows, so these walls are not drawn.' : '')]);
  const W = M.works || {}, dug = W.scarps + W.ditches > 0;
  if (dug || W.theatres) rows.push(['Shaped ground', 'estimate', say(dug ? 'The measured ground does not show the banks and ditches of the old site here. They are shaped from their lines on the map, with a usual height and depth.' : '',
    W.theatres ? `${W.theatres === 1 ? 'An antique theatre on a slope is' : fmt(W.theatres) + ' antique theatres on a slope are'} shaped into the ground from the outline on the map.` : '', 'The model, its files and the drawings have this estimated shape. The slope, water and flood maps keep the measured ground.')]);
  if (M.water === 'bed' && bedText()) rows.push(['Bed of the water', M.ground.bed.rivers || !M.floor ? 'estimate' : 'measured', bedText()]);
  rows.push(['Map data', M.mapSrc === 'OpenStreetMap' ? 'measured' : M.mapSrc === 'none' ? 'none' : 'partial', M.mapSrc === 'none' ? 'No map answered, so there are no roads, water, green areas or buildings.' : `Roads, water, green areas and buildings come from ${M.mapSrc || 'OpenStreetMap'}.`]);
  const b = realB(), n = b.length;
  if (n) {
    const own = b.filter(isOwn).length, ownH = b.filter(x => isOwn(x) && x.known && !x.edited).length, mapped = b.filter(x => (x.known || x.est === '3dbag') && !isOwn(x) && !x.edited).length, lm = b.filter(x => !x.known && !x.edited && (x.est === 'wikidata' || x.est === 'landmark rule' || x.est === 'stage rule')).length, ed = b.filter(x => x.edited).length, rest = n - mapped - ownH - lm - ed;
    const traced = b.filter(x => x.tags && x.tags['overture:source'] != null).length, osm = n - own - traced;
    rows.push(['Building heights', lvl(mapped + ed, n), say(ownH ? `Your file gives a height for ${pc(ownH, n)} of the buildings.` : '', `The maps${M.lod2 ? ' and 3DBAG' : ''} give a height for ${pc(mapped, n)} of the ${fmt(n)} buildings.`, lm ? `${pc(lm, n)} are landmarks, with a height from Wikidata or from their kind.` : '', ed ? `You changed the height of ${pc(ed, n)}.` : '', rest ? `The others, ${pc(rest, n)}, are estimated from satellite data or from the kind of building.` : '')]);
    const cs = coverShare(), ck = cs == null ? null : cs < 0.3 ? 'estimate' : cs < COVER_LOW ? 'partial' : null;
    rows.push(['Building outlines', ck || ((traced + own) / n > 0.5 && traced > own ? 'derived' : 'measured'), say(cs != null ? coverSentence() + '.' : '', own ? `${pc(own, n)} of the outlines are from your file${OWN ? ` (${OWN.name})` : ''}.` : '', osm ? `${pc(osm, n)} of the outlines come from OpenStreetMap.` : '', traced ? `${pc(traced, n)} were traced from satellite pictures (Overture Maps).` : '')]);
    const lod = M.lod2 ? M.lod2.n : 0, rd = M.roofs ? M.roofs.n - M.roofs.guessed : 0, rg = M.roofs ? M.roofs.guessed : 0, all = lod + rd + rg;
    rows.push(['Roof shapes', !all ? 'none' : lod + rd >= rg ? 'partial' : 'estimate', !all ? ($('dRoofs').checked ? 'The maps give no roof shapes here, so all roofs are flat.' : 'All roofs are flat, because Roofs is set to Flat on the Place page.') :
      say(lod ? `${fmt(lod)} ${lod === 1 ? 'roof comes' : 'roofs come'} from 3DBAG.` : '', rd ? `The maps give ${rd === 1 ? 'one roof shape' : fmt(rd) + ' roof shapes'}.` : '', rg ? `${fmt(rg)} small ${rg === 1 ? 'house has' : 'houses have'} a guessed roof.` : '', all < n ? 'All others are flat.' : '')]);
    const E = {}; partsB().forEach(x => { if (x.form && x.form.kind && ATForms.drawn(x.form)) E[x.form.kind] = (E[x.form.kind] || 0) + 1; }); const some = (k, one, more) => (k ? `${fmt(k)} ${k === 1 ? one : more}` : ''), parts = [some(E.church, 'church with a nave and a roof', 'churches with a nave and a roof'), some(E.hall, 'large historic building with a hipped roof', 'large historic buildings with a hipped roof'), some(E.yard, 'inn or school with a courtyard', 'inns or schools with a courtyard'), some(E.stage, 'stage building of an antique theatre', 'stage buildings of antique theatres'), some(E.theatre, 'antique theatre with rows of seats', 'antique theatres with rows of seats'), some(E.arena, 'amphitheatre with rows of seats', 'amphitheatres with rows of seats'), some(E.old, 'house of an old town with a pitched roof', 'houses of an old town with a pitched roof'), some(new Set(M.buildings.filter(x => x.historicArea === 'bazaar' || x.historicArea === 'bedesten').map(x => x.grp || x)).size, 'covered market', 'covered markets'), some(M.buildings.filter(x => x.roof && x.roof.many).length, 'building with many small domes', 'buildings with many small domes')].filter(Boolean), figs = M.buildings.filter(x => x.figure).length;
    if (parts.length || figs) rows.push(['Shapes of historic buildings', 'estimate', say(parts.length ? `The map gives only the outline of some historic buildings, so their usual shape is estimated: ${parts.join(', ')}.` : '', figs ? `${figs === 1 ? 'One monument is' : fmt(figs) + ' monuments are'} drawn as a simple figure of ${figs === 1 ? 'its' : 'their'} kind, such as a statue or an obelisk.` : '', parts.length ? 'Click a building to change its shape.' : '')]);
  } else rows.push(['Buildings', 'none', 'The maps have no buildings here' + (M.outlineCover && M.outlineCover.builtUp > 3000 ? `, although the satellite data shows ${(M.outlineCover.builtUp / 1e4).toFixed(1)} ha of built-up land.` : '.')]);
  const S = M.buildings, has = f => S.some(f), more = M.lay.moreWalls || 0, risen = has(x => x.ramp);
  if (has(x => x.bridge)) rows.push(['Bridges', 'estimate', say('The map gives the line of a bridge and rarely its height.', risen ? 'Where a road or a railway passes under a bridge, the bridge is raised to leave 5 m for it, and the roads that lead up to it climb.' : '', has(x => x.lower) ? 'A covered path under a bridge is drawn as its lower floor, with closed rooms between two such paths. The rooms are an estimate.' : '', has(x => x.piers || x.arch) ? 'Piers and arches stand at a usual distance from each other where the map does not show them.' : '', has(x => x.cable) ? 'The cables are drawn from the towers on the map.' : '')]);
  const works = [has(x => x.work === 'aqueduct') && 'the arches of aqueducts', has(x => x.gate || x.work === 'gate') && 'the openings of gates', has(x => x.work === 'dam') && 'the top of the dam', has(x => x.open) && 'the posts under open roofs', has(x => x.site) && 'the height of the walls in old sites'].filter(Boolean);
  if (works.length) rows.push(['Other structures', 'estimate', say(`The map does not give everything about them. Estimated here: ${works.join(', ')}.`, more ? `There are very many walls in the old site, so ${fmt(more)} of the shortest are only lines on the ground.` : '')]);
  const tr = M.trees, nt = tr.length;
  if (nt) { const me = tr.filter(t => t.measured).length, osm = tr.filter(t => t.src === 'osm').length;
    rows.push(['Trees', osm / nt >= 0.8 ? 'measured' : me / nt >= 0.8 ? 'derived' : (osm + me) / nt >= 0.2 ? 'partial' : 'estimate', say(`${pc(osm, nt)} of the ${fmt(nt)} trees and shrubs are in OpenStreetMap.`, osm < nt ? 'The others are placed from satellite data.' : '', me ? `${pc(me, nt)} have a height from satellite data${me < nt ? ', the others a typical height' : ''}.` : 'They have a typical height.')]); }
  // Said first where the measured heights show nearly nothing. How many places lost their tree says nothing about
  // that: on scrubland the satellite picture gives many candidates while real trees stand next to them.
  if (M.chmNote && fewTrees(M.chm)) { const gone = M.chmNote.removed, t = 'The tree height data shows hardly any trees of 2 m or more here' + (gone ? `, so ${gone === 1 ? 'one place that looks' : fmt(gone) + ' places that look'} like trees in the satellite picture ${gone === 1 ? 'is' : 'are'} left without a tree. ${gone === 1 ? 'It is probably a low bush' : 'They are probably low bushes'}.` : '.');
    if (nt) { const r = rows[rows.length - 1]; r[2] = t + ' ' + r[2]; } else rows.push(['Trees', 'measured', t]); }
  rows.push(['Land cover', M.lc ? 'estimate' : 'none', M.lc ? `Rules sort the Sentinel-2 satellite picture${M.s2 ? ` of ${M.s2.date}` : ''} into nine kinds of ground, so it can be wrong in places.` : 'There is no satellite picture, because it was switched off or all of them were cloudy.']);
  return rows;
}
// Cells of the first class (new building or paving) inside the area.
const inOne = r => { const ins = cells(r.n, M.half); return ins ? r.cls.reduce((a, v, q) => a + (v === 1 && ins[q]), 0) : r.count[1]; };
export function report() {
  $('repName').textContent = `${M.site.name || 'Chosen on the map'}, ${modelText()}`; coords($('repCo'), M.site);
  dataQuality(); gapSwitch(); if (!M.people) askPeople(); figures(); matters(); numbers();
  const c = M.rep.classes, top = Math.max(...c) || 1, names = ['0–5 % flat', '5–10 % gentle', '10–15 % moderate', '15–25 % steep', 'over 25 %'];
  $('slopeBars').innerHTML = c.map((v, i) => `<div><span>${names[i]}</span><i style="width:${Math.max(1, 100 * v / top)}%"></i><span>${Math.round(v * 100)} %</span></div>`).join('');
  const ov = M.overture && (M.from.overtureBuildings || M.from.overtureLayers), list = [`Elevation: ${M.T.src}${demCredit() ? ` from ${demCredit()}` : ''}.`, M.s2 ? `Satellite picture: Sentinel-2, ${M.s2.date}.` : '', `Maps: OpenStreetMap${M.osmTime ? ' as of ' + M.osmTime.slice(0, 10) : ''}.`,
    ov ? `Overture Maps ${M.overture.slice(0, 10)}: ${fmt(M.from.overtureBuildings)} buildings traced from satellite pictures or from other sources${M.from.overtureLayers ? ', roads, water and land cover' : ''}.` : '', `Building heights that the maps do not have: GHSL (${ATGhsl.names(M.ghsl) || 'none reached'}).`, ownCredit() ? ownCredit() + '.' : '', M.outlineCover ? `Built-up land, to check the outlines: ${ATGhsl.srfCredit}.` : '',
    M.bathy ? `Sea floor: ${M.bathy.src}, down to ${Math.round(-M.bathy.depth)} m.` : '', M.places && M.places.length ? `Place names: ${M.places.length} from Wikidata (${M.heritage.length} listed or historic) and Overture.` : '', M.oam && M.oam.rgb ? `Aerial picture: ${M.oam.credit}.${coversText(M.oam) ? ` It covers ${coversText(M.oam)}` : ''}` : '', M.cloudless && M.cloudless.rgb ? cloudlessCredit(M.cloudless) + '.' : '', M.satlas && M.satlas.rgb ? ATSentinel.satlasCredit + ' (about 2.5 m; the model can invent small details).' : '', M.lod2 ? `Roof shapes of ${fmt(M.lod2.n)} buildings: ${M.lod2.credit}.` : '', M.parcel && PARCEL && PARCEL.credit ? PARCEL.credit + '.' : ''];
  $('sources').textContent = list.filter(Boolean).join(' ');
}
