// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the four steps (Place, Explore, Report, Export), the layers, the default view, and the start. The list of parts is in ../app.js.
import './draw.js';   // first, so that the parts run in the order of ../app.js
import { areaText, CUT, decode, encode, spans, tooBig } from './area.js';
import { $, AREA, coords, setArea, DETAIL, fitMap, M, MS, pick, picking, PRINT, segVal, site, SIZE } from './site.js';
import { ABOUT as MORE, app, busyWhile, clearMsg, did, dlg, forget, ic, msg, onSync, phone, redo, result, setIcon, shut, step, sync, syncSoon, undo } from './frame.js';
import { askRebuild, build, BUILD_ID, contourInterval, coverSentence, coverShare, DATA, dataKey, stopBuild } from './build.js';
import { buildingsOf } from './forms.js';
import { groundPicture, lineLook, MAPS, paint } from './paint.js';
import { PANEL, buildScene, camera, controls, DIR0, dirty, dayText, dress, faceOn, fit, go, gridOut, gridSeen, hitAt, hourText, parts, refit, renderer, requestRender, scene, setDay, setView, shadows, shadowsOut, stopMove, sun, sunUsed, touched, updateSun, useSun } from './view.js';
import { cubePoint } from './cube.js';
import { repaint } from './report.js';
import { NAMES } from './labels.js';
import { mineFacts, mineIn, mineOf } from './mine.js';
import { chosen, READY, readyList } from './ready.js';
import { addAll, addReady, marksAgain, offReady } from './readyview.js';
import { sunNow, sunReady, sunSays, sunSvg, wallAdvice } from './sunplan.js';
import { drawMine, ED, editable, editedCount, fmtH, forgetLine, infoAt, lining, pickLayer, resetEdits, sameSite, SEL, select, setHeight, setMine, undoEdit } from './inspect.js';
import { buildingGroups, exportScene, fileMb, groupBuildings, pieceOf, sendKind, wallShell } from './export.js';
import { joinReady, print3mf, printBodies, printFont, printNote, printOpts, printParts, printPreview, printStl } from './print3d.js';
import { geoJson, geoTiff } from './geodata.js';
import { pictureSvg, planSvg, previewSoon, scaleOptions } from './drawing.js';
import { sectionDxf, sectionSvg } from './sectiondraw.js';
import { cutFrame, streets } from './cutline.js';
import { blockCsv, blockSheets, printBeds, shapesReady, explode, hasWater, laser, laserBlocks, laserFiles, made, pickMode, togglePrint } from './laser.js';
import { AFTER, afterState, applying, clearOwn, copyLink, copyText, linkHash, loadRef, openLink, openProject, OWN, PARCEL, projectJson, queueHash,
  REF, removeFile, setAfter, takeFile, unsaved, setApplying, UNDER } from './files.js';

const all = (q, r = document) => [...r.querySelectorAll(q)], press = (id, v) => { const b = document.querySelector(`#${id} [data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
export const sizeText = () => AREA ? areaText(AREA) : SIZE >= 1000 ? +(SIZE / 1000).toFixed(2) + ' km' : SIZE + ' m';

// ---------- The four steps and their pages in the one panel ----------
export let JOB = 'place', PROG = null, TAB = 'layers';
export const laserOn = () => JOB === 'export' && PROG === 'laser', printOn = () => JOB === 'export' && PROG === 'print' && $('xPreview').checked;
const PAGE_AT = {};   // how far each page was scrolled
let shown = 'place';
export function panel() {
  const busy = $('build').disabled, first = !M, key = JOB + (JOB === 'explore' ? TAB : JOB === 'export' ? PROG || '' : ''), body = $('body');
  app.classList.toggle('start', first); $('start').hidden = !first || busy;
  if (!first && $('placeTop').parentElement === $('start')) { const p = document.querySelector('[data-page="place"]'); p.append($('placeTop'), $('placeAdv')); $('foot').prepend($('buildRow')); if (phone()) $('placeAdv').prepend($('buildAgain')); }   // from the first card into the panel
  if (shown !== key) PAGE_AT[shown] = body.scrollTop;
  all('[data-page]').forEach(p => { p.hidden = p.dataset.page !== JOB; });
  all('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== TAB; }); all('#xTabs [data-tab]').forEach(b => { const on = b.dataset.tab === TAB; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('topCo').hidden = first; placeHead();
  if (!first) $('buildRow').hidden = JOB !== 'place';
  app.classList.toggle('inplace', !first && JOB === 'place'); app.classList.toggle('inprog', JOB === 'export' && !!PROG);   // how high the panel is on a phone
  $('progList').hidden = !!PROG; $('progPage').hidden = !PROG; $('dlFoot').hidden = JOB !== 'export' || !PROG; $('foot').hidden = !first && $('buildRow').hidden && $('dlFoot').hidden;
  all('#jobs [data-job]').forEach(b => { b.classList.toggle('on', b.dataset.job === JOB); b.disabled = first; });
  const map = $('map'), was = map.hidden; map.hidden = !first && JOB !== 'place'; if (was && !map.hidden) { pick.invalidateSize(); fitMap(); pick.setZoom(pick.getZoom() - 2, { animate: false }); }   // the last chosen place, with what is around it
  $('backModel').hidden = first || JOB !== 'place'; $('chgPlace').hidden = first || JOB === 'place'; app.classList.toggle('chg', !$('chgPlace').hidden);
  ['bar', 'cube'].forEach(id => { $(id).hidden = first || JOB === 'place'; });
  if (shown !== key) { body.scrollTop = PAGE_AT[key] || 0; shown = key; }
  updateSun(); barUi(); notes(); requestRender();
}
let cameFrom = 'explore';   // the step that Back to model returns to
// On a phone each step opens the panel at its usual height, so that the model stays in sight above it, whatever height it was pulled to.
const usualHeight = () => { if (phone()) document.documentElement.style.removeProperty('--sh2'); };
export function job(j) {
  if (!M) return;
  if (j === 'place' && JOB !== 'place') cameFrom = JOB;
  if (picking) pickMode(false);
  if (SEL) select(null);
  if (j !== JOB) usualHeight(); JOB = j; if (phone()) shut(false);
  modes(); panel(); refit(); sync();
}
export function setTab(t) { TAB = t; modes(); panel(); }
// ---------- Export: the program, and the file it takes ----------
const PROGS = { rhino: ['3dm'], sketchup: ['dae'], autocad: ['dxf'], bim: ['ifc'], blender: ['glb'], other: ['obj'], plan: ['pdf', 'draw'], gis: ['geojson', 'gis'], print: ['3mf'], laser: ['ldxf', 'laser'] };
const EXT = { ldxf: '.dxf', lbrn: '.lbrn2', lpdf: '.pdf', lsvg: '.svg', pngsheet: '.png', svgview: '.svg', dxfcut: '.dxf', shp: '.zip', tifslope: '.tif', tifhand: '.tif', tifmap: '.tif' };
const FMT = { other: 'obj', gis: 'geojson', print: '3mf', laser: 'ldxf' };
const planKind = () => ($('pWhat').value === 'view' ? ($('pFile').value === 'svg' ? 'svgview' : 'png') : $('pFile').value === 'png' ? 'pngsheet' : ['svg', 'dxf'].includes($('pFile').value) ? { svg: 'svg', dxf: 'dxfcut' }[$('pFile').value] : 'pdf');
const fileKind = () => (PROG === 'plan' ? planKind() : FMT[PROG]) || (PROG && PROGS[PROG][0]);
export function setProg(p) {
  if (picking) pickMode(false);
  PROG = p; if (p) { $('progName').textContent = document.querySelector(`[data-prog="${p}"]`).firstChild.textContent; all('[data-prog-for]').forEach(e => { e.hidden = !e.dataset.progFor.split(' ').includes(p); }); press('dlTab', PROGS[p][1] || 'model'); }
  if (p === 'plan') { if ($('pWhat').value === 'section' && segVal('view') !== 'section') press('view', 'section'); scaleOptions(); }
  modes(); panel(); refit(p === 'laser' || p === 'print'); sync();
}
// The print and the laser plates show in the view while their page is open.
let wantPrint = true;
function modes() {
  const set = (id, on, run) => { const e = $(id); if (e.checked === on) return; e.checked = on; run(); };
  set('xPreview', !!M && JOB === 'export' && PROG === 'print' && wantPrint, printPreview); set('lExplode', !!M && laserOn(), explode);
}
$('xPreview').addEventListener('change', () => { wantPrint = $('xPreview').checked; refit(); });

// ---------- Over the view: the bar, the section, the legend and what is switched on ----------
let moved = 0;
export function barUi() {
  if (!M) return;
  $('bar').classList.toggle('tight', !phone() && $('stage').clientWidth < 720);
  const v = segVal('view'), la = laserOn(), sec = v === 'section' && !la && JOB !== 'place';
  const pl = la && !!parts.plates; $('secBox').hidden = !sec; $('lExpBox').hidden = !pl; $('extra').hidden = JOB === 'place' || (!sec && !pl);
  const pj = $('proj'), kind = $('secKind'); (phone() ? pj : $('secBox')).append(kind); pj.hidden = !(phone() && sec);
  all('#secDir button').forEach(b => { b.textContent = { ew: phone() ? 'N–S' : 'North–south', ns: phone() ? 'E–W' : 'East–west', line: phone() ? 'Line' : 'Draw a line' }[b.dataset.v]; }); $('secFlipGo').hidden = !!lining;
  $('barMore').classList.toggle('on', phone() && (v === 'section' || $('measureBtn').classList.contains('on')));
  const st = $('stage'), room = (st.clientWidth - Math.max($('bar').offsetWidth, $('extra').offsetWidth)) / 2;
  $('hint').hidden = JOB === 'place' || moved > 2 || v === 'plan' || la || st.clientWidth < 1000 || room < 185 || !matchMedia('(hover:hover)').matches;
}
$('stage').addEventListener('pointerdown', e => { if (e.target.matches('canvas.gl') && ++moved > 2) $('hint').hidden = true; }, true);
let legOpen = false;
const AI_NOTE = 'This picture is sharpened by AI. Details that you see may not be real, so check them on site.';
export function notes() {
  const k = $('mapOn').value, sat = segVal('style') === 'sat', under = k && !sat && +$('under').value > 0, on = !!M && JOB !== 'place' && !laserOn() && !printOn(), box = $('legBox'), pic = on && (sat || under) ? groundPicture() : null;
  const ai = !!pic && pic.kind === 'satlas';
  box.hidden = !(on && (k || sat)) && !ai; box.classList.toggle('only', !k && !sat); box.classList.toggle('fold', phone() && !legOpen);
  $('legHead').hidden = !k && !sat; $('legend').hidden = !k; $('legTitle').textContent = (k === 'change' || k === 'burn' ? MAPS[k].title : k ? GL_ROWS[k].name : pic ? pic.name : GL_ROWS[''].name) + (k === 'slope' ? ', per cent' : '');
  $('legSat').hidden = !ai; $('legSat').innerHTML = `${ic('info')}<span>${AI_NOTE}</span>`;
  const c = [], chip = (t, a, n) => c.push(`<div class="chip"><span>${t}</span><button type="button" class="cx" data-do="${a}" data-name="${n}" aria-label="${n}">${ic('x')}</button></div>`);
  if (on && sunUsed) chip(phone() ? `Sun ${hourText()}` : `Sun on ${dayText()}, ${hourText()}`, 'sunoff', 'Back to the usual light');
  if (on && +$('vx').value !== 1) chip(`${phone() ? 'Ground' : 'Ground raised'} × ${+$('vx').value}`, 'exoff', 'Back to the true heights');
  $('chips').innerHTML = c.join('');
  $('aboutModel').hidden = !M || JOB === 'place';
}
$('legBox').addEventListener('click', e => { if (phone() && !e.target.closest('.cx')) { legOpen = !legOpen; notes(); } });

// ---------- Build: what the button says ----------
const BUILD_IDS = ['dBuild', 'dRoofs', 'dRoofGuess', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dPlaces', 'dHist', 'dChm', 'dLod2', 'rPads', 'rBench', 'bDefH', 'bFloorH'];
export const placeSig = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, encode(AREA)]);
export const buildSig = () => JSON.stringify([+site.lat.toFixed(6), +site.lng.toFixed(6), SIZE, encode(AREA), DETAIL, segVal('ground'), ...BUILD_IDS.map(id => { const e = $(id); return !e ? null : e.type === 'checkbox' ? e.checked : e.value; })]);
export let builtSig = null;
const builtPlace = () => (builtSig == null ? null : JSON.stringify(JSON.parse(builtSig).slice(0, 4)));   // the place, size and shape the model was built for
export const placeWaits = () => !!M && builtSig != null && placeSig() !== builtPlace();   // another place is chosen and not built yet
export const eta = () => SIZE > 3500 ? ['about 2 minutes', 120] : SIZE > 1400 ? ['about a minute', 60] : ['about half a minute', 30];
export function buildState() {
  const b = $('build'), done = !!M && builtSig != null, dirtySig = done && buildSig() !== builtSig, back = done && !dirtySig;
  $('buildLabel').textContent = !done ? 'Build model' : back ? 'Back to the model' : !placeWaits() ? 'Build again' : 'Build the new place';
  const over = tooBig(AREA); b.setAttribute('aria-disabled', over);   // a press says why (build)
  $('buildSum').textContent = back || over ? '' : eta()[0]; $('buildAgain').hidden = !back;
  const kept = done && ED.h.size && placeWaits() && !sameSite(ED.site, site); $('buildWarn').hidden = !kept; if (kept) $('buildWarn').textContent = `If you build the new place, you lose the ${ED.h.size === 1 ? 'height you changed on 1 building' : `heights you changed on ${ED.h.size} buildings`}.`;
  b.classList.toggle('pri', !back); b.classList.toggle('qt', back); b.classList.toggle('dirty', dirtySig);
}
export function buildSum() { $('placeSize').textContent = M && JOB !== 'place' ? (M.area ? areaText(M.area) : MS() >= 1000 ? +(MS() / 1000).toFixed(2) + ' km' : MS() + ' m') : sizeText(); }
// The name and the coordinates at the top belong to what is seen: the model, or on the Place page the chosen place.
function placeHead() { const s = M && JOB !== 'place' ? M.site : site; coords($('topCo'), s); $('placeName').textContent = s.name || 'Chosen on the map'; buildSum(); }
onSync(() => { buildState(); placeHead(); if (M) { notes(); barUi(); } fileUi(); });
// The streets that the cut crosses, as a sentence: how wide the space between the buildings is, and how high they are.
function streetText() {
  const l = streets(cutFrame()), r = Math.round, one = s => `${s.name || 'A street'} is ${r(s.w)} m wide between the buildings, which are ${r(s.l) === r(s.r) ? r(s.l) : `${r(s.l)} and ${r(s.r)}`} m high here`;
  return !l.length ? 'The cut crosses no street with buildings on both sides.' : l.length < 3 ? l.map(one).join('. ') + '.' : `The cut crosses ${l.length} streets with buildings on both sides. The space between the buildings is ${r(Math.min(...l.map(s => s.w)))} to ${r(Math.max(...l.map(s => s.w)))} m wide.`;
}
function fileUi() {
  const ed = M ? editedCount() : 0; $('expNote').hidden = !ed; $('expNote').textContent = ed ? `The files have the ${ed === 1 ? 'height you changed on 1 building' : `heights you changed on ${ed} buildings`}.` : '';
  if (!PROG) return;
  const k = fileKind(), x = document.querySelector(`[data-x="${k}"]`); all('[data-fmt]').forEach(g => all('[data-v]', g).forEach(b => { const on = b.dataset.v === FMT[g.dataset.fmt]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }));
  all('[data-res]').forEach(e => { e.hidden = !e.dataset.res.split(' ').includes(PROG); }); const zip = PROG === 'laser' && $('lInfo').dataset.zip;
  if (!$('dlGo').dataset.busy) { $('dlGo').querySelector('span').textContent = 'Download ' + (zip ? '.zip' : EXT[k] || '.' + k); $('dlGo').disabled = !x || x.disabled; }
  $('dlSend').disabled = $('dlGo').disabled; const mb = fileMb(k); $('dlMb').textContent = !mb || $('dlGo').disabled ? '' : mb < 1 ? 'under 1 MB' : `about ${Math.round(mb)} MB`;
  $('nurbsNote').hidden = !(CUT && $('xGeom').value === 'nurbs'); $('dlInfo').hidden = !MORE[PROG];
  if (M && PROGS[PROG][1] == null && PROG !== 'print') result('modelNote', { nums: [[MS() < 1000 ? `${spans(M.half).map(Math.round).join(' × ')} m` : `${spans(M.half).map(v => +(v / 1000).toFixed(2)).join(' × ')} km`, 'area'], [buildingsOf(M.buildings).length.toLocaleString('en-US'), 'buildings'], ...($('xTree').value === 'off' ? [] : [[M.trees.length.toLocaleString('en-US'), 'trees']])] });
  if (PROG === 'gis') result('gisNote', { warn: k === 'tifmap' && !$('mapOn').value ? ['There is no map on the model. Choose one under View, Layers.'] : [] });
  const what = $('pWhat').value, cut = what === 'section', sun = what === 'sun', f = document.querySelector('[data-for="pFile"]'); $('planSet').hidden = what === 'view'; $('viewNote').hidden = what !== 'view'; $('secNote').hidden = $('secSet').hidden = !cut; const free = cut && M && cutFrame().free; $('secNRow').hidden = free; $('secStreet').hidden = !cut; if (cut && M) $('secStreet').textContent = streetText();
  $('secNote').textContent = free ? 'The section follows the line you drew. You can move it with the slider under the model.' : +$('secN').value > 1 ? 'The sections are cut at equal distances. You see one of them in the view, and the slider under the model moves them all.' : 'The section is cut where you see it in the view. You can move it with the slider under the model.'; $('boardT').parentElement.hidden = what === 'view'; $('boardT').textContent = `Keep the ${sun ? 'sun drawing' : cut ? 'section' : 'plan'} for the Site Board`;
  $('sunSet').hidden = !sun; $('scaleRow').hidden = sun; $('drawStyle').closest('.fld').hidden = sun; if (sun) sunPage();
  // The view is a picture (.png) or a drawing in lines (.svg); the cut model has its drawing under Section.
  const see = what === 'view', cutView = see && segVal('view') === 'section', off = { pdf: see, svg: cutView, dxf: !cut }; all('[data-v]', f).forEach(b => { b.hidden = !!off[b.dataset.v]; });
  if (off[$('pFile').value]) { $('pFile').value = see ? 'png' : 'pdf'; $('pFile').dispatchEvent(new Event('change')); syncSoon(); } $('isoRow').hidden = !see || segVal('view') === 'iso'; $('viewSvgNote').hidden = !see || $('pFile').value !== 'svg';
}
// The page of the sun drawing: what it says, and what the walls of your building ask for.
function sunPage() {
  const says = sunSays(), tips = wallAdvice(); $('sunSays').textContent = says.join(' ') || 'The sun is being worked out.';
  $('sunNoMine').hidden = !!mineOf(); $('sunTips').hidden = !tips.length; const l = $('sunTipList'), t = tips.map(x => `<li>${x}</li>`).join(''); if (l.dataset.t !== t) { l.dataset.t = t; l.innerHTML = t; }
}
// The outline is drawn on the model beside this page: the page stays, and shows the sun with the building once it is worked out.
$('sunDraw').addEventListener('click', () => { if (phone()) shut(true); drawMine(); });
const info = () => { const r = all('#dlSum .res').find(e => !e.hidden); dlg(`<h2>${{ print: 'About the print', laser: 'How the files are made', plan: 'About the drawings' }[PROG]}</h2>${phone() && r ? all('p', r).map(e => e.outerHTML).join('') : ''}<ul class="facts">${MORE[PROG]().filter(Boolean).map(t => `<li>${t}</li>`).join('')}</ul><button type="button" class="btn qt wide" data-close>Close</button>`); };
// A section is drawn where the cut stands, so the view shows it.
$('pWhat').addEventListener('change', () => { if ($('pWhat').value === 'section' && segVal('view') !== 'section') press('view', 'section'); });
// The style is the one of Look, chosen from here too.
$('drawStyle').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { document.querySelector(`#style [data-v="${b.dataset.v}"]`).click(); previewSoon(); } });
onSync(() => { const v = segVal('style'); all('#drawStyle button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); });
// A section has no names. For This view the switch is the one of the names in the view (Layers), so the picture shows what
// stands on the screen; the plan keeps a choice of its own.
let planNames = null;
onSync(() => {
  const see = $('pWhat').value === 'view', n = $('pNames'), no = !!M && !(M.places || []).length; $('pNamesRow').hidden = ['section', 'sun'].includes($('pWhat').value);
  if (see) { if (planNames == null) planNames = n.checked; n.checked = $('sLabels').checked; } else if (planNames != null) { n.checked = planNames; planNames = null; }
  n.disabled = no; $('pNamesRow').classList.toggle('off', no);
});
// The switches for shadows and scale marks on the drawings: the plan and This view have them, a section and the sun drawing
// do not. While they are not on show (another page, another drawing, the panel closed) they follow Look and Sun, so they
// start from there each time, and the screen goes back to it. A row is left out where it changes nothing: Linework has no
// shadows in the view (the plan draws them), and a section seen straight on has no marks.
let looked = '';
function drawLook() {
  const what = $('pWhat').value, see = what === 'view', none = what === 'section' || what === 'sun';
  PANEL.open = !!M && JOB === 'export' && PROG === 'plan' && !none && !app.classList.contains('shut'); PANEL.view = PANEL.open && see;
  if (!PANEL.open) { $('pShadow').checked = $('sShadow').checked; $('pGrid').checked = $('sGrid').checked; }
  $('pShadowRow').hidden = none || (see && lineLook()); $('pGridRow').hidden = none || (see && !!M && segVal('view') === 'section' && faceOn());
  const now = [PANEL.view, shadowsOut(), gridOut(), $('sShadow').checked, $('sGrid').checked].join();
  if (now === looked || !M) return; looked = now; shadows(); if (parts.frame) parts.frame.visible = gridSeen(); requestRender();
}
onSync(drawLook);
new MutationObserver(syncSoon).observe(app, { attributes: true, attributeFilter: ['class'] });
['pShadow', 'pGrid'].forEach(id => $(id).addEventListener('change', drawLook));
[['sShadow', 'pShadow'], ['sGrid', 'pGrid']].forEach(([s, p]) => $(s).addEventListener('change', () => { $(p).checked = $(s).checked; drawLook(); }));
$('pNames').addEventListener('change', () => { if ($('pWhat').value !== 'view') return previewSoon(); $('sLabels').checked = $('pNames').checked; $('sLabels').dispatchEvent(new Event('change', { bubbles: true })); });
$('isoTurn').addEventListener('click', () => { press('view', 'iso'); syncSoon(); });
$('dlInfo').addEventListener('click', info); $('dlSum').addEventListener('click', e => { if (e.target.closest('[data-do=info]')) info(); });
$('dlGo').addEventListener('click', () => { const x = document.querySelector(`[data-x="${fileKind()}"]`); if (x) x.click(); });
$('dlSend').addEventListener('click', () => sendKind(fileKind()));

// ---------- Layers: the maps by group ----------
// 'img:' rows are the satellite and aerial pictures; the picture of a row is img/<name>.jpg.
const GL = [
  ['terrain', 'Terrain', [['', 'Plain', 'The model in its own colours.'], ['elev', 'Elevation', 'Equal steps of height above the sea.'], ['slope', 'Slope', 'How steep the ground is, in per cent.'], ['aspect', 'Aspect', 'The way each slope faces.'], ['tri', 'Roughness', 'Smooth to rugged ground.'], ['tpi', 'Ridges and valleys', 'High and low ground against its surroundings.'], ['curv', 'Curvature', 'Where the ground bulges and where it hollows.']]],
  ['water', 'Water', [['wet', 'Wetness', 'Where rain water gathers.'], ['flood', 'Flood', 'Height above streams and water.'], ['basins', 'Catchments', 'Where each drop of rain drains to.'], ['slr', 'Sea level rise', 'Land that lies under a higher sea.'], ['hist', 'Water history', 'Ground that was under water between 1984 and 2021.']]],
  ['veg', 'Vegetation', [['ndvi', 'Vegetation', 'How green the ground is, from satellite.'], ['lc', 'Land cover', 'Nine kinds of ground, such as trees and fields.'], ['leaf', 'Evergreen and deciduous', 'Which trees stay green in winter.'], ['chm', 'Tree height', 'Height of the tree crowns, from satellite.'], ['ndmi', 'Moisture', 'Water in leaves and soil.'], ['ndwi', 'Water index', 'Open water and wet ground.'], ['ndbi', 'Built-up', 'Roofs, paving and bare rock.'], ['wc', 'ESA WorldCover', 'Land cover of 2021, to compare.']]],
  ['change', 'Change', [['change', 'Change between two years', 'New buildings, cleared or demolished ground, works, and plants that were lost or gained.'], ['burn', 'Fires', 'The fires on record since 2016, and how badly each one burnt.']]],
  ['sun', 'Sun & wind', [['sunh', 'Sun hours', 'Hours of direct sun on the ground.'], ['irr', 'Irradiation', 'Energy of the sun with a clear sky.'], ['wind', 'Wind exposure', 'Sheltered and open ground.']]],
  ['img', 'Imagery', [['img:satlas', 'Satellite 2.5 m', 'The satellite picture of 10 m, made sharper by AI.'], ['img:s2', 'Satellite 10 m', 'The latest clear summer picture.'], ['img:mosaic', 'Satellite without clouds', 'A picture of 10 m, joined from the clear days of three months.'], ['img:oam', 'Aerial picture', 'A drone or aerial picture, if there is one here.']]],
];
export const GL_ROWS = Object.fromEntries(GL.flatMap(([cat, , rows]) => rows.map(([k, name, desc]) => [k, { cat, name, desc }])));
// What kind of data each map is: measured (read from a survey or an image), derived (computed from measured data),
// estimate (a rule, a model or a projection), or none for this site. The pill sits at the right of the row.
const GL_KIND = { elev: 'measured', 'img:s2': 'measured', 'img:mosaic': 'measured', 'img:oam': 'measured', ndvi: 'measured', ndmi: 'measured', ndwi: 'measured', ndbi: 'measured', hist: 'measured',
  slope: 'derived', aspect: 'derived', tri: 'derived', tpi: 'derived', curv: 'derived', wet: 'derived', flood: 'derived', basins: 'derived', sunh: 'derived', irr: 'derived', chm: 'derived', wc: 'derived',
  'img:satlas': 'estimate', lc: 'estimate', leaf: 'estimate', change: 'estimate', burn: 'estimate', wind: 'estimate', slr: 'estimate' };
const DQ_NAME = { measured: 'Measured', derived: 'Derived', estimate: 'Estimate', partial: 'Partial', none: 'No data' };
const DQ_TIP = { measured: 'This was read from a survey, a satellite picture or a map.', derived: 'This was computed from measured data.', estimate: 'This is an estimate or a forecast, so check it on site.', partial: 'Part of this is measured and part is estimated.', none: 'There is no data for this place.' };
export const dqPill = k => `<span class="pill ${k === 'estimate' || k === 'partial' ? 'e ' : ''}dq-pill ${k}" title="${DQ_TIP[k]}">${DQ_NAME[k]}</span>`;
function glKind(k) {
  if (!k) return null;
  if (!glHas(k)) return 'none';
  if (k === 'elev' && M && M.T.ground === 'bare' && !/lidar/.test(M.T.src)) return 'derived';   // GEM-15 / GEDTM30 are models of the bare ground
  return GL_KIND[k] || null;
}
// Is there data for this layer on this site? Rows without are dimmed, and a click says so.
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
let glCat = 'terrain', lastStyle = 'clay';
const thumb = ([k, name]) => `<button type="button" class="th gl-row${glOn(k) ? ' on' : ''}${glHas(k) ? '' : ' no off'}" data-k="${k}" aria-pressed="${glOn(k)}"><img src="img/${k ? k.replace('img:', 'img_') : 'plain'}.jpg" alt="" loading="lazy">${name}</button>`;
// What to say under a chosen picture when another one stands on the ground.
const pictureNote = p => !p ? '' : p.kind === 'eox' ? 'The newest picture is not available here, so you see the one of 2016.' : !p.state ? '' : (p.state === 'loading' ? 'This picture is still loading.' : 'This picture could not be loaded.') + (p.kind ? ' You see the satellite picture of 10 m instead.' : '');
// The picture on the ground: where it comes from, its date, how fine it is and its credit. While another one stands in for
// the chosen one, that is the one described.
const plain = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pictureFacts = p => !p || !p.kind ? '' : `<dl class="picf" id="glFacts">${p.state ? `<dt>You see</dt><dd>${plain(p.name)}</dd>` : ''}${p.facts.filter(f => f[1]).map(([t, v]) => `<dt>${t}</dt><dd>${plain(v)}</dd>`).join('')}</dl>`;
export function glDraw() {
  const cur = $('mapOn').value, sat = segVal('style') === 'sat', img = sat ? 'img:' + $('satSrc').value : '';
  $('glCats').innerHTML = GL.map(([cat, name, rows]) => `<button type="button" class="chip-cat${cat === glCat ? ' on' : ''}" data-cat="${cat}">${name}<b>${rows.length}</b></button>`).join('');
  $('glList').innerHTML = GL.find(g => g[0] === glCat)[2].map(thumb).join(''); $('sunMaps').innerHTML = GL.find(g => g[0] === 'sun')[2].map(thumb).join('');
  // What the chosen map shows and how sure it is, under the pictures of its own group.
  const k = cur && GL_ROWS[cur].cat === glCat ? cur : img && glCat === 'img' ? img : '', about = $('glAbout'); about.hidden = !k;
  about.innerHTML = k ? `<b>${GL_ROWS[k].name}</b>${dqPill(glKind(k) || 'derived')}<p class="soft">${GL_ROWS[k].desc}</p><p class="soft" id="glMore"></p>${k === 'img:satlas' ? `<p class="warnt">${ic('info')}<span>${AI_NOTE}</span></p>` : ''}${k && k === img && M ? pictureFacts(groundPicture()) : ''}` : '';
  $('slrBox').hidden = !(k === 'slr'); $('underBox').hidden = !(k && k === cur) || sat; $('underV').textContent = $('under').value + ' %';
  if (k && k === cur) $('glMore').textContent = mapNote;
  else if (k && M) $('glMore').textContent = pictureNote(groundPicture());
  notes();
}
let mapNote = '';
export function setMapNote(t) { mapNote = t || ''; const e = $('glMore'); if (e && $('mapOn').value) e.textContent = mapNote; }
// A picture turns its layer on; pressed again, off. Maps and satellite pictures take turns, unless the satellite picture
// is wanted under the map.
export function layer(k) {
  const was = glOn(k), over = $('glOver').checked, set = (id, v) => { const el = $(id); if (el.value === v) return; el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (k && !was && !glHas(k)) msg(`${GL_ROWS[k].name} is not available here.`, k === 'slr' ? 'There is no sea in this area.' : 'There is no data for this place, or it was not loaded with the model.', { ic: 'info', id: 'nolayer' });
  if (k.startsWith('img:')) { if (was) press('style', lastStyle); else { set('satSrc', k.slice(4)); if (!over) set('mapOn', ''); press('style', 'sat'); } }
  else if (!k || was) { set('mapOn', ''); if (!k && segVal('style') === 'sat') press('style', lastStyle); }
  else { if (segVal('style') === 'sat' && !over) press('style', lastStyle); set('mapOn', k); }
  glDraw();
}
$('glCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { glCat = b.dataset.cat; glDraw(); } });
for (const id of ['glList', 'sunMaps']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) layer(b.dataset.k); });
['mapOn', 'satSrc'].forEach(id => $(id).addEventListener('change', glDraw));
all('#style button').forEach(b => b.addEventListener('click', () => { if (b.dataset.v !== 'sat') lastStyle = b.dataset.v; setTimeout(glDraw); }));
export function foldSums() {
  const n = [PARCEL, OWN, REF, UNDER].filter(Boolean).length; $('gFilesS').textContent = n ? n + ' added' : '';
  // Each line says what is set inside, never a word such as "standard" that could be read as one of the choices.
  const off = (box, ids) => all(ids, $(box)).some(i => i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue);
  const load = all('.rw', $('gData')).filter(l => !l.hidden), out = load.filter(l => !l.querySelector('input').checked);
  $('gDataS').textContent = !out.length ? 'everything' : out.length === 1 ? 'without ' + out[0].querySelector('span').textContent.toLowerCase() : out.length === load.length ? 'only the ground' : `${load.length - out.length} of ${load.length}`;
  const other = off('gAdv', 'input') || $('osmBusy').value !== 'standin'; $('gAdvS').textContent = [document.querySelector('#detail .on').textContent, segVal('ground') === 'bare' && 'bare ground', other && 'other changes'].filter(Boolean).join(', ');
}
// On the closed parts of the export pages: what is set in them.
onSync(() => {
  const on = id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.options ? e.selectedOptions[0].textContent : e.value; }, put = (id, t) => { $(id + 'S').textContent = t; };
  const dry = !!M && !hasWater(); $('xWaterInRow').hidden = $('xHatchRow').hidden = dry;
  put('gWT', [dry ? 'no water' : $('xWaterIn').checked ? 'water lower' : 'water level', $('xTree').value === 'off' ? 'no trees' : 'trees'].join(', '));
  put('gLT', `1:${on('lScale')}, ${on('lThick')} mm`);   put('gLB', on('lMake').toLowerCase().replace('3d', '3D').replace('cut in layers, some', 'layers, some').replace('cut in ', '')); put('gLW', $('lHatchBox').hidden ? '' : on('lHatch') ? 'fine lines' : 'plain');
  put('gLM', [on('lHollow') && 'hollow', on('lBase') && 'bottom plate'].filter(Boolean).join(', '));
});
onSync(foldSums); glDraw(); foldSums();
// Roofs: three choices for two switches.
$('roofSel').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { $('dRoofs').checked = b.dataset.v !== 'flat'; $('dRoofGuess').checked = b.dataset.v === 'guess'; syncSoon(); } });
onSync(() => { const v = !$('dRoofs').checked ? 'flat' : $('dRoofGuess').checked ? 'guess' : 'data'; all('#roofSel button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); });
// Contour lines: the usual steps as buttons, all of them in the list behind More. Until one is chosen the step fits the
// height of the ground (Auto).
let ciMore = false;
$('ciSel').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; ciMore = b.dataset.v === 'more'; if (!ciMore) { $('cInt').value = b.dataset.v; $('cInt').dispatchEvent(new Event('change', { bubbles: true })); } syncSoon(); });
onSync(() => { const v = M ? contourInterval() : -1, more = ciMore || !!M && ![0, 2, 5, 10].includes(v); all('#ciSel button').forEach(b => { const on = b.dataset.v === (more ? 'more' : String(v)); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); $('cInt').hidden = !more; const a = $('cInt').options[0]; a.textContent = M ? `Auto (${M.interval} m)` : 'Auto'; });
// What the model does not have cannot be switched on.
function having() {
  const L = M.lay, off = { sBuild: !M.buildings.length, sRoads: !(L.roads.length + L.rails.length), sTrees: !M.trees.length, sWater: !(L.water.length + L.waterways.length + L.sea.length + L.cover.length), sLabels: !(M.places || []).length };
  Object.entries(off).forEach(([id, v]) => { $(id).disabled = v; });
}
$('sMetro').addEventListener('change', e => {
  if (!M || !$('sMetro').checked || (M.lay.metro || []).length) return;
  setTimeout(() => { $('sMetro').checked = false; repaint(); sync(); }, 350); if (e.isTrusted) msg('There is no metro here.', 'Metro lines show in cities that have one.', { ic: 'info', id: 'nometro' });
});
// Your own building: what stands there, and the buttons to draw it, draw it again or take it off.
onSync(() => {
  const has = !!mineOf(), f = has && M ? mineFacts() : null, n = v => Math.round(v).toLocaleString('en-US');
  $('mineNote').textContent = !has ? 'Draw the outline of a building and give it a height. It takes the place of the buildings that stand there now, in the model, the drawings and the files.'
    : !f ? 'Your building is outside this area.' : `It covers ${n(f.area)} m² of ground and is ${fmtH(f.h)} m high. With ${f.n === 1 ? 'one floor' : f.n + ' floors'} it has ${n(f.gfa)} m² of floor area.${f.out ? ` ${f.out === 1 ? 'One building' : f.out + ' buildings'} of the map ${f.out === 1 ? 'was' : 'were'} left out for it.` : ''}${f.from === 'z' ? ' This mass comes from Zoning. It is only a first check, so always check the zoning certificate.' : ''}`;
  $('mineDraw').querySelector('span').textContent = has ? 'Draw it again' : 'Draw your building'; $('mineDraw').disabled = !M; $('mineDel').hidden = !has;
});
$('mineDraw').addEventListener('click', () => { if (phone()) shut(true); drawMine(); });
$('mineDel').addEventListener('click', () => setMine(''));
onSync(() => { const n = M ? editedCount() : 0; $('nh').hidden = !n; if (n) $('nh').querySelector('small').textContent = `You changed the height of ${n === 1 ? '1 building' : n + ' buildings'}.`; });
$('nhReset').addEventListener('click', () => { resetEdits(); msg('All buildings have their first height again.', '', { ic: 'undo', ms: 9000, id: 'height', links: [['Undo', undo]] }); });
export function filesStep() { foldSums(); }
// After a build: the model is there, so the panel opens at Explore.
export function layoutAfterBuild(stay = false) {   // stay: only your own file changed
  if (JOB === 'place' && !stay) { JOB = 'explore'; if (phone()) { usualHeight(); shut(false); } }
  forget(); having(); modes(); glDraw(); foldSums(); sync(); queueHash();
}

// ---------- Default view: everything that is only about looking, as it is after the first build ----------
// Changed heights stay. It can be undone like any other step.
const VIEW_IDS = ['mapOn', 'under', 'glOver', 'satSrc', 'slrSel', 'cInt', 'vx', 'season', 'sunTime', 'secPos', 'secLine', 'secFlip', 'sBuild', 'sRoads', 'sTrees', 'sWater', 'sFlow', 'sMetro', 'sLabels', 'sGap', 'sShade', 'sShadow', 'sGrid', 'sPaths'], VIEW_SEGS = ['style', 'sunDay', 'secDir', 'secKind', 'view'];
const snap = () => ({ ids: Object.fromEntries(VIEW_IDS.map(id => { const e = $(id); return [id, e.type === 'checkbox' ? e.checked : e.value]; })), segs: Object.fromEntries(VIEW_SEGS.map(id => [id, segVal(id)])), sun: sunUsed, ci: ciMore });
const DEFAULT_VIEW = snap();
const camAt = () => ({ p: camera.position.clone(), t: controls.target.clone(), z: camera.zoom, dirty });
// Is the model to be drawn anew? Not for the hour of the sun, the place of the section or the heights (built above).
const redraws = (a, b) => a.segs.style !== b.segs.style || VIEW_IDS.some(id => !['sunTime', 'secPos', 'secLine', 'secFlip', 'vx'].includes(id) && a.ids[id] !== b.ids[id]);
function restore(s, cam) {
  if ($('measureBtn').classList.contains('on')) $('measureBtn').click(); select(null);
  const was = snap();
  const vx = $('vx').value !== s.ids.vx; VIEW_IDS.forEach(id => { const e = $(id); if (e.disabled && id !== 'sShadow') return; if (e.type === 'checkbox') { if (e.checked !== s.ids[id]) { e.checked = s.ids[id]; e.dispatchEvent(new Event('change', { bubbles: true })); } } else e.value = s.ids[id]; });
  VIEW_SEGS.forEach(id => id === 'sunDay' ? setDay(s.segs[id]) : press(id, s.segs[id])); useSun(s.sun); ciMore = s.ci;
  if (vx) { buildScene(); marksAgain(); } if (redraws(was, snap())) repaint(); updateSun(); glDraw();
  if (cam) { go(cam.p, cam.t, cam.z); if (cam.dirty) touched(); } else fit(DIR0);
  sync(); queueHash();
}
function home() {
  const s = snap(), c = camAt(), n = editedCount(); restore(DEFAULT_VIEW); step(() => restore(s, c), () => restore(DEFAULT_VIEW));
  msg('The default view is back.', n ? n === 1 ? 'The building you changed keeps its new height.' : `The ${n} buildings you changed keep their new height.` : '', { ms: 9000, links: [['Undo', undo]], id: 'home' });
}
$('viewHome').addEventListener('click', home);

// ---------- One place for the buttons that only open something ----------
const ABOUT = `<h2>About the data</h2><p class="soft">The ground comes from open elevation data. The roads, buildings and water come from OpenStreetMap and Overture Maps, and missing building heights from the European Commission. The satellite pictures are from Sentinel-2 and Satlas, and the wind data is ERA5.</p><a class="btn sec" href="../../sources.html" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">See all sources</a><button type="button" class="btn qt" data-close>Close</button><p class="soft sm credit" style="margin-top:12px">a_tools · ${ATools.CREDIT}</p>`;
const ACT = {
  share: () => dlg(`<h2>Share this model</h2><p class="soft">The link opens the same place, size and view. Your own files are not in it.</p><button type="button" class="btn pri" data-close data-do="link">Copy the link</button>${navigator.share ? `<button type="button" class="btn sec" data-close data-do="sendlink">${ic('share')}Send with another app</button>` : ''}<button type="button" class="btn qt" data-close>Close</button>`),
  link: copyLink, sendlink: () => navigator.share({ title: 'Site Model, ' + (site.name || ''), url: location.href.split('#')[0] + '#' + linkHash() }).catch(() => {}),
  feedback: () => ATools.feedback(), theme: () => ATools.setTheme(ATools.theme() === 'dark' ? 'light' : 'dark'), about: () => dlg(ABOUT), report: () => job('report'), progs: () => setProg(null), stop: stopBuild,
  menu: () => menu([['about', 'info', 'About the data'], ['feedback', 'talk', 'Feedback'], ['theme', 'moon', 'Dark or light']].map(([a, i, t]) => `<button type="button" data-do="${a}">${ic(i)}${t}</button>`)),
  section: () => press('view', 'section'), measure: () => $('measureBtn').click(),
  sunoff: () => { $('sunTime').value = DEFAULT_VIEW.ids.sunTime; setDay(DEFAULT_VIEW.segs.sunDay); useSun(false); updateSun(); sync(); queueHash(); },
  layoff: () => { $('under').value = 0; layer($('mapOn').value || 'img:' + $('satSrc').value); }, exoff: () => { $('vx').value = 1; $('vx').dispatchEvent(new Event('input', { bubbles: true })); },
};
function menu(rows, css = '') { const m = $('menu'), open = !m.hidden && m.dataset.k === css; m.hidden = open; m.dataset.k = css; m.style.cssText = css; m.innerHTML = rows.join(''); }
$('barMore').addEventListener('click', () => menu([`<button type="button" data-do="section">${ic('layers')}Section</button>`, `<button type="button" data-do="measure">${ic('meas')}Measure</button>`], `top:auto;right:50%;transform:translateX(50%);bottom:${innerHeight - $('bar').getBoundingClientRect().top + 8}px`));
document.addEventListener('click', e => {
  const t = q => e.target.closest && e.target.closest(q); let b;
  if (!t('#menu,[data-do=menu],#barMore')) $('menu').hidden = true;
  if ((b = t('[data-do]'))) { if (t('#menu')) $('menu').hidden = true; const f = ACT[b.dataset.do]; if (f) f(); return; }
  if ((b = t('[data-copy]'))) return copyText(b.dataset.copy).then(ok => ok && msg('The coordinates are copied.', b.dataset.copy, { ms: 4000, id: 'copy' }));
  if ((b = t('[data-rm]'))) return removeFile(b.dataset.rm);
  if ((b = t('[data-own]'))) return takeFile(b.dataset.own);
  if ((b = t('[data-job]'))) { const j = b.dataset.job; if (j === 'export' && JOB === 'export' && PROG) { if (phone()) shut(false); return setProg(null); } return job(j); }
  if ((b = t('#xTabs [data-tab]'))) return setTab(b.dataset.tab);
  if ((b = t('[data-prog]'))) return setProg(b.dataset.prog);
  if ((b = t('[data-fmt] [data-v]'))) { FMT[b.closest('[data-fmt]').dataset.fmt] = b.dataset.v; fileUi(); return; }
  if (t('#backModel')) return job(cameFrom);
  if (t('#placeBtn,#chgPlace') && M) { job('place'); if (!phone()) $('q').focus(); }
});
addEventListener('keydown', e => {
  const z = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase();
  if ((z === 'z' || z === 'y') && !document.querySelector('dialog[open]') && !(e.target.closest && e.target.closest('input[type=text],textarea,select'))) { e.preventDefault(); if (z === 'y' || e.shiftKey) redo(); else undo(); }
  if (e.key === 'Escape') $('menu').hidden = true;
});
const themeUi = () => all('[data-do="theme"]').forEach(b => { b.setAttribute('aria-pressed', ATools.theme() === 'dark'); }); window.addEventListener('atools:theme', themeUi); themeUi();

const doBuild = async () => {
  const P = AFTER; setAfter(null); await build(); queueHash(); if (M && old) { const o = old; old = ''; if (o === '#section') press('view', 'section'); else { job('export'); setProg('plan'); document.querySelector('[data-for="pWhat"] [data-v="sun"]').click(); } }
  if (P && M) { setApplying(true); try { afterState(P, false); } finally { setApplying(false); queueHash(); } }   // a large shared model: its layer and view
};
let old = ['#section', '#sun'].includes(location.hash) ? location.hash : '';   // the old addresses of Site Section and Sun Study: the first model opens cut, or at the sun drawing
$('build').onclick = () => { if (M && builtSig != null && buildSig() === builtSig && !AFTER) job('explore'); else doBuild(); };
$('buildAgain').onclick = doBuild;
window.TM = { readyList, addAll, addReady, offReady, chosen, READY: () => READY, printBeds, shapesReady, sunNow, sunReady, sunSvg, sunSays, wallAdvice, drawMine, setMine, mineIn, busy: busyWhile, sectionSvg, sectionDxf, cutFrame, streets, forgetLine, planSvg, dress, about: k => MORE[k]().filter(Boolean).join(' '), clearOwn, setArea, get area() { return AREA; }, get unsaved() { return unsaved(); }, get cut() { return CUT; }, askLate: () => askRebuild(BUILD_ID, DATA.v.osm.v, dataKey()), wallShell, editable, joinReady, printParts, printPreview, printFont, printBodies, buildingGroups, groupBuildings, pieceOf, togglePrint, laserBlocks, printOpts, printNote, print3mf, hitAt, infoAt, get lastMeasure() { return M && M.lastMeasure; }, job, setProg, setTab, layer, cubePoint, fit, refit, undo, redo, get dirty() { return dirty; }, get job_() { return JOB; }, get camera() { return camera; }, get controls() { return controls; }, requestRender: () => requestRender(), projectJson, openProject, loadRef, get REF() { return REF; }, get UNDER() { return UNDER; }, get applying() { return applying; }, linkHash, openLink, get M() { return M; }, get SEL() { return SEL; }, get edits() { return Object.fromEntries(ED.h); }, setHeight, undoEdit, resetEdits, build, exportScene, planSvg, pictureSvg, get names() { return NAMES.map(n => ({ name: n.p.name, t: n.t, x: n.p.x, y: n.p.y, box: [n.x0, n.y0, n.x1, n.y1] })); }, laser, blockSheets, blockCsv, printBeds, laserFiles, made, get print() { return [...PRINT]; }, get pickLayer() { return pickLayer; }, explode, get parts() { return parts; }, printStl, geoJson, geoTiff, paint, setView, scene, renderer, sun, get camera() { return camera; } };
panel(); sync(); fitMap();
addEventListener('resize', () => { if (!M) fitMap(); });
// A shared link (#at=…) opens its model; without one the site the other tools keep is used, as before.
if (location.hash.length > 1 && !old) openLink(location.hash);
else {   // the area the other tools keep is used too
  const c = ATools.getArea(), g = decode(c), v = /^s\d+$/.test(c) && Math.max(50, Math.min(5000, +c.slice(1)));
  const own = v && (document.querySelector(`#size button[data-v="${v}"]`) || document.querySelector('#size button[data-v="more"]'));   // another side: under More
  if (g) setArea(g); else if (own && v !== SIZE) { document.querySelectorAll('#size button').forEach(b => b.classList.toggle('on', b === own)); setArea(null, v); }
  if (g || v) fitMap();
}

// For the other parts: an imported name can be read there but not assigned.
export function setBuiltSig(v) { builtSig = v; }
