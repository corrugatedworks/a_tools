// Site Model: place names in the view and the plan. The list of parts is in ../app.js.
import './view.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M, segVal } from './site.js';
import { isDark } from './paint.js';
import { SEL } from './inspect.js';
import { JOB, laserOn, printOn } from './layout.js';
import { camera, clip, namesCv, parts, renderer, requestRender, stage, VX } from './view.js';

// ---------- Place names: one look in the view, the plan PNG and the plan SVG ----------
// A name stands on the roof of its building, which is coloured, or on the ground when the place is no building: no line
// and no dot. Long names break into two or three lines. Names never touch: lower tiers give way first, then later ones
// in the list. They keep their size on the screen whatever the zoom, and only places inside the area are named.
export const NAME = { fs: 13, w: 600, lh: 1.15, max: 128 };
export const NAME_COLOR = { light: ['#0f4d54', '#ffffff', '#000000'], dark: ['#a5dcde', '#1b1c1e', '#ffffff'], plates: ['#ffffff', '#1c1b19', '#ffffff'], house: '#8cc2c3' };
const nameFont = (s = 1) => `${NAME.w} ${(NAME.fs * s).toFixed(2)}px "Public Sans", Inter, system-ui, "Segoe UI", sans-serif`;
// Names written all in capitals are set in sentence case; very long ones are cut.
function nameText(n) {
  let t = String(n || '').replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/\s+/g, ' ');   // "Aya Efimia Kilisesi (İstanbul)"
  if (/\p{L}{3}/u.test(t) && t === t.toUpperCase()) { const tr = /[ÇĞİÖŞÜ]/.test(t) ? 'tr' : undefined; t = t.toLocaleLowerCase(tr).replace(/(^|[\s(\-–/])(\p{L})/gu, (m, a, c) => a + c.toLocaleUpperCase(tr)); }
  return t.length > 34 ? t.slice(0, 32).trim() + '…' : t;
}
const measureG = document.createElement('canvas').getContext('2d');
const wide = t => { measureG.font = nameFont(); return measureG.measureText(t).width; };
// One line, or two or three of about the same length.
function wrap(text) {
  const total = wide(text), words = text.split(' '), n = Math.min(3, words.length, Math.ceil(total / NAME.max)); if (n < 2) return [text];
  const rows = [], aim = total / n; let row = '';
  words.forEach((w, i) => { const next = row ? row + ' ' + w : w; if (row && rows.length < n - 1 && wide(next) > aim + wide(w) / 2) { rows.push(row); row = w; } else row = next; }); rows.push(row); return rows;
}
// The building of each place: the one that carries the same name close by, else the one the point lies in; one name a
// building. The pieces of a building go together.
export function houseOf(p) {
  if (p._of === M) return p._b; p._of = M; const near = b => Math.hypot(b.outer[0][0] - p.x, b.outer[0][1] - p.y) < 150, ok = b => !b.wall && !b.bridge, nm = b => [b.landmark, (b.tags || {}).name].includes(p.name);
  const b = M.buildings.find(q => ok(q) && nm(q) && near(q)) || M.buildings.find(q => ok(q) && ATFabric.inside([p.x, p.y], q.outer)) || null;
  p._b = b && b.grp ? b.grp.main : b; return p._b;
}
const piecesOf = b => b.grp ? b.grp.pieces : [b];
export function named() { const seen = new Set(); return (M && M.places || []).filter(p => { if (Math.abs(p.x) > M.half || Math.abs(p.y) > M.half) return false; const b = houseOf(p); if (!b) return p.name !== M.site.name; if (seen.has(b)) return false; seen.add(b); return true; }); }
export const namedPieces = () => [...new Set(named().flatMap(p => houseOf(p) ? piecesOf(houseOf(p)) : []))];
// Where a name stands: the middle of its building, or the place itself; z in metres above the sea, on the roof.
export function spotOf(p) {
  const b = houseOf(p); if (!b) return [p.x, p.y, ATTerrain.at(M.T, p.x, p.y), 0];
  const c = b._mid || (b._mid = ATTerrain.interiorPoint(b.outer) || b.outer[0]), q = piecesOf(b).reduce((a, x) => (x.z0 + (x.z1 - x.z0) > a.z1 ? x : a), b); return [c[0], c[1], q.z0, q.z1 - q.z0];
}
// Lay out names at anchor points (screen units, y down). items: [{ p, sx, sy }]; s: units per screen pixel. Each name
// stands above its point or under it (its last place first, so that they do not jump while the view turns); one that
// fits nowhere is left out. first: this place comes before all others. Returns [{ p, rows, text, t, x, y, x0, y0, x1, y1 }],
// x: the middle of the lines, y: the top of the first.
export function layoutNames(items, { W, H, s = 1, most = 24, x0 = 0, y0 = 0, blocked = [], first = null }) {
  const out = [], hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const order = items.map((it, i) => ({ ...it, i, t: it.p.tier || 3 })).sort((a, b) => (b.p === first) - (a.p === first) || a.t - b.t || a.i - b.i);
  for (const it of order) {
    if (out.length >= most) break;
    const text = nameText(it.p.name); if (!text) continue;
    const rows = it.p._rows || (it.p._rows = wrap(text)), w = Math.max(...rows.map(wide)) * s, h = rows.length * NAME.fs * NAME.lh * s;
    for (const under of it.p._side ? [1, 0] : [0, 1]) {
      const y = under ? it.sy + 7 * s : it.sy - h - 2 * s, b = { x0: it.sx - w / 2 - 4 * s, x1: it.sx + w / 2 + 4 * s, y0: y - s, y1: y + h + s };
      if (b.x0 < x0 || b.y0 < y0 || b.x1 > x0 + W || b.y1 > y0 + H) continue;
      if (it.p !== first && blocked.some(o => hits(o, b)) || out.some(o => hits(o, b))) continue;
      out.push({ p: it.p, rows, text, t: it.t, x: it.sx, y, ...b }); it.p._side = under; break;
    }
  }
  return out;
}
// Draw laid-out names on a 2D canvas (s: canvas pixels per screen pixel; hot: the place under the pointer or selected).
export function paintNames(g, placed, s, dark, hot = null) {
  const c = NAME_COLOR[dark === 'plates' ? dark : dark ? 'dark' : 'light']; g.save(); g.lineJoin = 'round'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = nameFont(s);
  placed.forEach(n => n.rows.forEach((t, i) => {
    const y = n.y + (i + 0.5) * NAME.fs * NAME.lh * s; g.strokeStyle = c[1]; g.globalAlpha = 0.9; g.lineWidth = 3.4 * s; g.strokeText(t, n.x, y); g.globalAlpha = 1; g.fillStyle = hot && hot(n.p) ? c[2] : c[0]; g.fillText(t, n.x, y);
  }));
  g.restore();
}
// The names in the view: the places in the square, in front of the camera and on the screen, clear of the card, the
// tool bar, the cube and the hint line; at most about one per 55 000 px² of open view (5 to 16).
export let NAMES = [];
let hover = null;
// The names of the landmarks over the plates of the laser cutter (laser.js, nameFrames): white, as in the file.
function plateNames(w, h) {
  if (!M || !laserOn() || !$('lExplode').checked || !(M.laserNames || []).length || !parts.plates) return [];
  const v = new THREE.Vector3(), items = []; M.laserNames.forEach(p => { v.set(...p.at).project(camera); if (v.z > -1 && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) items.push({ p, sx: (v.x + 1) / 2 * w, sy: (1 - v.y) / 2 * h }); });
  return layoutNames(items, { W: w, H: h, most: 14 });
}
const isHot = p => p === hover || !!(SEL && houseOf(p) && (houseOf(p) === SEL || houseOf(p).grp && houseOf(p).grp === SEL.grp));
export function viewNames(w, h) {
  if (!M || !parts.labels || !parts.labels.visible || JOB === 'place' || laserOn() || printOn() || !(M.places || []).length) return [];
  const v = new THREE.Vector3(), vx = VX(), items = [], cut = segVal('view') === 'section';
  named().forEach(p => {
    const [x, y, z, up] = spotOf(p); v.set(x, y, (z - M.zRef) * vx + up); if (cut && clip.distanceToPoint(v) < 0) return; v.project(camera);
    if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return;
    items.push({ p, sx: (v.x + 1) / 2 * w, sy: (1 - v.y) / 2 * h });
  });
  const sr = stage.getBoundingClientRect(), blocked = ['cube', 'bar', 'extra', 'proj', 'legBox', 'chips', 'vInfo'].map($).filter(e => e && !e.hidden && e.offsetParent)
    .map(e => { const r = e.getBoundingClientRect(); return { x0: r.left - sr.left, y0: r.top - sr.top, x1: r.right - sr.left, y1: r.bottom - sr.top }; }).filter(b => b.x1 > b.x0 && b.y1 > b.y0);
  const open = w * h - blocked.reduce((a, b) => a + Math.max(0, Math.min(w, b.x1) - Math.max(0, b.x0)) * Math.max(0, Math.min(h, b.y1) - Math.max(0, b.y0)), 0);
  if (parts.frame && parts.frame.visible) parts.frame.children.forEach(o => { if (!o.isSprite || !o.visible) return; v.copy(o.position).project(camera); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; blocked.push({ x0: x - 24, y0: y - 10, x1: x + 24, y1: y + 10 }); });
  return layoutNames(items, { W: w, H: h, blocked, first: hover, most: Math.max(5, Math.min(16, Math.round(open / 55000))) });
}
export function drawNames() {
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio();
  if (namesCv.width !== Math.round(w * pr) || namesCv.height !== Math.round(h * pr)) { namesCv.width = Math.round(w * pr); namesCv.height = Math.round(h * pr); }
  const g = namesCv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, namesCv.width, namesCv.height);
  const plates = plateNames(w, h); if (plates.length) { g.setTransform(pr, 0, 0, pr, 0, 0); paintNames(g, plates, 1, 'plates'); }
  NAMES = viewNames(w, h); if (!NAMES.length) return;
  g.setTransform(pr, 0, 0, pr, 0, 0); paintNames(g, NAMES, 1, isDark(), isHot);
}
// The name under a point of the view, and the pointer over it.
export const nameAt = e => { const r = renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return NAMES.find(n => x > n.x0 && x < n.x1 && y > n.y0 && y < n.y1) || null; };
renderer.domElement.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons) return; const n = nameAt(e), p = n && n.p; if (p !== hover) { hover = p; renderer.domElement.style.cursor = p && houseOf(p) ? 'pointer' : ''; requestRender(); } });
renderer.domElement.addEventListener('pointerleave', () => { if (hover) { hover = null; requestRender(); } });
if (document.fonts) document.fonts.ready.then(() => { if (M) (M.places || []).forEach(p => { p._rows = null; }); requestRender(); });
window.addEventListener('atools:theme', () => requestRender());
