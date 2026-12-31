// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the state every part shares, the site picker and the progress card. The list of parts is in ../app.js.
import { app, clearMsg, ic, msg, narrow, phone, say } from './frame.js';
import { areaText, capped, encode, extentOf, ringOf } from './area.js';
import { scaleOptions } from './drawing.js';
import { PLACES } from './places.js';
import { Drawing } from './overlay.js';
import { laserInfo } from './laser.js';
import { queueHash } from './files.js';
import { buildState, buildSum } from './layout.js';

export const $ = id => document.getElementById(id);
export const rad = Math.PI / 180;
// Where the map stands at first: the place seen last, else one of these, by chance, and the same one until another place
// is chosen (places.js). A shared link comes before both (layout.js). The model is built only when it is asked for.
const FKEY = 'atools.firstPlace';
export const visit = p => { try { localStorage.setItem(FKEY, p.name); } catch (e) { /* no storage */ } };
export const bare = p => ({ lat: p.lat, lng: p.lng, name: p.name });
export let FIRST = false;   // the very first visit: it is told about the place (first.js)
function firstSite() {
  const saved = ATools.getSite(); if (saved) return saved;
  let name = null; try { name = localStorage.getItem(FKEY); } catch (e) { /* no storage */ }
  const p = PLACES.find(q => q.name === name) || PLACES[Math.floor(Math.random() * PLACES.length)];
  if (location.hash.length < 2) { FIRST = !name; visit(p); }
  return bare(p);
}
export let site = firstSite();
// The point that was chosen last: by a click, a search, the dice or a link. The middle of a drawn shape (site) can move away
// from it; another shape starts around this point again (draw.js).
export let centre = site;
// The search box shows the name of the place in grey until something is typed, then what can be typed.
let typed = false; const hint = () => { $('q').placeholder = !typed && site.name || 'Search a place or paste lat, lng'; };
export let SIZE = 1000, DETAIL = 801, AREA = null;   // AREA: a drawn shape (area.js); null for a square of SIZE metres
export let M = null;   // the built model
export const MS = () => (M ? 2 * M.half : SIZE);   // the side of the square around the model, or of the one to build
export const modelText = () => (M && M.area ? areaText(M.area) : `${MS()} m square`);
export const PRINT = new Set();   // buildings to 3D print (ids), picked for the laser files
export let picking = false;

// ---------- Site picker ----------
export const pick = ATools.baseMap('pick', [site.lat, site.lng], 14);
pick.zoomControl.setPosition('bottomright');
// The scale bar stands beside the zoom buttons, at their lower left: one row with them, above the credit. The stylesheet
// keeps the two bottoms level and leaves between them the same 10 px the buttons keep from the edge.
{ const z = pick.zoomControl.getContainer(), bar = pick.getContainer().querySelector('.leaflet-control-scale'), row = L.DomUtil.create('div', 'mapcorner'); z.before(row); row.append(bar, z); }
// The map goes out no further than where the scale bar reads 2000 km. The bar holds at most 160 px and takes a round length
// from below, so those pixels must stay under 3000 km: at the equator, where they are longest, that is zoom 3.07. The next
// step in is a whole zoom again. A pinch does not go past it either, not even for a moment.
pick.setMinZoom(3.07); pick.options.bounceAtZoomLimits = false;
// The map and the search say "Loading…" until the first tiles are drawn (and the search box until this script runs).
{ const wait = $('mapWait'), ready = () => { if (wait) wait.hidden = true; };
  pick.eachLayer(l => { if (l instanceof L.TileLayer) { l.once('load', ready); l.once('tileerror', () => setTimeout(ready, 2000)); } });
  setTimeout(ready, 12000);
  $('q').disabled = false; $('go').disabled = false; hint(); }
export const marker = L.circleMarker([site.lat, site.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#b8452c', fillOpacity: 1 }).addTo(pick);
// The background of the map: the drawn map, or a satellite picture of the whole world without clouds. It is read only when
// it is asked for: no key, the 2025 edition, for non-commercial use only (CC BY-NC-SA 4.0), which this site is. So it stays
// on this map: the model and the files, which people may use at work, keep the open pictures. A pixel is 10 m, so no tiles
// are asked for closer than zoom 14: from nearer it is only drawn larger. The map keeps its place and its zoom.
const drawn = []; pick.eachLayer(l => { if (l instanceof L.TileLayer) drawn.push(l); });
let picture = null;
// On a phone the credit is one line (.short, terrain-model.css); a touch shows the whole of it, the next one closes it.
const credit = pick.attributionControl.getContainer();
credit.addEventListener('click', e => { if (!e.target.closest('a')) credit.classList.toggle('all', !!e.target.closest('.short')); });
seg('mapKind', v => {
  credit.classList.remove('all');
  $('over').hidden = v !== 'sat';
  if (v !== 'sat') { clearMsg('sat'); if (picture) picture.remove(); lines(); drawn.forEach(l => l.addTo(pick)); return; }
  if (!picture) {
    let got = 0; picture = L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg', { maxZoom: 21, maxNativeZoom: 14,
      attribution: '<span class="full"><a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by <a href="https://maps.eox.at" target="_blank" rel="noopener">EOX IT Services GmbH</a> (contains modified Copernicus Sentinel data 2025), <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>, commercial use: <a href="https://cloudless.eox.at" target="_blank" rel="noopener">cloudless.eox.at</a></span>' + `<button type="button" class="short" aria-label="Show the full credit of the map"><span>© EOX<span class="cop">, Copernicus</span> 2025, CC BY-NC-SA 4.0<span class="osm">, © OpenStreetMap</span></span>${ic('info')}</button>` });
    picture.on('tileload', () => { got++; });
    picture.on('tileerror', () => { if (got || !pick.hasLayer(picture)) return; document.querySelector('#mapKind [data-v="map"]').click(); msg('The satellite picture could not be loaded.', 'The map is shown instead. Please try again in a minute.', { warn: 1, id: 'sat' }); });
  }
  if (pick.hasLayer(picture)) return;
  picture.addTo(pick); drawn.forEach(l => l.remove()); lines();
  msg('This satellite picture is from 2025.', 'Single houses are not clear in it. “Drawing on top” adds the lines of the buildings and roads, and the names.', { ic: 'info', id: 'sat', ms: phone() ? 5000 : 0 });
});
// The drawn map as lines over the picture: a switch beside Map / Satellite, there only with the picture.
const overBtn = $('over').firstElementChild, overOn = () => overBtn.classList.contains('on');
let over = null;
function lines() {
  $('pick').classList.toggle('lined', overOn() && segVal('mapKind') === 'sat');
  if (!overOn() || segVal('mapKind') !== 'sat') { if (over) over.remove(); clearMsg('over'); return; }
  if (!over) {
    const pane = pick.createPane('lines'); pane.style.zIndex = 350; pane.style.pointerEvents = 'none';   // over the picture, under the area
    over = new Drawing({ pane: 'lines', clear: () => [marker.getLatLng()], attribution: '<span class="full lines">Drawing: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> contributors</span>' });
    over.on('silent', () => { if (!overOn()) return; setOver(false); msg('The drawing could not be loaded.', 'You can still use the satellite picture. Please try again in a minute.', { warn: 1, id: 'over' }); });
  }
  over.addTo(pick);
}
function setOver(on) { overBtn.classList.toggle('on', on); overBtn.setAttribute('aria-pressed', on); lines(); }
overBtn.addEventListener('click', () => { clearMsg('sat'); setOver(!overOn()); });
// The area that will be built: a dashed outline in the accent colour with a light fill.
const areaInk = () => document.documentElement.getAttribute('data-theme') === 'dark' ? '#e07a5c' : '#b8452c';
export const square = L.polygon([[0, 0], [0, 1], [1, 0]], { color: areaInk(), weight: 2.5, fill: true, fillOpacity: 0.09, dashArray: '9 7' }).addTo(pick);
window.addEventListener('atools:theme', () => { square.setStyle({ color: areaInk() }); marker.setStyle({ fillColor: areaInk() }); });
// The credit of the map stands over the start card on a phone, whatever its height is.
new ResizeObserver(() => pick.getContainer().style.setProperty('--card', Math.max(0, $('start').offsetHeight - 10) + 'px')).observe($('start'));
// On a phone the start card is a sheet: pulled up or touched at its grip, it shows everything; a place chosen on the map, or
// pulling it down, makes it low again. Opening one of its lists pulls it up too. Pulled further down than low, it stays where
// the finger left it, whatever is chosen on the map, until it is opened again (the grip, a pull up, one of its lists).
let kept = null;   // the height it was pulled down to
const keepAt = px => { const c = $('start'); kept = px; c.style.height = c.style.maxHeight = px == null ? '' : px + 'px'; if (px != null) c.scrollTop = 0; };
const sheet = up => { if (up) keepAt(null); $('start').classList.toggle('tall', up); $('startGrip').setAttribute('aria-expanded', up); if (!up && kept == null) $('start').scrollTop = 0; };
{ const c = $('start'), g = $('startGrip'); let d = null, dragged = false;
  const begin = y => ({ y, h: c.offsetHeight, by: 0, on: false, was: kept, tall: c.classList.contains('tall') });
  const follow = () => { c.style.maxHeight = '88%'; c.style.height = Math.max(c.querySelector('h1').offsetTop * 2, d.h + d.by) + 'px'; };
  const release = () => {
    const to = d.h + d.by, h1 = c.querySelector('h1'), least = h1.offsetTop + h1.offsetHeight + 24;
    if (Math.abs(d.by) <= 24) { keepAt(d.was); return sheet(d.tall); }
    keepAt(null); sheet(false); const low = c.offsetHeight;
    if (to < low - 24) keepAt(Math.max(least, to)); else if (d.by > 0 && (d.was == null || to > low + 48)) sheet(true);
  };
  // A finger pulls it from anywhere, as long as its own content has nothing to scroll that way (touch events: a browser
  // takes a pointer away as soon as it starts to scroll).
  c.addEventListener('touchstart', e => { d = null; if (e.touches.length > 1 || !phone() || !narrowSheet()) return; const t = e.touches[0];
    d = { ...begin(t.clientY), x: t.clientX, grip: !!e.target.closest('.grip,h1'), field: !!e.target.closest('input,select,textarea,#found') }; }, { passive: true });
  c.addEventListener('touchmove', e => {
    if (!d) return; const t = e.touches[0], by = d.y - t.clientY;
    if (!d.on) {
      if (!by && t.clientX === d.x) return;
      if (Math.abs(t.clientX - d.x) > Math.abs(by) || !(d.grip || d.was != null || (!d.field && by < 0 && c.scrollTop <= 0))) { d = null; return; }
    }
    if (e.cancelable) e.preventDefault();
    d.by = by; if (!d.on && Math.abs(by) < 6) return; d.on = true; follow();
  }, { passive: false });
  for (const n of ['touchend', 'touchcancel']) c.addEventListener(n, () => { if (d && d.on) release(); d = null; });
  g.addEventListener('pointerdown', e => { dragged = false; if (e.pointerType === 'touch') return; d = begin(e.clientY); g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (!d || e.pointerType === 'touch') return; d.by = d.y - e.clientY; if (Math.abs(d.by) < 6 && !dragged) return; dragged = true; follow(); });
  for (const n of ['pointerup', 'pointercancel']) g.addEventListener(n, e => { if (!d || e.pointerType === 'touch') return; if (dragged) release(); d = null; });
  g.addEventListener('click', () => { if (!dragged) { if (kept != null) { keepAt(null); sheet(false); } else sheet(!c.classList.contains('tall')); } dragged = false; });
  // Hidden (a model is built) or no longer a sheet (the phone turned on its side): it starts again as it was.
  new ResizeObserver(() => { if (kept != null && (!c.offsetHeight || !phone() || !narrowSheet())) keepAt(null); }).observe(c);
  $('placeAdv').addEventListener('toggle', e => { if (!e.target.open || !phone()) return; if (app.classList.contains('start')) sheet(true); else document.documentElement.style.setProperty('--shp', '56dvh'); }, true);
  matchMedia('(orientation:landscape)').addEventListener('change', () => { if (phone() && !drawing) setTimeout(() => { pick.invalidateSize(); fitMap(); }, 300); }); }
// Shows the whole area in the part of the map that the start card leaves free.
const narrowSheet = () => innerHeight > 480;   // the sheet lies under the map; on a phone on its side it stands beside it
export function fitMap() {
  const c = $('start'), st = app.classList.contains('start') && !c.hidden, h = pick.getContainer().clientHeight; 
  pick.fitBounds(square.getBounds(), { animate: false, ...(!st ? { padding: [40, 40] } : phone() && !narrowSheet() ? { paddingTopLeft: [c.offsetWidth + 16, 16], paddingBottomRight: [16, 30] } : narrow() ? { paddingTopLeft: [16, 16], paddingBottomRight: [16, Math.min(c.offsetHeight + 16, h - 90)] } : { paddingTopLeft: [c.offsetLeft + c.offsetWidth + 40, 40], paddingBottomRight: [60, 40] }) });
}
// The coordinates as they are read and copied: latitude, longitude.
export function coords(el, s) { const a = s.lat.toFixed(5), b = s.lng.toFixed(5); el.dataset.copy = `${a}, ${b}`; el.innerHTML = `<span>${a}, </span><span>${b}</span>${ic('copy')}`; }
function drawSquare() {
  const h = SIZE / 2, Lc = ATUtm.local(site);
  square.setLatLngs((ringOf(AREA) || [[-h, -h], [h, -h], [h, h], [-h, h]]).map(p => Lc.ll(p[0], p[1])));
  window.dispatchEvent(new Event('sm:area'));   // the points to drag and the boxes in the panel (draw.js)
}
export function setSite(s, save = true, keep = false) {   // keep: the chosen point stays where it is
  site = s; if (!keep) centre = s; marker.setLatLng([s.lat, s.lng]); drawSquare(); if (over) over.redraw();
  ['where', 'topCo'].forEach(id => coords($(id), s)); $('placeName').textContent = s.name || 'Chosen on the map';
  if (save) { ATools.setSite(s); if (AREA) keepArea(); queueHash(); buildState(); } hint();
  nationalUi();
}
// Data one country publishes (assets/lib/opendata.js): its switches and buttons show only where the site lies in it.
function nationalUi() {
  const nat = ATOpen.national(site), lb = $('lod2Label'), tk = $('tkgmBtn');
  if (lb) lb.hidden = !nat.some(a => a.buildings3d);
  if (tk) tk.hidden = !nat.some(a => a.parcel);
}
setSite(site, false);
fitMap();
export let drawing = '';   // the shape that is being drawn on the map (draw.js)
export const setDrawing = v => { drawing = v; };
pick.on('click', e => { if (drawing !== 'poly') { $('found').hidden = true; sheet(false); setSite({ lat: e.latlng.lat, lng: e.latlng.lng }); } });
// The dice: another of the places of the first visit, by chance and never the one the map shows. Nothing is built.
$('roll').addEventListener('click', () => {
  const left = PLACES.filter(p => p.name !== site.name && Math.hypot(p.lat - site.lat, p.lng - site.lng) > 1e-4), p = left[Math.floor(Math.random() * left.length)];
  $('found').hidden = true; $('q').value = ''; sheet(false); setSite(bare(p)); fitMap();
});
// The places a search found: the first one is taken at once, the others stay on offer under the search box.
function showFound(list) {
  const el = $('found'); el.hidden = list.length < 2; el.innerHTML = list.map((f, i) => `<button type="button" data-i="${i}" data-notip>${ic('place')}<span><b></b><small></small></span></button>`).join('');
  el.querySelectorAll('button').forEach((b, i) => { b.querySelector('b').textContent = list[i].name; b.querySelector('small').textContent = list[i].detail; b.classList.toggle('on', !i);
    b.onclick = () => { el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('q').value = list[i].name; setSite({ lat: list[i].lat, lng: list[i].lng, name: list[i].full }); if (phone()) el.hidden = true; fitMap(); }; });
}
$('go').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return;
  if (phone()) { $('q').blur(); sheet(false); }   // the keyboard goes, the map and the places found are seen
  const at = ATools.parseCoords(q);
  if (at) { showFound([]); if (at.error) return say(at.error, { warn: 1 }); setSite(at); fitMap(); return; }
  try { const s = await ATools.geocode(q); if (!s) { showFound([]); return msg('This place was not found.', 'Check the spelling, or click the map.', { warn: 1 }); } setSite(s); showFound(s.all || []); fitMap(); }
  catch { msg('The search did not answer.', 'Try again in a minute, or click the map.', { warn: 1 }); }
};
ATools.suggest($('q'), s => { showFound([]); if (phone()) { $('q').blur(); sheet(false); } setSite(s); fitMap(); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
$('q').addEventListener('input', () => { $('found').hidden = true; typed = true; hint(); });

export function seg(id, fn) {
  document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v);
  }));
}
export const segVal = id => (document.querySelector(`#${id} button.on`) || {}).dataset?.v;
// The side of the square, at most 5 km (ATools.MAX_HALF is half of it), or of the square around a drawn shape; the one place
// where the area is set.
const setSize = v => { SIZE = 2 * ATools.clampHalf((+v || 1000) / 2, AREA ? ATools.MAX_DRAWN : ATools.MAX_HALF); };
// A drawn shape, or null for a square of v metres.
const keepArea = () => ATools.setArea(encode(AREA) || 's' + Math.round(SIZE));   // for the other tools
export function setArea(a, v = SIZE) { AREA = capped(a); setSize(a ? Math.ceil(Math.max(...extentOf(a))) : v); keepArea(); drawSquare(); scaleOptions(); queueHash(); buildState(); buildSum(); }
// The sizes are the side of the square, or the diameter while the shape is a circle. More: draw.js
seg('size', v => { if (v !== 'more') { setArea(AREA && AREA.t === 'circle' ? { t: 'circle', r: v / 2 } : null, v); fitMap(); } });

seg('detail', v => { DETAIL = +v; });
seg('ground', () => {});
// The blocks of the Export page; which program is chosen is set in layout.js (setProg).
seg('dlTab', v => { document.querySelectorAll('.dl').forEach(d => d.hidden = d.dataset.tab !== v);
  if (v === 'laser') laserInfo(); });

// ---------- Progress card ----------
const STEPS = [['dem', 'Elevation'], ['osm', 'OpenStreetMap: roads, water, land cover'], ['ovt', 'Overture Maps: buildings traced from imagery'], ['ghsl', 'Building heights (GHS-BUILT-H, 90 m)'], ['ghslc', 'Building height bands and use (GHS-BUILT-C, 10 m)'], ['ghsls', 'Built-up land, to check the buildings (GHS-BUILT-S, 10 m)'], ['s2', 'Sentinel-2 summer: image, vegetation, moisture'], ['s2w', 'Sentinel-2 winter: evergreen and deciduous'],
  ['hist', 'Water history 1984–2021 (JRC)'], ['bathy', 'Sea floor (EMODnet or ETOPO1)'], ['chm', 'Tree heights (Meta / WRI canopy, 1 m)'], ['lod2', 'Roof shapes (3DBAG LoD 2.2)'], ['wind', 'Wind, last year hour by hour (ERA5)'], ['wd', 'Listed buildings (Wikidata)'], ['shape', 'Shaping the ground'], ['analyse', 'Slope, aspect and flow'], ['assemble', 'Assembling the 3D model']];
export let prog = {}, stepNote = {}, stepT0 = {}, stepEl = {}, tickTimer = 0;
const GROUPS = [['Ground', ['dem', 'bathy', 'shape', 'analyse']], ['Roads and water', ['osm', 'hist']], ['Buildings', ['ovt', 'ghsl', 'ghslc', 'ghsls', 'lod2', 'wd']], ['Trees and satellite maps', ['s2', 's2w', 'chm', 'wind']], ['Putting it together', ['assemble']]];
export let buildT0 = 0, buildEta = 30;
export function progress(title, eta = 30) {
  prog = {}; stepNote = {}; stepT0 = {}; stepEl = {}; buildT0 = Date.now(); buildEta = eta; const el = $('progress'); el.hidden = false; $('load').hidden = false;
  $('load').classList.remove('slim');
  el.innerHTML = `<div class="t"><h2>${title}</h2><b id="pPct">0 %</b><button type="button" class="ib" id="pHide" aria-expanded="true"></button></div><div class="b"><i id="pBar"></i></div><p class="soft" id="pLeft"></p><ul>${GROUPS.map(([t], i) => `<li data-g="${i}">${ic('ok')}<span style="grid-column:2">${t}</span></li>`).join('')}</ul>
    <details><summary>Every source${ic('chev')}</summary><ol>${STEPS.map(([k, t]) => `<li id="p-${k}"><span>${t}</span><em></em><small class="el"></small></li>`).join('')}</ol></details>
    <button type="button" class="btn qt" data-do="stop">Stop</button><a class="link" href="../../sources.html" target="_blank" rel="noopener" style="justify-content:center">Data sources</a>`;
  hideUi(false); $('pHide').onclick = () => hideUi(!$('load').classList.contains('slim'));
  clearInterval(tickTimer); tickTimer = setInterval(showElapsed, 1000); showElapsed();
}
// The card can be folded to a strip, so that the map or the last model can be seen and used while the new one is built.
function hideUi(slim) {
  $('load').classList.toggle('slim', slim); const b = $('pHide'); b.innerHTML = ic('chev'); b.title = slim ? 'Show the whole window again' : 'Make this window smaller'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-expanded', !slim);
}
// The time each step has taken, ticking while it runs (from 3 s on) and kept when it is done.
function showElapsed() {
  if ($('pLeft')) { const left = Math.round(buildEta - (Date.now() - buildT0) / 1000); $('pLeft').textContent = left > 90 ? `About ${Math.round(left / 60)} minutes left` : left > 5 ? `About ${Math.ceil(left / 5) * 5} seconds left` : 'Almost ready. Some sources answer slowly.'; }
  STEPS.forEach(([k]) => { const li = $('p-' + k); if (!li) return; const t = stepEl[k] != null ? stepEl[k] : stepT0[k] ? (Date.now() - stepT0[k]) / 1000 : 0;
    li.querySelector('.el').textContent = t >= 3 ? Math.round(t) + ' s' : ''; });
  if (stepEl.assemble != null || $('progress').hidden) clearInterval(tickTimer);
}
export function step(k, state, note = '') {
  prog[k] = state; if (note !== null) stepNote[k] = note;
  if (state === 'run') { if (!stepT0[k]) { stepT0[k] = Date.now(); delete stepEl[k]; } } else if (stepT0[k] && stepEl[k] == null) stepEl[k] = (Date.now() - stepT0[k]) / 1000;
  const li = $('p-' + k); if (!li) return;
  li.className = state; if (note !== null) li.querySelector('em').textContent = note;
  const done = STEPS.filter(([s]) => /ok|skip|fail/.test(prog[s] || '')).length;
  $('pBar').style.width = Math.round(100 * done / STEPS.length) + '%'; $('pPct').textContent = Math.round(100 * done / STEPS.length) + ' %';
  GROUPS.forEach(([, ks], i) => { const el = document.querySelector(`#progress li[data-g="${i}"]`), end = ks.every(x => /ok|skip|fail/.test(prog[x] || '')); if (el) el.className = end ? 'ok' : ks.some(x => prog[x]) ? 'now' : ''; });
}

// For the other parts: an imported name can be read there but not assigned.
export function setM(v) { M = v; }
export function setPicking(v) { picking = v; }
