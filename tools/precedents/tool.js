const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WDQS = 'https://query.wikidata.org/sparql', WDAPI = 'https://www.wikidata.org/w/api.php';
const BKEY = 'atools.board', LIMIT = 300;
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

// ---------- Query ----------
function filters() {
  return {
    arch: picked.arch, style: picked.style, country: picked.country,
    type: $('type').value ? $('type').value.split(' ') : null,
    from: $('from').value === '' ? null : +$('from').value, to: $('to').value === '' ? null : +$('to').value,
    near: $('near').checked && site ? { lat: site.lat, lng: site.lng, km: Math.max(1, Math.min(500, +$('km').value || 10)) } : null,
    photo: $('photo').checked, needArch: $('needArch').checked, award: $('award').checked, listed: $('listed').checked
  };
}
const ALL_TYPES = [...$('type').options].filter(o => o.value).flatMap(o => o.value.split(' '));
function sparql(f) {
  const w = [];
  if (f.arch) w.push(`?b wdt:P84 wd:${f.arch.id} .`);
  else if (f.needArch) w.push('?b wdt:P84 ?anyArch .');
  const types = f.type || (!f.arch && !f.needArch && !f.style ? ALL_TYPES : null);   // keep it to buildings
  // A chosen type takes every subclass (a "concert hall" is a "music venue"); the default list one level, so it stays fast.
  if (types) w.push(`VALUES ?ty { ${types.map(q => 'wd:' + q).join(' ')} } ?b wdt:P31/wdt:P279${f.type ? '*' : '?'} ?ty .`);
  if (f.award) w.push('?b wdt:P166 ?anyAward .');
  if (f.listed) w.push('?b wdt:P1435 ?anyListing .');
  if (f.style) w.push(`?b wdt:P149 wd:${f.style.id} .`);
  if (f.country) w.push(`?b wdt:P17 wd:${f.country.id} .`);
  if (f.near) w.push(`SERVICE wikibase:around { ?b wdt:P625 ?loc . bd:serviceParam wikibase:center "Point(${f.near.lng.toFixed(5)} ${f.near.lat.toFixed(5)})"^^geo:wktLiteral . bd:serviceParam wikibase:radius "${f.near.km}" . }`);
  if (f.from != null || f.to != null) {
    w.push('?b wdt:P571 ?inc0 .');
    if (f.from != null) w.push(`FILTER(YEAR(?inc0) >= ${Math.round(f.from)})`);
    if (f.to != null) w.push(`FILTER(YEAR(?inc0) <= ${Math.round(f.to)})`);
  }
  if (f.photo) w.push('?b wdt:P18 ?anyImg .');
  return `SELECT ?b ?sl (SAMPLE(?lab) AS ?name) (SAMPLE(?labm) AS ?nameMul) (SAMPLE(?desc) AS ?d) (SAMPLE(?img) AS ?image) (SAMPLE(?co) AS ?coord)
  (MIN(?inc) AS ?inception) (GROUP_CONCAT(DISTINCT ?archL; separator="; ") AS ?architects) (SAMPLE(?tyL) AS ?type)
  (SAMPLE(?cL) AS ?country) (SAMPLE(?stL) AS ?style) (SAMPLE(?art) AS ?article) WHERE {
  { SELECT DISTINCT ?b ?sl WHERE { ${w.join('\n    ')}
      ?b wikibase:sitelinks ?sl . } ORDER BY DESC(?sl) LIMIT ${LIMIT} }
  OPTIONAL { ?b rdfs:label ?lab . FILTER(LANG(?lab) = "en") }
  OPTIONAL { ?b rdfs:label ?labm . FILTER(LANG(?labm) = "mul") }
  OPTIONAL { ?b schema:description ?desc . FILTER(LANG(?desc) = "en") }
  OPTIONAL { ?b wdt:P18 ?img }
  OPTIONAL { ?b wdt:P625 ?co }
  OPTIONAL { ?b wdt:P571 ?inc }
  OPTIONAL { ?b wdt:P84 ?a . ?a rdfs:label ?archL . FILTER(LANG(?archL) = "en") }
  OPTIONAL { ?b wdt:P31 ?t . ?t rdfs:label ?tyL . FILTER(LANG(?tyL) = "en") }
  OPTIONAL { ?b wdt:P17 ?c . ?c rdfs:label ?cL . FILTER(LANG(?cL) = "en") }
  OPTIONAL { ?b wdt:P149 ?st . ?st rdfs:label ?stL . FILTER(LANG(?stL) = "en") }
  OPTIONAL { ?art schema:about ?b ; schema:isPartOf <https://en.wikipedia.org/> }
} GROUP BY ?b ?sl ORDER BY DESC(?sl)`;
}

const v = (r, k) => r[k] ? r[k].value : '';
function parseRow(r) {
  const id = v(r, 'b').split('/').pop(), img = v(r, 'image'), co = v(r, 'coord').match(/Point\(([-\d.eE]+) ([-\d.eE]+)\)/);
  const inc = v(r, 'inception'), y = inc ? parseInt(inc, 10) : NaN;
  return {
    id, name: v(r, 'name') || v(r, 'nameMul') || id, desc: v(r, 'd'), links: +v(r, 'sl') || 0,
    file: img ? decodeURIComponent(img.split('/').pop()) : '', year: Number.isFinite(y) ? y : null,
    lat: co ? +co[2] : null, lng: co ? +co[1] : null, architects: v(r, 'architects'), type: v(r, 'type'),
    country: v(r, 'country'), style: v(r, 'style'), article: v(r, 'article')
  };
}
const thumb = (file, w = 480) => file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${w}` : '';
const yearText = y => y == null ? '' : y < 0 ? `${-y} BC` : String(y);
function km(a, b) {
  if (!a || b.lat == null) return null;
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function run() {
  const f = filters();
  if ($('near').checked && !site) return $('status').textContent = 'Set your site first: tap the map.';
  // While it searches the button reads Cancel; pressed, the query stops and the last results stay.
  const ctl = new AbortController(); search = ctl; $('run').firstChild.textContent = 'Cancel'; $('status').innerHTML = '<span class="spinner"></span>Searching Wikidata…';
  try {
    const j = await ATools.fetchJson(WDQS + '?' + new URLSearchParams({ query: sparql(f), format: 'json' }), { headers: { Accept: 'application/sparql-results+json' }, signal: ctl.signal }, 60000);
    items = (j.results && j.results.bindings || []).map(parseRow);
    items.forEach(it => it.dist = km(site, it));
    $('status').textContent = items.length ? `${items.length} found${items.length === LIMIT ? ' (the best known ' + LIMIT + ')' : ''}.` : 'Nothing found. Loosen a filter: wider years, any type, or allow results without a photo.';
    ATools.track && ATools.track('precedents/search');
  } catch (e) {
    if (ctl.signal.aborted) { search = null; $('run').firstChild.textContent = 'Find precedents'; $('status').textContent = 'Search cancelled.'; return; }
    items = [];
    $('status').textContent = ATools.errorText(e, 'results from Wikidata') + ' Fewer filters at once can help.';
  }
  search = null; $('run').firstChild.textContent = 'Find precedents';
  render();
}

// ---------- Results ----------
function sorted() {
  const s = $('sort').value, a = items.slice();
  if (s === 'new') a.sort((x, y) => (y.year ?? -1e9) - (x.year ?? -1e9));
  else if (s === 'old') a.sort((x, y) => (x.year ?? 1e9) - (y.year ?? 1e9));
  else if (s === 'near') a.sort((x, y) => (x.dist ?? 1e9) - (y.dist ?? 1e9));
  else a.sort((x, y) => y.links - x.links);
  return a;
}
const meta = it => [yearText(it.year), it.type, it.country].filter(Boolean).join(' · ');
function render(fit = true) {
  const a = sorted();
  $('count').textContent = items.length ? `${items.length} buildings` : 'No results yet.';
  if (!items.length) {
    $('results').innerHTML = `<div class="empty"><div><b>No results</b>${esc($('status').textContent)}</div></div>`;
  } else {
    $('results').innerHTML = `<div class="grid">${a.map(it => `<article class="pc" data-id="${it.id}" tabindex="0">
      <div class="ph">${it.file ? `<img loading="lazy" src="${thumb(it.file, 420)}" alt="${esc(it.name)}">` : 'No photo'}</div>
      <div class="tx"><h3>${esc(it.name)}</h3><span class="by">${esc(it.architects || 'Architect unknown')}</span><span class="mt">${esc(meta(it))}${it.dist != null ? ` · ${it.dist < 10 ? it.dist.toFixed(1) : Math.round(it.dist)} km away` : ''}</span></div>
      <button class="star${inBoard(it.id) ? ' on' : ''}" data-star="${it.id}" aria-label="Add to board" title="Add to board">${inBoard(it.id) ? '★' : '☆'}</button>
    </article>`).join('')}</div>`;
  }
  drawMap(fit);
}
$('results').addEventListener('click', e => {
  const st = e.target.closest('[data-star]');
  if (st) { e.stopPropagation(); toggleBoard(items.find(i => i.id === st.dataset.star)); return; }
  const c = e.target.closest('.pc'); if (c) detail(items.find(i => i.id === c.dataset.id));
});
$('results').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('pc')) detail(items.find(i => i.id === e.target.dataset.id)); });
$('sort').onchange = render;
// ⤢ on the card: the results cover the map (the panel stays); again, back to the card.
$('rcMax').onclick = () => { const on = $('rcard').classList.toggle('max'); $('rcMax').textContent = on ? '⤡' : '⤢'; $('rcMax').title = on ? 'Back to the map' : 'Full size'; $('rcMax').setAttribute('aria-pressed', String(on)); };
// The map: your site in red (tap the map to set it), the results in black.
function drawMap(fit = true) {
  if (!pmap) {
    pmap = ATools.baseMap('pmap', site ? [site.lat, site.lng] : [41, 29], site ? 10 : 4); mLayer = L.featureGroup().addTo(pmap);
    pmap.on('click', e => {
      site = { lat: e.latlng.lat, lng: e.latlng.lng }; ATools.setSite(site);
      items.forEach(it => it.dist = km(site, it)); siteNote(); render(false);
    });
  }
  setTimeout(() => pmap.invalidateSize(), 0);
  mLayer.clearLayers();
  if (site) L.circleMarker([site.lat, site.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#c8553d', fillOpacity: 1 }).bindTooltip('Your site').addTo(mLayer);
  items.filter(i => i.lat != null).forEach(it => L.circleMarker([it.lat, it.lng], { radius: 6, color: '#fff', weight: 1.5, fillColor: '#1b1b19', fillOpacity: .9 })
    .bindTooltip(esc(it.name)).on('click', ev => { L.DomEvent.stopPropagation(ev); detail(it); }).addTo(mLayer));
  if (fit && items.some(i => i.lat != null)) pmap.fitBounds(mLayer.getBounds().pad(0.15), { maxZoom: 14 });
}
function siteNote() { $('siteNote').textContent = site ? `Your site: ${site.name ? site.name + ' · ' : ''}${site.lat.toFixed(4)}, ${site.lng.toFixed(4)}. Tap the map to move it.` : 'Tap the map to set your site.'; }

// ---------- Detail ----------
async function detail(it) {
  if (!it) return;
  const d = $('det'), osm = it.lat != null ? `https://www.openstreetmap.org/?mlat=${it.lat}&mlon=${it.lng}#map=17/${it.lat}/${it.lng}` : '';
  d.innerHTML = `${it.file ? `<img src="${thumb(it.file, 1000)}" alt="${esc(it.name)}">` : ''}
    <div class="body"><h2>${esc(it.name)}</h2>${it.desc ? `<p class="ext" style="margin:0">${esc(it.desc)}</p>` : ''}
    <dl>${[['Architect', it.architects], ['Built', yearText(it.year)], ['Type', it.type], ['Style', it.style], ['Country', it.country],
      ['From your site', it.dist != null ? (it.dist < 10 ? it.dist.toFixed(1) : Math.round(it.dist)) + ' km' : '']]
      .filter(x => x[1]).map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('')}</dl>
    <p class="ext" id="extract"></p>
    <div class="links">${it.article ? `<a href="${esc(it.article)}" target="_blank" rel="noopener">Wikipedia</a>` : ''}<a href="https://www.wikidata.org/wiki/${it.id}" target="_blank" rel="noopener">Wikidata</a>
      ${it.file ? `<a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(it.file)}" target="_blank" rel="noopener">Photo and licence</a>` : ''}${osm ? `<a href="${osm}" target="_blank" rel="noopener">Map</a>` : ''}</div>
    <p class="credit" id="credit"></p>
    <div class="row"><button class="btn" id="dStar">${inBoard(it.id) ? 'Remove from board' : 'Add to board'}</button><button class="btn primary" id="dClose">Close</button></div></div>`;
  d.showModal();
  $('dClose').onclick = () => d.close();
  $('dStar').onclick = () => { toggleBoard(it); $('dStar').textContent = inBoard(it.id) ? 'Remove from board' : 'Add to board'; };
  if (it.article) {
    try {
      const j = await ATools.fetchJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + it.article.split('/wiki/').pop(), {}, 10000);
      if (d.open && j.extract) $('extract').textContent = j.extract;
    } catch (e) {}
  }
  if (it.file) { const c = await credit(it.file); if (d.open && c) $('credit').textContent = 'Photo: ' + c; }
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
  if (i >= 0) b.splice(i, 1); else b.push({ id: it.id, name: it.name, architects: it.architects, year: it.year, type: it.type, country: it.country, file: it.file, lat: it.lat, lng: it.lng, article: it.article });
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
  const rows = [['name', 'architects', 'year', 'type', 'country', 'lat', 'lng', 'wikidata', 'wikipedia', 'photo']].concat(board().map(x =>
    [x.name, x.architects, yearText(x.year), x.type, x.country, x.lat, x.lng, 'https://www.wikidata.org/wiki/' + x.id, x.article, x.file ? 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(x.file) : '']));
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
    sources: 'Data: Wikidata (CC0). Photos: Wikimedia Commons, each under its own licence: ' + b.map((x, i) => cr[i] ? `${i + 1} ${cr[i]}` : '').filter(Boolean).join('; ') + '. Made with a_tools.',
    panels: b.map((x, i) => ({ title: x.name, sub: [x.architects, yearText(x.year), x.country].filter(Boolean).join(' · '), body: ph[i] ? ph[i].u : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100"><rect width="140" height="100" fill="#e9e6de"/><text x="70" y="54" font-size="8" text-anchor="middle" fill="#8a8882">No photo on Commons</text></svg>`, aspect: ph[i] ? ph[i].a : 1.4 })) }) });
};
drawBoard();

// ---------- Presets ----------
function reset() { setArch(null); setStyle(null); setCountry(null); $('type').value = ''; $('from').value = ''; $('to').value = ''; $('near').checked = false; $('photo').checked = true; $('needArch').checked = true; }
document.querySelectorAll('#presets .chip').forEach(c => c.onclick = () => {
  reset();
  const p = c.dataset.p;
  if (p === 'near') { $('near').checked = true; $('km').value = 10; }
  if (p === 'lib') { $('type').value = 'Q7075 Q856584'; $('from').value = 1990; }
  if (p === 'mus') { $('type').value = 'Q33506'; $('from').value = 2000; }
  if (p === 'house') { $('type').value = 'Q3947 Q3950'; $('from').value = 1920; $('to').value = 1970; }
  run();
});
$('run').onclick = () => search ? search.abort() : run();
$('makeBoard').onclick = () => $('print').click();
drawMap(); siteNote();
if (!site) $('near').disabled = true;
// From the Programme: ?type=library (school, house, office, housing, museum) starts a search for that kind of building.
{
  const T = { library: 'Q7075 Q856584', school: 'Q1244442 Q3914', house: 'Q3947 Q3950', office: 'Q1021645', housing: 'Q13402009 Q11755880', museum: 'Q33506', theatre: 'Q24354 Q153562 Q1060829', hospital: 'Q16917', hotel: 'Q27686' };
  const t = new URLSearchParams(location.search).get('type');
  if (T[t]) { reset(); $('type').value = T[t]; run(); }
}
