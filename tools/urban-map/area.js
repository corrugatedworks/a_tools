// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: the area that is analysed. A square, a circle, a polygon or a rectangle, with the same rules as in the Site
// Model (tools/terrain-model/app/area.js): at least 50 m across; a square or a circle at most 5 km across, a polygon or a
// rectangle 10 km; never more than 25 km². The numbers count what is inside the area. The sheets also show what is around it.
// A shape is { t: 'square', s }, { t: 'circle', s }, { t: 'rect', w, h } or { t: 'poly', p: [[x, y], …] }: s is the side or the
// diameter, everything in metres around the site, which stands in the middle of the shape.
const MIN = 50, MAX = 5000, WIDEST = 2 * ATools.MAX_DRAWN, BIG = 25e6;
const ringOf = a => a.t === 'circle' ? Array.from({ length: 96 }, (_, i) => [a.s / 2 * Math.cos(i * Math.PI / 48), a.s / 2 * Math.sin(i * Math.PI / 48)])
  : a.t === 'poly' ? a.p : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * (a.w || a.s) / 2, y * (a.h || a.s) / 2]);
const boundsOf = r => { let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity; for (const [x, y] of r) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } return [w, e, s, n]; };
const extentOf = a => { const [w, e, s, n] = boundsOf(ringOf(a)); return [e - w, n - s]; };
const m2 = a => a.t === 'circle' ? Math.PI * a.s * a.s / 4 : Math.abs(ATFabric.signedArea(ringOf(a)));
const dist = v => v >= 1000 ? +(v / 1000).toFixed(2) + ' km' : Math.round(v) + ' m';
const sized = v => v < 9950 ? fmt(v) + ' m²' : v < 1e6 ? (v / 1e4).toFixed(1) + ' ha' : (v / 1e6).toFixed(2) + ' km²';
const areaText = a => a.t === 'square' ? `${dist(a.s)} square` : a.t === 'circle' ? `${dist(a.s)} circle` : a.t === 'rect' ? `${dist(a.w)} × ${dist(a.h)}` : sized(m2(a));
const turned = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
function crosses(p) {
  const n = p.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue; const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n]; if (turned(a, b, c) !== turned(a, b, d) && turned(c, d, a) !== turned(c, d, b)) return true; }
  return false;
}
// Why a shape cannot be analysed, as a sentence; '' when it can.
function problem(a) {
  const [w, h] = extentOf(a), most = a.t === 'square' || a.t === 'circle' ? MAX : WIDEST;
  if (a.t === 'poly' && crosses(a.p)) return 'The sides cross each other. Draw the area again and go around it once.';
  if (Math.min(w, h) < MIN - 1) return 'This area is too small. It has to be at least 50 m across.';
  if (Math.max(w, h) > most + 1) return `This area is too large. It can be at most ${most / 1000} km across.`;
  if (m2(a) >= BIG + 5000) return `This is ${sized(m2(a))}. An area can be at most 25 km², so make it smaller.`;
  return '';
}

// ---------- On the map ----------
// The area is kept for the Site Model, and the one chosen there is used here (ATools.getArea).
const toCode = a => (a.t === 'square' ? 's' + Math.round(a.s) : a.t === 'circle' ? 'c' + Math.round(a.s / 2) : a.t === 'rect' ? `r${Math.round(a.w)}x${Math.round(a.h)}` : 'p' + a.p.map(q => q.map(Math.round).join(',')).join(';'));
function fromCode(c) {
  const n = (c.match(/-?\d+/g) || []).map(Number), a = { s: () => ({ t: 'square', s: n[0] }), c: () => ({ t: 'circle', s: 2 * n[0] }), r: () => (n[0] === n[1] && n[0] <= MAX ? { t: 'square', s: n[0] } : { t: 'rect', w: n[0], h: n[1] }), p: () => ({ t: 'poly', p: c.slice(1).split(';').map(q => q.split(',').map(Number)) }) }[c[0]];
  const g = a && a(); return g && !problem(g) ? g : null;
}
const keepArea = () => { if (!problem(AREA)) ATools.setArea(toCode(AREA)); };
let AREA = fromCode(ATools.getArea()) || { t: 'square', s: 500 }, drawing = false, corners = [];
const mPer = () => ATUtm.mpd(site.lat), toLL = ([x, y]) => [site.lat + y / mPer()[1], site.lng + x / mPer()[0]], toXY = ll => [(ll.lng - site.lng) * mPer()[0], (ll.lat - site.lat) * mPer()[1]];
const map = ATools.baseMap('map', [site.lat, site.lng], 15);
map.zoomControl.setPosition('bottomright');
map.setMinZoom(3.07); map.options.bounceAtZoomLimits = false;   // as in the Site Model: no further out than where the scale bar reads 2000 km
const inkNow = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#ecebe6' : '#1b1b19';
const shape = L.polygon([], { smoothFactor: 0.2, weight: 2, fillOpacity: 0.05, interactive: false }).addTo(map), paperBox = L.polygon([], { weight: 1, opacity: 0.6, dashArray: '5 5', fill: false, interactive: false }).addTo(map);
const trail = L.polyline([], { weight: 2, dashArray: '4 4', interactive: false }).addTo(map);
let handles = [];
const knob = (p, cls = '') => L.marker(toLL(p), { draggable: true, icon: L.divIcon({ className: 'um-knob ' + cls, iconSize: [16, 16] }), zIndexOffset: 500 });
function showArea(fit) {
  const c = inkNow(); [shape, paperBox, trail].forEach(l => l.setStyle({ color: c, fillColor: c }));
  shape.setLatLngs(drawing ? [] : ringOf(AREA).map(toLL));
  const v = drawing || problem(AREA) ? null : paperWindow(AREA); paperBox.setLatLngs(v ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => toLL([x * v.w / 2, y * v.h / 2])) : []);
  handles.forEach(h => h.remove()); handles = [];
  if (!drawing) (AREA.t === 'circle' ? [[AREA.s / 2, 0]] : AREA.t === 'poly' ? AREA.p : [[(AREA.w || AREA.s) / 2, (AREA.h || AREA.s) / 2]]).forEach((p, i) => {
    const k = knob(p).addTo(map); handles.push(k);
    k.on('drag', () => { const [x, y] = toXY(k.getLatLng()), r = v => Math.max(MIN, Math.round(v / 10) * 10);
      if (AREA.t === 'circle') AREA.s = Math.min(MAX, r(2 * Math.hypot(x, y))); else if (AREA.t === 'square') AREA.s = Math.min(MAX, r(2 * Math.max(Math.abs(x), Math.abs(y))));
      else if (AREA.t === 'rect') { AREA.w = r(2 * Math.abs(x)); AREA.h = r(2 * Math.abs(y)); } else AREA.p[i] = [x, y];
      shape.setLatLngs(ringOf(AREA).map(toLL)); areaUi(); });
    k.on('dragend', () => setArea(AREA, AREA.t === 'poly')); });
  if (fit) fitArea();
}
function fitArea() { map.invalidateSize(); map.fitBounds(L.latLngBounds(ringOf(AREA).map(toLL)), { padding: [36, 36], maxZoom: 18 }); }
// A polygon keeps its site in the middle of its box, so that the sheet stands around it.
function setArea(a, centre) {
  if (a.t === 'poly' && centre) { const [w, e, s, n] = boundsOf(a.p), c = [(w + e) / 2, (s + n) / 2], [lat, lng] = toLL(c); moveSite({ lat, lng }); a = { t: 'poly', p: a.p.map(([x, y]) => [x - c[0], y - c[1]]) }; }
  AREA = a; keepArea(); pickScale(); areaUi(true); showArea();
}
// The name of the place stays with the point as long as it is near it.
function moveSite({ lat, lng }) {
  const far = Math.hypot((lat - named.lat) * mPer()[1], (lng - named.lng) * mPer()[0]) > 1500;
  site = { lat, lng, name: far ? '' : named.name }; ATools.setSite(site); keepArea(); placeUi();
}
map.on('click', e => {
  if (!drawing) { moveSite(e.latlng); showArea(); return; }
  const p = toXY(e.latlng);
  if (corners.length > 2 && map.latLngToContainerPoint(toLL(corners[0])).distanceTo(e.containerPoint) < 16) { drawing = false; trail.setLatLngs([]); setArea({ t: 'poly', p: ATFabric.signedArea(corners) < 0 ? corners.slice().reverse() : corners }, true); return; }
  corners.push(p); trail.setLatLngs(corners.map(toLL)); if (corners.length > 1) return;
  handles.push(knob(p, 'first').addTo(map)); handles[0].dragging.disable();   // once: a second listener would move the finished area
  handles[0].on('click', () => map.fire('click', { latlng: L.latLng(toLL(corners[0])), containerPoint: map.latLngToContainerPoint(toLL(corners[0])) }));
});
function draw() { drawing = true; corners = []; showArea(); areaUi(true); if (narrow()) low(true); }

// ---------- In the panel ----------
const SIZES = [250, 500, 1000, 2000, 5000];
function areaUi(build) {
  const cur = drawing ? 'poly' : AREA.t, one = cur === 'square' || cur === 'circle';
  document.querySelectorAll('#shape button').forEach(b => b.classList.toggle('on', b.dataset.v === cur));
  if (build) {
    const nf = (k, t, v, most) => `<label class="um-num"><span>${t}</span><input type="number" data-k="${k}" min="${MIN}" max="${most}" step="10" value="${Math.round(v)}"> m</label>`;
    $('sizeBox').innerHTML = one ? `<div class="seg" id="size">${SIZES.map(v => `<button type="button" data-v="${v}">${dist(v)}</button>`).join('')}</div>${nf('s', cur === 'circle' ? 'Diameter' : 'Side', AREA.s, MAX)}`
      : cur === 'rect' ? `<div class="um-two">${nf('w', 'Width', AREA.w, WIDEST)}${nf('h', 'Length', AREA.h, WIDEST)}</div>`
        : drawing ? `<p class="hint">${TAP[0]} the corners on the map. ${TAP[0]} the first corner again to finish.</p>` : '<p class="hint">Drag a corner on the map to change the area. <button type="button" class="um-link" id="again">Draw again</button></p>';
    $('sizeBox').querySelectorAll('#size button').forEach(b => b.onclick = () => { setArea({ ...AREA, s: +b.dataset.v }); fitArea(); });
    $('sizeBox').querySelectorAll('input').forEach(i => i.onchange = () => { setArea({ ...AREA, [i.dataset.k]: Math.max(MIN, Math.min(+i.max, Math.round(+i.value) || MIN)) }); fitArea(); });
    if ($('again')) $('again').onclick = draw;
  }
  $('sizeBox').querySelectorAll('#size button').forEach(b => b.classList.toggle('on', +b.dataset.v === AREA.s));
  $('sizeBox').querySelectorAll('input').forEach(i => { if (document.activeElement !== i) i.value = Math.round(AREA[i.dataset.k]); });
  const bad = drawing ? '' : problem(AREA); $('areaBad').hidden = !bad; $('areaBad').textContent = bad;
  $('areaNow').textContent = drawing ? '' : sized(m2(AREA)); $('run').disabled = drawing || !!bad;
  $('runSum').textContent = drawing || bad ? '' : areaText(AREA);
}
document.querySelectorAll('#shape button').forEach(b => b.onclick = () => {
  const t = b.dataset.v, [w, h] = extentOf(AREA), s = Math.min(MAX, Math.max(MIN, Math.round(Math.max(w, h) / 10) * 10)), was = drawing; drawing = false; trail.setLatLngs([]);
  if (t === 'poly') { if (AREA.t !== 'poly' || was) draw(); else areaUi(true); return; }
  setArea(t === 'rect' ? { t, w: s, h: Math.max(MIN, Math.round(Math.min(s * 0.7, BIG / s) / 10) * 10) } : { t, s }); fitArea();
});
