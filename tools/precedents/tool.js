const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const BKEY = 'atools.board';
let site = ATools.getSite(), items = [], pmap = null, mLayer = null, search = null;   // search: the running query, to cancel
const picked = { arch: null, style: null, country: null };

// ---------- Entity search (Wikidata) ----------
function autocomplete(key) {
  const inp = $(key), pick = $(key + 'Pick');
  let list = null, timer = null, seq = 0;
  const close = () => { if (list) { list.remove(); list = null; } };
  const set = v => {
    picked[key] = v; close();
    pick.hidden = !v; inp.hidden = !!v; inp.value = '';
    if (v) pick.querySelector('span').textContent = v.label;
  };
  pick.querySelector('button').onclick = () => { set(null); inp.focus(); };
  inp.addEventListener('input', () => {
    clearTimeout(timer); const q = inp.value.trim();
    if (q.length < 2) return close();
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const j = await ATools.fetchJson(WDAPI + '?' + new URLSearchParams({ action: 'wbsearchentities', search: q, language: 'en', uselang: 'en', type: 'item', limit: 8, format: 'json', origin: '*' }), {}, 12000);
        if (my !== seq) return;
        close(); list = document.createElement('div'); list.className = 'ac-list';
        (j.search || []).forEach(r => {
          const b = document.createElement('button'); b.type = 'button';
          b.innerHTML = `${esc(r.label)}<small>${esc(r.description || r.id)}</small>`;
          b.onclick = () => set({ id: r.id, label: r.label });
          list.appendChild(b);
        });
        if (!list.children.length) list.innerHTML = '<div class="hint" style="padding:8px 10px;margin:0">No match on Wikidata.</div>';
        inp.parentNode.appendChild(list);
      } catch (e) { close(); }
    }, 300);
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowDown' && list && list.querySelector('button')) { e.preventDefault(); list.querySelector('button').focus(); } });
  document.addEventListener('click', e => { if (!inp.parentNode.contains(e.target)) close(); });
  return set;
}
const setArch = autocomplete('arch'), setStyle = autocomplete('style'), setCountry = autocomplete('country');

// ---------- Around the site, or the whole world ----------
const segValue = id => $(id).querySelector('.on').dataset.v, world = () => segValue('where') === 'world', farKm = () => +segValue('far');
let started = false, langs = [];
function choose(id, v) { $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); if (id === 'where') { document.querySelectorAll('[data-where]').forEach(e => { e.hidden = e.dataset.where !== v; }); $('needArch').checked = v === 'world'; } }   // in the whole world a search starts with named architects only
$('where').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.classList.contains('on')) return;
  choose('where', b.dataset.v); $('sort').value = world() ? 'known' : 'near'; if (search) search.abort();
  items = []; $('status').textContent = ''; render(); if (world()) drawPlace(); else { fitPlace(); if (started && site) run(); }
});
$('far').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.classList.contains('on')) return; choose('far', b.dataset.v); fitPlace(); if (started && site) run(); });

function filters() {
  const w = world(), year = id => ($(id).value === '' ? null : +$(id).value);
  return {
    near: !w && site ? { lat: site.lat, lng: site.lng, km: farKm() } : null,
    arch: picked.arch, style: picked.style, country: w ? picked.country : null, type: $('type').value ? $('type').value.split(' ') : null,
    from: year('from'), to: year('to'), photo: $('photo').checked, needArch: $('needArch').checked, award: $('award').checked, listed: $('listed').checked
  };
}
const thumb = (file, w = 480) => file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${w}` : '';
const yearText = y => y == null ? '' : y < 0 ? `${-y} BC` : String(y);
const yearOn = it => (it.yearKind === 'First dated' ? 'first dated ' : '') + yearText(it.year);
const farText = d => (d < 1 ? Math.round(d * 100) * 10 + ' m' : d < 10 ? d.toFixed(1) + ' km' : Math.round(d) + ' km');
function km(a, b) {
  if (!a || b.lat == null) return null;
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const RUN = $('run').textContent;
async function run() {
  const f = filters(), st = t => { $('status').innerHTML = '<span class="spinner"></span>' + esc(t); };
  if (search) search.abort();
  if (!world() && !site) return $('status').textContent = 'First choose your site: search for it, or choose it on the map.';
  if (world() && !(f.arch || f.type || f.style || f.country || f.award || f.listed || f.from != null || f.to != null)) return $('status').textContent = 'Choose an architect, a building type, a style, a country or a period first.';
  // While it searches the button reads Cancel; pressed, the query stops and the last results stay.
  const ctl = new AbortController(), mine = () => search === ctl; search = ctl; $('run').firstChild.textContent = 'Cancel'; st('Searching Wikidata…');
  const slow = setTimeout(() => mine() && st(f.near ? 'Searching Wikidata… The centre of a large city can take half a minute.' : 'Searching Wikidata… The whole world can take up to a minute.'), 8000);
  const end = t => { if (mine()) { search = null; $('run').firstChild.textContent = RUN; } if (t != null) $('status').textContent = t; };
  try {
    let what = f.near && around(f.near);
    if (!f.near) { const ids = (await ask(sparql(f), ctl.signal)).map(r => qid(val(r, 'b'))); what = ids.length ? these(ids) : ''; }
    const got = what ? await readItems(what, f, ctl.signal, t => mine() && st(t)) : { items: [], languages: [] };
    if (!mine()) return clearTimeout(slow);
    items = got.items; langs = got.languages;
    ATools.track && ATools.track('precedents/search');
  } catch (e) {
    clearTimeout(slow); if (!mine()) return;
    if (ctl.signal.aborted) return end('Search cancelled.');
    items = []; end(ATools.errorText(e, 'results from Wikidata') + (f.near ? ' Try again, or choose a shorter distance.' : ' Try again with more filters.')); return render();
  }
  clearTimeout(slow); measure(); shown = PAGE;
  if (f.near && items.length && (f.type || f.style || !items.some(kindOf))) on.other = true;   // asked for a type or a style, or there is nothing else: the others are shown too
  render();
  if (!f.near) return end(found(f));
  // The other two are slower and can fail on their own: what is there is shown first, and what they know is added.
  const missing = []; st('Reading OpenStreetMap and Wikipedia…');
  const osm = ATools.overpass(osmQ(f.near), 25000, { direct: true }).then(j => { if (mine()) { addOsm(items, j.elements || [], f); measure(); render(); } }, () => { missing.push('OpenStreetMap did not answer, so some historic buildings can be missing.'); });
  await Promise.all([osm, osm.then(() => mine() && addContests(items, f.near, langs, ctl.signal)).then(() => mine() && render(), () => { missing.push('Wikipedia did not answer, so buildings from competitions can be missing.'); })]);
  if (!mine()) return;
  if (ctl.signal.aborted) return end(found(f));
  end([found(f), ...missing].join(' '));
}
const measure = () => items.forEach(it => { it.dist = km(site, it); });
function found(f) {
  if (!f.near) return items.length ? `${items.length} found${items.length >= LIMIT - 5 ? ' (the best known)' : ''}.` : 'No buildings were found. Try more years or fewer filters.';
  const d = f.near.km < 1 ? f.near.km * 1000 + ' m' : f.near.km + ' km', other = items.filter(i => i.kinds[0] === 'other').length, n = items.length - other;
  if (!items.length) return `Open data has no such building within ${d}. Choose a longer distance or fewer filters.`;
  if (!n) return `${other} building${other === 1 ? '' : 's'} within ${d}. Open data gives no architect, listing, award or historic date for ${other === 1 ? 'it' : 'them'}.`;
  return `${n} building${n === 1 ? '' : 's'} worth a look within ${d}` + (other ? `, and ${other} other${other === 1 ? '' : 's'}.` : '.');
}

// ---------- Results ----------
const PAGE = 60; let shown = PAGE;   // cards at a time
const on = { arch: true, prize: true, listed: true, hist: true, other: false };
const kindOf = it => KINDS.find(k => on[k.id] && it.kinds.includes(k.id));
// Around the site the list is read whole and these three are applied to what is shown, so a tick needs no new search (in
// the whole world they are part of the query).
const asked = () => (world() ? items : items.filter(it => (!$('needArch').checked || it.architects) && (!$('award').checked || it.awards || it.comp) && (!$('listed').checked || it.lists)));
['needArch', 'award', 'listed'].forEach(id => $(id).addEventListener('change', () => { if (!world() && items.length) { shown = PAGE; render(); } }));
function sorted() {
  const s = $('sort').value, a = world() ? items.slice() : asked().filter(kindOf);
  if (s === 'new') a.sort((x, y) => (y.year ?? -1e9) - (x.year ?? -1e9));
  else if (s === 'old') a.sort((x, y) => (x.year ?? 1e9) - (y.year ?? 1e9));
  else if (s === 'near') a.sort((x, y) => (x.dist ?? 1e9) - (y.dist ?? 1e9));
  else a.sort((x, y) => y.links - x.links);
  return a;
}
const meta = it => [yearOn(it), it.type, world() ? it.country : '', it.gone != null ? 'no longer stands' : ''].filter(Boolean).join(' · ');
const why = it => [it.architects, it.lists && 'Listed', it.comp ? 'Competition' : it.awards && 'Award', !it.architects && !it.lists && !it.comp && !it.awards && (it.kinds[0] === 'hist' ? 'Historic' : 'Architect unknown')].filter(Boolean).join(' · ');
function render() {
  const a = sorted(), w = world();
  $('count').textContent = items.length ? `${a.length} building${a.length === 1 ? '' : 's'}` : '';
  $('kinds').hidden = w || !items.length;
  if (!w) $('kinds').innerHTML = KINDS.map(k => `<button type="button" class="chip" data-kind="${k.id}" aria-pressed="${on[k.id]}" style="--k:${k.colour}"><i></i>${k.label}<small>${asked().filter(i => i.kinds.includes(k.id)).length}</small></button>`).join('');
  if (!a.length) {
    $('results').innerHTML = items.length && !asked().length ? '<div class="empty"><div><b>No building passes the ticked boxes</b>Untick one of them to see more.</div></div>'
      : items.length ? '<div class="empty"><div><b>Nothing is switched on</b>Press one of the kinds above to see its buildings.</div></div>'
      : `<div class="empty"><div><b>There are no results.</b>${w ? 'Choose an architect, a building type or a period, or use one of the ready searches.' : site ? '' : 'Search for your site, or choose it on the map.'}</div></div>`;
  } else {
    $('results').innerHTML = `<div class="grid">${a.slice(0, shown).map(it => `<article class="pc" data-id="${it.id}" tabindex="0">
      <div class="ph">${it.file ? `<img loading="lazy" src="${thumb(it.file, 420)}" alt="${esc(it.name)}">` : 'No photo'}</div>
      <div class="tx"><h3>${esc(it.name)}</h3><span class="by">${w ? '' : `<i style="--k:${kindOf(it).colour}"></i>`}${esc(w ? it.architects || 'Architect unknown' : why(it))}</span><span class="mt">${esc(meta(it))}${it.dist != null ? `${meta(it) ? ' · ' : ''}${farText(it.dist)} away` : ''}</span></div>
      <button class="star${inBoard(it.id) ? ' on' : ''}" data-star="${it.id}" aria-label="Add to board" title="Add to board">${inBoard(it.id) ? '★' : '☆'}</button>
    </article>`).join('')}</div>${a.length > shown ? `<button type="button" class="btn more" id="more">Show more (${a.length - shown} left)</button>` : ''}`;
  }
  drawMap(a);
}
$('kinds').addEventListener('click', e => { const b = e.target.closest('[data-kind]'); if (!b) return; on[b.dataset.kind] = !on[b.dataset.kind]; shown = PAGE; render(); });
$('results').addEventListener('click', e => {
  if (e.target.closest('#more')) { shown += PAGE; return render(); }
  const st = e.target.closest('[data-star]');
  if (st) { e.stopPropagation(); toggleBoard(items.find(i => i.id === st.dataset.star)); return; }
  const c = e.target.closest('.pc'); if (c) detail(items.find(i => i.id === c.dataset.id));
});
$('results').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('pc')) detail(items.find(i => i.id === e.target.dataset.id)); });
$('sort').onchange = () => { shown = PAGE; render(); };
// ⤢ on the card: the results cover the map (the panel stays); again, back to the card.
$('rcMax').onclick = () => { const on = $('rcard').classList.toggle('max'); $('rcMax').textContent = on ? '⤡' : '⤢'; $('rcMax').title = on ? 'Back to the map' : 'Full size'; $('rcMax').setAttribute('aria-pressed', String(on)); };
// The map: your site in red, the distance as a circle, the buildings in the colour of their kind. It shows the surroundings of the
// site and moves only when the site or the distance changes: not for a search, a sorting or a result far away.
let ring = null, ink = null;
function drawMap(list = sorted()) {
  if (!pmap) {
    pmap = ATools.baseMap('pmap', site ? [site.lat, site.lng] : [41, 29], site ? 14 : 4); ink = L.canvas({ padding: .5 }); ring = L.layerGroup().addTo(pmap); mLayer = L.featureGroup().addTo(pmap);
    ATPlace.mount({ map: pmap, zoom: 14, onChange: s => { site = s; items = []; $('status').textContent = ''; fitPlace(); if (!world()) { render(); if (started) run(); } else { measure(); render(); } } });
  }
  mLayer.clearLayers();
  // The kinds that come first lie on top.
  const edge = document.documentElement.dataset.theme === 'dark' ? '#1b1b19' : '#fff', at = it => (world() ? KINDS[0] : kindOf(it)), rank = it => KINDS.indexOf(at(it)), size = list.length > 1000 ? 4 : 6;
  list.filter(i => i.lat != null).sort((a, b) => rank(b) - rank(a)).forEach(it => L.circleMarker([it.lat, it.lng], { renderer: ink, radius: at(it).id === 'other' ? size - 1.5 : size, color: edge, weight: 1.5, fillColor: at(it).colour, fillOpacity: .95 })
    .bindTooltip(esc(it.name)).on('click', ev => { L.DomEvent.stopPropagation(ev); detail(it); }).addTo(mLayer));
}
function drawPlace() {
  ring.clearLayers(); if (!site) return;
  if (!world()) L.circle([site.lat, site.lng], { radius: farKm() * 1000, color: document.documentElement.dataset.theme === 'dark' ? '#f2efe8' : '#1b1b19', weight: 1, dashArray: '4 4', fill: false, interactive: false }).addTo(ring);
  L.circleMarker([site.lat, site.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#c8553d', fillOpacity: 1 }).bindTooltip('Your site').addTo(ring);
}
function fitPlace() {
  if (!pmap) return; pmap.invalidateSize({ animate: false }); drawPlace(); if (!site) return;
  const R = farKm() * 1000, card = $('rcard'), over = matchMedia('(min-width: 821px)').matches && !card.classList.contains('max') ? card.offsetWidth + 14 : 0;
  pmap.fitBounds(L.latLng(site.lat, site.lng).toBounds(2 * R), { paddingTopLeft: [8, 8], paddingBottomRight: [over + 8, 8], animate: false });
}

// ---------- Detail ----------
async function detail(it) {
  if (!it) return;
  const d = $('det'), wd = /^Q\d+$/.test(it.id), osm = it.osm ? `https://www.openstreetmap.org/${it.osm}` : it.lat != null ? `https://www.openstreetmap.org/?mlat=${it.lat}&mlon=${it.lng}#map=17/${it.lat}/${it.lng}` : '';
  d.innerHTML = `${it.file ? `<img src="${thumb(it.file, 1000)}" alt="${esc(it.name)}">` : ''}
    <div class="body"><h2>${esc(it.name)}</h2><p class="ext" id="desc" hidden></p>
    <dl>${[['Architect', it.architects], [it.yearKind, yearText(it.year) + (it.yearKind === 'First dated' ? ', before the time of the architect: the founding of the institution, or an older building' : '')], ['Stood until', yearText(it.gone)], ['Type', it.type], ['Style', it.style],
      ['Listed', it.lists || 'There is no record in open data. The building can still be listed.'], ['Award', it.awards], ['Competition', it.comp === 'Wikidata' ? 'Its competition is recorded on Wikidata.' : it.comp ? 'Its Wikipedia article mentions a competition.' : ''], ['Country', it.country],
      ['From your site', it.dist != null ? farText(it.dist) : '']]
      .filter(x => x[1]).map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('')}</dl>
    <p class="ext" id="extract"></p>
    <div class="links"><a id="wpLink" href="${esc(it.article || '#')}" target="_blank" rel="noopener"${it.article ? '' : ' hidden'}>Wikipedia</a>${wd ? `<a href="https://www.wikidata.org/wiki/${it.id}" target="_blank" rel="noopener">Wikidata</a>` : ''}
      ${it.file ? `<a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(it.file)}" target="_blank" rel="noopener">Photo and licence</a>` : ''}${osm ? `<a href="${osm}" target="_blank" rel="noopener">OpenStreetMap</a>` : ''}</div>
    <p class="credit" id="credit"></p>
    <div class="row"><button class="btn" id="dStar">${inBoard(it.id) ? 'Remove from board' : 'Add to board'}</button><button class="btn primary" id="dClose">Close</button></div></div>`;
  d.showModal();
  $('dClose').onclick = () => d.close();
  $('dStar').onclick = () => { toggleBoard(it); $('dStar').textContent = inBoard(it.id) ? 'Remove from board' : 'Add to board'; };
  const mine = () => d.open && d.dataset.of === it.id; d.dataset.of = it.id;
  if (it.file) credit(it.file).then(c => { if (mine() && c) $('credit').textContent = 'Photo: ' + c; });
  if (wd) try {   // its description, and an article in the language of the place when there is no English one
    const e = (await ATools.fetchJson(WDAPI + '?' + new URLSearchParams({ action: 'wbgetentities', ids: it.id, props: 'descriptions|sitelinks/urls', languages: 'en', sitefilter: ['en', ...langs].map(l => l + 'wiki').join('|'), format: 'json', origin: '*' }), {}, 10000)).entities[it.id], w = ['en', ...langs].map(l => (e.sitelinks || {})[l + 'wiki']).find(Boolean);
    if (!it.article && w) it.article = w.url;
    if (mine()) { const t = ((e.descriptions || {}).en || {}).value; $('desc').textContent = t || ''; $('desc').hidden = !t; if (it.article) { $('wpLink').href = it.article; $('wpLink').hidden = false; } }
  } catch (e) {}
  if (it.article && mine()) try {
    const u = new URL(it.article), j = await ATools.fetchJson(`https://${u.host}/api/rest_v1/page/summary/` + u.pathname.split('/wiki/').pop(), {}, 10000);
    if (mine() && j.extract) $('extract').textContent = j.extract;
  } catch (e) {}
}
const d0 = $('det'); d0.addEventListener('click', e => { if (e.target === d0) d0.close(); });

// Photo credit and licence from Wikimedia Commons.
const credits = {};
const thumbs = {};   // file → a thumbnail URL the browser may read (CORS), from the same API call as the credit
async function credit(file) {
  if (file in credits) return credits[file];
  try {
    const j = await ATools.fetchJson('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ action: 'query', titles: 'File:' + file, prop: 'imageinfo', iiprop: 'extmetadata|url', iiurlwidth: 900, format: 'json', origin: '*' }), {}, 8000);
    const p = Object.values(j.query.pages)[0], ii = (p.imageinfo && p.imageinfo[0]) || {}, m = ii.extmetadata || {};
    if (ii.thumburl) thumbs[file] = ii.thumburl;
    // Parsed in a detached document: its images never load and its handlers never run.
    const strip = h => (new DOMParser().parseFromString(h || '', 'text/html').body.textContent || '').trim().replace(/\s+/g, ' ');
    const who = strip(m.Artist && m.Artist.value).slice(0, 80), lic = strip(m.LicenseShortName && m.LicenseShortName.value);
    return credits[file] = [who, lic, 'Wikimedia Commons'].filter(Boolean).join(' · ');
  } catch (e) { return credits[file] = 'Wikimedia Commons'; }
}

// ---------- Board ----------
function board() { try { return JSON.parse(localStorage.getItem(BKEY)) || []; } catch (e) { return []; } }
function saveBoard(b) { try { localStorage.setItem(BKEY, JSON.stringify(b)); } catch (e) {} drawBoard(); }
const inBoard = id => board().some(b => b.id === id);
function toggleBoard(it) {
  if (!it) return;
  const b = board(), i = b.findIndex(x => x.id === it.id);
  if (i >= 0) b.splice(i, 1); else b.push({ id: it.id, name: it.name, architects: it.architects, year: it.year, type: it.type, country: it.country, file: it.file, osm: it.osm, lat: it.lat, lng: it.lng, article: it.article });
  saveBoard(b);
  document.querySelectorAll(`[data-star="${it.id}"]`).forEach(s => { const on = i < 0; s.classList.toggle('on', on); s.textContent = on ? '★' : '☆'; });
}
function drawBoard() {
  const b = board();
  $('bCount').textContent = b.length ? `· ${b.length}` : '';
  $('blist').innerHTML = b.map(x => `<li><span>${esc(x.name)}${x.year != null ? ' · ' + esc(yearText(x.year)) : ''}</span><button data-rm="${x.id}" aria-label="Remove">×</button></li>`).join('');
  $('print').disabled = $('csv').disabled = $('makeBoard').disabled = !b.length;
  $('makeBoard').textContent = b.length ? `Make the board · ${Math.min(12, b.length)} precedent${b.length === 1 ? '' : 's'}` : 'Make the board';
  $('bHint').hidden = b.length > 0;
}
$('blist').addEventListener('click', e => {
  const r = e.target.closest('[data-rm]'); if (!r) return;
  saveBoard(board().filter(x => x.id !== r.dataset.rm));
  document.querySelectorAll(`[data-star="${r.dataset.rm}"]`).forEach(s => { s.classList.remove('on'); s.textContent = '☆'; });
});
$('csv').onclick = () => {
  const q = s => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
  const rows = [['name', 'architects', 'year', 'type', 'country', 'lat', 'lng', 'wikidata', 'wikipedia', 'photo', 'openstreetmap']].concat(board().map(x =>
    [x.name, x.architects, yearText(x.year), x.type, x.country, x.lat, x.lng, /^Q/.test(x.id) ? 'https://www.wikidata.org/wiki/' + x.id : '', x.article, x.file ? 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(x.file) : '', x.osm ? 'https://www.openstreetmap.org/' + x.osm : '']));
  ATools.download('precedents.csv', rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv');
};
// The board as a drawing sheet: up to twelve precedents with their photos (fetched as data, so PNG and SVG keep them).
const asData = url => fetch(url).then(r => r.ok ? r.blob() : null).then(b => b && new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); })).catch(() => null);
const sizeOf = url => new Promise(res => { const im = new Image(); im.onload = () => res(im.naturalWidth / im.naturalHeight); im.onerror = () => res(1.4); im.src = url; });
$('print').onclick = async () => {
  const b = board().slice(0, 12);
  $('print').disabled = true; $('status').innerHTML = '<span class="spinner"></span>Preparing the board and photo credits…';
  const cr = await Promise.all(b.map(x => x.file ? credit(x.file) : ''));
  const ph = await Promise.all(b.map(async x => { if (!x.file) return null; const u = await asData(thumbs[x.file] || thumb(x.file, 900)); return u ? { u, a: await sizeOf(u) } : null; }));
  $('status').textContent = ''; $('print').disabled = false;
  const title = $('bTitle').value.trim() || 'Precedents';
  ATSheet.dialog({ title: 'Precedent board', name: 'precedents-' + ATools.slug(title), build: p => ATSheet.page({ w: p.w, h: p.h, kicker: 'Brief · precedents', title, subtitle: `${b.length} precedent${b.length === 1 ? '' : 's'}${site && site.name ? ' for ' + site.name : ''}.`,
    site: site && site.name || '', coords: site && site.lat != null ? ATSheet.coords(site.lat, site.lng) : '', north: false,
    notes: b.map((x, i) => `${i + 1}. ${x.name}: ${[x.architects, yearText(x.year), x.type, x.country].filter(Boolean).join(', ')}.`),
    sources: 'Data: Wikidata (CC0)' + (b.some(x => x.osm) ? ', © OpenStreetMap contributors (ODbL)' : '') + '. Photos: Wikimedia Commons, each under its own licence: ' + b.map((x, i) => cr[i] ? `${i + 1} ${cr[i]}` : '').filter(Boolean).join('; ') + '. Made with a_tools.',
    panels: b.map((x, i) => ({ title: x.name, sub: [x.architects, yearText(x.year), x.country].filter(Boolean).join(' · '), body: ph[i] ? ph[i].u : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100"><rect width="140" height="100" fill="#e9e6de"/><text x="70" y="54" font-size="8" text-anchor="middle" fill="#8a8882">No photo on Commons</text></svg>`, aspect: ph[i] ? ph[i].a : 1.4 })) }) });
};
drawBoard();

// ---------- Ready searches in the whole world ----------
function reset() { setArch(null); setStyle(null); setCountry(null); $('type').value = ''; $('from').value = ''; $('to').value = ''; $('photo').checked = true; $('needArch').checked = true; $('award').checked = $('listed').checked = false; }
document.querySelectorAll('#presets .chip').forEach(c => c.onclick = () => {
  reset();
  const p = c.dataset.p;
  if (p === 'lib') { $('type').value = 'Q7075 Q856584'; $('from').value = 1990; }
  if (p === 'mus') { $('type').value = 'Q33506'; $('from').value = 2000; }
  if (p === 'house') { $('type').value = 'Q3947 Q3950'; $('from').value = 1920; $('to').value = 1970; }
  run(); toResults();
});
const toResults = () => { if (matchMedia('(max-width: 820px)').matches) $('rcard').scrollIntoView({ behavior: 'smooth' }); };   // on a phone they are under the panel
$('run').onclick = () => { if (search) return search.abort(); run(); if (search) toResults(); };
$('makeBoard').onclick = () => $('print').click();

// A link keeps what is not a plain control: the chosen architect, style and country, and the kinds that are switched on.
[['arch', setArch], ['style', setStyle], ['country', setCountry]].forEach(([k, set]) => ATools.inLink(k, () => picked[k] && `${picked[k].id} ${picked[k].label}`, t => { const m = /^(Q\d{1,12}) (.{1,120})$/.exec(t); if (m) set({ id: m[1], label: m[2] }); }));
const onWas = Object.keys(on).filter(k => on[k]).join(' ');
ATools.inLink('kinds', () => { const t = Object.keys(on).filter(k => on[k]).join(' ') || 'none'; return t === onWas ? '' : t; }, t => { Object.keys(on).forEach(k => { on[k] = t.split(' ').includes(k); }); });

drawMap(); fitPlace(); render();
new MutationObserver(() => { drawPlace(); render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });   // the colours of the other theme
// From the Programme: ?type=library (school, house, office, housing, museum) starts a search for that kind of building.
const T = { library: 'Q7075 Q856584', school: 'Q1244442 Q3914', house: 'Q3947 Q3950', office: 'Q1021645', housing: 'Q13402009 Q11755880', museum: 'Q33506', theatre: 'Q24354 Q153562 Q1060829', hospital: 'Q16917', hotel: 'Q27686' };
const askedType = T[new URLSearchParams(location.search).get('type')];
if (askedType) { choose('where', 'world'); $('sort').value = 'known'; reset(); $('type').value = askedType; fitPlace(); render(); }
// The search starts by itself when there is a site, after a link has set the controls (it does so when the page is ready).
document.addEventListener('DOMContentLoaded', () => { started = true; if (world() ? askedType || picked.arch || picked.style || picked.country || $('type').value : site) run(); });
