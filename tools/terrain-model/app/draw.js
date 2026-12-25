// Site Model: the area drawn on the map (More under Size of the area): a circle, a polygon or a rectangle, with points to
// drag and boxes to type the size in. The shapes themselves are in area.js. The list of parts is in ../app.js.
import './files.js';   // first, so that the parts run in the order of ../app.js
import { app, clearMsg, msg, phone, shut } from './frame.js';
import { boundsOf, m2, problem, ringOf, sized } from './area.js';
import { $, AREA, drawing, fitMap, M, pick, setArea, setDrawing, setSite, SIZE, site, square } from './site.js';

let pts = [], line = null, dots = [], handles = [], was = '';
const box = pick.getContainer(), touch = () => matchMedia('(hover:none)').matches, local = e => { const g = pick.mouseEventToLatLng(e); return ATUtm.local(site).xy(g.lat, g.lng); };
const more = on => document.querySelectorAll('#size button').forEach(b => b.classList.toggle('on', on ? b.dataset.v === 'more' : +b.dataset.v === SIZE));

// ---------- In the panel ----------
function shapeUi() {
  const el = $('shapeBox'), on = !!document.querySelector('#size button.on[data-v="more"]'); if (AREA && !on) more(true);
  el.hidden = !on && !AREA; if (el.hidden) return;
  const g = AREA, cur = drawing || (g && g.t), key = JSON.stringify([g, drawing]); if (el.dataset.k === key) return; el.dataset.k = key;
  const nf = (k, t, v) => `<label class="nf">${t}<input class="num" type="number" data-s="${k}" min="50" max="5000" step="10" value="${Math.round(v)}" aria-label="${t}"> m</label>`, tap = touch() ? 'Tap' : 'Click';
  el.innerHTML = `<div class="sg wide" data-g="Shape">${[['circle', 'Circle'], ['poly', 'Polygon'], ['rect', 'Rectangle']].map(([k, t]) => `<button type="button" data-shape="${k}" class="${k === cur ? 'on' : ''}">${t}</button>`).join('')}</div>`
    + (drawing ? `<p class="soft">${{ circle: 'Drag on the map from the middle to the edge, or type a size.', rect: 'Drag on the map from corner to corner, or type a size.', poly: `${tap} the corners on the map. ${tap} the first corner again to finish.` }[drawing]}</p>` : g ? '' : '<p class="soft">Choose a shape, then draw it on the map.</p>')
    + (cur === 'circle' ? `<div class="nfs">${nf('r', 'Across', g && g.t === 'circle' ? 2 * g.r : 500)}</div>` : cur === 'rect' ? `<div class="nfs">${nf('w', 'Width', g && g.t === 'rect' ? g.w : 500)}${nf('h', 'Length', g && g.t === 'rect' ? g.h : 500)}</div>` : '')
    + (g && !drawing ? `<div class="rw nb"><small>${sized(m2(g))}. Drag a point on the map to change it.</small><button type="button" class="link" data-shape="${g.t}">Draw again</button></div>` : '');
}
$('size').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { stop(); shapeUi(); } });
$('shapeBox').addEventListener('click', e => { const b = e.target.closest('[data-shape]'); if (b) start(b.dataset.shape); });
$('shapeBox').addEventListener('change', e => {
  if (!e.target.dataset.s) return;
  const v = {}; $('shapeBox').querySelectorAll('[data-s]').forEach(i => { v[i.dataset.s] = Math.max(50, Math.min(5000, Math.round(+i.value) || 500)); });
  stop(); setArea(v.r ? { t: 'circle', r: v.r / 2 } : { t: 'rect', w: v.w, h: v.h }); fitMap();
});

// ---------- On the map ----------
export function start(t) {
  stop(); setDrawing(t); app.classList.add('drawing'); if (t !== 'poly') pick.dragging.disable(); pick.doubleClickZoom.disable();
  was = phone() && !app.classList.contains('shut') && !!M ? 'open' : ''; if (was) shut(true);
  square.setStyle({ opacity: 0.35, fillOpacity: 0 }); drawHandles(); drawBox(); shapeUi();
  if (phone()) requestAnimationFrame(() => { pick.invalidateSize(); fitMap(); });
}
export function stop() {
  if (!drawing) return; setDrawing(''); pts = []; app.classList.remove('drawing'); pick.dragging.enable(); pick.doubleClickZoom.enable(); square.setStyle({ opacity: 1, fillOpacity: 0.09 });
  if (was) shut(false); was = ''; polyLine(); drawBox(); drawHandles(); shapeUi(); if (phone()) requestAnimationFrame(() => { pick.invalidateSize(); fitMap(); });
}
function drawBox() {
  const b = $('draw'); b.hidden = !drawing; if (!drawing) return; const tap = touch() ? 'Tap' : 'Click';
  b.innerHTML = `<span>${{ circle: 'Drag from the middle to the edge', rect: 'Drag from corner to corner', poly: tap + (pts.length < 3 ? ' the corners of your area' : ' the first corner to finish') }[drawing]}</span>`
    + (drawing === 'poly' && pts.length ? '<button type="button" class="btn qt" data-draw="undo" data-notip>Undo</button>' : '') + (pts.length > 2 ? '<button type="button" class="btn pri" data-draw="finish" data-notip>Finish</button>' : '') + '<button type="button" class="btn qt" data-draw="cancel" data-notip>Cancel</button>';
}
$('draw').addEventListener('click', e => { const b = e.target.closest('[data-draw]'); if (!b) return; if (b.dataset.draw === 'undo') { pts.pop(); polyLine(); drawBox(); } else if (b.dataset.draw === 'finish') take({ t: 'poly', p: pts }); else stop(); });
addEventListener('keydown', e => { if (!drawing || document.querySelector('dialog[open]')) return; if (e.key === 'Escape') stop(); if (e.key === 'Enter' && drawing === 'poly' && pts.length > 2 && !e.target.closest('button,input')) take({ t: 'poly', p: pts }); });
// Takes a finished shape whose middle lies at c (metres from the site). The site moves to the middle of the shape; it keeps
// its name while it lies inside. Gives false, and says why, when the shape cannot be built.
function take(g, c = [0, 0]) {
  if (g.t === 'poly') { const [w, e, s, n] = boundsOf(g.p); c = [(w + e) / 2, (s + n) / 2]; g = { t: 'poly', p: g.p.map(q => [Math.round(q[0] - c[0]), Math.round(q[1] - c[1])]) }; }
  const p = problem(g); if (p) { msg(p[0], p[1], { warn: 1, id: 'area' }); return false; }
  stop(); clearMsg('area');
  if (Math.hypot(c[0], c[1]) > 0.5) { const ll = ATUtm.local(site).ll(c[0], c[1]), stay = ATTerrain.inside([-c[0], -c[1]], ringOf(g)); setSite({ lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), ...(stay && site.name ? { name: site.name } : {}) }); }
  setArea(g); $('found').hidden = true; shapeUi(); if (phone()) requestAnimationFrame(fitMap);
  return true;
}
const show = (g, c) => { const L = ATUtm.local(site); square.setStyle({ opacity: 1, fillOpacity: 0.09 }); square.setLatLngs(ringOf(g).map(q => L.ll(q[0] + c[0], q[1] + c[1]))); };
const fromDrag = (a, b) => (drawing === 'circle' ? [{ t: 'circle', r: Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])) }, a] : [{ t: 'rect', w: Math.round(Math.abs(b[0] - a[0])), h: Math.round(Math.abs(b[1] - a[1])) }, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]);
let d = null;
const cancel = () => { d = null; setArea(AREA, SIZE); square.setStyle({ opacity: 0.35, fillOpacity: 0 }); };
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
      now = g.t === 'circle' ? [{ t: 'circle', r: Math.round(Math.hypot(b[0], b[1])) }, [0, 0]] : g.t === 'poly' ? [{ t: 'poly', p: g.p.map((v, k) => (k === i ? b : v)) }, [0, 0]] : [{ t: 'rect', w: Math.round(Math.abs(b[0] - o[0])), h: Math.round(Math.abs(b[1] - o[1])) }, [(b[0] + o[0]) / 2, (b[1] + o[1]) / 2]];
      show(now[0], now[1]); });
    m.on('dragend', () => { if (now && !take(...now)) setArea(AREA); });
    return m;
  });
}
window.addEventListener('sm:area', () => { if (!drawing) drawHandles(); shapeUi(); });
window.addEventListener('atools:theme', polyLine);
drawHandles(); shapeUi();
