// Sun Study: one building and its neighbours, three studies. Shadows (Sun & Shadow), Sun hours (Sun Hours) and
// Facades (Facade Sun) share the footprint, its height and the neighbouring buildings (loaded once, heights from the
// shared rule; a height set by hand counts in every study).
const $ = id => document.getElementById(id);
const rad = Math.PI / 180, NB = 300, MARGIN = 120, STEP = 10;
const STOPS = [[38, 52, 79], [47, 93, 138], [159, 188, 214], [243, 210, 122], [224, 162, 58]];
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const WHAT = { shadows: 'Shadows of your building and its neighbours at any hour.', hours: 'Hours of direct sun on every square metre of open ground on one day.', facades: 'Direct sun and solar heat on each facade through a year.' };
let site = ATools.getSite() || { lat: 41.0082, lng: 28.9784, name: 'Istanbul' };
let mode = 'shadows', footprint = [], draft = [], drawing = false, picking = false;
const nb = { at: null, list: [], loading: null, error: null };   // neighbours in local metres around nb.at

// ---------- Map ----------
const map = ATools.baseMap('map', [site.lat, site.lng], 18);
map.createPane('shadow').classList.add('shadow-pane'); map.getPane('shadow').style.zIndex = 390;
const shadowLayer = L.layerGroup().addTo(map), nbLayer = L.layerGroup().addTo(map), pickLayer = L.layerGroup().addTo(map);
const plotLayer = L.layerGroup().addTo(map), draftLayer = L.layerGroup().addTo(map), resLayer = L.layerGroup().addTo(map);
const box = L.rectangle([[0, 0], [0, 0]], { color: '#1b1b19', weight: 1.5, fill: false, dashArray: '5 5', interactive: false });
const toXY = (ll, o) => [(ll[1] - o.lng) * ATUtm.mpd(o.lat)[0], (ll[0] - o.lat) * ATUtm.mpd(o.lat)[1]];
const toLL = (p, o) => [o.lat + p[1] / ATUtm.mpd(o.lat)[1], o.lng + p[0] / ATUtm.mpd(o.lat)[0]];
const centroid = pts => {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
  if (Math.abs(A) < 1e-14) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return [cx / (3 * A), cy / (3 * A)];
};
// The point studied: the middle of your building, else the site you tapped.
const centre = () => (footprint.length >= 3 ? (([lat, lng]) => ({ ...site, lat, lng }))(centroid(footprint)) : { ...site });
let tzTyped = false;   // the UTC offset follows the place and the day until it is typed
function setSite(s, save = true) { site = s; tzTyped = false; if (save) ATools.setSite(s); drawBox(); }
$('go').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return;
  try { const s = await ATools.geocode(q); if (!s) return alert('This place was not found.'); map.setView([s.lat, s.lng], 18); setSite(s); afterMove(); }
  catch { alert('The search did not work. Move the map instead.'); }
};
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });

// ---------- Modes ----------
function setMode(m) {
  mode = m;
  document.querySelectorAll('.mode').forEach(d => d.hidden = d.dataset.mode !== m);
  $('rcTitle').textContent = { shadows: 'Shadows', hours: 'Sun hours', facades: 'Facades' }[m] || '';
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === m));
  $('modeWhat').textContent = WHAT[m];
  shadowLayer.clearLayers(); resLayer.clearLayers(); $('legend').hidden = true;
  if (m === 'hours') { box.addTo(map); boxHandle.addTo(map); drawBox(); map.fitBounds(box.getBounds(), { paddingTopLeft: [40, 40], paddingBottomRight: [380, 40] }); /* the whole square, clear of the card */ if (H.overlay) H.overlay.addTo(map), showHoursLegend(); } else { map.removeLayer(box); map.removeLayer(boxHandle); if (H.overlay) map.removeLayer(H.overlay); }
  if (m === 'facades' && F.result) showFacades(F.result);
  if (m === 'shadows') renderShadows();
  if (location.hash.slice(1) !== m) history.replaceState(null, '', '#' + m);
}
document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.v));

// ---------- Your building: draw or pick ----------
function setFootprint(ll, h) {
  footprint = ll; plotLayer.clearLayers(); H.at = null;
  if (h) $('h').value = Math.round(h * 2) / 2;
  if (footprint.length >= 3) L.polygon(footprint, { color: '#1b1b19', weight: 3, fillColor: '#c8553d', fillOpacity: .55, interactive: false }).addTo(plotLayer);
  const c = centre(); setSite(c);
  $('runFacades').disabled = footprint.length < 3; $('fStatus').textContent = footprint.length >= 3 ? 'Ready. Check the height, then analyse.' : 'Draw or pick a building first.';
  clearHours(); clearFacades(); afterMove();
}
function stopModes() {
  drawing = picking = false; draftLayer.clearLayers(); map.getContainer().style.cursor = ''; map.getContainer().classList.remove('pick-on', 'drawing');
  $('draw').textContent = footprint.length ? 'Redraw footprint' : 'Draw footprint'; $('pick').textContent = 'Pick a mapped building';
}
function finishDraw() { const pts = draft; stopModes(); if (pts.length >= 3) setFootprint(pts); }
$('draw').onclick = () => {
  if (drawing) return finishDraw();
  stopModes(); drawing = true; draft = []; pickLayer.clearLayers();
  $('draw').textContent = 'Finish'; map.getContainer().style.cursor = 'crosshair'; map.getContainer().classList.add('drawing');
};
$('pick').onclick = async () => {
  if (picking) { stopModes(); pickLayer.clearLayers(); return; }
  stopModes(); picking = true; $('pick').textContent = 'Cancel'; map.getContainer().classList.add('pick-on');
  const c = map.getCenter(), at = { lat: c.lat, lng: c.lng };
  $('nbInfo').innerHTML = '<span class="spinner"></span>Loading mapped buildings…';
  let list;
  try { list = await loadNeighbours(at, 150); } catch (e) { $('nbInfo').textContent = ATools.errorText(e, 'buildings') + ' You can draw the footprint instead.'; stopModes(); return; }
  if (!picking) return;
  pickLayer.clearLayers();
  list.forEach(m => L.polygon(m.outer.map(p => toLL(p, at)), { color: '#1b1b19', weight: 1, fillColor: '#8a8882', fillOpacity: .35 })
    .on('click', ev => { L.DomEvent.stopPropagation(ev); stopModes(); pickLayer.clearLayers(); setFootprint(m.outer.map(p => toLL(p, at)), m.height || m.z1 - m.z0);
      $('nbInfo').textContent = `Picked a mapped building, ${m.known ? 'height from OpenStreetMap' : m.landmark ? 'a landmark with its own height' : /^ghsl/.test(m.est || '') ? `height estimated from local building heights${m.band ? ` (${m.use}, ${m.band})` : ''}` : 'height unknown, set to the default'}. Check the height.`; })
    .addTo(pickLayer));
  $('nbInfo').textContent = list.length ? `${list.length} buildings shown. Tap yours.` : 'No mapped buildings here. Draw the footprint instead.';
};
$('clear').onclick = () => { stopModes(); pickLayer.clearLayers(); setFootprint([]); };
map.on('click', e => {
  if (picking) return;
  if (!drawing) { if (footprint.length < 3) { setSite({ lat: e.latlng.lat, lng: e.latlng.lng }); clearHours(); afterMove(); } return; }
  if (draft.length >= 3) { const a = map.latLngToContainerPoint(draft[0]), b = map.latLngToContainerPoint(e.latlng); if (a.distanceTo(b) < 14) return finishDraw(); }
  draft.push([e.latlng.lat, e.latlng.lng]); draftLayer.clearLayers();
  L.polyline(draft, { color: '#c8553d', dashArray: '4 4' }).addTo(draftLayer);
  draft.forEach((q, i) => L.circleMarker(q, { radius: i ? 4 : 6, color: '#c8553d', fillOpacity: 1 }).addTo(draftLayer));
});

// ---------- Neighbours (shared by the three studies) ----------
async function loadNeighbours(at, r = NB) {
  const [j, C] = await Promise.all([ATFabric.fetchMasses(at, r), ATData.context(at, r, { ghsl: $('oGhsl').checked }).catch(() => null)]);
  return ATFabric.masses(j, at, r, { defH: +$('defH').value || 9, floorH: 3, ghsl: C && C.ghsl, heritage: C && C.heritage });
}
// Neighbours around the studied point, reloaded when it moves more than 60 m; your building replaces the one under it.
async function neighbours() {
  const c = centre();
  if (nb.at && Math.hypot(...toXY([c.lat, c.lng], nb.at)) < 60 && !nb.error) return nb.loading || nb.list;
  nb.at = { lat: c.lat, lng: c.lng }; nb.error = null; nbLayer.clearLayers();
  $('nbInfo').innerHTML = '<span class="spinner"></span>Loading neighbouring buildings…';
  nb.loading = loadNeighbours(nb.at).then(list => { nb.list = list; nb.loading = null; drawNeighbours(); return list; },
    e => { nb.list = []; nb.loading = null; nb.error = e; $('nbInfo').textContent = ATools.errorText(e, 'neighbouring buildings'); return []; });
  return nb.loading;
}
const nbHeight = m => m.z1 - m.z0;
function others() {   // neighbours without the one your building replaces, in metres around nb.at
  if (footprint.length < 3 || !nb.at) return nb.list;
  const own = footprint.map(p => toXY(p, nb.at));
  return nb.list.filter(m => !ATFabric.inside(centroid(m.outer), own));
}
function drawNeighbours() {
  nbLayer.clearLayers(); if (!nb.at) return;
  const list = others(), known = list.filter(m => m.known).length;
  list.forEach(m => {
    const poly = L.polygon([m.outer.map(p => toLL(p, nb.at)), ...m.holes.map(h => h.map(p => toLL(p, nb.at)))],
      { color: m.known ? '#4a4945' : '#a09d95', weight: 1, fillColor: '#c9c6bd', fillOpacity: .55 })
      .bindTooltip(() => `${nbHeight(m).toFixed(1)} m${m.known ? '' : m.landmark ? ' (' + ATSheet.esc(m.landmark) + ')' : ' (estimated)'} · tap to edit`).addTo(nbLayer);
    poly.on('click', ev => {
      if (drawing || picking) return; L.DomEvent.stopPropagation(ev);
      const v = prompt('Height of this building (m)', nbHeight(m).toFixed(1));
      if (v !== null && !isNaN(parseFloat(v))) { m.z1 = m.z0 + parseFloat(v); m.height = parseFloat(v); m.known = true; poly.setStyle({ color: '#4a4945' }); clearHours(); clearFacades(); renderShadows(); }
    });
  });
  $('nbInfo').textContent = `${list.length} neighbouring buildings within ${NB} m, ${known} with a height in OpenStreetMap. Tap one to set its height.`;
}
async function afterMove() { const c = centre(); ATSun.zone(c.lat, c.lng).then(z => z && renderShadows()); await neighbours(); drawNeighbours(); renderShadows(); }
['oGhsl', 'defH'].forEach(id => $(id).addEventListener('change', () => { nb.at = null; afterMove(); }));
$('h').addEventListener('input', () => { renderShadows(); clearHours(); clearFacades(); });

// ---------- Shadows ----------
const S = { multi: false, playing: null };
// Shadow of a vertical prism (ring in metres around o) = footprint plus one quad per edge along the shadow vector.
function prismShadow(xy, h, sun, o) {
  if (sun.alt <= 0.002 || xy.length < 3 || h <= 0) return [];
  const Lh = h / Math.tan(sun.alt), dx = -Math.sin(sun.az) * Lh, dy = -Math.cos(sun.az) * Lh, shapes = [xy];
  for (let i = 0; i < xy.length; i++) { const a = xy[i], b = xy[(i + 1) % xy.length]; shapes.push([a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]]); }
  return shapes.map(s => s.map(p => toLL(p, o)));
}
function sDate(minutes) {
  const [y, m, d] = $('sDate').value.split('-').map(Number), tz = parseFloat($('tz').value) || 0;
  return new Date(Date.UTC(y, m - 1, d, 0, 0) + ((minutes ?? +$('t').value) - tz * 60) * 6e4);
}
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0');
const deg = r => r / rad;
const compass8 = a => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg(a) / 45) % 8];
const tzLabel = () => 'UTC' + (+$('tz').value >= 0 ? '+' : '') + $('tz').value;
function sunTimes(lat, lng) {
  let rise = null, set = null, prev = null;
  for (let m = 0; m <= 1440; m += 2) { const up = ATSun.position(sDate(m), lat, lng).alt > -0.833 * rad; if (prev !== null && up && !prev) rise = m; if (prev !== null && !up && prev) set = m; prev = up; }
  return { rise, set };
}
function renderShadows() {
  if (!$('sDate').value) return;
  const c = centre(), mins = +$('t').value, h = parseFloat($('h').value) || 0, zoneTz = d => ATSun.guessTz(c.lat, c.lng, d);
  if (!tzTyped) { const [Y, M, D] = $('sDate').value.split('-').map(Number); $('tz').value = zoneTz({ Y, M, D }); }
  const sun = ATSun.position(sDate(), c.lat, c.lng);
  $('tLabel').textContent = hm(mins) + ' · ' + tzLabel();
  $('alt').textContent = sun.alt > 0 ? deg(sun.alt).toFixed(1) + '°' : 'Below horizon';
  $('az').textContent = deg(sun.az).toFixed(0) + '° ' + compass8(sun.az);
  $('len').textContent = sun.alt > 0 ? (h / Math.tan(sun.alt)).toFixed(1) + ' m' : '–';
  const t = sunTimes(c.lat, c.lng);
  $('rise').textContent = t.rise != null ? hm(t.rise) : '–'; $('set').textContent = t.set != null ? hm(t.set) : '–';
  $('dayl').textContent = t.rise != null && t.set != null ? hm(t.set - t.rise) : '–';
  document.querySelectorAll('#sPresets .chip').forEach(ch => ch.classList.toggle('on', $('sDate').value.endsWith(ch.dataset.d)));
  $('printInfo').innerHTML = `<p><b>${$('sDate').value}</b>, ${S.multi ? '09:00 · 12:00 · 15:00' : hm(mins)} (${tzLabel()})<br>Site ${c.lat.toFixed(5)}, ${c.lng.toFixed(5)} · Building height ${h} m</p>`;
  $('sunpath').innerHTML = ATSun.pathSvg(c.lat, c.lng, { year: $('sDate').value.slice(0, 4), tz: tzTyped ? parseFloat($('tz').value) || 0 : zoneTz, now: sun });
  shadowLayer.clearLayers();
  if (mode !== 'shadows') return;
  const times = S.multi ? [540, 720, 900] : [mins], colors = S.multi ? ['#4a6fa5', '#26344f', '#6b4a8a'] : ['#26344f'];
  times.forEach((tm, i) => {
    const s = ATSun.position(sDate(tm), c.lat, c.lng), style = { pane: 'shadow', stroke: false, fillColor: colors[i], fillOpacity: 1, interactive: false };
    if (nb.at) others().forEach(m => prismShadow(m.outer, nbHeight(m), s, nb.at).forEach(p => L.polygon(p, style).addTo(shadowLayer)));
    if (footprint.length >= 3) prismShadow(footprint.map(p => toXY(p, c)), h, s, c).forEach(p => L.polygon(p, style).addTo(shadowLayer));
  });
}
document.querySelectorAll('#sPresets .chip').forEach(b => b.onclick = () => { $('sDate').value = $('sDate').value.slice(0, 4) + '-' + b.dataset.d; renderShadows(); });
$('tz').addEventListener('input', () => { tzTyped = true; });
['t', 'sDate', 'tz'].forEach(id => $(id).addEventListener('input', renderShadows));
$('multi').onclick = () => { S.multi = !S.multi; $('multi').classList.toggle('primary', S.multi); renderShadows(); };
$('play').onclick = () => {
  if (S.playing) { clearInterval(S.playing); S.playing = null; $('play').textContent = '▶ Animate day'; return; }
  const c = centre(), t = sunTimes(c.lat, c.lng); let m = t.rise ?? 360;
  $('play').textContent = '■ Stop';
  S.playing = setInterval(() => { m += 10; if (m > (t.set ?? 1080)) m = t.rise ?? 360; $('t').value = m; renderShadows(); }, 120);
};
$('pathSvg').onclick = () => ATools.downloadSvg($('sunpath'), 'sun-path.svg');
$('sPrint').onclick = sunSheet; document.getElementById('fPrint') && ($('fPrint').onclick = sunSheet);

// ---------- Sun hours (the square around the studied point) ----------
const H = { R: 100, overlay: null, png: null, res: null, at: null };   // at: the square moved off the building
const hoursCentre = () => H.at ? { ...centre(), ...H.at } : centre();
function drawBox() { const c = hoursCentre(), dLat = H.R / ATUtm.mpd(c.lat)[1], dLng = H.R / ATUtm.mpd(c.lat)[0]; box.setBounds([[c.lat - dLat, c.lng - dLng], [c.lat + dLat, c.lng + dLng]]); boxHandle.setLatLng([c.lat + dLat, c.lng - dLng]); }
// The square's handle (top-left corner) drags it anywhere; a new footprint brings it back over the building.
const boxHandle = L.marker([0, 0], { draggable: true, title: 'Drag to move the square', icon: L.divIcon({ className: 'box-handle', html: '✥', iconSize: [24, 24] }) });
boxHandle.on('drag', () => { const ll = boxHandle.getLatLng(), dLat = H.R / ATUtm.mpd(ll.lat)[1], dLng = H.R / ATUtm.mpd(ll.lat)[0]; H.at = { lat: ll.lat - dLat, lng: ll.lng + dLng }; const c = H.at; box.setBounds([[c.lat - dLat, c.lng - dLng], [c.lat + dLat, c.lng + dLng]]); });
boxHandle.on('dragend', () => clearHours());
document.querySelectorAll('#radius button').forEach(b => b.onclick = () => { document.querySelectorAll('#radius button').forEach(x => x.classList.toggle('on', x === b)); H.R = +b.dataset.r; drawBox(); clearHours(); });
const year = new Date().getFullYear();
function hPreset(d) { $('hDate').value = `${year}-${d}`; document.querySelectorAll('#hPresets .chip').forEach(ch => ch.classList.toggle('on', ch.dataset.d === d)); }
document.querySelectorAll('#hPresets .chip').forEach(ch => ch.onclick = () => hPreset(ch.dataset.d));
$('hDate').addEventListener('change', () => document.querySelectorAll('#hPresets .chip').forEach(ch => ch.classList.toggle('on', $('hDate').value.slice(5) === ch.dataset.d)));
document.querySelectorAll('#rules .chip').forEach(ch => ch.onclick = () => {
  document.querySelectorAll('#rules .chip').forEach(x => x.classList.toggle('on', x === ch));
  if (ch.dataset.custom) { $('ruleH').focus(); return; }
  $('ruleH').value = ch.dataset.h; $('ruleP').value = ch.dataset.p; hPreset(ch.dataset.d);
});
['ruleH', 'ruleP'].forEach(id => $(id).addEventListener('input', () => document.querySelectorAll('#rules .chip').forEach(x => x.classList.toggle('on', !!x.dataset.custom))));
function clearHours() {
  if (H.overlay) { map.removeLayer(H.overlay); H.overlay = null; }
  H.res = null; if (mode === 'hours') { $('legend').hidden = true; resLayer.clearLayers(); }
  $('png').disabled = true; ['sDay', 'sMean', 's2h', 's0h', 'sRule'].forEach(id => $(id).textContent = '–'); $('ruleBox').style.background = '';
}
function sunSteps(lat, lng, dateStr) {   // every STEP minutes across the local solar day, above the horizon
  const [Y, M, D] = dateStr.split('-').map(Number), noon = Date.UTC(Y, M - 1, D, 12) - lng / 15 * 36e5, out = [];
  for (let m = -720; m < 720; m += STEP) { const s = ATSun.position(new Date(noon + m * 6e4), lat, lng); if (s.alt > 0) out.push(s); }
  return out;
}
function showHoursLegend() {
  if (!H.res) return;
  $('legTitle').textContent = 'Hours of direct sun'; $('lMin').textContent = '0';
  $('lMid').textContent = H.res.f1(H.res.dayH / 2) + ' h'; $('lMax').textContent = H.res.f1(H.res.dayH) + ' h'; $('legend').hidden = false;
}
async function runHours() {
  const s = hoursCentre(), date = $('hDate').value, R = H.R; if (!date) return;
  $('runHours').disabled = true; $('hStatus').innerHTML = '<span class="spinner"></span>Loading neighbouring buildings…';
  await neighbours();
  if (!nb.list.length && footprint.length < 3) { clearHours(); $('hStatus').textContent = nb.error ? ATools.errorText(nb.error, 'neighbouring buildings') : 'No buildings here to cast shadows.'; $('runHours').disabled = false; return; }
  // Everything in metres around the studied point.
  const shift = toXY([nb.at.lat, nb.at.lng], s), mv = r => r.map(p => [p[0] + shift[0], p[1] + shift[1]]);
  let masses = others().map(m => ({ outer: mv(m.outer), holes: m.holes.map(mv), z1: nbHeight(m) }));
  if (footprint.length >= 3) masses.push({ outer: ATFabric.clean(footprint.map(p => toXY(p, s)), true), holes: [], z1: +$('h').value || 15, own: true });
  masses = masses.filter(m => m.outer.some(([x, y]) => Math.abs(x) < R + MARGIN && Math.abs(y) < R + MARGIN));
  $('hStatus').innerHTML = '<span class="spinner"></span>Calculating the sun…'; await new Promise(r => setTimeout(r));
  const res = R <= 100 ? 1 : 1.5, N = Math.round(2 * R / res), steps = sunSteps(s.lat, s.lng, date), hoursPerStep = STEP / 60;
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const px = ([x, y]) => [(x + R) / res, (R - y) / res];
  const ringPath = (r, dx = 0, dy = 0) => r.forEach((p, i) => { const [u, v] = px([p[0] + dx, p[1] + dy]); i ? ctx.lineTo(u, v) : ctx.moveTo(u, v); });
  const fillPoly = (rings, dx, dy) => { ctx.beginPath(); rings.forEach(r => { ringPath(r, dx, dy); ctx.closePath(); }); ctx.fill('evenodd'); };
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, N, N); ctx.fillStyle = '#000';
  masses.forEach(m => fillPoly([m.outer, ...m.holes], 0, 0));
  const inB = ctx.getImageData(0, 0, N, N).data, sun = new Uint16Array(N * N);
  steps.forEach(st => {
    const k = 1 / Math.tan(st.alt), ux = -Math.sin(st.az) * k, uy = -Math.cos(st.az) * k;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, N, N); ctx.fillStyle = '#000';
    masses.forEach(m => {
      // Near sunrise and sunset shadows run very long; anything past 3 × the area already covers it.
      const L0 = Math.hypot(ux, uy) * m.z1, cap = Math.min(1, 3 * (R + MARGIN) / (L0 || 1)), dx = ux * m.z1 * cap, dy = uy * m.z1 * cap;
      fillPoly([m.outer, ...m.holes], 0, 0); fillPoly([m.outer, ...m.holes], dx, dy);
      [m.outer, ...m.holes].forEach(r => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; ctx.beginPath(); ringPath([p, q, [q[0] + dx, q[1] + dy], [p[0] + dx, p[1] + dy]]); ctx.closePath(); ctx.fill(); }));
    });
    const d = ctx.getImageData(0, 0, N, N).data;
    for (let i = 0; i < N * N; i++) if (d[i * 4] > 127) sun[i]++;
  });
  const dayH = steps.length * hoursPerStep, img = ctx.createImageData(N, N), ruleH = +$('ruleH').value || 2, ruleP = +$('ruleP').value || 50;
  let open = 0, total = 0, two = 0, zero = 0;
  for (let i = 0; i < N * N; i++) {
    const o = i * 4; if (inB[o] < 128) { img.data[o + 3] = 0; continue; }
    const hrs = sun[i] * hoursPerStep, t = dayH ? Math.min(1, hrs / dayH) : 0, f = t * (STOPS.length - 1), a = Math.min(STOPS.length - 2, Math.floor(f)), w = f - a;
    for (let c = 0; c < 3; c++) img.data[o + c] = STOPS[a][c] + (STOPS[a + 1][c] - STOPS[a][c]) * w;
    img.data[o + 3] = 215; open++; total += hrs; if (hrs >= ruleH - 1e-9) two++; if (hrs < hoursPerStep / 2) zero++;
  }
  ctx.putImageData(img, 0, 0);
  masses.forEach(m => { ctx.fillStyle = m.own ? '#c8553d' : '#4a4945'; fillPoly([m.outer, ...m.holes], 0, 0); });
  masses.filter(m => m.own).forEach(m => { ctx.beginPath(); ringPath(m.outer); ctx.closePath(); ctx.strokeStyle = '#1b1b19'; ctx.lineWidth = Math.max(1.5, 1.2 / res); ctx.stroke(); });
  clearHours(); H.png = cv.toDataURL('image/png');
  const dLat = R / ATUtm.mpd(s.lat)[1], dLng = R / ATUtm.mpd(s.lat)[0];
  H.overlay = L.imageOverlay(H.png, [[s.lat - dLat, s.lng - dLng], [s.lat + dLat, s.lng + dLng]], { interactive: false });
  if (mode === 'hours') H.overlay.addTo(map);
  H.overlay.getElement && H.overlay.getElement() && (H.overlay.getElement().style.imageRendering = 'pixelated');
  const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
  H.res = { dayH, f1, date, s, R };
  $('sDay').textContent = f1(dayH) + ' h'; $('sMean').textContent = open ? f1(total / open) + ' h' : '–';
  $('s2h').textContent = open ? Math.round(100 * two / open) + '%' : '–'; $('s2hL').textContent = `Open ground with ${ruleH} h+ sun`;
  const pass = open && 100 * two / open >= ruleP;
  $('sRule').textContent = !open ? '–' : pass ? 'Passes' : 'Fails'; $('sRuleL').textContent = `${ruleP}% of open ground needs ${ruleH} h of sun on ${date}`;
  $('ruleBox').style.background = !open ? '' : pass ? '#3f6b26' : '#a5402d';
  $('s0h').textContent = open ? Math.round(100 * zero / open) + '%' : '–';
  if (mode === 'hours') showHoursLegend(); $('png').disabled = false;
  const nm = masses.filter(m => !m.own).length;
  $('hStatus').textContent = `${nm} neighbouring building${nm === 1 ? '' : 's'}${footprint.length >= 3 ? ' and your building' : ''} · ${steps.length} sun positions on ${date}.`;
  $('runHours').disabled = false;
}
$('runHours').onclick = runHours;
$('png').onclick = () => {   // the heatmap enlarged, with a caption, colour scale and data credit
  const img = new Image();
  img.onload = () => {
    const Sz = 1200, foot = 90, c = document.createElement('canvas'); c.width = Sz; c.height = Sz + foot; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, Sz, Sz + foot); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, Sz, Sz);
    const grad = g.createLinearGradient(24, 0, 324, 0); ['#26344f', '#2f5d8a', '#9fbcd6', '#f3d27a', '#e0a23a'].forEach((col, i) => grad.addColorStop(i / 4, col));
    g.fillStyle = grad; g.fillRect(24, Sz + 20, 300, 12);
    g.fillStyle = '#1b1b19'; g.font = '600 18px Inter, sans-serif';
    g.fillText(`Hours of direct sun · ${H.res.date} · ${site.name || site.lat.toFixed(4) + ', ' + site.lng.toFixed(4)}`, 350, Sz + 32);
    g.font = '14px Inter, sans-serif'; g.fillStyle = '#4a4945'; g.fillText('0 h', 24, Sz + 52); g.textAlign = 'right'; g.fillText($('lMax').textContent, 324, Sz + 52); g.textAlign = 'left';
    g.fillText(`${2 * H.res.R} m square, north up · Buildings © OpenStreetMap contributors · a_tools ${ATools.CREDIT}`, 350, Sz + 58);
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `sun-hours-${H.res.date}.png`; a.click();
  };
  img.src = H.png;
};
$('hPrint').onclick = sunSheet;

// ---------- Facades ----------
const F = { result: null };
const y0 = new Date().getFullYear() - 1;
for (let y = y0; y >= y0 - 9; y--) $('year').insertAdjacentHTML('beforeend', `<option>${y}</option>`);
$('year').insertAdjacentHTML('beforeend', '<option value="">None, sun hours only</option>');
function clearFacades() {
  F.result = null; if (mode === 'facades') { resLayer.clearLayers(); $('legend').hidden = true; }
  ['resGroup', 'monthGroup', 'notesGroup'].forEach(id => $(id).hidden = true); $('fSvg').disabled = $('fCsv').disabled = $('fPrint').disabled = true;
}
// Facades: the footprint's edges, counter-clockwise, with near-straight neighbours merged and slivers dropped.
function facades(ring) {
  let pts = ring.slice();
  for (let pass = 0; pass < 3; pass++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const t1 = Math.atan2(b[1] - a[1], b[0] - a[0]), t2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
      let d = Math.abs(t2 - t1); if (d > Math.PI) d = 2 * Math.PI - d;
      const short = Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.8 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.8;
      if (d > 8 * rad && !(short && d < 35 * rad)) out.push(b);
    }
    if (out.length < 3 || out.length === pts.length) { if (out.length >= 3) pts = out; break; }
    pts = out;
  }
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), nx = dy / len, ny = -dx / len;
    return { p, q, len, nx, ny, az: (Math.atan2(nx, ny) / rad + 360) % 360 };
  }).filter(f => f.len >= 1);
}
const compass = az => COMPASS[Math.round(az / 22.5) % 16];
function obstacleEdges(list) {   // flat array: ax, ay, bx, by, top height
  const e = []; list.forEach(m => [m.outer, ...(m.holes || [])].forEach(r => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; e.push(p[0], p[1], q[0], q[1], m.z1); }))); return new Float64Array(e);
}
// Horizon seen from a point: the highest obstruction angle for each 1° of azimuth in front of the facade.
function horizon(px, py, z, f, E) {
  const Hz = new Float32Array(360);
  for (let a = 0; a < 360; a++) {
    const dx = Math.sin(a * rad), dy = Math.cos(a * rad); if (dx * f.nx + dy * f.ny <= 0) continue;
    let best = 0;
    for (let k = 0; k < E.length; k += 5) {
      const ax = E[k] - px, ay = E[k + 1] - py, bx = E[k + 2] - px, by = E[k + 3] - py, h = E[k + 4] - z; if (h <= 0) continue;
      const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue;
      const t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
      if (t > 0.05 && u >= 0 && u <= 1) { const ang = Math.atan2(h, t); if (ang > best) best = ang; }
    }
    Hz[a] = best;
  }
  return Hz;
}
function sunYear(lat, lng, yr) {   // one sun position per hour, at the middle of the hour the weather value covers
  const t0 = Date.UTC(yr, 0, 1), n = ((yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0 ? 366 : 365) * 24, out = new Array(n);
  for (let i = 0; i < n; i++) { const t = t0 + i * 36e5, s = ATSun.position(new Date(t - 18e5), lat, lng); out[i] = { alt: s.alt, az: s.az, month: new Date(t - 18e5).getUTCMonth() }; }
  return out;
}
async function fetchRadiation(s, yr) {
  const url = 'https://archive-api.open-meteo.com/v1/archive?' + new URLSearchParams({ latitude: s.lat.toFixed(4), longitude: s.lng.toFixed(4), start_date: `${yr}-01-01`, end_date: `${yr}-12-31`, hourly: 'shortwave_radiation,direct_radiation,diffuse_radiation', timezone: 'GMT' });
  const j = await ATools.fetchJson(url, {}, 45000);
  if (!j.hourly || !j.hourly.time || !j.hourly.time.length) throw Object.assign(new Error('empty'), { why: 'No weather data came back for this place and year.' });
  return j.hourly;
}
async function runFacades() {
  if (footprint.length < 3) return;
  stopModes(); pickLayer.clearLayers();
  const s = centre(), Hb = Math.max(3, +$('h').value || 15), yr0 = $('year').value ? +$('year').value : null;
  $('runFacades').disabled = true; clearFacades();
  const notes = [];
  $('fStatus').innerHTML = '<span class="spinner"></span>Loading neighbours' + (yr0 ? ' and weather…' : '…');
  const [, wres] = await Promise.allSettled([neighbours(), yr0 ? fetchRadiation(s, yr0) : Promise.resolve(null)]);
  if (nb.error) notes.push(ATools.errorText(nb.error, 'neighbouring buildings') + ' Only your own building is taken into account.');
  let W = wres.status === 'fulfilled' ? wres.value : null;
  if (W && !['shortwave_radiation', 'direct_radiation', 'diffuse_radiation'].every(k => Array.isArray(W[k]))) { W = null; notes.push('The weather data came back without solar radiation. Showing sun hours only.'); }
  if (wres.status !== 'fulfilled') notes.push(ATools.errorText(wres.reason, 'weather data') + ' Showing sun hours only.');
  $('fStatus').innerHTML = '<span class="spinner"></span>Calculating the sun for every hour of the year…'; await new Promise(r => setTimeout(r, 30));
  try { facadeWork(s, Hb, W, yr0, notes); }
  catch (e) { console.error(e); $('fStatus').textContent = 'The facades could not be calculated: ' + e.message + '. Try drawing the building yourself.'; }
  $('runFacades').disabled = false;
}
function facadeWork(s, Hb, W, yr0, notes) {
  const own = ATFabric.clean(footprint.map(p => toXY(p, s)), true), shift = nb.at ? toXY([nb.at.lat, nb.at.lng], s) : [0, 0], mv = r => r.map(p => [p[0] + shift[0], p[1] + shift[1]]);
  const nbrs = others().map(m => ({ outer: mv(m.outer), holes: m.holes.map(mv), z1: nbHeight(m) })).filter(m => m.outer.some(([x, y]) => Math.hypot(x, y) < 220));
  const E = obstacleEdges([...nbrs, { outer: own, holes: [], z1: Hb }]), Fs = facades(own), yr = yr0 || y0, sun = sunYear(s.lat, s.lng, yr), nH = sun.length;
  let G, B, D; if (W) { G = W.shortwave_radiation; B = W.direct_radiation; D = W.diffuse_radiation; }
  const zs = Hb < 4.5 ? [Hb / 2] : [1.5, Hb - 1.5];
  Fs.forEach((f, fi) => {
    f.label = String.fromCharCode(65 + fi);
    const pts = [];
    for (const t of [1 / 6, 1 / 2, 5 / 6]) for (const z of zs) {
      const px = f.p[0] + (f.q[0] - f.p[0]) * t + f.nx * 0.05, py = f.p[1] + (f.q[1] - f.p[1]) * t + f.ny * 0.05, hz = horizon(px, py, z, f, E);
      let svf = 0, cnt = 0; for (let a = 0; a < 360; a++) { const c = Math.sin(a * rad) * f.nx + Math.cos(a * rad) * f.ny; if (c > 0) { svf += c * Math.cos(hz[a]); cnt += c; } }
      pts.push({ z, hz, svf: cnt ? svf / cnt : 1 });
    }
    const sunH = new Float64Array(12), possH = new Float64Array(12), kwh = new Float64Array(12), sunZ = zs.map(() => 0);
    for (let i = 0; i < nH; i++) {
      const st = sun[i]; if (st.alt <= 0) continue;
      const cosI = Math.cos(st.alt) * (Math.sin(st.az) * f.nx + Math.cos(st.az) * f.ny);
      let dni = 0; if (W) { const b = B[i] || 0; dni = st.alt > 3 * rad ? Math.min(1100, b / Math.sin(st.alt)) : 0; }
      const bin = Math.round(st.az / rad) % 360; let lit = 0;
      pts.forEach(p => { if (cosI > 0 && st.alt > p.hz[bin]) { lit++; sunZ[zs.indexOf(p.z)]++; } });
      const share = lit / pts.length;
      if (cosI > 0) { possH[st.month]++; sunH[st.month] += share; }
      if (W) { const svf = pts.reduce((a, p) => a + p.svf, 0) / pts.length; kwh[st.month] += (dni * Math.max(0, cosI) * share + (D[i] || 0) * 0.5 * svf + (G[i] || 0) * 0.2 * 0.5) / 1000; }
    }
    if (W) for (let i = 0; i < nH; i++) if (sun[i].alt <= 0 && D[i] > 0) kwh[sun[i].month] += (D[i] * 0.5 + (G[i] || 0) * 0.1) / 1000;   // twilight diffuse
    f.sunM = Array.from(sunH); f.kwhM = W ? Array.from(kwh) : null; f.sunYr = f.sunM.reduce((a, b) => a + b, 0); f.possYr = Array.from(possH).reduce((a, b) => a + b, 0);
    f.kwhYr = W ? f.kwhM.reduce((a, b) => a + b, 0) : null; f.shaded = f.possYr ? 1 - f.sunYr / f.possYr : 0; f.sunGround = sunZ[0] / 3; f.sunTop = sunZ[zs.length - 1] / 3; f.area = f.len * Hb;
  });
  F.result = { s, H: Hb, F: Fs, year: W ? yr : null, nb: nbrs, nbFail: !!nb.error, notes };
  if (mode === 'facades') showFacades(F.result); else showFacadePanel(F.result);
  $('fStatus').textContent = `${Fs.length} facades · ${nbrs.length} neighbouring buildings · every hour of ${yr}.` + (notes.length ? ' ' + notes.join(' ') : '');
}
const colour = t => { t = Math.max(0, Math.min(1, t)); const f = t * (STOPS.length - 1), a = Math.min(STOPS.length - 2, Math.floor(f)), w = f - a; return 'rgb(' + STOPS[a].map((c, i) => Math.round(c + (STOPS[a + 1][i] - c) * w)).join(',') + ')'; };
const fmt = (x, d = 0) => x == null ? '–' : x.toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
function showFacades(r) {
  const { s, F: Fs } = r, useK = r.year != null, val = f => useK ? f.kwhYr : f.sunYr, vmax = Math.max(...Fs.map(val), 1), LL = p => toLL(p, s);
  resLayer.clearLayers();
  const span = Math.max(...Fs.map(f => f.len)), off = Math.max(3, span * 0.15);
  map.fitBounds(L.latLngBounds(Fs.map(f => LL(f.p))).pad(0.6), { maxZoom: 20 });
  Fs.forEach(f => {
    L.polyline([LL(f.p), LL(f.q)], { color: colour(val(f) / vmax), weight: 9, lineCap: 'butt', interactive: false }).addTo(resLayer);
    const m = [(f.p[0] + f.q[0]) / 2 + f.nx * off, (f.p[1] + f.q[1]) / 2 + f.ny * off];
    L.marker(LL(m), { interactive: false, icon: L.divIcon({ className: '', html: `<div class="flabel">${f.label}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }) }).addTo(resLayer);
  });
  $('legTitle').textContent = useK ? `Solar radiation, kWh/m² in ${r.year}` : 'Direct sun, hours a year'; $('lMin').textContent = '0'; $('lMid').textContent = ''; $('lMax').textContent = fmt(vmax); $('legend').hidden = false;
  showFacadePanel(r);
}
function showFacadePanel(r) {
  const { s, F: Fs } = r, useK = r.year != null, val = f => useK ? f.kwhYr : f.sunYr;
  const best = Fs.reduce((a, f) => val(f) > val(a) ? f : a, Fs[0]);
  const summer = f => [5, 6, 7].reduce((a, m) => a + (useK ? f.kwhM[m] : f.sunM[m]), 0) * (s.lat < 0 ? 0 : 1) + [11, 0, 1].reduce((a, m) => a + (useK ? f.kwhM[m] : f.sunM[m]), 0) * (s.lat < 0 ? 1 : 0);
  const hot = Fs.reduce((a, f) => summer(f) > summer(a) ? f : a, Fs[0]);
  const poss = Fs.reduce((a, f) => a + f.possYr * f.area, 0), got = Fs.reduce((a, f) => a + f.sunYr * f.area, 0);
  $('sBest').textContent = `${best.label} · ${compass(best.az)}`; $('sHot').textContent = `${hot.label} · ${compass(hot.az)}`;
  $('sShade').textContent = r.nbFail ? '–' : poss ? Math.round(100 * (1 - got / poss)) + '%' : '–';
  $('sArea').textContent = fmt(Fs.reduce((a, f) => a + f.area, 0)) + ' m²';
  $('tbody').innerHTML = Fs.map(f => `<tr${f === best ? ' class="hi"' : ''}><td><span class="fl">${f.label}</span></td><td>${compass(f.az)} ${Math.round(f.az)}°</td><td>${fmt(f.len, 1)} m</td><td>${fmt(f.sunYr)}</td><td>${useK ? fmt(f.kwhYr) : '–'}</td><td>${Math.round(100 * f.shaded)}%</td></tr>`).join('');
  $('resGroup').hidden = false;
  $('monthTitle').textContent = useK ? 'Solar radiation by month, kWh/m²' : 'Direct sun by month, hours'; $('heat').innerHTML = heatSvg(Fs, useK); $('monthGroup').hidden = false;
  $('notes').innerHTML = designNotes(r).map((n, i) => `<li data-i="${i + 1}"><span>${n}</span></li>`).join(''); $('notesGroup').hidden = false;
  $('fSvg').disabled = $('fCsv').disabled = $('fPrint').disabled = false;
}
function heatSvg(Fs, useK) {
  const cw = 24, rh = 20, lw = 34, W = lw + 12 * cw, Hh = 18 + Fs.length * rh + 4, v = f => useK ? f.kwhM : f.sunM, mx = Math.max(...Fs.flatMap(v), 1);
  let o = `<svg class="heat" viewBox="0 0 ${W} ${Hh}" font-family="Inter, sans-serif">`;
  MONTHS.forEach((m, i) => o += `<text x="${lw + i * cw + cw / 2}" y="12" font-size="9" text-anchor="middle" fill="#8a8882">${m}</text>`);
  Fs.forEach((f, r) => {
    const y = 18 + r * rh;
    o += `<text x="0" y="${y + 14}" font-size="10" font-weight="700" fill="#1b1b19">${f.label}</text><text x="12" y="${y + 14}" font-size="9" fill="#8a8882">${compass(f.az)}</text>`;
    v(f).forEach((x, i) => { const t = x / mx;
      o += `<rect x="${lw + i * cw + 1}" y="${y + 1}" width="${cw - 2}" height="${rh - 2}" rx="2" fill="${colour(t)}"><title>${f.label} ${MONTHS[i]}: ${fmt(x)}</title></rect>`;
      o += `<text x="${lw + i * cw + cw / 2}" y="${y + 13.5}" font-size="8" text-anchor="middle" fill="${t > .45 ? '#1b1b19' : '#fff'}">${fmt(x)}</text>`; });
  });
  return o + '</svg>';
}
function designNotes(r) {
  const { s, F: Fs } = r, useK = r.year != null, north = s.lat >= 0, out = [], eq = north ? 180 : 0, pole = north ? 0 : 180;
  const angle = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180), Y = r.year || y0;
  const altS = ATSun.noonAltitude(s.lat, s.lng, Y, north ? 6 : 12, 21), altW = ATSun.noonAltitude(s.lat, s.lng, Y, north ? 12 : 6, 21), list = l => l.map(f => f.label).join(', ').replace(/, (?=[^,]*$)/, ' and '), face = (l, to) => `Facade${l.length > 1 ? 's' : ''} ${list(l)} ${l.length > 1 ? 'face' : 'faces'} ${to}`;
  const sunny = Fs.filter(f => angle(f.az, eq) <= 35), west = Fs.filter(f => angle(f.az, 270) <= 35), east = Fs.filter(f => angle(f.az, 90) <= 35), shady = Fs.filter(f => angle(f.az, pole) <= 45);
  if (sunny.length && altS > 5) { const d = 1.5 / Math.tan(altS * rad), keep = Math.round(100 * (1 - Math.min(1, Math.tan(altW * rad) / Math.tan(altS * rad))));
    out.push(`<b>${face(sunny, north ? 'south' : 'north')}.</b> An overhang about ${d.toFixed(1)} m deep above a window of 1.5 m shades the window at noon in midsummer. At noon in midwinter about ${keep} % of the window still gets sun.`); }
  if (west.length) { const f = west[0], k = useK ? `${fmt([5, 6, 7].reduce((a, m) => a + f.kwhM[north ? m : (m + 6) % 12], 0))} kWh/m² in the three summer months` : `${fmt([5, 6, 7].reduce((a, m) => a + f.sunM[north ? m : (m + 6) % 12], 0))} hours of sun in the three summer months`;
    out.push(`<b>${face(west, 'west')}</b> and ${west.length > 1 ? 'get' : 'gets'} the hot afternoon sun: ${k} on ${f.label}. The low sun shines under an overhang, so vertical fins, deep openings or outside blinds work better. Keep the windows moderate in size.`); }
  if (east.length) out.push(`<b>${face(east, 'east')}.</b> The morning sun is less hot than the afternoon sun and suits bedrooms and kitchens. The sun is low, so movable blinds work best.`);
  if (shady.length) { const f = shady[0]; out.push(`<b>${face(shady, north ? 'north' : 'south')}</b> and ${shady.length > 1 ? 'get' : 'gets'} little direct sun (${fmt(f.sunYr)} h a year on ${f.label}, mostly early mornings and evenings in summer). The even light is good for studios and offices. Windows that are larger than needed lose heat in winter.`); }
  const blocked = Fs.filter(f => f.shaded > 0.35 && f.possYr > 300).sort((a, b) => b.shaded - a.shaded);
  if (blocked.length) { const f = blocked[0]; out.push(`<b>Neighbours.</b> They take ${Math.round(100 * f.shaded)}% of the sun facade ${f.label} could get. Its ground floor gets ${fmt(f.sunGround)} h a year against ${fmt(f.sunTop)} h at the top. Rooms that need sun should be on the upper floors.`); }
  const best = Fs.reduce((a, f) => (useK ? f.kwhYr : f.sunYr) > (useK ? a.kwhYr : a.sunYr) ? f : a, Fs[0]);
  if (useK && best.kwhYr > 500) out.push(`<b>Solar facade.</b> ${best.label} collects ${fmt(best.kwhYr)} kWh/m² a year. Solar panels turn about 15–20 % of this into electricity. That is about ${fmt(best.kwhYr * 0.17)} kWh a year for each m² of panel, before losses.`);
  if (r.notes.length) out.push(`<b>Data.</b> ${r.notes.join(' ')}`);
  return out;
}
$('runFacades').onclick = runFacades;
$('fCsv').onclick = () => {
  const r = F.result; if (!r) return;
  const useK = r.year != null, head = ['facade', 'faces', 'azimuth_deg', 'length_m', 'area_m2', 'sun_h_year', 'possible_h_year', 'shaded_pct', 'kwh_m2_year', ...MONTHS.map((_, i) => 'sun_h_' + (i + 1)), ...(useK ? MONTHS.map((_, i) => 'kwh_m2_' + (i + 1)) : [])];
  const rows = r.F.map(f => [f.label, compass(f.az), Math.round(f.az), f.len.toFixed(1), f.area.toFixed(0), f.sunYr.toFixed(0), f.possYr.toFixed(0), Math.round(100 * f.shaded), useK ? f.kwhYr.toFixed(0) : '', ...f.sunM.map(x => x.toFixed(0)), ...(useK ? f.kwhM.map(x => x.toFixed(1)) : [])]);
  ATools.download(`facade-sun-${ATools.slug(r.s.name || 'site')}.csv`, [head, ...rows].map(x => x.join(',')).join('\n'), 'text/csv');
};
$('fSvg').onclick = () => { const o = facadeSvg(); if (o) ATools.download(`facade-sun-${ATools.slug(F.result.s.name || 'site')}.svg`, o, 'image/svg+xml'); };
function facadeSvg(bare = false) {
  const r = F.result; if (!r) return '';
  const useK = r.year != null, val = f => useK ? f.kwhYr : f.sunYr, vmax = Math.max(...r.F.map(val), 1), xs = r.F.flatMap(f => [f.p[0], f.q[0]]), ys = r.F.flatMap(f => [f.p[1], f.q[1]]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys), span = Math.max(x1 - x0, yb - ya, 10), Sc = 460 / span, W = 800, Hh = 760, cx = 400, cy = 370;
  const P = ([x, y]) => [(cx + (x - (x0 + x1) / 2) * Sc).toFixed(1), (cy - (y - (ya + yb) / 2) * Sc).toFixed(1)];
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" font-family="Inter, sans-serif"><rect width="${W}" height="${Hh}" fill="#fff"/>`;
  o += `<text x="40" y="44" font-size="20" font-weight="700" fill="#1b1b19">Facade sun</text><text x="40" y="66" font-size="12" fill="#4a4945">${(r.s.name || '').replace(/[<&]/g, '')} · ${r.H} m tall · ${useK ? 'solar radiation ' + r.year + ', kWh/m²' : 'direct sun, hours a year'}</text>`;
  o += `<polygon points="${r.F.map(f => P(f.p).join(',')).join(' ')}" fill="#f4f2ed" stroke="#1b1b19" stroke-width="1"/>`;
  r.F.forEach(f => {
    const [a, b] = [P(f.p), P(f.q)], mid = [(f.p[0] + f.q[0]) / 2, (f.p[1] + f.q[1]) / 2], lab = P([mid[0] + f.nx * 28 / Sc, mid[1] + f.ny * 28 / Sc]), vp = P([mid[0] + f.nx * 52 / Sc, mid[1] + f.ny * 52 / Sc]);
    o += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${colour(val(f) / vmax)}" stroke-width="14"/><circle cx="${lab[0]}" cy="${lab[1]}" r="11" fill="#1b1b19"/><text x="${lab[0]}" y="${+lab[1] + 4}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${f.label}</text>`;
    o += `<text x="${vp[0]}" y="${+vp[1] + 4}" font-size="12" font-weight="600" fill="#1b1b19" text-anchor="middle">${fmt(val(f))}</text>`;
  });
  o += `<g transform="translate(${W - 70} 110)"><circle r="20" fill="#fff" stroke="#e3e0d8"/><path d="M0 -14 L7 8 L0 3 L-7 8Z" fill="#1b1b19"/><text y="-26" font-size="12" font-weight="600" text-anchor="middle">N</text></g>`;
  o += `<defs><linearGradient id="rmp">${STOPS.map((c, i) => `<stop offset="${i / 4}" stop-color="rgb(${c})"/>`).join('')}</linearGradient></defs>`;
  o += `<rect x="40" y="${Hh - 70}" width="240" height="10" rx="3" fill="url(#rmp)"/><text x="40" y="${Hh - 46}" font-size="11" fill="#4a4945">0</text><text x="280" y="${Hh - 46}" font-size="11" fill="#4a4945" text-anchor="end">${fmt(vmax)}</text>`;
  if (!bare) o += `<text x="40" y="${Hh - 20}" font-size="10" fill="#8a8882">Buildings © OpenStreetMap contributors${useK ? ' · Open-Meteo, ERA5' : ''} · early design guidance · a_tools</text>`;
  return o + '</svg>';
}

// ---------- Drawing sheet ----------
// The shadows of the chosen time(s) as a plan in metres, north up, 240 m square around the site.
function shadowPlan() {
  const c = centre(), R = 120, mins = +$('t').value, h = parseFloat($('h').value) || 0;
  const times = S.multi ? [540, 720, 900] : [mins], cols = S.multi ? ['#4a6fa5', '#26344f', '#6b4a8a'] : ['#26344f'];
  const P = p => p[0].toFixed(1) + ' ' + (-p[1]).toFixed(1), ring = r => 'M' + r.map(P).join('L') + 'Z';
  const mine = footprint.length >= 3 ? footprint.map(p => toXY(p, c)) : null, list = nb.at ? others() : [], at = m => m.map(p => toXY(toLL(p, nb.at), c));
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" font-family="Inter, sans-serif"><rect x="${-R}" y="${-R}" width="${2 * R}" height="${2 * R}" fill="#f4f2ed"/>`;
  times.forEach((tm, i) => {
    const sn = ATSun.position(sDate(tm), c.lat, c.lng), sh = [];
    list.forEach(m => prismShadow(at(m.outer), nbHeight(m), sn, c).forEach(q => sh.push(q.map(ll => toXY(ll, c)))));
    if (mine) prismShadow(mine, h, sn, c).forEach(q => sh.push(q.map(ll => toXY(ll, c))));
    o += `<path d="${sh.map(ring).join('')}" fill="${cols[i]}" fill-opacity="${S.multi ? 0.38 : 0.62}" fill-rule="nonzero"/>`;
  });
  o += `<path d="${list.map(m => ring(at(m.outer))).join('')}" fill="#c9c6bd" stroke="#4a4945" stroke-width=".25"/>`;
  if (mine) o += `<path d="${ring(mine)}" fill="#c8553d" stroke="#1b1b19" stroke-width="1" stroke-linejoin="round"/>`;
  o += `<g transform="translate(${-R + 8} ${R - 8})"><rect width="25" height="1.6" fill="#1b1b19"/><rect x="25" width="25" height="1.6" fill="#fff" stroke="#1b1b19" stroke-width=".2"/><text y="-2" font-size="4">0</text><text x="50" y="-2" font-size="4" text-anchor="middle">50 m</text></g>`;
  if (S.multi) o += times.map((tm, i) => `<g transform="translate(${-R + 8} ${-R + 10 + i * 7})"><rect width="6" height="4" fill="${cols[i]}" fill-opacity=".6"/><text x="9" y="3.4" font-size="4">${hm(tm)}</text></g>`).join('');
  return o + '</svg>';
}
const RAMP = (lo, hi) => `<defs><linearGradient id="ssr">${STOPS.map((c, i) => `<stop offset="${i / 4}" stop-color="rgb(${c})"/>`).join('')}</linearGradient></defs><rect width="60" height="4" fill="url(#ssr)"/><text y="9" font-size="2.6">${lo}</text><text x="60" y="9" font-size="2.6" text-anchor="end">${hi}</text>`;
function sunSheet() {
  const c = centre(), site0 = ATools.getSite() || site, nm = site0.name || '', ttl = { shadows: 'Shadows', hours: 'Hours of direct sun', facades: 'Facade sun' }[mode];
  ATSheet.dialog({ title: 'Sun study · ' + ttl, name: `sun-${mode}-${ATools.slug(nm || 'site')}`, build: p => {
    let panels = [], legend = '', legendH = 0, sub = '';
    const path = { title: 'Sun path', sub: `${$('sDate').value || ''} · rings at 0°, 30°, 60°`, body: $('sunpath').outerHTML };
    if (mode === 'shadows') {
      sub = `${$('sDate').value}, ${S.multi ? '09:00 · 12:00 · 15:00' : hm(+$('t').value)} (${tzLabel()}). Building ${$('h').value} m.`;
      panels = [{ title: 'Shadows', sub: '240 m square, north up', body: shadowPlan() }, path];
      legend = `<rect width="6" height="4" fill="#c8553d"/><text x="9" y="3.3" font-size="2.8">Your building</text><rect y="6" width="6" height="4" fill="#c9c6bd" stroke="#4a4945" stroke-width=".2"/><text x="9" y="9.3" font-size="2.8">Neighbours (OSM)</text><rect y="12" width="6" height="4" fill="#26344f" fill-opacity=".62"/><text x="9" y="15.3" font-size="2.8">Shadow</text>`; legendH = 17;
    } else if (mode === 'hours') {
      if (!H.png) throw new Error('Calculate the sun hours first.');
      sub = `${H.res.date} · ${2 * H.res.R} m square, north up.`;
      panels = [{ title: 'Hours of direct sun', sub: `${H.res.date} · your building in red`, body: H.png, aspect: 1, pixel: true }];
      legend = RAMP('0 h', H.res.f1(H.res.dayH) + ' h'); legendH = 10;
    } else {
      if (!F.result) throw new Error('Analyse the facades first.');
      const r = F.result; sub = `${r.H} m tall · ${r.year != null ? 'solar radiation ' + r.year + ', kWh/m² a year' : 'direct sun, hours a year'}.`;
      panels = [{ title: 'Facades', sub: 'Each facade coloured by the sun it gets', body: facadeSvg(true) }, path];
    }
    const notes = ATSheet.stats(document.getElementById('results'));
    if (mode === 'facades') document.querySelectorAll('#notesGroup li, #fNotes li').forEach(li => notes.push(li.textContent.trim()));
    return ATSheet.page({ w: p.w, h: p.h, kicker: 'Sun study', title: ttl, subtitle: sub, site: nm, coords: ATSheet.coords(c.lat, c.lng), north: mode !== 'facades', legend: legend || undefined, legendW: 60, legendH,
      notes, sources: `Buildings © OpenStreetMap contributors (ODbL); unknown heights from GHS-BUILT-H and GHS-BUILT-C 2018, EC JRC (CC BY 4.0)${mode === 'facades' && F.result && F.result.year != null ? '; radiation Open-Meteo (ERA5)' : ''}. Sun positions NOAA. Early design guidance. Made with a_tools.`, panels });
  } });
}

// ---------- Start ----------
$('sDate').value = new Date().getFullYear() + '-12-21';
hPreset('03-20');
setMode(['shadows', 'hours', 'facades'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'shadows');
afterMove();
window.SS = { setFootprint, setMode, runHours, runFacades, get nb() { return nb; }, get H() { return H; }, get F() { return F; }, shadowCount: () => shadowLayer.getLayers().length };
