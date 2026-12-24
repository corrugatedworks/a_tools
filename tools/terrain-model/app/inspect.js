// Site Model: a click in the view: what is there, measuring, building heights by hand. The list of parts is in ../app.js.
import './labels.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { cutLine } from './area.js';
import { $, M, picking, rad, segVal } from './site.js';
import { clearMsg, msg, phone } from './frame.js';
import { GRID_KINDS, gridMap, isDark, sty } from './paint.js';
import { buildingGeometry, buildingTris, camera, clip, DIR8, disposeGroup, edges, hitAt, nameHouses, parts, renderer, requestRender,
  scene, stage, VX } from './view.js';
import { repaint, report } from './report.js';
import { pieceOf } from './export.js';
import { houseOf, nameAt, spotOf } from './labels.js';
import { mapValues } from './geodata.js';
import { pickMode, pickOutline, togglePrint } from './laser.js';
import { isOwn, queueHash } from './files.js';
import { GL_ROWS } from './layout.js';

// ---------- Click: what is there; Measure: the distance between two points ----------
const pinLayer = new THREE.Group(); scene.add(pinLayer);
const compass8 = a => DIR8[Math.round(((a % 360) + 360) % 360 / 45) % 8];
function mapAt(kind, x, y) {   // the shown map's value under a point, as text
  if (!kind) return '';
  const name = (GL_ROWS[kind] || {}).name || kind, T = M.T, half = M.half;
  const gm = GRID_KINDS.includes(kind) ? gridMap(kind) : null;
  if (gm && gm.cls && gm.labels) {
    const i = Math.min(gm.n - 1, Math.max(0, Math.floor((x + half) / (2 * half) * gm.n))), j = Math.min(gm.n - 1, Math.max(0, Math.floor((half - y) / (2 * half) * gm.n))), c = gm.cls(j * gm.n + i);
    return c >= 0 ? `${name}: ${gm.labels[c]}` : '';
  }
  const v = mapValues(kind); if (!v) return '';
  let q;
  if (v.node) { const i = Math.round((x + half) / T.step), j = Math.round((y + half) / T.step); q = Math.min(T.n - 1, Math.max(0, j)) * T.n + Math.min(T.n - 1, Math.max(0, i)); }
  else { const i = Math.floor((x + half) / (2 * half) * v.n), j = Math.floor((half - y) / (2 * half) * v.n); q = Math.min(v.n - 1, Math.max(0, j)) * v.n + Math.min(v.n - 1, Math.max(0, i)); }
  const val = v.data[q]; if (val == null || Number.isNaN(val)) return '';
  return `${name}: ${Math.abs(val) >= 100 ? Math.round(val) : (+val).toFixed(Math.abs(val) < 1 ? 2 : 1)} ${v.unit.replace(/^class:.*/, '')}`.trim();
}
export function infoAt(p) {   // p: a point in the model (z scaled by the exaggeration)
  const vx = VX(), x = p.x, y = p.y, b = M.buildings.find(m => !m.bridge && ATFabric.inside([x, y], m.outer));
  const ground = ATTerrain.at(M.T, x, y), lines = [];
  if (b) {
    const h = b.height || b.z1 - b.z0, t = b.tags || {};
    const main = b.grp && b.grp.main !== b ? b.grp.main : null;   // a piece with no name of its own takes its building's
    lines.push(`<b>${escH(b.landmark || t.name || (main && (main.landmark || (main.tags || {}).name)) || (b.wall ? 'Wall' : 'Building'))}</b>`);
    lines.push(`${h.toFixed(1)} m tall${b.edited ? ' · <span class="be-mark">edited by hand</span>' : t['building:levels'] ? ` · ${escH(t['building:levels'])} floors` : ''}`);
    lines.push((b.edited ? `Was ${(b.h0 || 0).toFixed(1)} m: ` : '') + heightSource(b));
    if (b.roof) lines.push(`Roof: ${escH(b.roof.shape)}, ${b.roof.h.toFixed(1)} m${b.roof.guessed ? ' · guessed' : ' · from the data'}`);
    if (multiPiece(b)) lines.push(`This building is made of ${b.grp.pieces.length} pieces, so its heights stay as the data gives them.`);
    if (isOwn(b)) lines.push('Outline from your file');
    if (b.use) lines.push(`Use from GHSL: ${b.use}`);
    lines.push(`Ground ${ground.toFixed(1)} m · roof ${(b.z0 + h).toFixed(1)} m above sea`);
  } else {
    const n = M.T.n, i = Math.round((x + M.half) / M.T.step), j = Math.round((y + M.half) / M.T.step), k = Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i));
    const sl = M.A.slope[k], as = M.A.aspect[k];
    lines.push(`<b>Ground · ${ground.toFixed(1)} m</b>`);
    lines.push(`Slope ${Math.round(Math.tan(sl * rad) * 100)}% (${sl.toFixed(0)}°)${as >= 0 && Math.tan(sl * rad) >= 0.03 ? ', facing ' + compass8(as) : ''}`);
  }
  const mv = mapAt($('mapOn').value, x, y); if (mv) lines.push(escH(mv));
  return `<div class="vi-text">${lines.join('<br>')}</div>` + (editable(pieceOf(b)) && !measuring ? editorHtml() : '');
}
const heightSource = b => b.est === '3dbag' ? `Height${b.lod2 ? ' and roof shape' : ''} from 3DBAG (lidar, ${b.bag.year || 'AHN'})` : b.known ? (isOwn(b) ? 'Height from your file' : 'Height from OpenStreetMap') : b.est === 'wikidata' ? 'Height from Wikidata' : b.est === 'landmark rule' ? 'Height from the landmark rule' : b.est === 'ghsl' ? 'Height estimated from GHSL (90 m average)' : b.est === 'ghsl-c' ? `Height estimated from GHSL (10 m class: ${b.band})` : 'Height estimated by rule';
export const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function pin(p, col = 0xc8553d) {
  const r = M.half * 0.006, s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false }));
  s.position.copy(p); s.renderOrder = 12; pinLayer.add(s); return s;
}
export function clearPins() { pinLayer.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); pinLayer.clear(); }
function popup(html, ev) {
  const el = $('vInfo'), r = $('stage').getBoundingClientRect();
  el.innerHTML = html; el.hidden = false;
  const right = r.width - 8, x = ev.clientX - r.left;
  const w = el.offsetWidth || 250, gap = el.classList.contains('edit') ? 20 : 12;   // clear of the arrow on a selected roof
  el.style.left = (x + gap + w > right ? Math.max(8, x - gap - w) : x + gap) + 'px'; el.style.top = Math.min(r.height - 120, Math.max(8, ev.clientY - r.top - 12)) + 'px';
}
let measuring = false, mA = null, clickT = 0;
$('measureBtn').addEventListener('click', () => {
  measuring = !measuring; mA = null; clearPins(); select(null);
  $('measureBtn').classList.toggle('on', measuring); if (measuring) msg(phone() ? 'Tap two points on the model.' : 'Click two points on the model.', phone() ? '' : 'You get the distance, the height and the slope between them.', { ic: 'meas', id: 'measure' }); else clearMsg('measure');
  requestRender();
});
// A click is a press and release that hardly moved; a double-click (focus) cancels the info of its first click.
let down = null;
// (on the stage, in the capture phase: the orbit handler on the canvas stops the event for others)
stage.addEventListener('pointerdown', e => { down = e.button === 0 && e.target === renderer.domElement ? [e.clientX, e.clientY] : null; }, true);
stage.addEventListener('pointerup', e => {
  if (!down || !M || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const n = !picking && !measuring && nameAt(e); clearTimeout(clickT);
  if (n && houseOf(n.p)) { const b = houseOf(n.p), [x, y] = spotOf(n.p); clickT = setTimeout(() => { const at = new THREE.Vector3(x, y, 0); select(selectable(b) ? b : null, at); popup(infoAt(at), e); }, 260); return; }
  const p = hitAt(e);
  if (picking) { if (p) togglePrint(M.buildings.find(m => !m.bridge && ATFabric.inside([p.x, p.y], m.outer))); return; }
  if (!p) { if (!measuring) select(null); return; }
  if (measuring) {
    if (!mA || mA.done) { clearPins(); mA = { p: p.clone() }; pin(p); popup('First point. Click the second.', e); }
    else {
      const a = mA.p, vx = VX(), dz = (p.z - a.z) / vx, dh = Math.hypot(p.x - a.x, p.y - a.y), d = Math.hypot(dh, dz);
      pin(p); const g = new THREE.BufferGeometry().setFromPoints([a, p]); const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xc8553d, depthTest: false })); ln.renderOrder = 12; pinLayer.add(ln);
      mA.done = true; M.lastMeasure = { d, dh, dz };
      popup(`<b>${d >= 1000 ? (d / 1000).toFixed(2) + ' km' : d.toFixed(1) + ' m'}</b><br>Plan ${dh.toFixed(1)} m · height ${dz >= 0 ? '+' : ''}${dz.toFixed(1)} m<br>Slope ${dh ? Math.round(dz / dh * 100) : 0}%`, e);
    }
    requestRender(); return;
  }
  clickT = setTimeout(() => { const b = pieceOf(M.buildings.find(m => !m.bridge && ATFabric.inside([p.x, p.y], m.outer))); select(selectable(b) ? b : null, p); popup(infoAt(p), e); }, 260);
});
renderer.domElement.addEventListener('dblclick', () => { clearTimeout(clickT); select(null); }, { capture: true });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { select(null); if (measuring) $('measureBtn').click(); if (picking) pickMode(false); }
  // Ctrl+Z undoes the last height edit (not while typing in a field)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && M && ED.undo.length && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) { e.preventDefault(); undoEdit(); }
});

// ---------- Building heights by hand: click a building, drag its arrow or type metres or floors ----------
// ED.h: building id (gid, from its outline) → height in metres from its base to the roof. A Rebuild of the same site
// (centre within 50 m) keeps the edits of the buildings whose ids match; a new site clears them. The project file and
// the link carry them (bh=id-height_id-height). Every export reads the buildings' z0 / z1, so edits reach all of them.
export const ED = { site: null, h: new Map(), undo: [] };
export let SEL = null, SEL_P = null;
// selectable: a click selects it (and the print picking takes it); editable: its height can be changed by hand, which
// a building made of several pieces cannot (its pieces would no longer fit together), whatever its name.
export const selectable = b => !!(b && b.gid && !b.wall && !b.bridge);
const multiPiece = b => !!(b && b.grp && b.grp.pieces.length > 1);
export const editable = b => selectable(b) && !multiPiece(b);
export const sameSite = (a, b) => !!(a && b) && Math.hypot((a.lat - b.lat) * ATUtm.mpd(a.lat)[1], (a.lng - b.lng) * ATUtm.mpd(a.lat)[0]) < 50;
const floorH = () => +$('bFloorH').value || 3;
export const fmtH = h => String(+h.toFixed(1));
export function applyEdits() {   // edited buildings take their height, the others their own
  if (!M) return 0; let n = 0;
  M.buildings.forEach(b => {
    if (!editable(b)) return;
    if (b.h0 == null) { b.h0 = b.height || b.z1 - b.z0; b.z10 = b.z1; }
    const h = ED.h.get(b.gid);
    if (h != null) { b.height = h; b.z1 = b.z0 + h; b.edited = true; n++; } else { b.height = b.h0; b.z1 = b.z10; b.edited = false; }
  });
  return n;
}
export const editedCount = () => M ? new Set(M.buildings.filter(b => b.edited).map(b => b.gid)).size : 0;   // by id: an outline mapped twice is one building
function editorHtml() {
  return `<div class="be" id="bEdit"><div class="be-row"><label>Height <input id="beM" type="number" min="1" max="400" step="0.5" inputmode="decimal"> m</label>` +
    `<label><input id="beF" type="number" min="1" max="130" step="1" inputmode="numeric"> floors</label></div>` +
    `<div class="be-row"><button type="button" id="beUndo" title="Undo the last height edit (Ctrl+Z)">Undo</button><button type="button" id="beReset">Reset</button><button type="button" id="beAll">Reset all</button></div>` +
    `<p class="be-note">Drag the arrow on the roof, or type metres or floors (${fmtH(floorH())} m a floor).</p></div>`;
}
// The info card's fields follow the selected building (a field being typed in keeps its text).
function editUi() {
  const el = $('vInfo'); if (el.hidden || !SEL) return;
  if (SEL_P) { const t = document.createElement('div'); t.innerHTML = infoAt(SEL_P); const a = el.querySelector('.vi-text'), b = t.querySelector('.vi-text'); if (a && b) a.replaceWith(b); }
  const h = SEL.height || SEL.z1 - SEL.z0, m = $('beM'), f = $('beF'); if (!m) return;
  if (document.activeElement !== m) m.value = fmtH(h);
  if (document.activeElement !== f) f.value = Math.max(1, Math.round(h / floorH()));
  $('beUndo').disabled = !ED.undo.length; $('beReset').disabled = !SEL.edited;
  const n = editedCount(); $('beAll').disabled = !n; $('beAll').textContent = n ? `Reset all (${n})` : 'Reset all';
}
export function select(b, p = null) {
  SEL = b || null; SEL_P = b ? p : null;
  if (!b) $('vInfo').hidden = true;
  $('vInfo').classList.toggle('edit', editable(b));
  selOutline(); requestRender();
  if (b) setTimeout(editUi);
}
// The selected building's edges in the accent colour, over everything.
const selLayer = new THREE.Group(); scene.add(selLayer);
export const pickLayer = new THREE.Group(); scene.add(pickLayer);   // the buildings picked for 3D printing
export function selOutline() {
  pickOutline();
  disposeGroup(selLayer);
  if (!SEL || !M) return;
  const P = []; (SEL.grp ? SEL.grp.pieces : [SEL]).forEach(b => { try { buildingTris(b, VX()).forEach(t => t.forEach(p => P.push(p[0], p[1], p[2]))); } catch (e) {} });
  if (!P.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const col = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c8553d';
  const ln = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true })); g.dispose();
  ln.renderOrder = 11; selLayer.add(ln);
}
function roofPoint(b) {   // the middle of the roof, in the view's units (heights exaggerated under the roof only)
  const c = ATTerrain.interiorPoint(b.outer) || b.outer[0];
  return new THREE.Vector3(c[0], c[1], (b.z0 - M.zRef) * VX() + (b.z1 - b.z0));
}
// The arrow stands on the selected roof (not in plan, where up and down cannot be seen).
export function placeArrow() {
  const a = $('bArrow'); if (!a || !M) { if (a) a.hidden = true; return; }   // (M first: the first frame comes before SEL exists)
  const show = !!(SEL && editable(SEL) && parts.buildings && parts.buildings.visible && segVal('view') !== 'plan' && !measuring);
  if (!show) { a.hidden = true; return; }
  const s = roofPoint(SEL).project(camera), r = renderer.domElement;
  if (s.z > 1 || Math.abs(s.x) > 1.05 || Math.abs(s.y) > 1.05) { a.hidden = true; return; }
  a.hidden = false; a.style.left = ((s.x + 1) / 2 * r.clientWidth).toFixed(1) + 'px'; a.style.top = ((1 - s.y) / 2 * r.clientHeight).toFixed(1) + 'px';
}
// After an edit: the buildings again, the outline; light: while dragging (the rest when it ends).
function edited(light = false) {
  if (!M) return;
  applyEdits();
  if (parts.buildings) { const g = parts.buildings.geometry; parts.buildings.geometry = buildingGeometry(); g.dispose(); edges(); if (!light) nameHouses(); }
  selOutline();
  if (!light) {
    M.sw = {};   // the sun and wind maps see the new heights
    if (segVal('view') === 'section') section();
    if (['sunh', 'irr', 'wind'].includes($('mapOn').value)) repaint();
    report(); queueHash();
  }
  editUi(); requestRender();
}
export function setHeight(b, h, push = true) {
  if (!editable(b) || !Number.isFinite(h)) return;
  h = Math.round(Math.min(400, Math.max(1, h)) * 10) / 10;
  if (ED.h.get(b.gid) === h || (!ED.h.has(b.gid) && push && Math.abs(h - (b.h0 != null ? b.h0 : b.height)) < 0.05)) { editUi(); return; }   // no change (Enter, then the field's own change)
  if (push) ED.undo.push({ id: b.gid, prev: ED.h.has(b.gid) ? ED.h.get(b.gid) : null });
  ED.h.set(b.gid, h); edited(!push);
}
export function undoEdit() {
  const u = ED.undo.pop(); if (!u) return;
  if (u.all) ED.h = new Map(u.all); else if (u.prev == null) ED.h.delete(u.id); else ED.h.set(u.id, u.prev);
  edited();
}
function resetEdit(b) { if (!b || !ED.h.has(b.gid)) return; ED.undo.push({ id: b.gid, prev: ED.h.get(b.gid) }); ED.h.delete(b.gid); edited(); }
export function resetEdits() { if (!ED.h.size) return; ED.undo.push({ all: [...ED.h] }); ED.h.clear(); edited(); }
$('vInfo').addEventListener('change', e => {
  if (!SEL) return;
  if (e.target.id === 'beM') setHeight(SEL, +e.target.value);
  if (e.target.id === 'beF') setHeight(SEL, Math.round(+e.target.value) * floorH());
  e.target.blur(); editUi();
});
$('vInfo').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.dispatchEvent(new Event('change', { bubbles: true })); if (e.key !== 'Escape') e.stopPropagation(); });
$('vInfo').addEventListener('click', e => {
  const id = e.target.id;
  if (id === 'beUndo') undoEdit(); else if (id === 'beReset') resetEdit(SEL); else if (id === 'beAll') resetEdits();
});
// Dragging the arrow: up is taller. The roof follows the pointer when close; far away at most half a metre a pixel.
$('bArrow').addEventListener('pointerdown', e => {
  if (!SEL || e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const a = $('bArrow'), b = SEL, r = renderer.domElement, p0 = roofPoint(b), s0 = p0.clone().project(camera), s1 = p0.clone().add(new THREE.Vector3(0, 0, 1)).project(camera);
  const ppm = Math.max(2, Math.abs(s1.y - s0.y) / 2 * r.clientHeight), h0 = b.height || b.z1 - b.z0, y0 = e.clientY;
  let moved = false;
  a.setPointerCapture(e.pointerId); a.classList.add('on');
  const move = ev => {
    const h = Math.round(Math.max(1, h0 + (y0 - ev.clientY) / ppm) * 2) / 2;   // half metres while dragging
    if (!moved && Math.abs(ev.clientY - y0) < 2) return;
    if (!moved) { moved = true; ED.undo.push({ id: b.gid, prev: ED.h.has(b.gid) ? ED.h.get(b.gid) : null }); }
    if (h !== ED.h.get(b.gid)) setHeight(b, h, false);
  };
  const up = () => { a.removeEventListener('pointermove', move); a.removeEventListener('pointerup', up); a.removeEventListener('pointercancel', up); a.classList.remove('on'); if (moved) edited(); };
  a.addEventListener('pointermove', move); a.addEventListener('pointerup', up); a.addEventListener('pointercancel', up);
});
$('secPos').addEventListener('input', () => { section(); requestRender(); });
// Cut the model with a vertical plane and close the cut with a section face (ground and buildings).
export function section() {
  if (!M) return;
  const ns = segVal('secDir') !== 'ew', half = M.half, c = +$('secPos').value * half * 0.98, vx = VX(), T = M.T, st = sty();
  // Keep the part behind the cut as seen from the camera (north of an E–W line for the N–S view direction, etc.).
  if (ns) { clip.normal.set(0, 1, 0); clip.constant = -c; } else { clip.normal.set(1, 0, 0); clip.constant = -c; }
  disposeGroup(parts.cut);
  const P = [], zb = -M.plinth, n = 400;
  for (const [q0, q1] of cutLine(ns ? [[-half, c], [half, c]] : [[c, -half], [c, half]])) for (let i = 0; i < n; i++) {   // the pieces inside the area
    const on = k => [q0[0] + (q1[0] - q0[0]) * k / n, q0[1] + (q1[1] - q0[1]) * k / n], pa = on(i), pb = on(i + 1);
    const za = (ATTerrain.at(T, pa[0], pa[1]) - M.zRef) * vx, zb2 = (ATTerrain.at(T, pb[0], pb[1]) - M.zRef) * vx;
    P.push(pa[0], pa[1], zb, pb[0], pb[1], zb, pb[0], pb[1], zb2, pa[0], pa[1], zb, pb[0], pb[1], zb2, pa[0], pa[1], za);
  }
  // Buildings: the cut line through each footprint gives intervals; each interval is a rectangle from base to roof.
  M.buildings.forEach(b => {
    const xs = [];
    [b.outer, ...b.holes].forEach(r => r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], u = ns ? 1 : 0, v = ns ? 0 : 1;   // u: coordinate fixed by the cut
      if ((p[u] > c) !== (q[u] > c)) xs.push(p[v] + (c - p[u]) / (q[u] - p[u]) * (q[v] - p[v]));
    }));
    xs.sort((m, k) => m - k);
    const z0 = (b.z0 - M.zRef) * vx, z1 = z0 + (b.z1 - b.z0);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const A = ns ? [xs[k], c] : [c, xs[k]], B = ns ? [xs[k + 1], c] : [c, xs[k + 1]];
      P.push(A[0], A[1], z0, B[0], B[1], z0, B[0], B[1], z1, A[0], A[1], z0, B[0], B[1], z1, A[0], A[1], z1);
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const off = ns ? [0, 0.02, 0] : [0.02, 0, 0];
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: isDark() ? 0xd8d3c8 : st.section, side: THREE.DoubleSide }));
  mesh.position.set(...off); parts.cut.add(mesh);
}
