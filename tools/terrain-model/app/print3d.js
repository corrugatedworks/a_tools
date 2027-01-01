// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the 3D print. The list of parts is in ../app.js.
import './export.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M } from './site.js';
import { spans } from './area.js';
import { ABOUT, busyWhile, msg, result } from './frame.js';
import { beside } from './beside.js';
import { JOBS } from './jobs.js';
import { disposeGroup, edgeLook, finish, heavy, parts, requestRender, VX, world } from './view.js';
import * as S from './solids.js';
import { joinReady } from './joined.js';
import { shortCredit } from './ready.js';
import { fontAgain, frameLayout, pfontFail, pfontWait, PFONT, printFont, treePlan, use } from './solids.js';
export { printBodies, printFont, thinTrees } from './solids.js';
export { joinReady } from './joined.js';
import { explode } from './laser.js';

// ---------- 3D print ----------
// Print settings from the Export page: the scale (or the longest side to fit, "fit:200"), its own heights (xVx), one
// material (.stl) or several (.3mf), the base, the frame (your text, the
// scale and north arrow each optional, letters raised or cut in), the water lowered 1 mm, grooves in the water, and the
// trees (the Trees setting of the 3D files).
const printVx = () => +$('xVx').value || 1, oneColour = () => { const b = document.querySelector('[data-fmt="print"] .on'); return !!b && b.dataset.v === 'stl'; };
export function printOpts() {
  const v = $('xStl').value, fit = /^fit:/.test(v) ? +v.slice(4) : 0;
  return { scale: fit ? Math.max(...spans(M.half)) * 1000 / fit : Math.max(10, +v || 5000), fit, vx: printVx(), base: +$('xBase').value || 3, frame: $('xFrame').checked, water: $('xWaterIn').checked, hatch: $('xHatch').checked, trees: $('xTree').value !== 'off',
    frameText: $('xFrameText').value.trim().slice(0, 100), frameScale: $('xFrameScale').checked, frameNorth: $('xFrameNorth').checked, letters: $('xLetters').value };
}
export const printName = o => o.fit ? `${o.fit}mm` : `1to${Math.round(o.scale)}`;
// The solids and the files made here, in the page.
const withVx = o => (o.vx ? o : { ...o, vx: printVx() });
export const printParts = (scale, o = printOpts()) => { use(M); return S.printParts(scale, withVx(o)); };
export const printStl = (scale, o = printOpts()) => { M.shortCredit = shortCredit(); use(M); return S.printStl(scale, withVx(o)); };
export const print3mf = (scale, o = printOpts()) => { use(M); return S.print3mf(scale, withVx(o)); };
// The same beside the page: kind 'stl' or '3mf' (a file), or 'view' (the preview). → { done, stop }
export const printBeside = (kind, o) => beside('print', [kind, o, { T: M.T, half: M.half, area: M.area, site: M.site, lay: M.lay, sea: M.sea, trees: M.trees, buildings: M.buildings, groups: M.groups, credit: M.credit, shortCredit: shortCredit() }], () => {}, JOBS.print);
// The size of the print and what to look out for, by the download button (without building the meshes).
export function printNote() {
  const el = $('printNote'); if (!el) return;
  $('xFrameOpts').hidden = !$('xFrame').checked;
  if ($('xFrame').checked && !PFONT && !pfontWait && !pfontFail) printFont().then(printNote, () => printNote());
  if (!M) { el.textContent = ''; return; }
  use(M); const o = printOpts(), mm = 1000 / o.scale, [W, D] = spans(M.half).map(v => v * mm), FL = frameLayout(W, o), top = Math.max((M.T.max - M.T.min) * o.vx, M.buildings.reduce((a, b) => Math.max(a, (b.z0 - M.T.min) * o.vx + b.z1 - b.z0), 0)) * mm + 0.6 + o.base;
  const plan = treePlan(M, mm), small = o.trees ? M.trees.length - plan.fits.length : 0;
  const X = W + (o.frame ? 2 * FL.fw : 0), Y = D + (o.frame ? FL.ft + FL.fs : 0), n = v => v.toLocaleString('en-US'), warn = [];
  if (Math.max(X, Y) > 256) warn.push('Most printers hold 256 mm. Choose a smaller scale.'); else if (top > 256) warn.push('It is taller than most printers can print.');
  if (o.trees && plan.few) warn.push(fewTrees(plan));
  if (o.frame && FL.cut) warn.push('Your text on the frame is too long.');
  document.querySelector('[data-for="xStl"][type=number]').placeholder = o.fit ? Math.round(o.scale) : '';
  result('printNote', { nums: [[`${Math.round(X)} × ${Math.round(Y)} × ${Math.round(top)} mm`, 'size'], ['1:' + Math.round(o.scale), 'scale']], warn });
  SMALL = plan.few ? 0 : small;
  const fn = $('frameNote');
  if (fn) fn.textContent = !o.frame ? '' : !PFONT ? (pfontWait ? 'The letters of the frame are loading.' : 'The letters could not be loaded, so the frame has no text. Switch the frame off and on again to retry.')
    : FL.cut ? `Your text is too long for the frame. About ${FL.fits} characters fit on it, and the rest is left out.`
    : `At this size about ${FL.fits} characters fit on two lines${o.frameText ? `; your text has ${o.frameText.length}` : ''}.`;
}
// Too few trees to print any (treePlan): how many could have been printed, of how many, and whether woods stand in their place.
const fewTrees = ({ wide: k, all: n, woods }) => `${k ? `Only ${k.toLocaleString('en-US')} of ${n.toLocaleString('en-US')} trees ${k === 1 ? 'is' : 'are'} big enough to print at this scale` : 'The trees are too small to print at this scale'}${woods ? ', so the woods are raised instead' : k ? ', so no tree is printed' : ''}.`;
let SMALL = 0;   // trees too small for the scale, when others are printed
const ONE = [214, 210, 202];   // the print in one material
ABOUT.print = () => [$('printPrevNote').textContent, SMALL ? `${SMALL.toLocaleString('en-US')} trees are left out, because they are too small to print at this scale.` : '',
  'The model is a closed solid in millimetres and opens in the program of your printer.', 'Each building is one closed solid with its domes, towers and minarets, and it reaches a little into the ground.', 'Parts thinner than 0.8 mm, such as minarets, are made thicker, so that they can be printed.', 'Roads are shallow grooves. Roads narrower than 0.4 mm are left out.', 'With several materials, water, green areas, woods, trees and the frame are separate parts, so that each can have its own colour.'];
// Print preview: in the 3D view in place of the model, in the colours of the .3mf, or in one colour for one material.
export function modelShow() { return { ground: true, base: true, buildings: $('sBuild').checked, trees: $('sTrees').checked, labels: $('sLabels').checked, sea: true, paths: $('sPaths').checked, frame: $('sGrid').checked, lines: edgeLook() }; }
export function dropPrintPreview() { if (parts.print) { world.remove(parts.print); disposeGroup(parts.print); parts.print = null; } }
document.querySelector('[data-fmt="print"]').addEventListener('click', () => setTimeout(() => { if ($('xPreview').checked) printPreview(); }));
let shown = 0;   // the preview asked for last
export async function printPreview() {
  if (!M) return;
  const my = ++shown; if ($('xPreview').checked && $('xFrame').checked && !PFONT) await printFont().catch(() => {});
  const on = $('xPreview').checked, swap = () => { dropPrintPreview(); $('printPrevNote').hidden = !on; Object.entries(modelShow()).forEach(([k, v]) => { if (parts[k]) parts[k].visible = on ? false : v; }); };
  if (on && $('lExplode').checked) { $('lExplode').checked = false; explode(); }
  if (!on) swap();
  else {   // the model stays in the view until the print is there
    // Letters cut into the frame are shown open, so the cut can be seen; the .3mf fills them with the lettering body.
    const o = { ...printOpts(), stl: oneColour() }, m0 = M, cutIn = o.frame && o.letters === 'engraved', gr = new THREE.Group();
    let pp; try { pp = await busyWhile('Preparing the print preview', b => { const j = printBeside('view', o); b.stop(j.stop); return j.done; }); }
    catch (e) { if (my === shown && M === m0) { $('xPreview').checked = false; $('xPreview').dispatchEvent(new Event('change', { bubbles: true })); } if (!e.stopped) msg('The print preview could not be made.', e.why || e.message, { warn: 1 }); return; }
    if (my !== shown || M !== m0 || !$('xPreview').checked) return;
    swap(); const bodies = pp.bodies;
    bodies.forEach(b => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); finish(g);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(`rgb(${(o.stl ? ONE : b.color).join(',')})`), roughness: 1 })); m.castShadow = m.receiveShadow = true; gr.add(m);
    });
    // Millimetres back to the metres of the view: the print's ground meets the model's ground.
    gr.scale.setScalar(1 / pp.mm); gr.position.z = (M.T.min - M.zRef) * VX() - 0.6 / pp.mm;
    parts.print = gr; world.add(gr);
    const f = v => Math.round(v).toLocaleString('en-US'), names = bodies.map(b => b.name.toLowerCase());
    $('printPrevNote').textContent = `This is how the print will look. It is ${f(pp.size[0])} × ${f(pp.size[1])} × ${f(pp.size[2])} mm at 1:${f(pp.scale)}, with ${f(new Set(M.buildings.map(b => b.grp || b)).size)} buildings`
      + `${pp.trees ? ` and ${f(M.trees.length - pp.treesLeft)} trees` : ''}.${o.stl ? '' : ` Its parts are ${names.join(', ')}.`}${pp.few ? ` ${fewTrees(pp.few)}` : pp.treesLeft && o.trees ? ` ${f(pp.treesLeft)} trees are left out because they are too small to print at this scale, stand in water, would reach over the edge of the print, or are more than a print can hold.` : ''}${cutIn && !o.stl && pp.text ? ' The letters look empty here. In the .3mf file a dark part fills them.' : ''}${fitNote(pp.fit)}`;
  }
  requestRender();
}
// What was changed or left out in the buildings of the print (fit, from printBuildings).
function fitNote({ thick, left, apart, anew, gone, plain }) {
  const n = v => v.toLocaleString('en-US'), s = (v, one, many) => (v ? ` ${v === 1 ? one : many.replace('#', n(v))}` : '');
  return s(thick, 'One building has parts that were made thicker, because they are too thin to print at this scale.', '# buildings have parts that were made thicker, because they are too thin to print at this scale.')
    + s(apart, 'One building is still in several pieces.', '# buildings are still in several pieces.') + s(left, 'One building or a part of it is left out, because its outline on the map is broken.', '# buildings or parts of them are left out, because their outlines on the map are broken.')
    + s(anew, 'One ready-made 3D model has open parts. The faces that you see stay where they are, and behind them the parts were made thick enough to print.', '# ready-made 3D models have open parts. The faces that you see stay where they are, and behind them the parts were made thick enough to print.')
    + s(gone, 'In one ready-made 3D model some very small loose parts cannot be printed and are left out.', 'In # ready-made 3D models some very small loose parts cannot be printed and are left out.')
    + s(plain, 'One ready-made 3D model could not be made solid, so the print has a plain block of its mean height in its place.', '# ready-made 3D models could not be made solid, so the print has plain blocks of their mean height in their place.');
}
let prevT = null; const prevLater = () => { if (!$('xPreview').checked) return; clearTimeout(prevT); prevT = setTimeout(() => { if ($('xPreview').checked) printPreview(); }, 150); };
$('xPreview').addEventListener('change', printPreview);
$('xFrame').addEventListener('change', fontAgain);   // turned on again: try the letters once more
const PRINT_IN = ['xStl', 'xVx', 'xBase', 'xFrame', 'xWaterIn', 'xHatch', 'xTree', 'xFrameText', 'xFrameScale', 'xFrameNorth', 'xLetters'];
PRINT_IN.forEach(id => $(id).addEventListener('change', prevLater));
PRINT_IN.forEach(id => $(id).addEventListener('change', printNote));
$('xFrameText').addEventListener('input', printNote);
