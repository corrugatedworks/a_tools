// Site Model: place names in the view and the plan. The list of parts is in ../app.js.
import './view.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M } from './site.js';
import { camera, namesCv, parts, renderer, requestRender, stage, VX } from './view.js';

// ---------- Place names: one look in the view, the plan PNG and the plan SVG ----------
// Small Inter in dark ink with a thin light halo (in both themes: the model stays light), a short leader to a dot at the
// place. Three sizes by tier. Names never touch: lower tiers give way first, then later ones in the list. In the view
// they keep their screen size whatever the zoom, and only places inside the square are named.
export const NAME = [null, { fs: 12.5, w: 600, a: 1, r: 2.6 }, { fs: 11.5, w: 500, a: 0.9, r: 2.2 }, { fs: 11, w: 400, a: 0.75, r: 1.9 }];
const NAME_FONT = 'Inter, system-ui, "Segoe UI", sans-serif';
const nameFont = (t, s = 1) => `${NAME[t].w} ${(NAME[t].fs * s).toFixed(2)}px ${NAME_FONT}`;
// Names written all in capitals are set in sentence case; very long ones are cut.
function nameText(n) {
  let t = String(n || '').replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/\s+/g, ' ');   // "Aya Efimia Kilisesi (İstanbul)"
  if (/\p{L}{3}/u.test(t) && t === t.toUpperCase()) { const tr = /[ÇĞİÖŞÜ]/.test(t) ? 'tr' : undefined; t = t.toLocaleLowerCase(tr).replace(/(^|[\s(\-–/])(\p{L})/gu, (m, a, c) => a + c.toLocaleUpperCase(tr)); }
  return t.length > 34 ? t.slice(0, 32).trim() + '…' : t;
}
const measureG = document.createElement('canvas').getContext('2d');
const nameWidth = (text, t) => { measureG.font = nameFont(t); return measureG.measureText(text).width; };
// Lay out names at anchor points (screen units, y down). items: [{ p, sx, sy }]; s: units per screen pixel.
// Each name tries four places around its dot (its last one first, so they do not jump while the view turns);
// a name that fits nowhere is left out. Returns [{ p, text, t, ax, ay, side, x0, y0, x1, y1 }].
export function layoutNames(items, { W, H, s = 1, most = 24, x0 = 0, y0 = 0, blocked = [] }) {
  const out = [], free = b => !blocked.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0), pad = 2 * s, L = 7 * s, gap = 2.5 * s;
  const order = items.map((it, i) => ({ ...it, i, t: it.p.tier || 3 })).sort((a, b) => a.t - b.t || a.i - b.i);
  for (const it of order) {
    if (out.length >= most) break;
    const t = it.t, st = NAME[t], text = nameText(it.p.name); if (!text) continue;
    const w = nameWidth(text, t) * s, fs = st.fs * s, sides = ['ne', 'nw', 'se', 'sw'];
    if (it.p._side) sides.unshift(...sides.splice(sides.indexOf(it.p._side), 1));
    for (const side of sides) {
      const dx = side[1] === 'e' ? 1 : -1, dy = side[0] === 'n' ? -1 : 1, ex = it.sx + dx * L, ey = it.sy + dy * L;
      const tx0 = dx > 0 ? ex + gap : ex - gap - w, b = { x0: Math.min(tx0, it.sx - st.r * s) - pad, x1: Math.max(tx0 + w, it.sx + st.r * s) + pad, y0: Math.min(ey - fs * 0.62, it.sy - st.r * s) - pad, y1: Math.max(ey + fs * 0.45, it.sy + st.r * s) + pad };
      if (b.x0 < x0 || b.y0 < y0 || b.x1 > x0 + W || b.y1 > y0 + H) continue;
      if (!free(b) || out.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue;
      out.push({ p: it.p, text, t, ax: it.sx, ay: it.sy, ex, ey, tx: dx > 0 ? ex + gap : ex - gap, anchor: dx > 0 ? 'start' : 'end', side, ...b }); it.p._side = side; break;
    }
  }
  return out;
}
const nameInk = dark => dark ? { ink: '236,235,230', halo: 'rgba(32,31,28,0.88)' } : { ink: '27,27,25', halo: 'rgba(255,255,255,0.94)' };
// Draw laid-out names on a 2D canvas (s: canvas pixels per screen pixel).
export function paintNames(g, placed, s, dark) {
  const c = nameInk(dark); g.save(); g.lineJoin = g.lineCap = 'round'; g.textBaseline = 'middle';
  placed.forEach(n => {
    const st = NAME[n.t], ink = `rgba(${c.ink},${st.a})`, ux = Math.sign(n.ex - n.ax), uy = Math.sign(n.ey - n.ay), r = st.r * s;
    g.beginPath(); g.moveTo(n.ax + ux * r * 0.7, n.ay + uy * r * 0.7); g.lineTo(n.ex, n.ey);
    g.strokeStyle = c.halo; g.lineWidth = 3 * s; g.stroke(); g.strokeStyle = `rgba(${c.ink},${0.55 * st.a})`; g.lineWidth = 1 * s; g.stroke();
    g.beginPath(); g.arc(n.ax, n.ay, r + 1.2 * s, 0, 2 * Math.PI); g.fillStyle = c.halo; g.fill();
    g.beginPath(); g.arc(n.ax, n.ay, r, 0, 2 * Math.PI); g.fillStyle = ink; g.fill();
    g.font = nameFont(n.t, s); g.textAlign = n.anchor === 'start' ? 'left' : 'right';
    g.strokeStyle = c.halo; g.lineWidth = 3.2 * s; g.strokeText(n.text, n.tx, n.ey); g.fillStyle = ink; g.fillText(n.text, n.tx, n.ey);
  });
  g.restore();
}
// The names in the view: the places in the square, in front of the camera and on the screen, clear of the card, the
// tool bar, the cube and the hint line; at most about one per 55 000 px² of open view (5 to 16).
export let NAMES = [];
export function viewNames(w, h) {
  if (!M || !parts.labels || !parts.labels.visible || !(M.places || []).length) return [];
  const v = new THREE.Vector3(), vx = VX(), mw = parts.labels.matrixWorld, items = [];
  M.places.forEach(p => {
    if (Math.abs(p.x) > M.half || Math.abs(p.y) > M.half) return;
    if (p._z == null || p._vx !== vx) { p._z = (ATTerrain.at(M.T, p.x, p.y) - M.zRef) * vx; p._vx = vx; }
    v.set(p.x, p.y, p._z).applyMatrix4(mw).project(camera);
    if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return;
    items.push({ p, sx: (v.x + 1) / 2 * w, sy: (1 - v.y) / 2 * h });
  });
  const sr = stage.getBoundingClientRect(), blocked = ['results', 'viewTools', 'cube', 'viewHint', 'scaleNote', 'vInfo'].map($).filter(e => e && !e.hidden && e.offsetParent)
    .map(e => { const r = e.getBoundingClientRect(); return { x0: r.left - sr.left, y0: r.top - sr.top, x1: r.right - sr.left, y1: r.bottom - sr.top }; }).filter(b => b.x1 > b.x0 && b.y1 > b.y0);
  const open = w * h - blocked.reduce((a, b) => a + Math.max(0, Math.min(w, b.x1) - Math.max(0, b.x0)) * Math.max(0, Math.min(h, b.y1) - Math.max(0, b.y0)), 0);
  return layoutNames(items, { W: w, H: h, blocked, most: Math.max(5, Math.min(16, Math.round(open / 55000))) });
}
export function drawNames() {
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio();
  if (namesCv.width !== Math.round(w * pr) || namesCv.height !== Math.round(h * pr)) { namesCv.width = Math.round(w * pr); namesCv.height = Math.round(h * pr); }
  const g = namesCv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, namesCv.width, namesCv.height);
  NAMES = viewNames(w, h); if (!NAMES.length) return;
  g.setTransform(pr, 0, 0, pr, 0, 0); paintNames(g, NAMES, 1, false);   // the model stays light in the dark theme, so the names do too
}
if (document.fonts) document.fonts.ready.then(() => requestRender());
window.addEventListener('atools:theme', () => requestRender());
