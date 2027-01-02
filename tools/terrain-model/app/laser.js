// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the laser plates and sheets, and the buildings picked for 3D printing. The list of parts is in ../app.js.
import './viewdraw.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M, picking, PRINT, setPicking, MS } from './site.js';
import { CUT, cutPolys, extents, inCut, spans } from './area.js';
import { clipToSquare } from './shape.js';
import { buildingTris, disposeGroup, levelsOf, parts, requestRender, VX, world } from './view.js';
import { ABOUT, clearMsg, dlg, msg, phone, put, result, say, step, syncSoon } from './frame.js';
import { pickLayer, select } from './inspect.js';
import { nameOf, namesOf, plainName } from './names.js';
import { beside as outside } from './beside.js';
import { partEdges } from './edges.js';
import { JOBS } from './jobs.js';
import { base, clipLine, offsetLine, wallShell } from './export.js';
import { ofForm } from './forms.js';
import { asBlocks } from './ready.js';
import { dropPrintPreview, modelShow } from './print3d.js';
import { scaleOptions } from './drawing.js';
import { barUi, laserOn } from './layout.js';

// ---------- Laser plates ----------
// Three kinds of sheets, each in its own material: the ground plates, the base plate (when it is another material) and
// the buildings (laser-cut layers, wood blocks or none; 3D printed ones go to an .stl).
// Plates and blocks are drawn in these tones in the exploded preview; no material is chosen, only thicknesses.
const TONE = { water: '#3d7fae', plates: ['#d8c29b', '#e6d4b2'], base: ['#c49f73'], blocks: ['#fbfaf7'], wood: ['#c9a676'], mark: '#d9532c' };
var hollowT = null;   // the plan of a hollowed plate waits until the settings stop changing (var: laserInfo may run before this line)
// A sheet select: 'W×H' in mm or 'custom' with its two fields (id + W, id + H).
export function sheetWH(id) {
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
// The ground the plates follow is the one that shows. Where the sea is left out of the plates its floor counts for nothing, so
// the sea is flat at 0 m there. Cached on the model.
function hasSea() { return !!M && (M.hasSea ?? (M.hasSea = !!(M.sea && M.sea.some(v => v)))); }
// Under the buildings: with Not made the choice is not on show, and an opening for a block that is not there would be a
// hole, so the outline is scored instead.
function underMode() { return $('lMake').value === 'off' && $('lBld').value === 'hole' ? 'score' : $('lBld').value; }
function seaMode() { return !hasSea() ? 'none' : !$('lSeaOn').checked ? 'off' : M.bathy ? 'floor' : 'surface'; }
export const hasWater = () => hasSea() || hasLakes();
function hasLakes() { return !!M && (M.lay.water.length > 0 || M.lay.waterways.some(w => !w.tunnel)); }
function laserT() {
  if (!M.bathy || seaMode() === 'floor') return M.T;
  if (!M.laserT) { const T = { ...M.T, z: Float32Array.from(M.T.z, (v, k) => (M.sea && M.sea[k] && v < 0 ? 0 : v)) }; ATTerrain.stats(T); M.laserT = T; }
  return M.laserT;
}
// The model on the plates starts at the south-west corner of its box: metres → millimetres, and its size there.
const onPlate = p => { const [w, , s] = extents(M.half); return ([x, y]) => [(x - w) * p.mm, (y - s) * p.mm]; };
const sizeMm = p => (M ? spans(M.half) : [MS(), MS()]).map(v => v * p.mm);
const outline = p => (CUT || [[-M.half, -M.half], [M.half, -M.half], [M.half, M.half], [-M.half, M.half]]).map(onPlate(p));
// Thin material on a hilly site gives hundreds of plates. They are made, but more than MANY only after the person has
// seen how many there are and has said yes; the yes holds for this model and for up to that number.
const MANY = 150, BOARDS = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20], num = n => n.toLocaleString('en-US');
let AGREED = { m: null, n: 0 }, ASKED = '';
const plateBase = p => Math.floor(laserT().min / p.stepM) * p.stepM, plateCount = p => Math.floor((laserT().max - plateBase(p)) / p.stepM) + 1;
const tooMany = p => { const n = plateCount(p); return n > MANY && !(AGREED.m === M && n <= AGREED.n) ? n : 0; };
function agree() { AGREED = { m: M, n: plateCount(laserParams()) }; STOPPED = ''; laserInfo(); explode(); }
function askMany(p) {
  const n = tooMany(p), key = [+M.built, p.stepM].join(); if (!n || ASKED === key || $('dlg').open) return; ASKED = key;
  const t = BOARDS.find(v => v > p.t && plateCount({ ...p, t: v, stepM: v / 1000 * p.scale / p.vx }) <= MANY);
  const d = dlg(`<h2>This model needs ${num(n)} plates</h2><p>Every plate is ${p.t} mm thick and shows ${p.stepM.toFixed(p.stepM < 1 ? 2 : 1)} m of height. It takes a long time to prepare, cut and glue so many plates.${t ? ` With ${t} mm material there are ${plateCount({ ...p, t, stepM: t / 1000 * p.scale / p.vx })}.` : ' With a smaller scale you need fewer.'}</p><button type="button" class="btn pri" data-many="yes" data-close>Continue with ${num(n)} plates</button>${t ? `<button type="button" class="btn qt" data-many="less" data-close>Use ${t} mm material</button>` : '<button type="button" class="btn qt" data-close>Go back to the settings</button>'}`);
  d.querySelector('[data-many="yes"]').onclick = agree; if (t) d.querySelector('[data-many="less"]').onclick = () => put('lThick', t);
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-make]')) agree(); });
export function laserInfo() {
  laserUi(); LONG = [];
  if (!M) { $('lInfo').textContent = ''; return; }
  const p = laserParams(), nPl = plateCount(p), state = plan(), hold = state === 'ask' || state === 'stopped', [SW, SH] = sizeMm(p), warn = [], done = [], r0 = Math.round;
  LONG.push(`There are ${nPl} plates of ${p.t} mm, one for every ${p.stepM < 1 ? p.stepM.toFixed(2) : p.stepM.toFixed(1)} m of height. The ground is ${r0(nPl * p.t + (p.base ? p.base.t - p.t : 0))} mm tall.`);
  if (hold) warn.push(`${num(nPl)} plates are needed, but not worked out yet. <button type="button" class="link" data-make>Work them out</button>`); else if (nPl > MANY) warn.push(`It takes long to cut and glue ${num(nPl)} plates. Thicker material or a smaller scale needs fewer.`); else if (nPl < 3) warn.push('The land is flat, so there are few plates. Thinner material shows more steps.');
  // A plate that reaches all four edges is as large as the model: say when it, or two of them, cannot lie on a sheet.
  const two = (a, b) => 2 * SW + 12 <= a && SH + 8 <= b || SW + 8 <= a && 2 * SH + 12 <= b, one = (a, b) => SW + 8 <= a && SH + 8 <= b;
  if (!one(p.W, p.H) && !one(p.H, p.W)) warn.push('The largest plate does not fit on the sheet. Choose a smaller scale or a larger sheet.');
  else if (!two(p.W, p.H) && !two(p.H, p.W)) LONG.push('A plate that reaches all four edges needs a sheet of its own. Smaller pieces fill the rest of it.');
  if (p.make !== 'off') {
    const bl = laserBlocks(laserOn()), ones = groupsIn, pr = ones(bl.filter(x => x.print)), lz = bl.filter(x => !x.print), n = num;
    LONG.push(p.make === 'wood' ? `There are ${n(bl.length)} wood blocks.` : p.make === 'print' ? `There are ${n(pr)} buildings to 3D print.` : `The buildings are made of ${n(lz.reduce((a, x) => a + piecesOf(x), 0))} pieces of ${p.bt} mm${pr ? `, and ${pr} ${pr === 1 ? 'is' : 'are'} 3D printed` : ''}.`);
    if (lz.length && p.make !== 'wood') {
      const low = ones(lz.filter(x => x.cutMm < p.bt / 2)), m = p.bt / p.mm;
      LONG.push(`One sheet of ${p.bt} mm is ${m.toFixed(m < 10 ? 1 : 0)} m of height at this scale, and every building is cut to the nearest number of whole sheets.${low ? ` ${low === 1 ? 'One building is' : `${n(low)} buildings are`} lower than half a sheet and ${low === 1 ? 'gets' : 'get'} one sheet.` : ''}`);
    }
    THIN.forEach(([id, wall, one, many]) => {
      const k = ones(lz.filter(x => x.thin && !!x.b.wall === wall)), off = LEFT[id], link = t => `<button type="button" class="link" data-thin="${id}">${t}</button>`;
      if (k) warn.push(`${k === 1 ? `${one} is` : `${n(k)} ${many} are`} thinner than ${GAP_MM} mm and may burn. ${!wall && k > ones(lz.filter(x => !x.b.wall)) / 2 ? 'That is most of them, so a larger scale suits this place better. ' : ''}${link('Leave out')}`);
      if (off) done.push(`${off === 1 ? `${one} thinner than ${GAP_MM} mm is` : `${n(off)} ${many} thinner than ${GAP_MM} mm are`} left out. ${link('Put back')}`);
    });
    if (p.make === 'mixed' && !pr) warn.push('Choose the buildings you want to 3D print.');
    if (bl.some(x => x.kind) && laserExt() === '.dxf') done.push('Switch off the white layer with the names of the landmarks before you cut.');
  }
  if ($('lRoad').value === 'lower' && laserStreets(false).some(r => r.width * p.mm < GAP_MM)) LONG.push(`Streets narrower than ${GAP_MM} mm at this scale are scored and not cut.`);
  const c = MADE && MADE.sig === laserSig() ? MADE.count : null, known = v => (v == null ? '…' : num(v)), files = packList();
  result('lInfo', { nums: [[`${r0(SW)} × ${r0(SH)} mm`, 'size'], [num(nPl), nPl === 1 ? 'plate' : 'plates'], [known(c && c.sheets), c && c.sheets === 1 ? 'sheet' : 'sheets'], [known(c && c.pieces), 'pieces']], warn, done, files });
  clearTimeout(countT); if (!c && state === 'ok') countT = setTimeout(countUp, 900);
  clearTimeout(hollowT); hollowT = setTimeout(hollowView, 250); syncSoon();
}
let LONG = []; var countT = 0;
ABOUT.laser = () => [...LONG, 'There is one file for each material.', 'Red lines are cut through, blue lines are scored and black numbers are engraved. No line lies on another one.', 'The first drawing in every file is a grey preview. It is not for cutting.',
  $('lMake').value === 'print' || $('lMake').value === 'off' ? '' : 'Castle walls, towers and minarets are made too, without their teeth and points. A long wall is cut into parts, and a part keeps one height.', $('lMake').value === 'print' || $('lMake').value === 'off' ? '' : 'The dome or the point of a landmark becomes a flat top, at the height that keeps its volume.',
  /^(layers|mixed)$/.test($('lMake').value) ? 'An aqueduct is cut from the side, so its arches stay open. Glue its sheets together and stand them upright on the outline. Where an arch or a pier would be too thin to cut, several arches become one. A gate is made of layers, and the lower ones leave its way open. It stays solid where too little would be left beside the way. A number after a dot, such as 12.1, counts the parts of an aqueduct along its line and the layers of a gate from the bottom up.' : '',
  `Landmarks such as castle walls, mosques, churches, towers and monuments lie together on the sheets. In the .dxf they are on their own layers, and the white layer ${ATLaser.NOTES_LAYER} draws a rectangle with the name around each of them. It is not for cutting, so switch it off first.`,
  'Every building piece carries its number, and the first piece shows how many there are, for example ×6. Pieces that are too small for a number have it only on the preview.', 'Building pieces are cut mirrored. Turn each piece over before you glue it, and the number is hidden.',
  $('lMake').value === 'print' || $('lMake').value === 'mixed' ? 'A 3D printed building has a flat foot. It goes down into the plates, which have an opening for it, and stands on the highest plate that lies under all of it.' : '',
  'If the buildings stand in holes, keep the pieces that fall out. Each one goes back into its hole as the first layer of the building.', 'Check the files before you cut them.'];
// The plates and sheets for the settings as they are, made once and kept: the view, the number of sheets and the
// download share them. Fitting the pieces on the sheets takes time, so it runs a little later, and stops when a setting
// changes in between.
const L_IDS = ['lScale', 'lThick', 'lVx', 'lMake', 'lBThick', 'lBSheet', 'lBSheetW', 'lBSheetH', 'lBase', 'lBaseThick', 'lBaseSheet', 'lBaseSheetW', 'lBaseSheetH', 'lHollow', 'lRim', 'lRoad', 'lBld', 'lSeaOn', 'lHatch', 'lNest', 'lBTurn', 'lSheet', 'lSheetW', 'lSheetH', 'lNum', 'lThinB', 'lThinW'];
var MADE = null;
const laserSig = () => JSON.stringify([+M.built, M.formSig, M.buildings.reduce((a, b) => a + b.z1 - b.z0, 0), !!M.parcel, M.water, !!M.bathy, $('mine').value, $('ready').value, (M.models || []).length, [...PRINT], L_IDS.map(id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; })]);
const isMade = () => !!MADE && MADE.sig === laserSig();
export const made = () => (isMade() ? MADE : keepMade(laserSig(), laser()));
function keepMade(sig, L) {
  const p = laserParams(), groups = [...L.groups];
  if (!L.merged && (p.make === 'layers' || p.make === 'wood' || p.make === 'mixed') && laserBlocks().some(x => !x.print)) groups.push(blockSheets());
  return (MADE = { sig, L, p, groups, count: null, run: null, tell: null });
}
function fitSheets(m) {   // → a promise: every group has its sheets
  return m.run || (m.run = (async () => {
    for (let i = 0; i < m.groups.length; i++) await m.groups[i].ready(f => { if (MADE !== m) throw Object.assign(new Error('changed'), { stale: true }); if (m.tell) m.tell(Math.min(0.99, (i + f) / m.groups.length)); });
    m.count = { sheets: m.groups.reduce((a, g) => a + g.sheets.length, 0), pieces: m.groups.reduce((a, g) => a + g.sheets.reduce((b, s) => b + s.items.length, 0), 0) };
  })());
}
// The plates take seconds, on a hilly site with many buildings a minute or more. While the laser page is open they are
// worked out beside the page: the outlines in a worker (plates-worker.js), the long steps of the lines on them in another
// (LASER in jobs.js), the rest here in short slices. A
// window over the view shows how far it is, and offers Cancel when it takes longer than usual. A change of the settings
// starts it again; Cancel goes back to the settings of the plates in the view. Elsewhere made() makes them at once.
let WORK = null, STOPPED = '', LAST = null, clipUrl = null; const SOON = 300, LONG_MS = 5000;
const stale = () => Object.assign(new Error('changed'), { stale: true }), values = () => L_IDS.map(id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; });
// How the plates for the settings as they are stand: ok (there, or made when they are asked for), ask (more than MANY),
// stopped, idle (while buildings are chosen) or work (started here, if nothing was at work on them yet).
function plan() {
  const p = laserParams(); if (tooMany(p)) return 'ask'; if (!laserOn() || isMade()) return 'ok';
  if (STOPPED && STOPPED === platesKey(p)) return 'stopped'; if (picking) return 'idle';
  workOut(); return 'work';
}
function endWork() {
  const w = WORK; if (!w) return; WORK = null; w.off = true; w.timers.forEach(clearTimeout); $('lWait').hidden = true;
  if (w.worker) w.worker.terminate(); if (w.fail) w.fail(stale());
}
function workOut() {   // → a promise: true when the plates are there, false when it was stopped
  const key = platesKey(laserParams()); if (WORK && WORK.m === M && WORK.key === key) return WORK.run;
  endWork(); STOPPED = ''; const w = WORK = { key, m: M, off: false, timers: [] };
  $('lCancel').hidden = $('lWaitT').hidden = true;
  w.timers = [setTimeout(() => { $('lWait').hidden = false; }, SOON), setTimeout(() => { $('lWaitT').hidden = false; $('lCancel').hidden = !!w.here; }, LONG_MS)];
  return (w.run = work(w).then(done => { if (!done) return false; endWork(); explode(); laserInfo(); return true; }, e => {
    if (w.off || e.stale) return false; console.error(e); endWork(); STOPPED = key; explode(); laserInfo(); msg('The plates could not be made.', e.why || e.message, { warn: 1 }); return false;
  }));
}
async function work(w) {
  const tell = f => { if (w.off) return; const v = Math.min(99, Math.round(f * 100)); $('lWaitB').style.width = v + '%'; $('lWaitN').textContent = v + ' %'; }; tell(0);
  await new Promise(r => setTimeout(r)); if (w.off) return false;   // a change that sets several values at once starts one work
  if (!M.plates || M.plates.key !== w.key) {
    const inp = platesInput(laserParams()), r = await beside(inp.data, w, f => tell(0.85 * f)); if (w.off || M !== w.m) return false;
    M.plates = platesKeep(w.key, inp, r);
  }
  for (;;) {   // a setting that leaves the plates as they are, such as the numbers, may change meanwhile
    const sig = laserSig(), it = laserSteps(); let s, v, t = performance.now();
    while (!(s = it.next(v)).done) if (v = undefined, s.value.ask) {
      const { ask, args, from, to } = s.value, j = outside('laser', [ask, args], f => tell(0.85 + 0.15 * (from + (to - from) * f)), JOBS.laser);
      w.worker = { terminate: j.stop }; v = await j.done; if (w.off || M !== w.m) return false; w.worker = null; t = performance.now();
    } else if (performance.now() - t > 40) { tell(0.85 + 0.15 * s.value); await new Promise(r => setTimeout(r)); if (w.off || M !== w.m) return false; t = performance.now(); }
    if (sig === laserSig()) { keepMade(sig, s.value); return true; }
  }
}
// The outlines in a worker → the result of ATLaser.plates. Where a worker cannot run (a page opened from the disk) they are
// worked out in the page, as before, without Cancel.
async function beside(data, w, tell) {
  const here = async () => { w.here = true; $('lCancel').hidden = true; await new Promise(r => setTimeout(r, SOON + 50)); if (w.off) throw stale(); return ATLaser.plates(data); };
  try {
    if (!clipUrl) { const s = [...document.scripts].find(x => /clipper-lib/.test(x.src)), r = await fetch(s.src, { integrity: s.integrity }); if (!r.ok) throw new Error('clipper'); clipUrl = URL.createObjectURL(new Blob([await r.text()], { type: 'text/javascript' })); }
  } catch (e) { return here(); }
  if (w.off) throw stale();
  return new Promise((res, rej) => {
    let k; w.fail = rej; try { k = w.worker = new Worker(new URL('./plates-worker.js', import.meta.url)); } catch (e) { res(here()); return; }
    k.onmessage = ({ data: d }) => { if (d.at !== undefined) { tell(d.at); return; } k.terminate(); if (d.plates) res(d.plates); else if (d.broken) { console.warn(d.broken); res(here()); } else rej(new Error(d.error)); };
    k.onerror = e => { e.preventDefault(); k.terminate(); if (!w.off) res(here()); };
    k.postMessage({ clip: clipUrl, data });
  });
}
$('lCancel').addEventListener('click', () => {
  if (!WORK) return; const key = WORK.key, now = values(); endWork();
  const back = v => L_IDS.filter((id, i) => { const e = $(id), k = e.type === 'checkbox' ? 'checked' : 'value', other = e[k] !== v[i]; e[k] = v[i]; return other; });
  const changed = LAST ? back(LAST.values) : [];
  if (LAST && isMade()) { changed.forEach(id => $(id).dispatchEvent(new Event('change', { bubbles: true }))); msg('The new plates were stopped.', 'The settings are back to those of the plates in the view.', { ic: 'info', id: 'stopped', ms: 7000 }); return; }
  back(now); STOPPED = key; laserInfo(); explode();
  msg('The plates were stopped.', 'The view shows the model as it was built.', { ic: 'info', id: 'stopped', ms: 9000, links: [['Work them out', agree]] });
});
async function countUp() {
  if (!M || !laserOn() || picking || tooMany(laserParams())) return;
  try { const m = made(); await fitSheets(m); if (MADE === m && m.sig === laserSig()) laserInfo(); } catch (e) { if (!e.stale) console.warn(e); }
}
// How a plate is hollowed: a plan of the plate that loses the most to the hollow, the board that stays in the plates'
// tone and the opening white, drawn while Hollow is on (the settings change it, so it follows them).
function hollowView() {
  const box = $('lHollowView');
  if (!M || !$('lHollow').checked) { box.innerHTML = ''; return; }
  let G; try { G = laserOn() ? platesThere(laserParams()) : tooMany(laserParams()) ? null : platesGeo(laserParams()); } catch (e) { G = null; } if (!G) { box.textContent = ''; return; }
  const area = rg => rg.reduce((a, g) => a + Math.abs(ATTerrain.signedArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(ATTerrain.signedArea(h)), 0), 0);
  let k = -1, lost = 0;
  G.regions.forEach((rg, i) => { if (!i) return; const d = area(G.stacked[i]) - area(rg); if (d > lost) { lost = d; k = i; } });
  if (k < 0) { box.textContent = 'No plate is wide enough to be hollowed with this rim.'; return; }
  const [w, , , n] = extents(M.half), [bw, bh] = spans(M.half), h = Math.max(bw, bh) / 2, ring = r => 'M' + r.map(([x, y]) => `${(x - w).toFixed(1)},${(n - y).toFixed(1)}`).join('L') + 'Z';
  const d = G.regions[k].map(g => ring(g.outer) + g.holes.map(ring).join('')).join(''), ds = G.stacked[k].map(g => ring(g.outer) + g.holes.map(ring).join('')).join('');
  box.innerHTML = `<svg viewBox="0 0 ${bw} ${bh}" role="img" aria-label="Plan of plate ${k} hollowed">` +
    `<path d="${ds}" fill="none" stroke="#b8a27a" stroke-width="${(h / 220).toFixed(2)}" stroke-dasharray="${(h / 60).toFixed(1)}" fill-rule="evenodd"/><path d="${d}" fill="${TONE.plates[0]}" stroke="#8a7350" stroke-width="${(h / 300).toFixed(2)}" fill-rule="evenodd"/></svg>` +
    `Plate ${k} loses the most. The white part inside the dashed line is cut away.`;
}
// The fields that the choices call for.
export function laserUi() {
  const sh = id => { const b = $(id + 'WH'); if (b) b.hidden = $(id).value !== 'custom'; };
  ['lSheet', 'lBSheet', 'lBaseSheet'].forEach(sh);
  const mk = $('lMake').value;
  $('lBaseBox').hidden = !$('lBase').checked;
  // The sea: shown whenever the model has sea. The hatch: with a flat sea surface, lakes or rivers.
  $('lSeaBox').hidden = !hasSea(); $('lRimBox').hidden = !$('lHollow').checked;
  $('lHatchBox').hidden = !(seaMode() === 'surface' || hasLakes());
  // Water is a part that opens only with the sea. With lakes or rivers alone it is their one switch, without any a line
  // that says so.
  const sea = hasSea(), inPart = $('lHatchBox').parentNode !== $('lWaterBox');
  if (sea !== inPart) { if (sea) $('lSeaBox').before($('lHatchBox')); else $('gLW').before($('lHatchBox')); }
  $('lHatchBox').classList.toggle('part', !sea); $('gLW').hidden = !sea; $('lNoSea').hidden = !M || sea || hasLakes();
  $('lNumMore').hidden = !$('lNum').checked;
  $('lBThickBox').hidden = mk === 'wood' || mk === 'print' || mk === 'off';
  $('lBSheetBox').hidden = $('lBTurnRow').hidden = mk === 'print' || mk === 'off'; $('lBldBox').hidden = mk === 'off';
  $('lPickBox').hidden = mk !== 'mixed'; if (mk !== 'mixed' && picking) pickMode(false, true);
  pickCount();
}
L_IDS.filter(id => !/^lSheet/.test(id)).forEach(id => $(id).addEventListener('change', laserInfo));
$('lSheet').addEventListener('change', () => scaleOptions());
['lSheetW', 'lSheetH'].forEach(id => $(id).addEventListener('change', () => scaleOptions()));
const simplify = ATLaser.simplify;
const DETAIL_MM = 0.1;   // a corner of a building that stands out less than this is left out: the beam itself is wider
const YARD_MM = 2;       // a courtyard narrower than this is not cut
const GAP_MM = 3;        // no two cut lines of a plate come closer than this: the laser burns a thinner strip
const FIT_MM = 0.1;      // the opening for a 3D printed building is this much wider on every side
const HATCH_MM = 3;      // spacing of the water hatch on the model
const HATCH_MIN = 1;     // a hatch line shorter than this is left out
// The rim of a hollow plate carries the plates above it, so it is sized like a printed wall: from the plate's size, and
// from its thickness (a thin board bends more). Wide openings keep ribs. Millimetres on the model.
const HOLLOW = {
  slim: { rim: S => 12, ribs: null },
  standard: { rim: (S, t) => Math.max(12, 0.04 * S, 6 * t), ribs: (S, t, rim) => ({ pitch: Math.max(60, 0.16 * S), width: Math.max(6, 0.5 * rim) }) },
  broad: { rim: (S, t) => Math.max(18, 0.06 * S, 8 * t), ribs: (S, t, rim) => ({ pitch: Math.max(40, 0.1 * S), width: Math.max(8, 0.6 * rim) }) },
};
const hollowShape = p => { const h = HOLLOW[$('lRim').value] || HOLLOW.standard, S = Math.max(...sizeMm(p)), rim = h.rim(S, p.t), ribs = h.ribs && h.ribs(S, p.t, rim); return { rim, ribs, mm: p.mm }; };
// The plate regions in metres (cached on the model): contours that go around the buildings and keep 3 mm from each other
// (ATLaser.seatPlates), streets cut one plate down, hollows under the next plate.
// stacked: before the hollows (for the preview); seat: the plate each building stands on; open: the openings cut for the
// buildings on each plate.
const platesKey = p => [p.stepM, p.mm, $('lRoad').value, p.hollow, underMode(), laserT() === M.T, M.water, $('lRim').value, seaMode(), p.make === 'print', $('lThinB').checked, $('lThinW').checked, $('mine').value, $('ready').value, (M.models || []).length, M.formSig, ...(p.make === 'mixed' ? [...PRINT].sort() : [])].join();
const platesThere = p => (M.plates && M.plates.key === platesKey(p) ? M.plates : null);
function platesGeo(p) {
  const there = platesThere(p); if (there) return there;
  const inp = platesInput(p); return (M.plates = platesKeep(platesKey(p), inp, ATLaser.plates(inp.data)));
}
const platesKeep = (key, { list, sets, data }, r) => ({ ...r, key, base: data.base, nPl: data.nPl, prints: sets.map((s, i) => ({ bs: s.xs.map(x => x.b), kind: s.xs[0].kind, R: s.R, plate: r.printSeat[i] })), seat: new Map([...list.map((x, i) => [x.b, r.seat[i]]), ...sets.flatMap((s, i) => s.xs.map(x => [x.b, r.printSeat[i]]))]), open: r.open.map(l => l.map(g => ({ ...g, of: g.of.map(i => list[i].b) }))) });
// What ATLaser.plates needs, as plain data, and the buildings its numbers stand for (list), the 3D printed ones as sets.
function platesInput(p) {
  const T = laserT(), half = M.half, base = plateBase(p), nPl = plateCount(p), bMode = underMode(), sm = seaMode();
  // The plates are worked out with 3 % more than the 3 mm, so nothing falls short of it in the files.
  // Streets: roads holds every bed at least 0.6 mm wide; those at least 3 mm wide are cut down a plate.
  const gap = GAP_MM * 1.03 / p.mm;
  const bed = min => laserStreets(true).filter(r => r.width * p.mm >= min - 1e-6).flatMap(r => clipLine(r.pts, half).map(pts => ({ pts, hw: Math.max(r.width, min < GAP_MM ? 0 : gap * 1.01) / 2 }))), lower = $('lRoad').value === 'lower';
  // A part that starts above the ground stands on another part of its building, so the contours take no notice of it.
  const raw = p.make === 'off' && bMode === 'off' ? [] : rawBlocks(p), list = bMode === 'off' ? [] : raw.filter(x => !x.high && !x.print), sets = printSets(raw);
  const hs = p.hollow && hollowShape(p);
  return { list, sets, data: { prints: sets.map(s => s.R), fit: FIT_MM / p.mm, sink: bMode === 'hole', T: { n: T.n, half: T.half, step: T.step, min: T.min, z: T.z }, base, stepM: p.stepM, nPl, half, area: CUT, sea: sm === 'off' || sm === 'surface' ? Float32Array.from(M.sea, v => (v ? 1 : 0)) : null, seaMode: sm, fine: 0.08 / p.mm, gap,
    beds: lower ? bed(0.6) : null, cuts: lower ? bed(GAP_MM) : null, blocks: list.map(x => ({ ring: x.ring, k: plateOf(x.z0, base, p.stepM, nPl), flat: !!x.b.wall })), holes: bMode === 'hole',
    hollow: hs ? { rim: hs.rim / p.mm, ribs: hs.ribs && { pitch: hs.ribs.pitch / p.mm, width: hs.ribs.width / p.mm } } : null } };
}
// The water in sight on the top of each plate (metres, kept with the plates): the flat sea, lakes and rivers, without the
// street beds and the buildings drawn on the plates. A stream narrower than the hatch's spacing is left out: it would be
// a row of dots, or nothing at all where it runs along the lines. Where the bed of a
// river or of the sea is cut there are none.
function waterParts(G, p) {   // → the arguments of ATLaser.waterTops, or null
  const half = M.half, W = [...G.sea, ...M.lay.water.map(g => ({ outer: g.outer, holes: g.holes || [] }))];
  const ways = M.lay.waterways.filter(w => !w.tunnel && w.width * p.mm >= HATCH_MM).flatMap(w => clipLine(w.pts, half).map(pts => ({ pts, hw: w.width / 2 })));
  try {
    W.push(...ATLaser.asRegions(ATLaser.strips(ways)));
    const floor = M.T.wet ? ATTerrain.plateRegions(M.T, 0.02, Float32Array.from(M.T.wet)) : [];
    return [G.regions, G.stacked, W, ATLaser.outlines([...floor.map(g => g.outer), ...(underMode() !== 'off' ? laserBlocks().map(x => x.ring) : [])], G.roads)];
  } catch (e) { console.warn(e); return null; }
}
const plateOf = (z, base, step, n) => Math.max(0, Math.min(n - 1, Math.floor((z - base) / step + 1e-9)));
// The plate a building stands on: the one at its base height, or the one below where that plate does not reach it.
function standsOn(plates, base, step, b) {
  const k = plateOf(b.z0, base, step, plates.length), reaches = j => plates[j].some(g => ATTerrain.inside(b.c, g.outer) && !g.holes.some(h => ATTerrain.inside(b.c, h)));
  return k > 0 && !reaches(k) && reaches(k - 1) ? k - 1 : k;
}
// The streets on the plates: cut down a plate, all but tunnels, bridges and squares; scored, the car streets.
const laserStreets = all => M.lay.roads.filter(r => (all || r.car) && !r.tunnel && !r.bridge && !r.area);
export function laser() { const it = laserSteps(); let s, v; while (!(s = it.next(v)).done) v = s.value.ask ? JOBS.laser(s.value.ask, s.value.args, () => {}) : undefined; return s.value; }
// laser(), with a rest after every plate or some buildings (the share done). A long step is asked for, { ask, args }, and
// its result comes back: work() has it made in a worker, laser() at once.
const ask = (name, args, from, to) => ({ ask: name, args, from, to });
function* laserSteps() {
  const p = laserParams(), half = M.half, G = platesGeo(p), { base, nPl } = G, LT = laserT();
  const toMm = r => simplify(r.map(q => mmPt(q)), 0.01), mmPt = onPlate(p), [SW, SH] = sizeMm(p);
  const pieces = [], byPlate = [], letters = 'abcdefghijklmnopqrstuvwxyz';
  const blocks = laserBlocks(), bMode = underMode();
  for (const [k, rg] of G.regions.entries()) {
    byPlate[k] = []; yield 0.1 * k / nPl;
    const keep = rg.filter(pg => Math.abs(ATTerrain.signedArea(pg.outer)) * p.mm * p.mm > 6);
    keep.forEach((pg, m) => {
      const outer = toMm(pg.outer), holes = pg.holes.map(toMm);
      const pc = { relabel: q => ATLaser.labelPoint(q.outer, q.holes, 3), plate: k, outer, holes, score: [], next: [], lines: [], cut: [], nums: [], label: keep.length > 1 ? `${k}${letters[m % 26]}${m >= 26 ? Math.floor(m / 26) : ''}` : String(k), labelAt: ATLaser.labelPoint(outer, holes, 3) };
      pieces.push(pc); byPlate[k].push(pc);
    });
  }
  const plateAt = z => plateOf(z, base, p.stepM, nPl), ringOf = x => Object.assign(x.ring.map(mmPt), { kind: x.kind });
  const pieceAt = (k, q) => byPlate[k].find(pc => ATTerrain.inside(q, pc.outer) && !pc.holes.some(h => ATTerrain.inside(q, h))) || null;
  // Buildings: their outline scored on the plate they stand on, or an opening cut in it, numbered like the building sheets.
  const footOf = x => feetOf(x).map(r => Object.assign(r.map(mmPt), { kind: x.kind }));
  const yardsOf = x => x.holes.map(r => Object.assign(r.map(mmPt), { kind: x.kind }));
  const number = (pc, b, ring) => { if (!$('lNum').checked || b.mute) return; const rp = ATLaser.roomPoint(ring, yardsOf(b)), h = ATLaser.fitH(String(b.no), rp.d); if (h >= NUM_MIN) pc.nums.push({ text: String(b.no), at: rp.at, h }); };
  // The number of an opening lands on the piece that falls out, which goes back into it as the first layer of the block,
  // so the blocks stand at the right height and in their places. Buildings that share an opening are scored on it.
  const inHole = new Set(), of = new Map(blocks.map(x => [x.b, x]));
  for (const [k, l] of G.open.entries()) for (const g of l) {
    yield 0.1; const ring = g.outer.map(mmPt), pc = pieceAt(k, ring[0]); if (!pc) continue;
    pc.cut.push(ring);
    g.of.forEach(b => { const x = of.get(b), r = x && ringOf(x); if (!x) return; inHole.add(b); pc.score.push(...footOf(x)); number(pc, x, r); });
  }
  if (bMode !== 'off') for (const b of blocks) {
    if (inHole.has(b.b)) continue; yield 0.1;
    const ring = ringOf(b), c = mmPt(b.c), pc = pieceAt(b.plate, c) || pieceAt(Math.max(0, b.plate - 1), c);
    if (pc) { if (!b.print) pc.score.push(...footOf(b)); number(pc, b, ring); }
  }
  // A 3D printed piece: the outline of its foot, on every piece of the plate it stands on.
  if (bMode !== 'off') for (const s of G.prints) { yield 0.1; const rs = s.R.flatMap(g => [g.outer, ...g.holes]).map(q => Object.assign(q.map(mmPt), { kind: s.kind })); byPlate[s.plate].forEach(pc => pc.score.push(...rs)); }
  // The outline of the next plate, scored on the part of this plate that stays in sight, so the next one is glued in place.
  for (const [k, rg] of G.stacked.slice(1).entries()) { yield 0.1 + 0.1 * k / nPl; rg.filter(g => Math.abs(ATTerrain.signedArea(g.outer)) * p.mm * p.mm > 6).flatMap(g => [g.outer, ...g.holes]).forEach(r => {
    const ring = toMm(r), box = l => [0, 1].flatMap(i => l.reduce((m, q) => [Math.min(m[0], q[i]), Math.max(m[1], q[i])], [Infinity, -Infinity])), a = box(ring);
    byPlate[k].forEach(pc => { const b = pc.box || (pc.box = box(pc.outer)); if (a[0] <= b[1] && b[0] <= a[1] && a[2] <= b[3] && b[2] <= a[3]) pc.next.push(ring); });
  }); }
  // Streets: scored edges (or centre lines), split where they pass from one plate to the next. Cut down a plate, the
  // outline of the street beds is scored wherever it is not a cut line: on the base, on streets narrower than 3 mm, and
  // where a building leaves no room for the cut.
  const rMode = $('lRoad').value, lower = rMode === 'lower' && !G.note;
  if (lower && G.roads.length) {
    const beds = ATLaser.asRegions(G.roads).flatMap(g => [g.outer, ...g.holes]).map(r => [...r, r[0]]), houses = G.stacked.map((_, k) => blocks.filter(x => x.plate === k).map(x => ({ outer: x.ring, holes: [] })));
    for (const [k, l] of (yield ask('beds', [G.stacked, houses, beds], 0.2, 0.5)).entries()) {
      yield 0.5; l.forEach(l => { const run = simplify(l.map(mmPt), 0.05), mid = run[run.length >> 1], a = run[(run.length >> 1) - 1], pc = pieceAt(k, [(mid[0] + a[0]) / 2, (mid[1] + a[1]) / 2]); if (pc) pc.lines.push(run); });
    }
  } else if (rMode !== 'off') laserStreets(false).forEach(r => clipLine(r.pts, half).forEach(pts => {
    const ls = rMode === 'centre' || r.width * p.mm < 0.6 ? [pts] : [offsetLine(pts, r.width / 2), offsetLine(pts, -r.width / 2)];
    ls.forEach(l => {
      let run = [], k0 = -1;
      const flush = () => { if (run.length > 1) { const pc = pieceAt(k0, run[run.length >> 1]); if (pc) pc.lines.push(run); } run = []; };
      ATTerrain.densify(l, Math.max(M.T.step, 2)).forEach(q => {
        if (Math.abs(q[0]) > half || Math.abs(q[1]) > half || !inCut(q[0], q[1])) { flush(); return; }
        const k = plateAt(ATTerrain.at(LT, q[0], q[1])), m = mmPt(q);
        if (k !== k0) { if (run.length) run.push(m); flush(); k0 = k; }
        run.push(m);
      });
      flush();
    });
  }));
  // Your parcel boundary, scored on the plates it crosses, and the walls of old sites: they are too thin and too many to be cut.
  [...(M.parcel ? M.parcel.rings.map(r => [...r, r[0]]) : []), ...(p.make === 'print' ? [] : siteLines(p))].forEach(r => {
    let run = [], k0 = -1;
    const flush = () => { if (run.length > 1) { const pc = pieceAt(k0, run[run.length >> 1]); if (pc) pc.lines.push(run); } run = []; };
    ATTerrain.densify(r, Math.max(M.T.step, 2)).forEach(q => { if (Math.abs(q[0]) > half || Math.abs(q[1]) > half || !inCut(q[0], q[1])) { flush(); return; } const k = plateAt(ATTerrain.at(LT, q[0], q[1])), m = mmPt(q); if (k !== k0) { if (run.length) run.push(m); flush(); k0 = k; } run.push(m); });
    flush();
  });
  // The water: a hatch of straight lines parallel to the frame, scored on the plates whose tops are the sea, a lake or a
  // river, cut to the shore and to the next plate and, like every guide line, never on a cut line.
  const hatch = [];   // the same lines in metres, by plate, for the view
  if ($('lHatch').checked) {
    const rows = [], [w0, , s0] = extents(half);
    for (let y = HATCH_MM / 2; y < SH; y += HATCH_MM) rows.push([[0, y], [SW, y]]);
    if (!G.water) { const a = waterParts(G, p); G.water = a ? yield ask('water', a, 0.5, 0.5) : []; }
    const tops = G.water.map(rg => rg.map(g => ({ outer: g.outer.map(mmPt), holes: g.holes.map(h => h.map(mmPt)) })));
    for (const [k, l] of (yield ask('rows', [rows, tops], 0.5, 0.5)).entries()) {
      yield 0.5; l.forEach(l => {
        const a = l[0], b = l[l.length - 1]; if (Math.abs(b[0] - a[0]) < HATCH_MIN) return;
        const pc = pieceAt(k, [(a[0] + b[0]) / 2, a[1]]); if (pc) { pc.lines.push(l); (hatch[k] = hatch[k] || []).push([a, b].map(([x, y]) => [w0 + x / p.mm, s0 + y / p.mm])); }
      });
    }
  }
  // Guide lines: open polylines, never on a cut line, on each other or over a part the plate has lost.
  const safe = yield ask('guides', [pieces.map(({ outer, holes, cut, score, next, lines }) => ({ outer, holes, cut, score, next, lines }))], 0.5, 1);
  pieces.forEach((pc, i) => { pc.lines = safe[i]; pc.next = []; pc.score = []; });
  const left = yield ask('open', [G.regions, G.open.map(l => l.map(({ outer, holes }) => ({ outer, holes })))], 1, 1);
  // The preview: every plate's outline stacked, the buildings once each, the square, and the numbers of both.
  const frame = { pts: outline(p), closed: true };
  const pv = [frame, ...G.stacked.slice(1).flatMap(rg => rg.flatMap(g => [g.outer, ...g.holes])).map(r => ({ pts: toMm(r), closed: true })), ...blocks.flatMap(x => [x.ring, ...x.holes].map(r => ({ pts: r.map(mmPt), closed: true })))];
  const name = M.site.name || 'Site', preview = { lines: pv, notes: placeNotes(blocks, p), w: SW, h: SH, title: [`${name} · 1:${p.scale} · all ${nPl} plates stacked`, 'underlined numbers: plates, other numbers: buildings', 'preview, do not cut'] };
  let numbered = false; const view = function* () {
    if (numbered) return preview; const nums = [];
    for (const x of blocks) { yield; nums.push(...planNumber(x, ringOf(x), yardsOf(x))); }
    // A plate's number stands where the plate stays in sight, clear of the buildings on it.
    const on = new Map(), tidy = r => simplify(r, 0.1); blocks.forEach(x => (on.get(x.plate) || on.set(x.plate, []).get(x.plate)).push({ outer: x.ring.map(mmPt), holes: [] }));
    for (const [k, l] of byPlate.entries()) {
      const up = (G.stacked[k + 1] || []).map(g => ({ outer: toMm(g.outer), holes: g.holes.map(toMm) }));
      for (const pc of l) {
        yield; const seen = ATLaser.without([{ outer: pc.outer, holes: pc.holes }], up), clear = ATLaser.without(seen, on.get(k) || []), size = g => Math.abs(ATLaser.ringArea(g.outer));
        let best = null; for (const g of (clear.length ? clear : seen).sort((a, b) => size(b) - size(a)).slice(0, 4)) { yield; const o = tidy(g.outer); if (o.length < 3) continue; const r = ATLaser.roomPoint(o, g.holes.map(tidy).filter(h => h.length > 2)); if (r && (!best || r.d > best.d)) best = r; }
        if (!best) best = { at: pc.labelAt, d: 0 };
        const h = Math.max(1, ATLaser.fitH(pc.label, best.d, 4)), w = 0.45 * h * pc.label.length, [x, y] = best.at;
        nums.push(...ATLaser.strokeText(pc.label, x, y, h).map(pts => ({ pts, closed: false })), { pts: [[x - w, y - 0.8 * h], [x + w, y - 0.8 * h]], closed: false });
      }
    }
    if (!numbered) { numbered = true; pv.push(...nums); } return preview;
  }, withView = pack => async onP => { await inSlices(view(), onP); return pack.ready(onP); };
  const groups = [], topo = p.base ? pieces.filter(pc => pc.plate > 0) : pieces;
  const mode = p.nest ? 'shape' : null, merged = (p.make === 'layers' || p.make === 'mixed') && p.bt === p.t;
  const platePack = packLater(function* () { return merged ? topo.concat(yield* blockPieces(p, blocks.filter(x => !x.print), false)) : topo; }, p.W, p.H, 4, { mode }), basePack = p.base && packLater(function* () { return pieces.filter(pc => pc.plate === 0); }, p.base.sheet[0], p.base.sheet[1], 4, { mode });
  groups.push({ id: 'plates', t: p.t, W: p.W, H: p.H, get sheets() { return platePack.get(); }, ready: withView(platePack), get preview() { return atOnce(view()); }, title: `${name} · 1:${p.scale} · ground plates${merged ? ' and buildings' : ''}, ${p.t} mm · ${nPl} plates` });
  if (p.base) groups.push({ id: 'base', t: p.base.t, W: p.base.sheet[0], H: p.base.sheet[1], get sheets() { return basePack.get(); }, ready: withView(basePack), get preview() { return atOnce(view()); }, title: `${name} · 1:${p.scale} · base plate, ${p.base.t} mm` });
  const g0 = groups[0];
  return { get sheets() { return g0.sheets; }, W: g0.W, H: g0.H, title: g0.title, plates: nPl, pieces: pieces.length, regions: G.regions, open: left, front: G.front, base, stepM: p.stepM, blocks, groups, get preview() { return atOnce(view()); }, hatch, note: G.note, merged };
}
// The height of a building as it is glued: a whole number of sheets, each bt mm thick (metres). Wood blocks and printed
// buildings are made in one piece and keep their own height.
const layered = (x, p) => !x.print && p.make !== 'wood' && !x.stands;
const builtM = (x, p, stepM) => (x.runs ? x.cutMm / p.mm : layered(x, p) ? x.layers * p.bt / p.mm : Math.max(0.5, x.h + x.foot * stepM));
// The sheets of a building in the view: a picture of one sheet, all in one colour, with a line at its foot. It is repeated
// up the walls, so the buildings stay as light as plain blocks however many sheets they have.
let SHEETS = null;
function sheetsTex() {
  if (SHEETS) return SHEETS;
  const n = 16, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const v = i ? 255 : 120; d.set([v, v, v, 255], 4 * i); }
  const t = new THREE.DataTexture(d, 1, n); t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return (SHEETS = t);
}
// Exploded preview: the plates as slabs, spread apart, with the buildings on their plates; the model is hidden.
export function explode() {
  if (!M) return;
  const on = $('lExplode').checked; if (!on) endWork();
  // While new plates are worked out, the view keeps the ones it has.
  const state = on ? plan() : 'ok'; if (state === 'work') { barUi(); requestRender(); return; }
  $('lExpBox').hidden = !on; M.laserNames = [];
  if (parts.plates) { world.remove(parts.plates); disposeGroup(parts.plates); parts.plates = null; }
  if (on && $('xPreview').checked) { $('xPreview').checked = false; $('printPrevNote').hidden = true; dropPrintPreview(); }
  const show = modelShow();
  Object.entries(show).forEach(([k, v]) => { if (parts[k]) parts[k].visible = on ? false : v; });
  if (on && state !== 'ok') { Object.entries(show).forEach(([k, v]) => { if (parts[k]) parts[k].visible = v; }); $('lExpBox').hidden = true; if (state === 'ask') askMany(laserParams()); else ASKED = ''; }
  else if (on) {
    ASKED = ''; let L; try { L = made().L; } catch (e) { $('lExplode').checked = false; $('lExpBox').hidden = true; Object.entries(show).forEach(([k, v]) => { if (parts[k]) parts[k].visible = v; }); msg('The plates could not be made.', e.why || e.message, { warn: 1 }); return; }
    LAST = { values: values() };
    const p = laserParams(), vx = VX(), gap = +$('lGap').value * M.half * 0.9 / Math.max(1, L.regions.length), gr = new THREE.Group(), P = [], C = [], col = new THREE.Color();
    const tone = k => col.set(k === 0 && p.base ? TONE.base[0] : TONE.plates[k % 2]);
    // Buildings cut as holes: the plates are drawn with their openings, whether or not the buildings are shown.
    L.open.forEach((rg, k) => {
      const z0 = (L.base + k * L.stepM - M.zRef) * vx + k * gap, z1 = z0 + L.stepM * vx; tone(k);
      rg.forEach(pg => { try { const rings = [pg.outer, ...pg.holes]; [...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true), ...ATModel.cap(rings, z0, false)].forEach(t => t.forEach(q => { P.push(q[0], q[1], q[2]); C.push(col.r, col.g, col.b); })); } catch (e) {} });
    });
    const add = (pos, colour, at = null) => { if (!pos.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (!colour) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); if (at) g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flatMap(v => [0.5, v]), 2)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial(colour ? { color: colour, roughness: 1, map: at ? sheetsTex() : null } : { vertexColors: true, roughness: 1 })); if (at) m.name = 'building layers'; m.castShadow = m.receiveShadow = true; gr.add(m); };
    add(P);
    // The fine lines on the water, on top of the plate that carries them.
    const H = L.hatch.flatMap((ls, k) => { const z = (L.base + (k + 1) * L.stepM - M.zRef) * vx + k * gap + M.half * 4e-4; return ls.flatMap(l => l.flatMap(q => [q[0], q[1], z])); });
    if (H.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(H, 3)); const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: TONE.water })); ln.name = 'water lines'; gr.add(ln); }
    if (p.make !== 'off' && $('lExpBld').checked) {
      // A block stands on top of its plate. Cut in layers it shows every sheet and is as tall as they are together; in one
      // piece it rises to its true height. Cut as a hole, the piece that fell out is back in the hole under it, so the block
      // is drawn from the bottom of the hole.
      const step = L.stepM * vx, sheet = p.bt / p.mm, on = x => (L.base + (x.plate + 1) * L.stepM - M.zRef) * vx + x.plate * gap, B = [], BP = [], LB = [], LP = [], BV = [], LV = [];   // the landmarks (L…) apart: they take the colour of landmarks; …V: the sheet at every point
      const shown = new Set();   // the printed buildings that are drawn with their own shape, from the top of their plate
      L.blocks.forEach(x => {
        const g = x.b.grp; if (!x.print || x.b.wall || shown.has(g || x)) return; const pcs = (g ? g.pieces : [x.b]).filter(b => !b.bridge); if (!pcs.some(b => b.lod2)) return;
        shown.add(g || x); const l = g ? L.blocks.filter(o => o.b.grp === g) : [x], of = b => l.find(o => o.b === b) || l.find(o => ATTerrain.inside(b.outer[0], o.ring)) || x;
        pcs.forEach(b => { const o = of(b), low = on(o), { top } = levelsOf(o.b, vx), lift = low + builtM(o, p, step) - top, own = levelsOf(b, vx).foot; try { buildingTris(b, vx).forEach(t => t.forEach(q => (x.kind ? LP : BP).push(q[0], q[1], !b.up && q[2] <= own + 0.01 ? low : Math.max(low, q[2] + lift)))); } catch (e) { /* not drawn */ } });
      });
      L.blocks.forEach(x => {
        if (shown.has(x.b.grp || x)) return;
        const top = on(x), z0 = x.hole ? top - step : top, z1 = top + builtM(x, p, step), to = x.kind ? (x.print ? LP : LB) : x.print ? BP : B, at = layered(x, p) ? (x.kind ? LV : BV) : null;
        try {
          const R = feetOf(x), solid = x.slices || x.runs, put = (tris, v) => tris.forEach(t => t.forEach(q => { to.push(q[0], q[1], q[2]); if (at) at.push(v(q[2])); }));
          if (x.hole && solid) { const Q = [x.ring, ...x.holes]; put(ATModel.walls(Q, z0, top), z => (z > z0 ? 1 : 0)); put(ATModel.cap(Q, top, true), () => 0.5); }
          else if (x.hole) put(ATModel.walls(R, z0, top), z => (z > z0 ? 1 : 0));   // (the piece of the plate, as thick as the plate)
          if (x.runs) x.runs.forEach(r => {   // the side view, as thick as its sheets; (along, up, across) is a right-handed frame
            const t = r.n * p.bt / p.mm / 2, ring = r.ring.map(q => [q[0] / p.mm, q[1] / p.mm]), [ux, uy] = r.u, at = ([s, h, w]) => [r.a[0] + ux * s + uy * w, r.a[1] + uy * s - ux * w, top + h];
            put([...ATModel.walls([ring], -t, t), ...ATModel.cap([ring], t, true), ...ATModel.cap([ring], -t, false)].map(q => q.map(at)), () => 0.5);
          });
          let low = top; if (x.slices) x.slices.forEach(s => { const Q = s.rg.flatMap(g => [g.outer, ...g.holes]), up = low + s.n * sheet, z = low; put(ATModel.walls(Q, z, up), v => (v > z ? s.n : 0)); s.rg.forEach(g => { const r = [g.outer, ...g.holes]; put(ATModel.cap(r, up, true), () => 0.5); put(ATModel.cap(r, z, false), () => 0.5); }); low = up; });
          if (!solid) { put(ATModel.walls(R, top, z1), z => (z > top ? x.layers : 0)); put(ATModel.cap(R, z1, true), () => 0.5); }
          if (x.hole) put(x.holes.flatMap(r => ATModel.cap([r.slice().reverse()], top, true)), () => 0.5);
        } catch (e) {}
      });
      const wood = p.make === 'wood', plain = wood ? TONE.wood[0] : TONE.blocks[0], printed = '#8fb8de';
      add(B, plain, wood ? null : BV); add(BP, printed); [[LB, plain, wood ? null : LV], [LP, printed]].forEach(([l, c, v]) => { if (!l.length) return; add(l, c, v); gr.children[gr.children.length - 1].userData.plain = c; });
      nameMarks(L.blocks, on, x => builtM(x, p, step));
    }
    parts.plates = gr; world.add(gr); marks();
  }
  if (laserOn()) barUi(); requestRender();
}
$('lExplode').addEventListener('change', explode);
// The landmarks in the view: coloured and named (labels.js, plateNames), or like the other buildings.
function marks() {
  $('lMarkRow').hidden = !(M.laserNames || []).length; if (!parts.plates) return;
  parts.plates.children.forEach(o => { if (o.userData.plain) o.material.color.set($('lMarks').checked ? TONE.mark : o.userData.plain); }); requestRender();
}
$('lMarks').addEventListener('change', () => { if (M) marks(); });
let gapT = null; $('lGap').addEventListener('input', () => { clearTimeout(gapT); gapT = setTimeout(explode, 120); });
['lScale', 'lThick', 'lVx', 'lBld', 'lSheet', 'lRoad', 'lHollow', 'lRim', 'lMake', 'lBase', 'lSeaOn', 'lHatch', 'lExpBld', 'lThinB', 'lThinW'].forEach(id => $(id).addEventListener('change', () => { if ($('lExplode').checked) explode(); }));
// Buildings for the laser: numbered from the north-west corner row by row, footprint at the scale, height at the
// scale (true height; the terrain may be exaggerated). print: to be 3D printed (all of them, or the ones picked).
// plate: the plate it stands on; foot: how many plates that is below the one at the height of its foot, which the block
// makes up for, so its roof stays at its true height (cutMm: the height to cut).
export function laserBlocks(quick = false) {   // quick: only what is known now; the plates may still be at work
  const p = laserParams(), list = rawBlocks(p); let G; try { G = quick ? platesThere(p) : tooMany(p) ? null : platesGeo(p); } catch (e) { G = null; }   // too many plates: the note says so
  const holes = new Set(G ? G.open.flat().flatMap(g => g.of) : []);
  list.forEach(x => {
    const k = G ? plateOf(x.z0, G.base, p.stepM, G.nPl) : 0, s = G ? G.seat.get(x.b) : undefined;
    x.plate = s !== undefined ? s : G ? standsOn(G.stacked, G.base, p.stepM, x) : 0; x.foot = s !== undefined ? k - s : 0; x.hole = holes.has(x.b);
    // A part that starts above the ground is as high as it stands above the part under it, whatever that one stands on.
    const under = x.print && x.high && list.filter(o => o.print && !o.high && o.b.grp && o.b.grp === x.b.grp).find(o => ATTerrain.inside(x.c, o.ring));
    if (under && s !== undefined) x.foot = plateOf(under.z0, G.base, p.stepM, G.nPl) - s + ((x.b.z1 - under.b.z0) * p.mm - x.hMm) / p.t;
    x.cutMm = Math.max(Math.min(1, x.hMm), x.hMm + x.foot * p.t); x.layers = Math.max(1, Math.round(x.cutMm / p.bt));
    x.stands = x.stands && x.cutMm >= 2 * GAP_MM; x.runs = x.stands ? standing(x, p) : null; x.slices = !x.runs && layered(x, p) && x.b.way ? passage(x, p) : null;
  });
  return list;
}
let LEFT = {};   // how many are left out because they are thin, by switch
// The walls inside old sites and the low walls of ruins are scored on the plates and are no parts of their own.
const scoredOnly = b => !!(b.site || b.ruin);
function siteLines(p) {
  const min = 1.5 / p.mm, ruins = M.buildings.filter(b => b.ruin && !(p.make === 'mixed' && printed(b))).map(b => [...b.outer, b.outer[0]]);
  return [...(M.lay.siteWalls || []).map(l => l.pts), ...(M.lay.ruins || []).map(l => l.pts), ...ruins].filter(r => { let s = 0; for (let i = 1; i < r.length; i++) s += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return s >= min; });
}
const THIN = [['lThinB', false, 'A building', 'buildings'], ['lThinW', true, 'A castle wall or tower', 'castle walls and towers']];
function rawBlocks(p) {
  const half = M.half, all = p.make === 'print', toPrint = b => all || (p.make === 'mixed' && printed(b)), cache = M.slim && M.slim.mm === p.mm ? M.slim : (M.slim = { mm: p.mm, of: new WeakMap(), yards: new WeakMap() });
  const slim = (b, ring) => { let v = cache.of.get(b); if (v === undefined || v.n !== b.outer) cache.of.set(b, v = { n: b.outer, slim: ATLaser.slim(ring, GAP_MM / p.mm) }); return v.slim; };
  // Courtyards, where the wings around them are wide enough to be cut at this scale.
  const yards = (b, ring) => { if (!(b.holes || []).length || b.wall) return []; if (b.shell) b = { ...b, holes: ATFabric.wallRing({ outer: b.outer, holes: [] }, Math.max(0.6, (GAP_MM + 0.1) / p.mm))[0].holes }; let v = cache.yards.get(b); if (!v || v.n !== b.holes) cache.yards.set(b, v = { n: b.holes, l: ATLaser.courtyards(ring, b.holes.map(r => simplify(r, DETAIL_MM / p.mm)), GAP_MM / p.mm, YARD_MM / p.mm) }); return v.l; };
  // Walls that are printed keep their pieces; the laser gets them simplified (wallBlocks), and minarets and monuments as they stand.
  const solids = asBlocks(M.buildings, toPrint).filter(b => !b.bridge && !b.merlon && (!scoredOnly(b) || toPrint(b)) && (!b.wall || b.spire || toPrint(b))).concat(all ? [] : wallBlocks(p).filter(b => !toPrint(b)));
  const cut = all ? solids : besides(solids, p, toPrint);
  let list = cut.map(b => { const ring = simplify(b.outer, DETAIL_MM / p.mm), holes = yards(b, ring), c = ATTerrain.interiorPoint(ring) || ring[0], kind = landmarkKind(b), print = toPrint(b); return { b, ring, holes, c, kind, print, z0: b.z0, h: kind && !print ? plainHeight(b) : b.z1 - b.z0, areaMm: (Math.abs(ATTerrain.signedArea(ring)) - holes.reduce((a, r) => a + Math.abs(ATTerrain.signedArea(r)), 0)) * p.mm * p.mm, high: parseFloat((b.tags || {}).min_height) > 0 }; })
    .filter(x => x.areaMm > 1.5 || (x.b.wall && x.print));
  // An aqueduct that is high enough is cut standing (standing below), so its thickness is no limit.
  const sheets = p.make === 'layers' || p.make === 'mixed'; list.forEach(x => { x.stands = sheets && !x.print && !!x.b.bays && x.h * p.mm >= 2 * GAP_MM; });
  LEFT = {}; list.forEach(x => { x.thin = !x.print && !x.stands && slim(x.b, x.ring); });
  THIN.forEach(([id, wall]) => { if (!$(id).checked || p.make === 'off') return; const out = x => x.thin && !!x.b.wall === wall; LEFT[id] = groupsIn(list.filter(out)); list = list.filter(x => !out(x)); });
  const row = Math.max(20, 6 / p.mm);   // rows about 6 mm apart on the model
  list.sort((a, b) => Math.floor((half - a.c[1]) / row) - Math.floor((half - b.c[1]) / row) || a.c[0] - b.c[0]);
  // The pieces of one building share its number, with a letter each (12a for the main body, then 12b, 12c). A castle
  // wall is printed in one piece, or in a few when it is too long for the bed of a printer (wallParts): one number for
  // each of them, written on its largest part (mute: the others).
  const nos = new Map(), first = x => (x.b.grp && (x.b.grp.main === x.b || (x.b.lead)) ? 1 : 0); let next = 0;
  list.forEach(x => { const g = x.b.grp || x, k = nos.get(g); if (k) k.push(x); else nos.set(g, [x]); });
  nos.forEach(xs => { next++; xs.sort((a, b) => first(b) - first(a)); const whole = xs[0].b.wall && xs[0].print; const abc = j => next + (j < 26 ? '' : String.fromCharCode(96 + Math.floor(j / 26))) + String.fromCharCode(97 + j % 26);
    if (whole) wallParts(xs, p).forEach((l, j, all) => { const big = l.reduce((a, x) => (x.areaMm > a.areaMm ? x : a)); l.forEach(x => { x.part = j; x.mute = x !== big; x.no = all.length > 1 ? abc(j) : next; }); });
    else xs.forEach((x, j) => { x.no = xs.length > 1 ? abc(j) : next; }); });
  list.forEach(x => {
    x.hMm = x.h * p.mm; x.name = (x.b.tags && x.b.tags.name) || '';
  });
  return list;
}
// A castle wall to print, in parts that fit on the bed of a printer: pieces that touch stay together, and a part longer
// than PRINT_MAX mm is cut across its longer side, between two pieces. xs: its blocks → lists of them. Kept on the model.
const PRINT_MAX = 200;
function wallParts(xs, p) {
  const c = M.printParts || (M.printParts = new WeakMap()), g = xs[0].b.grp || xs[0].b, key = [p.mm, xs.length].join(), was = c.get(g), by = new Map(xs.map(x => [x.b, x]));
  if (was && was.key === key && was.l.every(l => l.every(b => by.has(b)))) return was.l.map(l => l.map(b => by.get(b)));
  const out = [], add = l => {
    const R = l.length > 1 ? ATLaser.merge(l.map(x => x.b.outer), 0.15) : [];
    if (R.length > 1) { const of = R.map(() => []); l.forEach(x => { let k = R.findIndex(r => ATTerrain.inside(x.c, r.outer)); if (k < 0) k = 0; of[k].push(x); }); const some = of.filter(q => q.length); if (some.length > 1) { some.forEach(add); return; } }
    const pts = l.flatMap(x => x.b.outer), a = -ATLaser.rectAngle(R.length === 1 ? R[0].outer : pts), k = [Math.cos(a), Math.sin(a)], at = [q => q[0] * k[0] - q[1] * k[1], q => q[0] * k[1] + q[1] * k[0]], span = at.map(f => { const v = pts.map(f); return Math.max(...v) - Math.min(...v); }), f = at[span[0] >= span[1] ? 0 : 1];
    if (l.length < 2 || Math.max(...span) * p.mm <= PRINT_MAX) { out.push(l); return; }
    const mid = x => { const v = x.b.outer.map(f); return (Math.min(...v) + Math.max(...v)) / 2; }, all = pts.map(f), cut = (Math.min(...all) + Math.max(...all)) / 2, s = l.slice().sort((x, y) => mid(x) - mid(y)), n = Math.max(1, Math.min(s.length - 1, s.filter(x => mid(x) < cut).length));
    add(s.slice(0, n)); add(s.slice(n));
  };
  add(xs); c.set(g, { key, l: out.map(l => l.map(x => x.b)) }); return out;
}
// The pieces of an estimated form, such as the nave and the aisles of a church, side by side for the cutter. Kept on the
// model, as the plates know a block by its object.
// Where a part would be thinner than the laser can cut, the body becomes one block; when that is not enough, the whole
// building, as long as it is wide enough itself.
function besides(list, p, toPrint) {
  const c = M.formCuts || (M.formCuts = new WeakMap()), seen = new Set();
  return list.flatMap(b => {
    if (b.form && b.form.tiers && b.lod2 && !toPrint(b)) return tiersOf(b, p);
    if (!ofForm(b) || toPrint(b)) return [b]; if (seen.has(b.form)) return []; seen.add(b.form);
    const pcs = list.filter(q => q.form === b.form), key = [p.mm, ...pcs.map(q => q.z1)].join(); let v = c.get(b.form); if (v && v.key === key) return v.list;
    const from = pcs.map(q => ({ outer: q.outer, role: q.role, h: plainHeight(q) })), here = b.form.here || [b.form.raw], tries = [0, 1, 2].map(k => () => here.flatMap(r => ATForms.apart(r.outer, from, 0.8 / p.mm, k))); let parts = null; for (const t of tries) { parts = t(); if (!parts.some(q => ATLaser.slim(q.ring, GAP_MM / p.mm))) break; } const main = b.grp && b.grp.main;
    const l = parts.map(q => ({ ...b, outer: q.ring, holes: [], z1: b.z0 + q.h, height: q.h, lod2: null, form: null, split: null, grp: b.grp })); if (main && main.form === b.form && l.length) l.reduce((a, q) => (ATTerrain.signedArea(q.outer) > ATTerrain.signedArea(a.outer) ? q : a)).lead = true;
    c.set(b.form, { key, list: l }); return l;
  });
}
// The rows of seats of a theatre, a few together, as rings side by side: the more of them the larger the scale. One block where a ring
// would be too thin.
function tiersOf(b, p) {
  const c = M.formCuts, key = [p.mm, b.z1].join(), was = c.get(b); if (was && was.key === key) return was.list; const k = (b.z1 - b.zm) / b.lod2.h, up = b.zm - b.z0;
  const fits = q => q.holes.every(h => ATLaser.courtyards(q.outer, [h], GAP_MM / p.mm, YARD_MM / p.mm).length === 1);
  const sets = b.form.tiers.map(l => (l.every(fits) ? l.flatMap(t => cutPolys(clipToSquare({ outer: t.outer, holes: t.holes }, M.half)).map(q => ({ ...q, h: t.h * k + up }))) : [])), l = sets.find(s => s.length && s.every(q => !ATLaser.slim(q.outer, GAP_MM / p.mm)));
  const list = l ? l.map(q => ({ ...b, outer: q.outer, holes: q.holes, z1: b.z0 + q.h, height: q.h, lod2: null, form: null })) : [b]; if (l) list[list.length - 1].lead = true; c.set(b, { key, list }); return list;
}
// ---------- Arches and gates ----------
// Stacked in sheets, an aqueduct would be a solid wall, or hundreds of crumbs for its piers. It is cut from the side: one
// piece for every straight run, with its arches open, which stands upright on its outline, as many sheets side by side as
// the wall is thick. Where a pier or an opening would be thinner than the laser can cut, two or more arches become one and
// the piers are made wider. → [{ a, u, w, n, ring }]: the start, the direction, the width (metres), the number of sheets and the
// outline seen from the side (millimetres along the run and up).
function standing(x, p) {
  const H = x.cutMm, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), left = x.b.bays.map(b => ({ ...b.bay, h: b.z1 - b.z0 })), lines = [];
  while (left.length) {   // the bays in a row, whichever way each was drawn
    const l = [left.shift()]; for (let go = true; go;) { go = false; const a = l[0].ends[0], b = l[l.length - 1].ends[1];
      for (let i = 0; i < left.length && !go; i++) { const q = left[i], back = { ...q, ends: q.ends.slice().reverse(), turned: !q.turned }, hit = [[b, 0, q, 1], [b, 1, back, 1], [a, 1, q, 0], [a, 0, back, 0]].find(([at, e]) => far(at, q.ends[e]) < 0.1); if (hit) { left.splice(i, 1); if (hit[3]) l.push(hit[2]); else l.unshift(hit[2]); go = true; } } }
    const dir = q => Math.atan2(q.ends[1][1] - q.ends[0][1], q.ends[1][0] - q.ends[0][0]); let run = []; l.forEach(q => { const d = run.length ? Math.abs(Math.atan2(Math.sin(dir(q) - dir(run[0])), Math.cos(dir(q) - dir(run[0])))) : 0; if (d > 0.17) { lines.push(run); run = []; } run.push(q); }); lines.push(run);
  }
  const min = GAP_MM, out = lines.map(l => {
    const a = l[0].ends[0], e = l[l.length - 1].ends[1], L = far(a, e) || 1, u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], at = q => ((q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]) * p.mm, tall = q => (q.low == null ? [H, H] : (q.turned ? [q.low * H, H] : [H, q.low * H])).map(v => Math.max(v, min));
    const foot = [], groups = []; l.forEach(q => { const g = groups[groups.length - 1], s0 = at(q.ends[0]), s1 = at(q.ends[1]); if (!q.open) return; if (g && Math.abs(g.s1 - s0) < 0.01 && g.s1 - g.s0 < 2 * min) { g.s1 = s1; g.n++; g.h = Math.min(g.h, q.h); } else groups.push({ s0, s1, n: 1, h: q.h }); });
    const last = groups[groups.length - 1], prev = groups[groups.length - 2]; if (last && prev && last.s1 - last.s0 < 2 * min && Math.abs(prev.s1 - last.s0) < 0.01) { prev.s1 = last.s1; prev.n += last.n; prev.h = Math.min(prev.h, last.h); groups.pop(); }
    groups.forEach(g => {
      const w = g.s1 - g.s0, one = w / g.n, pier = Math.max(min, 2 * Math.min(1.5 * p.mm, Math.max(0.35 * p.mm, 0.1 * one))), end = L * p.mm, x0 = g.s0 + (g.s0 < 0.01 ? Math.max(min, pier / 2) : pier / 2), x1 = g.s1 - (g.s1 > end - 0.01 ? Math.max(min, pier / 2) : pier / 2), r = (x1 - x0) / 2, c = (x0 + x1) / 2, crown = H - Math.max(min, p.mm * Math.min(1.6, Math.max(0.8, 0.1 * g.h))); if (2 * r < YARD_MM || crown < min - 1e-6) return;   // (the outer piers of a piece have no neighbour to share with)
      const rise = Math.min(r, 0.8 * crown), sp = crown - rise; foot.push([c - r, 0], [c - r, sp]); for (let k = 1; k < 12; k++) { const t = Math.PI * (1 - k / 12); foot.push([c + r * Math.cos(t), sp + rise * Math.sin(t)]); } foot.push([c + r, sp], [c + r, 0]);
    });
    const top = []; l.forEach(q => { const [h0, h1] = tall(q); top.push([at(q.ends[0]), h0], [at(q.ends[1]), h1]); });
    const ring = [[0, 0], ...foot, [L * p.mm, 0], ...top.reverse()].filter((q, i, R) => { const o = R[(i + 1) % R.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-3; });
    return { a, u, w: l[0].w, n: Math.max(1, Math.round(l[0].w * p.mm / p.bt)), ring: simplify(ring, 0.01) };
  }).filter(r => r.ring.length > 2 && Math.abs(ATTerrain.signedArea(r.ring)) > 1.5);
  return out.length ? out : null;
}
// A gate in sheets: the sheets below the top of its opening are cut without the way through, each as wide as the vault is at
// its height. What stays left and right of the way is at least as wide as the laser can cut; else the way gets narrower, and
// under 2 mm the gate stays solid. → the sheets from the bottom up, those alike together: [{ n, rg }], or null.
function passage(x, p) {
  const { c, n, a, crown, rise } = x.b.way, whole = [{ outer: x.ring, holes: x.holes }], up = x.b.zm - x.b.z0, h = x.b.z1 - x.b.z0, far = 1e3, sheet = p.bt / p.mm; if (x.layers < 2) return null;
  const cut = w => ATLaser.without(whole, [{ outer: [[-far, -w], [far, -w], [far, w], [-far, w]].map(([s, t]) => [c[0] + n[1] * s + n[0] * t, c[1] - n[0] * s + n[1] * t]), holes: [] }]).filter(g => Math.abs(ATTerrain.signedArea(g.outer)) * p.mm * p.mm > 1.5), good = rg => rg.length > 1 && rg.every(g => !ATLaser.slim(g.outer, GAP_MM / p.mm));
  let most = 0; for (let k = 0; k < 8 && !most; k++) { const w = a * (1 - k / 8); if (2 * w * p.mm < YARD_MM) break; if (good(cut(w))) most = w; } if (!most) return null;
  const out = []; for (let i = 0; i < x.layers; i++) {
    const z = h - (x.layers - i - 0.5) * sheet - up, d = z - (crown - rise), w = i === x.layers - 1 || z >= crown ? 0 : Math.min(most, d <= 0 ? a : a * Math.sqrt(Math.max(0, 1 - (d / rise) ** 2))), W = 2 * w * p.mm < YARD_MM ? 0 : Math.round(w * 100) / 100, o = out[out.length - 1];
    if (o && o.w === W) o.n++; else out.push({ n: 1, w: W, rg: W ? cut(W) : whole });
  }
  return out.length > 1 && out.every(s => !s.w || s.rg.length > 1) ? out : null;
}
// How many pieces a building is cut in, and the outlines of its foot (rings in metres).
const piecesOf = x => (x.runs ? x.runs.reduce((a, r) => a + r.n, 0) : x.slices ? x.slices.reduce((a, s) => a + s.n * s.rg.length, 0) : x.layers);
const feetOf = x => (x.slices ? x.slices[0].rg.flatMap(g => [g.outer, ...g.holes]) : [x.ring, ...x.holes]);
// Buildings, not pieces: the parts of one building count once.
const groupsIn = l => new Set(l.map(x => x.b.grp || x.b)).size;
// ---------- Landmarks ----------
// The kinds that lie together on the sheets, get their own layers in the .dxf and their names on the white layer.
const KIND = { CASTLE_WALLS: 'Castle walls', CASTLES: 'Castle', MOSQUES: 'Mosque', CHURCHES: 'Church', TEMPLES: 'Temple', TOWERS: 'Tower', MONUMENTS: 'Monument' };
export function landmarkKind(b) {
  const g = b.grp && b.grp.main || b; if (g._kind !== undefined) return g._kind;
  const t = { ...g.whole, ...g.tags }, B = t.building || '', H = t.historic || '', R = t.religion || '', is = (re, ...v) => v.some(x => re.test(x || '')), pcs = b.grp ? b.grp.pieces : [b];
  const kind = g.work === 'dam' ? '' : g.work ? 'MONUMENTS' : g.spire && ATStructures.kindOf(t) ? 'TOWERS' : g.spire === 'minaret' || is(/^mosque$/, B) || R === 'muslim' ? 'MOSQUES' : g.spire === 'bell tower' || is(/^(church|cathedral|chapel|monastery|basilica|abbey)$/, B, H) || R === 'christian' ? 'CHURCHES'
    : is(/^(temple|synagogue|shrine|pagoda|religious)$/, B, H) || t.amenity === 'place_of_worship' ? 'TEMPLES' : g.spire ? 'MONUMENTS' : g.wall ? (pcs.every(q => (q.tags || {}).historic === 'tower') ? 'TOWERS' : 'CASTLE_WALLS')
    : is(/^(castle|fort|fortress|palace|citadel)$/, B, H) ? 'CASTLES' : is(/^(tower|lighthouse|bell_tower|clock|campanile)$/, B, H, t.man_made) || (t['tower:type'] && t.man_made) || is(/^tower$/, t['building:part']) ? 'TOWERS'
    : is(/^(monument|memorial|pyramid|tomb|mausoleum|obelisk|triumphal_arch|city_gate|archaeological_site|aqueduct)$/, B, H) ? 'MONUMENTS' : '';
  return (g._kind = kind);
}
const landmarkName = x => { const g = x.b.grp, own = q => (q ? nameOf(q) : ''), up = n => (n ? n[0].toUpperCase() + n.slice(1) : ''), t = g => { if (!g) return ''; const n = namesOf(g), can = s => (s && ATLaser.canWrite(s) ? s : ''); return up(plainName({ en: can(n.en), local: can(n.local) })); };   // (only what the letters of the laser can write)
  return t(g ? g.main : x.b) || t(g && g.pieces.find(own)) || KIND[x.kind]; };
// The height of a landmark without its details: a dome, a roof or a point becomes a flat top that keeps the volume.
function plainHeight(b) {
  const h = b.z1 - b.z0; if (!b.lod2 || b.zm == null || !(b.lod2.h > 0) || (b.work && !b.slope) || b.gate || b.open || ATStructures.kindOf(b.tags || {})) return h;   // (a tower or a gate keeps its height)
  const v = b.lod2.tris.reduce((s, [p, q, r]) => s + ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) * (p[2] + q[2] + r[2]) / 6, 0), a = Math.abs(ATTerrain.signedArea(b.outer)) - (b.holes || []).reduce((s, r) => s + Math.abs(ATTerrain.signedArea(r)), 0), k = a > 0 ? v / a / b.lod2.h : 1;
  return k > 0.2 && k < 1 ? (b.zm - b.z0) + (b.z1 - b.zm) * k : h;
}
// Castle and city walls for the laser. In the model a wall is a row of short pieces that climb with the ground, with
// teeth on top; cut like that it would be hundreds of crumbs. Here the pieces on one plate become one part with their
// average height, without the teeth, a part too short to handle joins the one beside it, and a long one is cut in parts
// of at most PART mm. The thickness stays true. Kept on the model for the scale and the plates.
const PART = 120, SHORT = 12;
function wallBlocks(p) {
  const key = [p.stepM, p.mm, ...(M.groups || []).length ? [] : ['none'], M.buildings.length].join(); if (M.wallBlocks && M.wallBlocks.key === key) return M.wallBlocks.list;
  const by = new Map(), list = []; M.buildings.forEach(b => { if (b.wall && !b.spire && !b.merlon && !b.site) { const g = b.grp || b; (by.get(g) || by.set(g, []).get(g)).push(b); } });
  const T = laserT(), base = Math.floor(T.min / p.stepM) * p.stepM, A = b => Math.abs(ATTerrain.signedArea(b.outer)), sort = b => ((b.tags || {}).historic === 'tower' ? 1 : b.work === 'gate' ? 2 : b.bay ? 3 : 0);   // towers, gates and aqueducts stay parts of their own
  const box = l => l.reduce((m, b) => b.outer.reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])], m), [Infinity, Infinity, -Infinity, -Infinity]), long = l => { const b = box(l); return Math.max(b[2] - b[0], b[3] - b[1]) * p.mm; };
  const touch = (a, b) => { const e = 0.06, s = box([a]), t = box([b]); if (s[0] > t[2] + e || t[0] > s[2] + e || s[1] > t[3] + e || t[1] > s[3] + e) return false; return ATLaser.merge([a.outer, b.outer], 0.03).length === 1; };
  by.forEach((bs, g) => {
    // Neighbours, then parts: pieces of one plate that touch.
    const near = bs.map(() => []); bs.forEach((a, i) => { for (let j = i + 1; j < bs.length; j++) if (sort(a) === sort(bs[j]) && touch(a, bs[j])) { near[i].push(j); near[j].push(i); } });
    const lev = bs.map(b => Math.floor((b.z0 - base) / p.stepM + 1e-9)), id = bs.map(() => -1), parts = [];
    bs.forEach((_, i) => { if (id[i] >= 0) return; const l = [i], n = parts.length; id[i] = n; for (let k = 0; k < l.length; k++) near[l[k]].forEach(j => { if (id[j] < 0 && lev[j] === lev[i]) { id[j] = n; l.push(j); } }); parts.push({ l, lev: lev[i] }); });
    // The shortest part joins the neighbour nearest in height until none is short. (Not on an aqueduct: its
    // top is level, so the feet have to follow the slope.)
    for (let left = parts.length; left > 0; left--) {
      let k = -1, d = SHORT; parts.forEach((q, i) => { if (!q.l || q.done || bs[q.l[0]].bay) return; const w = long(q.l.map(n => bs[n])); if (w < d) { d = w; k = i; } }); if (k < 0) break;
      const q = parts[k], ns = [...new Set(q.l.flatMap(i => near[i].map(j => id[j])))].filter(n => n !== k); if (!ns.length) { q.done = true; continue; }
      const to = ns.reduce((a, n) => (Math.abs(parts[n].lev - q.lev) < Math.abs(parts[a].lev - q.lev) ? n : a)); q.l.forEach(i => { id[i] = to; }); parts[to].l.push(...q.l); q.l = null;
    }
    // A part that is too long, or closes a ring, is cut across its longer side.
    const add = l => {
      const R = ATLaser.merge(l.map(b => b.outer), 0.05), a = l.reduce((s, b) => s + A(b), 0) || 1, mean = f => l.reduce((s, b) => s + f(b) * A(b), 0) / a, ring = R.length > 1 || R.some(r => r.holes.some(h => Math.abs(ATTerrain.signedArea(h)) > 4));
      if (l.length > 1 && (ring || long(l) > PART)) { const b = box(l), k = b[2] - b[0] > b[3] - b[1] ? 0 : 1, mid = q => (Math.min(...q.outer.map(v => v[k])) + Math.max(...q.outer.map(v => v[k]))) / 2, s = l.slice().sort((x, y) => mid(x) - mid(y)), h = s.length >> 1; add(s.slice(0, h)); add(s.slice(h)); return; }
      const z0 = mean(b => b.z0), z1 = mean(b => b.z1), m = l[0]; R.forEach(r => list.push({ outer: r.outer, holes: [], z0, z1, height: z1 - z0, wall: true, tags: m.tags, landmark: m.landmark, est: m.est, known: m.known, grp: m.grp, ...(R.length === 1 && l.every(b => b.bay) ? { bays: l } : {}), ...(l.length === 1 && m.way ? { way: m.way, zm: m.zm } : {}) }));
    };
    parts.forEach(q => { if (q.l) add(q.l.map(i => bs[i])); });
  });
  M.wallBlocks = { key, list }; return list;
}
// Rectangles with the names of the landmarks where they stand, on the model in millimetres, for the files.
function landmarksIn(blocks) { const by = new Map(); blocks.forEach(x => { if (!x.kind) return; const g = x.b.grp || x.b; (by.get(g) || by.set(g, []).get(g)).push(x); }); return [...by.values()]; }
const frameOf = (xs, pad) => { const r = xs.flatMap(x => x.ring), X = r.map(q => q[0]), Y = r.map(q => q[1]); return [Math.min(...X) - pad, Math.min(...Y) - pad, Math.max(...X) + pad, Math.max(...Y) + pad]; };
function placeNotes(blocks, p) {
  const at = onPlate(p); return landmarksIn(blocks).map(xs => { const f = frameOf(xs, 2 / p.mm), [x, y] = at([f[0], f[1]]), [x1, y1] = at([f[2], f[3]]); return { x, y, w: Math.max(12, x1 - x), h: y1 - y + 5, text: landmarkName(xs[0]) }; });
}
// The names in the view: each at the top of its landmark.
function nameMarks(blocks, top, high) {
  // Every name stands once, also "Castle walls" for the many stretches of a wall: at the largest landmark that carries it.
  const names = M.laserNames = [], by = new Map(), size = xs => xs.reduce((a, x) => a + x.areaMm, 0);
  landmarksIn(blocks).forEach(xs => { const n = landmarkName(xs[0]), was = by.get(n); if (!was || size(xs) > size(was)) by.set(n, xs); });
  by.forEach((xs, text) => {
    const n = namesOf((xs[0].b.grp || {}).main || xs[0].b), it = n.local && text.endsWith(n.local) ? n.local.length : 0;
    const big = xs.reduce((a, x) => (x.areaMm > a.areaMm ? x : a)); names.push({ name: text, it, tier: text === KIND[xs[0].kind] ? 3 : 2, at: [big.c[0], big.c[1], top(big) + high(big)], box: [...frameOf(xs, 0), Math.min(...xs.map(top)), Math.max(...xs.map(x => top(x) + high(x)))] });
  });
}
// The pieces of the laser-cut buildings (blocks), each footprint as many times as it has layers. Every piece carries
// its number engraved inside its outline (the first one also the count, ×6, or a wood block its height in mm), so no
// room is kept beside it. The number goes on the face that ends up underneath: the outline is cut mirrored, and the
// piece turned over before gluing has the true footprint and a number that reads the right way from below. A footprint
// with no room for a number at least 0.7 mm tall carries none; the preview shows where it goes.
const NUM_MIN = 0.7;
// The number of a building on a plan that is not cut: larger than on its piece where there is room, and never left out.
const planNumber = (x, ring, yards, least = NUM_MIN, most = 3) => { if (x.mute) return []; const t = String(x.no), rp = ATLaser.roomPoint(ring, yards); return ATLaser.strokeText(t, rp.at[0], rp.at[1], Math.max(least, ATLaser.fitH(t, rp.d, most))).map(pts => ({ pts, closed: false })); };
// The pieces of an aqueduct that stands, or of a gate in sheets with its way open. What differs gets a number after a dot: the
// runs of an aqueduct along its line, the sheets of a gate from the bottom up.
function openPieces(x, p, turn, rot) {
  const parts = x.runs ? x.runs.map(r => ({ n: r.n, rings: [[r.ring.map(([a, b]) => [-a, b]).reverse()]] })) : x.slices.map(s => ({ n: s.n, rings: s.rg.map(g => [g.outer, ...g.holes].map(r => r.map(([a, b]) => [a * p.mm, b * p.mm]))) }));
  const angle = !x.runs && turn ? -ATLaser.rectAngle(x.ring) : 0, lay = x.runs ? r => r : r => rot(r, angle).map(([a, b]) => [-a, b]).reverse();
  return parts.flatMap((s, k) => s.rings.flatMap(R => {
    const [r, ...holes] = R.map(lay), room = ATLaser.roomPoint(r, holes), no = parts.length > 1 ? `${x.no}.${k + 1}` : String(x.no), num = t => { const h = ATLaser.fitH(t, room.d); return h >= NUM_MIN ? { text: t, at: room.at, h } : null; };
    const rest = num(no) || num(String(x.no)), first = (s.n > 1 && num(`${no} ×${s.n}`)) || rest;
    return Array.from({ length: s.n }, (_, i) => { const t = i ? rest : first; return { outer: r, holes, score: [], lines: [], cut: [], nums: t ? [t] : [], label: String(x.no) }; });
  }));
}
function* blockPieces(p, cutBl, wood) {   // with a rest after every building
  const pieces = [], marks = new Map(), turn = $('lBTurn').checked, rot = (r, a) => { const c = Math.cos(a), s = Math.sin(a); return r.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
  for (const x of cutBl) {
    yield; if (!wood && (x.runs || x.slices)) { openPieces(x, p, turn, rot).forEach(pc => { if (x.kind) { pc.kind = x.kind; const g = x.b.grp || x.b; (marks.get(g) || marks.set(g, { name: landmarkName(x), l: [] }).get(g)).l.push(pc); } else pieces.push(pc); }); continue; }
    let r0 = x.ring.map(([a, b]) => [a * p.mm, b * p.mm]); if (ATTerrain.signedArea(r0) < 0) r0 = r0.slice().reverse();
    // Laid straight, a block lies on its minimum-area rectangle (its sides along the sheet's edges); it is only turned flat.
    const angle = turn ? -ATLaser.rectAngle(r0) : 0, lay = q => rot(q, angle).map(([a, b]) => [-a, b]).reverse(), r = lay(r0), holes = x.holes.map(h => lay(h.map(([a, b]) => [a * p.mm, b * p.mm]))), n = wood ? 1 : x.layers;
    const room = ATLaser.roomPoint(r, holes), num = t => { const h = ATLaser.fitH(t, room.d); return h >= NUM_MIN ? { text: t, at: room.at, h } : null; };
    const first = num(wood ? `${x.no}: ${x.cutMm.toFixed(1)}` : n > 1 ? `${x.no} ×${n}` : String(x.no)) || num(String(x.no)), rest = num(String(x.no));
    for (let i = 0; i < n; i++) { const t = i ? rest : first, pc = { outer: r, holes, score: [], lines: [], cut: [], nums: t ? [t] : [], label: String(x.no) };
      if (x.kind) { pc.kind = x.kind; const g = x.b.grp || x.b; (marks.get(g) || marks.set(g, { name: landmarkName(x), l: [] }).get(g)).l.push(pc); } else pieces.push(pc); }
  }
  const [W, H] = p.make !== 'wood' && p.bt === p.t ? [p.W, p.H] : p.bSheet; marks.forEach(m => pieces.push(...ATLaser.cluster(m.l, m.name, W, H, GAP_MM)));
  return pieces;
}
// Packing onto sheets is the slow part and the exploded preview does not need it: it runs when the sheets are read, or
// bit by bit with its progress before a download (ready).
const atOnce = it => { let s; while (!(s = it.next()).done); return s.value; };
async function inSlices(it, onP) { let s, t = performance.now(); while (!(s = it.next()).done) if (performance.now() - t > 40) { if (onP) onP(0); await new Promise(r => setTimeout(r)); t = performance.now(); } return s.value; }
function packLater(pieces, W, H, gap, opts) {   // pieces: a generator, which gives the pieces and rests between them
  let v = null; const open = ATLaser.ungroup;   // the landmarks were packed as groups
  return { get: () => v || (v = open(ATExport.pack(atOnce(pieces()), W, H, gap, opts))), ready: async onP => v || (v = open(await ATExport.packAsync(await inSlices(pieces(), onP), W, H, gap, opts, onP))) };
}
// The building sheets: laser-cut layers (each footprint as many times as its height takes sheets, its number on every
// piece and the count on the first), or wood blocks (each footprint once, its height in mm engraved). → a group.
export function blockSheets() {
  const p = laserParams(), bl = laserBlocks(), cutBl = bl.filter(x => !x.print), wood = p.make === 'wood';
  if (p.make === 'off' || p.make === 'print') throw Object.assign(new Error('none'), { why: p.make === 'off' ? 'The buildings are set to Not made.' : 'The buildings are 3D printed: download the .stl.' });
  if (!cutBl.length) throw Object.assign(new Error('none'), { why: bl.length ? 'All the buildings are picked for 3D printing.' : 'There are no buildings big enough at this scale.' });
  const nest = $('lNest').checked;
  // The preview: every footprint once, in place, with its number; the printed ones too (they need their place).
  let pv = null; const view = function* () {
    if (pv) return pv;
    const mmPt = onPlate(p), [SW, SH] = sizeMm(p), lines = [{ pts: outline(p), closed: true }];
    for (const x of bl) { yield; const ring = x.ring.map(mmPt); const yd = x.holes.map(r => r.map(mmPt)); [ring, ...yd].forEach(r => lines.push({ pts: r, closed: true })); lines.push(...planNumber(x, ring, yd)); }
    return (pv = { lines, notes: placeNotes(bl, p), w: SW, h: SH, title: [`${name} · 1:${p.scale} · ${wood ? 'building footprints' : 'buildings'} in place`, 'preview, do not cut'] });
  };
  const name = M.site.name || 'Site', [W, H] = p.bSheet, what = wood ? 'wood blocks, heights in mm' : `buildings, ${p.bt} mm`;
  const pk = packLater(() => blockPieces(p, cutBl, wood), W, H, GAP_MM, { mode: nest ? 'rect' : null });
  return { id: 'buildings', t: wood ? 0 : p.bt, get sheets() { return pk.get(); }, ready: async onP => { await inSlices(view(), onP); return pk.ready(onP); }, W, H, blocks: bl, get preview() { return atOnce(view()); }, title: `${name} · 1:${p.scale} · ${what}` };
}
export function blockCsv() {
  const p = laserParams(), q = v => `"${String(v).replace(/"/g, '""').replace(/^(?=[=+\-@\t\r])/, "'")}"`;   // a name that starts like a formula gets an apostrophe, so that a spreadsheet does not run it
  return 'number,name,height_m,height_mm_at_1_' + p.scale + ',made_as,stands_on_plate,height_to_cut_mm,sheets_of_' + p.bt + 'mm,base_m_above_sea,height_source,landmark\r\n' +
    laserBlocks().filter(x => !x.mute).map(x => [x.no, q(x.name), x.h.toFixed(1), x.hMm.toFixed(1), x.print ? '3d print' : p.make === 'wood' ? 'wood' : p.make === 'off' ? '' : x.runs ? 'laser sheets standing upright' : x.slices ? 'laser layers with an opening' : 'laser layers', x.plate, x.cutMm.toFixed(1), x.print || p.make !== 'layers' && p.make !== 'mixed' ? '' : x.runs ? Math.max(...x.runs.map(r => r.n)) : x.layers, x.z0.toFixed(1), x.b.edited ? 'edited' : x.b.known ? 'osm' : x.b.est || 'default', x.kind ? KIND[x.kind].toLowerCase() : ''].join(',')).join('\r\n') + '\r\n';
}
// The buildings to 3D print as they are made, in sets of blocks: the parts of one building that touch are one piece, and a
// castle wall is one, or a few (wallParts). → [{ xs, R }], R: the outline of the foot, regions in metres.
function printSets(bl) {
  const by = new Map(), out = [], size = g => Math.abs(ATTerrain.signedArea(g.outer));
  bl.forEach(x => { if (!x.print) return; const g = x.b.grp || x.b, k = x.part === undefined ? 0 : x.part, m = by.get(g) || by.set(g, new Map()).get(g); (m.get(k) || m.set(k, []).get(k)).push(x); });
  by.forEach(m => m.forEach(xs => {
    if (xs.length === 1) { out.push({ xs, R: [{ outer: xs[0].ring, holes: xs[0].holes }] }); return; }
    if (xs[0].b.wall) { out.push({ xs, R: ATLaser.merge(xs.map(x => x.b.outer), 0.15).sort((a, b) => size(b) - size(a)) }); return; }
    // A courtyard stays open where no other part of the building stands in it.
    let R = ATLaser.merge(xs.map(x => x.ring), 0.05); xs.forEach(x => x.holes.forEach(h => { R = ATLaser.without(R, ATLaser.without([{ outer: h.slice().reverse(), holes: [] }], ATLaser.asRegions(ATLaser.outlines(xs.filter(o => o !== x).map(o => o.ring))))); }));
    const of = R.map(() => []); xs.forEach(x => of[Math.max(0, R.findIndex(r => ATTerrain.inside(x.c, r.outer) && !r.holes.some(h => ATTerrain.inside(x.c, h))))].push(x));
    of.forEach((l, k) => { if (l.length) out.push({ xs: l, R: [R[k]] }); });
  }));
  return out;
}
// The same as closed solids in millimetres at the laser scale, each with a flat foot on 0: { xs, outer, holes, tris }, where
// they stand on the model (xs: the blocks whose numbers it carries). A building has its own shape, with its roof, domes and
// towers, as in the other 3D print, or that of a ready-made model, once shapesReady() has worked it out; else plain blocks stand
// for it. A castle wall has its towers and teeth.
const SHAPES = new WeakMap();   // the first block of a printed building → { like, tris, gone, plain }, kept while like is the same
function shapeOf(xs, l, p) {   // what the shape of a building is made of, and the shape when it is there
  const x0 = xs.reduce((a, x) => (x.cutMm > a.cutMm ? x : a)), d = (x, b) => Math.hypot(x.c[0] - b.outer[0][0], x.c[1] - b.outer[0][1]), of = b => l.find(x => x.b === b) || l.find(x => ATTerrain.inside(b.outer[0], x.ring)) || l.reduce((a, x) => (d(x, b) < d(a, b) ? x : a));
  const own = (x0.b.grp ? x0.b.grp.pieces : [x0.b]).filter(b => !b.bridge && xs.includes(of(b))), like = [p.mm, x0.cutMm, ...own.flatMap(b => [b, b.lod2, b.z0, b.z1, b.outer])], had = SHAPES.get(x0.b), same = had && had.like.length === like.length && had.like.every((v, k) => v === like[k]);
  return { key: x0.b, like, made: same ? had : null, plain: own.length < 2 && !own.some(b => b.lod2), args: () => ({ bs: own.map(b => { const x = xs.find(q => q.b === b); return { ...b, grp: null, ...(x && !b.lod2 ? { outer: x.ring, holes: x.holes } : {}) }; }), z1: x0.b.z1, cut: x0.cutMm }) };
}
const shapesOf = (p, bl) => { const sets = printSets(bl), all = new Map(); sets.forEach(({ xs }) => { const g = xs[0].b.grp; if (g) all.set(g, [...(all.get(g) || []), ...xs]); }); return { sets, all, of: xs => shapeOf(xs, xs[0].b.grp ? all.get(xs[0].b.grp) : xs, p) }; };
// Works the shapes of the printed buildings out beside the page; printBeds() needs them. tell(share done)
export async function shapesReady(tell = () => {}) {
  const p = laserParams(), { sets, of } = shapesOf(p, laserBlocks().filter(x => x.print)), l = sets.filter(({ xs }) => !(xs[0].b.wall && xs[0].b.grp)).map(({ xs }) => of(xs)).filter(s => !s.plain), todo = l.filter(s => !s.made);
  if (todo.length) { const r = await outside('printed', [todo.map(s => s.args()), p.mm], tell, JOBS.printed).done; if (r) todo.forEach((s, k) => { s.made = { like: s.like, ...r[k] }; SHAPES.set(s.key, s.made); }); }
  const none = l.filter(s => !s.made || s.made.plain).length, gone = l.filter(s => s.made && s.made.gone).length, out = [];
  if (none) out.push(none === 1 ? 'One building could not be made solid with its own shape, so a plain block stands for it.' : `${none} buildings could not be made solid with their own shapes, so plain blocks stand for them.`);
  if (gone) out.push(gone === 1 ? 'In one ready-made 3D model some very small loose parts cannot be printed and are left out.' : `In ${gone} ready-made 3D models some very small loose parts cannot be printed and are left out.`);
  if (out.length) msg('Look at the buildings to 3D print before you print them.', out.join(' '), { warn: 1, id: 'shapes', ms: 20000 });
}
function printPieces(p, bl) {
  const shaped = xs => { const s = of(xs), a = s.made && s.made.tris; if (!a) return null; const T = []; for (let i = 0; i < a.length; i += 9) T.push([[a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]], [a[i + 6], a[i + 7], a[i + 8]]]); return T; };
  const mmPt = onPlate(p), out = [], mm = t => t.map(q => [...mmPt(q), q[2]]), block = (r, z0, z1) => [...ATModel.walls(r, z0, z1), ...ATModel.cap(r, z1, true), ...ATModel.cap(r, z0, false)];
  const solid = l => l.flatMap(x => { try { return block([x.ring, ...x.holes], 0, x.cutMm); } catch (e) { return []; } });
  const put = (xs, tris, R) => { if (tris.length) out.push({ xs: xs.filter(x => !x.mute), outer: R.outer.map(mmPt), holes: R.holes.map(h => h.map(mmPt)), tris: tris.map(mm) }); };
  const { sets, all, of } = shapesOf(p, bl);
  sets.forEach(({ xs, R }) => {
    const g = xs[0].b.grp; if (!xs[0].b.wall || !g) { put(xs, shaped(xs) || solid(xs), R[0]); return; }
    const l = all.get(g), near = b => l.find(x => x.b === b) || l.find(x => x.b.z0 === b.z0 && x.b.z1 - b.z0 === b.lift && ATTerrain.inside(b.outer[0], x.b.outer)) || l.reduce((a, x) => (Math.hypot(x.c[0] - b.outer[0][0], x.c[1] - b.outer[0][1]) < Math.hypot(a.c[0] - b.outer[0][0], a.c[1] - b.outer[0][1]) ? x : a));
    const hosts = new Map((g.pieces || []).map(b => [b, near(b)]).filter(([, x]) => xs.includes(x))), hi = b => hosts.get(b).cutMm + (b.merlon ? (b.z1 - b.z0 - b.lift) * p.mm : 0);
    const s = wallShell([...hosts.keys()], () => 0, hi); if (s) { put(xs, s, R[0]); return; }
    const tris = solid(xs); hosts.forEach((x, b) => { if (b.merlon) try { tris.push(...block([b.outer], x.cutMm, hi(b))); } catch (e) {} });
    put(xs, tris, R[0]);
  });
  return out;
}
// The same side by side on the bed of the printer, as an .stl for every bed, and a plan of the beds with the numbers of the
// buildings (preview, for the writers of ATLaser): off their places on the model, only the number says which is which.
export const printsModels = () => laserBlocks().some(x => x.print && x.b.model);
export function printBeds() {
  const p = laserParams(), bl = laserBlocks().filter(x => x.print);
  if (!bl.length) throw Object.assign(new Error('none'), { why: p.make === 'mixed' ? 'No building is picked for 3D printing yet: press Choose the buildings, then click them.' : 'There are no buildings big enough at this scale.' });
  const beds = ATLaser.beds(printPieces(p, bl)), n = beds.length, lines = [], GAP = 20, mmPt = onPlate(p); let x0 = 0;
  const files = beds.map((b, k) => {
    const lay = it => { const c = Math.cos(it.a), s = Math.sin(it.a); return ([x, y, ...z]) => [x * c - y * s + it.dx, x * s + y * c + it.dy, ...z]; }, on = r => r.map(([x, y]) => [x + x0, y]);
    lines.push({ pts: on([[0, 0], [b.W, 0], [b.W, b.H], [0, b.H]]), closed: true });
    if (n > 1) ATLaser.strokeText(`${k + 1} / ${n}`, x0, -8, 5, 'left').forEach(pts => lines.push({ pts, closed: false }));
    b.items.forEach(it => { const at = lay(it), o = on(it.p.outer.map(at)), h = it.p.holes.map(r => on(r.map(at))); [o, ...h].forEach(pts => lines.push({ pts, closed: true })); const l = it.p.xs, own = r => on(r.map(q => at(mmPt(q)))); lines.push(...(l.length === 1 ? planNumber(l[0], o, h, 2, 5) : l.flatMap(x => planNumber(x, own(x.ring), x.holes.map(own), 1.5, 5)))); });
    x0 += b.W + GAP;
    return { name: `${base()}-buildings-to-print-1to${p.scale}${n > 1 ? `-${k + 1}of${n}` : ''}.stl`, data: ATModel.stl({ parts: partEdges(b.items.map(it => it.p.tris.map(t => t.map(lay(it))))).bodies.map(tris => ({ tris })), head: `a_tools buildings to print, mm at 1:${p.scale}, Z up, ${b.items.length} pieces` }) };
  });
  return { beds, files, preview: { lines, w: x0 - GAP, h: Math.max(...beds.map(b => b.H)), title: [`${M.site.name || 'Site'} · 1:${p.scale} · buildings to 3D print`, 'where each one lies in the .stl, do not cut'] } };
}
const planFile = async (v, ext) => { const p = laserParams(), o = { title: v.title[0], preview: v }, data = ext === 'svg' ? ATLaser.svg([], v.w, v.h, o.title, o) : ext === 'pdf' ? new Uint8Array(await (await ATLaser.pdf([], v.w, v.h, o)).arrayBuffer()) : ATLaser[ext]([], v.w, v.h, o); return { name: `${base()}-buildings-to-print-plan-1to${p.scale}.${ext}`, data }; };
// The laser files: one per material (ground plates, base plate, buildings).
// onProgress(share done, 0 to 1) follows the fitting of the pieces on the sheets, the slow part.
export async function laserFiles(ext, onProgress = null) {
  if (tooMany(laserParams())) throw Object.assign(new Error('plates'), { why: 'The plates are not worked out yet. Choose “Work them out” above the download button first.' });
  if (laserOn() && !isMade() && !(await workOut())) throw Object.assign(new Error('stopped'), { why: 'The plates were not finished. Download again when they show in the view.' });
  const m = made(), { L, p, groups } = m;
  m.tell = onProgress; await fitSheets(m);
  if (onProgress) { onProgress(1); await new Promise(r => setTimeout(r, 0)); }
  const files = [], text = $('lNumText').value === 'text';
  for (const g of groups) {
    const nm = `${base()}-${g.id}${g.t ? '-' + g.t + 'mm' : ''}-1to${p.scale}.${ext}`, o = { title: g.title, preview: g.preview, text };
    files.push({ name: nm, data: ext === 'svg' ? ATLaser.svg(g.sheets, g.W, g.H, g.title, o) : ext === 'dxf' ? ATLaser.dxf(g.sheets, g.W, g.H, o) : ext === 'lbrn2' ? ATLaser.lbrn2(g.sheets, g.W, g.H, o) : new Uint8Array(await (await ATLaser.pdf(g.sheets, g.W, g.H, o)).arrayBuffer()) });
  }
  if (L.note) say(L.note, { ic: 'info' });
  if (ext === 'dxf' && L.blocks.some(x => x.kind)) msg('Switch off one layer before you cut.', `${ATLaser.NOTES_LAYER} is white. It only names the landmarks.`, { ic: 'info', id: 'notes', ms: 12000 });
  return files;
}
const laserExt = () => (document.querySelector('[data-fmt="laser"] .on') || { textContent: '.dxf' }).textContent;
// Thin buildings, and thin walls and towers, are left out or put back; Undo takes the step back.
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-thin]'); if (!b) return; const id = b.dataset.thin, on = !$(id).checked; if ($('dlg').open) $('dlg').close();
  put(id, on); step(() => { clearMsg('thin'); put(id, !on); }, () => put(id, on)); clearMsg('thin'); if (on) msg(id === 'lThinW' ? 'The thin walls and towers are left out.' : 'The thin buildings are left out.', 'Plates, pieces and the list are made without them.', { ms: 9000, id: 'thin', links: [['Undo', () => put(id, false)]] });
});
// What the download holds, in words, and the files themselves: with buildings also their list, and the ones to 3D print.
export function packList() {
  if (!M) return [];
  const p = laserParams(), bl = p.make === 'off' ? [] : rawBlocks(p), ext = laserExt(), cut = bl.some(x => !x.print), merged = (p.make === 'layers' || p.make === 'mixed') && p.bt === p.t;
  return [`ground plates${merged && cut ? ' and buildings' : ''} ${ext}`, p.base && `bottom plate ${ext}`, cut && !merged && `${p.make === 'wood' ? 'wood blocks' : 'buildings'} ${ext}`, bl.some(x => x.print) && 'buildings to 3D print .stl', bl.some(x => x.print) && `plan of the printed buildings with their numbers ${ext}`, bl.length && 'list of the buildings .csv'].filter(Boolean);
}
export async function laserPack(ext, onProgress) {
  const F = await laserFiles(ext, onProgress), p = laserParams(), bl = p.make === 'off' ? [] : rawBlocks(p), nm = `${base()}-buildings`, enc = new TextEncoder();
  if (bl.some(x => x.print)) {
    await shapesReady(); const v = printBeds(), big = v.beds.filter(b => b.over).length, n = v.beds.length; F.push(...v.files.map(f => ({ name: f.name, data: new Uint8Array(f.data) })), await planFile(v.preview, ext));
    if (big) msg(big === 1 ? 'One building is too large for most 3D printers.' : `${big} buildings are too large for most 3D printers.`, 'Most printers hold 256 mm. Choose a smaller scale, or cut it in the program of your printer.', { warn: 1, id: 'beds', ms: 12000 });
    else if (n > 1) msg(`The buildings to 3D print need ${n} prints.`, `Each .stl fills one print bed of ${v.beds[0].W} × ${v.beds[0].H} mm.`, { ic: 'info', id: 'beds', ms: 12000 });
  }
  if (bl.length) F.push({ name: `${nm}-1to${p.scale}.csv`, data: enc.encode(blockCsv()) });
  return F;
}
export const LASER_TYPE = { svg: 'image/svg+xml', dxf: 'application/dxf', lbrn2: 'application/xml', pdf: 'application/pdf' };

// ---------- Buildings to 3D print, picked in the view ----------
// PRINT: building ids (gid), and for a castle wall, whose parts have none, one id made from its place. While picking, a
// click on a building or on any part of a wall puts all of it in or takes it out (outlined in blue).
function idsOf(b) {
  const g = b.grp; if (!g) return b.gid ? [b.gid] : [];
  if (!g.ids) { if (g.main.wall) { const q = ATUtm.local(M.site).ll(...g.main.outer[0]); g.ids = [`wall${q.lat.toFixed(5)}_${q.lng.toFixed(5)}`]; } else g.ids = g.pieces.map(q => q.gid).filter(Boolean); }
  return g.ids;
}
const printed = b => PRINT.size > 0 && idsOf(b).some(id => PRINT.has(id));
export function pickOutline() {
  disposeGroup(pickLayer);
  if (!M || !picking || !PRINT.size) return;
  const P = [], vx = VX();
  M.buildings.forEach(b => { if (printed(b)) try { buildingTris(b, vx).forEach(t => t.forEach(q => P.push(q[0], q[1], q[2]))); } catch (e) {} });
  if (!P.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const ln = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: '#2f78c4', depthTest: false, transparent: true })); g.dispose();
  ln.renderOrder = 10; pickLayer.add(ln);
}
function pickCount() {
  const n = M ? new Set(M.buildings.filter(printed).map(b => idsOf(b).join())).size : 0;   // a building that the edge cuts in two is one
  $('lPickN').textContent = n ? `${n} to print` : 'none picked'; $('lPickClear').disabled = !n;
}
export function pickMode(on, back = false) {   // back: the person is done, so the plates show again
  const was = picking; setPicking(!!on && !!M); $('lPick').textContent = picking ? 'Done' : 'Choose the buildings'; $('lPick').classList.toggle('on', picking);
  if (picking) msg(phone() ? 'Tap the buildings you want to 3D print.' : 'Click the buildings you want to 3D print.', 'Choose one again to leave it out.', { ic: 'info', id: 'pick' }); else clearMsg('pick');
  if (picking) { select(null); if ($('lExplode').checked) { $('lExplode').checked = false; explode(); } }
  else if (was && back && M && laserOn()) { $('lExplode').checked = true; explode(); }
  if (was !== picking) { pickOutline(); requestRender(); }
}
export function togglePrint(b) {   // the whole group of the piece clicked
  if (!b || b.bridge) return;
  const ids = idsOf(b), on = !printed(b);
  ids.forEach(id => { if (on) PRINT.add(id); else PRINT.delete(id); });
  pickOutline(); pickCount(); laserInfo(); requestRender();
}
$('lPick').addEventListener('click', () => pickMode(!picking, true));
$('lPickClear').addEventListener('click', () => { PRINT.clear(); pickOutline(); pickCount(); laserInfo(); requestRender(); });
