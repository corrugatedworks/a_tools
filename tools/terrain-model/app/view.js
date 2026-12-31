// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the 3D scene, the sun, the views, the mouse and the view cube. The list of parts is in ../app.js.
import './paint.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { beside } from './beside.js';
import { JOBS } from './jobs.js';
import { creases, outlineOf } from './outlines.js';
import { boundsOf, CUT, cutMesh } from './area.js';
import { $, M, rad, seg, segVal, site, MS } from './site.js';
import { contourInterval } from './build.js';
import { isDark, lineLook, lodTris, paint, sty, viewBg, viewSty } from './paint.js';
import { tint } from './change.js';
import { drawNames, namedPieces } from './labels.js';
import { MINE_COLOR, mineIn } from './mine.js';
import { clearPins, drawCut, placeArrow, section, select, selOutline, stopLine } from './inspect.js';
import { cutFrame, cutKind, lineOf } from './cutline.js';
import { seasonText } from './report.js';
import { applying, placeRef, queueHash } from './files.js';
import { drawCube } from './cube.js';
import { barUi, JOB, laserOn, notes, printOn, TAB } from './layout.js';
import { clearMsg, ic, msg, phone, syncSoon } from './frame.js';

// ---------- 3D scene ----------
export const stage = $('stage');
export const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.className = 'gl'; stage.prepend(renderer.domElement);
export const namesCv = document.createElement('canvas'); namesCv.className = 'nmcv'; renderer.domElement.after(namesCv);   // place names, drawn over the view
export const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(32, 1, 1, 100000), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100000, 100000);
persp.up.set(0, 0, 1); ortho.up.set(0, 0, 1);
export let camera = persp;
export let controls = newControls();
// Mouse: left-drag orbits (around the point under the cursor), Shift+drag or the middle button pans, the wheel zooms to the
// cursor; all three are done below. OrbitControls keeps the target and the limits. The right button does nothing: in Opera, right-hold + drag is a mouse gesture (back, reload).
function newControls() {
  const c = new OrbitControls(camera, renderer.domElement);
  c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: null };
  c.enableZoom = false; c.enableDamping = false; c.maxPolarAngle = Math.PI * 0.497;
  let held = false; c.addEventListener('start', () => { stopMove(); held = true; }); c.addEventListener('end', () => { held = false; }); c.addEventListener('change', () => { if (held) touched(); });   // a click alone does not count as turning
  c.addEventListener('change', () => { requestRender(); if (M) queueHash(); });   // the shared link follows the camera
  return c;
}
const hemi = new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 1.35); hemi.position.set(0, 0, 1); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.castShadow = true; scene.add(sun, sun.target);
export const world = new THREE.Group(); scene.add(world);
export const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let need = true;
export const requestRender = () => { need = true; };
function loop() { requestAnimationFrame(loop); if (mv) glide(); if (fling) coast(); if (nearer) comeNearer(); if (!need) return; need = false; sizeMarks(); renderer.render(scene, camera); while (worn.length > 60) worn.shift().dispose(); if (M) { drawNames(); drawCube(); isoName(); } placeArrow(); }
// The button says Iso while the view is isometric (the same angle to all three axes); once it is turned it is only parallel.
function isoName() { const b = document.querySelector('#view [data-v="iso"]'), d = dirNow(), t = segVal('view') === 'iso' && Math.max(Math.abs(Math.abs(d.x) - Math.abs(d.y)), Math.abs(Math.abs(d.x) - d.z)) > 0.01 ? 'Parallel' : 'Iso'; if (b.textContent !== t) b.textContent = t; }
requestAnimationFrame(loop);   // (not at once: the parts after this one are still loading)
let lastW = 0, lastH = 0;
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, true); persp.aspect = w / h; persp.updateProjectionMatrix();
  const s = ortho.top; ortho.left = -s * w / h; ortho.right = s * w / h; ortho.updateProjectionMatrix(); requestRender();
  if (M && !dirty && (w !== lastW || h !== lastH)) fit(dirNow(), 0); lastW = w; lastH = h;   // the whole model stays in view while the panel or the window changes
}
new ResizeObserver(resize).observe(stage);
// A phone is short of graphics memory: the view gives its own back while something is printed, and says so if the
// browser takes it away (three.js brings the view back when it can).
addEventListener('atools:print', () => { if (matchMedia('(pointer:coarse)').matches) renderer.setSize(1, 1, false); });
addEventListener('atools:printed', () => resize());
renderer.domElement.addEventListener('webglcontextlost', () => msg('The 3D view stopped.', 'This device ran out of graphics memory. If the model does not come back, reload the page.', { warn: 1, id: 'gl' }));
renderer.domElement.addEventListener('webglcontextrestored', () => { clearMsg('gl'); requestRender(); });

export let parts = {};
export const VX = () => +$('vx').value;
export function disposeGroup(gr) { gr.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) { m.map.dispose(); m.map = null; } worn.push(m); }); }); gr.clear(); }
const worn = [];   // materials no longer used: the last ones are kept, so that new ones take over their programs (making those anew took seconds)

export function buildScene() {
  disposeGroup(world); parts = {};
  const st = viewSty(); scene.background = new THREE.Color(viewBg()); stage.style.background = viewBg();
  const T = M.T, half = M.half, n = T.n, vx = VX();
  M.box = CUT ? boundsOf(CUT) : [-half, half, -half, half]; M.zRef = T.min; M.plinth = Math.max(3, MS() * 0.025);
  const zr = v => (v - M.zRef) * vx;
  // Ground.
  let pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; pos[3 * k] = -half + i * T.step; pos[3 * k + 1] = -half + j * T.step; pos[3 * k + 2] = T.z[k]; uv[2 * k] = i / (n - 1); uv[2 * k + 1] = j / (n - 1); }
  let q = 0; for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n + 1, d = a + n; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d; }
  if (CUT) { const c = M.cache.ground || (M.cache.ground = cutMesh({ pos, idx })); pos = Float32Array.from(c.pos); idx = c.idx; uv = new Float32Array(pos.length / 3 * 2); for (let k = 0; k < uv.length / 2; k++) { uv[2 * k] = (pos[3 * k] + half) / (2 * half); uv[2 * k + 1] = (pos[3 * k + 1] + half) / (2 * half); } }
  for (let k = 2; k < pos.length; k += 3) pos[k] = zr(pos[k]);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(new THREE.BufferAttribute(idx, 1)); finish(gg);
  parts.ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: groundTexture() }));   // (the materials: dress)
  parts.ground.receiveShadow = true; parts.ground.castShadow = true; world.add(parts.ground);
  // Plinth: walls along the four edges and a bottom.
  parts.base = new THREE.Mesh(plinthGeometry(), new THREE.MeshStandardMaterial());
  world.add(parts.base);   // no shadows on its sides: they cannot be seen there and would cost time in every frame
  // Buildings.
  parts.buildings = new THREE.Mesh(buildingGeometry(), new THREE.MeshStandardMaterial());
  parts.buildings.castShadow = parts.buildings.receiveShadow = true; parts.buildings.visible = $('sBuild').checked; world.add(parts.buildings);
  // Trees.
  parts.trees = treeMeshes(st); parts.trees.visible = $('sTrees').checked; world.add(parts.trees);
  // Frame with distance and height ticks.
  parts.frame = frame(); parts.frame.visible = gridSeen(); world.add(parts.frame);
  parts.cut = new THREE.Group(); world.add(parts.cut);
  // Place names, and a pale sea surface over the sea floor.
  parts.labels = placeLabels(); parts.labels.visible = $('sLabels').checked; world.add(parts.labels);
  parts.lines = new THREE.Group(); world.add(parts.lines); dress(); nameHouses();
  if (M.bathy) {
    const sg = CUT ? new THREE.ShapeGeometry(new THREE.Shape(CUT.map(p => new THREE.Vector2(p[0], p[1])))) : new THREE.PlaneGeometry(2 * half, 2 * half); sg.translate(0, 0, (0 - M.zRef) * vx);
    parts.sea = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: st.water, transparent: true, opacity: 0.45, roughness: 0.3, depthWrite: false, clippingPlanes: [clip] }));
    parts.sea.renderOrder = 2; world.add(parts.sea);
  }
  // Sun paths; light and shadow camera cover the site, the sun stands where it is on the chosen day and time.
  parts.paths = sunPaths(); world.add(parts.paths);
  sun.target.position.set(0, 0, 0);
  const sc = sun.shadow.camera, r = half * 1.6; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = half * 10; sc.updateProjectionMatrix();
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = MS() / 2000;
  if (sun.shadow.map && sun.shadow.map.width !== 4096) { sun.shadow.map.dispose(); sun.shadow.map = null; }   // made at 512 px before the first model: make it again at the new size
  clearPins(); select(null);
  setView(segVal('view') || 'persp', !M.viewSet, applying ? 0 : 900); M.viewSet = true;
  updateSun(); placeRef();
  requestRender();
}
function plinthGeometry() {
  const T = M.T, n = T.n, half = M.half, vx = VX(), zb = -M.plinth, P = [], zr = v => (v - M.zRef) * vx;
  if (CUT) {   // walls along the edge of a drawn area, and its floor
    const { pos, rim } = M.cache.ground, at = k => [pos[3 * k], pos[3 * k + 1], zr(pos[3 * k + 2])]; rim.forEach(([a, b]) => { const A = at(a), B = at(b); P.push(A[0], A[1], zb, B[0], B[1], zb, ...B, A[0], A[1], zb, ...B, ...A); });
    ATModel.cap([CUT], zb, false).forEach(t => t.forEach(v => P.push(v[0], v[1], v[2])));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }
  const edge = (pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1]; P.push(ax, ay, zb, bx, by, zb, bx, by, bz, ax, ay, zb, bx, by, bz, ax, ay, az); } };
  const E = (i, j) => [-half + i * T.step, -half + j * T.step, zr(T.z[j * n + i])];
  edge([...Array(n)].map((_, i) => E(i, 0))); edge([...Array(n)].map((_, j) => E(n - 1, j)));
  edge([...Array(n)].map((_, i) => E(n - 1 - i, n - 1))); edge([...Array(n)].map((_, j) => E(0, n - 1 - j)));
  P.push(-half, -half, zb, half, half, zb, half, -half, zb, -half, -half, zb, -half, half, zb, half, half, zb);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
// Where a solid starts, from its base: a little under the ground, or a merlon on top of its wall piece (lift).
export const footOf = (b, sink) => (b.lift != null ? b.lift : -sink);
// Its foot, its top and the ground its roof counts from, in the heights of the view.
export function levelsOf(b, vx) { const l = ATModel.levels(b, vx), z = M.zRef * vx; return { foot: l.foot - z - (b.lift != null ? 0 : 0.3), top: l.top - z, mid: l.mid - z }; }
export function buildingTris(b, vx) {
  const { foot, top, mid } = levelsOf(b, vx), rings = [b.outer, ...b.holes];
  if (b.lod2) return lodTris(b, foot, mid, vx);
  return [...ATModel.walls(rings, foot, top), ...ATModel.cap(rings, top, true), ...(b.up ? ATModel.cap(rings, foot, false) : [])];
}
// The triangles of a plain block as buildingTris gives them, kept as x, y and whether a corner is at the top (1) or the
// foot (0): only the heights change with the setting for the heights and with an edit, and a city has 40 000 blocks.
const blocks = new WeakMap();
function blockOf(b) {
  let k = blocks.get(b); if (k && k.of === b.outer) return k;
  const f = []; try { const rs = [b.outer, ...b.holes]; [...ATModel.walls(rs, 0, 1), ...ATModel.cap(rs, 1, true), ...(b.up ? ATModel.cap(rs, 0, false) : [])].forEach(t => t.forEach(p => f.push(p[0], p[1], p[2]))); } catch (e) { f.length = 0; }
  blocks.set(b, k = { of: b.outer, f: Float64Array.from(f) }); return k;
}
export function buildingGeometry() {
  const vx = VX(), all = M.buildings.map(b => { if (!b.lod2) return blockOf(b).f; try { return buildingTris(b, vx).flat(2); } catch (e) { return []; } });
  const n = all.reduce((a, f) => a + f.length, 0), P = new Float32Array(n), C = new Float32Array(n), at = new Uint32Array(M.buildings.length); let q = 0;
  M.buildings.forEach((b, i) => {
    const f = all[i], q0 = q; at[i] = q / 3; if (b.lod2) for (let k = 0; k < f.length; k++) P[q++] = f[k];
    else { const { foot: z0, top: z1 } = levelsOf(b, vx); for (let k = 0; k < f.length; k += 3) { P[q++] = f[k]; P[q++] = f[k + 1]; P[q++] = f[k + 2] ? z1 : z0; } }
    C.fill(0.86 + 0.14 * ((i * 0.618) % 1), q0, q);   // the tone: each wood block a little different
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.userData.at = at; return finish(g);
}
// The normals and the ball around a geometry, as computeVertexNormals and computeBoundingSphere give them, in a fifth of the
// time: one pass over the numbers. Also what the first drawing of a large model spent most of its time on.
export function finish(g) {
  const p = g.attributes.position.array, ix = g.index && g.index.array, N = new Float32Array(p.length), m = ix ? ix.length : p.length / 3;
  for (let i = 0; i < m; i += 3) {
    const a = 3 * (ix ? ix[i] : i), b = 3 * (ix ? ix[i + 1] : i + 1), c = 3 * (ix ? ix[i + 2] : i + 2);
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2], vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (!ix) { N[a] = N[b] = N[c] = x; N[a + 1] = N[b + 1] = N[c + 1] = y; N[a + 2] = N[b + 2] = N[c + 2] = z; continue; }
    N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
  }
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r = 0;
  for (let k = 0; k < p.length; k += 3) {
    const l = 1 / (Math.sqrt(N[k] * N[k] + N[k + 1] * N[k + 1] + N[k + 2] * N[k + 2]) || 1); N[k] *= l; N[k + 1] *= l; N[k + 2] *= l;
    const x = p[k], y = p[k + 1], z = p[k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (!p.length) return g;
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5; for (let k = 0; k < p.length; k += 3) r = Math.max(r, (p[k] - cx) ** 2 + (p[k + 1] - cy) ** 2 + (p[k + 2] - cz) ** 2);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r)); return g;
}
export function groundTexture() {
  const tex = new THREE.CanvasTexture(paint(Math.min(4096, renderer.capabilities.maxTextureSize), { view: true }));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); return tex;
}
// The materials of the chosen style. The line drawing has flat faces and thin edges, and no shadows.
export function dress() {
  if (!parts.ground) return;
  const st = viewSty(), ln = lineLook(), face = isDark() ? 0x1b1c1e : 0xffffff, cl = { clippingPlanes: [clip] };
  const put = (o, color, more = {}) => { const old = o.material; o.material = ln ? new THREE.MeshBasicMaterial({ color: more.map ? 0xffffff : face, map: more.map || null, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 1.5, ...cl }) : new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, clipShadows: true, ...cl, ...more }); old.map = null; worn.push(old); };
  put(parts.ground, 0xffffff, { map: parts.ground.material.map }); put(parts.base, st.base, { side: THREE.DoubleSide }); put(parts.buildings, st.house, { vertexColors: tint(parts.buildings) || segVal('style') === 'wood' });
  parts.trees.children.filter(o => o.userData.hull).forEach(o => { parts.trees.remove(o); o.geometry.dispose(); worn.push(o.material); });
  if (ln) [...parts.trees.children].forEach(o => { put(o, 0); parts.trees.add(hull(o)); });
  edges(); shadows();
}
// Shadows and scale marks are set in Look and Sun. The drawings have switches of their own (#pShadow, #pGrid), which start
// from those and count only while their page is open (PANEL, layout.js): Out for the files, Seen for the screen, which
// is the preview of This view.
export const PANEL = { open: false, view: false };
export const shadowsOut = () => $(PANEL.open ? 'pShadow' : 'sShadow').checked, gridOut = () => $(PANEL.open ? 'pGrid' : 'sGrid').checked;
const shadowsSeen = () => (PANEL.view ? shadowsOut() : $('sShadow').checked);
export const gridSeen = () => (PANEL.view ? gridOut() : $('sGrid').checked);
export function shadows() { const on = shadowsSeen() && !lineLook(); $('sShadow').disabled = lineLook(); syncSoon(); if (renderer.shadowMap.enabled === on) return; renderer.shadowMap.enabled = on; [parts.ground, parts.buildings, parts.base].forEach(m => m && (m.material.needsUpdate = true)); }
// The outline of a tree in the line drawing: the shape once more behind itself, wider by the width of a line on the
// screen, so that only its outer contour is seen, and none of its faces.
function hull(o) {
  const g = o.geometry.clone(), c = new THREE.Vector3(); g.computeBoundingBox(); g.boundingBox.getCenter(c);
  const mat = new THREE.MeshBasicMaterial({ color: isDark() ? 0xa9a7a1 : 0x77756f, side: THREE.BackSide, clippingPlanes: [clip] });
  mat.onBeforeCompile = s => {
    s.uniforms.mid = { value: c }; s.uniforms.px = PX;
    s.vertexShader = 'uniform vec3 mid; uniform vec2 px;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 q = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(mid, 1.0); vec2 away = (gl_Position.xy / gl_Position.w - q.xy / q.w) / px;
      if (length(away) > 0.001) gl_Position.xy += normalize(away) * px * gl_Position.w;`);
  };
  const m = new THREE.InstancedMesh(g, mat, o.count); m.instanceMatrix.copy(o.instanceMatrix); m.userData.hull = true;
  m.onBeforeRender = () => { renderer.getDrawingBufferSize(PX.value); PX.value.set(2 / PX.value.x, 2 / PX.value.y).multiplyScalar(lineScale * (0.55 * (renderer.getPixelRatio() / lineScale) ** 0.5 + 0.25)); };
  return m;
}
const PX = { value: new THREE.Vector2(0.002, 0.002) };   // the width of that line, in the units of the screen
// A model so large that drawing it anew holds the page up for a moment: a window says so (busyWhile).
export const heavy = () => !!M && M.buildings.length + M.trees.length / 3 + M.T.n * M.T.n / 100 > 8000;
let EDGING = null;   // the edges being worked out beside the page
export const edged = () => (EDGING ? EDGING.done.catch(() => {}) : Promise.resolve());
export const edgeLook = () => lineLook() || ['clay', 'atlas'].includes(segVal('style'));
export function edges() {   // the edges of the buildings and of the base: thin on Clay and Atlas, stronger in the line drawing
  const L = parts.lines, ln = lineLook(); L.visible = edgeLook() && parts.ground.visible; if (!edgeLook()) return;
  if (L.userData.of !== parts.buildings.geometry) {
    disposeGroup(L); L.userData.of = parts.buildings.geometry; const m = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.45, clippingPlanes: [clip] });
    const line = pos => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); return new THREE.LineSegments(g, m); };
    const solid = r => { const l = line(r.solid); if (r.soft.length) l.add(roundLines(r.soft)); return l; };
    const args = [parts.buildings.geometry.attributes.position.array, { n: M.T.n, half: M.half, step: M.T.step, z: M.T.z }, M.buildings.filter(b => b.lift == null && !b.bridge).flatMap(b => [b.outer, ...b.holes]), VX(), M.zRef];
    const put = r => L.add(solid(r), line(creases(parts.base.geometry.attributes.position.array, 25)), line(r.foot));
    if (EDGING) EDGING.stop(); EDGING = null;
    if (!heavy()) put(JOBS.edges(...args));
    else {   // a city: worked out beside the page, and drawn when they are there
      const of = L.userData.of, j = EDGING = beside('edges', args, () => {}, JOBS.edges);
      j.done.then(r => { if (EDGING === j) EDGING = null; if (L !== parts.lines || L.userData.of !== of) return; put(r); edges(); requestRender(); }, e => { if (!e.stopped) console.error(e); });
      return;
    }
  }
  if (L.children.length < 3) return;
  L.children[0].visible = L.children[2].visible = parts.buildings.visible; const m = L.children[0].material; m.opacity = ln ? 0.45 : 0.3; m.color.set(ln && isDark() ? 0xe9e7e2 : 0x1b1b19);
  L.children[0].children.forEach(o => { o.material.opacity = m.opacity; o.material.color.copy(m.color); });
}
// The outline of round shapes (towers, minarets, domes, an arena), whose facets are too flat for an edge of their own: every
// such facet edge is there, and only the ones between a face turned to the eye and one turned away are drawn.
function roundLines(soft) {
  const n = soft.length / 12, P = new Float32Array(6 * n), A = new Float32Array(6 * n), B = new Float32Array(6 * n), at = new Float32Array(6 * n);
  for (let i = 0; i < n; i++) for (let v = 0; v < 2; v++) for (let c = 0; c < 3; c++) { const q = 6 * i + 3 * v + c, s = 12 * i + c; P[q] = soft[s + 3 * v]; at[q] = soft[s]; A[q] = soft[s + 6]; B[q] = soft[s + 9]; }
  const g = new THREE.BufferGeometry(); [['position', P], ['at', at], ['faceA', A], ['faceB', B]].forEach(([k, a]) => g.setAttribute(k, new THREE.BufferAttribute(a, 3)));
  const m = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.45, clippingPlanes: [clip] });
  m.onBeforeCompile = s => { s.vertexShader = 'attribute vec3 at, faceA, faceB;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec3 eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -(modelViewMatrix * vec4(at, 1.0)).xyz;
      if ((dot(mat3(modelViewMatrix) * faceA, eye) > 0.0) == (dot(mat3(modelViewMatrix) * faceB, eye) > 0.0)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`); };
  const l = new THREE.LineSegments(g, m); l.userData.soft = soft; return l;
}
// A picture has more pixels than the screen, but a line is always one pixel wide. While it is made, every line stands there
// as a strip k pixels wide, so that the lines weigh as much as on the screen. Returns what takes the strips away again.
export function widen(k) {
  const made = [], hid = [], offs = []; camera.updateMatrixWorld(); lineScale = k;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), eye = camera.isPerspectiveCamera ? camera.getWorldPosition(new THREE.Vector3()) : camera.getWorldDirection(new THREE.Vector3()).negate();
  const swap = []; scene.traverseVisible(o => { if (o.isLine && !o.material.isLineDashedMaterial) swap.push(o); if (o.isMesh && o.material.polygonOffset) offs.push([o.material, o.material.polygonOffsetFactor, o.material.polygonOffsetUnits]); });
  new Map(offs.map(x => [x[0], x])).forEach(([m, f, u]) => { m.polygonOffsetFactor = f * k; m.polygonOffsetUnits = u * k; });
  swap.forEach(o => {
    const p = o.geometry.attributes.position; let a = o.userData.soft ? outlineOf(o.userData.soft, eye.toArray(), !camera.isPerspectiveCamera) : p.array.subarray(0, 3 * p.count);
    if (!o.isLineSegments) { const b = []; for (let i = 0; i + 1 < p.count; i++) for (const j of [i, i + 1]) b.push(p.getX(j), p.getY(j), p.getZ(j)); a = Float32Array.from(b); }
    const was = o.material; hid.push([o, was]); o.material = NO_LINE; if (!a.length) return;
    const g = new THREE.InstancedBufferGeometry(), ends = new THREE.InstancedInterleavedBuffer(a, 6, 1);
    g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); g.setAttribute('from', new THREE.InterleavedBufferAttribute(ends, 3, 0)); g.setAttribute('to', new THREE.InterleavedBufferAttribute(ends, 3, 3)); g.instanceCount = a.length / 6;
    const m = new THREE.MeshBasicMaterial({ color: was.color, transparent: was.transparent, opacity: was.opacity, depthTest: was.depthTest, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: was.clippingPlanes });
    m.onBeforeCompile = s => { s.uniforms.wide = { value: new THREE.Vector2(k / size.x, k / size.y) }; s.uniforms.shape = { value: size };
      s.vertexShader = 'attribute vec3 from, to; uniform vec2 wide, shape;\n' + s.vertexShader.replace('#include <project_vertex>', `
      vec4 p0 = modelViewMatrix * vec4(from, 1.0), p1 = modelViewMatrix * vec4(to, 1.0);
      if (!isOrthographic) { float near = -0.01; if (p0.z > near && p1.z < near) p0 = mix(p0, p1, (p0.z - near) / (p0.z - p1.z)); else if (p1.z > near && p0.z < near) p1 = mix(p1, p0, (p1.z - near) / (p1.z - p0.z)); }
      vec4 c0 = projectionMatrix * p0, c1 = projectionMatrix * p1, mvPosition = mix(p0, p1, position.x);
      vec2 way = (c1.xy / c1.w - c0.xy / c0.w) * shape; way = length(way) > 1e-6 ? normalize(way) : vec2(1.0, 0.0);
      gl_Position = mix(c0, c1, position.x); gl_Position.xy += vec2(-way.y, way.x) * position.y * wide * gl_Position.w;`); };
    const s = new THREE.Mesh(g, m); s.frustumCulled = false; s.renderOrder = o.renderOrder; s.matrixAutoUpdate = false; s.matrix.copy(o.matrixWorld); scene.add(s); made.push(s);
  });
  return () => { lineScale = 1; made.forEach(s => { scene.remove(s); s.geometry.dispose(); s.material.dispose(); }); hid.forEach(([o, m]) => { o.material = m; }); offs.forEach(([m, f, u]) => { m.polygonOffsetFactor = f; m.polygonOffsetUnits = u; }); };
}
let lineScale = 1; const NO_LINE = new THREE.LineBasicMaterial({ visible: false });
// Unit tree shapes: height 1, crown radius 1 (scaled per tree to r, r, h).
function unitShapes() {
  const crown = new THREE.IcosahedronGeometry(1, 1); crown.scale(1, 1, 0.36); crown.translate(0, 0, 0.62);
  const trunk = new THREE.CylinderGeometry(0.07, 0.09, 0.32, 6); trunk.rotateX(Math.PI / 2); trunk.translate(0, 0, 0.16);
  const cone = new THREE.ConeGeometry(0.8, 0.85, 8); cone.rotateX(Math.PI / 2); cone.translate(0, 0, 0.575);
  const ctrunk = new THREE.CylinderGeometry(0.06, 0.08, 0.2, 6); ctrunk.rotateX(Math.PI / 2); ctrunk.translate(0, 0, 0.1);
  const shrub = new THREE.IcosahedronGeometry(1, 1); shrub.scale(1, 1, 0.5); shrub.translate(0, 0, 0.5);
  return { crown, trunk, cone, ctrunk, shrub };
}
export function treeMeshes(st) {
  const gr = new THREE.Group(), U = unitShapes(), vx = VX(), m4 = new THREE.Matrix4();
  const groups = { broad: M.trees.filter(t => t.kind === 'broad'), conifer: M.trees.filter(t => t.kind === 'conifer'), shrub: M.trees.filter(t => t.kind === 'shrub') };
  const add = (geo, list, color) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, clippingPlanes: [clip], flatShading: true }), list.length);
    list.forEach((t, i) => { const z = (ATTerrain.at(M.T, t.x, t.y) - M.zRef) * vx; m4.makeScale(t.r, t.r, t.h); m4.setPosition(t.x, t.y, z); im.setMatrixAt(i, m4); });
    im.castShadow = true; im.receiveShadow = true; gr.add(im);
  };
  add(U.crown, groups.broad, st.tree); add(U.trunk, groups.broad, st.base); add(U.cone, groups.conifer, st.conifer); add(U.ctrunk, groups.conifer, st.base); add(U.shrub, groups.shrub, st.shrub);
  return gr;
}
// The marks around the model keep one size on the screen (13 px), whatever the zoom.
const MARK_PX = 13;
function label(text, ink) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), f = '600 44px "Public Sans", Inter, sans-serif'; g.font = f;
  c.width = Math.ceil(g.measureText(text).width) + 24; c.height = 64; g.font = f; g.fillStyle = ink; g.fillText(text, 12, 47);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true, sizeAttenuation: false })); s.renderOrder = 10; s.userData.aspect = c.width / c.height; s.userData.text = text; return s;
}
function sizeMarks() {
  if (!parts.frame || !parts.frame.visible) return;
  const h = renderer.domElement.clientHeight || 600, k = MARK_PX * 1.5 / h * (camera.isPerspectiveCamera ? 2 * Math.tan(camera.fov * rad / 2) : (camera.top - camera.bottom) / camera.zoom), hide = segVal('view') === 'section' && faceOn();
  // The sides nearest to the eye carry the metres, so that no number stands on the model; the heights stand at the corner
  // furthest to the left, and are left out when the model is seen from above. Where two numbers would meet, one goes.
  const v = camera.position.clone().sub(controls.target).normalize(), [rx, ry] = [-v.y, v.x], flat = v.z > 0.97, ns = flat || v.y < 0.05 ? 'S' : 'N', ew = flat || v.x < 0.05 ? 'W' : 'E', left = ['NW', 'NE', 'SE', 'SW'].reduce((a, b) => { const f = c => (c[1] === 'E' ? rx : -rx) + (c[0] === 'N' ? ry : -ry); return f(b) < f(a) - 1e-3 ? b : a; }), on = new Set([ns, ew, flat ? '' : left]);
  parts.frame.children.forEach(o => { const { at, on: s } = o.userData; o.visible = !hide && on.has(s) && !(at && ((at === left && !flat && phone()) || (at === ns + ew && s === ew))); if (o.isSprite) o.scale.set(k * o.userData.aspect, k, 1); });
  clearMarks();
}
// The marks as they show in the view now, for the drawing of the view: lines and texts in model coordinates; end: a text
// that ends at its point.
export function shownMarks() {
  sizeMarks(); const lines = [], texts = [];
  if (parts.frame && parts.frame.visible) parts.frame.children.forEach(o => {
    if (!o.visible) return;
    if (o.isSprite) return texts.push({ text: o.userData.text, p: o.position.toArray(), end: o.center.x > 0.5 });
    const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 6) lines.push([[a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]]]);
  });
  return { lines, texts };
}
// Seen at a flat angle, as under Section, the numbers of one side run into each other: of two that would meet on the screen
// only one stays, and the numbers at the ends of the sides go first.
function clearMarks() {
  const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight, high = MARK_PX * 1.5, kept = [], v = new THREE.Vector3();
  camera.updateMatrixWorld(); parts.frame.updateMatrixWorld();
  parts.frame.children.filter(o => o.isSprite && o.visible).sort((a, b) => !a.userData.at - !b.userData.at).forEach(o => {
    o.getWorldPosition(v).project(camera);
    // The letters fill the middle of the picture of a number: 12 of 64 px are left free at each side, more above and below.
    const w = high * o.userData.aspect, x = (v.x + 1) / 2 * W - o.center.x * w, y = (1 - v.y) / 2 * H - (1 - o.center.y) * high, box = [x + high * 0.19 - 3, y + high * 0.2, x + w - high * 0.19 + 3, y + high * 0.8];
    if (kept.some(q => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) o.visible = false; else kept.push(box);
  });
}
// ---------- Sun ----------
export const sunTz = (d = sunDate()) => ATSun.guessTz((M || { site }).site.lat, (M || { site }).site.lng, d);
export function sunDate(v = segVal('sunDay')) { const Y = new Date().getFullYear(); if (v === 'today') { const d = new Date(); return { Y, M: d.getMonth() + 1, D: d.getDate() }; } const [m, d] = v.split('-').map(Number); return { Y, M: m, D: d }; }
export const sunAt = (t, d = sunDate()) => ATSun.position(new Date(Date.UTC(d.Y, d.M - 1, d.D) + (t - sunTz(d)) * 36e5), (M || { site }).site.lat, (M || { site }).site.lng);
const hhmm = t => `${String(Math.floor(t)).padStart(2, '0')}:${String(Math.round((t % 1) * 60) % 60).padStart(2, '0')}`;
export const DIR8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// Point on the sun dome: centre at the lowest ground, radius 1.25 × the half side (scene units).
export const domeAt = (p, R, z0) => [R * Math.sin(p.az) * Math.cos(p.alt), R * Math.cos(p.az) * Math.cos(p.alt), z0 + R * Math.sin(p.alt)];
function sunPaths() {
  const gr = new THREE.Group(), R = M.half * 1.25, days = [['06-21', 0xc8553d], ['03-20', 0x9a8f5a], ['12-21', 0x4f7fa8]];
  days.forEach(([v, col]) => {
    const d = sunDate(v), P = [], H = [];
    for (let t = 0; t <= 24; t += 1 / 6) { const p = sunAt(t, d); if (p.alt > 0) { P.push(...domeAt(p, R, 0)); if (Math.abs(t - Math.round(t)) < 1e-6) H.push(...domeAt(p, R, 0)); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    gr.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85 })));
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(H, 3));
    gr.add(new THREE.Points(h, new THREE.PointsMaterial({ color: col, size: 5, sizeAttenuation: false })));
  });
  const C = []; for (let a = 0; a <= 360; a += 3) C.push(R * Math.sin(a * rad), R * Math.cos(a * rad), 0);
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(C, 3));
  gr.add(new THREE.Line(cg, new THREE.LineDashedMaterial({ color: 0x9a968c, dashSize: R * 0.03, gapSize: R * 0.02 })).computeLineDistances());
  const now = new THREE.Mesh(new THREE.SphereGeometry(M.half * 0.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe9a03b }));
  now.name = 'sunNow'; gr.add(now);
  return gr;
}
// The model stands in a plain light until a day or an hour is chosen, or while the Sun page is open.
export let sunUsed = false;
export function useSun(on) { sunUsed = on; }
const sunPage = () => JOB === 'explore' && TAB === 'sun';
export const dayText = (month = 'long') => { const d = sunDate(); return new Date(Date.UTC(d.Y, d.M - 1, d.D)).toLocaleDateString('en-GB', { day: 'numeric', month, timeZone: 'UTC' }); }, hourText = () => hhmm(+$('sunTime').value);
export function riseSet() { let a = null, b = null; for (let t = 0; t <= 24; t += 1 / 30) if (sunAt(t).alt > -0.0145) { if (a == null) a = t; b = t; } return a == null ? null : [a, b]; }   // -0.0145: the upper edge of the sun, with refraction
export function updateSun(tAt = null) {
  const t = tAt == null ? +$('sunTime').value : tAt; $('sunTimeV').textContent = hhmm(t);
  const dd = sunDate(), two = v => String(v).padStart(2, '0'); $('sunDate').value = `${dd.Y}-${two(dd.M)}-${two(dd.D)}`;
  if (!M) return;
  const chosen = sunAt(t), own = (sunPage() || sunUsed) && !laserOn() && !printOn(), p = own ? chosen : ATSun.usual(M.site.lat), half = M.half, dayTxt = dayText('short');
  if (parts.paths) parts.paths.visible = $('sPaths').checked && sunPage() && segVal('view') !== 'plan';   // the dome reads in 3D, not from above
  if (p.alt > 0) {
    const R = half * 4; sun.position.set(R * Math.sin(p.az) * Math.cos(p.alt), R * Math.cos(p.az) * Math.cos(p.alt), R * Math.sin(p.alt));
    sun.intensity = 0.5 + 1.6 * Math.min(1, Math.sin(p.alt) * 2.2); hemi.intensity = 1.35;
  } else { sun.intensity = 0; hemi.intensity = 0.8; }
  const dot = parts.paths && parts.paths.getObjectByName('sunNow');
  if (dot) { dot.visible = chosen.alt > 0; dot.position.set(...domeAt(chosen, half * 1.25, 0)); }
  const tz = sunTz(), rs = riseSet(); $('sunRise').textContent = !rs ? 'The sun does not rise on this day.' : rs[1] - rs[0] > 23.9 ? 'The sun does not set on this day.' : `${chosen.alt > 0 ? '' : 'The sun is down. '}Sunrise ${hhmm(rs[0])}, sunset ${hhmm(rs[1])}`;
  $('sunNote').textContent = chosen.alt > 0 ? `${dayTxt}, ${hhmm(t)} (UTC${tz >= 0 ? '+' : ''}${tz}): the sun stands ${Math.round(chosen.alt / rad)}° high in the ${DIR8[Math.round(chosen.az / rad / 45) % 8]} (${Math.round(chosen.az / rad)}°).` : '';
  requestRender();
}
seg('sunDay', () => { sunUsed = true; updateSun(); });
$('sunTime').addEventListener('input', () => { stopPlay(); sunUsed = true; updateSun(); });
$('sPaths').addEventListener('change', () => updateSun());
// Any other day: a button of its own beside the four.
export function setDay(v) { const o = $('sunOther'), b = document.querySelector(`#sunDay [data-v="${v}"]`); if (!v) return; if (!b || b === o) { o.dataset.v = v; o.hidden = false; o.textContent = new Date('2024-' + v + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); o.classList.remove('on'); o.click(); } else if (!b.classList.contains('on')) b.click(); }
$('sunDate').addEventListener('change', () => { const v = $('sunDate').value; if (v) setDay(v.slice(5)); });
let playing = 0;
function stopPlay() { if (playing) { cancelAnimationFrame(playing); playing = 0; playUi(); } }
function playUi() { $('sunPlay').innerHTML = ic(playing ? 'stop' : 'play') + `<span>${playing ? 'Stop' : 'Play the day'}</span>`; }
$('sunPlay').addEventListener('click', () => {
  if (playing) return stopPlay();
  const [rise, set] = riseSet() || [12, 12], t0 = performance.now(), dur = 12000; sunUsed = true;
  const stepF = now => { const f = Math.min(1, (now - t0) / dur), t = rise + (set - rise) * f; $('sunTime').value = Math.max(4, Math.min(21, t)); $('sunTime').style.setProperty('--v', ($('sunTime').value - 4) / 17 * 100 + '%'); updateSun(t); notes(); playing = f < 1 ? requestAnimationFrame(stepF) : 0; if (!playing) playUi(); };
  playing = requestAnimationFrame(stepF); playUi();
});
// Wind rose of the chosen season: eight petals, length by frequency, colour by mean speed.
export function roseSvg(season) {
  if (!M || !M.wind) return '';
  const R = ATSunWind.rose(M.wind.hours, ATSunWind.seasonMonths(season, M.site.lat)), mx = Math.max(...R.freq, 0.01), col = v => ['#b7d3d6', '#8cb9be', '#5f9aa1', '#3a777f', '#1d525a'][Math.min(4, Math.floor(v / 1.5))], c = 80;
  const at = (r, d) => `${(c + r * Math.sin(d * rad)).toFixed(1)} ${(c - r * Math.cos(d * rad)).toFixed(1)}`;
  let svg = `<svg viewBox="0 0 160 160" role="img" aria-label="Wind rose"><circle cx="80" cy="80" r="62" fill="none" stroke="#dcd8cf"/><circle cx="80" cy="80" r="31" fill="none" stroke="#dcd8cf"/>`;
  R.freq.forEach((f, k) => { if (f <= 0) return; const r = 5 + 57 * f / mx; svg += `<path d="M80 80L${at(r, k * 45 - 19)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${at(r, k * 45 + 19)}Z" fill="${col(R.speed[k])}" stroke="#ffffff" stroke-width="0.8"/>`; });
  svg += ['N', 'E', 'S', 'W'].map((t, k) => `<text x="${80 + 72 * Math.sin(k * Math.PI / 2)}" y="${85 - 72 * Math.cos(k * Math.PI / 2)}" font-size="13" text-anchor="middle" fill="#6d6a63">${t}</text>`).join('') + '</svg>';
  return svg;
}
export function drawRose() {
  const el = $('rose'); if (!M || !M.wind) { el.innerHTML = M ? '<p class="soft">The wind data could not be loaded. Build the model again to retry.</p>' : ''; return; }
  const R = ATSunWind.rose(M.wind.hours, ATSunWind.seasonMonths($('season').value, M.site.lat));
  const top = R.freq.indexOf(Math.max(...R.freq)), mean = R.freq.reduce((a, f, k) => a + f * R.speed[k], 0) / Math.max(1e-6, R.freq.reduce((a, f) => a + f, 0)), when = { summer: `in the summer of ${M.wind.year}`, equinox: `in the spring and autumn of ${M.wind.year}`, winter: `in the winter of ${M.wind.year}`, year: `of ${M.wind.year}` }[$('season').value];
  el.innerHTML = roseSvg($('season').value) + `<div><b>The wind comes mostly from the ${DIR8[top]}.</b><p class="soft">That is ${Math.round(100 * R.freq[top])} % of the hours ${when}. It blows ${mean.toFixed(1)} m/s on average and is calm for ${Math.round(100 * R.calm)} % of the time. Longer petals mean more frequent wind. Darker colours mean stronger wind.</p></div>`;
}
// The names' anchors: the ground under each place, read again on every draw (the list can change).
function placeLabels() { (M.places || []).forEach(p => { p._z = null; }); const gr = new THREE.Group(); gr.name = 'names'; return gr; }
// Your own building in its colour, over the block that stands in the model (its child, so that it is seen when that is).
export function mineLook() {
  const B = parts.buildings; if (!B) return; [...B.children].forEach(o => { B.remove(o); o.geometry.dispose(); worn.push(o.material); });
  const P = mineIn().flatMap(b => { try { return buildingTris(b, VX()).flat(2); } catch (e) { return []; } }); if (!P.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  const o = { color: MINE_COLOR, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5, clippingPlanes: [clip] }, m = new THREE.Mesh(g, lineLook() ? new THREE.MeshBasicMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: 1 })); m.receiveShadow = true; B.add(m);
}
export function againTrees() { if (!parts.trees) return; world.remove(parts.trees); disposeGroup(parts.trees); parts.trees = treeMeshes(viewSty()); parts.trees.visible = $('sTrees').checked; world.add(parts.trees); dress(); }
// The buildings that have a name are coloured while the names show; a faint copy shows through what stands in front.
export function nameHouses() {
  mineLook();
  const gr = parts.labels; if (!gr) return; disposeGroup(gr); if (!gr.visible) return;
  const P = [], vx = VX(); namedPieces().forEach(b => { try { buildingTris(b, vx).forEach(t => t.forEach(p => P.push(p[0], p[1], p[2]))); } catch (e) {} }); if (!P.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  const o = { color: isDark() ? 0x4d9a9d : 0x8cc2c3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: [clip] };
  const m = new THREE.Mesh(g, lineLook() ? new THREE.MeshBasicMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: 1 })); m.receiveShadow = true;
  const s = new THREE.Mesh(g.clone(), new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false, clippingPlanes: [clip] })); s.renderOrder = 5; gr.add(m, s);
}
const frameInk = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#c9c4b9' : '#55524c';
function frame() {
  const gr = new THREE.Group(), [W, E, S, N] = M.box, side = Math.max(E - W, N - S), zb = -M.plinth, P = [], d = side * 0.03, ink = frameInk();
  const every = side <= 120 ? 20 : side <= 300 ? 50 : side <= 600 ? 100 : side <= 1400 ? 250 : side <= 2600 ? 500 : 1000, few = phone(), fmt = v => v >= 1000 ? +(v / 1000).toFixed(2) + ' km' : Math.round(v) + ' m';
  // Marks along the four sides and up the four corners; sizeMarks shows the two sides in front and one corner.
  const shown = (v, len) => !few || v === 0 || v + every > len + 1e-6;
  const part = (on, draw) => { const P = [], put = (t, x, y, z, at = '') => { const s = label(t, ink); s.position.set(x, y, z); s.userData.on = on; s.userData.at = at; gr.add(s); }; draw(P, put); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: ink })); l.userData.on = on; gr.add(l); };
  for (const [on, y, o] of [['S', S, -d], ['N', N, d]]) part(on, (P, put) => { for (let v = 0; v <= E - W + 1e-6; v += every) { P.push(W + v, y + o * 0.3, zb, W + v, y + o, zb); if (shown(v, E - W)) put(fmt(v), W + v, y + o * 2, zb, v + every > E - W + 1e-6 ? on + 'E' : v ? '' : on + 'W'); } P.push(W, y + o * 0.6, zb, E, y + o * 0.6, zb); });
  for (const [on, x, o] of [['W', W, -d], ['E', E, d]]) part(on, (P, put) => { for (let v = 0; v <= N - S + 1e-6; v += every) { P.push(x + o * 0.3, S + v, zb, x + o, S + v, zb); if (v > 0 && shown(v, N - S)) put(fmt(v), x + o * 2.2, S + v, zb, v + every > N - S + 1e-6 ? 'N' + on : ''); } P.push(x + o * 0.6, S, zb, x + o * 0.6, N, zb); });
  // The heights, in metres above the sea.
  const vx = VX(), T = M.T, minGap = side * 0.035 / vx, hs = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000].find(s => (T.max - T.min) / s <= (few ? 3 : 6) && s >= minGap) || 5000, top = T.max + hs * 0.5;
  for (const [on, x, y, ox, oy] of [['NW', W, N, -d, d], ['NE', E, N, d, d], ['SE', E, S, d, -d], ['SW', W, S, -d, -d]]) part(on, (P, put) => {
    const X = x + ox * 0.6, Y = y + oy * 0.6; P.push(X, Y, zb, X, Y, (top - M.zRef) * vx);
    for (let h = Math.ceil(T.min / hs) * hs; h <= top; h += hs) { const z = (h - M.zRef) * vx; P.push(X, Y, z, x + ox, y + oy, z); put(Math.round(h * 10) / 10 + ' m', x + ox * 1.1, y + oy * 1.1, z); gr.children[gr.children.length - 1].center.set(0.96, 0.5); }
  });
  return gr;
}

// ---------- Views ----------
// dirty: the view was turned or moved by hand. Until then the whole model is fitted into the free part of the view again
// whenever the panel, the window or the model changes size.
export let dirty = false;
export const touched = () => { dirty = true; };
let mv = null, fling = null;   // the move that is running, and the turn a finger left running
let nearer = null;   // what is left of a zoom of the wheel: { p, left }
export const stopMove = () => { mv = null; fling = null; nearer = null; };
export function go(pos, tgt, zoom = camera.zoom, ms = 550) { fling = null; nearer = null; mv = { a: camera.position.clone(), b: pos, c: controls.target.clone(), d: tgt, z0: camera.zoom, z1: zoom, t: performance.now(), ms }; if (!ms) glide(); requestRender(); }
function glide() {
  const m = mv, k = m.ms ? Math.min(1, (performance.now() - m.t) / m.ms) : 1, e = 1 - Math.pow(1 - k, 3), da = m.a.clone().sub(m.c), db = m.b.clone().sub(m.d), t = m.c.clone().lerp(m.d, e), sa = da.length(), sb = db.length();
  camera.position.copy(t).addScaledVector(k < 1 ? da.normalize().lerp(db.normalize(), e).normalize() : db.normalize(), sa + (sb - sa) * e); camera.zoom = m.z0 + (m.z1 - m.z0) * e; camera.updateProjectionMatrix();
  controls.target.copy(t); if (k >= 1) mv = null; controls.update(); requestRender();
}
export const DIR0 = new THREE.Vector3(-0.55, -0.83, 0.72), dirNow = () => (mv ? mv.b.clone().sub(mv.d) : camera.position.clone().sub(controls.target)).normalize();
export const faceOn = () => { const d = dirNow(); return Math.abs(d.z) < 0.03 && (Math.abs(d.x) < 0.03 || Math.abs(d.y) < 0.03 || (segVal('view') === 'section' && Math.abs(d.x * cutFrame().t[0] + d.y * cutFrame().t[1]) < 0.03)); };
// The corners of what has to be seen: the model with its base, its marks, the frame of a print, the plates pulled apart.
function corners() {
  const H = M.half, la = laserOn(), pr = printOn(), vx = la ? +$('lVx').value || 1 : VX(), rel = (M.T.max - M.T.min) * vx, up = la ? +$('lGap').value * 2.2 * H : 0, m = pr ? ($('xFrame').checked ? H * 0.14 : 0) : la || !$('sGrid').checked ? 0 : H * 0.13, z1 = Math.max(rel + H * 0.08, la || pr ? 0 : M.buildings.reduce((a, b) => Math.max(a, (b.z0 - M.zRef) * vx + b.z1 - b.z0), 0)) + up, out = [];
  const [bw, be, bs, bn] = la || pr ? [-H, H, -H, H] : M.box;
  for (const x of [bw - m, be + m]) for (const y of [bs - m, bn + m]) for (const z of [-M.plinth, x < 0 && y < 0 ? z1 * 0.75 : z1]) out.push(new THREE.Vector3(x, y, z));
  return { pts: out, mid: new THREE.Vector3(0, 0, rel / 2 + up / 2) };
}
// Looks from a direction, as near as shows the whole model, clear of the bar under the view.
export function fit(dir, ms = 550) {
  if (!M) return;
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; dirty = false;
  const d = dir.clone().normalize(), side = new THREE.Vector3(0, 0, 1).cross(d); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
  const up = d.clone().cross(side), { pts, mid: c } = corners(), H = M.half, padB = (phone() ? 72 : 76) + ($('extra').hidden ? 0 : phone() ? 44 : 62), padT = $('proj').hidden ? 18 : 58, mx = Math.min(0.94, 1 - 88 / w), my = Math.max(0.2, (h - padB - padT) / h);
  if (camera === persp) {
    const tv = Math.tan(camera.fov * rad / 2), th = tv * w / h, need = o => Math.max(...pts.map(p => { const q = p.clone().sub(c); return Math.max(Math.abs(q.dot(side)) / (th * mx), Math.abs(q.dot(up) - o) / (tv * my)) + q.dot(d); }));
    const ups = pts.map(p => p.clone().sub(c).dot(up)), mid = (Math.min(...ups) + Math.max(...ups)) / 2; let best = 1e9, off = 0, cost = 1e9;
    for (let o = mid - H * 0.6; o <= mid + H * 0.6; o += H * 0.024) { const n = need(o), k = n + 0.15 * Math.abs(o - mid); if (k < cost) { cost = k; best = n; off = o; } }
    const t = c.clone().addScaledVector(up, off - (padB - padT) / h * tv * best); go(t.clone().addScaledVector(d, best), t, 1, ms);
  } else {
    let l = 1e9, r = -1e9, b = 1e9, t = -1e9; pts.forEach(p => { const q = p.clone().sub(c), x = q.dot(side), y = q.dot(up); l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); });
    const mpp = Math.max((r - l) / (w * mx), (t - b) / (h * my)), g = c.clone().addScaledVector(side, (l + r) / 2).addScaledVector(up, (b + t) / 2 - (padB - padT) / 2 * mpp); go(g.clone().addScaledVector(d, H * 6), g, (camera.top - camera.bottom) / (h * mpp), ms);
  }
}
export const refit = (force = false) => { if (M && (force || !dirty)) fit(dirNow()); };
// Changes between the two cameras and keeps the size of what is seen.
function setCam(next) {
  const was = camera; if (was === next && controls.object === next) return;
  const h = stage.clientHeight || 600, tgt = controls.target.clone(), pos = was.position.clone(), s = M.half * 1.25, w = stage.clientWidth || 800;
  if (next === ortho) { const D = pos.distanceTo(tgt); ortho.top = s; ortho.bottom = -s; ortho.left = -s * w / h; ortho.right = s * w / h; if (was !== next) ortho.zoom = s / (D * Math.tan(persp.fov * rad / 2)); }
  else if (was !== next) { pos.sub(tgt).setLength(s / was.zoom / Math.tan(persp.fov * rad / 2)).add(tgt); persp.zoom = 1; }
  next.position.copy(pos); camera = next; camera.updateProjectionMatrix(); controls.dispose(); controls = newControls(); controls.target.copy(tgt); camera.lookAt(tgt);
}
// Where a section is seen from: across the cut and a little from above, or straight on when it was seen so before.
const cutDir = f => { const { q, t } = cutFrame(), k = f ? 0 : cutKind() === 'ew' ? 0.25 : -0.25; return new THREE.Vector3(k * t[0] - q[0], k * t[1] - q[1], f ? 0.012 : 0.3); };
export function setView(v, reset = true, ms = 550) {
  if (!M) return;
  const face = v === 'section' && !!parts.cut && parts.cut.children.length > 0 && faceOn();
  if (reset && !mv && camera.position.lengthSq() < 1) camera.position.copy(DIR0).multiplyScalar(M.half * 10);
  setCam(v === 'iso' || v === 'plan' || (v === 'section' && segVal('secKind') === 'ortho') ? ortho : persp);
  const top = v === 'plan'; controls.enableRotate = !top; controls.mouseButtons.LEFT = top ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE; controls.touches.ONE = top ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;   // the plan moves with a plain drag
  controls.screenSpacePanning = top;
  clip.constant = 1e9; clip.normal.set(0, 1, 0);
  if (parts.cut) disposeGroup(parts.cut);
  if (v === 'section') section();
  updateSun();
  barUi();
  if (reset) fit(top ? new THREE.Vector3(0, -0.0002, 1) : v === 'iso' ? new THREE.Vector3(-1, -1, 1) : v === 'section' ? cutDir(face) : DIR0, ms); else controls.update();
  requestRender();
}
seg('view', v => { stopLine(true); setView(v); });
let dirWas = segVal('secDir');   // a second press of "Draw a line" draws a new one
seg('secDir', v => { const again = v === 'line' && dirWas === 'line' && !applying; dirWas = v; if (v === 'line' && M && (again || !lineOf()) && segVal('view') === 'section') return drawCut(); stopLine(true); $('secFlip').value = ''; setView('section'); });
seg('secKind', () => { const keep = dirty; setView('section', false); if (!keep) fit(dirNow(), 0); });
$('viewAll').addEventListener('click', () => fit(dirNow()));
// The plan cannot be turned: the cube goes back to 3D first.
export function unlock() { if (segVal('view') !== 'plan') return; document.querySelectorAll('#view button').forEach(b => b.classList.toggle('on', b.dataset.v === 'persp')); setView('persp', false); }

// ---------- Viewer: orbit around the point clicked, focus on double-click, two fingers pan on a trackpad ----------
const ray = new THREE.Raycaster();
export const hitAt = e => { const h = hitOn(e); return h && h.p; };
// The point under the pointer at the height z, also beside the model.
export function levelAt(e, z) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3());
}
// p: the point of the model under the pointer; b: the building (or wall, bridge deck) whose face it is, if it is one. A
// point on a wall lies on the outline itself, so the plan cannot tell which side of it is meant: the face can.
export function hitOn(e) {
  if (!M || !parts.ground) return null;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects([parts.ground, parts.buildings, parts.base].filter(o => o && o.visible), false)[0];
  if (!hit) return null; if (hit.object !== parts.buildings) return { p: hit.point, b: null };
  const at = parts.buildings.geometry.userData.at, v = hit.faceIndex * 3; let i = 0, j = at.length; while (j - i > 1) { const m = (i + j) >> 1; if (at[m] <= v) i = m; else j = m; }
  return { p: hit.point, b: M.buildings[i] || null };
}
// A tower or a minaret (three times as high as wide) is a few pixels wide: the one that stands next to the pointer, no more than tol pixels away, and not
// behind what is under it (hit).
export function slimAt(e, hit, tol) {
  const r = renderer.domElement.getBoundingClientRect(), W = r.width / 2, H = r.height / 2, x = e.clientX - r.left - W, y = H - (e.clientY - r.top), vx = VX(), v = new THREE.Vector3(), eye = q => -v.copy(q).applyMatrix4(camera.matrixWorldInverse).z;
  const px = d => (camera.isPerspectiveCamera ? H / Math.tan(camera.fov * rad / 2) / d : H * 2 * camera.zoom / (camera.top - camera.bottom)), far = hit ? eye(hit.p) : Infinity, on = q => { v.copy(q).project(camera); return [v.x * W, v.y * H]; }; let best = null, near = tol;
  if (parts.buildings && parts.buildings.visible) M.buildings.forEach(b => {
    if (b.bridge || b.merlon) return; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [p, q] of b.outer) { if (p < x0) x0 = p; if (p > x1) x1 = p; if (q < y0) y0 = q; if (q > y1) y1 = q; }
    const w = Math.max(x1 - x0, y1 - y0) / 2, l = levelsOf(b, vx); if (l.top - l.foot < 6 * w) return;
    const a = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, l.foot), c = a.clone().setZ(l.top), da = eye(a), dc = eye(c); if (Math.min(da, dc) <= 0 && camera.isPerspectiveCamera) return;
    const p = on(a), q = on(c), s = [q[0] - p[0], q[1] - p[1]], t = Math.max(0, Math.min(1, ((x - p[0]) * s[0] + (y - p[1]) * s[1]) / (s[0] * s[0] + s[1] * s[1] || 1))), d = da + (dc - da) * t, k = px(d), off = Math.hypot(x - p[0] - s[0] * t, y - p[1] - s[1] * t) - w * k;
    if (off < near && w * k < 8 && d < far + w + 4 * tol / k) { near = off; best = b; }
  });
  return best;
}
const Z = new THREE.Vector3(0, 0, 1);
function turnAbout(p, axis, ang) {
  const q = new THREE.Quaternion().setFromAxisAngle(axis, ang);
  camera.position.sub(p).applyQuaternion(q).add(p); controls.target.sub(p).applyQuaternion(q).add(p);
}
// Turns about pivot by a drag of dx, dy pixels; the view never goes under the ground. The mouse turns 0.35 degrees a pixel
// round and 0.25 up or down (a quarter turn is all there is that way), the same in every window; a finger goes by the
// height of the view, which on a phone is small.
const MOUSE = [0.35 * rad, 0.25 * rad];
function orbit(pivot, dx, dy, by2 = null) {
  const f = 2 * Math.PI / (renderer.domElement.clientHeight || 600), [kx, k] = by2 || [f, f];
  touched(); turnAbout(pivot, Z, -dx * kx);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setZ(0).normalize(), now = camera.position.clone().sub(controls.target).angleTo(Z);
  const by = Math.max(Math.min(0.03, now), Math.min(Math.max(Math.PI * 0.497, now), now - dy * k)) - now;   // to the limit, not past it
  if (right.lengthSq() > 0.5 && by) turnAbout(pivot, right, by);
  camera.lookAt(controls.target); controls.update(); requestRender();
}
// Left-drag: orbit around the ground or roof under the cursor (OrbitControls alone turns around the middle of the square).
renderer.domElement.addEventListener('pointerdown', e => {
  if (!M || e.button > 1 || e.pointerType === 'touch') return;
  e.stopImmediatePropagation(); e.preventDefault(); stopMove();
  // Shift or the middle button moves the view, and so does a plain drag in the plan: the point that was taken stays under
  // the cursor. Beside the model the view turns about what is in its middle.
  const el = renderer.domElement, moves = e.button === 1 || e.shiftKey || e.ctrlKey || e.metaKey || !controls.enableRotate, pivot = moves ? atScreen(e.clientX, e.clientY) : hitAt(e) || midPoint();
  let x0 = e.clientX, y0 = e.clientY; el.setPointerCapture(e.pointerId);
  const move = ev => { const dx = ev.clientX - x0, dy = ev.clientY - y0; x0 = ev.clientX; y0 = ev.clientY; if (moves) slide(pivot, dx, dy); else orbit(pivot, dx, dy, MOUSE); };
  const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}, { capture: true });
// Fingers, as in a map: one turns about what it touches and lets the model run on for a moment (in the plan it moves it);
// two move it, pinch at the point between them and twist it round. OrbitControls does not see them.
const fingers = new Map();
let pivot = null, travel = null, two = false, trail = [];
const atScreen = (x, y) => {   // the point of the model under the screen, or level with the middle of the view
  const hit = hitAt({ clientX: x, clientY: y }); if (hit) return hit;
  const r = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), camera);
  const n = camera.getWorldDirection(new THREE.Vector3()), t = controls.target.clone().sub(ray.ray.origin).dot(n) / ray.ray.direction.dot(n);
  return ray.ray.at(t, new THREE.Vector3());
};
const midPoint = () => { const r = renderer.domElement.getBoundingClientRect(); return hitAt({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }) || controls.target.clone(); };
const moveView = off => { camera.position.add(off); controls.target.add(off); };
function pan(p, dx, dy) {
  const h = renderer.domElement.clientHeight || 600, m = camera.matrixWorld;
  const s = camera.isPerspectiveCamera ? 2 * Math.max(1, depthOf(p)) * Math.tan(camera.fov * rad / 2) / h : (camera.top - camera.bottom) / camera.zoom / h;
  const right = new THREE.Vector3().setFromMatrixColumn(m, 0), flat = camera.getWorldDirection(new THREE.Vector3()).negate().angleTo(Z), level = !controls.screenSpacePanning && flat < 1.3;
  const upv = level ? Z.clone().cross(right).normalize() : new THREE.Vector3().setFromMatrixColumn(m, 1);   // along the ground, but in a plan and a section as on the screen
  moveView(right.multiplyScalar(-dx * s).add(upv.multiplyScalar(dy * s / (level ? Math.max(0.35, Math.cos(flat)) : 1))));
}
function slide(p, dx, dy) { touched(); pan(p, dx, dy); camera.lookAt(controls.target); controls.update(); requestRender(); }
const depthOf = p => p.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
// Zooms by k and keeps p where it is on the screen. The camera and its target move together, so the view never turns. (In
// perspective the target is first brought as far away as p, straight ahead: the limits are then those of the place that is
// zoomed to, not of an older one.)
function zoomAt(p, k) {
  if (camera.isPerspectiveCamera) {
    const d = Math.max(1, depthOf(p)), to = Math.max(Math.min(d, M.half * 0.04), Math.min(Math.max(d, M.half * 12), d / k)); k = d / to;
    controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), d);
    camera.position.sub(p).divideScalar(k).add(p); controls.target.sub(p).divideScalar(k).add(p);
  } else {
    const was = camera.zoom; camera.zoom = Math.max(was * Math.min(1, k), Math.min(was * k, 60)); k = camera.zoom / was; camera.updateProjectionMatrix();
    const n = camera.getWorldDirection(new THREE.Vector3()), off = p.clone().sub(controls.target); off.addScaledVector(n, -off.dot(n)); moveView(off.multiplyScalar(1 - 1 / k));
  }
}
const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
renderer.domElement.addEventListener('pointerdown', e => {
  if (!M || e.pointerType !== 'touch') return;
  e.stopImmediatePropagation(); stopMove();
  if (e.isPrimary) fingers.clear();   // a finger whose end was never told
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) {}
  if (fingers.size === 1) { two = false; travel = { x: e.clientX, y: e.clientY, on: false }; trail = []; pivot = atScreen(e.clientX, e.clientY); } else if (!two) { two = true; const m = pair(); pivot = atScreen(m.x, m.y); }
}, { capture: true });
renderer.domElement.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f) return;
  e.stopImmediatePropagation();
  if (fingers.size > 1) {
    const was = pair(); f.x = e.clientX; f.y = e.clientY; const is = pair(), p = pivot;   // the point first held stays between the fingers
    touched(); pan(p, is.x - was.x, is.y - was.y); camera.updateMatrixWorld();
    if (was.d > 10 && is.d > 10) zoomAt(p, is.d / was.d);
    if (controls.enableRotate) turnAbout(p, Z, Math.atan2(Math.sin(is.a - was.a), Math.cos(is.a - was.a)));
    camera.lookAt(controls.target); controls.update(); requestRender(); return;
  }
  const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
  if (two || !travel) return;   // the finger left after a pinch does nothing
  if (!travel.on) { if (Math.hypot(e.clientX - travel.x, e.clientY - travel.y) < 8) return; travel.on = true; }
  if (controls.enableRotate) { orbit(pivot, dx, dy); trail.push({ t: e.timeStamp, dx, dy }); } else { slide(pivot, dx, dy); }
}, { capture: true });
for (const n of ['pointerup', 'pointercancel']) renderer.domElement.addEventListener(n, e => {
  if (!fingers.delete(e.pointerId) || fingers.size || two || n === 'pointercancel' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const last = trail.filter(m => e.timeStamp - m.t < 90); if (last.length < 2) return;
  const ms = Math.max(30, e.timeStamp - last[0].t), v = k => last.reduce((s, m) => s + m[k], 0) / ms;
  if (Math.hypot(v('dx'), v('dy')) > 0.15) fling = { pivot, vx: v('dx'), vy: v('dy'), t: performance.now() };
}, { capture: true });
function coast() {
  const now = performance.now(), dt = Math.min(50, now - fling.t), k = Math.exp(-dt / 220); fling.t = now;
  if (dt > 0) { orbit(fling.pivot, fling.vx * dt, fling.vy * dt); fling.vx *= k; fling.vy *= k; }
  if (Math.hypot(fling.vx, fling.vy) < 0.02) fling = null;
}
for (const n of ['gesturestart', 'gesturechange']) stage.addEventListener(n, e => e.preventDefault());   // Safari's own pinch
// Double-click: glide to the point and come a little closer.
renderer.domElement.addEventListener('dblclick', e => {
  const p = hitAt(e); if (!p) return; touched();
  const back = camera.position.clone().sub(controls.target); if (camera.isPerspectiveCamera) back.setLength(0.6 * Math.max(1, depthOf(p)));
  go(p.clone().add(back), p, camera.isPerspectiveCamera ? camera.zoom : camera.zoom * 1.6, 320);
});
stage.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });   // no scroll cursor on the middle button
// One notch of a wheel goes a sixth nearer or away, over a tenth of a second, and more notches add up; a pinch follows the
// fingers. The point under the cursor stays there. Over the sky, it is the point level with the middle of the view.
function wheelZoom(e, pinch) {
  const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), by = pinch ? -px * 0.01 : -Math.max(-3, Math.min(3, px / 100)) * 0.17; if (!by) return;
  const had = nearer; stopMove(); touched(); const p = had && Math.hypot(e.clientX - had.x, e.clientY - had.y) < 4 ? had.p : atScreen(e.clientX, e.clientY);
  nearer = { p, x: e.clientX, y: e.clientY, left: (had ? had.left : 0) + by, t: performance.now(), now: pinch || matchMedia('(prefers-reduced-motion: reduce)').matches }; requestRender();
}
function comeNearer() {
  const z = nearer, t = performance.now(), part = z.now || Math.abs(z.left) < 0.002 ? z.left : z.left * (1 - Math.exp(-Math.min(50, t - z.t) / 45)); z.t = t; z.left -= part;
  camera.updateMatrixWorld(); zoomAt(z.p, Math.exp(part)); controls.update(); requestRender(); queueHash(); if (!z.left) nearer = null;
}
// A trackpad scrolls in small steps (and sideways), a mouse wheel in notches: two fingers pan, the wheel zooms.
// A pinch comes as a wheel with Ctrl and zooms.
renderer.domElement.addEventListener('wheel', e => {
  if (!M) return; e.preventDefault(); e.stopImmediatePropagation();
  const notch = e.deltaMode !== 0 || (e.deltaX === 0 && (Math.abs(e.deltaY) >= 40 || (!!e.wheelDeltaY && e.wheelDeltaY % 120 === 0)));   // (on an enlarged screen a notch counts fewer pixels)
  if (e.ctrlKey || notch) return wheelZoom(e, e.ctrlKey && !notch);
  stopMove(); touched();
  const el = renderer.domElement, d = camera.position.distanceTo(controls.target);
  const s = camera.isPerspectiveCamera ? 2 * d * Math.tan(camera.fov * rad / 2) / el.clientHeight : (camera.top - camera.bottom) / camera.zoom / el.clientHeight;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const off = right.multiplyScalar(e.deltaX * s).add(upv.multiplyScalar(-e.deltaY * s));
  camera.position.add(off); controls.target.add(off); controls.update(); requestRender();
}, { capture: true, passive: false });
window.addEventListener('atools:theme', () => {
  if (!M || !parts.frame) return;
  scene.background = new THREE.Color(viewBg()); stage.style.background = viewBg();
  world.remove(parts.frame); disposeGroup(parts.frame); parts.frame = frame(); parts.frame.visible = gridSeen(); world.add(parts.frame); selOutline(); nameHouses(); requestRender();
});
