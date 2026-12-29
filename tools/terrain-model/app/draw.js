// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the area that is not a plain square (More under Size of the area): a circle, a polygon or a rectangle, with
// points to drag and boxes to type the size in. A circle and a rectangle stand around the chosen point at once; the corners
// of a polygon are clicked. The shapes themselves are in area.js. The list of parts is in ../app.js.
import './files.js';   // first, so that the parts run in the order of ../app.js
import { app, clearMsg, ic, msg, phone, shut } from './frame.js';
import { boundsOf, crosses, dist, extentOf, m2, MAX, MIN, problem, ringOf, sized, tooBig } from './area.js';
import { $, AREA, centre, drawing, fitMap, M, marker, pick, setArea, setDrawing, setSite, SIZE, site, square } from './site.js';

let pts = [], line = null, dots = [], handles = [], was = '', side = 1000;   // side: of the last square, for the way back to it
const box = pick.getContainer(), touch = () => matchMedia('(hover:none)').matches, local = e => { const g = pick.mouseEventToLatLng(e); return ATUtm.local(site).xy(g.lat, g.lng); };
const sizes = [...document.querySelectorAll('#size button')], mark = v => { const on = sizes.find(b => b.dataset.v === String(v)) || sizes.find(b => b.dataset.v === 'more'); sizes.forEach(b => b.classList.toggle('on', b === on)); };
const kind = () => drawing || (AREA ? AREA.t : 'square'), WIDEST = 2 * ATools.MAX_DRAWN;

// ---------- In the panel ----------
// The sizes to choose from are the side of the square or the diameter of the circle. A polygon and a rectangle have none: their
// area stands there instead.
function shapeUi() {
  const el = $('shapeBox'), g = AREA, cur = kind(), free = cur === 'poly' || cur === 'rect';
  if (g) mark(g.t === 'circle' ? 2 * g.r : 'more'); else if (!drawing) side = SIZE;
  const on = !!g || !!drawing || sizes.some(b => b.dataset.v === 'more' && b.classList.contains('on'));
  $('sizeL').textContent = cur === 'circle' ? 'Diameter' : 'Size of the area'; $('sizeL').parentElement.classList.toggle('shaped', !!g || !!drawing);
  $('size').hidden = free; $('size').dataset.g = cur === 'circle' ? 'Diameter' : 'Size'; sizes.find(b => b.dataset.v === 'more').hidden = cur === 'circle';
  const key = on && `${g && g.t} ${drawing}`; el.hidden = !on; if (!on) { delete el.dataset.k; live(); return; }
  if (el.dataset.k !== key) {
    el.dataset.k = key; const tap = touch() ? 'Tap' : 'Click', has = g && g.t === cur;
    const nf = (k, t, v, most) => `<label class="nf">${t}<input class="num" type="number" data-s="${k}" min="${MIN}" max="${most}" step="10" value="${Math.round(v)}" aria-label="${t}"> m</label>`;
    el.innerHTML = `<div class="sg wide" data-g="Shape">${[['square', 'Square'], ['circle', 'Circle'], ['poly', 'Polygon'], ['rect', 'Rectangle']].map(([k, t]) => `<button type="button" data-shape="${k}" class="${k === cur ? 'on' : ''}">${t}</button>`).join('')}</div>`
      + (drawing ? `<p class="soft">${{ circle: 'Drag on the map from the middle to the edge, or type a diameter.', rect: 'Drag on the map from corner to corner, or type a size.', poly: `${tap} the corners on the map. ${tap} the first corner again to finish.` }[drawing]}</p>` : g ? '' : '<p class="soft">Type the side of the square, or choose another shape. It starts around the point you chose on the map.</p>')
      + (cur === 'square' && !drawing ? `<div class="nfs">${nf('s', 'Side', SIZE, MAX)}</div>` : '')
      + (cur === 'circle' ? `<div class="nfs">${nf('r', 'Exact diameter', has ? 2 * g.r : 500, MAX)}</div>` : cur === 'rect' ? `<div class="nfs">${nf('w', 'Width', has ? g.w : 500, WIDEST)}${nf('h', 'Length', has ? g.h : 500, WIDEST)}</div>` : '')
      + (g && !drawing ? `<div class="rw nb"><small>Drag a point on the map to change ${g.t === 'poly' ? 'the area' : `the ${g.t === 'circle' ? 'circle' : 'rectangle'}`}. ${tap} the map to move it.</small><button type="button" class="link" data-again="${g.t}">Draw again</button></div>` : '');
  }
  live();
}
// What is on the map at this moment, in words and in the boxes: also while a point is dragged, a corner is added or a size typed.
// g: the shape as it is drawn now.
function live(g = drawing === 'poly' ? (pts.length > 2 ? { t: 'poly', p: pts } : null) : AREA) {
  const cur = kind(), free = cur === 'poly' || cur === 'rect'; if (g && g.t !== cur) g = null;
  const cross = !!g && g.t === 'poly' && crosses(g.p), a = g && !cross ? m2(g) : 0, big = free && !cross && tooBig(g);
  $('areaNow').hidden = !free; $('areaNow').textContent = cross ? 'The sides cross each other.' : g ? sized(a) : 'It shows here from the third corner on.'; $('areaNow').classList.toggle('none', cross || !g);
  $('areaBig').hidden = !big; if (big) $('areaBig').innerHTML = ic('warn') + `<span>This is ${sized(a)}. A model can be at most 25 km², so make the area smaller to build it.</span>`;
  if (g) for (const i of $('shapeBox').querySelectorAll('[data-s]')) if (i !== document.activeElement) i.value = Math.round(i.dataset.s === 'r' ? 2 * g.r : g[i.dataset.s]);
  const s = $('shapeBox').querySelector('[data-s="s"]'); if (s && cur === 'square' && s !== document.activeElement) s.value = Math.round(SIZE);
  const n = $('drawNow'); if (n) { n.textContent = cross ? 'The sides cross each other.' : !g ? '' : g.t === 'circle' ? `Diameter: ${dist(2 * g.r)}` : `Area: ${sized(a)}${big ? '. That is more than 25 km², so it cannot be built.' : ''}`; n.classList.toggle('warnt', big); }
}
// Another shape starts around the chosen point, as wide as the area is now. A polygon has no size of its own: its corners are
// clicked, and the chosen point shows on the map meanwhile.
function choose(t) {
  if (t === 'poly' ? !drawing && kind() === t : kind() === t && (drawing || AREA)) { if (drawing) stop(); return; }
  stop(); if (t === 'poly') { start(t); return; }
  const [w, h] = AREA ? extentOf(AREA).map(v => Math.max(MIN, Math.round(v))) : [SIZE, SIZE]; if (centre !== site) setSite(centre);
  if (t === 'square') { mark(side); setArea(null, side); } else setArea(t === 'circle' ? { t, r: Math.min(MAX, Math.max(w, h)) / 2 } : { t, w, h });
  clearMsg('area'); fitMap();
}
$('size').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { stop(); shapeUi(); } });
$('shapeBox').addEventListener('click', e => { const b = e.target.closest('[data-shape]'), again = e.target.closest('[data-again]'); if (b) choose(b.dataset.shape); else if (again) start(again.dataset.again); });
// The size in the boxes; null while a number is not one that can be built.
const typed = () => { const v = {}; $('shapeBox').querySelectorAll('[data-s]').forEach(i => { v[i.dataset.s] = Math.min('rs'.includes(i.dataset.s) ? MAX : WIDEST, Math.round(+i.value) || 0); }); return v; };
const asShape = v => (v.s ? { t: 'rect', w: v.s, h: v.s } : v.r ? { t: 'circle', r: v.r / 2 } : { t: 'rect', w: v.w, h: v.h });
$('shapeBox').addEventListener('input', e => { if (!e.target.dataset.s) return; const v = typed(); if (Object.values(v).every(n => n >= MIN)) show(asShape(v), [0, 0]); });
$('shapeBox').addEventListener('change', e => {
  if (!e.target.dataset.s) return;
  const v = typed(); for (const k in v) v[k] = Math.max(MIN, v[k] || 500);
  stop(); if (v.s) setArea(null, v.s); else setArea(asShape(v)); fitMap(); $('shapeBox').querySelectorAll('[data-s]').forEach(i => { i.value = v[i.dataset.s]; });
});

// ---------- On the map ----------
export function start(t) {
  stop(); setDrawing(t); app.classList.add('drawing'); if (t !== 'poly') pick.dragging.disable(); pick.doubleClickZoom.disable();
  was = phone() && !app.classList.contains('shut') && !!M ? 'open' : ''; if (was) shut(true);
  square.setStyle({ opacity: 0.35, fillOpacity: 0 }); if (t === 'poly') marker.setLatLng([centre.lat, centre.lng]); drawHandles(); drawBox(); shapeUi();
  if (phone()) requestAnimationFrame(() => { pick.invalidateSize(); fitMap(); });
}
export function stop() {
  if (!drawing) return; setDrawing(''); pts = []; marker.setLatLng([site.lat, site.lng]); app.classList.remove('drawing'); pick.dragging.enable(); pick.doubleClickZoom.enable(); square.setStyle({ opacity: 1, fillOpacity: 0.09 });
  if (was) shut(false); was = ''; polyLine(); drawBox(); drawHandles(); shapeUi(); if (phone()) requestAnimationFrame(() => { pick.invalidateSize(); fitMap(); });
}
function drawBox() {
  const b = $('draw'); b.hidden = !drawing; if (!drawing) return; const tap = touch() ? 'Tap' : 'Click';
  b.innerHTML = `<span>${{ circle: 'Drag from the middle to the edge', rect: 'Drag from corner to corner', poly: tap + (pts.length < 3 ? ' the corners of your area' : ' the first corner to finish') }[drawing]}<small id="drawNow"></small></span>`
    + (drawing === 'poly' && pts.length ? '<button type="button" class="btn qt" data-draw="undo" data-notip>Undo</button>' : '') + (pts.length > 2 ? '<button type="button" class="btn pri" data-draw="finish" data-notip>Finish</button>' : '') + '<button type="button" class="btn qt" data-draw="cancel" data-notip>Cancel</button>'; live();
}
$('draw').addEventListener('click', e => { const b = e.target.closest('[data-draw]'); if (!b) return; if (b.dataset.draw === 'undo') { pts.pop(); polyLine(); drawBox(); } else if (b.dataset.draw === 'finish') take({ t: 'poly', p: pts }); else stop(); });
addEventListener('keydown', e => { if (!drawing || document.querySelector('dialog[open]')) return; if (e.key === 'Escape') stop(); if (e.key === 'Enter' && drawing === 'poly' && pts.length > 2 && !e.target.closest('button,input')) take({ t: 'poly', p: pts }); });
// Takes a finished shape whose middle lies at c (metres from the site). The site moves to the middle of the shape; it keeps
// its name while it lies inside, and so does the point that was chosen (centre). Gives false, and says why, when the shape cannot be built.
function take(g, c = [0, 0]) {
  if (g.t === 'poly') { const [w, e, s, n] = boundsOf(g.p); c = [(w + e) / 2, (s + n) / 2]; g = { t: 'poly', p: g.p.map(q => [Math.round(q[0] - c[0]), Math.round(q[1] - c[1])]) }; }
  const p = problem(g); if (p) { msg(p[0], p[1], { warn: 1, id: 'area' }); return false; }
  stop(); clearMsg('area');
  const L0 = ATUtm.local(site), has = q => ATTerrain.inside([q[0] - c[0], q[1] - c[1]], ringOf(g)), keep = g.t !== 'circle' && has(L0.xy(centre.lat, centre.lng)), moved = Math.hypot(c[0], c[1]) > 0.5, ll = L0.ll(c[0], c[1]);
  if (moved || !keep) setSite(moved ? { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), ...(has([0, 0]) && site.name ? { name: site.name } : {}) } : site, true, keep);
  setArea(g); $('found').hidden = true; shapeUi(); if (phone()) requestAnimationFrame(fitMap);
  return true;
}
const show = (g, c) => { const L = ATUtm.local(site); square.setStyle({ opacity: 1, fillOpacity: 0.09 }); square.setLatLngs(ringOf(g).map(q => L.ll(q[0] + c[0], q[1] + c[1]))); live(g); };
const radius = (x, y) => Math.min(MAX / 2, Math.round(Math.hypot(x, y)));   // a circle grows no further than 5 km across
const fromDrag = (a, b) => (drawing === 'circle' ? [{ t: 'circle', r: radius(b[0] - a[0], b[1] - a[1]) }, a] : [{ t: 'rect', w: Math.round(Math.abs(b[0] - a[0])), h: Math.round(Math.abs(b[1] - a[1])) }, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]);
let d = null;
const cancel = () => { d = null; setArea(AREA, SIZE); square.setStyle({ opacity: 0.35, fillOpacity: 0 }); live(); };
box.addEventListener('pointerdown', e => {
  if ((drawing !== 'circle' && drawing !== 'rect') || e.button || e.target.closest('.leaflet-control,button')) return;
  if (!e.isPrimary) { if (d) cancel(); return; }   // a second finger moves the map
  d = { a: local(e), x: e.clientX, y: e.clientY }; try { box.setPointerCapture(e.pointerId); } catch {}
});
box.addEventListener('pointermove', e => { if (!d || !e.isPrimary) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6 && !d.g) return; [d.g, d.c] = fromDrag(d.a, local(e)); show(d.g, d.c); });
box.addEventListener('pointerup', e => { if (!d || !e.isPrimary) return; const { g, c } = d; d = null; if (!g) return;
  const no = ev => ev.stopImmediatePropagation(); box.addEventListener('click', no, true); setTimeout(() => box.removeEventListener('click', no, true), 60);   // the end of the drag is no click on the map
  if (!take(g, c)) cancel(); });
box.addEventListener('pointercancel', () => { if (d) cancel(); });
pick.on('click', e => {
  if (drawing !== 'poly') return;
  const p = ATUtm.local(site).xy(e.latlng.lat, e.latlng.lng), px = q => pick.latLngToContainerPoint(ATUtm.local(site).ll(q[0], q[1]));
  if (pts.length > 2 && px(pts[0]).distanceTo(px(p)) < (touch() ? 26 : 14)) { take({ t: 'poly', p: pts }); return; }
  if (pts.length && px(pts[pts.length - 1]).distanceTo(px(p)) < 4) return;   // a double click
  pts.push(p); polyLine(); drawBox();
});
function polyLine() {
  if (line) line.remove(); dots.forEach(m => m.remove()); line = null; dots = []; if (!pts.length) return;
  const L0 = ATUtm.local(site), ll = pts.map(q => L0.ll(q[0], q[1])), col = square.options.color;
  line = L.polyline(ll, { color: col, weight: 2.5, dashArray: '9 7', interactive: false }).addTo(pick);
  dots = ll.map((g, i) => L.circleMarker(g, { radius: i ? 6 : 9, color: '#fff', weight: 2, fillColor: col, fillOpacity: 1, interactive: false }).addTo(pick));
}
// The points to drag: the edge of a circle, the corners of the others.
function drawHandles() {
  handles.forEach(m => m.remove()); handles = []; if (!AREA || drawing) return;
  const g = AREA, L0 = ATUtm.local(site), at = g.t === 'circle' ? [[g.r, 0]] : ringOf(g);
  handles = at.map((q, i) => {
    const m = L.marker(L0.ll(q[0], q[1]), { draggable: true, keyboard: false, icon: L.divIcon({ className: 'hd', iconSize: [30, 30] }), title: 'Drag to change the area' }).addTo(pick); let now = null;
    m.on('drag', () => { const p = m.getLatLng(), b = L0.xy(p.lat, p.lng), o = at[(i + 2) % 4];
      now = g.t === 'circle' ? [{ t: 'circle', r: radius(b[0], b[1]) }, [0, 0]] : g.t === 'poly' ? [{ t: 'poly', p: g.p.map((v, k) => (k === i ? b : v)) }, [0, 0]] : [{ t: 'rect', w: Math.round(Math.abs(b[0] - o[0])), h: Math.round(Math.abs(b[1] - o[1])) }, [(b[0] + o[0]) / 2, (b[1] + o[1]) / 2]];
      show(now[0], now[1]); if (g.t === 'circle' && Math.hypot(b[0], b[1]) > MAX / 2) { const f = MAX / 2 / Math.hypot(b[0], b[1]); m.setLatLng(L0.ll(b[0] * f, b[1] * f)); } });
    m.on('dragend', () => { if (now && !take(...now)) setArea(AREA); });
    return m;
  });
}
window.addEventListener('sm:area', () => { if (!drawing) drawHandles(); shapeUi(); });
window.addEventListener('atools:theme', polyLine);
drawHandles(); shapeUi();
