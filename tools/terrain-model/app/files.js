// Site Model: your own files, the project file and the shared link. The list of parts is in ../app.js.
import './laser.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M, pick, PRINT, rad, segVal, setSite, site, SIZE, square } from './site.js';
import { build, setPin } from './build.js';
import { ensureExtra } from './paint.js';
import { camera, controls, disposeGroup, drawRose, requestRender, scene, updateSun, VX } from './view.js';
import { ED, fmtH } from './inspect.js';
import { ha, repaint, report } from './report.js';
import { base, saveBlob } from './export.js';
import { laserInfo } from './laser.js';
import { buildSum, filesStep, foldSums, glDraw, sizeText } from './layout.js';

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
function filesUi() { $('filesClear').hidden = !(PARCEL || REF || UNDER || OWN); $('ownBox').hidden = !OWN; $('refBox').hidden = !REF; $('undBox').hidden = !UNDER; filesStep(); }
$('fParcel').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    PARCEL = await ATImport.boundary(f, M ? M.site : site); PARCEL.polygon = true;   // a parcel closes on itself
    ATools.setParcel({ name: f.name.replace(/\.\w+$/, ''), rings: PARCEL.rings, source: 'file' });   // shared with Zoning, Section, Sun Study
    const P = parcelLocal(M ? M.site : site), h = (M ? M.half : SIZE / 2), out = P.rings.every(r => r.every(([x, y]) => Math.abs(x) > h || Math.abs(y) > h));
    $('parcelNote').textContent = `${f.name}: ${P.rings.length} outline${P.rings.length === 1 ? '' : 's'}${P.area ? ', ' + ha(P.area) : ''}.` + (out ? ' It lies outside the square: move the site or check the coordinates (DXF: metres from the site, UTM or degrees).' : '');
    if (M) { M.parcel = P; repaint(); report(); }
  } catch (err) { PARCEL = null; $('parcelNote').textContent = err.why || 'The file could not be read: ' + err.message; }
  filesUi();
});
// Your own building outlines (GeoJSON, KML, KMZ, DXF): read in the browser, kept in OWN as [lat, lng] rings with the height or
// levels the file gives. At the build they become map elements tagged as yours, so every rule that works on buildings
// (heights, roofs, the coverage check, laser, print, exports) works on them. Map buildings under one of yours are left
// out, or every map building when "Use only my file" is on.
export let OWN = null, OWN_FILE = null;
export const isOwn = b => !!(b && b.tags && b.tags['atools:source'] === 'own file');
export function withOwnBuildings(j, o, half) {
  if (!OWN || !OWN.items || !OWN.items.length) return j;
  const Lc = ATUtm.local(o), lim = half + 60, els = [], outs = [], cell = 50, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell), only = $('ownOnly').checked;
  let id = -9000000;
  const ll = r => { const c = r.map(([la, ln]) => ({ lat: la, lon: ln })); const a = c[0], z = c[c.length - 1]; if (a.lat !== z.lat || a.lon !== z.lon) c.push({ ...a }); return c; };
  OWN.items.forEach(it => {
    const loc = it.rings.map(r => r.map(([la, ln]) => Lc.xy(la, ln))), xs = loc[0].map(q => q[0]), ys = loc[0].map(q => q[1]);
    if (Math.min(...xs) > lim || Math.max(...xs) < -lim || Math.min(...ys) > lim || Math.max(...ys) < -lim) return;
    const t = { building: 'yes', 'atools:source': 'own file' };
    if (it.label) t.name = it.label; if (it.height) t.height = String(it.height); else if (it.levels) t['building:levels'] = String(it.levels);
    if (it.rings.length > 1) els.push({ type: 'relation', id: id--, tags: { ...t, type: 'multipolygon' }, members: it.rings.map((r, k) => ({ type: 'way', role: k ? 'inner' : 'outer', geometry: ll(r) })) });
    else els.push({ type: 'way', id: id--, tags: t, geometry: ll(it.rings[0]) });
    outs.push(loc[0]);
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(loc[0]); }
  });
  const base = j || { elements: [], osm3s: null, sea: [], from: { osmBuildings: 0, overtureBuildings: 0, overtureLayers: false } };
  let dropped = 0;
  const kept = base.elements.filter(e => {
    const t = e.tags || {}, isB = t.building || t['building:part'] || (only && ATFabric.landmarkArea(t));
    if (!isB) return true;
    if (only) { dropped++; return false; }
    const g = e.type === 'way' ? e.geometry : e.members && e.members[0] && e.members[0].geometry;
    if (!g || g.length < 4) return true;
    const r = g.map(q => Lc.xy(q.lat, q.lon)), c = ATTerrain.interiorPoint(r) || r[0];
    if ((grid.get(key(c[0], c[1])) || []).some(rr => ATLand.inside(c, rr))) { dropped++; return false; }
    return true;
  });
  return { ...base, elements: kept.concat(els), from: { ...base.from, ownBuildings: els.length, ownDropped: dropped } };
}
// What the file gave, and what the last build did with it.
export function ownNoteText() {
  if (!OWN) return '';
  const n = OWN.items.length, built = M && M.from && M.from.ownBuildings != null;
  const lines = [`${OWN.name}: ${n.toLocaleString('en-US')} building outline${n === 1 ? '' : 's'}.`, OWN.crs.text];
  if (built && M.from.ownBuildings === 0) lines.push('None of them lies inside the square. Check the coordinates above, or move the site to where the file is.');
  else if (built) { const d = M.from.ownDropped, mb = `${d.toLocaleString('en-US')} map building${d === 1 ? '' : 's'}`;
    lines.push(`${M.from.ownBuildings.toLocaleString('en-US')} lie inside the square and are in the model; ${$('ownOnly').checked ? `${mb} ${d === 1 ? 'was' : 'were'} left out because only your file is used` : `${mb} under them ${d === 1 ? 'was' : 'were'} left out`}.`); }
  else lines.push(M ? 'They are used in the model once it is rebuilt.' : 'They are used when the model is built.');
  return lines.join(' ');
}
async function loadOwn(f) {
  try {
    const r = await ATImport.buildings(f, M ? M.site : site, { crs: $('ownCrs').value });
    const r7 = v => Math.round(v * 1e7) / 1e7;
    OWN = { name: f.name, crs: r.crs, items: r.items.map(it => ({ ...it, rings: it.rings.map(q => q.map(([a, b]) => [r7(a), r7(b)])) })) }; OWN_FILE = f;
    ATools.toast(`${r.items.length.toLocaleString('en-US')} building outlines read from ${f.name}.`, 4000);
  } catch (err) { OWN = null; OWN_FILE = null; $('ownNote').textContent = err.why || 'The file could not be read: ' + err.message; filesUi(); return; }
  $('ownNote').textContent = ownNoteText(); filesUi(); ownChanged();
}
// A quick rebuild: the ground and every other answer already loaded are kept.
function ownChanged() { if (M && !$('build').disabled) build({ redo: new Set() }); else $('ownNote').textContent = ownNoteText(); }
$('fOwn').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadOwn(f); });
$('ownCrs').addEventListener('change', () => { if (OWN_FILE) loadOwn(OWN_FILE); });
$('ownOnly').addEventListener('change', () => { if (OWN) ownChanged(); });
$('ownClear').addEventListener('click', () => { OWN = null; OWN_FILE = null; $('fOwn').value = ''; $('ownOnly').checked = false; $('ownNote').textContent = 'Your own building outlines replace the map\'s buildings under them. Heights are read from height, levels or floors when the file has them.'; filesUi(); ownChanged(); });
// The cadastral parcel at the site centre from the national parcel service (TKGM in Türkiye), read live on request.
$('tkgmBtn').addEventListener('click', async () => {
  const a = ATOpen.national(site).find(n => n.parcel); if (!a) return;
  $('parcelNote').textContent = 'Asking TKGM for the parcel at the site centre…';
  try {
    const p = await a.parcel(site.lat, site.lng);
    PARCEL = { name: p.name, rings: p.rings, polygon: true, source: 'tkgm', credit: p.credit };
    ATools.setParcel({ name: p.name, rings: p.rings, source: 'tkgm' });   // shared with Zoning, Section, Sun Study
    $('parcelNote').textContent = `TKGM parcel ${p.name}${p.place ? ', ' + p.place : ''}${p.area ? ', ' + p.area.toLocaleString('en-US') + ' m²' : ''}${p.use ? ' (' + p.use + ')' : ''}. At the site centre: move the site to take another. Check it on parselsorgu.tkgm.gov.tr.`;
    if (M) { M.parcel = parcelLocal(M.site); repaint(); report(); }
  } catch (e) { $('parcelNote').textContent = e.why || 'The TKGM parcel could not be read.'; }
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
    if (skipped) note = ` ${skipped} polysurface${skipped === 1 ? ' was' : 's were'} saved without render meshes and left out: shade them in Rhino before saving, or export a mesh.`;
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
  $('refNote').textContent = 'Reading the model…'; $('refBox').hidden = false;
  try {
    if (REF) { refRoot.remove(REF.inner); disposeGroup(REF.inner); }
    REF = await loadRef(f); refRoot.add(REF.inner); placeRef();
    $('refNote').textContent = `${f.name}: ${REF.size.x.toFixed(0)} × ${REF.size.y.toFixed(0)} × ${REF.size.z.toFixed(0)} m${REF.far ? ', moved from far-off coordinates to the site centre' : ''}. Shown for reference only; it is not in the downloads.${REF.note}`;
  } catch (err) { console.error(err); REF = null; $('refNote').textContent = err.why || 'The model could not be read: ' + err.message; }
  filesUi(); if (!REF) $('refBox').hidden = false;
});
['refX', 'refY', 'refZ', 'refR', 'refS', 'refUp'].forEach(id => $(id).addEventListener('input', placeRef));
$('refUp').addEventListener('change', placeRef);
$('fUnder').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { UNDER = await ATImport.underlay(f); $('undW').value = M ? 2 * M.half : SIZE; $('undX').value = 0; $('undY').value = 0; $('undR').value = 0; repaint(); }
  catch (err) { UNDER = null; alert(err.why || 'The file could not be read: ' + err.message); }
  filesUi();
});
$('undOp').addEventListener('input', () => { $('undOpV').textContent = Math.round(100 * $('undOp').value) + '%'; repaint(); });
['undX', 'undY', 'undW', 'undR'].forEach(id => $(id).addEventListener('input', repaint));
$('filesClear').addEventListener('click', () => {
  const hadOwn = !!OWN; OWN = null; OWN_FILE = null; $('ownNote').textContent = ''; $('ownOnly').checked = false;
  PARCEL = null; UNDER = null; if (REF) { refRoot.remove(REF.inner); disposeGroup(REF.inner); REF = null; }
  ['fParcel', 'fRef', 'fUnder', 'fOwn'].forEach(id => { $(id).value = ''; }); $('parcelNote').textContent = 'Shown on the model and in every download, scored on the laser plates.';
  if (M) { M.parcel = null; repaint(); report(); } filesUi(); requestRender();
  if (hadOwn) ownChanged();
});

// ---------- Project file (.atools-terrain) and shared link (#at=…): one state, two forms ----------
// The project file keeps everything, your parcel and underlay too; the link keeps the site, size, settings, scenes and
// camera, not your files (they cannot go in a URL).
const SETTINGS = ['dLod2', 'dRoofs', 'dRoofGuess', 'dBuild', 'dRoads', 'dWater', 'dTrees', 'dSat', 'dHist', 'dBathy', 'dPlaces', 'rPads', 'rBench', 'rChan', 'mapOn', 'cInt', 'slrSel', 'vx', 'satSrc',
  'sBuild', 'sTrees', 'sRoads', 'sWater', 'sFlow', 'sMetro', 'sGap', 'ownOnly', 'sShade', 'sShadow', 'sLabels', 'sGrid', 'sPaths', 'sunTime', 'season', 'secPos', 'bDefH', 'bFloorH', 'xCrs', 'xVec', 'xTree', 'xStl', 'xBase', 'xFrame', 'xFrameText', 'xFrameScale', 'xFrameNorth', 'xLetters', 'xWaterIn', 'xHatch', 'xGeom', 'pPaper', 'pOrient', 'pScale',
  'lSheet', 'lSheetW', 'lSheetH', 'lScale', 'lThick', 'lVx', 'lBld', 'lRoad', 'lNum', 'lNumText', 'lHollow', 'lRim', 'lNest', 'lBTurn', 'lGap', 'lSea', 'lSeaOn', 'lHatch', 'lExpBld', 'lBase', 'lBaseThick', 'lBaseSheet', 'lBaseSheetW', 'lBaseSheetH',
  'lMake', 'lBThick', 'lBSheet', 'lBSheetW', 'lBSheetH', 'undOp', 'undX', 'undY', 'undW', 'undR', 'refX', 'refY', 'refZ', 'refR', 'refS', 'refUp'];
const SEGS = ['size', 'detail', 'ground', 'style', 'view', 'secDir', 'sunDay', 'dlTab'];
const FILE_ONLY = /^(und|ref)/;   // the placing of your underlay and reference model: not in the link
function stateOf() {
  const P = { format: 'atools-terrain', version: 1, saved: new Date().toISOString(), site: { ...site }, settings: {}, segs: {} };
  SETTINGS.forEach(id => { const e = $(id); if (e) P.settings[id] = e.type === 'checkbox' ? e.checked : e.value; });
  SEGS.forEach(id => { P.segs[id] = segVal(id); });
  if (M) {
    P.site = { ...M.site }; P.segs.size = String(2 * M.half);
    P.data = { s2: M.s2 && M.s2.id, s2w: M.s2w && M.s2w.id, overture: M.overture || null, windYear: M.wind ? M.wind.year : null, dem: M.T.src, built: M.built.toISOString() };
    P.camera = { position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom };
  }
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
export function linkHash(P = stateOf()) {
  const q = new URLSearchParams(), r = v => +(+v).toFixed(1);
  q.set('at', `${(+P.site.lat).toFixed(5)},${(+P.site.lng).toFixed(5)}`); if (P.site.name) q.set('n', P.site.name);
  SEGS.forEach(id => { if (P.segs[id] != null && (P.segs[id] !== DEFAULTS.segs[id] || id === 'size' || id === 'detail')) q.set(id, P.segs[id]); });
  SETTINGS.forEach(id => { const v = P.settings[id]; if (!FILE_ONLY.test(id) && v != null && v !== DEFAULTS.settings[id]) q.set(id, typeof v === 'boolean' ? +v : v); });
  if (P.camera) q.set('cam', [...P.camera.position.map(r), ...P.camera.target.map(r), +(+P.camera.zoom || 1).toFixed(3)].join(','));
  if (P.edits && Object.keys(P.edits).length) q.set('bh', Object.entries(P.edits).map(([k, v]) => k + '-' + fmtH(+v)).join('_'));
  if (P.data && (P.data.s2 || P.data.s2w || P.data.overture || P.data.windYear)) q.set('pin', [P.data.s2, P.data.s2w, P.data.overture, P.data.windYear].map(v => v || '').join('~'));
  return q.toString();
}
function stateFromHash(h) {
  const q = new URLSearchParams(h.replace(/^#/, '')), at = (q.get('at') || '').split(',').map(Number);
  if (at.length !== 2 || !at.every(Number.isFinite) || Math.abs(at[0]) > 85 || Math.abs(at[1]) > 180) return null;
  const P = { site: { lat: at[0], lng: at[1] }, segs: { ...DEFAULTS.segs }, settings: {} };
  P.segs.detail = '401';   // a link without a detail level was made when Standard was the default
  if (q.get('n')) P.site.name = q.get('n');
  SEGS.forEach(id => { if (q.has(id)) P.segs[id] = q.get(id); });
  SETTINGS.forEach(id => { if (FILE_ONLY.test(id)) return; const d = DEFAULTS.settings[id], v = q.has(id) ? q.get(id) : d; P.settings[id] = typeof d === 'boolean' ? v === true || v === '1' : v; });
  const c = (q.get('cam') || '').split(',').map(Number);
  if (c.length === 7 && c.every(Number.isFinite)) P.camera = { position: c.slice(0, 3), target: c.slice(3, 6), zoom: c[6] };
  const pin = (q.get('pin') || '').split('~');
  if (q.has('pin')) P.data = { s2: pin[0] || null, s2w: pin[1] || null, overture: pin[2] || null, windYear: +pin[3] || null };
  const bh = (q.get('bh') || '').split('_').map(e => e.split('-')).filter(([k, v]) => /^[0-9a-z]{9}$/.test(k) && +v > 0);
  if (bh.length) P.edits = Object.fromEntries(bh.map(([k, v]) => [k, +v]));
  return P;
}
export let applying = false, AFTER = null;   // AFTER: a large shared model waits for Build model, then takes its layer and view
// Sets the site and settings, builds, then the look, the view and the camera. files: false keeps your own files (a link).
async function applyState(P, { files = true, ask = false, note = '' } = {}) {
  applying = true;
  try {
    setSite(P.site); pick.fitBounds(square.getBounds(), { padding: [12, 12] });
    const press = (id, v) => { const b = v != null && document.querySelector(`#${id} button[data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
    press('size', P.segs.size); press('detail', P.segs.detail); press('ground', P.segs.ground || 'surface');
    Object.entries(P.settings || {}).forEach(([id, v]) => { const e = $(id); if (!e) return; if (e.type === 'checkbox') e.checked = v; else e.value = v; });
    $('vxV').textContent = '×' + (+$('vx').value).toFixed(2).replace(/0$/, ''); $('undOpV').textContent = Math.round(100 * $('undOp').value) + '%';
    if (files) {
      PARCEL = P.parcel || null;
      OWN = P.ownBuildings && P.ownBuildings.items ? P.ownBuildings : null; OWN_FILE = null; $('ownNote').textContent = OWN ? `${ownNoteText()} (from the project)` : '';
      UNDER = null;
      if (P.underlay && P.underlay.image) { const img = new Image(); img.src = P.underlay.image; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); UNDER = { canvas: c, w: c.width, h: c.height, name: P.underlay.name }; }
      filesUi();
      $('parcelNote').textContent = PARCEL ? `${PARCEL.name} (from the project).` : $('parcelNote').textContent;
    }
    ED.h = new Map(Object.entries(P.edits || {}).map(([k, v]) => [k, +v]).filter(([, v]) => v > 0)); ED.undo = []; ED.site = { lat: P.site.lat, lng: P.site.lng };
    PRINT.clear(); (P.print || []).forEach(id => PRINT.add(String(id))); laserInfo();
    setPin(P.data ? { s2: P.data.s2, s2w: P.data.s2w, overture: P.data.overture, windYear: P.data.windYear } : null);
    buildSum();
    if (ask) { AFTER = P; $('projNote').textContent = `${note} It is a ${sizeText()} model: press Build model to build it.`; ATools.toast(`Shared link: ${P.site.name || 'a site'}, ${sizeText()}. Press Build model to build it.`, 9000); return; }
    $('projNote').textContent = `${note} Building it again from the live data${P.data && P.data.s2 ? `, with the same Sentinel-2 scenes (${P.data.s2.split('_')[2] || P.data.s2})` : ''}…`;
    await build();
    afterState(P, files);
    $('projNote').textContent = note;
  } finally { applying = false; queueHash(); }
}
// After the build: the look, the view, the camera, the sun and the laser scale as saved.
export function afterState(P, files = true) {
  const st = P.settings || {}, press = (id, v) => { const b = v != null && document.querySelector(`#${id} button[data-v="${v}"]`); if (b && !b.classList.contains('on')) b.click(); };
  ['mapOn', 'pScale', 'lScale', 'season', 'sunTime', 'secPos'].forEach(id => { if (st[id] != null) $(id).value = st[id]; });
  press('style', P.segs.style); press('sunDay', P.segs.sunDay); press('secDir', P.segs.secDir); press('view', P.segs.view); press('dlTab', P.segs.dlTab);
  $('satBox').hidden = segVal('style') !== 'sat';
  ensureExtra($('mapOn').value);
  if (P.camera && M) { camera.position.fromArray(P.camera.position); controls.target.fromArray(P.camera.target); if (P.camera.zoom) { camera.zoom = P.camera.zoom; camera.updateProjectionMatrix(); } controls.update(); }
  if ($('sFlow').checked || $('sShade').checked || $('mapOn').value || UNDER || PARCEL) repaint();
  if (M && files) { M.parcel = parcelLocal(M.site); report(); }
  updateSun(); drawRose(); requestRender(); glDraw(); foldSums(); buildSum();
}
export async function openProject(text) {
  const P = JSON.parse(text);
  if (P.format !== 'atools-terrain') throw Object.assign(new Error('format'), { why: 'This is not an a_tools Site Model project.' });
  await applyState(P, { note: `Opened ${P.site.name || 'the project'} saved ${(P.saved || '').slice(0, 10)}.` + (P.reference ? ` ${P.reference.note}` : '') });
}
$('projSave').addEventListener('click', () => {
  const name = M ? base() : `terrain-${ATools.slug(site.name || `${site.lat.toFixed(4)}-${site.lng.toFixed(4)}`)}-${SIZE}m`;
  saveBlob(name + '.atools-terrain', projectJson(), 'application/json');
});
$('projOpen').addEventListener('click', () => $('projFile').click());
// The same two on the results card (Export), where they stay in reach while the setup is folded to its strip.
$('projSave2').addEventListener('click', () => $('projSave').click());
$('projOpen2').addEventListener('click', () => $('projFile').click());
$('projFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try { await openProject(await f.text()); } catch (err) { console.error(err); $('projNote').textContent = err.why || 'The project could not be opened: ' + err.message; }
});
// The address follows the model (replaceState: no new history entry per change), so it can be copied at any time.
let hashT = 0;
function writeHash() { if (applying || AFTER) return; const h = '#' + linkHash(); if (h !== location.hash) history.replaceState(history.state, '', h); }
export function queueHash() { clearTimeout(hashT); hashT = setTimeout(writeHash, 400); }
['click', 'change', 'input'].forEach(t => document.addEventListener(t, e => { if (!e.target.closest || !e.target.closest('#atToast, #q')) queueHash(); }, true));
export async function openLink(h) {
  const P = stateFromHash(h); if (!P) return false;
  const big = +P.segs.size >= 3000, note = `Opened a shared link to ${P.site.name || 'a site'}. Your own files (parcel, underlay, reference model) are not in links.`;
  try { await applyState(P, { files: false, ask: big, note }); } catch (err) { console.error(err); $('projNote').textContent = 'The link could not be opened: ' + (err.why || err.message); }
  return true;
}
window.addEventListener('hashchange', () => { if (location.hash.slice(1) !== linkHash()) openLink(location.hash); });
$('share').addEventListener('click', async () => {
  clearTimeout(hashT); writeHash();
  const url = location.href;
  let done = false;
  try { await navigator.clipboard.writeText(url); done = true; } catch {
    const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
    try { done = document.execCommand('copy'); } catch {} t.remove();
  }
  ATools.toast((done ? 'Link copied.' : 'Copy the address in the address bar.') + ' It opens this site, size, layer and view. Your parcel, underlay and reference model are not in the link: use Save project (top of Export) for those.', 9000);
  ATools.track('terrain-model/share');
});

// For the other parts: an imported name can be read there but not assigned.
export function setApplying(v) { applying = v; }
export function setAfter(v) { AFTER = v; }
