// Site Model: the 3D scene, the sun, the views, the mouse and the view cube. The list of parts is in ../app.js.
import './paint.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { $, M, rad, seg, segVal, site, SIZE } from './site.js';
import { contourInterval } from './build.js';
import { lodTris, paint, sty, viewBg } from './paint.js';
import { drawNames } from './labels.js';
import { clearPins, placeArrow, section, select, selOutline } from './inspect.js';
import { seasonText } from './report.js';
import { placeRef, queueHash } from './files.js';

// ---------- 3D scene ----------
export const stage = $('stage');
export const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);
export const namesCv = document.createElement('canvas'); namesCv.className = 'tm-names'; renderer.domElement.after(namesCv);   // place names, drawn over the view
export const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(32, 1, 1, 100000), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100000, 100000);
persp.up.set(0, 0, 1); ortho.up.set(0, 0, 1);
export let camera = persp;
export let controls = newControls();
// Mouse: left-drag orbits (around the point under the cursor, below), Shift+drag or the middle button pans, the wheel
// zooms to the cursor. The right button does nothing: in Opera, right-hold + drag is a mouse gesture (back, reload).
function newControls() {
  const c = new OrbitControls(camera, renderer.domElement);
  c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: null };
  c.zoomToCursor = true; c.enableDamping = false;
  c.addEventListener('change', () => { requestRender(); if (M) queueHash(); });   // the shared link follows the camera
  return c;
}
const hemi = new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 1.35); hemi.position.set(0, 0, 1); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.castShadow = true; scene.add(sun, sun.target);
export const world = new THREE.Group(); scene.add(world);
export const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let need = true;
export const requestRender = () => { need = true; };
function loop() { requestAnimationFrame(loop); if (!need) return; need = false; renderer.render(scene, camera); if (M) drawNames(); updateCube(); placeArrow(); }
loop();
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, true); persp.aspect = w / h; persp.updateProjectionMatrix();
  const s = ortho.top; ortho.left = -s * w / h; ortho.right = s * w / h; ortho.updateProjectionMatrix(); requestRender();
}
new ResizeObserver(resize).observe(stage);

export let parts = {};
export const VX = () => +$('vx').value;
export function disposeGroup(gr) { gr.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }); gr.clear(); }

export function buildScene() {
  disposeGroup(world); parts = {};
  const st = sty(); scene.background = new THREE.Color(viewBg()); stage.parentElement.style.background = viewBg();
  const T = M.T, half = M.half, n = T.n, vx = VX();
  M.zRef = T.min; M.plinth = Math.max(3, SIZE * 0.025);
  const zr = v => (v - M.zRef) * vx;
  // Ground.
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; pos[3 * k] = -half + i * T.step; pos[3 * k + 1] = -half + j * T.step; pos[3 * k + 2] = zr(T.z[k]); uv[2 * k] = i / (n - 1); uv[2 * k + 1] = j / (n - 1); }
  let q = 0; for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n + 1, d = a + n; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d; }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(new THREE.BufferAttribute(idx, 1)); gg.computeVertexNormals();
  const tex = new THREE.CanvasTexture(paint(Math.min(4096, renderer.capabilities.maxTextureSize)));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true;
  parts.ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, clippingPlanes: [clip], clipShadows: true }));
  parts.ground.receiveShadow = true; parts.ground.castShadow = true; world.add(parts.ground);
  // Plinth: walls along the four edges and a bottom.
  parts.base = new THREE.Mesh(plinthGeometry(), new THREE.MeshStandardMaterial({ color: st.base, roughness: 1, clippingPlanes: [clip], side: THREE.DoubleSide }));
  parts.base.receiveShadow = true; world.add(parts.base);
  // Buildings.
  parts.buildings = new THREE.Mesh(buildingGeometry(), new THREE.MeshStandardMaterial({ color: st.house, roughness: 0.95, clippingPlanes: [clip], clipShadows: true }));
  parts.buildings.castShadow = parts.buildings.receiveShadow = true; parts.buildings.visible = $('sBuild').checked; world.add(parts.buildings);
  // Trees.
  parts.trees = treeMeshes(st); parts.trees.visible = $('sTrees').checked; world.add(parts.trees);
  // Frame with distance and height ticks.
  parts.frame = frame(); parts.frame.visible = $('sGrid').checked; world.add(parts.frame);
  parts.cut = new THREE.Group(); world.add(parts.cut);
  // Place names, and a pale sea surface over the sea floor.
  parts.labels = placeLabels(); parts.labels.visible = $('sLabels').checked; world.add(parts.labels);
  if (M.bathy) {
    const sg = new THREE.PlaneGeometry(2 * half, 2 * half); sg.translate(0, 0, (0 - M.zRef) * vx);
    parts.sea = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: st.water, transparent: true, opacity: 0.45, roughness: 0.3, depthWrite: false, clippingPlanes: [clip] }));
    parts.sea.renderOrder = 2; world.add(parts.sea);
  }
  // Sun paths; light and shadow camera cover the site, the sun stands where it is on the chosen day and time.
  parts.paths = sunPaths(); parts.paths.visible = $('sPaths').checked; world.add(parts.paths);
  sun.target.position.set(0, 0, 0);
  const sc = sun.shadow.camera, r = half * 1.6; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = half * 10; sc.updateProjectionMatrix();
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = SIZE / 2000;
  if (sun.shadow.map && sun.shadow.map.width !== 4096) { sun.shadow.map.dispose(); sun.shadow.map = null; }   // made at 512 px before the first model: make it again at the new size
  renderer.shadowMap.enabled = $('sShadow').checked;
  $('cube').hidden = false; $('scaleNote').hidden = false; clearPins(); select(null);
  $('scaleNote').textContent = `${SIZE >= 1000 ? SIZE / 1000 + ' km' : SIZE + ' m'} square · ${M.T.src} · contours ${contourInterval() || 'off'}${contourInterval() ? ' m' : ''}${vx > 1 ? ' · heights ×' + vx : ''}`;
  setView(segVal('view') || 'persp', !M.viewSet); M.viewSet = true;
  updateSun(); placeRef();
  requestRender();
}
function plinthGeometry() {
  const T = M.T, n = T.n, half = M.half, vx = VX(), zb = -M.plinth, P = [], zr = v => (v - M.zRef) * vx;
  const edge = (pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1]; P.push(ax, ay, zb, bx, by, zb, bx, by, bz, ax, ay, zb, bx, by, bz, ax, ay, az); } };
  const E = (i, j) => [-half + i * T.step, -half + j * T.step, zr(T.z[j * n + i])];
  edge([...Array(n)].map((_, i) => E(i, 0))); edge([...Array(n)].map((_, j) => E(n - 1, j)));
  edge([...Array(n)].map((_, i) => E(n - 1 - i, n - 1))); edge([...Array(n)].map((_, j) => E(0, n - 1 - j)));
  P.push(-half, -half, zb, half, half, zb, half, -half, zb, -half, -half, zb, -half, half, zb, half, half, zb);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
// Where a solid starts, from its base: a little under the ground, or a merlon on top of its wall piece (lift).
export const footOf = (b, sink) => (b.lift != null ? b.lift : -sink);
export function buildingTris(b, vx) {
  if (b.lod2) return lodTris(b, (b.z0 - M.zRef) * vx - 0.3, (b.zm - M.zRef) * vx);
  const zb = (b.z0 - M.zRef) * vx, z0 = zb + footOf(b, 0.3), z1 = zb + (b.z1 - b.z0), rings = [b.outer, ...b.holes];
  return [...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true)];
}
export function buildingGeometry() {
  const vx = VX(), P = [];
  M.buildings.forEach(b => { try { buildingTris(b, vx).forEach(t => t.forEach(p => P.push(p[0], p[1], p[2]))); } catch (e) {} });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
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
// ink: the frame's ticks stand on the view, so they follow the theme; names on the ground stay dark.
function label(text, size, ink = '#4a4945') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 44; g.font = `500 ${fs}px Inter, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 8; c.width = w; c.height = fs + 12; g.font = `500 ${fs}px Inter, sans-serif`; g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(text, 4, c.height / 2);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); s.scale.set(size * w / c.height, size, 1); s.renderOrder = 10; s.userData.aspect = w / c.height; return s;
}
// ---------- Sun ----------
export const sunTz = () => ATSun.guessTz((M || { site }).site.lat, (M || { site }).site.lng);
export function sunDate(v = segVal('sunDay')) { const Y = new Date().getFullYear(); if (v === 'today') { const d = new Date(); return { Y, M: d.getMonth() + 1, D: d.getDate() }; } const [m, d] = v.split('-').map(Number); return { Y, M: m, D: d }; }
export const sunAt = (t, d = sunDate()) => ATSun.position(new Date(Date.UTC(d.Y, d.M - 1, d.D) + (t - sunTz()) * 36e5), (M || { site }).site.lat, (M || { site }).site.lng);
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
export function updateSun(tAt = null) {
  const t = tAt == null ? +$('sunTime').value : tAt; $('sunTimeV').textContent = hhmm(t);
  if (!M) return;
  const p = sunAt(t), d = sunDate(), half = M.half, dayTxt = new Date(Date.UTC(d.Y, d.M - 1, d.D)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  if (p.alt > 0) {
    const R = half * 4; sun.position.set(R * Math.sin(p.az) * Math.cos(p.alt), R * Math.cos(p.az) * Math.cos(p.alt), R * Math.sin(p.alt));
    sun.intensity = 0.5 + 1.6 * Math.min(1, Math.sin(p.alt) * 2.2); hemi.intensity = 1.35;
  } else { sun.intensity = 0; hemi.intensity = 0.8; }
  const dot = parts.paths && parts.paths.getObjectByName('sunNow');
  if (dot) { dot.visible = p.alt > 0; dot.position.set(...domeAt(p, half * 1.25, 0)); }
  const tz = sunTz();
  $('sunNote').textContent = p.alt > 0 ? `${dayTxt}, ${hhmm(t)} (UTC${tz >= 0 ? '+' : ''}${tz}): the sun stands ${Math.round(p.alt / rad)}° high in the ${DIR8[Math.round(p.az / rad / 45) % 8]} (${Math.round(p.az / rad)}°). Shadows fall from the ground, buildings and trees.` : `${dayTxt}, ${hhmm(t)}: the sun is below the horizon.`;
  requestRender();
}
seg('sunDay', () => updateSun());
$('sunTime').addEventListener('input', () => { stopPlay(); updateSun(); });
$('sPaths').addEventListener('change', () => { if (parts.paths) { parts.paths.visible = $('sPaths').checked && segVal('view') !== 'plan'; requestRender(); } });
let playing = 0;
function stopPlay() { if (playing) { cancelAnimationFrame(playing); playing = 0; $('sunPlay').textContent = 'Play the day'; } }
$('sunPlay').addEventListener('click', () => {
  if (playing) return stopPlay();
  let rise = 12, set = 12; for (let t = 0; t <= 24; t += 0.05) if (sunAt(t).alt > 0) { rise = Math.min(rise, t); set = Math.max(set, t); }
  const t0 = performance.now(), dur = 12000; $('sunPlay').textContent = 'Stop';
  const stepF = now => { const f = Math.min(1, (now - t0) / dur), t = rise + (set - rise) * f; $('sunTime').value = Math.max(4, Math.min(21, t)); updateSun(t); playing = f < 1 ? requestAnimationFrame(stepF) : 0; if (!playing) $('sunPlay').textContent = 'Play the day'; };
  playing = requestAnimationFrame(stepF);
});
// Wind rose of the chosen season: eight petals, length by frequency, colour by mean speed.
export function drawRose() {
  const el = $('rose'); if (!M || !M.wind) { el.innerHTML = M ? '<span></span><span>No wind record: Open-Meteo could not be reached.</span>' : ''; return; }
  const R = ATSunWind.rose(M.wind.hours, ATSunWind.seasonMonths($('season').value, M.site.lat)), mx = Math.max(...R.freq, 0.01), col = v => ATClimate.BIN_COLORS[Math.min(4, Math.floor(v / 2))];
  const wedge = (k, r) => { const a0 = (k * 45 - 20) * rad, a1 = (k * 45 + 20) * rad; return `M66 66 L${(66 + r * Math.sin(a0)).toFixed(1)} ${(66 - r * Math.cos(a0)).toFixed(1)} A${r} ${r} 0 0 1 ${(66 + r * Math.sin(a1)).toFixed(1)} ${(66 - r * Math.cos(a1)).toFixed(1)}Z`; };
  let svg = `<svg viewBox="0 0 132 132"><circle cx="66" cy="66" r="54" fill="none" stroke="#dcd8cf"/><circle cx="66" cy="66" r="27" fill="none" stroke="#ebe8e1"/>`;
  R.freq.forEach((f, k) => { if (f > 0) svg += `<path d="${wedge(k, 6 + 48 * f / mx)}" fill="${col(R.speed[k])}" stroke="#fff" stroke-width="0.6"/>`; });
  svg += ['N', 'E', 'S', 'W'].map((t, k) => `<text x="${66 + 62 * Math.sin(k * Math.PI / 2)}" y="${66 - 62 * Math.cos(k * Math.PI / 2) + 3}" font-size="8" text-anchor="middle" fill="#6d6a63">${t}</text>`).join('') + '</svg>';
  const top = R.freq.indexOf(Math.max(...R.freq)), mean = R.freq.reduce((a, f, k) => a + f * R.speed[k], 0) / Math.max(1e-6, R.freq.reduce((a, f) => a + f, 0));
  el.innerHTML = svg + `<span>Wind ${M.wind.year}, ${seasonText(true)}: mostly from the ${DIR8[top]} (${Math.round(100 * R.freq[top])}% of hours), ${mean.toFixed(1)} m/s on average; calm ${Math.round(100 * R.calm)}%. Petals: how often; colour: mean speed (pale under 2 m/s, dark over 8). ERA5 via Open-Meteo.</span>`;
}
// The names' anchors: the ground under each place, read again on every draw (the list can change).
function placeLabels() { (M.places || []).forEach(p => { p._z = null; }); const gr = new THREE.Group(); gr.name = 'names'; return gr; }
const frameInk = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#bdbbb4' : '#4a4945';
function frame() {
  const gr = new THREE.Group(), half = M.half, zb = -M.plinth, P = [], d = SIZE * 0.04;
  const tickEvery = SIZE <= 500 ? 100 : SIZE <= 1000 ? 250 : SIZE <= 2000 ? 500 : 1000;
  const lab = SIZE * 0.022, fmt = v => v >= 1000 ? (v / 1000) + ' km' : v + ' m';
  for (let v = 0; v <= SIZE + 1e-6; v += tickEvery) {
    const x = -half + v; P.push(x, -half - d * 0.3, zb, x, -half - d, zb); const s = label(fmt(v), lab, frameInk()); s.position.set(x, -half - d * 1.8, zb); gr.add(s);
    const y = -half + v; P.push(half + d * 0.3, y, zb, half + d, y, zb); if (v > 0) { const s2 = label(fmt(v), lab, frameInk()); s2.position.set(half + d * 2.4, y, zb); gr.add(s2); }
  }
  P.push(-half, -half - d * 0.6, zb, half, -half - d * 0.6, zb, half + d * 0.6, -half, zb, half + d * 0.6, half, zb);
  // Height axis at the north-west corner, in metres above sea level.
  const vx = VX(), T = M.T, minGap = lab * 1.6 / vx, hs = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000].find(s => (T.max - T.min) / s <= 6 && s >= minGap) || 5000;
  const top = T.max + hs * 0.5;
  P.push(-half - d * 0.6, half, zb, -half - d * 0.6, half, (top - M.zRef) * vx);
  for (let h = Math.ceil(T.min / hs) * hs; h <= top; h += hs) { const z = (h - M.zRef) * vx; P.push(-half - d * 0.6, half, z, -half - d, half, z); const s = label(Math.round(h) + ' m', lab * 0.9, frameInk()); s.position.set(-half - d * 2.6, half, z); gr.add(s); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  gr.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: document.documentElement.getAttribute('data-theme') === 'dark' ? 0xa9a69e : 0x77736b })));
  return gr;
}

// ---------- Views ----------
export function setView(v, reset = true) {
  if (!M) return;
  const half = M.half, zc = (M.T.max - M.T.min) * VX() / 2, w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  $('secBox').hidden = v !== 'section';
  const ortho3 = v !== 'persp';
  const next = ortho3 ? ortho : persp;
  if (next !== camera || reset) {
    const tgt = new THREE.Vector3(0, 0, zc);
    camera = next; controls.dispose(); controls = newControls();
    controls.target.copy(tgt);
    const D = half * 3.2;
    if (v === 'persp') camera.position.set(-half * 2.2, -half * 3.3, half * 2.6);
    if (v === 'axo') camera.position.set(-D, -D, D * 0.8165);
    if (v === 'plan') camera.position.set(0, 0, D * 2);
    if (v === 'section') { const ns = segVal('secDir') !== 'ew', E = half * 2.6; camera.position.set(ns ? -E * 0.25 : -E, ns ? -E : -E * 0.25, E * 0.42); }
    if (ortho3) { const s = half * 1.25; ortho.top = s; ortho.bottom = -s; ortho.left = -s * w / h; ortho.right = s * w / h; ortho.zoom = 1; ortho.updateProjectionMatrix(); }
    camera.lookAt(tgt);
  }
  controls.enableRotate = v !== 'plan';
  controls.mouseButtons.LEFT = v === 'plan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;   // the plan pans with a plain drag
  if (v === 'plan') { controls.screenSpacePanning = true; }
  clip.constant = 1e9; clip.normal.set(0, 1, 0);
  if (parts.cut) disposeGroup(parts.cut);
  if (v === 'section') section();
  if (parts.paths) parts.paths.visible = $('sPaths').checked && v !== 'plan';   // the dome reads in 3D, not from above
  controls.update(); requestRender();
}
seg('view', v => setView(v));
$('viewReset').addEventListener('click', () => setView(segVal('view') || 'persp', true));
const VXS = [1, 1.5, 2, 3];
$('vxBtn').addEventListener('click', () => { const e = $('vx'), i = VXS.findIndex(x => x >= +e.value + 0.01); e.value = VXS[i < 0 ? 0 : i]; e.dispatchEvent(new Event('input')); });

// ---------- Viewer: orbit around the point clicked, focus on double-click, two fingers pan on a trackpad ----------
const ray = new THREE.Raycaster();
export function hitAt(e) {
  if (!M || !parts.ground) return null;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects([parts.ground, parts.buildings, parts.base].filter(o => o && o.visible), false)[0];
  return hit ? hit.point : null;
}
const Z = new THREE.Vector3(0, 0, 1);
function turnAbout(p, axis, ang) {
  const q = new THREE.Quaternion().setFromAxisAngle(axis, ang);
  camera.position.sub(p).applyQuaternion(q).add(p); controls.target.sub(p).applyQuaternion(q).add(p);
}
// Left-drag: orbit around the ground or roof under the cursor (OrbitControls alone turns around the middle of the square).
renderer.domElement.addEventListener('pointerdown', e => {
  if (!M || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.pointerType === 'touch' || segVal('view') === 'plan') return;
  e.stopImmediatePropagation(); e.preventDefault();
  const el = renderer.domElement, pivot = hitAt(e) || controls.target.clone();
  let x0 = e.clientX, y0 = e.clientY; el.setPointerCapture(e.pointerId);
  const move = ev => {
    const k = 2 * Math.PI / (el.clientHeight || 600), dx = ev.clientX - x0, dy = ev.clientY - y0; x0 = ev.clientX; y0 = ev.clientY;
    turnAbout(pivot, Z, -dx * k);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setZ(0).normalize();
    const next = camera.position.clone().sub(controls.target).angleTo(Z) - dy * k;
    if (right.lengthSq() > 0.5 && next > 0.03 && next < Math.PI / 2 + 0.35) turnAbout(pivot, right, -dy * k);
    camera.lookAt(controls.target); controls.update(); requestRender();
  };
  const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}, { capture: true });
// Double-click: glide to the point and come a little closer.
renderer.domElement.addEventListener('dblclick', e => {
  const p = hitAt(e); if (!p) return;
  const t0 = controls.target.clone(), c0 = camera.position.clone(), c1 = p.clone().add(c0.clone().sub(t0).multiplyScalar(camera.isPerspectiveCamera ? 0.6 : 1));
  const z0 = camera.zoom, z1 = camera.isPerspectiveCamera ? z0 : z0 * 1.6, start = performance.now();
  const glide = now => {
    const u = Math.min(1, (now - start) / 320), s = u * u * (3 - 2 * u);
    controls.target.lerpVectors(t0, p, s); camera.position.lerpVectors(c0, c1, s);
    if (!camera.isPerspectiveCamera) { camera.zoom = z0 + (z1 - z0) * s; camera.updateProjectionMatrix(); }
    controls.update(); requestRender(); if (u < 1) requestAnimationFrame(glide);
  };
  requestAnimationFrame(glide);
});
// A trackpad scrolls in small steps (and sideways), a mouse wheel in notches: two fingers pan, the wheel zooms.
// A pinch comes as a wheel with Ctrl and zooms.
renderer.domElement.addEventListener('wheel', e => {
  if (!M || e.ctrlKey || e.deltaMode !== 0 || !(e.deltaX !== 0 || Math.abs(e.deltaY) < 40)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const el = renderer.domElement, d = camera.position.distanceTo(controls.target);
  const s = camera.isPerspectiveCamera ? 2 * d * Math.tan(camera.fov * rad / 2) / el.clientHeight : (camera.top - camera.bottom) / camera.zoom / el.clientHeight;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const off = right.multiplyScalar(e.deltaX * s).add(upv.multiplyScalar(-e.deltaY * s));
  camera.position.add(off); controls.target.add(off); controls.update(); requestRender();
}, { capture: true, passive: false });
window.addEventListener('atools:theme', () => {
  if (!M || !parts.frame) return;
  scene.background = new THREE.Color(viewBg()); stage.parentElement.style.background = viewBg();
  world.remove(parts.frame); disposeGroup(parts.frame); parts.frame = frame(); parts.frame.visible = $('sGrid').checked; world.add(parts.frame); selOutline(); requestRender();
});

// ---------- View cube: turns with the camera; a face turns the view to look from that side ----------
const CUBE = { top: [0, 0, 1], n: [0, 1, 0], s: [0, -1, 0], e: [1, 0, 0], w: [-1, 0, 0] };
function updateCube() {
  const el = $('cubeBox'); if (!el) return;
  // world (x east, y north, z up) to the screen: the camera's rotation, with y flipped for CSS (y down)
  const e = camera.matrixWorldInverse.elements, m = [];
  for (let c = 0; c < 3; c++) m.push(e[c * 4], -e[c * 4 + 1], e[c * 4 + 2], 0);
  m.push(0, 0, 0, 1);
  el.style.transform = `matrix3d(${m.map(v => +v.toFixed(5)).join(',')})`;
}
$('cube').addEventListener('click', e => {
  const f = e.target.closest('[data-face]'); if (!f || !M) return;
  if (segVal('view') !== 'persp') document.querySelector('#view button[data-v="persp"]').click();
  const [x, y, z] = CUBE[f.dataset.face], t = controls.target, d = camera.position.distanceTo(t);
  camera.position.set(t.x + x * d + (z ? 0 : 0), t.y + y * d - (z ? d * 1e-3 : 0), t.z + z * d);   // from the top: north up
  camera.lookAt(t); controls.update(); requestRender();
});
