// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: your own files, the project file and the shared link. The list of parts is in ../app.js.
import './water.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, AREA, fitMap, M, PRINT, rad, segVal, setArea, setSite, site, SIZE } from './site.js';
import { decode, encode, extentOf, inCut, m2, sized, tooBig } from './area.js';
import { build, setPin } from './build.js';
import { ensureExtra } from './change.js';
import { camera, controls, disposeGroup, drawRose, stopMove, touched, requestRender, scene, setDay, updateSun, useSun, VX } from './view.js';
import { ED, fmtH, sameSite } from './inspect.js';
import { ha, repaint, report } from './report.js';
import { base, saveBlob } from './export.js';
import { laserInfo } from './laser.js';
import { scaleOptions } from './drawing.js';
import { buildSum, filesStep, foldSums, glDraw, placeWaits, sizeText } from './layout.js';
import { dlg, msg } from './frame.js';
import { FORM } from './forms.js';

// ---------- Your files: parcel boundary, reference model, underlay (read in the browser, never uploaded) ----------
export let PARCEL = null, REF = null, UNDER = null;
// The parcel in local metres around o; a ring is closed when it ends where it starts (or is a polygon of 3+ points
// from a polygon source).
export function parcelLocal(o) {
  if (!PARCEL) return null;
  const Lc = ATUtm.local(o), rings = PARCEL.rings.map(r => {
    let q = r.map(([la, lo]) => Lc.xy(la, lo)); const a = q[0], b = q[q.length - 1], closed = q.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
    if (closed) q = q.slice(0, -1); q.closed = closed || (PARCEL.polygon && q.length >= 3); return q;
  });
  const area = rings.filter(r => r.closed).reduce((a, r) => a + Math.abs(ATTerrain.signedArea(r)), 0);
  return { name: PARCEL.name, rings, area };
}
// The parcel another tool loaded (ATools.getParcel), when it lies within 2 km of the site.
(() => { const sp = ATools.getParcel(); if (!sp || !sp.rings || !sp.rings[0]) return; const p0 = sp.rings[0][0], s0 = site;
  if (Math.hypot((p0[0] - s0.lat) * ATUtm.mpd(s0.lat)[1], (p0[1] - s0.lng) * ATUtm.mpd(s0.lat)[0]) < 2000) { PARCEL = { name: sp.name, rings: sp.rings, polygon: true }; setTimeout(() => { $('parcelNote').textContent = `${sp.name || 'Parcel'} (from the other tools).`; filesUi(); }, 0); } })();
function filesUi() { $('filesClear').hidden = !(PARCEL || REF || UNDER || OWN); $('ownParcel').hidden = !PARCEL; $('ownBox').hidden = !OWN; $('refBox').hidden = !REF; $('undBox').hidden = !UNDER; filesStep(); }
$('fParcel').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; reading('parcelNote', 'ownParcel', f);
  try {
    PARCEL = await ATImport.boundary(f, M ? M.site : site); PARCEL.polygon = true;   // a parcel closes on itself
    ATools.setParcel({ name: f.name.replace(/\.\w+$/, ''), rings: PARCEL.rings, source: 'file' });   // shared with Zoning, Section, Sun Study
    const P = parcelLocal(M ? M.site : site), h = (M ? M.half : SIZE / 2), out = P.rings.every(r => r.every(([x, y]) => Math.abs(x) > h || Math.abs(y) > h || (M && M.area && !inCut(x, y))));
    $('parcelNote').textContent = `${f.name}: ${P.rings.length} outline${P.rings.length === 1 ? '' : 's'}${P.area ? ', ' + ha(P.area) : ''}.` + (out ? ' The parcel is outside the area. Choose the place where the parcel is, or check the coordinates in the file.' : '');
    if (M) { M.parcel = P; repaint(); report(); }
  } catch (err) { PARCEL = null; unread(f, err); }
  filesUi();
});
// Your own building outlines (GeoJSON, KML, KMZ, DXF): read in the browser, kept in OWN as [lat, lng] rings with the height or
// levels the file gives. At the build they become map elements tagged as yours, so every rule that works on buildings
// (heights, roofs, the coverage check, laser, print, exports) works on them. Map buildings under one of yours are left
// out, or every map building when "Use only my file" is on.
export let OWN = null, OWN_FILE = null;
export { isOwn } from './shape.js';
// What the file gave, and what the last build did with it.
export function ownNoteText() {
  if (!OWN) return '';
  const n = OWN.items.length, built = M && M.from && M.from.ownBuildings != null;
  const lines = [`${OWN.name}: ${n.toLocaleString('en-US')} building outline${n === 1 ? '' : 's'}.`, OWN.crs.text];
  if (built && M.from.ownBuildings === 0) lines.push('None of them lies inside the area. Choose another kind of coordinates below, or move the site to where the file is.');
  else if (built) { const d = M.from.ownDropped, mb = `${d.toLocaleString('en-US')} map building${d === 1 ? '' : 's'}`;
    lines.push(`${M.from.ownBuildings.toLocaleString('en-US')} lie inside the area and are in the model; ${$('ownOnly').checked ? `${mb} ${d === 1 ? 'was' : 'were'} left out because only your file is used` : `${mb} under them ${d === 1 ? 'was' : 'were'} left out`}.`); }
  else lines.push(M ? 'They will be in the model after you build it again.' : 'They are used when the model is built.');
  return lines.join(' ');
}
async function loadOwn(f) {
  reading('ownNote', 'ownBox', f);
  try {
    const r = await ATImport.buildings(f, M ? M.site : site, { crs: $('ownCrs').value });
    const r7 = v => Math.round(v * 1e7) / 1e7;
    OWN = { name: f.name, crs: r.crs, items: r.items.map(it => ({ ...it, rings: it.rings.map(q => q.map(([a, b]) => [r7(a), r7(b)])) })) }; OWN_FILE = f;
    msg(`${r.items.length.toLocaleString('en-US')} building outlines were read.`, f.name);
  } catch (err) { OWN = null; OWN_FILE = null; $('ownNote').textContent = err.why || 'The file could not be read: ' + err.message; unread(f, err); filesUi(); return; }
  $('ownNote').textContent = ownNoteText(); filesUi(); ownChanged();
}
// A quick rebuild: the ground and every other answer already loaded are kept.
function ownChanged() { if (M && !$('build').disabled) build({ redo: new Set(), stay: true }); else $('ownNote').textContent = ownNoteText(); }
$('fOwn').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadOwn(f); });
$('ownCrs').addEventListener('change', () => { if (OWN_FILE) loadOwn(OWN_FILE); });
$('ownOnly').addEventListener('change', () => { if (OWN) ownChanged(); });
export function clearOwn() { OWN = null; OWN_FILE = null; $('fOwn').value = ''; $('ownOnly').checked = false; $('ownNote').textContent = 'Your building outlines replace the buildings of the map in the same place. If the file has a field called height, levels or floors, the heights are read from it.'; filesUi(); ownChanged(); }
// The cadastral parcel at the site centre from the national parcel service (TKGM in Türkiye), read live on request.
$('tkgmBtn').addEventListener('click', async () => {
  const a = ATOpen.national(site).find(n => n.parcel); if (!a) return;
  $('parcelNote').textContent = 'Asking TKGM for the parcel in the middle of the area…'; $('ownParcel').hidden = false;
  try {
    const p = await a.parcel(site.lat, site.lng);
    PARCEL = { name: p.name, rings: p.rings, polygon: true, source: 'tkgm', credit: p.credit };
    ATools.setParcel({ name: p.name, rings: p.rings, source: 'tkgm' });   // shared with Zoning, Section, Sun Study
    $('parcelNote').textContent = `TKGM parcel ${p.name}${p.place ? ', ' + p.place : ''}${p.area ? ', ' + p.area.toLocaleString('en-US') + ' m²' : ''}${p.use ? ' (' + p.use + ')' : ''}. This is the parcel in the middle of the area. Move the site to get another one. Check it on parselsorgu.tkgm.gov.tr.`;
    if (M) { M.parcel = parcelLocal(M.site); repaint(); report(); }
  } catch (e) { msg('The parcel could not be read from TKGM.', e.why || 'Try again in a minute.', { warn: 1 }); }
  filesUi();
});
// Reference model: OBJ and glTF through three.js loaders, Rhino through rhino3dm (meshes, and the render meshes of
// polysurfaces and extrusions). Far-off coordinates (UTM, or a CAD origin) are moved to the site centre.
const refRoot = new THREE.Group(); scene.add(refRoot);
// Measured tree heights read the open copy on Source Cooperative; a proxy (assets/atools.js or ?chm=<address>) is used
// instead when one is set, and the switch says so.
if (ATools.chmProxy()) $('chmLabel').title = 'Meta and WRI Global Canopy Height v2, 1 m, read through your proxy (' + ATools.chmProxy() + ')';
export async function loadRef(f) {
  const ext = f.name.toLowerCase().split('.').pop(), buf = await f.arrayBuffer(), mat = new THREE.MeshStandardMaterial({ color: '#d98f6a', roughness: 0.8, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  let obj = new THREE.Group(), unit = 1, upY = false, note = '';
  if (ext === 'obj') { const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'); obj = new OBJLoader().parse(new TextDecoder().decode(buf)); upY = true; }
  else if (ext === 'glb' || ext === 'gltf') { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); obj = (await new GLTFLoader().parseAsync(buf, '')).scene; upY = true; }
  else if (ext === '3dm') {
    const rh = await ATExport.rhino(), doc = rh.File3dm.fromByteArray(new Uint8Array(buf)); if (!doc) throw Object.assign(new Error('3dm'), { why: 'The .3dm file could not be read.' });
    unit = { [rh.UnitSystem.Millimeters.value]: 0.001, [rh.UnitSystem.Centimeters.value]: 0.01, [rh.UnitSystem.Meters.value]: 1, [rh.UnitSystem.Kilometers.value]: 1000, [rh.UnitSystem.Feet.value]: 0.3048, [rh.UnitSystem.Inches.value]: 0.0254 }[doc.settings().modelUnitSystem.value] || 1;
    const loader = new THREE.BufferGeometryLoader(), objs = doc.objects(); let skipped = 0;
    for (let i = 0; i < objs.count; i++) {
      const g = objs.get(i).geometry(), t = g.objectType, meshes = [];
      if (t === rh.ObjectType.Mesh) meshes.push(g);
      else if (t === rh.ObjectType.Brep) { const fs = g.faces(); for (let k = 0; k < fs.count; k++) { const m = fs.get(k).getMesh(rh.MeshType.Any); if (m) meshes.push(m); } }
      else if (t === rh.ObjectType.Extrusion) { const m = g.getMesh(rh.MeshType.Any); if (m) meshes.push(m); }
      if (!meshes.length && (t === rh.ObjectType.Brep || t === rh.ObjectType.Extrusion)) skipped++;
      meshes.forEach(m => { try { obj.add(new THREE.Mesh(loader.parse(m.toThreejsJSON()), mat)); } catch (e) { skipped++; } });
    }
    if (skipped) note = ` ${skipped} ${skipped === 1 ? 'polysurface is missing, because it has no render mesh. Shade it' : 'polysurfaces are missing, because they have no render meshes. Shade them'} in Rhino before you save, or export a mesh.`;
  } else throw Object.assign(new Error('type'), { why: 'Use .3dm, .obj or .glb.' });
  obj.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = o.receiveShadow = true; } });
  const inner = new THREE.Group(); inner.add(obj);
  if (upY) obj.rotation.x = Math.PI / 2;
  obj.scale.multiplyScalar(unit); obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj); if (bb.isEmpty()) throw Object.assign(new Error('empty'), { why: 'The model has no meshes to show.' });
  const c = bb.getCenter(new THREE.Vector3()), far = Math.hypot(c.x, c.y) > 5000;
  if (far) { obj.position.x -= c.x; obj.position.y -= c.y; }
  obj.position.z -= bb.min.z;
  const zc = M ? ATTerrain.at(M.T, far ? 0 : c.x, far ? 0 : c.y) : 0;
  $('refX').value = 0; $('refY').value = 0; $('refZ').value = (far || bb.min.z < (M ? M.T.min - 50 : -1e9) || bb.min.z > (M ? M.T.max + 500 : 1e9)) ? zc.toFixed(1) : bb.min.z.toFixed(1); $('refR').value = 0; $('refS').value = 1; $('refUp').value = upY ? 'y' : 'z';
  return { obj, inner, upY, name: f.name, size: bb.getSize(new THREE.Vector3()).multiplyScalar(1), far, note };
}
export function placeRef() {
  if (!REF) return;
  const vx = VX(), zRef = M ? M.zRef : 0, up = $('refUp').value === 'y';
  if (up !== REF.upY) { REF.obj.rotation.x = up ? Math.PI / 2 : 0; REF.upY = up; }
  refRoot.position.set(+$('refX').value || 0, +$('refY').value || 0, ((+$('refZ').value || 0) - zRef) * vx);
  refRoot.rotation.z = (+$('refR').value || 0) * rad; const sc = +$('refS').value || 1; refRoot.scale.set(sc, sc, sc * vx);
  requestRender();
}
$('fRef').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  reading('refNote', 'refBox', f);
  try {
    if (REF) { refRoot.remove(REF.inner); disposeGroup(REF.inner); }
    REF = await loadRef(f); refRoot.add(REF.inner); placeRef();
    $('refNote').textContent = `${f.name}: ${REF.size.x.toFixed(0)} × ${REF.size.y.toFixed(0)} × ${REF.size.z.toFixed(0)} m${REF.far ? ', moved from far-off coordinates to the site centre' : ''}. It is shown only in the view and is not in the downloads.${REF.note}`;
  } catch (err) { console.error(err); REF = null; unread(f, err); }
  filesUi();
});
['refX', 'refY', 'refZ', 'refR', 'refS', 'refUp'].forEach(id => $(id).addEventListener('input', placeRef));
$('refUp').addEventListener('change', placeRef);
$('fUnder').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { UNDER = await ATImport.underlay(f); $('undNote').textContent = f.name; $('undW').value = M ? 2 * M.half : SIZE; $('undX').value = 0; $('undY').value = 0; $('undR').value = 0; repaint(); }
  catch (err) { UNDER = null; unread(f, err); }
  filesUi();
});
$('undOp').addEventListener('input', () => { $('undOpV').textContent = Math.round(100 * $('undOp').value) + '%'; repaint(); });
['undX', 'undY', 'undW', 'undR'].forEach(id => $(id).addEventListener('input', repaint));
// Takes one file off the model ('parcel', 'outl', 'ref', 'plan'), or all of them.
export function removeFile(k) {
  const is = x => !k || k === x, hadOwn = is('outl') && !!OWN;
  if (is('parcel')) { PARCEL = null; $('fParcel').value = ''; $('parcelNote').textContent = ''; if (M) M.parcel = null; }
  if (is('outl')) { OWN = null; OWN_FILE = null; $('fOwn').value = ''; $('ownNote').textContent = ''; $('ownOnly').checked = false; }
  if (is('ref')) { if (REF) { refRoot.remove(REF.inner); disposeGroup(REF.inner); } REF = null; $('fRef').value = ''; $('refNote').textContent = ''; }
  if (is('plan')) { UNDER = null; $('fUnder').value = ''; }
  if (M && (is('parcel') || is('plan'))) { repaint(); report(); } filesUi(); requestRender(); if (hadOwn) ownChanged();
}
$('filesClear').addEventListener('click', () => removeFile());
// Add your own file: one button for every kind. The site asks what is in it when the ending does not tell.
const KINDS = { parcel: ['Parcel boundary', '.kml .kmz .geojson .dxf', 'fParcel'], outl: ['Building outlines', '.geojson .kml .kmz .dxf', 'fOwn'], ref: ['Reference model', '.3dm .obj .glb', 'fRef'], plan: ['Plan to lay on the ground', '.pdf .png .jpg', 'fUnder'] };
let waiting = null;
export function takeFile(k) { if (!waiting) return; const d = new DataTransfer(), el = $(KINDS[k][2]); d.items.add(waiting); waiting = null; el.files = d.files; el.dispatchEvent(new Event('change', { bubbles: true })); }
$('ownAdd').addEventListener('click', () => { $('fAny').value = ''; $('fAny').click(); });
$('fAny').addEventListener('change', e => {
  waiting = e.target.files[0]; if (!waiting) return; const x = waiting.name.toLowerCase().split('.').pop();
  if (['3dm', 'obj', 'glb', 'gltf'].includes(x)) return takeFile('ref'); if (['pdf', 'png', 'jpg', 'jpeg', 'webp'].includes(x)) return takeFile('plan');
  if (!['kml', 'kmz', 'geojson', 'json', 'dxf'].includes(x)) { waiting = null; return msg('This kind of file cannot be read.', 'Use .kml, .kmz, .geojson, .dxf, .3dm, .obj, .glb, .pdf, .png or .jpg.', { warn: 1 }); }
  dlg(`<h2>What is in your file?</h2><p class="soft"></p>${['parcel', 'outl'].map(k => `<button type="button" class="btn qt" data-close data-own="${k}" data-notip style="justify-content:space-between">${KINDS[k][0]}<small>${k === 'parcel' ? 'the edge of your plot' : 'they replace the buildings of the map'}</small></button>`).join('')}<button type="button" class="btn" data-close>Cancel</button>`).querySelector('p').textContent = waiting.name;
});
function reading(note, card, f) { $(note).textContent = `Reading ${f.name}…`; $(card).hidden = false; }
function unread(f, err) { console.error(err); msg(`${f.name} could not be read.`, err.why || err.message, { warn: 1 }); }

// ---------- Work that would be lost: changed heights, picked buildings, your files, a drawn area ----------
// The page asks before it is closed while there is some that is in no saved project and in no copied link. A parcel is
// not lost: the browser keeps it for all the tools.
const workSig = () => JSON.stringify([[...ED.h], [...FORM.of], [...PRINT], OWN && OWN.name, UNDER && UNDER.name, REF && REF.name, AREA && AREA.t === 'poly' ? encode(AREA) : '', $('mine').value, $('ready').value]);
let safe = workSig();
export const saved = () => { safe = workSig(); };
export const unsaved = () => workSig() !== safe && workSig() !== NOTHING;
const NOTHING = JSON.stringify([[], [], [], null, null, null, '', '', '']);
addEventListener('beforeunload', e => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } });

// ---------- Project file (.atools-terrain) and shared link (#at=…): one state, two forms ----------
// The project file keeps everything, your parcel and underlay too; the link keeps the site, size, settings, scenes and
// camera, not your files (they cannot go in a URL).
const SETTINGS = ['dLod2', 'dRoofs', 'dRoofGuess', 'dBuild', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dHist', 'dPlaces', 'rPads', 'rBench', 'water', 'mapOn', 'under', 'cInt', 'slrSel', 'chgFrom', 'chgTo', 'vx', 'satSrc',
  'sBuild', 'sTrees', 'sRoads', 'sWater', 'sFlow', 'sMetro', 'sGap', 'ownOnly', 'sShade', 'sShadow', 'sLabels', 'sGrid', 'sPaths', 'sunTime', 'season', 'secPos', 'bDefH', 'bFloorH', 'xCrs', 'xVec', 'xTree', 'xStl', 'xVx', 'xBase', 'xFrame', 'xFrameText', 'xFrameScale', 'xFrameNorth', 'xLetters', 'xWaterIn', 'xHatch', 'xGeom', 'pWhat', 'pNames', 'secN', 'secPlan', 'secLine', 'secFlip', 'secDeep', 'secDims', 'mine', 'ready', 'sunOn', 'pFile', 'pPaper', 'pOrient', 'pOwn', 'pScale',
  'lThinB', 'lThinW', 'lSheet', 'lSheetW', 'lSheetH', 'lScale', 'lThick', 'lVx', 'lBld', 'lRoad', 'lNum', 'lNumText', 'lHollow', 'lRim', 'lNest', 'lBTurn', 'lGap', 'lSeaOn', 'lHatch', 'lExpBld', 'lMarks', 'lBase', 'lBaseThick', 'lBaseSheet', 'lBaseSheetW', 'lBaseSheetH',
  'lMake', 'lBThick', 'lBSheet', 'lBSheetW', 'lBSheetH', 'undOp', 'undX', 'undY', 'undW', 'undR', 'refX', 'refY', 'refZ', 'refR', 'refS', 'refUp'];
const SEGS = ['size', 'detail', 'ground', 'style', 'view', 'secDir', 'secKind', 'sunDay', 'dlTab'];
const FILE_ONLY = /^(und|ref)/;   // the placing of your underlay and reference model: not in the link
function stateOf() {
  const P = { format: 'atools-terrain', version: 1, saved: new Date().toISOString(), site: { ...site }, settings: {}, segs: {} };
  SETTINGS.forEach(id => { const e = $(id); if (e) P.settings[id] = e.type === 'checkbox' ? e.checked : e.value; });
  SEGS.forEach(id => { P.segs[id] = segVal(id); }); P.segs.size = String(SIZE); if (AREA) P.area = encode(AREA);
  if (M) {
    P.site = { ...M.site }; P.segs.size = String(2 * M.half); if (M.area) P.area = encode(M.area); else delete P.area;
    P.data = { s2: M.s2 && M.s2.id, s2w: M.s2w && M.s2w.id, overture: M.overture || null, windYear: M.wind ? M.wind.year : null, dem: M.T.src, built: M.built.toISOString() };
    P.camera = { position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom };
  }
  if (FORM.of.size) P.forms = Object.fromEntries(FORM.of);   // church towers, domes and estimated forms chosen by hand: id → choice
  if (ED.h.size) P.edits = Object.fromEntries(ED.h);   // building heights edited by hand: id → metres
  if (PRINT.size) P.print = [...PRINT];   // buildings picked for 3D printing
  return P;
}
const DEFAULTS = stateOf();   // the page as it opens: the link carries only what differs from it
export function projectJson() {
  const P = stateOf();
  if (PARCEL) P.parcel = PARCEL;
  if (OWN) P.ownBuildings = OWN;
  if (UNDER) P.underlay = { name: UNDER.name, image: UNDER.canvas.toDataURL('image/jpeg', 0.85) };
  if (REF) P.reference = { name: REF.name, note: 'Open the model file again under Your files: models are not stored in the project.' };
  return JSON.stringify(P, null, 1);
}
// The link: #at=lat,lng&n=name&size=1000&mapOn=slope&…&cam=x,y,z,tx,ty,tz,zoom&pin=s2~s2w~overture~windYear
// Without a model it ends in wait=1: it keeps the place and the settings over a reload, and Build is left to the person.
export function linkHash(P = stateOf(), wait = !M) {
  const q = new URLSearchParams(), r = v => +(+v).toFixed(1);
  q.set('at', `${(+P.site.lat).toFixed(5)},${(+P.site.lng).toFixed(5)}`); if (P.site.name) q.set('n', P.site.name);
  SEGS.forEach(id => { if (P.segs[id] != null && (P.segs[id] !== DEFAULTS.segs[id] || id === 'size' || id === 'detail' || (id === 'secKind' && P.segs.view === 'section'))) q.set(id, P.segs[id]); });
  SETTINGS.forEach(id => { const v = P.settings[id]; if (!FILE_ONLY.test(id) && v != null && v !== DEFAULTS.settings[id]) q.set(id, typeof v === 'boolean' ? +v : v); });
  if (P.area) q.set('area', P.area);
  if (P.camera) q.set('cam', [...P.camera.position.map(r), ...P.camera.target.map(r), +(+P.camera.zoom || 1).toFixed(3)].join(','));
  if (P.edits && Object.keys(P.edits).length) q.set('bh', Object.entries(P.edits).map(([k, v]) => k + '-' + fmtH(+v)).join('_'));
  if (P.forms && Object.keys(P.forms).length) q.set('bf', Object.entries(P.forms).map(([k, v]) => k + '-' + v).join('_'));
  if (P.data && (P.data.s2 || P.data.s2w || P.data.overture || P.data.windYear)) q.set('pin', [P.data.s2, P.data.s2w, P.data.overture, P.data.windYear].map(v => v || '').join('~'));
  if (wait) q.set('wait', 1);
  return q.toString();
}
const isForm = ([k, v]) => /^[0-9a-z]{9}$/.test(k) && !!v && ATForms.CODE.test(v);
function stateFromHash(h) {
  const q = new URLSearchParams(h.replace(/^#/, '')), at = (q.get('at') || '').split(',').map(Number);
  if (at.length !== 2 || !at.every(Number.isFinite) || Math.abs(at[0]) > 85 || Math.abs(at[1]) > 180) return null;
  const P = { site: { lat: at[0], lng: at[1] }, segs: { ...DEFAULTS.segs }, settings: {} };
  P.segs.detail = '401';   // a link without a detail level was made when Standard was the default
  if (q.get('n')) P.site.name = q.get('n'); if (q.get('area')) P.area = q.get('area');
  if (q.get('view') === 'section') P.segs.secKind = 'ortho';   // sections had no perspective before the link carried their kind
  SEGS.forEach(id => { if (q.has(id)) P.segs[id] = q.get(id); });
  SETTINGS.forEach(id => { if (FILE_ONLY.test(id)) return; const d = DEFAULTS.settings[id], v = q.has(id) ? q.get(id) : id === 'xVx' && q.has('vx') ? q.get('vx') : d; P.settings[id] = typeof d === 'boolean' ? v === true || v === '1' : v; });
  const c = (q.get('cam') || '').split(',').map(Number);
  if (c.length === 7 && c.every(Number.isFinite)) P.camera = { position: c.slice(0, 3), target: c.slice(3, 6), zoom: c[6] };
  const pin = (q.get('pin') || '').split('~');
  if (q.has('pin')) P.data = { s2: pin[0] || null, s2w: pin[1] || null, overture: pin[2] || null, windYear: +pin[3] || null };
  const bh = (q.get('bh') || '').split('_').map(e => e.split('-')).filter(([k, v]) => /^[0-9a-z]{9}$/.test(k) && +v > 0);
  if (bh.length) P.edits = Object.fromEntries(bh.map(([k, v]) => [k, +v]));
  const bf = (q.get('bf') || '').split('_').map(e => e.split('-')).filter(isForm);
  if (bf.length) P.forms = Object.fromEntries(bf);
  return P;
}
export let applying = false, AFTER = null;   // AFTER: a large shared model waits for Build model, then takes its layer and view
// Sets the site and settings, builds, then the look, the view and the camera. files: false keeps your own files (a link).
async function applyState(P, { files = true, ask = false, wait = false, note = '' } = {}) {
  applying = true;
  try {
    setSite(P.site);
    const press = (id, v) => { const b = v != null && document.querySelector(`#${id} button[data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
    const g = decode(P.area), sq = document.querySelector(`#size button[data-v="${P.segs.size}"]`);   // another side (2 and 3 km had their own buttons before): under More
    if (g) setArea(g); else if (sq) { setArea(null, P.segs.size); press('size', P.segs.size); } else if (+P.segs.size) { const v = Math.max(50, Math.min(5000, +P.segs.size)); document.querySelectorAll('#size button').forEach(b => b.classList.toggle('on', b.dataset.v === 'more')); setArea(null, v); }
    fitMap(); press('detail', P.segs.detail); press('ground', P.segs.ground || 'surface');
    if (P.settings && P.settings.xVx == null && P.settings.vx != null) P.settings.xVx = P.settings.vx;   // before the print had its own heights it took those of the view
    if (P.settings && P.settings.satSrc === 'eox') P.settings.satSrc = 'mosaic';   // the cloudless picture was the one of 2016 before
    if (P.settings && P.settings.water == null) P.settings.water = P.settings.dBathy ? 'bed' : 'surface';   // before one choice for rivers and the sea there was a switch for the sea floor
    Object.entries(P.settings || {}).forEach(([id, v]) => { const e = $(id); if (!e) return; if (e.type === 'checkbox') e.checked = v; else e.value = v; });
    $('undOpV').textContent = Math.round(100 * $('undOp').value) + '%';
    if (files) {
      PARCEL = P.parcel || null;
      OWN = P.ownBuildings && P.ownBuildings.items ? P.ownBuildings : null; OWN_FILE = null; $('ownNote').textContent = OWN ? `${ownNoteText()} (from the project)` : '';
      UNDER = null;
      if (P.underlay && /^data:image\//.test(P.underlay.image)) {   // only a picture inside the file: opening a project asks no other server
        const img = new Image(); img.src = P.underlay.image; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); UNDER = { canvas: c, w: c.width, h: c.height, name: P.underlay.name };
      }
      filesUi();
      $('parcelNote').textContent = PARCEL ? `${PARCEL.name} (from the project).` : $('parcelNote').textContent;
    }
    FORM.of = new Map(Object.entries(P.forms || {}).filter(isForm));
    ED.h = new Map(Object.entries(P.edits || {}).map(([k, v]) => [k, +v]).filter(([, v]) => v > 0)); ED.site = { lat: P.site.lat, lng: P.site.lng };
    PRINT.clear(); (P.print || []).forEach(id => PRINT.add(String(id))); laserInfo();
    setPin(P.data ? { s2: P.data.s2, s2w: P.data.s2w, overture: P.data.overture, windYear: P.data.windYear } : null);
    buildSum();
    if (wait) return;
    if (tooBig(AREA)) { $('projNote').textContent = `${note} Its area is ${sized(m2(AREA))} and a model can be at most 25 km², so make the area smaller to build it.`; msg(`This area is ${sized(m2(AREA))}.`, 'A model can be at most 25 km². Make the area smaller to build it.', { warn: 1, id: 'area' }); return; }
    if (ask) { AFTER = P; $('projNote').textContent = `${note} It is a ${sizeText()} model: press Build model to build it.`; msg(`This link opens ${P.site.name || 'a site'} (${sizeText()}).`, 'The area is large, so it does not start by itself. Press "Build model" to start.', { ic: 'info', ms: 12000 }); return; }
    $('projNote').textContent = `${note} The model is being built again with today\'s data${P.data && P.data.s2 ? ` and the same satellite pictures (${P.data.s2.split('_')[2] || P.data.s2})` : ''}.`;
    await build();
    afterState(P, files);
    $('projNote').textContent = note;
  } finally { applying = false; if (M) queueHash(); saved(); }   // a link whose model could not be built stays, so that a reload tries again
}
// After the build: the look, the view, the camera, the sun and the laser scale as saved.
export function afterState(P, files = true) {
  const st = P.settings || {}, press = (id, v) => { const b = v != null && document.querySelector(`#${id} button[data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
  ['mapOn', 'pScale', 'lScale', 'season', 'sunTime', 'secPos'].forEach(id => { if (st[id] != null) $(id).value = st[id]; }); scaleOptions();
  press('style', P.segs.style); if (P.segs.sunDay) setDay(P.segs.sunDay); useSun(+$('sunTime').value !== 10 || segVal('sunDay') !== '06-21'); press('secDir', P.segs.secDir); press('secKind', P.segs.secKind || (P.segs.view === 'section' ? 'ortho' : 'persp')); press('view', P.segs.view === 'axo' ? 'iso' : P.segs.view); press('dlTab', P.segs.dlTab);
  $('satBox').hidden = segVal('style') !== 'sat';
  ensureExtra($('mapOn').value);
  if (P.camera && M) { stopMove(); touched(); camera.position.fromArray(P.camera.position); controls.target.fromArray(P.camera.target); if (P.camera.zoom) { camera.zoom = P.camera.zoom; camera.updateProjectionMatrix(); } controls.update(); }
  if ($('sFlow').checked || $('sShade').checked || $('mapOn').value || UNDER || PARCEL) repaint();
  if (M && files) { M.parcel = parcelLocal(M.site); report(); }
  updateSun(); drawRose(); requestRender(); glDraw(); foldSums(); buildSum();
}
export async function openProject(text) {
  const P = JSON.parse(text);
  if (P.format !== 'atools-terrain') throw Object.assign(new Error('format'), { why: 'This file is not a Site Model project.' });
  await applyState(P, { note: `Opened ${P.site.name || 'the project'} saved ${(P.saved || '').slice(0, 10)}.` + (P.reference ? ` ${P.reference.note}` : '') });
}
$('projSave').addEventListener('click', () => {
  const name = M ? base() : `terrain-${ATools.slug(site.name || `${site.lat.toFixed(4)}-${site.lng.toFixed(4)}`)}-${SIZE}m`;
  saveBlob(name + '.atools-terrain', projectJson(), 'application/json'); saved();
});
$('projOpen').addEventListener('click', () => $('projFile').click());
$('projFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try { await openProject(await f.text()); } catch (err) { console.error(err); $('projNote').textContent = err.why || 'The project could not be opened: ' + err.message; }
});
// The address follows the model (replaceState: no new history entry per change), so it can be copied at any time.
let hashT = 0;
// What the address says: the model on the screen, or the place that was chosen after it and is not built yet.
function address() {
  if (!placeWaits()) return linkHash();
  const P = stateOf(); P.site = { ...site }; P.segs.size = String(SIZE); if (AREA) P.area = encode(AREA); else delete P.area;
  delete P.data; delete P.camera; if (!sameSite(ED.site, site)) { delete P.edits; delete P.forms; }
  return linkHash(P, true);
}
function writeHash() {
  if (AFTER && !sameSite(AFTER.site, site)) AFTER = null;   // another place was chosen: the large model of the link is given up
  if (applying || AFTER) return; const h = '#' + address(); if (h !== location.hash) history.replaceState(history.state, '', h);
}
export function queueHash() { clearTimeout(hashT); hashT = setTimeout(writeHash, 400); }
['click', 'change', 'input'].forEach(t => document.addEventListener(t, e => { if (!e.target.closest || !e.target.closest('#q')) queueHash(); }, true));
export async function openLink(h) {
  const P = stateFromHash(h); if (!P) return false;
  const wait = new URLSearchParams(h.replace(/^#/, '')).get('wait') === '1';   // a place, not a model
  if (wait && (M || $('build').disabled)) {   // the page opens again without the model that stands here; nothing writes the address until then
    clearTimeout(hashT); applying = true; setTimeout(() => { applying = false; }, 3000); history.replaceState(history.state, '', h); location.reload(); return true;   // 3 s: the person can also choose to stay
  }
  if (wait) { await applyState(P, { files: false, wait }); return true; }
  const g = decode(P.area), big = (g ? Math.max(...extentOf(g)) : +P.segs.size) >= 3000, note = `This is the shared model of ${P.site.name || 'a site'}. The files that the sender added, such as a parcel or a plan, are not in the link.`;
  try { await applyState(P, { files: false, ask: big, note }); } catch (err) { console.error(err); $('projNote').textContent = 'The link could not be opened: ' + (err.why || err.message); }
  return true;
}
// The address that was opened comes from the event: a change of the camera may have written its own over it by now.
window.addEventListener('hashchange', e => { const h = new URL(e.newURL).hash; if (h.slice(1) !== address()) { clearTimeout(hashT); openLink(h); } });
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
    let done = false; try { done = document.execCommand('copy'); } catch {} t.remove(); return done;
  }
}
export async function copyLink() {
  clearTimeout(hashT); const url = location.href.split('#')[0] + '#' + linkHash(), done = await copyText(url);   // the model on the screen, also when another place is chosen
  if (!done) history.replaceState(history.state, '', url);
  if (done && !(OWN || UNDER || REF || PRINT.size)) saved();
  msg(done ? 'The link is copied.' : 'Copy the address in the address bar.', 'It opens the same place, size and view. The files you added are not in the link.', { ms: 9000 });
  ATools.track('terrain-model/share');
}

// For the other parts: an imported name can be read there but not assigned.
export function setApplying(v) { applying = v; }
export function setAfter(v) { AFTER = v; }
