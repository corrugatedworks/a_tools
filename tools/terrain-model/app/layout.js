// Site Model: the setup steps, the results card, the ground layer picker, and the start. The list of parts is in ../app.js.
import './files.js';   // first, so that the parts run in the order of ../app.js
import { $, DETAIL, M, pick, PRINT, segVal, site, SIZE } from './site.js';
import { askRebuild, build, BUILD_ID, DATA, dataKey } from './build.js';
import { LC_RAMP, MAPS, paint, STYLE } from './paint.js';
import { camera, controls, hitAt, parts, renderer, requestRender, scene, setView, sun } from './view.js';
import { NAMES } from './labels.js';
import { ED, editable, infoAt, pickLayer, resetEdits, SEL, setHeight, undoEdit } from './inspect.js';
import { buildingGroups, exportScene, groupBuildings, pieceOf, planPng, wallShell } from './export.js';
import { print3mf, printBodies, printFont, printNote, printOpts, printParts, printPreview, printStl } from './print3d.js';
import { geoJson, geoTiff } from './geodata.js';
import { planSvg } from './drawing.js';
import { blockCsv, blockSheets, blockStl, explode, laser, laserBlocks, laserFiles, togglePrint } from './laser.js';
import { AFTER, afterState, applying, linkHash, loadRef, openLink, openProject, OWN, PARCEL, projectJson, queueHash,
  REF, setAfter, setApplying, UNDER } from './files.js';

// ---------- Layout: setup steps, the results card, the ground layer picker ----------
const card = ATools.resultsCard('#results');
export const sizeText = () => SIZE >= 1000 ? SIZE / 1000 + ' km' : SIZE + ' m';
// The setup panel folds to a strip of its steps once there is a model. The main action then says Rebuild, and is
// lit when a setting that the build reads (site, size, detail, data, shaping) differs from the model's.
export const strip = ATools.panelStrip('.tool > .panel');
const BUILD_IDS = ['dBuild', 'dRoofs', 'dRoofGuess', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dPlaces', 'dHist', 'dBathy', 'dChm', 'dLod2', 'rPads', 'rBench', 'rChan', 'bDefH', 'bFloorH'];
export const buildSig = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, DETAIL, segVal('ground'), ...BUILD_IDS.map(id => { const e = $(id); return !e ? null : e.type === 'checkbox' ? e.checked : e.value; })]);
export let builtSig = null;
export function buildState() {
  const b = $('build'), done = !!M && builtSig != null, dirty = done && buildSig() !== builtSig;
  $('buildLabel').textContent = done ? 'Rebuild' : 'Build model';
  b.classList.toggle('quiet', done && !dirty); b.classList.toggle('dirty', dirty);
  b.title = dirty ? 'A setting changed since the model was built: build it again' : done ? 'Build the same model again from the live data' : '';
}
['click', 'change', 'input'].forEach(t => document.addEventListener(t, () => setTimeout(buildState)));
export function buildSum() { $('buildSum').textContent = `${sizeText()} · ${(document.querySelector('#detail button.on') || {}).textContent || ''}${segVal('ground') === 'bare' ? ' · bare ground' : ''}`.toLowerCase(); }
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
export const GL_ROWS = Object.fromEntries(GL.flatMap(([cat, , rows]) => rows.map(([k, name, desc]) => [k, { cat, name, desc }])));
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
export const dqPill = k => `<span class="dq-pill ${k}" title="${DQ_TIP[k]}">${DQ_NAME[k]}</span>`;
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
export function glDraw() {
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
export function foldSums() {
  const v = $('cInt').value, ci = v === 'auto' ? (M ? M.interval : 'auto') : +v;
  ATools.foldSummary($('fLines'), (ci ? `contours ${ci}${ci === 'auto' ? '' : ' m'}` : 'no contours') + ($('sFlow').checked ? ' · flow' : ''));
  const sw = [...document.querySelectorAll('#showList input')];
  ATools.foldSummary($('fShow'), `${sw.filter(i => i.checked).length} of ${sw.length}`);
}
['cInt', 'sFlow'].forEach(id => $(id).addEventListener('change', foldSums));
document.querySelectorAll('#showList input').forEach(i => i.addEventListener('change', foldSums));
glDraw(); foldSums();
// After a build: the card with the site, the view tools, the done steps.
export function layoutAfterBuild() {
  const T = M.T, nb = M.buildings.filter(b => !b.wall && !b.bridge).length;
  $('rcTitle').textContent = M.site.name || `${M.site.lat.toFixed(4)}, ${M.site.lng.toFixed(4)}`;
  $('rcMeta').textContent = `${Math.round(T.min).toLocaleString('en-US')}–${Math.round(T.max).toLocaleString('en-US')} m · ${nb.toLocaleString('en-US')} bldgs`;
  const first = $('results').hidden; card.open(true); if (first) card.show('layers');
  ['viewTools', 'viewHint'].forEach(id => { $(id).hidden = false; });
  ATools.stepDone($('gData')); ATools.stepDone($('gShape'));
  glDraw(); foldSums(); queueHash();
}
export function filesStep() { ATools.stepDone($('gFiles'), !!(PARCEL || REF || UNDER || OWN)); }

$('build').onclick = async () => {
  pick.atFull && pick.atFull(false);
  const P = AFTER; setAfter(null); await build();
  if (P && M) { setApplying(true); try { afterState(P, false); } finally { setApplying(false); queueHash(); } }   // a large shared model: its layer and view
};
window.TM = { askLate: () => askRebuild(BUILD_ID, DATA.v.osm.v, dataKey()), wallShell, editable, printParts, printPreview, printFont, printBodies, buildingGroups, groupBuildings, pieceOf, togglePrint, laserBlocks, printOpts, printNote, print3mf, hitAt, infoAt, get lastMeasure() { return M && M.lastMeasure; }, get camera() { return camera; }, get controls() { return controls; }, requestRender: () => requestRender(), projectJson, openProject, loadRef, get REF() { return REF; }, get UNDER() { return UNDER; }, get applying() { return applying; }, linkHash, openLink, get M() { return M; }, get SEL() { return SEL; }, get edits() { return Object.fromEntries(ED.h); }, setHeight, undoEdit, resetEdits, build, exportScene, planSvg, planPng, get names() { return NAMES.map(n => ({ name: n.p.name, t: n.t, x: n.p.x, y: n.p.y, box: [n.x0, n.y0, n.x1, n.y1] })); }, laser, blockSheets, blockCsv, blockStl, laserFiles, get print() { return [...PRINT]; }, get pickLayer() { return pickLayer; }, explode, get parts() { return parts; }, printStl, geoJson, geoTiff, paint, setView, scene, renderer, sun, get camera() { return camera; } };
// A shared link (#at=…) opens its model; without one the site the other tools keep is used, as before.
if (location.hash.length > 1) openLink(location.hash);

// For the other parts: an imported name can be read there but not assigned.
export function setBuiltSig(v) { builtSig = v; }
