// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the surface of the rivers and the sea, or the ground under them. A model has both grounds (shape.js) and M.T is
// the one that shows, so the view, the sections, the drawings, the 3D files, the 3D print and the laser plates all follow
// the one choice (#water). The sea floor is loaded when it is asked for. The list of parts is in ../app.js.
import './laser.js';   // first, so that the parts run in the order of ../app.js
import { $, M } from './site.js';
import { lowHigh } from './area.js';
import { layFloor } from './shape.js';
import { buildScene, camera, controls, dirty, edged, heavy, refit, requestRender, VX } from './view.js';
import { applyEdits } from './inspect.js';
import { placeMine } from './mine.js';
import { placeReady } from './ready.js';
import { marksAgain } from './readyview.js';
import { legend, report } from './report.js';
import { printNote, printPreview } from './print3d.js';
import { explode } from './laser.js';
import { scaleOptions } from './drawing.js';
import { queueHash } from './files.js';
import { busyWhile, msg, onSync, painted, sync } from './frame.js';

export const seaHere = () => !!(M && M.sea && M.sea.includes(1));
export const canChoose = () => !!M && (M.ground.bed.rivers || seaHere());
// The piers and arches of the bridges reach down to the ground that shows. b.dry keeps a bridge as it was shaped, over the
// surface. A point of it hangs from its deck (the fourth number) or stands under the surface: those go down to the bed.
function feet(bed) {
  const S = M.ground.surface.T, B = M.ground.bed.T, seen = new Set([M.buildings, M.first && M.first.buildings, M.before && M.before.buildings, M.unready && M.unready.buildings].filter(Boolean).flat());
  seen.forEach(b => {
    if (!b.bridge || !b.body || !b.lod2) return; const d = b.dry || (b.dry = { z0: b.z0, zm: b.zm, lod2: b.lod2 }); Object.assign(b, d); if (!bed) return;
    let low = d.z0; const tris = d.lod2.tris.map(t => t.map(q => { const z = d.zm + q[2]; if (q[3]) return [z, q]; const g = ATTerrain.at(S, q[0], q[1]), to = z < g + 0.05 ? z - Math.max(0, g - ATTerrain.at(B, q[0], q[1])) : z; if (to < low) low = to; return [to, q]; }));
    if (low === d.z0 && tris.every(t => t.every(([z, q]) => z === d.zm + q[2]))) return;
    b.z0 = low; b.zm = low - 1; b.lod2 = { ...d.lod2, h: b.z1 - b.zm, tris: tris.map(t => t.map(([z, q]) => [q[0], q[1], z - b.zm, ...q.slice(3)])) };
  });
}
// The model with one of its two grounds: 'surface' or 'bed'. Nothing is drawn here.
export function setGround(mode) {
  const G = M.ground[mode]; M.water = mode; M.T = G.T; M.Tx = G.Tx; M.bathy = mode === 'bed' ? M.floor : null;
  delete M.cache.ground; M.laserT = null; M.sw = {}; M.wallBlocks = null; feet(mode === 'bed');
}
function show(mode) {
  const ref = M.zRef; setGround(mode); placeReady(); placeMine(); applyEdits(); buildScene(); marksAgain();
  if (dirty) { const d = (ref - M.zRef) * VX(); camera.position.z += d; controls.target.z += d; controls.update(); requestRender(); } else refit();   // the heights in the view count from the lowest ground
  report(); legend(); printNote(); scaleOptions(); queueHash();
  if ($('lExplode').checked) explode(); if ($('xPreview').checked) printPreview();
}
async function choose() {
  const m = M, v = $('water').value; if (!m || v === m.water) return;
  if (v === 'bed' && seaHere() && !m.floor) {
    let BA = null; try { BA = await busyWhile('Loading the ground under the sea', () => ATOpen.bathymetry(m.site, m.half, m.T.n)); } catch (e) { console.warn(e); }
    if (M !== m || $('water').value !== v || m.water === v) return;
    if (BA) { m.floor = layFloor(m.ground.bed, m.sea, BA); new Set([m.ground.bed.T, m.ground.bed.Tx]).forEach(G => lowHigh(G, m.half)); }
    else {
      msg('The ground under the sea could not be loaded.', m.ground.bed.rivers ? 'The sea stays flat, and the rivers show their bed. Please try again in a minute.' : 'The sea stays flat. Please try again in a minute.', { warn: 1, id: 'water' });
      if (!m.ground.bed.rivers) { $('water').value = m.water; sync(); return; }
    }
  }
  if (heavy()) busyWhile('Changing the water', async () => { show(v); await edged(); await painted(); }, { now: true }); else show(v);
}
$('water').addEventListener('change', choose);
onSync(() => document.querySelectorAll('.wsel').forEach(e => { e.hidden = !canChoose(); }));
// What the bed is made from, for the report and the notes.
export function bedText() {
  if (!M || M.water !== 'bed') return ''; const t = [];
  if (M.ground.bed.rivers) t.push('No source has the depth of the rivers, so their bed is an estimate: 2.5 m deep in a river, 2 m in a canal and 1 m in a stream.');
  if (M.floor) t.push(`The ground under the sea comes from ${M.floor.src} and goes down to ${Math.round(-M.floor.depth)} m.`);
  else if (seaHere()) t.push('The ground under the sea could not be loaded, so the sea is flat.');
  return t.concat(M.lay.water.some(w => /^(lake|reservoir|pond|basin)$/.test(w.kind)) ? 'Lakes and ponds stay flat, because their depth is not known.' : []).join(' ');
}
