// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: a click in the view: what is there, measuring, building heights by hand. The list of parts is in ../app.js.
import './labels.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { cutFrame, cutLoops, lineOf, onModel, SHORTEST, spans } from './cutline.js';
import { $, M, picking, rad, segVal } from './site.js';
import { app, clearMsg, did, ic, msg, phone, step, syncSoon, undo } from './frame.js';
import { GRID_KINDS, gridMap, isDark, lineLook, sty } from './paint.js';
import { sideOf, againTrees, buildingGeometry, buildingTris, camera, clip, DIR8, disposeGroup, edges, hitAt, hitOn, levelAt, mineLook, nameHouses, parts, renderer, requestRender,
  levelsOf, scene, setView, slimAt, stage, VX } from './view.js';
import { repaint, report } from './report.js';
import { pieceOf } from './export.js';
import { houseOf, nameAt, spotOf } from './labels.js';
import { linkOf, nameHtml, nameOf, namesOf } from './names.js';
import { mapValues } from './geodata.js';
import { pickMode, pickOutline, togglePrint } from './laser.js';
import { isOwn, queueHash } from './files.js';
import { inCut, mineHeight, mineIn, mineOf, mineText, placeMine, squareTo } from './mine.js';
import { choiceOf, placeReady } from './ready.js';
import { marksAgain, offerFor } from './readyview.js';
import { FORM, formCode, formFacts, formFields, heightOf, ofForm, placeForms, stageAt } from './forms.js';
import { crosses } from './area.js';
import { GL_ROWS, JOB, laserOn } from './layout.js';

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
  if (kind === 'slope') return '';   // said with the ground, in per cent as the map has it
  return `${name}: ${Math.abs(val) >= 100 ? Math.round(val) : (+val).toFixed(Math.abs(val) < 1 ? 2 : 1)} ${v.unit.replace(/^class:.*/, '')}`.trim();
}
const KINDS = { ruins: 'Ruin', mosque: 'Mosque', church: 'Church', chapel: 'Chapel', cathedral: 'Cathedral', synagogue: 'Synagogue', temple: 'Temple', monastery: 'Monastery', castle: 'Castle', palace: 'Palace', tower: 'Tower', school: 'School', kindergarten: 'Kindergarten', university: 'University', college: 'College', library: 'Library', hospital: 'Hospital', clinic: 'Clinic', hotel: 'Hotel', guest_house: 'Guest house', hostel: 'Hostel', house: 'House', detached: 'House', residential: 'House', semidetached_house: 'House', terrace: 'Row of houses', apartments: 'Apartment building', dormitory: 'Dormitory', commercial: 'Shops or offices', office: 'Offices', retail: 'Shops', supermarket: 'Supermarket', marketplace: 'Market', museum: 'Museum', gallery: 'Gallery', theatre: 'Theatre', cinema: 'Cinema', place_of_worship: 'Place of worship', restaurant: 'Restaurant', cafe: 'Café', bank: 'Bank', townhall: 'Town hall', courthouse: 'Courthouse', police: 'Police station', fire_station: 'Fire station', post_office: 'Post office', pharmacy: 'Pharmacy', minaret: 'Minaret', public: 'Public building', government: 'Government building', train_station: 'Train station', industrial: 'Industrial building', warehouse: 'Warehouse', garage: 'Garage', garages: 'Garages', parking: 'Car park', greenhouse: 'Greenhouse', farm: 'Farm building', barn: 'Barn', hangar: 'Hangar', stadium: 'Stadium', sports_centre: 'Sports centre', roof: 'Roof without walls', lighthouse: 'Lighthouse', water_tower: 'Water tower', chimney: 'Chimney', windmill: 'Windmill', cooling_tower: 'Cooling tower', silo: 'Silo', storage_tank: 'Storage tank', gasometer: 'Gas holder', bunker: 'Bunker', houseboat: 'Houseboat', grandstand: 'Grandstand', city_gate: 'City gate', triumphal_arch: 'Triumphal arch', ruins: 'Ruin' };
const ROOFS = { gabled: 'Pitched roof', hipped: 'Hipped roof', 'half-hipped': 'Half-hipped roof', pyramidal: 'Pyramid roof', skillion: 'Roof with one slope', dome: 'Dome', onion: 'Onion dome', cone: 'Cone roof', conical: 'Cone roof', round: 'Round roof', gambrel: 'Gambrel roof', mansard: 'Mansard roof', saltbox: 'Saltbox roof' };
const mainOf = b => b.grp && b.grp.main !== b ? b.grp.main : null;
const SPIRES = { minaret: 'Minaret', 'bell tower': 'Bell tower', monument: 'Monument' }, WORKS = { aqueduct: 'Aqueduct', gate: 'City gate', dam: 'Dam' };
const kindOf = b => { const t = { ...(b.whole || (mainOf(b) || {}).whole), ...b.tags }; return b.work ? WORKS[b.work] : b.spire ? SPIRES[b.spire] || KINDS[(b.tags || {}).man_made] || (b.spire === 'wind turbine' ? 'Wind turbine' : 'Tower') : b.wall ? (t.historic === 'tower' ? 'Tower' : 'Wall') : b.bridge ? 'Bridge' : /^(bazaar|bedesten)$/.test(b.historicArea || '') ? 'Covered market' : ['tourism', 'amenity', 'historic', 'man_made', 'shop', 'office', 'building'].map(k => KINDS[t[k]]).find(Boolean) || 'Building'; };
const titleOf = b => nameOf(b) || kindOf(b), titleHtml = b => nameHtml(namesOf(b)) || escH(kindOf(b));
// A building that the map draws by its parts alone is as high as its highest one, not as its widest one (the foot of a tower):
// that part, else the building itself. Minarets and bell towers do not count.
const highest = b => (!b.whole || ofForm(b) || !b.grp ? b : b.grp.pieces.filter(p => p.whole && !p.spire && !/^(minaret|bell_tower|campanile)$/.test(p.tags['tower:type'] || p.tags['building:part'] || '')).reduce((a, p) => (p.z1 > a.z1 ? p : a), b));
const m1 = v => (+v).toFixed(1).replace(/\.0$/, '');
// What is known about a building, as short lines for its card.
function factsOf(b, p) {
  const top = highest(b), t = b.whole ? { ...b.tags, 'building:levels': b.whole['building:levels'], start_date: b.whole.start_date || b.tags.start_date } : b.tags || {}, f = [], add = x => { if (x) f.push(x); };
  if (b.model) { add(`The shape is a ready-made 3D model by ${b.model.author} from 3dmr.eu, ${b.model.licence}`); add(b.model.moved >= 0.8 ? `It was moved by ${m1(b.model.moved)} m, onto the outline of the map` : b.model.fit < 0.5 ? 'It does not match a building of the map well, so please check its place' : ''); }
  else if (multiPiece(b)) add(`This building is made of ${b.grp.pieces.length} parts, so its height cannot be changed`);
  formFacts(b).forEach(add);
  if (/^(bazaar|bedesten)$/.test(b.historicArea || '')) add('The map shows only the ground of this covered market, so its walls and its roof are an estimate');
  if (b.work === 'aqueduct') add('The map does not describe the arches, so their number, their span and their height are estimates');
  if (b.gate || b.work === 'gate') add('The opening is an estimate, made from the road that runs through the gate');
  if (b.open) add('The posts are an estimate, as the map shows only the roof');
  if (b.kind || (b.spire && ATStructures.kindOf(t))) add('It is drawn in the usual shape of its kind');
  if (t['building:levels']) add(`${t['building:levels']} ${t['building:levels'] === '1' ? 'floor' : 'floors'} in OpenStreetMap`);
  if (b.roof && b.roof.many) add(`There are ${b.roof.many} small domes. ${b.roof.counted ? 'Their number comes from Wikidata, and their places and sizes are an estimate' : 'Their number, places and sizes are an estimate from the size of the plan'}`);
  else if (b.roof && !(b.form && b.form.kind === 'old' && ATForms.drawn(b.form))) add(`${ROOFS[b.roof.shape] || 'Roof shape: ' + b.roof.shape}, ${m1(b.roof.h)} m high, ${b.roof.guessed ? 'a guess' : 'from the data'}`);
  if (b.use && kindOf(b) === 'Building') add(b.use === 'residential' ? 'Mostly homes, from satellite data' : 'Mostly not homes, from satellite data');
  if (t.start_date) add('Built in ' + t.start_date);
  if (isOwn(b)) add('The outline is from your file'); else if (t['overture:source'] && !/openstreetmap/i.test(t['overture:source'])) add('The outline was traced from a satellite picture');
  add(`The ground is ${m1(ATTerrain.at(M.T, p.x, p.y))} m and the roof ${m1(ofForm(b) ? b.zm + heightOf(b) : top.z1)} m above the sea`);
  add(mapAt($('mapOn').value, p.x, p.y));
  return f.map(x => `<li>${escH(x)}</li>`).join('');
}
const kindLine = b => { const n = nameOf(b), k = kindOf(b); return b.mine ? (b.mine === 'z' ? 'The mass from Zoning' : 'The building you drew') : n && k !== 'Building' ? k : n ? 'Building' : 'No name in the maps'; };
export function infoAt(p) {   // p: a point in the model (z scaled by the exaggeration)
  const x = p.x, y = p.y, b = M.buildings.find(m => !m.bridge && ATFabric.inside([x, y], m.outer));
  if (b) return cardHtml(b, p);
  const n = M.T.n, i = Math.round((x + M.half) / M.T.step), j = Math.round((y + M.half) / M.T.step), k = Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i));
  const s = Math.tan(M.A.slope[k] * rad), as = M.A.aspect[k], g = ATTerrain.at(M.T, x, y), mv = mapAt($('mapOn').value, x, y), wet = M.sea && M.sea[k];
  return (wet ? `<b>The sea</b>${g < -0.5 ? `<br>About ${m1(-g)} m deep` : ''}` : `<b>Ground, ${g.toFixed(1)} m above the sea</b><br>Slope ${Math.round(s * 100)} % (${M.A.slope[k].toFixed(0)}°)${as >= 0 && s >= 0.03 ? ', facing ' + compass8(as) : ''}`) + (mv ? '<br>' + escH(mv) : '') + (stageAt(x, y) ? `<br><button type="button" class="link" data-stage="${stageAt(x, y).gid}">Draw the stage building again</button>` : '');
}
const heightSource = b => b.model ? 'The height comes from the ready-made 3D model.' : b.mine ? (b.mine === 'z' ? 'The height comes from Zoning. This is only a first check, so always check the zoning certificate.' : 'You gave this height.') : b.edited ? `You changed this height. It was ${m1(firstH(b) || 0)} m.` : b.est === '3dbag' ? `The height${b.lod2 ? ' and the roof shape' : ''} come${b.lod2 ? '' : 's'} from 3DBAG, measured from the air${b.bag.year ? ' in ' + b.bag.year : ''}.` : b.known ? (isOwn(b) ? 'The height comes from your file.' : 'The height comes from OpenStreetMap.') : b.est === 'wikidata' ? 'The height comes from Wikidata.' : b.est === 'landmark rule' ? 'The height is a guess, from the kind of landmark.' : b.est === 'stage rule' ? 'The height is a guess, from the height of the seats or, for a ruin, a usual one.' : b.est === 'ruin rule' ? 'The map gives no height for this ruin, so its walls are drawn 2 m high as an estimate.' : b.est === 'site wall rule' ? 'The map gives no height for this wall. Walls of old sites are drawn 2 m high, and retaining walls 1.5 m, as an estimate.' : b.est === 'dam rule' ? 'The top of the dam is an estimate, 4 m above the lake.' : b.est === 'type rule' && b.work === 'gate' ? 'The height is a guess, a little more than that of the wall.' : b.est === 'ghsl' ? 'The height is an estimate from satellite data, an average over 90 m.' : b.est === 'ghsl-c' ? `The height is an estimate from satellite data (${b.band}).` : 'The height is a guess, from the kind of building.';
export const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// A mark at a point: 5 pixels in radius on the screen, however near the view is.
function pin(p, col = 0xc8553d) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); s.frustumCulled = false;
  s.onBeforeRender = (r, _, cam) => { const h = r.domElement.clientHeight || 600; s.scale.setScalar(5 * (cam.isPerspectiveCamera ? 2 * Math.abs(cam.getWorldDirection(new THREE.Vector3()).dot(s.position.clone().sub(cam.position))) * Math.tan(cam.fov * rad / 2) : (cam.top - cam.bottom) / cam.zoom) / h); s.updateMatrixWorld(true); };
  s.position.copy(p); s.renderOrder = 12; pinLayer.add(s); return s;
}
export function clearPins() { pinLayer.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); pinLayer.clear(); }
// A note at a point of the model, with a button that closes it. It follows the point while the view moves or zooms; what
// is told about a place also closes when the view is turned (turn: the direction it was opened in).
let PIN = null, turn = null;
const noteOpen = () => !!PIN && !$('vInfo').hidden;
function note(p, html, info = false) { const el = $('vInfo'); stage.append(el); app.classList.remove('card'); el.className = 'pin'; el.innerHTML = `<span>${html}</span><button type="button" data-be="close" aria-label="Close" data-notip>${ic('x')}</button>`; el.hidden = false; PIN = p.clone(); turn = info ? camera.getWorldDirection(new THREE.Vector3()) : null; requestRender(); }
addEventListener('pointerdown', e => { if (noteOpen() && turn && !stage.contains(e.target)) select(null); }, true);
function placeNote() {
  const el = $('vInfo'); if (!PIN || el.hidden) return;
  if (turn && camera.getWorldDirection(new THREE.Vector3()).angleTo(turn) > 0.03) return select(null);
  const q = PIN.clone().project(camera), W = stage.clientWidth, w = el.offsetWidth / 2 + 8, x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * stage.clientHeight, low = y < el.offsetHeight + 20, at = Math.max(w, Math.min(W - w, x));
  el.style.left = at + 'px'; el.style.top = y + 'px'; el.style.setProperty('--tip', x - at + 'px'); el.classList.toggle('low', low); el.style.visibility = q.z > 1 ? 'hidden' : '';
}
// The card of a building: beside the click, or in the panel on a phone.
function card(html, ev) {
  const el = $('vInfo'); PIN = null; el.className = 'edit'; el.innerHTML = html; el.hidden = false; el.style.visibility = '';
  if (phone()) { $('body').prepend(el); app.classList.add('card'); app.classList.remove('shut'); $('body').scrollTop = 0; return; }
  stage.append(el); app.classList.remove('card'); const r = stage.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = (x + 60 + w > r.width - 8 ? Math.max(8, x - w - 60) : x + 60) + 'px'; el.style.top = Math.max(8, Math.min(r.height - h - 80, y - 60)) + 'px';
}
let measuring = false, mA = null, clickT = 0;
$('measureBtn').addEventListener('click', () => {
  stopLine(); measuring = !measuring; mA = null; clearPins(); select(null);
  $('measureBtn').classList.toggle('on', measuring); stage.classList.toggle('measuring', measuring); if (measuring) msg(phone() ? 'Tap two points on the model.' : 'Click two points on the model.', phone() ? '' : 'The distance, the height difference and the slope between them will be shown.', { ic: 'meas', id: 'measure' }); else clearMsg('measure');
  requestRender();
});
// The building that a click means: a slim one next to the pointer (a finger is wider than a mouse; over another building it
// has to be nearer), else the one whose face is under it, else the one whose outline is around that point.
function buildingAt(e, h) {
  const own = h && h.b && !h.b.bridge ? h.b : null, tol = e.pointerType === 'touch' ? 16 : 8; return slimAt(e, h, own ? tol * 0.4 : tol) || own || (h && M.buildings.find(m => !m.bridge && ATFabric.inside([h.p.x, h.p.y], m.outer))) || null;
}
// A click is a press and release that hardly moved; a double-click (focus) cancels the info of its first click.
let down = null;
// (on the stage, in the capture phase: the orbit handler on the canvas stops the event for others)
stage.addEventListener('pointerdown', e => { down = e.isPrimary && e.button === 0 && e.target === renderer.domElement ? [e.clientX, e.clientY] : null; }, true);   // a second finger: no tap
stage.addEventListener('pointerup', e => {
  if (!down || !M || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > (e.pointerType === 'touch' ? 8 : 4)) return;
  const n = !picking && !measuring && !lining && nameAt(e); clearTimeout(clickT);
  if (n && houseOf(n.p)) { const b = houseOf(n.p), [x, y] = spotOf(n.p); clickT = setTimeout(() => { const at = new THREE.Vector3(x, y, 0); open(b, at, e); }, 260); return; }
  const hit = hitOn(e), at = lining || measuring ? null : buildingAt(e, hit), p = hit ? hit.p : at && roofPoint(at);
  if (lining) { const q = p || (!lining.pts && levelAt(e, lining.a ? lining.a.z : 0)); if (q) linePoint(q); requestRender(); return; }   // the cut may start and end beside the model
  if (picking) { if (p) togglePrint(at); return; }
  if (!p) { if (!measuring) select(null); return; }
  if (measuring) {
    if (!mA || mA.done) { clearPins(); mA = { p: p.clone() }; pin(p); clearMsg('measure'); note(p, phone() ? 'Now tap the second point.' : 'Now click the second point.'); }
    else {
      const a = mA.p, vx = VX(), dz = (p.z - a.z) / vx, dh = Math.hypot(p.x - a.x, p.y - a.y), d = Math.hypot(dh, dz);
      pin(p); const g = new THREE.BufferGeometry().setFromPoints([a, p]); const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xc8553d, depthTest: false })); ln.renderOrder = 12; pinLayer.add(ln);
      mA.done = true; M.lastMeasure = { d, dh, dz };
      const far = v => v >= 1000 ? (v / 1000).toFixed(2) + ' km' : v.toFixed(1) + ' m';
      note(a.clone().add(p).multiplyScalar(0.5), `<b>${far(dh)} on the plan</b><br>Slope ${dh ? Math.round(Math.abs(dz) / dh * 100) : 0} %, ${Math.abs(dz).toFixed(1)} m ${dz < 0 ? 'down' : 'up'}<br>${far(d)} in a straight line`);
    }
    requestRender(); return;
  }
  // With something open, a tap beside a building only closes it; a second tap on the selected building closes its card.
  clickT = setTimeout(() => {
    const b = pieceOf(at), open_ = noteOpen() || !!SEL;
    if (selectable(b)) return b === SEL ? select(null) : open(b, p, e);
    select(null); if (open_) return; if (!b) pin(p); note(p, b ? `<b>${titleHtml(b)}</b><br>${m1(heightOf(highest(b)))} m high` : infoAt(p), true);
  }, 260);
});
function open(b, p, e) { if (!selectable(b)) return; select(b, p); card(cardHtml(b, p), e); editUi(); }
renderer.domElement.addEventListener('dblclick', () => { clearTimeout(clickT); if (lining && lining.pts) return closeOutline(); select(null); }, { capture: true });
addEventListener('keydown', e => {
  if (e.key === 'Enter' && lining && lining.pts && !e.target.closest('input,button')) return closeOutline();
  if (e.key === 'Escape') { if (lining) return stopLine(); select(null); if (measuring) $('measureBtn').click(); if (picking) pickMode(false, true); }
});

// ---------- Building heights by hand: click a building, drag its arrow or type metres or floors ----------
// ED.h: building id (gid, from its outline) → height in metres from its base to the roof. A Rebuild of the same site
// (centre within 50 m) keeps the edits of the buildings whose ids match; a new site clears them. The project file and
// the link carry them (bh=id-height_id-height). Every export reads the buildings' z0 / z1, so edits reach all of them.
export const ED = { site: null, h: new Map() };
export let SEL = null, SEL_P = null;
// selectable: a click selects it (and the print picking takes it); editable: its height can be changed by hand, which
// a building made of several pieces cannot (its pieces would no longer fit together), whatever its name.
export const selectable = b => !!(b && b.gid && !b.wall && !b.bridge);
const multiPiece = b => !!(b && b.grp && b.grp.pieces.length > 1 && !(ofForm(b) && b.grp.pieces.every(p => p.form === b.form)));   // (the pieces of an estimated form change together)
const firstH = b => (ofForm(b) ? b.form.h : b.h0);
export const editable = b => selectable(b) && !b.model && !multiPiece(b);
export const sameSite = (a, b) => !!(a && b) && Math.hypot((a.lat - b.lat) * ATUtm.mpd(a.lat)[1], (a.lng - b.lng) * ATUtm.mpd(a.lat)[0]) < 50;
const floorH = () => +$('bFloorH').value || 3;
export const fmtH = h => String(+h.toFixed(1));
export function applyEdits() {   // edited buildings take their height, the others their own
  if (!M) return 0; let n = 0;
  M.buildings.forEach(b => {
    if (!editable(b)) return;
    if (b.h0 == null) { b.h0 = b.height || b.z1 - b.z0; b.z10 = b.z1; }
    const h = ED.h.get(b.gid);
    if (ofForm(b)) { const k = h != null ? h / b.form.h : 1; b.form.now = k * b.form.h; b.height = b.h0 * k; b.z1 = b.zm + (b.z10 - b.zm) * k; b.edited = h != null; n += b.edited; return; }
    if (h != null) { b.height = h; b.z1 = b.z0 + h; b.edited = true; n++; } else { b.height = b.h0; b.z1 = b.z10; b.edited = false; }
  });
  return n;
}
export const editedCount = () => M ? new Set(M.buildings.filter(b => b.edited).map(b => b.gid)).size : 0;   // by id: an outline mapped twice is one building
const step1 = (id, l, name, a, b, k, unit) => `<div class="fld"><span>${l}</span><span class="step"><button type="button" data-dh="${-k}" aria-label="${a}" data-notip>−</button><input class="num" id="${id}" type="number" ${id === 'beM' ? 'min="1" max="400" step="0.1" inputmode="decimal"' : 'min="1" max="130" step="1" inputmode="numeric"'} aria-label="${name}"><button type="button" data-dh="${k}" aria-label="${b}" data-notip>+</button><i>${unit}</i></span></div>`;
function cardHtml(b, p) {
  const t = titleHtml(b), link = b.mine ? null : linkOf(b), own = editable(pieceOf(b)), h = heightOf(highest(b));
  return (phone() ? `<button type="button" class="back" data-be="close" aria-label="Close this building" data-notip>${ic('back')}<span>${t}</span></button>` : `<div class="t"><h3>${t}</h3><button type="button" class="ib" data-be="close" aria-label="Close" data-notip>${ic('x')}</button></div>`) + `<p class="soft">${kindLine(b)}${own ? '' : `, ${m1(h)} m high`}</p>` +
    (own ? step1('beM', 'Height', 'Height', 'One metre lower', 'One metre higher', 1, 'm') + step1('beF', 'Floors', 'Floors', 'One floor less', 'One floor more', floorH(), '') : '') + `<div id="bform">${formFields(b)}</div>` + (own ? `<div id="bback" hidden><button type="button" class="btn qt" id="beUndo">${ic('undo')}Undo</button><button type="button" class="btn qt" id="beReset">${ic('reset')}Reset height</button></div>` : '') + (b.mine ? '<button type="button" class="link" id="beOff">Take it off the model</button>' : '') + offerFor(b) +
    `<p class="soft" id="bsrc">${heightSource(highest(b))}</p><ul class="facts">${factsOf(b, p)}</ul>` + (link ? `<a class="btn qt wide" id="beLink" href="${escH(link.url)}" target="_blank" rel="noopener">${link.text}</a>` : '');
}
// The card follows the selected building (a field being typed in keeps its text).
function editUi() {
  const el = $('vInfo'); if (el.hidden || !SEL || PIN) return;
  $('bsrc').textContent = heightSource(highest(SEL)); if (SEL_P) el.querySelector('.facts').innerHTML = factsOf(SEL, SEL_P);
  const h = heightOf(SEL), m = $('beM'), f = $('beF'); if (!m) return;
  if (document.activeElement !== m) m.value = fmtH(h);
  if (document.activeElement !== f) f.value = Math.max(1, Math.round(h / floorH()));
  const last = did[did.length - 1], none = !last || last[2]; $('beUndo').hidden = none; $('beReset').hidden = !SEL.edited; $('bback').hidden = none && !SEL.edited;
}
export function select(b, p = null) {
  SEL = b || null; SEL_P = b ? p : null;
  if (!b) { $('vInfo').hidden = true; PIN = null; app.classList.remove('card'); if (!measuring) clearPins(); }
  selOutline(); requestRender();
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
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  const face = { color: 0xe58f78, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: [clip] }; selLayer.add(new THREE.Mesh(g, lineLook() ? new THREE.MeshBasicMaterial(face) : new THREE.MeshStandardMaterial({ ...face, roughness: 1 })));
  const col = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c8553d';
  const ln = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true }));
  ln.renderOrder = 11; selLayer.add(ln);
}
function roofPoint(b) {   // the middle of the roof, in the view's units (heights exaggerated under the roof only)
  if (ofForm(b)) b = b.grp.pieces.filter(p => p.form === b.form).reduce((a, p) => (p.z1 > a.z1 ? p : a));
  const c = ATTerrain.interiorPoint(b.outer) || b.outer[0]; return new THREE.Vector3(c[0], c[1], levelsOf(b, VX()).top);
}
// The arrow stands on the selected roof (not in plan, where up and down cannot be seen).
export function placeArrow() {
  placeNote(); const a = $('bArrow'); if (!a || !M) { if (a) a.hidden = true; return; }   // (M first: the first frame comes before SEL exists)
  const show = !!(SEL && editable(SEL) && parts.buildings && parts.buildings.visible && segVal('view') !== 'plan' && !measuring && JOB !== 'place' && !laserOn());
  if (!show) { a.hidden = true; return; }
  const s = roofPoint(SEL).project(camera), r = renderer.domElement;
  if (s.z > 1 || Math.abs(s.x) > 1.05 || Math.abs(s.y) > 1.05) { a.hidden = true; return; }
  a.hidden = false; a.style.left = ((s.x + 1) / 2 * r.clientWidth).toFixed(1) + 'px'; a.style.top = ((1 - s.y) / 2 * r.clientHeight).toFixed(1) + 'px';
}
// After an edit: the buildings again, the outline; light: while dragging (the rest when it ends).
function edited(light = false) {
  if (!M) return;
  applyEdits(); if (light) mineLook();
  if (!light) marksAgain(); if (parts.buildings) { const g = parts.buildings.geometry; parts.buildings.geometry = buildingGeometry(); g.dispose(); edges(); if (!light) nameHouses(); }
  selOutline();
  if (!light) {
    M.sw = {};   // the sun and wind maps see the new heights
    if (segVal('view') === 'section') section();
    if (['sunh', 'irr', 'wind'].includes($('mapOn').value)) repaint();
    report(); queueHash();
  }
  editUi(); requestRender();
}
// Every change of a height is one step that Undo takes back, whatever is selected by then.
const state = () => ({ h: [...ED.h], f: [...FORM.of], mine: $('mine').value, ready: $('ready').value });
const putAll = s => { ED.h = new Map(s.h); FORM.of = new Map(s.f); reform(); if ($('ready').value !== s.ready) { select(null); $('ready').value = s.ready; readyAgain(); } if ($('mine').value !== s.mine) { select(null); $('mine').value = s.mine; if (placeMine()) againTrees(); } edited(); };
// After another choice of a form: the buildings with it; the card stays open on the same one.
function reform() {
  const was = M && M.trees; if (!placeForms()) return; const id = SEL && SEL.gid; placeReady(); placeMine(); if (M.trees !== was) againTrees(); if (!SEL) return;
  const b = M.buildings.find(x => x.gid === id && selectable(x)); if (!b) return select(null); SEL = pieceOf(b); redraw();
}
function redraw() { const el = $('bform'), c = $('vInfo'); if (!el || PIN) return; el.innerHTML = formFields(SEL); keepOff(c); }
// The card never lies over the view bar, also when it grows while it is open (its height is limited in the stylesheet).
function keepOff(c) { if (!phone() && !PIN && !c.hidden) c.style.top = Math.max(8, Math.min(stage.clientHeight - c.offsetHeight - 80, parseFloat(c.style.top) || 8)) + 'px'; }
new ResizeObserver(() => keepOff($('vInfo'))).observe($('vInfo'));
export function setForm(gid, code) {
  const was = state(); if (code) FORM.of.set(gid, code); else FORM.of.delete(gid); if (JSON.stringify(was) === JSON.stringify(state())) return;
  reform(); edited(); stepped(was, null, true);
}
function stepped(was, b, choice) {
  const now = state(); if (JSON.stringify(was) === JSON.stringify(now)) return;
  const back = list => () => { putAll(list); if (b && SEL !== b) { const c = M.buildings.find(x => x.gid === b.gid); if (c) msg(`${titleOf(c)} is ${m1(heightOf(c))} m high again.`, '', { ic: 'undo', id: 'height' }); } };
  step(back(was), back(now), choice); editUi(); syncSoon();
}
export function setHeight(b, h, push = true, floors = 0) {   // push: a step of its own; false while the arrow is dragged
  if (!editable(b) || !Number.isFinite(h)) return;
  h = Math.round(Math.min(400, Math.max(1, h)) * 10) / 10; const was = state();
  if (b.mine) mineHeight(h, floorH(), floors); else if (firstH(b) != null && Math.abs(h - firstH(b)) < 0.06) ED.h.delete(b.gid); else ED.h.set(b.gid, h);
  if (JSON.stringify(was) === JSON.stringify(state())) return editUi();   // no change (Enter, then the field's own change)
  edited(!push); if (push) stepped(was, b);
}
export const undoEdit = undo;
function resetEdit(b) { if (!b || !ED.h.has(b.gid)) return; const was = state(); ED.h.delete(b.gid); edited(); stepped(was, b); }
export function resetEdits() { if (!ED.h.size) return; const was = state(); ED.h.clear(); edited(); stepped(was); }
$('vInfo').addEventListener('change', e => {
  if (!SEL) return;
  if (/^bf/.test(e.target.id)) { const id = SEL.gid, el = e.target.id; setForm(id, formCode($('bform'), SEL)); if ($(el)) $(el).focus(); return; }
  if (e.target.id === 'beM') setHeight(SEL, +e.target.value);
  if (e.target.id === 'beF') setHeight(SEL, Math.round(+e.target.value) * floorH(), true, Math.round(+e.target.value));
  e.target.blur(); editUi();
});
$('vInfo').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.dispatchEvent(new Event('change', { bubbles: true })); if (e.key !== 'Escape') e.stopPropagation(); });
$('vInfo').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.be) select(null); else if (b.id === 'beUndo') { undo(); editUi(); } else if (b.id === 'beReset') resetEdit(SEL); else if (b.id === 'beOff') setMine(''); else if (b.dataset.dh && SEL) setHeight(SEL, heightOf(SEL) + +b.dataset.dh); else if (b.dataset.stage) { select(null); setForm(b.dataset.stage, ''); }
});
// Dragging the arrow: up is taller. The roof follows the pointer when close; far away at most half a metre a pixel.
$('bArrow').addEventListener('pointerdown', e => {
  if (!SEL || e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const a = $('bArrow'), b = SEL, r = renderer.domElement, p0 = roofPoint(b), s0 = p0.clone().project(camera), s1 = p0.clone().add(new THREE.Vector3(0, 0, 1)).project(camera);
  const ppm = Math.max(2, Math.abs(s1.y - s0.y) / 2 * r.clientHeight), h0 = heightOf(b), y0 = e.clientY, was = state();
  let moved = false;
  a.setPointerCapture(e.pointerId); a.classList.add('on');
  const move = ev => {
    const h = Math.round(Math.max(1, h0 + (y0 - ev.clientY) / ppm) * 2) / 2;   // half metres while dragging
    if (!moved && Math.abs(ev.clientY - y0) < 2) return;
    moved = true;
    if (h !== heightOf(b)) setHeight(b, h, false);
  };
  const up = () => { a.removeEventListener('pointermove', move); a.removeEventListener('pointerup', up); a.removeEventListener('pointercancel', up); a.classList.remove('on'); if (moved) { edited(); stepped(was, b); } };
  a.addEventListener('pointermove', move); a.addEventListener('pointerup', up); a.addEventListener('pointercancel', up);
});
$('bArrow').addEventListener('keydown', e => { const k = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (k && SEL) { e.preventDefault(); setHeight(SEL, heightOf(SEL) + k); } });
$('secPos').addEventListener('input', () => { section(); requestRender(); });
// Cut the model with a vertical plane and close the cut with a section face (ground and buildings).
export function section() {
  if (!M) return;
  const F = cutFrame(), { a, t, q } = F, vx = VX(), T = M.T, st = sty(), far = 4 * M.half + F.u1;
  clip.normal.set(q[0], q[1], 0); clip.constant = -(a[0] * q[0] + a[1] * q[1]);   // what lies behind the cut stays
  disposeGroup(parts.cut);
  const P = [], zb = -M.plinth, n = 400;   // the whole plane is closed, also beside the ends of a drawn line
  for (const [q0, q1] of onModel(F.at(-far, 0), F.at(far, 0))) for (let i = 0; i < n; i++) {   // the pieces inside the area
    const on = k => [q0[0] + (q1[0] - q0[0]) * k / n, q0[1] + (q1[1] - q0[1]) * k / n], pa = on(i), pb = on(i + 1);
    const za = (ATTerrain.at(T, pa[0], pa[1]) - M.zRef) * vx, zb2 = (ATTerrain.at(T, pb[0], pb[1]) - M.zRef) * vx;
    P.push(pa[0], pa[1], zb, pb[0], pb[1], zb, pb[0], pb[1], zb2, pa[0], pa[1], zb, pb[0], pb[1], zb2, pa[0], pa[1], za);
  }
  // Buildings: the cut line through each footprint gives intervals; each interval is a rectangle from base to roof.
  M.buildings.forEach(b => {
    const { foot: z0, top: z1 } = levelsOf(b, vx);
    const loops = b.lod2 && b.outer.some(p => F.d(p) > 0) && b.outer.some(p => F.d(p) < 0) ? cutLoops(buildingTris(b, vx), F) : [];   // a dome or a roof: its own shape
    if (loops.length && loops.every(r => r.length > 2)) { loops.forEach(r => ATModel.cap([r], 0, true).forEach(t => t.forEach(([u, z]) => { const A = F.at(u, 0); P.push(A[0], A[1], z); }))); return; }
    spans(b, F).forEach(([l, r]) => { const A = F.at(l, 0), B = F.at(r, 0); P.push(A[0], A[1], z0, B[0], B[1], z0, B[0], B[1], z1, A[0], A[1], z0, B[0], B[1], z1, A[0], A[1], z1); });
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: isDark() ? 0xd8d3c8 : st.section, side: THREE.DoubleSide }));
  mesh.position.set(q[0] * 0.02, q[1] * 0.02, 0); parts.cut.add(mesh);
  if (F.free) lineOnGround(F);
}
// The drawn line on the ground, with a pin at each end; A stands on the left.
function lineOnGround(F) {
  const n = 120, p = Array.from({ length: n + 1 }, (_, i) => { const [x, y] = F.at(F.u1 * i / n, 0); return new THREE.Vector3(x, y, (ATTerrain.at(M.T, x, y) - M.zRef) * VX()); });
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: 0xc8553d, depthTest: false })); l.renderOrder = 11; parts.cut.add(l);
  [p[0], p[n]].forEach(at => { const s = pin(at); s.removeFromParent(); parts.cut.add(s); });
}
// Drawing the line of the cut: the view turns to the plan, and two clicks give the start and the end.
export let lining = null;
export function drawCut() {
  if (!M) return; if (measuring) $('measureBtn').click(); select(null); clearPins(); lining = {}; setView('plan'); stage.classList.add('measuring');
  msg(phone() ? 'Tap where the section starts.' : 'Click where the section starts.', phone() ? 'Then tap where it ends. Both may lie beside the model.' : 'Then click where it ends. Both may lie beside the model. You will look to the left of this line.', { ic: 'layers', id: 'line' }); requestRender();
}
function linePoint(p) {
  if (lining.pts) return corner(p);
  if (!lining.a) { lining.a = p.clone(); pin(p); clearMsg('line'); note(p, phone() ? 'Now tap where the section ends.' : 'Now click where the section ends.'); return; }
  // Only the part over the model is kept: the line may start and end beside it.
  const a = lining.a, on = onModel([a.x, a.y], [p.x, p.y]); if (!on.length) { note(p, 'The line has to cross the model.'); return; }
  const s = on[0][0], t = on[on.length - 1].at(-1); if (Math.hypot(t[0] - s[0], t[1] - s[1]) < SHORTEST) { note(p, `The line has to cross at least ${SHORTEST} m of the model.`); return; }
  $('secPos').value = 0; $('secFlip').value = ''; $('secLine').value = [...s, ...t].map(v => v.toFixed(1)).join(); endLine(); setView('section'); $('secLine').dispatchEvent(new Event('change', { bubbles: true })); syncSoon();
}
const endLine = () => { lining = null; clearPins(); clearMsg('line'); $('vInfo').hidden = true; stage.classList.remove('measuring'); };
// Another button or Esc: back to the line there was, or to the cut from west to east. to: the view that comes is another one.
// (the button of the view goes with it: the drawing may have begun in another one)
const backTo = v => { document.querySelectorAll('#view button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); setView(v); };
export function stopLine(to) { if (!lining) return; const own = lining.pts && lining.from; endLine(); if (own) { if (!to) backTo(own); syncSoon(); return; } if (segVal('secDir') === 'line' && !lineOf()) document.querySelectorAll('#secDir button').forEach(b => b.classList.toggle('on', b.dataset.v === 'ns')); if (!to) setView('section'); syncSoon(); }
// Another place was built: the line belongs to the old one.
export function forgetLine() { stopLine(true); $('secLine').value = ''; $('secFlip').value = ''; if (segVal('secDir') === 'line') document.querySelectorAll('#secDir button').forEach(b => b.classList.toggle('on', b.dataset.v === 'ns')); }
$('secFlipGo').addEventListener('click', () => { $('secFlip').value = $('secFlip').value ? '' : '1'; setView('section'); $('secFlip').dispatchEvent(new Event('change', { bubbles: true })); });
// ---------- Your own building: its corners are clicked in the plan, one after the other ----------
export function drawMine() {
  if (!M) return; if (measuring) $('measureBtn').click(); stopLine(true); select(null); clearPins(); const v = segVal('view'); lining = { pts: [], from: ['persp', 'iso'].includes(v) ? v : 'persp' }; setView('plan'); stage.classList.add('measuring');
  msg(phone() ? 'Tap the corners of your building.' : 'Click the corners of your building.', 'Go around it, one corner after the other. Corners that are almost square become square.', { ic: 'layers', id: 'line' }); requestRender();
}
function corner(p) {
  const L = lining.pts, xy = squareTo(L, [p.x, p.y]), px = q => { const s = new THREE.Vector3(q[0], q[1], p.z).project(camera); return [s.x * stage.clientWidth / 2, s.y * stage.clientHeight / 2]; }, close = q => { const a = px(q), b = px([p.x, p.y]); return Math.hypot(a[0] - b[0], a[1] - b[1]) < (phone() ? 22 : 12); };
  if (L.length > 2 && close(L[0])) return closeOutline(); if (L.length && close(L[L.length - 1])) return;
  if (Math.abs(xy[0]) > M.half || Math.abs(xy[1]) > M.half || !inCut(...xy)) return note(p, 'This corner is outside the area.');
  L.push(xy); if (L.length < 3) clearMsg('line'); clearPins(); const V = L.map(([x, y]) => new THREE.Vector3(x, y, (ATTerrain.at(M.T, x, y) - M.zRef) * VX() + 60)); V.forEach(v => pin(v));
  if (V.length > 1) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(V.length > 2 ? [...V, V[0]] : V), new THREE.LineBasicMaterial({ color: 0xc8553d, depthTest: false })); l.renderOrder = 12; pinLayer.add(l); }
  const n = L.length, side = n > 1 ? m1(Math.hypot(xy[0] - L[n - 2][0], xy[1] - L[n - 2][1])) + ' m' : '';
  note(V[n - 1], `${side ? `<b>${side}</b><br>` : ''}Now ${phone() ? 'tap' : 'click'} the next corner.`);
  if (n === 3) msg('Is the outline complete?', phone() ? 'Tap the first corner again, or press this button.' : 'Click the first corner again, or press this button.', { ic: 'layers', id: 'line', links: [['Finish the outline', closeOutline]] });
}
function closeOutline() {
  const L = lining && lining.pts; if (!L || L.length < 3) return;
  if (crosses(L) || Math.abs(ATTerrain.signedArea(L)) < 4) { lining.pts = []; clearPins(); $('vInfo').hidden = true; msg('This outline crosses itself.', 'Please go around the building again, one corner after the other.', { warn: 1, id: 'line' }); return; }
  const Lc = ATUtm.local(M.site), to = lining.from, old = mineOf(), h = old && old.from === 'd' ? old.h : 4 * floorH(); endLine(); backTo(to);
  setMine(mineText({ h, n: Math.max(1, Math.round(h / floorH())), from: 'd', polys: [{ outer: L.map(q => { const g = Lc.ll(q[0], q[1]); return [g.lat, g.lng]; }), holes: [] }] }));
  const b = mineIn()[0], r = stage.getBoundingClientRect(); if (!b) return; const c = ATTerrain.interiorPoint(b.outer) || b.outer[0];
  open(b, new THREE.Vector3(c[0], c[1], 0), { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); if (!phone()) $('beM').select();
}
// Your building anew, or none (''): one step that Undo takes back.
// The ready-made 3D models that stand in the model (ready.js), by their numbers; the ones that are not loaded yet follow.
function readyAgain() { const was = M.trees; placeReady(); placeMine(); if (parts.buildings && !lineLook()) { parts.buildings.material.side = sideOf(); parts.buildings.material.needsUpdate = true; } if (M.trees !== was) againTrees(); }
export function setReady(ids, push = true) {
  const was = state(), v = choiceOf(ids); if (push && was.ready === v) return; select(null); $('ready').value = v; readyAgain(); edited(); if (push) stepped(was); syncSoon();
}
export function setMine(v) { const was = state(); if (was.mine === v) return; select(null); $('mine').value = v; if (placeMine()) againTrees(); edited(); stepped(was); $('mine').dispatchEvent(new Event('change', { bubbles: true })); syncSoon(); }
