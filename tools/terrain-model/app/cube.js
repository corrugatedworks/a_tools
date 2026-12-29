// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the view cube, with six faces, twelve edges and eight corners. A click looks from that side, a drag turns
// the model. The list of parts is in ../app.js.
import * as THREE from 'three';
import { $, M } from './site.js';
import { camera, controls, fit, stopMove, touched, unlock, requestRender } from './view.js';

const dark = () => document.documentElement.getAttribute('data-theme') === 'dark';
const S = 0.66, FACE = { '1,0,0': 'E', '-1,0,0': 'W', '0,1,0': 'N', '0,-1,0': 'S', '0,0,1': 'TOP' };
const parts = [], scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1.86, 1.86, 1.86, -1.86, 0.1, 20); cam.up.set(0, 0, 1);
let renderer = null, hot = null;
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
  const d = [x, y, z], n = d.filter(Boolean).length; if (!n) continue;
  let q;   // the outline of this piece
  if (n === 3) q = [[x, y * S, z * S], [x * S, y, z * S], [x * S, y * S, z]];
  else if (n === 2) { const f = d.findIndex(k => !k), [a, b] = [0, 1, 2].filter(k => k !== f), at = (A, B, F) => { const o = [0, 0, 0]; o[a] = A; o[b] = B; o[f] = F; return o; }; q = [at(d[a], d[b] * S, -S), at(d[a], d[b] * S, S), at(d[a] * S, d[b], S), at(d[a] * S, d[b], -S)]; }
  else { const nrm = new THREE.Vector3(...d), up = z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1), rt = up.clone().cross(nrm); q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => nrm.clone().addScaledVector(rt, a * S).addScaledVector(up, b * S).toArray()); }
  const g = new THREE.BufferGeometry(), t = q.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]; g.setAttribute('position', new THREE.Float32BufferAttribute(t.flatMap(i => q[i]), 3));
  if (n === 1) { const UV = [[0, 0], [1, 0], [1, 1], [0, 1]]; g.setAttribute('uv', new THREE.Float32BufferAttribute(t.flatMap(i => UV[i]), 2)); }
  const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), e = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(q.map(p => new THREE.Vector3(...p).multiplyScalar(1.004))), new THREE.LineBasicMaterial());
  o.userData = { d, n, label: FACE[d.join()] || '', e }; parts.push(o); scene.add(o, e);
}
function theme() {
  const dk = dark();
  parts.forEach(o => {
    const { n, label, e } = o.userData, h = o === hot;
    o.material.color.set(h ? (n === 1 ? 0xffffff : dk ? 0xe07a5c : 0xb8452c) : n === 1 ? 0xffffff : n === 2 ? (dk ? 0x45423b : 0xe3ded3) : dk ? 0x8a8478 : 0xa59d8e); e.material.color.set(dk ? 0x8f897d : 0x6b665c);
    if (n !== 1) return;
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = h ? (dk ? '#e07a5c' : '#b8452c') : dk ? '#2a2825' : '#fff'; g.fillRect(0, 0, 128, 128); g.fillStyle = h ? '#fff' : dk ? '#efece5' : '#1c1b19';
    g.font = `700 ${label.length > 1 ? 50 : 76}px "Schibsted Grotesk", Inter, sans-serif`; const m = g.measureText(label);
    g.fillText(label, 64 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, 64 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    if (o.material.map) o.material.map.dispose(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; o.material.map = t; o.material.needsUpdate = true;
  });
  requestRender();
}
export function drawCube() {
  const el = $('cube'), w = el.clientWidth; if (!w || !M) return;
  if (!renderer) { renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true }); theme(); }
  const pr = Math.min(devicePixelRatio, 2); if (el.width !== Math.round(w * pr)) { renderer.setPixelRatio(pr); renderer.setSize(w, w, false); }
  cam.position.copy(camera.position).sub(controls.target).normalize().multiplyScalar(8); cam.lookAt(0, 0, 0); renderer.render(scene, cam);
}
// Where a face, an edge or a corner lies on the screen (for tests): [x, y] on the page, or null when it is hidden.
export function cubePoint(d) {
  const r = $('cube').getBoundingClientRect(), n = d.filter(Boolean).length, v = new THREE.Vector3(...d).multiplyScalar(n === 1 ? 1 : n === 2 ? 0.83 : 0.77); if (v.dot(cam.position) <= 0) return null;
  v.project(cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
}
{ const c = $('cube'), ray = new THREE.Raycaster();
  const at = e => { const r = c.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const h = ray.intersectObjects(parts)[0]; return h ? h.object : null; };
  const over = o => { if (o !== hot) { hot = o; theme(); c.style.cursor = o ? 'pointer' : 'grab'; } };
  let down = null;
  c.addEventListener('pointerdown', e => { if (e.button) return; down = { x: e.clientX, y: e.clientY, m: false }; c.setPointerCapture(e.pointerId); over(at(e)); });
  c.addEventListener('pointermove', e => {
    if (!down) return over(at(e));
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (!down.m && Math.hypot(dx, dy) < 5) return;
    if (!down.m) { down.m = true; unlock(); stopMove(); over(null); touched(); }
    down.x = e.clientX; down.y = e.clientY;
    const s = new THREE.Spherical(), v = camera.position.clone().sub(controls.target), q = new THREE.Quaternion().setFromUnitVectors(camera.up, new THREE.Vector3(0, 1, 0));
    v.applyQuaternion(q); s.setFromVector3(v); s.theta -= dx * 0.012; s.phi = Math.max(0.01, Math.min(Math.PI * 0.497, s.phi - dy * 0.012)); v.setFromSpherical(s).applyQuaternion(q.invert());
    camera.position.copy(controls.target).add(v); controls.update(); requestRender();
  });
  c.addEventListener('pointerup', e => {
    const d = down; down = null; if (!d || d.m) return; const o = at(e); if (!o) return;
    const [x, y, z] = o.userData.d; if (z < 0) return;
    unlock(); fit(new THREE.Vector3(x, y || (x ? 0 : -0.0002), z ? z : 0.012)); if (e.pointerType !== 'mouse') setTimeout(() => over(null), 350);
  });
  c.addEventListener('pointercancel', () => { down = null; }); c.addEventListener('pointerleave', () => { if (!down) over(null); });
}
window.addEventListener('atools:theme', theme);
if (document.fonts) document.fonts.ready.then(theme);
