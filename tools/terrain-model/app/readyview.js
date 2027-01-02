// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the ready-made 3D models on the page: the buildings that have one are marked in violet, a note at the top says
// so, the list under Layers and the card of a building add them and take them off. ready.js finds, loads and places them.
// The list of parts is in ../app.js.
import './inspect.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M } from './site.js';
import { ic, msg, onSync, phone, shut, undo } from './frame.js';
import { lineLook } from './paint.js';
import { buildingTris, clip, disposeGroup, requestRender, scene, VX } from './view.js';
import { escH, setReady } from './inspect.js';
import { renderNote } from './build.js';
import { ALL, canAdd, chosen, clash, creditOf, findReady, forgetPlace, loadReady, needsHigh, placeFacts, placeNow, READY, readyList, setHigh, setPlace, SITE } from './ready.js';
import { job, JOB, setTab } from './layout.js';

export const READY_COLOR = '#8f7cc0';
const n0 = v => Math.round(v).toLocaleString('en-US'), mb = v => (v < 95e3 ? '0.1' : (v / 1e6).toFixed(1)) + ' MB', some = (n, one, more) => `${n === 1 ? 'One' : n} ${n === 1 ? one : more}`;
const open = () => readyList().filter(canAdd);   // the ones that can still be added
let hidden = null, working = false;   // hidden: the model whose note was closed

// ---------- The marks ----------
let marks = null, said = '';
export function marksAgain() {
  if (!marks) { marks = new THREE.Group(); scene.add(marks); } disposeGroup(marks); if (!M) return;
  const P = [], done = new Set(), vx = VX(), now = new Set(M.buildings);
  open().forEach(q => {
    const l = q.of ? q.of.pieces.filter(b => now.has(b)) : [];
    if (l.length) { if (!done.has(q.of)) l.forEach(b => { try { buildingTris(b, vx).forEach(t => t.forEach(p => P.push(p[0], p[1], p[2]))); } catch (e) { /* not marked */ } }); done.add(q.of); return; }
    const r = Math.max(5, M.half * 0.02), z = (ATTerrain.at(M.T, q.x, q.y) - M.zRef) * vx + 1, d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: READY_COLOR, transparent: true, opacity: 0.85, clippingPlanes: [clip] })); d.position.set(q.x, q.y, z); marks.add(d);   // no building of the map there: a disc on the ground
  });
  if (P.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    const o = { color: READY_COLOR, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.8, polygonOffsetUnits: -1.8, clippingPlanes: [clip] }; marks.add(new THREE.Mesh(g, lineLook() ? new THREE.MeshBasicMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: 1 })));
  }
  seen(); requestRender(); if (said !== $('ready').value) { said = $('ready').value; renderNote(); }   // (also after Undo)
}
// Only while the model is explored: a picture, a drawing or a file never has the marks.
function seen() { if (marks) { const v = JOB === 'explore' && $('sReady').checked && $('sBuild').checked; if (v !== marks.visible) { marks.visible = v; requestRender(); } } }
$('sReady').addEventListener('change', seen); onSync(seen);

// ---------- The note on the model and the list ----------
export function readyNote() {
  const l = open(); if (!M || READY.m !== M || READY.state !== 'ok' || !l.length || hidden === M || working || readyList().some(q => q.on)) return null;
  return { title: `${some(l.length, 'building here has', 'buildings here have')} a ready-made 3D model.`, text: `${l.length === 1 ? 'It is' : 'They are'} marked in violet. You can add ${l.length === 1 ? 'it' : 'them'} to your model.`, links: l.length === 1 ? [[`data-ready="add" data-id="${l[0].id}"`, 'Add it'], ['data-ready="list"', 'See what it is']] : [['data-ready="all"', 'Add all'], ['data-ready="list"', 'Choose one by one']] };
}
const line = q => (q.state === 'wait' ? 'Looking at the model…' : [q.tris ? `${n0(q.tris)} faces` : '', q.bytes ? mb(q.bytes) : '', q.author ? 'by ' + q.author : '', q.licence].filter(Boolean).join(', '));
const TYPED = new Map(), SHOWN = new Set(); let last = '';   // the real heights that are written, by the numbers of the models; the list as it is shown; SHOWN: the models whose place is open to be changed
$('readyList').addEventListener('input', e => { if (/^rdyH/.test(e.target.id)) TYPED.set(+e.target.id.slice(4), e.target.value); });
// The place of a model that stands in the model, to be changed by hand.
function placeBox(q) {
  const p = q.on && placeNow(q.id); if (!p) return ''; const turn = p.a > 180 ? Math.round((p.a - 360) * 10) / 10 : p.a, m = (M.models || []).find(x => x.id === q.id), f = (k, name, v, unit, step) => `<label>${name}<span><input type="number" step="${step}" id="rdy${k}${q.id}" data-place="${q.id}" value="${Math.round(v * 10) / 10}"> ${unit}</span></label>`;
  return `<div class="rdyw">${m ? placeFacts(m, true).map(t => `<small class="chk">${escH(t)}.</small>`).join('') : ''}<details class="rdyp" data-id="${q.id}"${SHOWN.has(q.id) ? ' open' : ''}><summary>Move or turn it</summary><div>${f('X', 'To the east', p.x, 'm', 0.5)}${f('Y', 'To the north', p.y, 'm', 0.5)}${f('A', 'Turned to the left', turn, '°', 1)}</div><div><button type="button" class="btn qt" data-ready="round" data-id="${q.id}">Turn 180°</button>${p.hand ? `<button type="button" class="btn qt" data-ready="auto" data-id="${q.id}">Place it automatically</button>` : ''}</div></details></div>`;
}
$('readyList').addEventListener('toggle', e => { if (e.target.matches('.rdyp') && e.target.isConnected) SHOWN[e.target.open ? 'add' : 'delete'](+e.target.dataset.id); }, true);
$('readyList').addEventListener('change', e => { const id = +e.target.dataset.place; if (!id) return; const v = k => parseFloat($('rdy' + k + id).value), p = { x: v('X'), y: v('Y'), a: v('A') }; if (Object.values(p).every(Number.isFinite)) putAt(id, p); else { last = ''; list(); } });
// Puts a model there, as a step for Undo. null: where the page would put it
function putAt(id, p) {
  const q = readyList().find(x => x.id === id); if (!q || !q.on || working) return; const focus = document.activeElement && document.activeElement.id;
  const ids = chosen();   // (read before, as reading the choice gives every model the place it has there)
  const why = setPlace(id, p); if (why) { last = ''; list(); msg(`${q.title} stays where it is.`, why, { warn: 1, id: 'ready' }); return false; }
  setReady(ids); news(); const e = focus && $(focus); if (e && e.closest('#readyList')) e.focus({ preventScroll: true }); return true;
}
export const roundReady = id => { const p = placeNow(id), q = readyList().find(x => x.id === id); if (p && putAt(id, { ...p, a: p.a + 180 })) msg(`${q ? q.title : 'The 3D model'} is turned round.`, 'The drawings, the files and the print have it that way too.', { id: 'ready', ms: 9000, links: [['Undo', undo]] }); };
function list() {
  const box = $('readyBox'), l = readyList(), fail = READY.m === M && READY.state === 'fail', more = open(), on = l.filter(q => q.on); box.hidden = !M || !(l.length || fail); if (box.hidden) return;
  $('readyNote').innerHTML = fail ? 'The list of ready-made models could not be loaded. <button type="button" class="link" data-ready="again">Try again</button>'
    : `People have drawn ${l.length === 1 ? 'this building' : 'these buildings'} in 3D and shared ${l.length === 1 ? 'it' : 'them'} on <a href="${SITE}" target="_blank" rel="noopener">3dmr.eu</a>. A model takes the place of the building of the map in the view, the drawings, the files and the print. Its colours are left out.`;
  const m1 = v => (v < 10 ? +v.toFixed(1) : Math.round(v)), ask = q => (!q.ask || q.on || q.state !== 'ok' ? '' : `<small>${q.ask.map ? `In its file the model is ${m1(q.ask.high)} m high, but on the map the building here is ${m1(q.ask.map)} m high.` : `In its file the model is ${m1(q.ask.high)} m high, which cannot be right.`} So the file does not seem to be in metres. Write how high the whole model really is, and then add it.</small><label class="rdyh">Real height <input type="number" min="1" max="1000" step="0.1" id="rdyH${q.id}"> m</label>`);
  const want = chosen(), html = l.map(q => `<div class="rdy${q.on ? ' on' : ''}"><div><a href="${SITE}/model/${q.id}" target="_blank" rel="noopener">${escH(q.title)}</a><small>${escH(line(q))}</small>${q.why ? `<small>${escH(q.why)}</small>` : ''}${ask(q)}</div>${q.on || (want.includes(q.id) && q.state !== 'wait') ? `<button type="button" class="btn qt" data-ready="off" data-id="${q.id}">Take off</button>` : q.state === 'ok' ? `<button type="button" class="btn qt" data-ready="add" data-id="${q.id}">Add</button>` : ''}${placeBox(q)}</div>`).join('');
  if (last !== html) { last = html; $('readyList').innerHTML = html; l.forEach(q => { const e = $('rdyH' + q.id), v = TYPED.get(q.id) || q.tall; if (e && v) e.value = v; }); }
  $('readyAll').hidden = !(more.length > 1 || (on.length > 1 && !more.length)); $('readyAll').dataset.ready = more.length > 1 ? 'all' : 'none'; $('readyAll').querySelector('span').textContent = more.length > 1 ? 'Add all' : 'Take all off'; $('readyMarks').hidden = !more.length; $('readyAll').querySelector('svg').style.display = more.length > 1 ? '' : 'none';
  box.querySelectorAll('button').forEach(b => { b.disabled = working; });
}
onSync(list);
const news = () => { list(); renderNote(); marksAgain(); };
// The button on the card of a building.
export function offerFor(b) {
  if (b.model) return `<button type="button" class="link" data-ready="off" data-id="${b.model.id}">Take the 3D model off</button><button type="button" class="link" data-ready="round" data-id="${b.model.id}">Turn it 180°</button><button type="button" class="link" data-ready="place" data-id="${b.model.id}">Move or turn it</button>`;
  const l = open().filter(q => q.of && b.grp === q.of); return l.map(q => `<button type="button" class="btn qt wide" data-ready="add" data-id="${q.id}">${ic('add')}Add the ready-made 3D model</button><p class="soft sm">${escH(`${q.title}, ${line(q)}`)}</p>`).join('');
}

// ---------- After a build, and what the buttons do ----------
export async function startReady() {
  marksAgain(); const m = M; await findReady(news); if (M !== m) return;
  const want = chosen().filter(id => readyList().some(q => q.id === id)); if (want.length) await add(want, true);   // the choice of a link, of a project or of the model before
}
// Loads these models and puts them in the model. again: they were chosen before, so this is no step for Undo.
async function add(ids, again = false) {
  if (working || !ids.length) return; working = true; list(); renderNote(); const m = M, n = ids.length;
  try {
    const bad = await loadReady(ids, (k, all, q) => { if (q) msg(all > 1 ? `Loading 3D model ${k + 1} of ${all}.` : 'Loading the 3D model.', q.title, { ic: 'info', id: 'ready', ms: 120000 }); }); if (M !== m) return;
    const list_ = readyList(), was = chosen(), name = id => (list_.find(q => q.id === id) || { title: 'Model ' + id }).title, fine = ids.filter(id => !bad.some(b => b.id === id));
    bad.forEach(b => { const q = list_.find(x => x.id === b.id); if (q) { q.why = b.why; if (!/did not answer|error/.test(b.why)) q.state = 'no'; } });
    // Two models of one building: a new choice takes the place of the one that stood there; of all of them the first one stays.
    const left = [], next = again ? was : was.filter(id => !fine.includes(id)); if (!again) fine.forEach(id => { const o = next.filter(x => clash(x, id)); if (o.length && n > 1) { left.push(name(id) + ' (another model stands there)'); return; } o.forEach(x => next.splice(next.indexOf(x), 1)); next.push(id); });
    setReady(next, !again); const now = ids.filter(id => list_.some(q => q.id === id && q.on)), out = [...bad.map(b => `${name(b.id)}: ${b.why}`), ...left.map(t => t + '.'), ...(ids.left || [])];
    const look = (M.models || []).filter(q => now.includes(q.id)).map(q => [q, placeFacts(q, true)[0]]).filter(x => x[1]).map(([q, t]) => ` ${now.length > 1 ? q.title + ': ' : ''}${t}.`).join('');
    if (now.length) msg(now.length === 1 ? `${name(now[0])} is now in the model.` : `${now.length} ready-made 3D models are now in the model.`, out.length ? `Not added: ${out.join(' ')}${look}` : 'The drawings, the files and the print have it too.'.replace('it too', now.length === 1 ? 'it too' : 'them too') + look, { id: 'ready', ms: out.length || look ? 20000 : 9000, links: again ? [] : [['Undo', undo]] });
    else msg(n === 1 ? 'The 3D model could not be added.' : 'The 3D models could not be added.', out.join(' '), { warn: 1, id: 'ready' });
  } finally { working = false; news(); }
}
// All that together stay under the limits, the small ones first.
export function addAll() {
  const l = open().sort((a, b) => a.tris - b.tris), on = readyList().filter(q => q.on); let t = on.reduce((s, q) => s + q.tris, 0), b = on.reduce((s, q) => s + q.bytes, 0); const ids = [], left = [];
  const unsure = l.filter(needsHigh).map(q => q.title);
  l.forEach(q => { if (needsHigh(q)) return; if (t + q.tris > ALL.tris || b + q.bytes > ALL.bytes) { left.push(q.title); return; } t += q.tris; b += q.bytes; ids.push(q.id); });
  ids.left = []; if (unsure.length) ids.left.push(`${unsure.join(', ')}, as ${unsure.length === 1 ? 'its file does' : 'their files do'} not seem to be in metres. Write ${unsure.length === 1 ? 'its' : 'their'} real height in the list of the models.`);
  if (left.length) ids.left.push(`${left.join(', ')}, as all of them together would have more than ${n0(ALL.tris)} faces or ${ALL.bytes / 1e6} MB. You can still add ${left.length === 1 ? 'it' : 'them'} one by one.`);
  if (!ids.length) { msg('No more models are added together.', ids.left.join(' '), { ic: 'info', id: 'ready' }); return Promise.resolve(); } return add(ids);
}
export function addReady(id) {
  const q = readyList().find(x => x.id === id), e = $('rdyH' + id); if (q && q.ask && !q.on) { const h = Math.round(parseFloat(e && e.value) * 10) / 10; if (h >= 1 && h <= 1000) setHigh(id, h); else if (needsHigh(q)) { showList(); msg('Write the real height of this model first.', `The file of ${q.title} does not seem to be in metres, so its size is not known.`, { ic: 'info', id: 'ready' }); const i = $('rdyH' + id); if (i) i.focus({ preventScroll: true }); return Promise.resolve(); } }
  return add([id]);
}
const showList = () => { job('explore'); setTab('layers'); if (phone()) shut(false); hidden = M; renderNote(); $('readyBox').scrollIntoView({ block: 'start', behavior: 'smooth' }); };
export const offReady = id => { const gone = readyList().find(q => q.id === id); const ids = chosen().filter(x => x !== id); forgetPlace(id); setReady(ids); news(); msg(`${gone ? gone.title : 'The 3D model'} is no longer in the model.`, 'The building of the map stands there again.', { ic: 'undo', id: 'ready', ms: 9000, links: [['Undo', undo]] }); };
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-ready]'); if (!b || b.disabled) return; const k = b.dataset.ready, id = +b.dataset.id;
  if (k === 'hide') { hidden = M; renderNote(); } else if (k === 'add') addReady(id); else if (k === 'all') addAll(); else if (k === 'off') offReady(id); else if (k === 'none') { chosen().forEach(forgetPlace); setReady([]); news(); } else if (k === 'round') roundReady(id); else if (k === 'auto') putAt(id, null);
  else if (k === 'place') { SHOWN.add(id); last = ''; showList(); list(); const e = $('rdyA' + id); if (e) e.closest('.rdy').scrollIntoView({ block: 'center', behavior: 'smooth' }); } else if (k === 'again') startReady();
  else if (k === 'list') showList();
});
// Whoever passes a file on names the authors: the .stl has no room for it.
export function sayCredit() { if (M.models && M.models.length) msg('Name the authors when you share this print.', `An .stl file has no room for their names. ${M.models.map(creditOf).join(', ')}.`, { ic: 'info', id: 'credit', ms: 20000 }); }
