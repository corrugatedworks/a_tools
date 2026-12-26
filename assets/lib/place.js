// The place in the panel of a tool: its name and coordinates, a search with a list of what was found, and the map. One part
// for every tool, so that they all work alike (the Site Model and the Urban Analysis have the same on their first page).
// A tap on the map does not move the place by itself: it asks first, because one finger on a map is easily one too many.
// Only while the map is open at full size to choose the place, or before there is a place, does a tap set it at once.
//   ATPlace.mount({ map, zoom, free, onChange }) → { show(site) }
// The page has the search box (#q) and its button (#go); the name comes above them and the places found below them.
// free(): false while the map is used for something else (a line or a building is being drawn).
// onChange(site): the place was changed by the person; it is already kept for the other tools (ATools.setSite).
(function () {
const FAR = 1500;   // a point nearer than this to a named place keeps its name
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const say = s => `${(+s.lat).toFixed(5)}, ${(+s.lng).toFixed(5)}`;
// "41.01, 28.97": the latitude first. Null when it is not a pair of numbers, false when it is not on the map.
function pair(q) {
  const m = String(q).match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/); if (!m) return null;
  return Math.abs(+m[1]) > 85 || Math.abs(+m[2]) > 180 ? false : { lat: +m[1], lng: +m[2] };
}
function mount({ map, zoom = 15, free = () => true, onChange = () => {} }) {
  const $ = id => document.getElementById(id), q = $('q'), go = $('go'), row = q.closest('.row'), touch = matchMedia('(hover: none)').matches;
  const make = (tag, cls, before) => { const e = document.createElement(tag); e.className = cls; row.parentNode.insertBefore(e, before); return e; };
  const now = make('div', 'pl-now', row), list = make('div', 'pl-found', row.nextSibling), msg = make('p', 'hint pl-msg', list.nextSibling);
  now.innerHTML = '<b></b><button type="button" title="Copy the coordinates"></button>'; list.hidden = msg.hidden = true; msg.setAttribute('role', 'status');
  q.placeholder = 'Search a place or paste lat, lng'; q.setAttribute('aria-label', 'Search a place'); q.setAttribute('enterkeyhint', 'search');
  const co = now.querySelector('button'), tell = t => { msg.textContent = t || ''; msg.hidden = !t; };
  co.onclick = async () => { try { await navigator.clipboard.writeText(co.textContent); ATools.toast('The coordinates are copied.', 2500); } catch { ATools.toast('The coordinates could not be copied.', 4000); } };
  let site = ATools.getSite();
  const show = s => { site = s; now.hidden = !s; if (s) { now.querySelector('b').textContent = s.name || 'Chosen on the map'; co.textContent = say(s); } };
  // A point without a name takes the one of the place it is near.
  const take = (s, move) => {
    const at = { lat: +s.lat, lng: +s.lng, name: s.name || (site && site.name && metres(site, s) < FAR ? site.name : '') };
    tell(''); map.closePopup(); ATools.setSite(at); show(at); if (move) map.setView([at.lat, at.lng], zoom, { animate: false }); onChange(at);
  };
  const found = all => {
    list.hidden = all.length < 2; list.textContent = '';
    all.forEach((f, i) => { const b = document.createElement('button'); b.type = 'button'; b.append(Object.assign(document.createElement('span'), { textContent: f.name }), Object.assign(document.createElement('small'), { textContent: f.detail })); b.classList.toggle('on', !i);
      b.onclick = () => { list.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); take({ lat: f.lat, lng: f.lng, name: f.full }, true); }; list.append(b); });
  };
  go.onclick = async () => {
    const t = q.value.trim(); if (!t) return; tell(''); found([]); const p = pair(t);
    if (p === false) return tell('These coordinates are not on the map. Write the latitude first and then the longitude, for example 37.3131, 40.7350.');
    if (p) return take(p, true);
    go.disabled = true;
    try { const s = await ATools.geocode(t); if (!s) tell(`This place was not found. Check the spelling, or ${touch ? 'tap' : 'click'} the map.`); else { take(s, true); found(s.all || []); } }
    catch { tell(`The search did not answer. Try again in a minute, or ${touch ? 'tap' : 'click'} the map.`); }
    go.disabled = false;
  };
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
  q.addEventListener('input', () => { list.hidden = true; });
  map.on('click', e => {
    if (!free()) return; const p = { lat: e.latlng.lat, lng: ((e.latlng.lng + 540) % 360 + 360) % 360 - 180 };
    if (!ATools.getSite() || map.getContainer().classList.contains('map-full')) return take(p);
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn primary pl-move', textContent: 'Move the place here' });
    b.onclick = () => take(p); L.popup({ closeButton: true, minWidth: 170 }).setLatLng(e.latlng).setContent(b).openOn(map);
  });
  show(site); return { show, take };
}
window.ATPlace = { mount, pair };
})();
